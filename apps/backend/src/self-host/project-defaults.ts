import config from "@/config";

/**
 * Gateway enrollment makes people team contributors, who see only the projects
 * that grant them a level: a default on every new project of the enrollment
 * team lets each of them review it, including people who enroll later.
 */
export function getGatewayProjectDefaultUserLevel(
  accountId: string,
): "reviewer" | undefined {
  if (
    config.get("twingate.gateway.enrollment.enabled") &&
    accountId === config.get("twingate.gateway.enrollment.teamAccountId")
  ) {
    return "reviewer";
  }
  return undefined;
}
