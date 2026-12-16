import { describe, expect, it, vi, afterEach } from "vitest";
import { migrateRetiredFeatures } from "../src/storage/migrations";
import { getCachedSnapshot, setCachedSnapshot } from "../src/storage/cache";
import type { UsageSnapshot } from "../src/platforms/types";

afterEach(() => vi.unstubAllGlobals());
describe("retired feature migration and scoped cache", () => {
  it("removes only known retired keys once, without reading IP key values", async () => {
    const values: Record<string, unknown> = {};
    const storage = { get: vi.fn(async (key: string) => ({ [key]: values[key] })), remove: vi.fn(async (_keys: string[]) => undefined), set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(values, items); }) };
    await migrateRetiredFeatures(storage); await migrateRetiredFeatures(storage);
    expect(storage.remove).toHaveBeenCalledTimes(2);
    expect(storage.remove.mock.calls[0][0]).toContain("aiUsage:ipRisk:settings");
    expect(storage.remove.mock.calls[0][0]).not.toContain("aiUsage:language");
    expect(storage.remove.mock.calls[1][0]).toEqual(["aiUsage:chatgpt:sentinelState", "aiUsage:chatgpt:sentinelObservations"]);
    expect(storage.get.mock.calls.every(([key]) => key.startsWith("aiUsage:migration:"))).toBe(true);
  });
  it("removes account-status records even when the earlier quota migration is already complete", async () => {
    const values: Record<string, unknown> = { "aiUsage:migration:quota-v2": true };
    const storage = { get: vi.fn(async (key: string) => ({ [key]: values[key] })), remove: vi.fn(async (_keys: string[]) => undefined), set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(values, items); }) };
    await migrateRetiredFeatures(storage); await migrateRetiredFeatures(storage);
    expect(storage.remove).toHaveBeenCalledOnce();
    expect(storage.remove.mock.calls[0][0]).toEqual(["aiUsage:chatgpt:sentinelState", "aiUsage:chatgpt:sentinelObservations"]);
    expect(storage.remove.mock.calls[0][0]).not.toContain("aiUsage:chatgpt:snapshot");
  });
  it("does not read an old platform-wide ChatGPT cache or persist an unknown scope", async () => {
    const get = vi.fn(), set = vi.fn();
    vi.stubGlobal("chrome", { runtime: {}, storage: { local: { get, set } } });
    const value: UsageSnapshot = { platform: "chatgpt", source: "api", updatedAt: 123, status: "ok", meters: [] };
    expect(await getCachedSnapshot("chatgpt")).toBeNull(); await setCachedSnapshot(value);
    expect(get).not.toHaveBeenCalled(); expect(set).not.toHaveBeenCalled();
  });
  it("reads and writes separate hashed account cache keys", async () => {
    const data: Record<string, unknown> = {};
    const get = vi.fn((key: string, done: (items: Record<string, unknown>) => void) => done({ [key]: data[key] }));
    const set = vi.fn((items: Record<string, unknown>, done: () => void) => { Object.assign(data, items); done(); });
    vi.stubGlobal("chrome", { runtime: {}, storage: { local: { get, set } } });
    const value: UsageSnapshot = { platform: "chatgpt", scopeKey: "a".repeat(64), source: "api", updatedAt: 123, status: "ok", meters: [] };
    await setCachedSnapshot(value);
    expect((await getCachedSnapshot("chatgpt", "a".repeat(64)))?.scopeKey).toBe(value.scopeKey);
    expect(await getCachedSnapshot("chatgpt", "b".repeat(64))).toBeNull();
  });
  it("discards old image counts on read and write without discarding an explicit block or the weekly balance", async () => {
    const legacy: UsageSnapshot = { platform: "chatgpt", scopeKey: "a", source: "api", updatedAt: 123, status: "ok", meters: [
      { key: "limits_progress:image_gen", label: "Image Generation", remaining: 120, quotaState: "unknown", source: "api", confidence: "low" },
      { key: "wham:primary_window", label: "Weekly window", remainingPercent: 41, source: "api", confidence: "high" }
    ] };
    const data: Record<string, unknown> = { "aiUsage:chatgpt:a:snapshot": legacy };
    vi.stubGlobal("chrome", { runtime: {}, storage: { local: {
      get: (_key: string, done: (items: typeof data) => void) => done(data),
      set: (items: typeof data, done: () => void) => { Object.assign(data, items); done(); }
    } } });
    expect((await getCachedSnapshot("chatgpt", "a"))?.meters).toEqual([legacy.meters[1]]);
    await setCachedSnapshot(legacy);
    expect(JSON.stringify(data)).not.toContain("image_gen");
    legacy.meters[0] = { ...legacy.meters[0], rawKind: "blocked_features", quotaState: undefined, total: 120 };
    await setCachedSnapshot(legacy);
    expect((await getCachedSnapshot("chatgpt", "a"))?.meters[0]).toMatchObject({
      quotaState: "blocked", remaining: null, total: null
    });
    expect(JSON.stringify(data)).not.toContain("120");
  });
});
