import { describe, expect, it } from "vitest";
import { QuotaTracker, describeQuota, type Observation } from "../src/content/mascot/quota";
import { usageView } from "../src/content/usageView";
import { imageLimitMeter } from "../src/platforms/chatgptImage";
import type { UsageMeter, UsageSnapshot } from "../src/platforms/types";

const t = new Date(2026, 4, 12, 12).getTime();
const meter = (left: number, weekly = false, props: Partial<UsageMeter> = {}): UsageMeter => ({
  key: weekly ? "wham:secondary_window" : "wham:primary_window", label: weekly ? "Weekly" : "Five",
  source: "api", confidence: "high", metricKind: "quota", chatGptPlan: "plus",
  windowSeconds: weekly ? 604_800 : 18_000, remainingPercent: left, ...props
});

function observe() {
  const tracker = new QuotaTracker();
  return (ms: number, meters: UsageMeter[], snapshot: Partial<UsageSnapshot> = {},
    origin: Observation = "live", previous: string[] = []) => {
    const at = t + ms;
    const current: UsageSnapshot = { platform: "chatgpt", source: "api", scopeKey: "home",
      meters, status: "ok", updatedAt: at, ...snapshot };
    const view = usageView(current.platform, current, at);
    const stale = new Set(previous);
    const events = tracker.accept(current, view, stale, origin, at);
    return { tracker, events, zh: describeQuota(events, view, "zh-CN", stale, at), en: describeQuota(events, view, "en", stale, at) };
  };
}

describe("companion quota transitions", () => {
  it("refreshes the pending value but drops it after a new threshold crossing or reset", () => {
    const next = observe();
    next(0, [meter(8)]);
    const { tracker, events } = next(1, [meter(4)]);
    next(2, [meter(3)]);
    expect(tracker.latest(events[0])).toMatchObject({ at: t + 1, meter: { remainingPercent: 3 } });
    next(3, [meter(7)]);
    const again = next(4, [meter(5)]).events[0];
    expect(tracker.latest(events[0])).toBeUndefined();
    expect(tracker.latest(again)).toBeDefined();
    tracker.reset();
    expect(tracker.latest(again)).toBeUndefined();
  });

  it("never announces the first reading, a repaint or a low-to-normal recovery", () => {
    const next = observe();
    expect(next(0, [meter(4)]).events).toEqual([]);
    expect(next(1, [meter(4)]).events).toEqual([]);
    expect(next(2, [meter(8)]).zh).toBeUndefined();
    expect(next(3, [meter(5)]).zh?.action).toBe("worry");
    expect(next(4, [meter(3)]).events).toEqual([]);
    expect(next(5, [meter(0)]).zh?.action).toBe("empty");
    expect(next(6, [meter(1)]).zh?.action).toBe("watch");
    expect(next(7, [meter(9)]).zh).toBeUndefined();
  });

  it("keeps the two real windows separate until the final recovery", () => {
    const next = observe();
    next(0, [meter(6), meter(32, true)]);
    const both = next(1, [meter(4), meter(0, true)]);
    expect(both.events.map(e => e.level)).toEqual(["low", "empty"]);
    expect(both.zh).toEqual({ action: "empty", text: "本周用完啦，5 小时还剩 4%。" });
    expect(both.en?.text).toContain("Weekly used up");
    expect(next(2, [meter(0), meter(0, true)]).zh?.action).toBe("empty");
    expect(next(3, [meter(32), meter(0, true)]).zh).toEqual({ action: "watch", text: "5 小时恢复到 32% 了，本周仍用尽。" });
    const last = next(4, [meter(35), meter(70, true)]);
    expect(last.zh).toEqual({ action: "cheer", text: "本周恢复到 70% 了。" });
    expect(last.events[0].id).toBe(both.events[1].id);
    expect(last.events[0].id).not.toContain("home");
  });

  it("checks actual observations across countdown, error, cache, old requests and partial updates", () => {
    const next = observe();
    next(0, [meter(51), meter(10, true)]);
    const limit = meter(0, false, { observedAt: t + 200, resetAt: t + 60_300, requestStartedAt: t + 50 });
    expect(next(200, [limit]).zh?.text).toContain("后重置");
    expect(next(65_000, [limit]).events).toEqual([]);
    expect(next(65_100, [meter(46)], { status: "error" }).events).toEqual([]);
    expect(next(65_200, [meter(46)], {}, "cache").events).toEqual([]);
    expect(next(65_300, [meter(50, false, { requestStartedAt: t + 12 })]).events).toEqual([]);
    expect(next(65_400, [meter(60)], { status: "partial" }, "live", [limit.key]).events).toEqual([]);
    expect(next(65_500, [meter(60, false, { observedAt: t + 65_400 }), meter(55, true)]).events).toEqual([]);
    expect(next(65_600, [meter(61), meter(55, true)]).zh?.action).toBe("cheer");
  });

  it("does not promote a cached sibling to an initial baseline when only one endpoint refreshed", () => {
    const next = observe();
    const cached = meter(0, true, { observedAt: t });
    next(0, [cached], {}, "cache");
    next(10, [meter(36), cached], { status: "partial" });
    expect(next(20, [meter(36), meter(99, true)]).events).toEqual([]);
    expect(next(30, [meter(36), meter(0, true)]).zh?.action).toBe("empty");
  });

  it("switches ChatGPT scope or plan without cross-account celebrations and follows a weekly slot move", () => {
    const next = observe();
    next(0, [meter(0)]);
    expect(next(1, [meter(95)], { scopeKey: "team" }).events).toEqual([]);
    expect(next(2, [meter(0)], { scopeKey: "team" }).events).toHaveLength(1);
    expect(next(3, [meter(50, false, { chatGptPlan: "business" })], { scopeKey: "team" }).events).toEqual([]);
    expect(next(4, [meter(0, false, { chatGptPlan: "plus" })], { scopeKey: "team" }).events).toEqual([]);
    next(5, [meter(0, true)]);
    expect(next(6, [meter(30, true, { key: "wham:primary_window" })]).zh?.text).toContain("本周恢复到");
    next(7, [meter(0)]);
    expect(next(8, [meter(96)], { scopeKey: undefined }).events).toEqual([]);
    expect(next(9, [meter(96)]).events).toEqual([]);
    next(10, [meter(0)]);
    next(11, [], { status: "error", errorCode: "UNAUTHORIZED" });
    expect(next(12, [meter(33)]).events).toEqual([]);
  });

  it("does not claim recovery of an unidentified or newly replaced plan window", () => {
    const next = observe();
    next(0, [meter(0)]);
    expect(next(1, [meter(42, true, { key: "wham:primary_window" })]).zh).toBeUndefined();
    expect(next(2, [meter(36, false, { windowSeconds: undefined })]).zh).toBeUndefined();
    expect(next(3, [meter(0, false, { windowSeconds: undefined })]).zh).toBeUndefined();
  });

  it("only acknowledges a positive image signal without guessing counts", () => {
    const next = observe();
    const blocked = { ...imageLimitMeter({ kind: "daily_limit", evidence: "assistant", cooldownSeconds: 12 }), observedAt: t };
    const exhausted = next(0, [blocked], { status: "partial" }, { image: "daily_limit", at: t });
    expect(exhausted.zh?.text).toContain("已达上限");
    expect(next(100, [blocked], { status: "partial" }).events).toEqual([]);
    expect(next(13_000, [blocked]).events).toEqual([]);
    expect(next(14_000, [blocked], {}, { image: "success", at: t - 1 }).events).toEqual([]);
    expect(next(15_000, [], { status: "unknown" }, { image: "success", at: t + 15_000 }).zh)
      .toEqual({ text: "可以继续生成图片啦。", action: "cheer" });
    expect(next(16_000, [], {}, { image: "success", at: t + 16_000 }).events).toEqual([]);
  });

  it.each<Partial<UsageMeter>>([
    { source: "estimate" }, { source: "unknown" }, { metricKind: "balance" }, { metricKind: "subscription" },
    { rawKind: "credits" }, { rawKind: "grokCreditsConfig:product:chat" }, { quotaState: "unknown" },
    { observedAt: t - 180_000 }, { observedAt: t + 180_000 }
  ])("excludes non-alert observations %j", props => {
    const next = observe();
    const row = (left: number) => ({ ...meter(left, false, props), key: "test" });
    next(0, [row(47)], { platform: "grok" });
    expect(next(1, [row(0)], { platform: "grok" }).events).toEqual([]);
    expect(next(2, [row(47)], { platform: "grok" }).events).toEqual([]);
  });

  it("preserves used / left direction and does not cite a stale sibling", () => {
    const next = observe();
    const used = (n: number) => ({ ...meter(0), key: "five_hour", remainingPercent: null, usedPercent: n });
    const snapshot = { platform: "claude" as const };
    next(0, [used(94)], snapshot);
    expect(next(1, [used(95)], snapshot).zh?.text).toContain("已用 95%");
    expect(next(2, [used(100)], snapshot).zh?.action).toBe("empty");
    const old = { ...used(100), key: "seven_day", observedAt: t - 150_000 };
    const value = next(3, [used(25), old], snapshot);
    expect(value.zh?.text).not.toContain("本周");
    expect(value.en?.text).toContain("25% used");
  });
});
