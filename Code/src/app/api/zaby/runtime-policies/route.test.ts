import { afterEach, describe, expect, it, vi } from "vitest";

const API_KEY = "zaby_pk_server_only";

describe("GET /api/zaby/runtime-policies", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns sanitized active policies in stable order", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubEnv("ZABY_BASE_URL", "https://api.example.test");
    const upstream = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            name: "Website policy",
            status: "ACTIVE",
            externalAppId: "44444444-4444-4444-8444-444444444444",
            deploymentId: null,
            tokenTtlSeconds: 600,
            maxUsesPerToken: 20,
            maxConcurrentRuns: 3,
            autoRotateEnabled: true,
            rotateBeforeExpirySeconds: 60,
            periodTokenLimit: "1000000",
            dailyTokenLimit: "100000",
            rollingFiveHourTokenLimit: null,
            tenantId: "do-not-leak",
            metadata: { secret: true },
          },
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Global policy",
            status: "ACTIVE",
            externalAppId: null,
            deploymentId: null,
            tokenTtlSeconds: 3600,
            maxUsesPerToken: 100,
            maxConcurrentRuns: 5,
            autoRotateEnabled: true,
            rotateBeforeExpirySeconds: 120,
            periodTokenLimit: null,
            dailyTokenLimit: null,
            rollingFiveHourTokenLimit: null,
          },
          {
            id: "33333333-3333-4333-8333-333333333333",
            name: "Inactive",
            status: "SUSPENDED",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", upstream);

    const { GET } = await import("./route");
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      runtimePolicies: [
        expect.objectContaining({
          id: "11111111-1111-4111-8111-111111111111",
          name: "Global policy",
          externalAppId: null,
          deploymentId: null,
        }),
        expect.objectContaining({
          id: "22222222-2222-4222-8222-222222222222",
          name: "Website policy",
          periodTokenLimit: "1000000",
        }),
      ],
    });
    expect(upstream).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/provisioning/managed-agents/runtime-token-policies?activeOnly=true",
      expect.objectContaining({
        cache: "no-store",
        headers: { "x-zaby-api-key": API_KEY },
      }),
    );
  });

  it("evaluates global and scoped policy compatibility", async () => {
    const { isRuntimePolicyCompatible } = await import(
      "../../../../lib/zaby/runtime-policy"
    );
    const base = {
      id: "policy",
      name: "Policy",
      tokenTtlSeconds: 600,
      maxUsesPerToken: 20,
      maxConcurrentRuns: 3,
      autoRotateEnabled: true,
      rotateBeforeExpirySeconds: 60,
      periodTokenLimit: null,
      dailyTokenLimit: null,
      rollingFiveHourTokenLimit: null,
    };

    expect(
      isRuntimePolicyCompatible(
        { ...base, externalAppId: null, deploymentId: null },
        "app-1",
        "deployment-1",
      ),
    ).toBe(true);
    expect(
      isRuntimePolicyCompatible(
        { ...base, externalAppId: "app-2", deploymentId: null },
        "app-1",
        "deployment-1",
      ),
    ).toBe(false);
  });

  it("returns a safe upstream error", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("secret", { status: 500 })),
    );

    const { GET } = await import("./route");
    const response = await GET();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: {
        code: "ZABY_RUNTIME_POLICY_DISCOVERY_FAILED",
        message: "Unable to load active Zaby runtime policies.",
      },
    });
  });
});
