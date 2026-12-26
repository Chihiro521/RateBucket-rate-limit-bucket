import { describe, expect, it, vi } from "vitest";
import { defaultLayout, layoutKey, memoryLayoutStore, PanelLayouts, parseLayout, type LayoutStore } from "../src/storage/panelLayout";
import { chipBox, dragBox, nearestDock, noteBox, panelBox } from "../src/content/widgetPosition";

const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

describe("panel layout storage", () => {
  it("separates ChatGPT identities and keeps other platform layouts per site", async () => {
    expect(layoutKey("chatgpt")).toBeNull();
    expect(layoutKey("chatgpt", " ")).toBeNull();
    expect(layoutKey("claude", "office")).toBe(layoutKey("claude", "home"));
    const store = memoryLayoutStore();
    const ids = ["a-home", "a-team-1", "a-team-2", "b-home"].map((scope) => layoutKey("chatgpt", scope));
    ids.push(layoutKey("claude"));
    const layouts = new PanelLayouts(store, vi.fn());
    layouts.select(ids[0]);
    layouts.edit((l) => ({ ...l, pinned: ["feature:deep_research"], collapsed: ["subscription"] }));
    for (const id of ids.slice(1)) {
      layouts.select(id);
      expect(layouts.value).toEqual(defaultLayout());
    }
    await settle();
    layouts.select(ids[0]);
    expect(layouts.value.pinned).toEqual(["feature:deep_research"]);
    layouts.destroy();
    const next = new PanelLayouts(store, vi.fn());
    next.select(ids[0]);
    await settle();
    expect(next.value.collapsed).toEqual(["subscription"]);
    next.select(null);
    next.edit((l) => ({ ...l, collapsed: ["plan"] }));
    expect(next.temporary).toBe(true);
    next.select(ids[1]);
    await settle();
    expect(next.value.collapsed).toEqual([]);
    next.destroy();
  });

  it("never applies a delayed read to a new workspace or overwrites an early user action", async () => {
    let release!: (v: unknown) => void;
    const slow = new Promise<unknown>((resolve) => { release = resolve; });
    const write = vi.fn(async () => {});
    const layouts = new PanelLayouts({ read: (key) => key === "a" ? slow : Promise.resolve(defaultLayout()), write }, vi.fn());
    layouts.select("a");
    layouts.edit((l) => ({ ...l, collapsed: [...l.collapsed, "subscription"] }));
    layouts.select("b");
    release({ ...defaultLayout(), pinned: ["plan"], collapsed: ["legacy"] });
    await settle();
    expect(layouts.value).toEqual(defaultLayout());
    expect(write).toHaveBeenCalledWith("a", { ...defaultLayout(), pinned: ["plan"], collapsed: ["legacy", "subscription"] });
    layouts.select("a");
    expect(layouts.value.pinned).toEqual(["plan"]);
    layouts.destroy();
  });

  it("retries a failed read before saving and merges edits with the original preferences", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ...defaultLayout(), motion: false, pinned: ["plan"] });
    const write = vi.fn(async () => {});
    const layouts = new PanelLayouts({ read, write }, vi.fn());
    layouts.select("home");
    await settle();
    expect(layouts.failed).toBe(true);
    layouts.edit((l) => ({ ...l, collapsed: ["subscription"] }));
    expect(layouts.value.collapsed).toEqual(["subscription"]);
    expect(write).not.toHaveBeenCalled();
    layouts.retry();
    layouts.retry();
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(layouts.failed).toBe(false);
    expect(write).toHaveBeenCalledWith("home", { ...defaultLayout(), motion: false, pinned: ["plan"], collapsed: ["subscription"] });
    layouts.destroy();
  });

  it("serializes rapid writes, retries on failure and detaches external updates on unmount", async () => {
    let resolve!: () => void;
    const first = new Promise<void>((done) => { resolve = done; });
    let send!: (key: string, value: unknown) => void;
    const stop = vi.fn();
    const store: LayoutStore = {
      read: async () => defaultLayout(),
      write: vi.fn().mockReturnValueOnce(first).mockRejectedValueOnce(new Error("full")).mockResolvedValue(undefined),
      listen(fn) { send = fn; return stop; }
    };
    const layouts = new PanelLayouts(store, vi.fn());
    layouts.select("team");
    await settle();
    layouts.edit((l) => ({ ...l, motion: false }));
    layouts.edit((l) => ({ ...l, pinned: ["first"] }));
    layouts.edit((l) => ({ ...l, pinned: ["first", "second"] }));
    send("team", defaultLayout());
    expect(store.write).toHaveBeenCalledTimes(1);
    resolve();
    await settle();
    expect(store.write).toHaveBeenCalledTimes(2);
    expect(layouts.failed).toBe(true);
    expect(layouts.value.pinned).toEqual(["first", "second"]);
    layouts.retry();
    await settle();
    expect(layouts.failed).toBe(false);
    send("other", defaultLayout());
    expect(layouts.value.motion).toBe(false);
    send("team", { ...defaultLayout(), hover: false });
    expect(layouts.value).toMatchObject({ motion: true, hover: false, pinned: [] });
    layouts.destroy();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("tolerates invalid and old records without discarding intact controls", () => {
    expect(parseLayout({ version: 2, pinned: ["x"] })).toEqual(defaultLayout());
    expect(parseLayout({ version: 1, pinned: [42, "a", "a", {}, "", "b"], hover: false, collapsed: true }))
      .toEqual({ ...defaultLayout(), hover: false, pinned: ["a", "b"] });
  });
});

describe("docking geometry", () => {
  it("follows the original grab offset across the middle and constrains the visible art at the edges", () => {
    const chip = { width: 184, height: 44, head: 100, feet: 22 };
    const viewport = { width: 1080, height: 768 };
    expect(dragBox(500 - 130, 400 - 14, chip, viewport)).toMatchObject({ x: 370, y: 386 });
    expect(dragBox(-10, 0, chip, viewport)).toMatchObject({ x: 8, y: 108 });
    expect(dragBox(1070, 750, chip, viewport)).toMatchObject({ x: 888, y: 694 });
  });

  it.each([[1280, 840], [390, 830], [320, 480], [520, 260]])("keeps both chip and controls on screen at %i × %i", (width, height) => {
    const viewport = { width, height };
    const chip = { width: 184, height: 44, head: 100, feet: 22 };
    for (const x of [0, width / 2, width]) for (const y of [0, height / 2, height]) {
      const dock = nearestDock(x, y, viewport, chip);
      const anchor = chipBox(dock, chip, viewport);
      expect(anchor.x).toBeGreaterThanOrEqual(8);
      expect(anchor.x + anchor.width).toBeLessThanOrEqual(width - 8);
      expect(anchor.y - chip.head).toBeGreaterThanOrEqual(8);
      expect(anchor.y + anchor.height + chip.feet).toBeLessThanOrEqual(height - 8);
      const p = panelBox(dock, anchor, { width: Math.min(390, width - 16), height: Math.min(552, height - 16) }, viewport);
      expect(p.x).toBeGreaterThanOrEqual(8);
      expect(p.y).toBeGreaterThanOrEqual(8);
      expect(p.x + p.width).toBeLessThanOrEqual(width - 8);
      expect(p.y + p.height).toBeLessThanOrEqual(height - 8);
      const note = noteBox(anchor, chip, { width: 249, height: 117 }, viewport);
      expect(note.x).toBeGreaterThanOrEqual(8);
      expect(note.x + 249).toBeLessThanOrEqual(width - 8);
      expect(note.y).toBeGreaterThanOrEqual(8);
      expect(note.y + Math.min(note.maxHeight, 117)).toBeLessThanOrEqual(height - 8);
      expect(chipBox(dock, chip, viewport)).toEqual(anchor);
    }
  });
});
