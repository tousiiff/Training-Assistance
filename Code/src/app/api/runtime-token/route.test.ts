import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createToken: vi.fn(),
  getCompatibleRuntimePolicy: vi.fn(),
  isAvailableExternalApp: vi.fn(),
  isAvailableDeployment: vi.fn(),
}));

vi.mock("@zaby-ai/sdk", () => ({
  Zaby: class {
    runtimeTokens = { create: mocks.createToken };
  },
}));

vi.mock("../../../lib/zaby/server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../lib/zaby/server")>();
  return {
    ...actual,
    getCompatibleRuntimePolicy: mocks.getCompatibleRuntimePolicy,
    isAvailableExternalApp: mocks.isAvailableExternalApp,
    isAvailableDeployment: mocks.isAvailableDeployment,
  };
});

const validRequest = {
  displayName: " Ada ",
  externalUserId: "22222222-2222-4222-8222-222222222222",
  externalSessionId: "33333333-3333-4333-8333-333333333333",
  externalAppId: "44444444-4444-4444-8444-444444444444",
  deploymentId: "11111111-1111-4111-8111-111111111111",
  quotaPolicyId: "66666666-6666-4666-8666-666666666666",
};

describe("POST /api/runtime-token", () => {
  beforeEach(() => {
    vi.stubEnv("ZABY_API_KEY", "zaby_pk_server_only");
    mocks.isAvailableExternalApp.mockResolvedValue(true);
    mocks.isAvailableDeployment.mockResolvedValue(true);
    mocks.getCompatibleRuntimePolicy.mockResolvedValue({
      id: validRequest.quotaPolicyId,
      tokenTtlSeconds: 65,
      maxUsesPerToken: 1,
    });
    mocks.createToken.mockResolvedValue({
      token: "runtime-secret",
      tokenType: "Bearer",
      expiresAt: "2026-07-17T12:10:00.000Z",
      rotateAfterSeconds: 300,
      remainingUses: 20,
      tokenFamilyId: "family-1",
      agentSessionId: "agent-session-1",
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("validates deployment access and mints a scoped token", async () => {
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(mocks.isAvailableDeployment).toHaveBeenCalledWith(
      validRequest.deploymentId,
    );
    expect(mocks.isAvailableExternalApp).toHaveBeenCalledWith(
      validRequest.externalAppId,
    );
    expect(mocks.createToken).toHaveBeenCalledWith({
      externalAppId: validRequest.externalAppId,
      deploymentId: validRequest.deploymentId,
      quotaPolicyId: validRequest.quotaPolicyId,
      uniqueId: validRequest.externalUserId,
      externalUserId: validRequest.externalUserId,
      externalSessionId: validRequest.externalSessionId,
      displayName: "Ada",
      channel: "web",
      ttlSeconds: 900,
      maxUses: 5,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      token: "runtime-secret",
      expiresAt: "2026-07-17T12:10:00.000Z",
      rotateAfterSeconds: 300,
      remainingUses: 20,
      tokenFamilyId: "family-1",
      agentSessionId: "agent-session-1",
    });
  });

  it("rejects a policy that is not compatible with the selected app and deployment", async () => {
    mocks.getCompatibleRuntimePolicy.mockResolvedValue(undefined);
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(mocks.getCompatibleRuntimePolicy).toHaveBeenCalledWith({
      quotaPolicyId: validRequest.quotaPolicyId,
      externalAppId: validRequest.externalAppId,
      deploymentId: validRequest.deploymentId,
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: {
        code: "RUNTIME_POLICY_NOT_AVAILABLE",
        message:
          "The selected runtime policy is not available for this app and agent.",
      },
    });
    expect(mocks.createToken).not.toHaveBeenCalled();
  });

  it("rejects malformed input before checking deployment access", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      jsonRequest({ ...validRequest, displayName: "" }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: "INVALID_RUNTIME_TOKEN_REQUEST",
        message: "Enter a name and select a valid agent.",
      },
    });
    expect(mocks.isAvailableDeployment).not.toHaveBeenCalled();
    expect(mocks.isAvailableExternalApp).not.toHaveBeenCalled();
    expect(mocks.createToken).not.toHaveBeenCalled();
  });

  it("rejects an external app that is not active for the API key", async () => {
    mocks.isAvailableExternalApp.mockResolvedValue(false);
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: {
        code: "EXTERNAL_APP_NOT_AVAILABLE",
        message: "The selected external app is not available.",
      },
    });
    expect(mocks.isAvailableDeployment).not.toHaveBeenCalled();
    expect(mocks.createToken).not.toHaveBeenCalled();
  });

  it("rejects a deployment that is not available to the API key", async () => {
    mocks.isAvailableDeployment.mockResolvedValue(false);
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: {
        code: "AGENT_NOT_AVAILABLE",
        message: "The selected agent is not available.",
      },
    });
    expect(mocks.createToken).not.toHaveBeenCalled();
  });

  it("returns a safe error when token minting fails", async () => {
    mocks.createToken.mockRejectedValue(new Error("upstream secret"));
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: {
        code: "RUNTIME_TOKEN_MINT_FAILED",
        message: "Unable to create a Zaby runtime session.",
      },
    });
  });

  it("explains when the agent is not enabled for the external app", async () => {
    mocks.createToken.mockRejectedValue(
      Object.assign(new Error("upstream authorization details"), {
        status: 403,
      }),
    );
    const { POST } = await import("./route");
    const response = await POST(jsonRequest(validRequest));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: {
        code: "AGENT_NOT_AVAILABLE_FOR_EXTERNAL_APP",
        message:
          "The selected agent is not enabled for this external app. Choose another agent.",
      },
    });
  });
});

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/runtime-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
