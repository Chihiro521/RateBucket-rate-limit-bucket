import type { Activity } from "../content/mascot/activity";

export const COMPANION_KEY = "aiUsage:companion:v1";
export const COMPANION_MESSAGE = "AI_USAGE_COMPANION";
export const milestones = [
  { id: "five", points: 3 }, { id: "hide", points: 8 }, { id: "letter", points: 16 },
  { id: "pet", points: 30 }, { id: "hug", points: 50 }
] as const;
export type Reward = typeof milestones[number]["id"];
export type Earn = "open" | "touch";
export type QuotaLevel = "ok" | "low" | "empty";
export type QuotaChange = { id: string; level: QuotaLevel; at: number; previousAt: number };
export type CompanionCommand =
  | { type: "read" }
  | { type: "earn"; event: Earn }
  | { type: "activity"; value: Activity }
  | { type: "motion" | "speech"; value: boolean }
  | { type: "chat" }
  | { type: "quota"; changes: QuotaChange[] };

export type CompanionState = {
  revision: number;
  activity: Activity;
  motion: boolean;
  speech: boolean;
  points: number;
  days: number;
  day: string;
  open: boolean;
  touch: boolean;
  unlocked: Reward[];
  lastChat: number;
};

export type CompanionResult = {
  state: CompanionState;
  unlock?: Reward;
  granted?: boolean;
  accepted?: string[];
};

export type CompanionStore = {
  send: (command: CompanionCommand) => Promise<CompanionResult>;
  listen: (receive: (state: CompanionState) => void) => () => void;
};

type Ledger = CompanionState & { receipts: Pick<QuotaChange, "id" | "level" | "at">[] };
const isActivity = (v: unknown): v is Activity => v === "quiet" || v === "normal" || v === "lively";
const count = (n: unknown): number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const validStep = (v: unknown): v is QuotaChange => record(v) && typeof v.id === "string" &&
  /^[a-z0-9-]{1,64}$/.test(v.id) && (v.level === "ok" || v.level === "low" || v.level === "empty") &&
  count(v.at) > 0 && count(v.previousAt) > 0 && Number(v.previousAt) <= Number(v.at);

export function isCompanionCommand(v: unknown): v is CompanionCommand {
  if (!record(v)) return false;
  switch (v.type) {
    case "read": case "chat": return true;
    case "earn": return v.event === "open" || v.event === "touch";
    case "activity": return isActivity(v.value);
    case "motion": case "speech": return typeof v.value === "boolean";
    case "quota": return Array.isArray(v.changes) && v.changes.length <= 64 && v.changes.every(validStep);
    default: return false;
  }
}

export function localDay(now: number): string {
  const d = new Date(now);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export function companionState(value?: unknown): CompanionState {
  const v = record(value) ? value : {};
  const points = count(v.points);
  const saved = Array.isArray(v.unlocked) ? v.unlocked : [];
  return {
    revision: count(v.revision), activity: isActivity(v.activity) ? v.activity : "lively",
    motion: v.motion !== false, speech: v.speech !== false, points, days: count(v.days),
    day: typeof v.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? v.day : "",
    open: v.open === true, touch: v.touch === true, lastChat: count(v.lastChat),
    unlocked: milestones.filter(m => m.points <= points || saved.includes(m.id)).map(m => m.id)
  };
}

export function chatInterval(activity: Activity): number {
  return activity === "quiet" ? Infinity : (activity === "normal" ? 30 : 10) * 60_000;
}

// A single background queue owns the complete read / change / save operation,
// including the first notification. A failed write never awards an unlock.
export function companionQueue(
  read: () => Promise<unknown>, save: (next: Ledger) => Promise<void>, clock = Date.now
): CompanionStore["send"] {
  let tail = Promise.resolve();
  async function handle(cmd: CompanionCommand, now: number): Promise<CompanionResult> {
    const value = await read();
    const state = companionState(value);
    const result: CompanionResult = { state };
    const receipts: Ledger["receipts"] = [];
    if (record(value) && Array.isArray(value.receipts)) {
      for (const entry of value.receipts.slice(-128)) {
        if (!record(entry) || !validStep({ ...entry, previousAt: entry.at })) continue;
        if (count(entry.at) > now - 86_400_000) {
          receipts.push({ id: String(entry.id), at: count(entry.at), level: entry.level as QuotaLevel });
        }
      }
    }
    switch (cmd.type) {
      case "read": return result;
      case "motion": case "speech": case "activity":
        if (state[cmd.type] === cmd.value) return result;
        if (cmd.type === "activity") state.activity = cmd.value;
        else state[cmd.type] = cmd.value;
        break;
      case "earn": {
        const day = localDay(now);
        if (day < state.day || (day === state.day && state[cmd.event])) return result;
        if (day !== state.day) {
          state.day = day;
          state.days++;
          state.open = state.touch = false;
        }
        state[cmd.event] = true;
        state.points++;
        result.granted = true;
        const unlock = milestones.find(m => m.points === state.points && !state.unlocked.includes(m.id));
        if (unlock) {
          result.unlock = unlock.id;
          state.unlocked.push(unlock.id);
        }
        break;
      }
      case "chat":
        if (!state.speech || now - state.lastChat < chatInterval(state.activity)) return result;
        state.lastChat = now;
        result.granted = true;
        break;
      case "quota": {
        result.accepted = [];
        for (const change of cmd.changes) {
          const { id, at, previousAt, level } = change;
          if (at > now + 60_000 || at < now - 86_400_000) continue;
          const last = receipts.findIndex(r => r.id === id);
          // A second tab can observe the same edge slightly later. Re-arm
          // once it has actually observed an intervening state.
          if (last >= 0) {
            const r = receipts[last];
            if (r.at >= at || (r.level === level && previousAt <= r.at)) continue;
            receipts.splice(last, 1);
          }
          receipts.push({ id, at, level });
          result.accepted.push(id);
        }
        if (!result.accepted.length) return result;
        break;
      }
    }
    state.revision++;
    await save({ ...state, receipts: receipts.slice(-128) });
    return result;
  }
  return command => {
    // Waiting on another tab's storage write must not move a tap past midnight.
    const now = clock();
    const result = tail.then(() => handle(command, now));
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}

export function memoryCompanionStore(initial?: Partial<CompanionState>, clock = Date.now): CompanionStore {
  let current: unknown = initial;
  const listeners = new Set<(state: CompanionState) => void>();
  const send = companionQueue(async () => current, async next => {
    current = next;
    listeners.forEach(receive => receive(companionState(next)));
  }, clock);
  return { send, listen(receive) { listeners.add(receive); return () => listeners.delete(receive); } };
}

export const extensionCompanionStore: CompanionStore = {
  async send(command) {
    const reply = await chrome.runtime.sendMessage({ type: COMPANION_MESSAGE, command });
    if (!reply?.ok || !reply.result?.state) throw new Error("Companion storage unavailable");
    return reply.result as CompanionResult;
  },
  listen(receive) {
    const change = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && items[COMPANION_KEY]) receive(companionState(items[COMPANION_KEY].newValue));
    };
    chrome.storage.onChanged.addListener(change);
    return () => chrome.storage.onChanged.removeListener(change);
  }
};
