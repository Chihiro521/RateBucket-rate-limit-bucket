export type PlatformId =
  | "grok"
  | "claude"
  | "chatgpt"
  | "kimi"
  | "gemini"
  | "perplexity"
  | "muse";

export type UsageSource = "api" | "intercepted" | "estimate" | "unknown";

export type Confidence = "high" | "medium" | "low";

export type ImageGenerationSignal = {
  kind: "daily_limit";
  evidence: "assistant";
  cooldownSeconds?: number;
} | { kind: "success"; evidence: "server" };

export type UsageMeter = {
  key: string;
  label: string;
  workspace?: {
    kind: "personal" | "workspace";
    name?: string;
    plan?: string;
  };
  displayValue?: string;
  modelName?: string;
  requestKind?: string;
  remaining?: number | null;
  total?: number | null;
  used?: number | null;
  usedPercent?: number | null;
  remainingPercent?: number | null;
  resetAt?: string | number | null;
  resetAfterSeconds?: number | null;
  windowSeconds?: number | null;
  chatGptPlan?: string;
  creditScope?: "personal" | "workspace";
  source: UsageSource;
  confidence: Confidence;
  metricKind?: "quota" | "balance" | "subscription";
  unit?: "count" | "percent" | "credits" | "bytes" | "usd";
  quotaState?: "blocked" | "unknown";
  imageLimit?: true;
  requestStartedAt?: number;
  observedAt?: number;
  rawKind?: string;
};

export type UsageSnapshot = {
  platform: PlatformId;
  meters: UsageMeter[];
  source: UsageSource;
  updatedAt: number;
  checkedAt?: number;
  scopeKey?: string;
  cacheAgeMs?: number;
  status: "ok" | "partial" | "unknown" | "error";
  errorMessage?: string;
  errorCode?: UsageError["code"];
  debug?: {
    endpoint?: string;
    parser?: string;
  };
};

export type UsageError = {
  code:
    | "UNAUTHORIZED"
    | "RATE_LIMITED"
    | "NETWORK_ERROR"
    | "PARSER_ERROR"
    | "ENDPOINT_CHANGED"
    | "UNKNOWN";
  message: string;
  status?: number;
};

export type EndpointKey =
  | "grok:credits-config"
  | "claude:organizations"
  | "claude:usage"
  | "chatgpt:conversationInit"
  | "chatgpt:whamUsage"
  | "chatgpt:codexUsage"
  | "chatgpt:whamTasksRateLimit"
  | "chatgpt:accountsCheck"
  | "chatgpt:creditBalance"
  | "chatgpt:libraryStorage"
  | "chatgpt:imageGeneration"
  | "gemini:usageBatchExecute"
  | "kimi:subscription"
  | "perplexity:rateLimitAll"
  | "muse:subscription";

export type BridgeAction = "fetchUsage" | "enableIntercept";

export type BridgeRequest = {
  source: "ai-usage-floating-monitor";
  direction: "content-to-main";
  requestId: string;
  action: BridgeAction;
  platform: PlatformId;
  endpointKey?: EndpointKey;
  payload?: unknown;
};

export type BridgeResponse = {
  source: "ai-usage-floating-monitor";
  direction: "main-to-content";
  requestId: string;
  ok: boolean;
  platform: PlatformId;
  endpointKey?: EndpointKey;
  json?: unknown;
  scopeKey?: string;
  requestStartedAt?: number;
  observedAt?: number;
  text?: string;
  error?: {
    code?: UsageError["code"];
    status?: number;
    message: string;
  };
};

export type InterceptedUsageMessage = {
  source: "ai-usage-floating-monitor";
  direction: "main-to-content";
  kind: "interceptedUsage";
  platform: PlatformId;
  endpointKey?: EndpointKey;
  url: string;
  json: unknown;
  text?: string;
  ts: number;
  requestStartedAt?: number;
  scopeKey?: string;
};

export type UsageEndpointFetcher = (
  endpointKey: EndpointKey,
  payload?: unknown
) => Promise<BridgeResponse>;
