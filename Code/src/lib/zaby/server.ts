import { isRuntimePolicyCompatible } from "./runtime-policy";
import type {
  AvailableAgent,
  AvailableExternalApp,
  AvailableRuntimePolicy,
} from "./types";

const DEFAULT_API_ORIGIN = "https://genapi.zaby.io";

export class ZabyStarterError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ZabyStarterError";
  }
}

export function getZabyServerConfig() {
  const apiKey = process.env.ZABY_API_KEY?.trim();
  if (!apiKey) {
    throw new ZabyStarterError(
      "ZABY_CONFIG_MISSING",
      "Zaby server configuration is incomplete.",
      500,
    );
  }

  return {
    apiKey,
    apiOrigin: trimTrailingSlash(
      process.env.ZABY_BASE_URL?.trim() || DEFAULT_API_ORIGIN,
    ),
  };
}

export async function getAvailableAgents(): Promise<AvailableAgent[]> {
  const { apiKey, apiOrigin } = getZabyServerConfig();
  const response = await fetch(
    `${apiOrigin}/api/v1/provisioning/agentic-os/agents?status=ACTIVE&limit=100`,
    {
      cache: "no-store",
      headers: { "x-zaby-api-key": apiKey },
    },
  );
  if (!response.ok) {
    throw new ZabyStarterError(
      "ZABY_AGENT_DISCOVERY_FAILED",
      "Unable to load available Zaby agents.",
      502,
    );
  }

  const payload = (await response.json()) as { items?: unknown[] };
  return (Array.isArray(payload.items) ? payload.items : [])
    .flatMap(toAvailableAgent)
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        left.deploymentId.localeCompare(right.deploymentId),
    );
}

export async function getAvailableExternalApps(): Promise<
  AvailableExternalApp[]
> {
  const { apiKey, apiOrigin } = getZabyServerConfig();
  const response = await fetch(
    `${apiOrigin}/api/v1/provisioning/managed-agents/external-apps?status=ACTIVE`,
    {
      cache: "no-store",
      headers: { "x-zaby-api-key": apiKey },
    },
  );
  if (!response.ok) {
    throw new ZabyStarterError(
      "ZABY_EXTERNAL_APP_DISCOVERY_FAILED",
      "Unable to load active Zaby external apps.",
      502,
    );
  }

  const payload = (await response.json()) as { items?: unknown[] };
  return (Array.isArray(payload.items) ? payload.items : [])
    .flatMap(toAvailableExternalApp)
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
    );
}

export async function isAvailableExternalApp(externalAppId: string) {
  return (await getAvailableExternalApps()).some(
    (externalApp) => externalApp.id === externalAppId,
  );
}

export async function getAvailableRuntimePolicies(): Promise<
  AvailableRuntimePolicy[]
> {
  const { apiKey, apiOrigin } = getZabyServerConfig();
  const response = await fetch(
    `${apiOrigin}/api/v1/provisioning/managed-agents/runtime-token-policies?activeOnly=true`,
    {
      cache: "no-store",
      headers: { "x-zaby-api-key": apiKey },
    },
  );
  if (!response.ok) {
    throw new ZabyStarterError(
      "ZABY_RUNTIME_POLICY_DISCOVERY_FAILED",
      "Unable to load active Zaby runtime policies.",
      502,
    );
  }

  const payload = (await response.json()) as { items?: unknown[] };
  return (Array.isArray(payload.items) ? payload.items : [])
    .flatMap(toAvailableRuntimePolicy)
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
    );
}

export async function getCompatibleRuntimePolicy(input: {
  quotaPolicyId: string;
  externalAppId: string;
  deploymentId: string;
}) {
  return (await getAvailableRuntimePolicies()).find(
    (policy) =>
      policy.id === input.quotaPolicyId &&
      isRuntimePolicyCompatible(
        policy,
        input.externalAppId,
        input.deploymentId,
      ),
  );
}

export async function isAvailableDeployment(deploymentId: string) {
  return (await getAvailableAgents()).some(
    (agent) => agent.deploymentId === deploymentId,
  );
}

export interface ZabySpeechTranscriptionInput {
  audio: string;
  task?: "transcribe" | "translate";
  language?: string;
  vadFilter?: boolean;
}

export async function transcribeZabyAudio(
  input: ZabySpeechTranscriptionInput,
) {
  const { apiKey, apiOrigin } = getZabyServerConfig();
  const response = await fetch(
    `${apiOrigin}/api/v1/provisioning/stt/transcriptions`,
    {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-zaby-api-key": apiKey,
      },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) {
    throw new ZabyStarterError(
      "ZABY_STT_FAILED",
      "Unable to transcribe the recording.",
      response.status >= 400 && response.status < 500 ? response.status : 502,
    );
  }
  const payload = (await response.json()) as Record<string, unknown>;
  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!text) {
    throw new ZabyStarterError(
      "ZABY_STT_EMPTY",
      "No speech was detected. Please try again.",
      422,
    );
  }
  return {
    model: typeof payload.model === "string" ? payload.model : "unknown",
    text,
    ...(typeof payload.word_count === "number"
      ? { word_count: payload.word_count }
      : {}),
    ...(isRecord(payload.transcription_info)
      ? { transcription_info: payload.transcription_info }
      : {}),
  };
}

function toAvailableAgent(value: unknown): AvailableAgent[] {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string"
  ) {
    return [];
  }
  const deployment = Array.isArray(value.activeDeployments)
    ? value.activeDeployments.find(
        (candidate) =>
          isRecord(candidate) &&
          candidate.status === "ACTIVE" &&
          typeof candidate.id === "string",
      )
    : undefined;
  if (!isRecord(deployment) || typeof deployment.id !== "string") {
    return [];
  }
  const runtimeUrl = deploymentRuntimeUrl(deployment);
  if (!runtimeUrl) {
    return [];
  }

  return [
    {
      agentId: value.id,
      deploymentId: deployment.id,
      name: value.name,
      runtimeUrl,
      ...(typeof value.description === "string" && value.description.trim()
        ? { description: value.description.trim() }
        : {}),
    },
  ];
}

function toAvailableExternalApp(value: unknown): AvailableExternalApp[] {
  if (
    !isRecord(value) ||
    value.status !== "ACTIVE" ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.slug !== "string"
  ) {
    return [];
  }
  return [{ id: value.id, name: value.name, slug: value.slug }];
}

function toAvailableRuntimePolicy(value: unknown): AvailableRuntimePolicy[] {
  if (
    !isRecord(value) ||
    value.status !== "ACTIVE" ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    !nullableString(value.externalAppId) ||
    !nullableString(value.deploymentId) ||
    !positiveInteger(value.tokenTtlSeconds) ||
    !positiveInteger(value.maxUsesPerToken) ||
    !positiveInteger(value.maxConcurrentRuns) ||
    typeof value.autoRotateEnabled !== "boolean" ||
    !positiveInteger(value.rotateBeforeExpirySeconds)
  ) {
    return [];
  }
  return [
    {
      id: value.id,
      name: value.name,
      externalAppId: value.externalAppId,
      deploymentId: value.deploymentId,
      tokenTtlSeconds: value.tokenTtlSeconds,
      maxUsesPerToken: value.maxUsesPerToken,
      maxConcurrentRuns: value.maxConcurrentRuns,
      autoRotateEnabled: value.autoRotateEnabled,
      rotateBeforeExpirySeconds: value.rotateBeforeExpirySeconds,
      periodTokenLimit: decimalString(value.periodTokenLimit),
      dailyTokenLimit: decimalString(value.dailyTokenLimit),
      rollingFiveHourTokenLimit: decimalString(value.rollingFiveHourTokenLimit),
    },
  ];
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function decimalString(value: unknown) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  return null;
}

function deploymentRuntimeUrl(deployment: Record<string, unknown>) {
  const metadata = isRecord(deployment.metadata) ? deployment.metadata : null;
  const cloudflare =
    metadata && isRecord(metadata.cloudflare) ? metadata.cloudflare : null;
  if (!cloudflare || typeof cloudflare.runtimeUrl !== "string") {
    return null;
  }
  try {
    const url = new URL(cloudflare.runtimeUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}
