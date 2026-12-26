import { describe, expect, it, vi } from "vitest";
import { ChatGptUsageController } from "../src/content/chatgptUsageController";
import { MERGED_METER_TTL_MS } from "../src/platforms/merge";
import type { BridgeResponse, EndpointKey, UsageSnapshot } from "../src/platforms/types";

const data = (key: EndpointKey) => key === "chatgpt:conversationInit" ? { limits_progress: [{ feature_name: "deep_research", remaining: 22 }] }
  : key === "chatgpt:libraryStorage" ? { used_bytes: 4, allowed_bytes: 20, remaining_bytes: 16 }
  : { rate_limit: { primary_window: { used_percent: 1 } } };
const response = (key: EndpointKey, json = data(key)): BridgeResponse => ({ source: "ai-usage-floating-monitor", direction: "main-to-content", requestId: key, platform: "chatgpt", endpointKey: key, ok: true, json, scopeKey: "scope-a" });
const subscription = (expiresAt: string) => ({ accounts: { default: { entitlement: {
  has_active_subscription: true, subscription_plan: "plus", expires_at: expiresAt
} } } });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }
function setup(fetcher: (key: EndpointKey) => Promise<BridgeResponse>) {
  let now = 1_700_000_000_000;
  let latest: UsageSnapshot | null = null;
  let previousKeys: string[] = [];
  const readCache = vi.fn(async (_scope: string): Promise<UsageSnapshot | null> => null), writeCache = vi.fn(async () => undefined);
  const controller = new ChatGptUsageController({
    fetcher, now: () => now,
    onSnapshot: (s, keys = []) => { latest = s; previousKeys = keys; },
    onLoading: vi.fn(), readCache, writeCache
  });
  return { controller, latest: () => latest, previousKeys: () => previousKeys, advance: (n: number) => { now += n; }, readCache, writeCache };
}

describe("ChatGPT refresh controller", () => {
  it("removes a retired member cap and balance only on an explicit, current usage response", async () => {
    const s = setup(async (key) => response(key));
    const base = 1_700_000_000_000;
    const usage = { credits: { balance: 42 }, spend_control: { individual_limit: { remaining: 10 } } };
    const removed = { credits: null, spend_control: { individual_limit: null } };
    await s.controller.acceptIntercept("chatgpt:whamUsage", usage, base, base, "scope-a");
    await s.controller.acceptIntercept("chatgpt:whamUsage", removed, base + 1, base - 1, "scope-a");
    await s.controller.acceptIntercept("chatgpt:whamUsage", data("chatgpt:whamUsage"), base + 2, base + 2, "scope-a");
    expect(s.latest()?.meters).toHaveLength(3);
    await s.controller.acceptIntercept("chatgpt:whamUsage", removed, base + 3, base + 3, "scope-a");
    expect(s.latest()?.meters).toMatchObject([{ key: "wham:primary_window" }]);
    s.controller.destroy();
  });

  it("deduplicates workspace balance checks, backs off on denial and keeps ordinary usage healthy", async () => {
    let deny = false;
    const fetcher = vi.fn(async (key: EndpointKey) => {
      if (key === "chatgpt:creditBalance") return deny
        ? { ...response(key), ok: false, error: { status: 403, message: "Denied" } }
        : { ...response(key), json: { balance: "2,869" } };
      if (key === "chatgpt:whamUsage") return { ...response(key), json: { ...data(key), plan_type: "team", credits: { balance: "0" } } };
      if (key === "chatgpt:accountsCheck") return { ...response(key), json: { workspaces: [{ structure: "workspace", plan: "team" }] } };
      return response(key);
    });
    const s = setup(fetcher);
    const calls = () => fetcher.mock.calls.filter(([key]) => key === "chatgpt:creditBalance").length;
    await s.controller.refresh("startup");
    await s.controller.refresh();
    expect(calls()).toBe(1);
    expect(s.latest()?.meters.find((m) => m.key === "chatgpt:creditBalance")?.remaining).toBe(2869);
    deny = true;
    s.advance(5_000);
    await s.controller.refresh("manual");
    s.advance(30_000);
    await s.controller.refresh();
    expect(calls()).toBe(2);
    expect(s.latest()?.meters.some((m) => m.key === "chatgpt:creditBalance")).toBe(false);
    expect(s.latest()?.meters.find((m) => m.key === "wham:credits")?.remaining).toBe(0);
    expect(s.latest()).toMatchObject({ status: "ok", errorMessage: undefined });
    s.controller.destroy();
  });

  it("uses the selected workspace even without plan windows and discards late balances after a switch", async () => {
    const late = deferred<BridgeResponse>();
    const fetcher = vi.fn(async () => late.promise);
    const s = setup(fetcher);
    const base = 1_700_000_000_000;
    const old = s.controller.acceptIntercept("chatgpt:accountsCheck",
      { workspaces: [{ structure: "workspace" }] }, base, base, "scope-a");
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledWith("chatgpt:creditBalance"));
    await s.controller.acceptIntercept("chatgpt:whamUsage", { plan_type: "plus", credits: { balance: 7 } }, base + 1, base + 1, "scope-b");
    late.resolve({ ...response("chatgpt:creditBalance"), json: { balance: 2869 } });
    await old;
    await s.controller.acceptIntercept("chatgpt:creditBalance", { balance: 100 }, base + 2, base, "scope-a");
    expect(s.latest()).toMatchObject({ scopeKey: "scope-b", meters: [{ key: "wham:credits", remaining: 7 }] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    s.controller.destroy();
  });

  it("accepts retired-only and empty feature lists without retry errors or phantom balances", async () => {
    const fetcher = vi.fn(async (key: EndpointKey) => key === "chatgpt:conversationInit"
      ? { ...response(key), json: { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] } }
      : response(key));
    const s = setup(fetcher);
    await s.controller.refresh("startup");
    expect(s.latest()).toMatchObject({ status: "ok", errorMessage: undefined });
    expect(s.latest()?.meters.map((m) => m.key)).not.toContain("limits_progress:image_gen");
    expect(s.latest()?.meters.find((m) => m.key === "wham:primary_window")?.remainingPercent).toBe(99);
    s.advance(30_000);
    await s.controller.refresh();
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:conversationInit")).toHaveLength(2);
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [] }, 1_700_000_030_000, undefined, "scope-a");
    expect(s.latest()?.status).toBe("ok");
    s.controller.destroy();
  });

  it("replaces a cached pair with a weekly-only allowance and rejects a late pair", async () => {
    const base = 1_700_000_000_000;
    const both = { plan_type: "team", rate_limit: {
      primary_window: { used_percent: 93, limit_window_seconds: 18_000 },
      secondary_window: { used_percent: 23, limit_window_seconds: 604_800 }
    } };
    const s = setup(async (key) => response(key));
    await s.controller.acceptIntercept("chatgpt:whamUsage", both, base, base, "scope-a");
    const cached = s.latest()!;
    expect(cached.meters.map((m) => m.remainingPercent)).toEqual([7, 77]);
    s.readCache.mockResolvedValue(cached);
    s.controller.reset();
    s.advance(1000);
    await s.controller.acceptIntercept("chatgpt:whamUsage", { plan_type: "pro", rate_limit: {
      primary_window: { used_percent: 12, limit_window_seconds: 604_800, reset_after_seconds: 90 },
      secondary_window: null
    } }, base + 1000, base + 500, "scope-a");
    await s.controller.acceptIntercept("chatgpt:codexUsage", both, base + 1200, base + 100, "scope-a");
    await s.controller.acceptIntercept("chatgpt:whamUsage", { credits: { balance: 5 } }, base + 1500, undefined, "scope-a");
    expect(s.latest()!.meters).toMatchObject([
      { key: "wham:primary_window", label: "Weekly window", remainingPercent: 88, resetAt: base + 91_000 },
      { key: "wham:credits", remaining: 5 }
    ]);
    s.controller.destroy();
  });

  it("rechecks once when another workspace reaches its renewal date", async () => {
    vi.useFakeTimers();
    const base = 1_700_000_000_000;
    const workspaces = [
      { structure: "personal", plan: "free" },
      { structure: "workspace", plan: "team", renews: new Date(base + 30_000).toISOString(), willRenew: true }
    ];
    const fetcher = vi.fn(async (key: EndpointKey) => key === "chatgpt:accountsCheck"
      ? { ...response(key), json: { workspaces } } : response(key));
    const s = setup(fetcher);
    try {
      await s.controller.acceptIntercept("chatgpt:accountsCheck", { workspaces }, base, base, "scope-a");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(fetcher).not.toHaveBeenCalled();
      s.advance(30_000);
      await s.controller.refresh();
      s.advance(30_000);
      await s.controller.refresh();
      expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:accountsCheck")).toHaveLength(1);
    } finally {
      s.controller.destroy();
      vi.useRealTimers();
    }
  });
  it("uses a single fallback per workspace, skips it after page capture and supports manual refresh", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async (key: EndpointKey) => key === "chatgpt:accountsCheck"
      ? { ...response(key), json: subscription("2027-01-09T23:04:28Z") } : response(key));
    const s = setup(fetcher);
    const checks = () => fetcher.mock.calls.filter(([key]) => key === "chatgpt:accountsCheck").length;
    try {
      await s.controller.refresh("startup");
      expect(checks()).toBe(0);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(checks()).toBe(1);
      expect(s.latest()?.meters.some((m) => m.key === "chatgpt:subscription")).toBe(true);
      s.advance(30_000);
      await s.controller.refresh("poll");
      expect(checks()).toBe(1);
      await s.controller.refresh("manual");
      expect(checks()).toBe(2);
      s.controller.reset();
      await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2027-02-08T11:38:16Z"),
        1_700_000_030_000, undefined, "scope-b");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(checks()).toBe(2);
      expect(s.latest()?.meters[0]?.resetAt).toBe("2027-02-08T11:38:16Z");
    } finally {
      s.controller.destroy();
      vi.useRealTimers();
    }
  });
  it("clears a daily limit immediately when an image succeeds before the estimated recovery time", async () => {
    const s = setup(async (key) => response(key)), base = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant", cooldownSeconds: 71_880 }, base, base, "scope-a");
    s.advance(1000);
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "success", evidence: "server" }, base + 1000, base + 500, "scope-a");
    expect(s.latest()!.meters).toEqual([]);
    await vi.waitFor(() => expect(s.writeCache).toHaveBeenLastCalledWith(expect.objectContaining({ meters: [] })));
  });
  it("keeps image limits per account and rechecks the old account's expiry when switching back", async () => {
    const s = setup(async (key) => response(key)), base = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant", cooldownSeconds: 60 }, base, base, "scope-a");
    const cached = s.latest()!;
    s.readCache.mockImplementation(async (scope) => scope === "scope-a" ? cached : null);
    s.controller.reset();
    expect(s.latest()).toBeNull();
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 1, undefined, "scope-b");
    expect(s.latest()!.scopeKey).toBe("scope-b");
    expect(s.latest()!.meters).toEqual([]);
    s.advance(60_000); s.controller.reset();
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 60_000, undefined, "scope-a");
    expect(s.latest()!.scopeKey).toBe("scope-a");
    expect(s.latest()!.meters[0].rawKind).toBe("chatgpt.image_recovery");
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "success", evidence: "server" }, base + 60_001, undefined, "scope-a");
    expect(s.latest()!.meters).toEqual([]);
  });
  it("does not apply an old account's intercepted limit after its cache read loses a race", async () => {
    const s = setup(async (key) => response(key)), oldCache = deferred<UsageSnapshot | null>(), base = 1_700_000_000_000;
    s.readCache.mockImplementation(async (scope) => scope === "scope-a" ? oldCache.promise : null);
    const old = s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant", cooldownSeconds: 7200 }, base, base, "scope-a");
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 1, undefined, "scope-b");
    oldCache.resolve(null); await old;
    expect(s.latest()!.scopeKey).toBe("scope-b");
    expect(s.latest()!.meters).toEqual([]);
  });
  it("preserves an explicit server image cap until its reset and then requires actual recovery evidence", async () => {
    const s = setup(async (key) => response(key)), base = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 0, reset_after: 7200 }] }, base, undefined, "scope-a");
    s.advance(3_600_000);
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 3_600_000, undefined, "scope-a");
    expect(s.latest()!.meters[0]).toMatchObject({ quotaState: "blocked", resetAt: base + 7_200_000 });
    s.advance(3_600_000); await s.controller.refresh();
    expect(s.latest()!.meters.find((meter) => meter.key === "limits_progress:image_gen")?.rawKind).toBe("chatgpt.image_recovery");
  });
  it("preserves a cached daily recovery time", async () => {
    const s = setup(async (key) => response(key)), base = 1_700_000_000_000;
    s.readCache.mockResolvedValue({ platform: "chatgpt", scopeKey: "scope-a", source: "intercepted", status: "partial", updatedAt: base, meters: [
      { key: "limits_progress:image_gen", label: "Image Generation", source: "intercepted", confidence: "low", quotaState: "blocked",
        imageLimit: true, resetAt: base + 7_200_000, observedAt: base }
    ] });
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 1000, undefined, "scope-a");
    expect(s.latest()!.meters).toHaveLength(1);
    expect(s.latest()!.meters[0]).toMatchObject({ quotaState: "blocked", resetAt: base + 7_200_000 });
  });
  it("shows only the daily limit and preserves its recovery time across polls", async () => {
    const s = setup(async (key) => response(key));
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, 1_700_000_000_001, undefined, "scope-a");
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant", cooldownSeconds: 71_880 }, 1_700_000_000_000, undefined, "scope-a");
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, 1_700_000_000_001, undefined, "scope-a");
    expect(s.latest()!.meters).toHaveLength(1);
    expect(s.latest()!.meters[0]).toMatchObject({ key: "limits_progress:image_gen", quotaState: "blocked", confidence: "low", resetAt: 1_700_071_880_000 });
    expect(s.latest()!.meters[0].remaining).toBeUndefined();
    s.advance(3_600_000); await s.controller.refresh();
    expect(s.latest()!.meters.find((meter) => meter.imageLimit)?.resetAt).toBe(1_700_071_880_000);
  });
  it("expires the daily limit without claiming availability and lets a newer actual image clear it", async () => {
    const s = setup(async (key) => response(key));
    const base = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant", cooldownSeconds: 60 }, base, base, "scope-a");
    s.advance(60_000); await s.controller.refresh();
    expect(s.latest()!.meters.find((meter) => meter.key === "limits_progress:image_gen")).toMatchObject({ quotaState: "unknown", remaining: null });
    await s.controller.acceptIntercept("chatgpt:conversationInit", { limits_progress: [{ feature_name: "image_gen", remaining: 120 }] }, base + 60_001, undefined, "scope-a");
    expect(s.latest()!.meters.find((meter) => meter.key === "limits_progress:image_gen")?.rawKind).toBe("chatgpt.image_recovery");
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant" }, base + 60_000, base + 60_000, "scope-a");
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "success", evidence: "server" }, base + 70_000, base + 70_000, "scope-a");
    expect(s.latest()!.meters.some((meter) => meter.key === "limits_progress:image_gen")).toBe(false);
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant" }, base + 80_000, base + 60_000, "scope-a");
    expect(s.latest()!.meters.some((meter) => meter.imageLimit)).toBe(false);
  });
  it("does not clear a newer refusal when an older concurrent image finishes later", async () => {
    const s = setup(async (key) => response(key)), base = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "daily_limit", evidence: "assistant" }, base + 100, base + 50, "scope-a");
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "success", evidence: "server" }, base + 200, base, "scope-a");
    expect(s.latest()!.meters.some((meter) => meter.imageLimit)).toBe(true);
    s.controller.reset();
    await s.controller.acceptIntercept("chatgpt:imageGeneration", { kind: "success", evidence: "server" }, base + 300, base + 250, "scope-b");
    expect(s.latest()?.meters.some((meter) => meter.imageLimit) ?? false).toBe(false);
  });
  it("queries concurrently, publishes fast data before slow endpoints, and joins flights", async () => {
    const slow = deferred<BridgeResponse>();
    const fetcher = vi.fn(async (key: EndpointKey) => key === "chatgpt:libraryStorage" ? slow.promise : response(key));
    const s = setup(fetcher);
    const first = s.controller.refresh("startup");
    await vi.waitFor(() => expect(s.latest()?.meters.length).toBe(2));
    const second = s.controller.refresh("manual");
    expect(fetcher).toHaveBeenCalledTimes(3);
    slow.resolve(response("chatgpt:libraryStorage"));
    await Promise.all([first, second]);
    expect(s.latest()?.meters.length).toBe(3);
  });
  it("uses a 30 second TTL independently for each endpoint", async () => {
    const fetcher = vi.fn(async (key: EndpointKey) => response(key)); const s = setup(fetcher);
    await s.controller.refresh("startup"); s.advance(29_999); await s.controller.refresh(); expect(fetcher).toHaveBeenCalledTimes(3);
    s.advance(1); await s.controller.refresh(); expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it("bypasses ordinary cache on an operation but debounces within five seconds", async () => {
    const fetcher = vi.fn(async (key: EndpointKey) => response(key)); const s = setup(fetcher);
    await s.controller.refresh("startup"); s.advance(1_500); await s.controller.refresh("operation");
    expect(fetcher).toHaveBeenCalledTimes(6); await s.controller.refresh("operation"); expect(fetcher).toHaveBeenCalledTimes(6);
  });
  it("retains successful timestamps on failure and does not back off healthy sources", async () => {
    let fail = false;
    const fetcher = vi.fn(async (key: EndpointKey) => fail && key === "chatgpt:whamUsage" ? { ...response(key), ok: false, error: { status: 403, message: "Denied" } } : response(key));
    const s = setup(fetcher); await s.controller.refresh("startup");
    const old = s.latest()!.meters.find((m) => m.key === "wham:primary_window")!.observedAt;
    fail = true; s.advance(30_000); await s.controller.refresh();
    expect(s.latest()!.meters.find((m) => m.key === "wham:primary_window")!.observedAt).toBe(old);
    expect(s.previousKeys()).toEqual(["wham:primary_window"]);
    s.advance(30_000); await s.controller.refresh();
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:whamUsage")).toHaveLength(2);
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:conversationInit")).toHaveLength(3);
  });
  it("only flags readings for the failed source, clearing the flag on recovery", async () => {
    let fail = false;
    const s = setup(async (key) => fail && key === "chatgpt:conversationInit"
      ? { ...response(key), ok: false } : response(key));
    await s.controller.refresh("startup");
    const now = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:imageGeneration", {
      kind: "daily_limit", evidence: "assistant", cooldownSeconds: 7200
    }, now + 1, undefined, "scope-a");
    fail = true;
    s.advance(30_000);
    await s.controller.refresh();
    expect(s.previousKeys()).toEqual(["limits_progress:deep_research"]);
    expect(s.latest()?.meters.some((m) => m.imageLimit)).toBe(true);
    await s.controller.acceptIntercept("chatgpt:conversationInit", data("chatgpt:conversationInit"), now + 31_000, undefined, "scope-a");
    expect(s.previousKeys()).toEqual([]);
    expect(s.latest()?.errorMessage).toBeUndefined();
    s.controller.destroy();
  });

  it("marks a cached window on first failure without postponing checks after a separate Codex reading", async () => {
    const now = 1_700_000_000_000;
    const fetcher = vi.fn(async (key: EndpointKey) => key === "chatgpt:whamUsage" ? { ...response(key), ok: false } : response(key));
    const s = setup(fetcher);
    s.readCache.mockResolvedValue({
      platform: "chatgpt", scopeKey: "scope-a", updatedAt: now - 1_000, status: "ok", source: "api",
      meters: [{ key: "wham:primary_window", label: "Primary window", source: "api", confidence: "high",
        remainingPercent: 20, observedAt: now - 1_000 }]
    });
    await s.controller.acceptIntercept("chatgpt:libraryStorage", data("chatgpt:libraryStorage"), now, undefined, "scope-a");
    await s.controller.refresh("startup");
    expect(s.previousKeys()).toEqual(["wham:primary_window"]);
    s.advance(55_000);
    await s.controller.acceptIntercept("chatgpt:codexUsage", data("chatgpt:whamUsage"), now + 55_000, undefined, "scope-a");
    expect(s.previousKeys()).toEqual([]);
    s.advance(5_000);
    await s.controller.refresh();
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:whamUsage")).toHaveLength(2);
    s.controller.destroy();
  });

  it("ignores late plan, feature and library requests across an implicit workspace change", async () => {
    const slow = deferred<void>();
    const s = setup(async (key) => { await slow.promise; return response(key); });
    const now = 1_700_000_000_000;
    await s.controller.acceptIntercept("chatgpt:whamUsage", data("chatgpt:whamUsage"), now, undefined, "scope-a");
    const active = s.controller.refresh("operation");
    await s.controller.acceptIntercept("chatgpt:libraryStorage", data("chatgpt:libraryStorage"), now + 100, undefined, "scope-b");
    slow.resolve();
    await active;
    await s.controller.acceptIntercept("chatgpt:whamUsage", data("chatgpt:whamUsage"), now + 200, now + 10, "scope-a");
    expect(s.latest()?.scopeKey).toBe("scope-b");
    expect(s.latest()?.meters.map((m) => m.key)).toEqual(["chatgpt:libraryStorage"]);
    expect(s.readCache.mock.calls.map(([key]) => key)).toEqual(["scope-a", "scope-b"]);
    s.controller.destroy();
  });

  it("discards the first home cache when a round trip returns to the same scope", async () => {
    const s = setup(async (key) => response(key));
    const slow = deferred<UsageSnapshot | null>();
    const now = 1_700_000_000_000;
    s.readCache.mockImplementationOnce(() => slow.promise);
    const old = s.controller.acceptIntercept("chatgpt:whamUsage", data("chatgpt:whamUsage"), now, undefined, "home");
    await s.controller.acceptIntercept("chatgpt:whamUsage", data("chatgpt:whamUsage"), now + 1, undefined, "team");
    await s.controller.acceptIntercept("chatgpt:libraryStorage", data("chatgpt:libraryStorage"), now + 2, undefined, "home");
    slow.resolve({ platform: "chatgpt", scopeKey: "home", meters: [], status: "unknown", source: "unknown", updatedAt: now });
    await old;
    expect(s.latest()?.scopeKey).toBe("home");
    expect(s.latest()?.meters.map((m) => m.key)).toEqual(["chatgpt:libraryStorage"]);
    s.controller.destroy();
  });

  it("a passive feature update does not postpone unrelated plan quota checks", async () => {
    const fetcher = vi.fn(async (key: EndpointKey) => response(key)); const s = setup(fetcher);
    await s.controller.refresh("startup"); s.advance(25_000);
    await s.controller.acceptIntercept("chatgpt:conversationInit", data("chatgpt:conversationInit"), 1_700_000_025_000, undefined, "scope-a");
    s.advance(5_000); await s.controller.refresh();
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:conversationInit")).toHaveLength(1);
    expect(fetcher.mock.calls.filter(([key]) => key === "chatgpt:whamUsage")).toHaveLength(2);
  });
  it("discards old in-flight responses after an account switch", async () => {
    const slow = deferred<BridgeResponse>(); const s = setup(() => slow.promise);
    const old = s.controller.refresh(); s.controller.reset(); slow.resolve(response("chatgpt:whamUsage")); await old;
    expect(s.latest()).toBeNull(); expect(s.writeCache).not.toHaveBeenCalled();
  });
  it("does not persist or reuse an unscoped account", async () => {
    const s = setup(async (key) => ({ ...response(key), scopeKey: undefined })); await s.controller.refresh();
    expect(s.latest()?.meters.length).toBe(3); expect(s.readCache).not.toHaveBeenCalled(); expect(s.writeCache).not.toHaveBeenCalled();
  });

  it("keeps subscription calibration during unrelated quota refreshes beyond 30 minutes", async () => {
    const fetcher = vi.fn(async (key: EndpointKey) => response(key));
    const s = setup(fetcher);
    await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2026-10-18T04:06:08Z"), 1_700_000_000_000, undefined, "scope-a");
    const original = s.latest()!.meters[0];
    await s.controller.refresh("startup");
    s.advance(MERGED_METER_TTL_MS + 1);
    await s.controller.refresh();
    expect(s.latest()!.meters.find((meter) => meter.key === original.key)).toEqual(original);
    expect(fetcher.mock.calls.some(([key]) => key === "chatgpt:accountsCheck")).toBe(false);
  });

  it("keeps an expired subscription when queries fail while stale quotas are removed", async () => {
    const s = setup(async (key) => ({ ...response(key), ok: false }));
    await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2023-11-14T22:14:20Z"), 1_700_000_000_000, undefined, "scope-a");
    const original = s.latest()!.meters[0];
    await s.controller.acceptIntercept("chatgpt:conversationInit", data("chatgpt:conversationInit"), 1_700_000_000_000, undefined, "scope-a");
    s.advance(MERGED_METER_TTL_MS + 1);
    await s.controller.refresh();
    expect(s.latest()!.meters).toEqual([original]);
    expect(s.latest()!.status).toBe("partial");
  });

  it("recalibrates from a new subscription response and ignores an older request arriving later", async () => {
    const s = setup(async (key) => response(key));
    await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2026-10-18T04:06:08Z"), 1_700_000_000_000, undefined, "scope-a");
    s.advance(MERGED_METER_TTL_MS + 1);
    const observedAt = 1_700_000_000_000 + MERGED_METER_TTL_MS + 1;
    await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2026-11-18T04:06:08Z"), observedAt, observedAt, "scope-a");
    const calibrated = s.latest()!.meters[0];
    expect(calibrated).toMatchObject({ resetAt: "2026-11-18T04:06:08Z", observedAt });
    await s.controller.acceptIntercept("chatgpt:accountsCheck", subscription("2026-10-18T04:06:08Z"), observedAt + 1, 1_700_000_000_000, "scope-a");
    expect(s.latest()!.meters[0]).toEqual(calibrated);
    s.controller.reset();
    await s.controller.refresh("startup");
    expect(s.latest()!.meters.some((meter) => meter.key === "chatgpt:subscription")).toBe(false);
  });

  it("restores an old subscription only from its matching account cache", async () => {
    const s = setup(async (key) => response(key));
    const oldTime = 1_700_000_000_000 - MERGED_METER_TTL_MS - 1;
    const cached: UsageSnapshot = { platform: "chatgpt", scopeKey: "scope-a", source: "intercepted", updatedAt: oldTime, status: "ok", meters: [{
      key: "chatgpt:subscription", label: "ChatGPT subscription", rawKind: "chatgpt.subscription", metricKind: "subscription",
      resetAt: "2026-10-18T04:06:08Z", source: "intercepted", confidence: "high", observedAt: oldTime
    }] };
    s.readCache.mockImplementation(async (scope) => scope === "scope-a" ? cached : null);
    await s.controller.refresh("startup");
    expect(s.latest()!.meters.find((meter) => meter.key === "chatgpt:subscription")).toEqual(cached.meters[0]);
    await s.controller.acceptIntercept("chatgpt:conversationInit", data("chatgpt:conversationInit"), 1_700_000_000_001, undefined, "scope-b");
    expect(s.latest()!.meters.some((meter) => meter.key === "chatgpt:subscription")).toBe(false);
  });
});
