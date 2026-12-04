import type { IncomingMessage } from "node:http";
import { invariant } from "@argos/util/invariant";
import { GraphQLError } from "graphql";
import {
  CloseCode,
  type ConnectionInitMessage,
  type Context,
  type SubscribePayload,
} from "graphql-ws";
import type { Extra } from "graphql-ws/use/ws";
import type { ServerOptions, WebSocket, WebSocketServer } from "ws";

import type { AuthSessionPayload } from "@/auth/payload";
import config from "@/config";
import { createWebSocketContext } from "@/graphql/context";
import { HTTPError } from "@/util/error";

import { toGatewayError, verifyGatewaySession } from "./twingate-gateway";

type WebSocketContext = Context<ConnectionInitMessage["payload"], Extra>;

interface GatewayWebSocketSession {
  expiresAt: number;
}

function isAppHostname(request: IncomingMessage): boolean {
  const host = request.headers.host;
  if (!host) {
    return false;
  }
  try {
    return (
      new URL("https://" + host).hostname ===
      new URL(config.get("server.url")).hostname
    );
  } catch {
    return false;
  }
}

function scheduleGatewayExpiry(
  socket: WebSocket,
  request: IncomingMessage,
  sessions: WeakMap<IncomingMessage, GatewayWebSocketSession>,
  expiresAt: number,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const closeWhenExpired = () => {
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      socket.close(4403, "Twingate token expired");
      return;
    }
    timer = setTimeout(closeWhenExpired, Math.min(remainingMs, 2_147_483_647));
  };

  closeWhenExpired();
  socket.once("close", () => {
    clearTimeout(timer);
    sessions.delete(request);
  });
}

/**
 * What the GraphQL WebSocket server needs while Gateway owns identity, or null
 * when it does not: every upgrade and every subscription is checked against a
 * Gateway session, and sockets close when its token expires.
 */
export function createGatewayWebSocketHooks(options: {
  isAllowedOrigin: (origin: string | undefined) => boolean;
}) {
  if (!config.get("twingate.gateway.enabled")) {
    return null;
  }

  const sessions = new WeakMap<IncomingMessage, GatewayWebSocketSession>();
  // graphql-ws hands the same payload object to onSubscribe and context, so it
  // carries the session onSubscribe verified to that operation's context.
  const operationAuth = new WeakMap<SubscribePayload, AuthSessionPayload>();

  const verifyClient: NonNullable<ServerOptions["verifyClient"]> = (
    info,
    done,
  ) => {
    void (async () => {
      try {
        if (
          !isAppHostname(info.req) ||
          !options.isAllowedOrigin(info.req.headers.origin)
        ) {
          done(false, 401, undefined, {
            "Cache-Control": "no-store",
            "WWW-Authenticate": "Bearer",
          });
          return;
        }
        const { expiresAt } = await verifyGatewaySession(info.req);
        sessions.set(info.req, { expiresAt });
        done(true);
      } catch (error) {
        const { statusCode } = toGatewayError(error);
        done(false, statusCode, undefined, {
          "Cache-Control": "no-store",
          ...(statusCode === 401 ? { "WWW-Authenticate": "Bearer" } : {}),
        });
      }
    })();
  };

  return {
    serverOptions: { verifyClient } satisfies ServerOptions,

    watch(wsServer: WebSocketServer): void {
      wsServer.on("connection", (socket, request) => {
        const session = sessions.get(request);
        invariant(
          session,
          "verifyClient stores a Gateway session before accepting the upgrade",
        );
        scheduleGatewayExpiry(socket, request, sessions, session.expiresAt);
      });
    },

    // Revalidating here rather than in `context` lets a rejected session close
    // the socket with an auth code: graphql-ws logs anything thrown while
    // handling a message as a server bug and closes with 4500.
    async onSubscribe(
      ctx: WebSocketContext,
      _id: string,
      payload: SubscribePayload,
    ) {
      try {
        const { auth } = await verifyGatewaySession(ctx.extra.request);
        operationAuth.set(payload, auth);
        return undefined;
      } catch (error) {
        if (
          !(error instanceof HTTPError) ||
          (error.statusCode !== 401 && error.statusCode !== 403)
        ) {
          throw error;
        }
        ctx.extra.socket.close(
          error.statusCode === 401
            ? CloseCode.Unauthorized
            : CloseCode.Forbidden,
          error.message,
        );
        return [new GraphQLError(error.message)];
      }
    },

    context(_ctx: WebSocketContext, _id: string, payload: SubscribePayload) {
      const auth = operationAuth.get(payload);
      invariant(auth, "onSubscribe verifies the Gateway session first");
      return createWebSocketContext(auth);
    },
  };
}
