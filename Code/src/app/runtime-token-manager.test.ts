import { describe, expect, it, vi } from "vitest";

import type { StarterSession } from "../lib/zaby/types";
import { createStarterRuntimeTokenManager } from "./runtime-token-manager";

const session: StarterSession = {
  displayName: "Ada",
  externalUserId: "22222222-2222-4222-8222-222222222222",
  externalSessionId: "33333333-3333-4333-8333-333333333333",
  threadId: "55555555-5555-4555-8555-555555555555",
  externalApp: {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Help Center",
    slug: "help-center",
  },
  agent: {
    agentId: "agent-1",
    deploymentId: "11111111-1111-4111-8111-111111111111",
    name: "Support Assistant",
    runtimeUrl: "https://support-runtime.example.test",
  },
  runtimePolicy: {
    id: "66666666-6666-4666-8666-666666666666",
    name: "Demo policy",
    externalAppId: null,
    deploymentId: null,
    tokenTtlSeconds: 600,
    maxUsesPerToken: 20,
    maxConcurrentRuns: 3,
    autoRotateEnabled: true,
    rotateBeforeExpirySeconds: 60,
    periodTokenLimit: null,
    dailyTokenLimit: null,
    rollingFiveHourTokenLimit: null,
  },
};

describe("createStarterRuntimeTokenManager", () => {
  it("deduplicates minting and rotates before token expiry", async () => {
    let now = Date.parse("2026-07-17T12:00:00.000Z");
    let mint = 0;
    const request = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        mint += 1;
        expect(JSON.parse(String(init?.body))).toEqual({
          displayName: "Ada",
          externalUserId: session.externalUserId,
          externalSessionId: session.externalSessionId,
          externalAppId: session.externalApp.id,
          deploymentId: session.agent.deploymentId,
          quotaPolicyId: session.runtimePolicy.id,
        });
        return Response.json({
          token: `runtime-${mint}`,
          expiresAt: new Date(now + 120_000).toISOString(),
          rotateAfterSeconds: 90,
          remainingUses: 20,
          tokenFamilyId: `family-${mint}`,
        });
      },
    );
    const manager = createStarterRuntimeTokenManager(session, {
      fetch: request as typeof fetch,
      now: () => now,
    });

    await expect(
      Promise.all([manager.getToken(), manager.getToken()]),
    ).resolves.toEqual(["runtime-1", "runtime-1"]);
    expect(request).toHaveBeenCalledTimes(1);

    now += 65_000;
    await expect(manager.getToken()).resolves.toBe("runtime-2");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("surfaces the safe minting error returned by Next.js", async () => {
    const request = vi.fn(async () =>
      Response.json(
        {
          error: {
            code: "AGENT_NOT_AVAILABLE",
            message: "The selected agent is not available.",
          },
        },
        { status: 403 },
      ),
    );
    const manager = createStarterRuntimeTokenManager(session, {
      fetch: request as typeof fetch,
    });

    await expect(manager.getToken()).rejects.toMatchObject({
      message: "The selected agent is not available.",
      status: 403,
    });
  });
});
