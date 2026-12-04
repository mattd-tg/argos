import { config } from "@/config";

/**
 * Load a native sign-in page, or the Twingate notice in its place when Gateway
 * owns identity.
 */
export function nativeAuthPage<T>(
  load: () => Promise<T>,
): () => Promise<T | typeof import("./pages/GatewayAccess")> {
  return config.auth.gatewayManaged
    ? () => import("./pages/GatewayAccess")
    : load;
}
