import {
  createRuntimeTokenManager,
  type RuntimeTokenManagerMintResponse,
} from "@zaby-ai/aiui-core";

import type { StarterSession } from "../lib/zaby/types";
import { readRuntimeTokenResponse } from "./runtime-token-response";

export function createStarterRuntimeTokenManager(
  session: StarterSession,
  options: { fetch?: typeof fetch; now?: () => number } = {},
) {
  const request = options.fetch ?? fetch;
  return createRuntimeTokenManager({
    refreshSkewMs: 30_000,
    minRemainingUses: 2,
    now: options.now,
    mint: async () => {
      const response = await request("/api/runtime-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          displayName: session.displayName,
          externalUserId: session.externalUserId,
          externalSessionId: session.externalSessionId,
          externalAppId: session.externalApp.id,
          deploymentId: session.agent.deploymentId,
          quotaPolicyId: session.runtimePolicy.id,
        }),
      });
      const payload = await readRuntimeTokenResponse(response);
      if (!response.ok || !payload.token) {
        throw Object.assign(
          new Error(
            payload.error?.message ??
              "Unable to create a Zaby runtime session.",
          ),
          { status: response.status },
        );
      }
      return payload as RuntimeTokenManagerMintResponse;
    },
  });
}
