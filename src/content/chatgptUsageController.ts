import { CHATGPT_USAGE_ENDPOINTS, hasChatGptFeatureList, normalizeChatGptEndpoint } from "../platforms/chatgpt";
import { activeCreditScope } from "../platforms/chatgptCredits";
import { IMAGE_GENERATION_KEY, imageLimitMeter, imageSignal } from "../platforms/chatgptImage";
import { expireImageLimit, mergeUsageSnapshots, shouldRetainMeter } from "../platforms/merge";
import { CHATGPT_SUBSCRIPTION_REFRESH_MS, currentChatGptMeters, hasMeaningfulValue } from "../platforms/presentation";
import type { BridgeResponse, EndpointKey, UsageEndpointFetcher, UsageMeter, UsageSnapshot } from "../platforms/types";
import { sameUsageValues } from "./usagePolling";
import { asRecord } from "../utils/safeJson";
import type { Observation } from "./mascot/quota";

export const CHATGPT_REFRESH_MS = 30_000;
export const CHATGPT_OPERATION_INTERVAL_MS = 5_000;
type Reason = "startup" | "poll" | "manual" | "operation";
type EndpointState = { lastSuccess: number; retryAt: number; failures: number; failedRequest?: number; flight?: Promise<void> };
type Options = {
  fetcher: UsageEndpointFetcher;
  onSnapshot: (snapshot: UsageSnapshot | null, previousKeys?: string[], origin?: Observation) => void;
  onLoading: (loading: boolean) => void;
  readCache: (scope: string) => Promise<UsageSnapshot | null>;
  writeCache: (snapshot: UsageSnapshot) => Promise<void>;
  now?: () => number;
};

// Keep transient query errors out of the saved readings. An image refusal
// captured from an assistant reply does not belong to the feature-list query.
function readingEndpoint(meter: UsageMeter): EndpointKey | undefined {
  if (meter.imageLimit || meter.rawKind === "chatgpt.image_recovery") return;
  if (meter.rawKind === "chatgpt.subscription") return "chatgpt:accountsCheck";
  if (meter.key === "chatgpt:libraryStorage" || meter.key === "chatgpt:creditBalance") return meter.key;
  if (meter.key.startsWith("limits_progress:")) return "chatgpt:conversationInit";
  if (/^(wham|codex|tasks):/.test(meter.key)) return "chatgpt:whamUsage";
}

export class ChatGptUsageController {
  private snapshot: UsageSnapshot | null = null;
  private scope?: string;
  private latestScopedRequest = -Infinity;
  private epoch = 0;
  private states = new Map<EndpointKey, EndpointState>();
  private lastOperation = -Infinity;
  private lastImageRequest = 0;
  private lastImageObservation = 0;
  private loading = 0;
  private scopeLoad?: Promise<void>;
  private subscriptionTimer?: ReturnType<typeof setTimeout>;
  private writes = Promise.resolve();
  private disposed = false;
  private now: () => number;

  constructor(private options: Options) { this.now = options.now ?? Date.now; }

  reset(): void {
    clearTimeout(this.subscriptionTimer);
    this.subscriptionTimer = undefined;
    this.epoch++;
    this.scope = undefined;
    this.latestScopedRequest = -Infinity;
    this.scopeLoad = undefined;
    this.snapshot = null;
    this.states.clear();
    this.loading = 0;
    this.options.onLoading(false);
    this.lastOperation = -Infinity;
    this.lastImageRequest = 0;
    this.lastImageObservation = 0;
    this.options.onSnapshot(null);
  }

  destroy(): void { clearTimeout(this.subscriptionTimer); this.disposed = true; this.epoch++; }

  async refresh(reason: Reason = "poll"): Promise<void> {
    if (this.disposed) return;
    if (this.loading > 0 && (reason === "manual" || reason === "operation")) {
      await Promise.all([...this.states.values()].flatMap((state) => state.flight ? [state.flight] : []));
      return;
    }
    const now = this.now();
    if (reason === "operation" || reason === "manual") {
      if (now - this.lastOperation < CHATGPT_OPERATION_INTERVAL_MS) return;
      this.lastOperation = now;
    }
    const epoch = this.epoch;
    const queries: Promise<void>[] = [];
    const credits = this.refreshCredits(reason === "manual");
    if (credits) queries.push(credits);
    if (this.scope && (reason === "manual" || (reason === "poll" && !this.subscriptionTimer))) {
      const check = this.refreshSubscriptions(reason === "manual");
      if (check) queries.push(check);
    }
    for (const key of CHATGPT_USAGE_ENDPOINTS) {
      const state = this.state(key);
      if (state.flight) { queries.push(state.flight); continue; }
      if (state.retryAt > now) continue;
      if (reason === "poll" && state.lastSuccess > 0 && now - state.lastSuccess < CHATGPT_REFRESH_MS) continue;
      const flight = this.query(key, state, epoch);
      state.flight = flight;
      void flight.finally(() => { if (state.flight === flight) state.flight = undefined; });
      queries.push(flight);
    }
    if (!queries.length) { this.publish(); return; }
    this.loading++;
    this.options.onLoading(true);
    try {
      await Promise.all(queries);
      if (epoch === this.epoch && !this.disposed) {
        if (!this.snapshot) this.snapshot = this.empty();
        this.snapshot = { ...this.snapshot, checkedAt: this.now() };
        this.publish();
      }
    } finally {
      if (epoch === this.epoch && !this.disposed) {
        this.loading--;
        this.options.onLoading(this.loading > 0);
      }
    }
  }

  async acceptIntercept(key: EndpointKey, json: unknown, observedAt: number, requestedAt = observedAt, scope?: string): Promise<void> {
    const epoch = this.epoch;
    if (key === "chatgpt:creditBalance" && (!scope || (this.scope && this.scope !== scope))) return;
    if (this.scope && !scope) return;
    if (!await this.adoptScope(scope, requestedAt)) return;
    if (this.disposed || epoch !== this.epoch || (scope && scope !== this.scope)) return;
    if (key === "chatgpt:imageGeneration") {
      const signal = imageSignal(json);
      if (!signal) return;
      const previous = this.snapshot?.meters.find((meter) => meter.key === IMAGE_GENERATION_KEY);
      const newestRequest = Math.max(this.lastImageRequest, previous?.requestStartedAt ?? 0);
      if (requestedAt < newestRequest || (requestedAt === newestRequest && observedAt < this.lastImageObservation)) return;
      this.lastImageRequest = requestedAt;
      this.lastImageObservation = observedAt;
      if (signal.kind === "success" && !previous) return;
      const snapshot = this.snapshot ?? this.empty();
      const meters = snapshot.meters.filter((item) => item.key !== IMAGE_GENERATION_KEY);
      if (signal.kind === "daily_limit") meters.push(...this.stamp([imageLimitMeter(signal)], observedAt, requestedAt));
      this.snapshot = { ...snapshot, source: "intercepted", updatedAt: Math.max(snapshot.updatedAt, observedAt),
        meters };
      this.publish(signal.kind === "success", { image: signal.kind, at: observedAt });
      return;
    }
    const meters = this.stamp(normalizeChatGptEndpoint(key, json, "intercepted"), observedAt, requestedAt);
    this.clearUnavailableCredits(key, json, meters, requestedAt);
    if (!meters.length && !(key === "chatgpt:conversationInit" && hasChatGptFeatureList(json))) return;
    const state = this.state(key);
    state.lastSuccess = Math.max(state.lastSuccess, observedAt);
    state.retryAt = 0;
    state.failures = 0;
    this.accept(meters, observedAt);
    if (key === "chatgpt:accountsCheck" || key === "chatgpt:whamUsage" || key === "chatgpt:codexUsage") {
      await this.refreshCredits();
    }
  }

  private refreshCredits(force = false): Promise<void> | undefined {
    if (!this.scope || activeCreditScope(this.snapshot?.meters ?? []) !== "workspace") return;
    const key = "chatgpt:creditBalance";
    const state = this.state(key);
    if (state.flight) return state.flight;
    const now = this.now();
    if (state.retryAt > now || (!force && state.lastSuccess && now - state.lastSuccess < CHATGPT_REFRESH_MS)) return;
    const flight = this.query(key, state, this.epoch);
    state.flight = flight;
    void flight.finally(() => { if (state.flight === flight) state.flight = undefined; });
    return flight;
  }

  private clearUnavailableCredits(key: EndpointKey, json: unknown, meters: UsageMeter[], started: number): void {
    if (key === "chatgpt:creditBalance" && !meters.length) this.clearCreditMeter(key, started);
    if (key !== "chatgpt:whamUsage" && key !== "chatgpt:codexUsage") return;
    // Some usage responses omit whole sections. Only an explicit removal clears them.
    const usage = asRecord(json);
    if (usage?.spend_control === null || asRecord(usage?.spend_control)?.individual_limit === null) {
      this.clearCreditMeter("wham:memberLimit", started);
    }
    if (usage?.credits === null || asRecord(usage?.credits)?.balance === null && !meters.some((m) => m.key === "wham:credits")) {
      this.clearCreditMeter("wham:credits", started);
    }
  }

  private clearCreditMeter(key: string, started: number): void {
    if (!this.snapshot) return;
    const meters = this.snapshot.meters.filter((m) => m.key !== key ||
      (m.requestStartedAt ?? m.observedAt ?? 0) > started);
    if (meters.length === this.snapshot.meters.length) return;
    this.snapshot = { ...this.snapshot, meters };
    this.publish(true);
  }

  private refreshSubscriptions(force: boolean): Promise<void> | undefined {
    const key = "chatgpt:accountsCheck";
    const state = this.state(key);
    if (state.flight) return state.flight;
    const now = this.now();
    if (state.retryAt > now) return;
    const crossed = this.snapshot?.meters.some((meter) => {
      if (meter.rawKind !== "chatgpt.subscription" || typeof meter.resetAt !== "string") return false;
      const due = Date.parse(meter.resetAt);
      return state.lastSuccess < due && due <= now;
    });
    if (!force && !crossed && state.lastSuccess && now - state.lastSuccess < CHATGPT_SUBSCRIPTION_REFRESH_MS) return;
    const flight = this.query(key, state, this.epoch);
    state.flight = flight;
    void flight.finally(() => { if (state.flight === flight) state.flight = undefined; });
    return flight;
  }

  private state(key: EndpointKey): EndpointState {
    let state = this.states.get(key);
    if (!state) { state = { lastSuccess: 0, retryAt: 0, failures: 0 }; this.states.set(key, state); }
    return state;
  }

  private async adoptScope(scope: string | undefined, started: number): Promise<boolean> {
    if (!scope) return true;
    if (scope !== this.scope && started < this.latestScopedRequest) return false;
    this.latestScopedRequest = Math.max(started, this.latestScopedRequest);
    if (this.scope === scope) {
      const load = this.scopeLoad;
      await load;
      return this.scopeLoad === load;
    }
    const epoch = this.epoch;
    if (this.scope) this.states.clear();
    this.scope = scope;
    // Give the page's own accounts check a chance to arrive before a fallback.
    clearTimeout(this.subscriptionTimer);
    this.subscriptionTimer = setTimeout(() => {
      this.subscriptionTimer = undefined;
      if (!this.disposed && this.scope === scope) void this.refreshSubscriptions(false);
    }, 2_000);
    this.snapshot = null;
    this.options.onSnapshot(null);
    this.lastImageRequest = 0;
    this.lastImageObservation = 0;
    const load = this.options.readCache(scope).then((cached) => {
      if (epoch !== this.epoch || this.scopeLoad !== load || this.disposed) return;
      if (cached?.scopeKey === scope) {
        this.snapshot = cached;
        this.publish(false, "cache");
      }
    }).catch(() => undefined);
    this.scopeLoad = load;
    await load;
    return this.scopeLoad === load;
  }

  private async query(key: EndpointKey, state: EndpointState, epoch: number): Promise<void> {
    const started = this.now();
    let response: BridgeResponse;
    try { response = await this.options.fetcher(key); }
    catch { response = { source: "ai-usage-floating-monitor", direction: "main-to-content", requestId: "failed", platform: "chatgpt", ok: false }; }
    if (epoch !== this.epoch || this.disposed) return;
    if (this.states.get(key) !== state) return;
    if (key === "chatgpt:creditBalance" && response.ok && response.scopeKey !== this.scope) return;
    if (response.ok) {
      if (this.scope && !response.scopeKey) return;
      if (!await this.adoptScope(response.scopeKey, response.requestStartedAt ?? started)) return;
      if (epoch !== this.epoch || this.disposed || (response.scopeKey && response.scopeKey !== this.scope)) return;
      // If this request discovered a workspace switch, retain its own state
      // while the other flights still belong to the previous workspace.
      if (!this.states.has(key)) this.states.set(key, state);
      const observedAt = response.observedAt ?? this.now();
      const meters = this.stamp(normalizeChatGptEndpoint(key, response.json), observedAt, response.requestStartedAt ?? started);
      this.clearUnavailableCredits(key, response.json, meters, response.requestStartedAt ?? started);
      if (meters.length || (key === "chatgpt:conversationInit" && hasChatGptFeatureList(response.json))) {
        state.lastSuccess = observedAt;
        state.retryAt = 0;
        state.failures = 0;
        this.accept(meters, observedAt);
        if (key === "chatgpt:accountsCheck" || key === "chatgpt:whamUsage") await this.refreshCredits();
        return;
      }
    }
    // A passive response received during this request is newer than its failure.
    if (state.lastSuccess > started) return;
    state.failures++;
    state.failedRequest = started;
    const status = response.error?.status;
    const denied = status === 403 || status === 404 || (key === "chatgpt:creditBalance" && status === 401);
    if (key === "chatgpt:creditBalance" && denied) this.clearCreditMeter(key, started);
    state.retryAt = this.now() + (denied ? 300_000 :
      [60_000, 120_000, 300_000][Math.min(state.failures - 1, 2)]);
    this.publish();
  }

  private stamp(meters: UsageMeter[], observedAt: number, requestStartedAt: number): UsageMeter[] {
    return meters.filter((meter) => hasMeaningfulValue(meter) &&
      (meter.key !== IMAGE_GENERATION_KEY || requestStartedAt >= this.lastImageRequest))
      .map((meter) => ({
        ...meter, observedAt, requestStartedAt,
        resetAt: meter.resetAt == null && typeof meter.resetAfterSeconds === "number"
          ? observedAt + meter.resetAfterSeconds * 1000 : meter.resetAt
      }));
  }

  private accept(meters: UsageMeter[], time: number): void {
    // An empty feature list (including a retired image counter alone) is a valid response.
    if (!meters.length) { this.publish(); return; }
    const previous = this.snapshot;
    const incoming: UsageSnapshot = { platform: "chatgpt", scopeKey: this.scope, meters,
      source: meters[0]?.source ?? "api", updatedAt: time, status: "ok" };
    const merged = mergeUsageSnapshots(previous, incoming, this.now());
    if (sameUsageValues(previous, merged)) merged.updatedAt = previous!.updatedAt;
    this.snapshot = merged;
    this.publish();
  }

  private empty(): UsageSnapshot {
    return { platform: "chatgpt", scopeKey: this.scope, meters: [], source: "unknown", updatedAt: this.now(), status: "unknown" };
  }

  private publish(clearEmptyCache = false, origin: Observation = "live"): void {
    if (this.disposed) return;
    if (!this.snapshot) this.snapshot = this.empty();
    const now = this.now();
    const meters = currentChatGptMeters(this.snapshot.meters)
      .map((meter) => expireImageLimit(meter, now, this.snapshot!.updatedAt))
      .filter((meter) => shouldRetainMeter(meter, now, this.snapshot!.updatedAt));
    const failed = [...this.states].some(([key, state]) => key !== "chatgpt:creditBalance" && state.failures > 0);
    this.snapshot = { ...this.snapshot, meters,
      status: meters.length ? failed || meters.some((meter) => meter.quotaState === "blocked") ? "partial" : "ok" : failed ? "error" : "unknown",
      errorMessage: failed ? meters.length ? "部分查询失败，保留上次数据" : "暂时无法获取额度" : undefined };
    const previousKeys = meters.filter((meter) => {
      const key = readingEndpoint(meter);
      if (!key) return false;
      const state = this.states.get(key);
      // A later passive observation can update a row during another source's backoff.
      return !!state?.failures && (meter.requestStartedAt ?? meter.observedAt ?? 0) <= (state.failedRequest ?? 0);
    }).map((meter) => meter.key);
    this.options.onSnapshot(this.snapshot, previousKeys, origin);
    if (this.scope && (meters.length || clearEmptyCache)) {
      const value = this.snapshot;
      this.writes = this.writes.then(() => this.options.writeCache(value)).catch(() => undefined);
    }
  }
}
