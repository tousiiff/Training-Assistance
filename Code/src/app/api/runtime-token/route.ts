import { Zaby } from "@zaby-ai/sdk";

import { errorJson, noStoreJson } from "../../../lib/zaby/http";
import {
  getCompatibleRuntimePolicy,
  getZabyServerConfig,
  isAvailableDeployment,
  isAvailableExternalApp,
} from "../../../lib/zaby/server";

export const runtime = "nodejs";

type RuntimeTokenRequest = {
  displayName: string;
  externalUserId: string;
  externalSessionId: string;
  externalAppId: string;
  deploymentId: string;
  quotaPolicyId: string;
};

type MintedRuntimeToken = {
  token: string;
  expiresAt: string | Date;
  rotateAfterSeconds?: number;
  remainingUses?: number;
  tokenFamilyId?: string;
  agentSessionId?: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const input = await readRuntimeTokenRequest(request);
  if (!input) {
    return errorJson(
      "INVALID_RUNTIME_TOKEN_REQUEST",
      "Enter a name and select a valid agent.",
      400,
    );
  }

  try {
    if (!(await isAvailableExternalApp(input.externalAppId))) {
      return errorJson(
        "EXTERNAL_APP_NOT_AVAILABLE",
        "The selected external app is not available.",
        403,
      );
    }
    if (!(await isAvailableDeployment(input.deploymentId))) {
      return errorJson(
        "AGENT_NOT_AVAILABLE",
        "The selected agent is not available.",
        403,
      );
    }
    const policy = await getCompatibleRuntimePolicy({
      quotaPolicyId: input.quotaPolicyId,
      externalAppId: input.externalAppId,
      deploymentId: input.deploymentId,
    });
    if (!policy) {
      return errorJson(
        "RUNTIME_POLICY_NOT_AVAILABLE",
        "The selected runtime policy is not available for this app and agent.",
        403,
      );
    }
    if (!policy) {
      return errorJson(
        "RUNTIME_POLICY_NOT_AVAILABLE",
        "The selected runtime policy is not available for this app and agent.",
        403,
      );
    }

    const { apiKey, apiOrigin } = getZabyServerConfig();
    const zaby = new Zaby({ apiKey, config: { apiOrigin } });

    const ttlSeconds = Math.max(900, policy.tokenTtlSeconds);
    const maxUses = Math.max(5, policy.maxUsesPerToken);

    const token = (await zaby.runtimeTokens.create({
      externalAppId: input.externalAppId,
      deploymentId: input.deploymentId,
      quotaPolicyId: input.quotaPolicyId,
      uniqueId: input.externalUserId,
      externalUserId: input.externalUserId,
      externalSessionId: input.externalSessionId,
      displayName: input.displayName,
      channel: "web",
      ttlSeconds,
      maxUses,
    })) as MintedRuntimeToken;

    return noStoreJson({
      token: token.token,
      expiresAt: dateString(token.expiresAt),
      ...(token.rotateAfterSeconds !== undefined
        ? { rotateAfterSeconds: token.rotateAfterSeconds }
        : {}),
      ...(token.remainingUses !== undefined
        ? { remainingUses: token.remainingUses }
        : {}),
      ...(token.tokenFamilyId ? { tokenFamilyId: token.tokenFamilyId } : {}),
      ...(token.agentSessionId ? { agentSessionId: token.agentSessionId } : {}),
    });
  } catch (error) {
    if (hasStatus(error, 403)) {
      return errorJson(
        "AGENT_NOT_AVAILABLE_FOR_EXTERNAL_APP",
        "The selected agent is not enabled for this external app. Choose another agent.",
        403,
      );
    }
    return errorJson(
      "RUNTIME_TOKEN_MINT_FAILED",
      "Unable to create a Zaby runtime session.",
      502,
    );
  }
}

function hasStatus(error: unknown, status: number) {
  return (
    error !== null &&
    typeof error === "object" &&
    "status" in error &&
    error.status === status
  );
}

async function readRuntimeTokenRequest(
  request: Request,
): Promise<RuntimeTokenRequest | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(body)) {
    return null;
  }

  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim() : "";
  const externalUserId = stringValue(body.externalUserId);
  const externalSessionId = stringValue(body.externalSessionId);
  const externalAppId = stringValue(body.externalAppId);
  const deploymentId = stringValue(body.deploymentId);
  const quotaPolicyId = stringValue(body.quotaPolicyId);
  if (
    !displayName ||
    displayName.length > 180 ||
    !isUuid(externalUserId) ||
    !isUuid(externalSessionId) ||
    !isUuid(externalAppId) ||
    !isUuid(deploymentId) ||
    !isUuid(quotaPolicyId)
  ) {
    return null;
  }

  return {
    displayName,
    externalUserId,
    externalSessionId,
    externalAppId,
    deploymentId,
    quotaPolicyId,
  };
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function dateString(value: string | Date) {
  return value instanceof Date ? value.toISOString() : value;
}
