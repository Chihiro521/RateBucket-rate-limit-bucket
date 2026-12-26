import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../site/demo-data";
import { orderGroups, usageView } from "../src/content/usageView";

describe("ChatGPT shared usage example", () => {
  it.each(["zh-CN", "en"] as const)("keeps the %s demo consistent before and after refresh", (lang) => {
    const now = Date.UTC(2026, 11, 26);
    for (const refreshed of [false, true]) {
      const snapshot = demoSnapshot("chatgpt", lang, refreshed, now);
      const view = usageView("chatgpt", snapshot, now);
      expect(view.groups.find(group => group.id === "plan")?.meters.map(m => m.windowSeconds))
        .toEqual([18_000, 604_800]);
      expect(view.groups.some(group => group.id === "feature:deep_research")).toBe(false);
      const top = orderGroups(view.groups, ["chatgpt:libraryStorage"])[0];
      expect(top.id).toBe("chatgpt:libraryStorage");
      const storage = top.meters[0];
      expect(storage.unit).toBe("bytes");
      expect(storage.used! + storage.remaining!).toBe(storage.total);
      expect(storage.usedPercent).toBeCloseTo(100 * storage.used! / storage.total!);
    }
  });
});
