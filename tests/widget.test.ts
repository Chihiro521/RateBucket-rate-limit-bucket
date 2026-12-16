// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UsageWidget } from "../src/content/widget";
import { normalizeChatGptAccountsCheck, normalizeChatGptEndpoint, normalizeChatGptWhamUsage } from "../src/platforms/chatgpt";
import type { PlatformId, UsageSnapshot } from "../src/platforms/types";
import { museSnapshotFromResult, parseMuseSubscriptionJson } from "../src/platforms/muse";
import { MUSE_RESPONSE } from "./museFixture";

let frames: FrameRequestCallback[];
let widgets: UsageWidget[];
function flush(): void { while (frames.length) for (const fn of frames.splice(0)) fn(0); }
function snapshot(platform: PlatformId, remaining = 22): UsageSnapshot {
  return { platform, source: "api", updatedAt: Date.now(), checkedAt: Date.now(), status: "ok", meters: [
    { key: "limits_progress:deep_research", label: "Deep Research", remaining, source: "api", confidence: "high", observedAt: Date.now() },
    { key: "limits_progress:image_gen", label: "Image Generation", remaining: 120, source: "api", confidence: "low", quotaState: "unknown", observedAt: Date.now() }
  ] };
}
function mount(platform: PlatformId = "chatgpt") {
  const refresh = vi.fn(), save = vi.fn();
  const widget = new UsageWidget(platform, refresh, { onLanguageModeSave: save }); widgets.push(widget);
  widget.setLanguageMode("zh-CN"); widget.mount(); widget.setSnapshot(snapshot(platform)); flush();
  const host = document.getElementById("ai-usage-floating-monitor")!;
  const root = host.shadowRoot!;
  root.querySelector<HTMLButtonElement>(".gpt-restore-chip,.collapsed")!.click(); flush();
  return { widget, root, refresh, save };
}

beforeEach(() => {
  frames = []; widgets = []; vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.push(fn); return frames.length; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("chrome", { runtime: { getURL: (path: string) => `/assets/${path}` } });
});
afterEach(() => { widgets.forEach((widget) => widget.destroy()); document.documentElement.querySelectorAll("#ai-usage-floating-monitor").forEach((node) => node.remove()); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("existing widget experience", () => {
  it("shows one workspace balance alongside my own monthly limit and switches to personal credits", () => {
    const { widget, root } = mount();
    const meters = normalizeChatGptWhamUsage({ plan_type: "team", credits: { balance: "0" },
      spend_control: { individual_limit: { limit: 1000, used: 375, remaining_percent: 62.5, reset_at: Date.now() + 3600_000 } } });
    const balance = normalizeChatGptEndpoint("chatgpt:creditBalance", { balance: "2,869" });
    const resets = normalizeChatGptWhamUsage({ rate_limit_reset_credits: { available_count: 2 } });
    widget.setSnapshot({ ...snapshot("chatgpt"), meters: [...resets, ...meters, ...balance] }); flush();
    const rows = () => Array.from(root.querySelectorAll(".meter-top"), (row) => row.textContent);
    expect(rows()).toEqual(["工作空间额度剩余 2,869", "我的月限额剩余 625 / 1,000 积分", "可用重置次数剩余 2"]);
    expect(root.textContent).toContain("1小时后重置");
    expect(root.querySelectorAll(".bar")).toHaveLength(0);
    widget.setLanguageMode("en"); flush();
    expect(rows()).toEqual(["Workspace creditsRemaining 2,869", "My monthly limitRemaining 625 / 1,000 credits", "Available resetsRemaining 2"]);
    widget.setLanguageMode("zh-CN");
    widget.setSnapshot({ ...snapshot("chatgpt"), scopeKey: "home", meters:
      normalizeChatGptWhamUsage({ plan_type: "plus", credits: { balance: "0" } }) }); flush();
    expect(rows()).toEqual(["个人积分剩余 0"]);
  });

  it("shows both plan percentages ahead of separate limits, then only the returned weekly window", () => {
    const { widget, root } = mount();
    const meters = normalizeChatGptWhamUsage({ plan_type: "plus", rate_limit: {
      primary_window: { used_percent: 100, limit_window_seconds: 604_800 },
      secondary_window: { used_percent: 3, limit_window_seconds: 18_000, reset_at: Date.now() + 3600_000 }
    }, credits: { balance: "0" }, code_review_rate_limit: { primary_window: { used_percent: 99 } } });
    const blocked = { ...snapshot("chatgpt").meters[1], quotaState: "blocked" as const, remaining: 0 };
    widget.setSnapshot({ ...snapshot("chatgpt"), meters: [blocked, ...meters] }); flush();
    const plan = root.querySelector(".meter-section")!;
    expect(plan.textContent).toContain("ChatGPT / Codex 套餐额度");
    expect(plan.textContent).toContain("Instant");
    expect(plan.textContent).toContain("1小时后重置");
    expect(plan.textContent).not.toContain("代码审查");
    expect(Array.from(plan.querySelectorAll(".meter-value"), (n) => n.textContent)).toEqual(["97% 剩余", "0% 剩余"]);
    expect(root.textContent).toContain("已达到上限");
    root.querySelector<HTMLButtonElement>('button[title="隐藏用量面板"]')!.click(); flush();
    const chip = root.querySelector<HTMLButtonElement>(".gpt-restore-chip")!;
    expect(Array.from(chip.querySelectorAll(".primary span"), (n) => n.textContent)).toEqual(["5h 97%", "周 0%"]);
    expect(chip.querySelector(".plan-low")?.textContent).toBe("周 0%");
    expect(chip.title).toContain("每周窗口 0% 剩余");
    widget.setLanguageMode("en");
    widget.setSnapshot({ ...snapshot("chatgpt"), meters: normalizeChatGptWhamUsage({ plan_type: "pro",
      rate_limit: { primary_window: { used_percent: 99.8, limit_window_seconds: 604_800 } } }) }); flush();
    expect(chip.querySelector(".primary")?.textContent).toBe("Wk 0.2%");
    chip.click(); flush();
    expect(root.textContent).toContain("Weekly window");
    expect(root.textContent).not.toContain("5-hour");
    expect(root.textContent).toContain("0.2% remaining");
  });

  it("expands subscriptions in place, ticks each workspace and collapses on a switch", () => {
    const { widget, root, refresh } = mount();
    const end = new Date(Date.now() + 120_000).toISOString();
    const team = { account: { name: "Studio A", structure: "workspace", plan_type: "team" },
      entitlement: { renews_at: end }, last_active_subscription: { will_renew: true } };
    const accounts = { office: team, home: { account: { structure: "personal", plan_type: "plus" },
      entitlement: { expires_at: new Date(Date.now() + 60_000).toISOString() } } };
    const reading = (scopeKey: string) => ({ ...snapshot("chatgpt"), scopeKey,
      meters: normalizeChatGptAccountsCheck({ accounts }, "api", scopeKey) });
    widget.setSnapshot(reading("office")); flush();
    const toggle = root.querySelector<HTMLButtonElement>(".subscription-toggle")!;
    expect(toggle.textContent).toContain("2 个空间");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelectorAll(".subscription-row")).toHaveLength(1);
    expect(root.querySelector(".workspace-name")!.textContent).toBe("Studio A");
    expect(root.querySelector(".workspace-current")!.textContent).toBe("当前空间");
    toggle.focus(); toggle.click(); flush();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(root.querySelectorAll(".subscription-row")).toHaveLength(2);
    expect(root.querySelectorAll(".workspace-current")).toHaveLength(1);
    expect(root.activeElement).toBe(toggle);
    vi.advanceTimersByTime(1000); flush();
    expect(Array.from(root.querySelectorAll('[data-time="subscription"]'), (node) => node.textContent))
      .toEqual(["距续费 1分钟 59秒", "距到期 59秒"]);
    widget.setLanguageMode("en"); flush();
    expect(toggle.textContent).toContain("2 workspaces");
    expect(root.textContent).toContain("Personal");
    widget.setSnapshot(reading("home")); flush();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelector(".subscription-row")!.textContent).toContain("ChatGPT Plus");
    expect(root.querySelectorAll(".subscription-row")).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("shows the daily limit and recovery time in the existing image row and expires it locally", () => {
    const { widget, root } = mount();
    widget.setSnapshot({ ...snapshot("chatgpt"), meters: [snapshot("chatgpt").meters[0], {
      key: "limits_progress:image_gen", label: "Image Generation", source: "intercepted", confidence: "low",
      quotaState: "blocked", rawKind: "limits_progress", observedAt: Date.now(), resetAt: Date.now() + 60_000,
      imageLimit: true
    }] }); flush();
    const row = root.querySelector('[data-node-key="meter:limits_progress:image_gen"]')!;
    expect(row.textContent).toContain("图像生成");
    expect(row.textContent).toContain("已达到上限");
    expect(row.textContent).toContain("预计恢复");
    expect(row.textContent).toContain("助手回复");
    expect(row.querySelector(".bar")).toBeNull();
    expect(root.textContent).not.toContain("未校准");
    expect(root.textContent).not.toContain("图像生成提醒");
    expect(root.querySelectorAll('[data-node-key="meter:limits_progress:image_gen"]')).toHaveLength(1);
    vi.advanceTimersByTime(60_000); flush();
    expect(root.querySelector('[data-node-key="meter:chatgpt:imageNotice"]')).toBeNull();
    expect(root.querySelector('[data-node-key="meter:limits_progress:image_gen"]')?.textContent).not.toContain("已达到上限");
    expect(root.querySelector('[data-node-key="meter:limits_progress:image_gen"]')?.textContent).toContain("待确认恢复");
  });
  it.each<PlatformId>(["chatgpt", "grok", "claude", "kimi", "gemini", "perplexity", "muse"])("keeps %s theme, mascot and language settings without IP UI", (platform) => {
    const { root } = mount(platform);
    expect(root.querySelector(".capsule-mascot")).toBeNull(); // mascot is retained in the collapsed chip, not duplicated in a panel
    expect(root.querySelector(".panel,.gpt-panel")).not.toBeNull();
    expect(root.textContent).not.toContain("IP 检测"); expect(root.textContent).not.toContain("proxycheck");
    expect(root.textContent).not.toContain("账号状态");
    expect(root.textContent).not.toContain("发送门禁");
    expect(root.textContent).not.toContain("PoW");
    root.querySelector<HTMLButtonElement>('[data-action="settings"]')!.click(); flush();
    expect(root.querySelector("select")).not.toBeNull(); expect(root.querySelector('input[type="password"]')).toBeNull();
  });
  it("shows Muse official balance text and expiry while keeping the weekly chip primary", () => {
    const { widget, root, refresh } = mount("muse");
    const reading = museSnapshotFromResult(parseMuseSubscriptionJson(MUSE_RESPONSE), "api", Date.now());
    // An exhausted top-up must not replace the still-available weekly quota in the chip.
    reading.meters[1].remainingPercent = 0;
    widget.setSnapshot(reading); flush();
    expect(root.textContent).toContain("Muse 用量");
    expect(root.textContent).toContain("10 亿个词元");
    expect(root.textContent).toContain("从不过期");
    expect(root.textContent).not.toContain("40000000");
    root.querySelector<HTMLButtonElement>('button[title="刷新用量"]')!.click();
    expect(refresh).toHaveBeenCalledOnce();
    root.querySelector<HTMLButtonElement>('button[title="收起用量组件"]')!.click(); flush();
    expect(root.querySelector(".primary")?.textContent).toBe("55% 剩余");
    widget.setLanguageMode("en");
    root.querySelector<HTMLButtonElement>(".collapsed")!.click(); flush();
    expect(root.textContent).toContain("Never expires");
    expect(root.textContent).toContain("10 亿个词元");
    widget.setSnapshot({ ...reading, meters: reading.meters.map((meter) => meter.key === "muse:topup"
      ? { ...meter, displayValue: "已使用 0%（剩余 9.99 亿个词元）" } : meter) }); flush();
    expect(root.textContent).toContain("9.99 亿个词元");
    expect(root.textContent).not.toContain("10 亿个词元");
  });
  it("reuses rows and scroll container through refresh and timer updates", () => {
    const { widget, root } = mount();
    const content = root.querySelector<HTMLElement>(".gpt-content")!, row = root.querySelector('[data-node-key="meter:limits_progress:deep_research"]');
    content.scrollTop = 123;
    widget.setLoading(true); widget.setSnapshot(snapshot("chatgpt", 21)); widget.setLoading(false); flush();
    expect(root.querySelector(".gpt-content")).toBe(content); expect(content.scrollTop).toBe(123);
    expect(root.querySelector('[data-node-key="meter:limits_progress:deep_research"]')).toBe(row);
    vi.advanceTimersByTime(1000); flush(); expect(root.querySelector(".gpt-content")).toBe(content);
    expect(root.textContent).toContain("剩余 21");
  });
  it("preserves language selection and focus across data updates and closes with Escape", () => {
    const { widget, root, save } = mount();
    const button = root.querySelector<HTMLButtonElement>('[data-action="settings"]')!;
    button.click(); flush();
    const select = root.querySelector<HTMLSelectElement>("select")!;
    select.focus(); select.value = "en"; select.dispatchEvent(new Event("change")); flush();
    widget.setSnapshot(snapshot("chatgpt", 20)); flush();
    expect(root.querySelector("select")).toBe(select); expect(select.value).toBe("en"); expect(root.activeElement).toBe(select);
    expect(save).toHaveBeenCalledWith("en");
    select.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); flush();
    expect(root.querySelector(".settings-popover")).toBeNull(); expect(root.activeElement).toBe(button);
  });
  it("hides cached image counts and labels stale data independently", () => {
    const { root } = mount();
    expect(root.querySelector('[data-node-key="meter:limits_progress:image_gen"]')).toBeNull();
    expect(root.textContent).not.toContain("未校准");
    const row = root.querySelector('[data-node-key="meter:limits_progress:deep_research"]')!;
    vi.advanceTimersByTime(121_000); flush(); expect(row.textContent).toContain("数据较旧");
  });

  it("counts subscription seconds locally without refreshing, replacing rows or losing scroll", () => {
    const { widget, root, refresh } = mount();
    const initial = snapshot("chatgpt");
    const subscription = { key: "chatgpt:subscription", label: "ChatGPT subscription", rawKind: "chatgpt.subscription",
      metricKind: "subscription" as const, source: "intercepted" as const, confidence: "high" as const,
      observedAt: Date.now(), resetAt: new Date(Date.now() + (15 * 86_400 + 5 * 3600 + 43 * 60 + 2) * 1000).toISOString() };
    widget.setSnapshot({ ...initial, meters: [subscription, ...initial.meters] }); flush();
    const value = root.querySelector<HTMLElement>('[data-time="subscription"]')!;
    const row = value.closest(".meter");
    const content = root.querySelector<HTMLElement>(".gpt-content")!;
    content.scrollTop = 123;
    expect(value.textContent).toBe("剩余 15天 5小时 43分钟 2秒");
    vi.advanceTimersByTime(1000); flush();
    expect(value.textContent).toBe("剩余 15天 5小时 43分钟 1秒");
    widget.setSnapshot({ ...snapshot("chatgpt", 21), meters: [subscription, ...snapshot("chatgpt", 21).meters] }); flush();
    vi.advanceTimersByTime(1000); flush();
    expect(value.textContent).toBe("剩余 15天 5小时 43分钟 0秒");
    expect(root.querySelector('[data-time="subscription"]')).toBe(value);
    expect(value.closest(".meter")).toBe(row);
    expect(root.querySelector(".gpt-content")).toBe(content);
    expect(content.scrollTop).toBe(123);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("catches up immediately after a hidden tab and clamps an expired subscription to zero", () => {
    const { widget, root, refresh } = mount();
    widget.setSnapshot({ ...snapshot("chatgpt"), meters: [{ key: "chatgpt:subscription", label: "ChatGPT subscription",
      rawKind: "chatgpt.subscription", source: "intercepted", confidence: "high", resetAt: new Date(Date.now() + 90_000).toISOString() }] }); flush();
    const value = root.querySelector<HTMLElement>('[data-time="subscription"]')!;
    expect(value.textContent).toBe("剩余 1分钟 30秒");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    vi.advanceTimersByTime(65_000); flush();
    expect(value.textContent).toBe("剩余 1分钟 30秒");
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(value.textContent).toBe("剩余 25秒");
    vi.advanceTimersByTime(26_000); flush();
    expect(value.textContent).toBe("剩余 0秒");
    expect(root.querySelector('[data-time="subscription"]')).toBe(value);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the captured drag node alive while quota responses arrive", () => {
    const { widget, root } = mount();
    root.querySelector<HTMLButtonElement>('button[title="隐藏用量面板"]')!.click(); flush();
    const chip = root.querySelector<HTMLButtonElement>(".gpt-restore-chip")!;
    chip.setPointerCapture = vi.fn(); chip.releasePointerCapture = vi.fn();
    chip.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 30, clientY: 30 }));
    widget.setSnapshot(snapshot("chatgpt", 19)); flush(); expect(root.querySelector(".gpt-restore-chip")).toBe(chip);
    chip.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 80, clientY: 100 }));
    chip.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    chip.dispatchEvent(new MouseEvent("click", { detail: 1 })); flush();
    expect(root.querySelector(".gpt-panel")).toBeNull();
  });
});
