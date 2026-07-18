import type { AvailableRuntimePolicy } from "./types";

export function isRuntimePolicyCompatible(
  policy: AvailableRuntimePolicy,
  externalAppId: string,
  deploymentId: string,
) {
  return (
    (policy.externalAppId === null || policy.externalAppId === externalAppId) &&
    (policy.deploymentId === null || policy.deploymentId === deploymentId)
  );
}
