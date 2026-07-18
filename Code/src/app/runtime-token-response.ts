export type RuntimeTokenResponse = {
  token?: string;
  expiresAt?: string;
  rotateAfterSeconds?: number;
  remainingUses?: number;
  tokenFamilyId?: string;
  agentSessionId?: string;
  error?: {
    code: string;
    message: string;
  };
};

export async function readRuntimeTokenResponse(
  response: Response,
): Promise<RuntimeTokenResponse> {
  const text = await response.text();
  if (!text.trim()) {
    return invalidResponse(
      `Runtime token endpoint returned an empty response (HTTP ${response.status}).`,
    );
  }

  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return invalidResponse(
        `Runtime token endpoint returned invalid JSON (HTTP ${response.status}).`,
      );
    }
    return parsed as RuntimeTokenResponse;
  } catch {
    return invalidResponse(
      `Runtime token endpoint returned invalid JSON (HTTP ${response.status}).`,
    );
  }
}

function invalidResponse(message: string): RuntimeTokenResponse {
  return { error: { code: "INVALID_RUNTIME_TOKEN_RESPONSE", message } };
}
