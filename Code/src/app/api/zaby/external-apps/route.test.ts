import { afterEach, describe, expect, it, vi } from "vitest";

const API_KEY = "zaby_pk_server_only";

describe("GET /api/zaby/external-apps", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns only sanitized active external apps in stable order", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubEnv("ZABY_BASE_URL", "https://api.example.test");
    const upstream = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: "app-2",
            name: "Website",
            slug: "website",
            status: "ACTIVE",
            allowedOrigins: ["https://secret.example"],
          },
          {
            id: "app-1",
            name: "Help Center",
            slug: "help-center",
            status: "ACTIVE",
            tokenPolicy: { maxUses: 999 },
          },
          {
            id: "app-3",
            name: "Suspended",
            slug: "suspended",
            status: "SUSPENDED",
          },
          { id: "invalid", name: "Missing slug", status: "ACTIVE" },
        ],
      }),
    );
    vi.stubGlobal("fetch", upstream);

    const { GET } = await import("./route");
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      externalApps: [
        { id: "app-1", name: "Help Center", slug: "help-center" },
        { id: "app-2", name: "Website", slug: "website" },
      ],
    });
    expect(upstream).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/provisioning/managed-agents/external-apps?status=ACTIVE",
      expect.objectContaining({
        cache: "no-store",
        headers: { "x-zaby-api-key": API_KEY },
      }),
    );
  });

  it("returns a safe upstream error", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("secret", { status: 401 })),
    );

    const { GET } = await import("./route");
    const response = await GET();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: {
        code: "ZABY_EXTERNAL_APP_DISCOVERY_FAILED",
        message: "Unable to load active Zaby external apps.",
      },
    });
  });
});
