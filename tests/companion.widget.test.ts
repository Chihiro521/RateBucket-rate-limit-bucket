// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UsageWidget } from "../src/content/widget";
import { localDay, memoryCompanionStore, type CompanionStore } from "../src/storage/companion";
import type { PlatformId, UsageSnapshot } from "../src/platforms/types";

let frames: FrameRequestCallback[];
let instances: UsageWidget[];
let focused: boolean;
let visible: boolean;
let store: CompanionStore;
const base = new Date(2026, 9, 14, 9, 0, 0).getTime();

async function flush(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  while (frames.length) for (const fn of frames.splice(0)) fn(performance.now());
}

function reading(left = 55, scopeKey = "example"): UsageSnapshot {
  return {
    platform: "chatgpt", updatedAt: Date.now(), status: "ok", source: "api", scopeKey,
    meters: [{ key: "wham:primary_window", label: "5 hours", source: "api", confidence: "high",
      remainingPercent: left, chatGptPlan: "plus", windowSeconds: 18_000, observedAt: Date.now() }]
  };
}

async function mount(platform: PlatformId = "chatgpt", companionStore = store) {
  const refresh = vi.fn();
  const widget = new UsageWidget(platform, refresh, { companionStore });
  instances.push(widget);
  widget.setLanguageMode("zh-CN");
  widget.mount();
  widget.setSnapshot({ ...reading(), platform });
  await flush();
  const host = Array.from(document.querySelectorAll("#ai-usage-floating-monitor")).at(-1)!;
  const root = host.shadowRoot!;
  const action = (name: string) => root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')!;
  const click = async (name: string) => {
    action(name).click();
    await flush();
  };
  return { root, widget, refresh, action, click, say: () => root.querySelector(".friend-bubble")?.textContent };
}

beforeEach(() => {
  frames = []; instances = [];
  focused = visible = true;
  vi.useFakeTimers();
  vi.setSystemTime(base);
  store = memoryCompanionStore();
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible ? "visible" : "hidden");
  vi.stubGlobal("chrome", { runtime: { getURL: (path: string) => "/demo/" + path } });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.push(fn); return frames.length; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  for (const widget of instances) widget.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("companion integration in the widget", () => {
  it("does not award for mounting, preview auto-open, refresh or layout changes", async () => {
    const { root, widget, click, refresh } = await mount();
    widget.openPanel();
    await flush();
    await click("refresh");
    await click("settings");
    await click("friend-normal");
    await click("friend-motion");
    await click("friend-speech");
    const { state } = await store.send({ type: "read" });
    expect(state).toMatchObject({ points: 0, activity: "normal", speech: false, motion: false });
    expect(root.querySelector(".friend-progress")?.textContent).toContain("好感 0");
    expect(refresh).toHaveBeenCalledTimes(1);
    await click("back");
    await click("close");
    await click("open");
    await click("close");
    await click("open");
    expect((await store.send({ type: "read" })).state).toMatchObject({ points: 1, open: true, touch: false });
  });

  it("keeps all 31 entries available and shares new unlocks with other open sites", async () => {
    const first = await mount();
    const other = await mount("gemini");
    await first.click("open");
    await first.click("settings");
    await first.click("friend-journal");
    expect(first.root.querySelectorAll(".friend-picker option")).toHaveLength(31);
    expect(first.root.querySelectorAll(".friend-tile:disabled")).toHaveLength(5);
    expect(first.root.querySelector(".friend-fallback")).toBeTruthy();
    await store.send({ type: "earn", event: "touch" });
    await flush();
    expect(first.root.querySelector(".friend-progress")?.textContent).toContain("好感 2");
    vi.setSystemTime(base + 86_400_000);
    await other.click("open");
    expect(other.say()).toContain("隔空击掌");
    expect(first.say()).toBe("");
    expect(first.action("friend-play-five").disabled).toBe(false);
    expect(first.action("friend-play-hide").disabled).toBe(true);
    await first.click("friend-play-five");
    await first.click("friend-answer");
    expect(first.root.querySelector(".friend-cue")?.textContent).toContain("配合");
    expect((await store.send({ type: "read" })).state).toMatchObject({ points: 4, days: 2 });
    await first.click("friend-end");
    first.widget.setLanguageMode("en");
    await flush();
    expect(first.root.querySelector(".friend-journal")?.textContent).toContain("High five");
    expect(first.root.querySelectorAll(".friend-stage")).toHaveLength(1);
  });

  it("re-enters the panel from the journal without mounting a second character or rewarding a replay", async () => {
    const { root, widget, click, action } = await mount();
    widget.openPanel();
    await flush();
    await click("settings");
    await click("friend-journal");
    const stage = root.querySelector(".friend-stage");
    widget.openPanel({ edge: "top", offset: 115 });
    await flush();
    expect(root.querySelector(".settings-popover")).toBeNull();
    expect(root.querySelector(".friend-stage")).toBe(stage);
    expect(action("settings").closest("[inert]")).toBeNull();
    expect(root.activeElement).toBe(action("settings"));
    expect((await store.send({ type: "read" })).state.points).toBe(0);
  });

  it("keeps live controls usable if local progress storage fails", async () => {
    const broken: CompanionStore = { send: async () => { throw new Error("unavailable"); }, listen: () => () => {} };
    const { root, click, action } = await mount("grok", broken);
    await click("open");
    await click("settings");
    expect(root.querySelector(".friend-box .layout-warning")?.textContent).toContain("暂时无法保存");
    await click("friend-journal");
    expect(root.querySelectorAll(".friend-picker option")).toHaveLength(31);
    await click("friend-back");
    await click("back");
    expect(action("refresh")).toBeTruthy();
  });

  it("keeps the journal playable and returns from unanswered invitations without a canvas", async () => {
    const { root, click, action } = await mount("chatgpt", memoryCompanionStore({ points: 50 }));
    await click("open");
    await click("settings");
    await click("friend-journal");
    await click("friend-play-five");
    expect(root.querySelector(".friend-stage")?.hasAttribute("hidden")).toBe(true);
    await flush(18_100);
    expect(action("friend-answer").getAttribute("aria-disabled")).toBe("true");
    await flush(2500);
    expect(root.querySelector(".friend-picker")).toBeTruthy();
    await click("friend-play-hug");
    await click("friend-answer");
    await flush(2500);
    expect(root.querySelector(".friend-picker")).toBeTruthy();
  });

  it("uses the most recent value when two readings arrive in one announcement", async () => {
    const { widget, say } = await mount();
    await flush(30);
    widget.setSnapshot(reading(4));
    await flush(30);
    widget.setSnapshot(reading(3));
    await flush(160);
    expect(say()).toContain("3%");
    expect(say()).not.toContain("4%");
  });

  it("speaks only in a focused foreground tab without stealing editor focus", async () => {
    const { say, root, widget, click } = await mount();
    const editor = document.createElement("textarea");
    document.body.append(editor);
    editor.value = "A local draft";
    editor.focus();
    await flush(20);
    widget.setSnapshot(reading(4));
    await flush(180);
    expect(say()).toContain("4%");
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe("A local draft");
    await flush(4300);
    expect(say()).toBe("");
    focused = false;
    widget.setSnapshot(reading(0));
    await flush(150);
    focused = true;
    await flush(200);
    expect(say()).toBe("");
    widget.setSnapshot(reading(46));
    visible = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await flush(300);
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await flush(300);
    expect(say()).toBe("");
    editor.remove();
    await click("open"); await click("settings"); await click("friend-speech"); await click("back");
    widget.setSnapshot(reading(2));
    await flush(220);
    expect(say()).toBe("");
    expect(root.querySelector('[data-action="alerts"]')).toBeTruthy();
  });

  it("never replays an old notification after an account switch or a quick background turn", async () => {
    const { say, widget } = await mount();
    await flush(10);
    widget.setSnapshot(reading(0));
    await flush(10);
    widget.setSnapshot(reading(73, "work"));
    await flush(200);
    expect(say()).toBe("");
    widget.setSnapshot(reading(4, "work"));
    await flush(40);
    visible = false;
    document.dispatchEvent(new Event("visibilitychange"));
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await flush(240);
    expect(say()).toBe("");
  });

  it("reserves one invitation across two visible widgets, pausing on settings or quiet mode", async () => {
    const shared = memoryCompanionStore({ day: localDay(base), points: 3, days: 2 });
    const first = await mount("chatgpt", shared);
    const other = await mount("claude", shared);
    await flush(91_000);
    expect([first.say(),other.say()].filter(s => s?.includes("隔空击掌"))).toHaveLength(1);
    await flush(8_000);
    await shared.send({ type: "activity", value: "quiet" });
    await flush();
    const stamp = (await shared.send({ type: "read" })).state.lastChat;
    await flush(611_000);
    expect((await shared.send({ type: "read" })).state.lastChat).toBe(stamp);
    expect(first.say()).toBe("");
    expect(other.say()).toBe("");
    expect(first.refresh).not.toHaveBeenCalled();
  });

  it("counts accepting an invitation as one interaction, including its keyboard reply", async () => {
    const shared = memoryCompanionStore({ day: localDay(base), points: 3, days: 2, open: true });
    const { root, say, click } = await mount("chatgpt", shared);
    await flush(91_000);
    expect(say()).toContain("隔空击掌");
    root.querySelector<HTMLButtonElement>(".friend-touch")!.click();
    await flush();
    expect(root.querySelector(".friend-cue")?.textContent).toContain("手心");
    expect((await shared.send({ type: "read" })).state).toMatchObject({ points: 4, touch: true });
    await click("friend-answer");
    expect((await shared.send({ type: "read" })).state.points).toBe(4);
  });

  it("invites the newest moment first and varies the opening invitation between days", async () => {
    const newest = await mount("chatgpt", memoryCompanionStore({ points: 50, days: 25 }));
    const nextDay = await mount("claude", memoryCompanionStore({ points: 52, days: 26 }));
    const later = await mount("kimi", memoryCompanionStore({ points: 54, days: 27 }));
    await flush(91_000);
    expect(newest.say()).toContain("抱抱");
    expect(nextDay.say()).toContain("兔兔又躲");
    expect(later.say()).toContain("纸条");
  });

  it("unsubscribes and cancels delayed notifications when destroyed", async () => {
    const send = vi.fn(store.send);
    const stop = vi.fn();
    const { widget, root } = await mount("chatgpt", { send, listen: () => stop });
    await flush(5);
    widget.setSnapshot(reading(0));
    widget.destroy();
    instances = [];
    await flush(95_000);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.map(([command]) => command.type)).toEqual(["read"]);
    expect(root.querySelector(".friend-stage")).toBeNull();
    expect(root.querySelector(".friend-bubble")).toBeNull();
  });
});
