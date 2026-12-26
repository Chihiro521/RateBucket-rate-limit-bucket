import { describe, expect, it } from "vitest";
import {
  chatInterval, companionQueue, companionState, isCompanionCommand, localDay,
  memoryCompanionStore, milestones, type CompanionState, type Earn
} from "../src/storage/companion";

const day = (n: number, hour = 12) => new Date(2026, 10, n, hour).getTime();
const earn = (event: Earn) => ({ type: "earn", event } as const);

describe("companion ledger", () => {
  it("uses the local day of each queued interaction even if writes finish after midnight", async () => {
    let now = day(2, 0) - 1;
    const { send } = memoryCompanionStore({}, () => now);
    const open = send(earn("open"));
    const touch = send(earn("touch"));
    now++;
    const next = send(earn("touch"));
    expect((await open).state.day).toBe("2026-11-01");
    expect((await touch).state).toMatchObject({ points: 2, days: 1 });
    expect(await next).toMatchObject({ state: { points: 3, days: 2, day: "2026-11-02" }, unlock: "five" });
  });

  it("does not let an invalid timestamp evict a receipt in a mixed response", async () => {
    const t = day(1);
    const { send } = memoryCompanionStore({}, () => t);
    const low = { id: "first", level: "low" as const, at: t, previousAt: t - 1000 };
    await send({ type: "quota", changes: [low] });
    const mixed = await send({ type: "quota", changes: [
      { ...low, level: "empty", at: t + 90_000 }, { ...low, id: "second" }
    ] });
    expect(mixed.accepted).toEqual(["second"]);
    expect((await send({ type: "quota", changes: [low] })).accepted).toEqual([]);
  });

  it.each(["open", "touch"] as const)("serializes simultaneous tabs even when %s comes first", async first => {
    let now = day(1, 23);
    const store = memoryCompanionStore({}, () => now);
    const synced: CompanionState[] = [];
    const stop = store.listen(state => synced.push(state));
    const second = first === "open" ? "touch" : "open";
    const results = await Promise.all(Array.from({ length: 14 }, (_, i) => store.send(earn(i % 2 ? second : first))));
    expect(results.filter(r => r.granted)).toHaveLength(2);
    expect(synced.map(s => s.points)).toEqual([1, 2]);
    expect(synced.at(-1)).toMatchObject({ open: true, touch: true, day: "2026-11-01", days: 1 });
    stop();
    now = day(2, 0);
    const next = await Promise.all([store.send(earn(second)), store.send(earn(second))]);
    expect(next.map(r => r.unlock)).toEqual(["five", undefined]);
    expect(next[1].state).toMatchObject({ points: 3, days: 2, day: localDay(now), [first]: false, [second]: true });
    now = day(1);
    expect((await store.send(earn(first))).granted).toBeUndefined();
    now = day(20);
    expect((await store.send(earn(first))).state).toMatchObject({ points: 4, days: 3, unlocked: ["five"] });
    expect(synced).toHaveLength(2);
  });

  it.each(milestones)("unlocks $id exactly once at $points, including across a worker restart", async ({ id, points }) => {
    let value: unknown = { points: points - 1 };
    const restart = () => companionQueue(async () => value, async saved => { value = saved; }, () => day(7));
    const send = restart();
    expect((await send({ type: "read" })).state.unlocked).not.toContain(id);
    const both = await Promise.all([send(earn("open")), send(earn("open"))]);
    expect(both.map(r => r.unlock)).toEqual([id, undefined]);
    const next = restart();
    expect((await next(earn("open"))).state.points).toBe(points);
    const result = await next(earn("touch"));
    expect(result.state.unlocked).toContain(id);
    expect(result.state.points).toBe(points + 1);
    expect(result.unlock).toBeUndefined();
  });

  it("keeps saved progress after failed storage and resumes the queue", async () => {
    let stored: unknown = { points: 2, days: 1 };
    let fail = true;
    const send = companionQueue(async () => stored, async value => {
      if (fail) throw new Error("Storage busy");
      stored = value;
    }, () => day(1));
    await expect(send(earn("open"))).rejects.toThrow("Storage busy");
    expect((await send({ type: "read" })).state).toMatchObject({ points: 2, days: 1, unlocked: [] });
    fail = false;
    expect((await send(earn("open"))).unlock).toBe("five");
  });

  it("keeps the four preferences independent of score and enforces the shared greeting cooldown", async () => {
    let now = day(9);
    const { send } = memoryCompanionStore(undefined, () => now);
    expect((await send({ type: "read" })).state).toMatchObject({ activity: "lively", points: 0, days: 0 });
    const attempt = () => send({ type: "chat" });
    const results = await Promise.all([attempt(), attempt(), attempt()]);
    expect(results.map(r => r.granted)).toEqual([true, undefined, undefined]);
    now += 599_999;
    expect((await attempt()).granted).toBeUndefined();
    now++;
    expect((await attempt()).granted).toBe(true);
    await send({ type: "motion", value: false });
    await send({ type: "activity", value: "normal" });
    now += chatInterval("normal") - 1;
    expect((await attempt()).granted).toBeUndefined();
    now++;
    expect((await attempt()).granted).toBe(true);
    await send({ type: "activity", value: "quiet" });
    now = day(12);
    expect((await attempt()).granted).toBeUndefined();
    await send({ type: "speech", value: false });
    await send({ type: "activity", value: "lively" });
    const result = await attempt();
    expect(result.granted).toBeUndefined();
    expect(result.state).toMatchObject({ points: 0, days: 0, motion: false, speech: false, activity: "lively" });
  });

  it("grants one receipt per observed transition across workers and independent windows", async () => {
    let saved: unknown;
    const t = day(1);
    const restart = () => companionQueue(async () => saved, async next => { saved = next; }, () => t + 1000);
    const send = restart();
    const empty = { id: "window-a", at: t + 100, previousAt: t, level: "empty" as const };
    const first = { type: "quota" as const, changes: [empty, { ...empty, id: "window-b" }] };
    const pair = await Promise.all([send(first), send(first)]);
    expect(pair.map(r => r.accepted)).toEqual([["window-a", "window-b"], []]);
    const again = restart();
    const result = await again({ type: "quota", changes: [
      { ...empty, at: t + 103 }, { ...empty, at: t + 99, level: "ok" },
      { ...empty, at: t + 200, previousAt: t + 120, level: "ok" }
    ] });
    expect(result.accepted).toEqual(["window-a"]);
    expect(result.state.points).toBe(0);
    expect((await again({ type: "quota", changes: [{ ...empty, at: t + 250, previousAt: t + 210 }] })).accepted).toEqual(["window-a"]);
    expect(saved).toMatchObject({ receipts: [{ id: "window-b", level: "empty" }, { id: "window-a", level: "empty" }] });
    expect((await again({ type: "read" })).state).not.toHaveProperty("receipts");
  });

  it("normalizes persisted data and accepts only valid local commands", () => {
    const corrupt = companionState({ points: -5, days: 2.4, motion: "off", speech: false, activity: "extra",
      unlocked: ["pet", "missing", "pet"], day: "oops" });
    expect(corrupt).toMatchObject({ points: 0, days: 0, activity: "lively", motion: true, speech: false, day: "", unlocked: ["pet"] });
    expect(isCompanionCommand(earn("touch"))).toBe(true);
    for (const bad of [null, {}, { type: "activity", value: "extra" }, { type: "earn", event: "refresh" },
      { type: "quota", changes: [{ level: "ok", id: "not a key", previousAt: 5, at: 4 }] },
      { type: "speech", value: 1 }, { type: "quota", changes: new Array(65).fill({}) }]) {
      expect(isCompanionCommand(bad)).toBe(false);
    }
  });
});
