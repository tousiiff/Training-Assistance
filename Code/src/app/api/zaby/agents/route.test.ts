import { afterEach, describe, expect, it, vi } from "vitest";

const API_KEY = "zaby_pk_server_only";

describe("GET /api/zaby/agents", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns a sanitized, sorted list of active deployed agents", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubEnv("ZABY_BASE_URL", "https://api.example.test");
    const upstream = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: "agent-2",
            name: "Writer",
            description: null,
            secret: "do-not-leak",
            activeDeployments: [
              {
                id: "deployment-2",
                status: "ACTIVE",
                metadata: {
                  cloudflare: {
                    runtimeUrl: "https://writer-runtime.example.test",
                  },
                },
              },
            ],
          },
          {
            id: "agent-1",
            name: "Support Assistant",
            description: "Answers support questions",
            activeDeployments: [
              { id: "deployment-stale", status: "STALE" },
              {
                id: "deployment-1",
                status: "ACTIVE",
                metadata: {
                  cloudflare: {
                    runtimeUrl: "https://support-runtime.example.test/",
                  },
                },
              },
            ],
          },
          {
            id: "agent-3",
            name: "Not deployed",
            activeDeployments: [
              {
                id: "deployment-3",
                status: "FAILED",
                metadata: {
                  cloudflare: {
                    runtimeUrl: "https://failed-runtime.example.test",
                  },
                },
              },
            ],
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
      agents: [
        {
          agentId: "agent-1",
          deploymentId: "deployment-1",
          name: "Support Assistant",
          description: "Answers support questions",
          runtimeUrl: "https://support-runtime.example.test",
        },
        {
          agentId: "agent-2",
          deploymentId: "deployment-2",
          name: "Writer",
          runtimeUrl: "https://writer-runtime.example.test",
        },
      ],
    });
    expect(upstream).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/provisioning/agentic-os/agents?status=ACTIVE&limit=100",
      expect.objectContaining({
        cache: "no-store",
        headers: { "x-zaby-api-key": API_KEY },
      }),
    );
  });

  it("returns a safe configuration error without calling upstream", async () => {
    vi.stubEnv("ZABY_API_KEY", "");
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);

    const { GET } = await import("./route");
    const response = await GET();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: "ZABY_CONFIG_MISSING",
        message: "Zaby server configuration is incomplete.",
      },
    });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("does not expose an upstream error body", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response(`invalid key ${API_KEY}`, { status: 401 }),
      ),
    );

    const { GET } = await import("./route");
    const response = await GET();
    const body = await response.text();

    expect(response.status).toBe(502);
    expect(JSON.parse(body)).toEqual({
      error: {
        code: "ZABY_AGENT_DISCOVERY_FAILED",
        message: "Unable to load available Zaby agents.",
      },
    });
    expect(body).not.toContain(API_KEY);
  });
});
