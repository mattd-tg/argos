#!/usr/bin/env node
import { parseArgs } from "node:util";

import config from "@/config";
import { knex } from "@/database/knex";
import logger from "@/logger";
import { bootstrapSelfHost } from "@/self-host/bootstrap";
import { closeRedis } from "@/util/redis/client";

// Stdout is the machine-readable operator protocol.
logger.level = "silent";

function assertOperatorEnvironment(): void {
  const serverUrl = new URL(config.get("server.url"));
  if (
    serverUrl.protocol !== "https:" ||
    !serverUrl.hostname.startsWith("app.") ||
    serverUrl.origin !== config.get("server.url")
  ) {
    throw new Error(
      "self-host operator requires SERVER_URL=https://app.<deployment domain>",
    );
  }
  if (config.get("pg.connection.database") !== "argos") {
    throw new Error("self-host operator requires database argos");
  }
}

const USAGE =
  "usage: bootstrap.ts bootstrap --email <operator email> --name <display name> --team-name <team name> --team-slug <team slug>";

function parseBootstrapInput(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    options: {
      email: { type: "string" },
      name: { type: "string" },
      "team-name": { type: "string" },
      "team-slug": { type: "string" },
    },
    allowPositionals: true,
  });
  const { email, name, "team-name": teamName, "team-slug": teamSlug } = values;
  if (
    positionals.length !== 1 ||
    positionals[0] !== "bootstrap" ||
    !email ||
    !name ||
    !teamName ||
    !teamSlug
  ) {
    throw new Error(USAGE);
  }
  return { email, name, team: { name: teamName, slug: teamSlug } };
}

function errorReason(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "self-host operator command failed";
}

async function main(): Promise<void> {
  assertOperatorEnvironment();
  const input = parseBootstrapInput(process.argv.slice(2));
  process.stdout.write(`${JSON.stringify(await bootstrapSelfHost(input))}\n`);
}

let commandFailed = false;
try {
  await main();
} catch (error) {
  commandFailed = true;
  process.stderr.write(`${errorReason(error)}\n`);
  process.exitCode = 1;
}

try {
  await closeRedis();
  await knex.destroy();
} catch (error) {
  if (!commandFailed) {
    process.stderr.write(`${errorReason(error)}\n`);
  }
  process.exitCode = 1;
}
