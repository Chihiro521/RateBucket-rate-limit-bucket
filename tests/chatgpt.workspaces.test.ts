import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeChatGptAccountsCheck } from "../src/platforms/chatgpt";
import { selectChatGptWorkspaces } from "../src/platforms/chatgptSubscriptions";
import { mergeUsageSnapshots } from "../src/platforms/merge";
import { getCachedSnapshot, setCachedSnapshot } from "../src/storage/cache";
import { formatMeterLabelLocalized, formatMeterValueLocalized, formatSubscriptionExpiryLocalized } from "../src/utils/i18n";
import type { UsageMeter, UsageSnapshot } from "../src/platforms/types";

const renews = "2027-01-09T17:04:28Z";
const expires = "2027-01-09T23:04:28Z";
const personal = {
  account: { structure: "personal", account_id: "id-personal", plan_type: "free", name: "Private" },
  entitlement: { subscription_plan: "chatgptfreeplan", has_active_subscription: false, expires_at: null }
};
const team = {
  account: { structure: "workspace", account_id: "id-work", plan_type: "team", name: "Studio A" },
  entitlement: { subscription_plan: "chatgptteamplan", has_active_subscription: true, expires_at: expires, renews_at: renews },
  last_active_subscription: { will_renew: true, management_url: "not-for-the-widget" }
};
const check = { accounts: { default: personal, "id-personal": personal, workspaceKey: team } };
const snapshot = (meters: UsageMeter[], at: number): UsageSnapshot => ({
  platform: "chatgpt", source: "intercepted", updatedAt: at, scopeKey: "scope", status: "ok",
  meters: meters.map((meter) => ({ ...meter, requestStartedAt: at }))
});

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("ChatGPT workspace subscriptions", () => {
  it("matches the session instead of default, deduplicates aliases and keeps IDs out of the projection", () => {
    const workspaces = selectChatGptWorkspaces(check, "id-work");
    expect(JSON.stringify(workspaces)).not.toMatch(/id-work|id-personal|Private|not-for-the-widget/);
    const meters = normalizeChatGptAccountsCheck({ workspaces }, "intercepted");
    expect(meters).toHaveLength(2);
    expect(meters[0]).toMatchObject({ key: "chatgpt:subscription", requestKind: "renews", resetAt: renews,
      workspace: { plan: "Business", kind: "workspace", name: "Studio A" } });
    expect(meters[1]).toMatchObject({ resetAt: null, workspace: { kind: "personal", plan: "Free" } });
    expect(formatMeterLabelLocalized("zh-CN", meters[0])).toBe("ChatGPT Business");
    expect(formatMeterValueLocalized("zh-CN", meters[1])).toBe("免费版");
    expect(formatSubscriptionExpiryLocalized("en", meters[1])).toBe("");
    expect(formatSubscriptionExpiryLocalized("zh-CN", meters[0])).toMatch(/^续费 /);
    expect(normalizeChatGptAccountsCheck(check, "api", "workspaceKey")).toHaveLength(2);
    expect(normalizeChatGptAccountsCheck(check, "api", "id-personal")[0].workspace?.plan).toBe("Free");
    expect(normalizeChatGptAccountsCheck(check, "api", "")[0].workspace?.plan).toBe("Free");
    expect(normalizeChatGptAccountsCheck(check, "api", "not-in-response")).toEqual([]);
    expect(normalizeChatGptAccountsCheck(check)).toEqual([]);
    expect(normalizeChatGptAccountsCheck({ accounts: { team } }, "api", "")).toEqual([]);
  });

  it("keeps two separate Business workspaces even when the plan and the name match", () => {
    const second = { ...team, account: { ...team.account, account_id: "second" },
      last_active_subscription: { will_renew: false } };
    const meters = normalizeChatGptAccountsCheck({ accounts: { default: team, team, second } }, "api", "second");
    expect(meters.map((meter) => meter.resetAt)).toEqual([expires, renews]);
    expect(new Set(meters.map((meter) => meter.key)).size).toBe(2);
  });

  it("uses the expiry after cancellation and never calls an old renewal a future expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-09T16:04:28Z"));
    const cancelled = { ...team, last_active_subscription: { will_renew: false } };
    const [end] = normalizeChatGptAccountsCheck({ accounts: { team: cancelled } });
    const [renew] = normalizeChatGptAccountsCheck(check, "api", "id-work");
    expect(end).toMatchObject({ requestKind: "expires", resetAt: expires });
    expect(formatMeterValueLocalized("zh-CN", end)).toBe("距到期 7小时 0分钟 0秒");
    expect(formatMeterValueLocalized("en", renew)).toBe("Renews in 1h 0m 0s");
    expect(formatMeterValueLocalized("zh-CN", renew)).toBe("距续费 1小时 0分钟 0秒");
    vi.setSystemTime(new Date(expires));
    expect(formatMeterValueLocalized("en", end)).toBe("Expired");
    expect(formatMeterValueLocalized("zh-CN", renew)).toBe("待确认续费");
    const [noDate] = normalizeChatGptAccountsCheck({ accounts: { team: { ...cancelled,
      entitlement: { ...team.entitlement, expires_at: "invalid" } } } });
    expect(noDate.resetAt).toBeNull();
  });

  it("replaces all rows atomically and does not resurrect a removed workspace from a late response", () => {
    const old = snapshot(normalizeChatGptAccountsCheck(check, "api", "id-work"), 10);
    const fresh = snapshot(normalizeChatGptAccountsCheck({ accounts: { team } }), 20);
    const merged = mergeUsageSnapshots(old, fresh);
    expect(merged.meters).toHaveLength(1);
    expect(mergeUsageSnapshots(merged, old).meters).toEqual(merged.meters);
  });

  it("stores only the current plan and excludes names, IDs and legacy default subscriptions", async () => {
    let data: Record<string, unknown> = {};
    vi.stubGlobal("chrome", { runtime: {}, storage: { local: {
      set: (items: typeof data, done: () => void) => { data = items; done(); },
      get: (_key: string, done: (items: typeof data) => void) => done(data)
    } } });
    const current = snapshot(normalizeChatGptAccountsCheck(check, "api", "id-work"), 20);
    await setCachedSnapshot(current);
    expect(JSON.stringify(data)).not.toMatch(/Studio A|id-work|id-personal|chatgptfreeplan/);
    expect(current.meters[0].workspace?.name).toBe("Studio A");
    const saved = await getCachedSnapshot("chatgpt", "scope");
    expect(saved?.meters).toHaveLength(1);
    expect(saved?.meters[0].workspace?.plan).toBe("Business");
    data["aiUsage:chatgpt:scope:snapshot"] = snapshot([{ ...current.meters[0], workspace: undefined }], 1);
    expect((await getCachedSnapshot("chatgpt", "scope"))?.meters).toEqual([]);
  });
});
