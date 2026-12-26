import { describe, expect, it } from "vitest";
import { alertLabel, chipValue, readingTime, readingValue } from "../src/content/readingText";
import { groupId, meterAlert, orderGroups, peekMeters, rowId, usageView, waitingForUpdate } from "../src/content/usageView";
import { normalizeChatGptWhamUsage } from "../src/platforms/chatgpt";
import type { PlatformId, UsageMeter, UsageSnapshot } from "../src/platforms/types";

const now = 1_750_000_000_000;
function meter(key: string, values: Partial<UsageMeter> = {}): UsageMeter {
  return { key, label: key, source: "api", confidence: "high", ...values };
}
function view(platform: PlatformId, meters: UsageMeter[]) {
  const snapshot: UsageSnapshot = { platform, source: "api", updatedAt: now, status: "ok", meters };
  return usageView(platform, snapshot, now);
}

describe("the same readings in the chip, note and panel", () => {
  it("tracks plan lengths through swapped and removed windows, including fractional low balances", () => {
    const weekly = { used_percent: 100, limit_window_seconds: 604800 };
    const short = { used_percent: 3, limit_window_seconds: 18000 };
    const pair = view("chatgpt", normalizeChatGptWhamUsage({
      rate_limit: { primary_window: weekly, secondary_window: short }
    }));
    expect(pair.primary.map((m) => chipValue("zh-CN", m, true))).toEqual(["5h 97%", "周 0%"]);
    expect(peekMeters(pair, [])).toEqual(pair.groups[0].meters);
    expect(pair.alerts.map(rowId)).toEqual(["window:604800"]);
    const one = view("chatgpt", normalizeChatGptWhamUsage({
      rate_limit: { primary_window: { ...weekly, used_percent: 99.8 } }
    }));
    expect(one.groups[0].id).toBe(pair.groups[0].id);
    expect(one.primary.map(rowId)).toEqual(["window:604800"]);
    expect(chipValue("en", one.primary[0], false)).toBe("Wk 0.2%");
    expect(meterAlert(one.primary[0])).toBe("low");
    expect(alertLabel("zh-CN", pair.primary[1])).toBe("用尽");
  });

  it("pins in selection order without resurrecting old rows or storing a translated label", () => {
    const rows = [meter("a", { remaining: 2 }), meter("b", { remaining: 1 }), meter("c", { remaining: 0 })];
    const { groups } = view("perplexity", rows);
    const keys = (pins: string[]) => orderGroups(groups, pins).map((group) => group.id);
    expect(keys(["c", "old", "b"])).toEqual(["c", "b", "a"]);
    expect(keys(["b"])).toEqual(["b", "a", "c"]);
    expect(keys([])).toEqual(["a", "b", "c"]);
    expect(groupId("chatgpt", meter("wham:credits"))).toBe(groupId("chatgpt", meter("chatgpt:creditBalance")));
    expect(groupId("chatgpt", meter("codex:root.limits[2].weekly", { rawKind: "codex.additional_rate_limit" })))
      .toBe(groupId("chatgpt", meter("codex:root.limits[0].weekly", { rawKind: "codex.additional_rate_limit" })));
  });

  it("uses only the total as Grok quota and keeps its product contributions together", () => {
    const product = meter("chat", { rawKind: "grokCreditsConfig:product:4", usedPercent: 99 });
    const total = meter("weekly", { rawKind: "grokCreditsConfig:total", usedPercent: 99 });
    const grok = view("grok", [product, total]);
    expect(grok.groups).toHaveLength(1);
    expect(grok.groups[0].contributions?.map((m) => m.key)).toEqual(["chat"]);
    expect(grok.alerts).toEqual(grok.primary);
    expect(peekMeters(grok, ["chat"]).map((m) => m.key)).toEqual(["weekly"]);
  });

  it("uses the actual measurement direction, including missing denominators, and no invented deadlines", () => {
    const used = meter("five_hour", { usedPercent: 98 });
    const count = meter("pro", { remaining: 15 });
    expect(readingValue("zh-CN", used)).toBe("98% 已用");
    expect(meterAlert(used)).toBe("low");
    expect(readingValue("en", count)).toBe("Remaining 15");
    expect(readingTime("perplexity", "en", count)).toBe("");
    const kimi = meter("omni", { resetAt: Date.now() + 3660_000 });
    expect(readingTime("kimi", "zh-CN", kimi)).toContain("后到期");
    expect(readingTime("kimi", "en", { ...kimi, resetAt: now })).toContain("Expired");
    expect(readingTime("muse", "en", meter("muse:topup", { rawKind: "muse.topup" }))).toBe("Never expires");
    const claude = view("claude", [meter("extra_usage", { remaining: 0 }), meter("seven_day", { usedPercent: 29 }), used]);
    expect(claude.primary.map((m) => m.key)).toEqual(["five_hour", "seven_day"]);
  });

  it("distinguishes unknown, stale, estimate and balance from a real depleted quota", () => {
    const zero = meter("feature", { remaining: 0, observedAt: now });
    expect(meterAlert(zero, now)).toBe("empty");
    for (const extra of [
      { source: "estimate" }, { source: "unknown" }, { metricKind: "balance" }, { metricKind: "subscription" },
      { quotaState: "unknown" }, { resetAt: now - 1000 }
    ] as const) expect(meterAlert({ ...zero, ...extra }, now)).toBeNull();
    expect(readingValue("zh-CN", { ...zero, quotaState: "unknown" })).toBe("未知");
    const expired = { ...zero, resetAfterSeconds: 60 };
    expect(waitingForUpdate(expired, now + 60001)).toBe(true);
    expect(readingTime("claude", "zh-CN", expired)).toBe("等待更新");
    expect(view("chatgpt", [meter("wham:credits", { rawKind: "credits", remaining: 0 })]).primary).toEqual([]);
  });
});
