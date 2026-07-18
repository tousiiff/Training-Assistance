export type AvailableAgent = {
  agentId: string;
  deploymentId: string;
  name: string;
  runtimeUrl: string;
  description?: string;
};

export type AvailableExternalApp = {
  id: string;
  name: string;
  slug: string;
};

export type AvailableRuntimePolicy = {
  id: string;
  name: string;
  externalAppId: string | null;
  deploymentId: string | null;
  tokenTtlSeconds: number;
  maxUsesPerToken: number;
  maxConcurrentRuns: number;
  autoRotateEnabled: boolean;
  rotateBeforeExpirySeconds: number;
  periodTokenLimit: string | null;
  dailyTokenLimit: string | null;
  rollingFiveHourTokenLimit: string | null;
};

export type ApiErrorPayload = {
  error: {
    code: string;
    message: string;
  };
};

export type StarterSession = {
  displayName: string;
  externalUserId: string;
  externalSessionId: string;
  threadId: string;
  externalApp: AvailableExternalApp;
  agent: AvailableAgent;
  runtimePolicy: AvailableRuntimePolicy;
};
