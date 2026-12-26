import { visibleCreditRows } from "../platforms/chatgptCredits";
import { expireImageLimit } from "../platforms/merge";
import {
  chatGptPrimaryMeter, currentChatGptMeters, hasMeaningfulValue, isAlertMeter, isChatGptPlanWindow
} from "../platforms/presentation";
import type { PlatformId, UsageMeter, UsageSnapshot } from "../platforms/types";
import { resolveResetMs } from "../utils/time";

export type UsageGroup = {
  id: string;
  meters: UsageMeter[];
  contributions?: UsageMeter[];
};

export type UsageView = {
  groups: UsageGroup[];
  primary: UsageMeter[];
  alerts: UsageMeter[];
  byKey: Map<string, UsageMeter>;
};

export function isContribution(meter: UsageMeter): boolean {
  return !!meter.rawKind?.startsWith("grokCreditsConfig:product:");
}

export function waitingForUpdate(meter: UsageMeter, now = Date.now()): boolean {
  if (meter.metricKind === "subscription" || meter.rawKind === "chatgpt.subscription" ||
      meter.quotaState === "unknown" || meter.rawKind === "muse.topup") return false;
  const end = resolveResetMs(meter, now);
  return end !== null && end <= now;
}

export function meterAlert(meter: UsageMeter, now = Date.now()): "low" | "empty" | null {
  if (isContribution(meter) || meter.source === "unknown" || waitingForUpdate(meter, now) || !isAlertMeter(meter)) return null;
  return meter.quotaState === "blocked" || (meter.remaining ?? 1) <= 0 ||
    (meter.remainingPercent ?? 1) <= 0 || (meter.usedPercent ?? 0) >= 100 ? "empty" : "low";
}

// Layout IDs are semantic. In particular the weekly window can change
// slots and subscription rows can change names or swap positions.
export function groupId(platform: PlatformId, meter: UsageMeter): string {
  if (platform === "chatgpt") {
    if (isChatGptPlanWindow(meter)) return "plan";
    if (meter.rawKind === "chatgpt.subscription") return "subscription";
    if (meter.key === "chatgpt:creditBalance" || meter.key === "wham:credits") return "credits";
    if (/^(limits_progress|blocked_features):/.test(meter.key)) return meter.key.replace(/^[^:]+:/, "feature:");
    if (/^(codex|wham):root\./.test(meter.key)) {
      // Extra limits sometimes have only a numbered position in the response.
      return meter.rawKind === "codex.additional_rate_limit" ? "additional" : "other";
    }
  }
  return meter.key;
}

export function rowId(meter: UsageMeter): string {
  return isChatGptPlanWindow(meter) && meter.windowSeconds ? "window:" + meter.windowSeconds : meter.key;
}

function priority(platform: PlatformId, meter: UsageMeter): number {
  if (platform === "chatgpt") {
    if (isChatGptPlanWindow(meter)) return 0;
    if (meter.rawKind === "chatgpt.subscription") return 1;
    if (meter.rawKind === "chatgpt.library_storage" || meter.key.startsWith("limits_progress:file_upload")) return 2;
    if (/^(limits_progress|blocked_features):/.test(meter.key)) return 3;
    if (meter.rawKind === "credits") return 6;
    if (meter.rawKind === "chatgpt.member_limit") return 7;
    if (meter.rawKind === "chatgpt.reset_credits") return 8;
    if (meter.key.startsWith("codex:")) return 9;
    return 5;
  }
  if ((platform === "grok" && meter.rawKind === "grokCreditsConfig:total") ||
      (platform === "claude" && meter.key === "five_hour") ||
      (platform === "muse" && meter.key === "muse:weekly") ||
      (platform === "gemini" && meter.windowSeconds === 18_000) ||
      (platform === "perplexity" && meter.key === "perplexity:pro")) return 0;
  if ((platform === "claude" && meter.key === "seven_day") ||
      (platform === "gemini" && meter.windowSeconds === 604_800)) return 1;
  return 5;
}

function primaryMeters(platform: PlatformId, meters: UsageMeter[]): UsageMeter[] {
  if (platform === "chatgpt") {
    const windows = meters.filter(isChatGptPlanWindow);
    if (windows.length) return windows;
    const primary = chatGptPrimaryMeter(meters);
    return primary ? [primary] : [];
  }
  if (platform === "muse") return meters.filter((m) => m.key === "muse:weekly");
  if (platform === "claude" || platform === "gemini") {
    const windows = meters.filter((meter) => priority(platform, meter) <= 1);
    if (windows.length) return windows;
  }
  return meters.filter((m) => !isContribution(m)).slice(0, 1);
}

export function usageView(platform: PlatformId, snapshot: UsageSnapshot | null, now = Date.now()): UsageView {
  const input = snapshot?.meters ?? [];
  const rows = platform === "chatgpt" ? visibleCreditRows(currentChatGptMeters(input)) : input;
  const byKey = new Map<string, UsageMeter>();
  for (let meter of rows) {
    if (!hasMeaningfulValue(meter)) continue;
    if (meter.observedAt == null && snapshot) meter = { ...meter, observedAt: snapshot.updatedAt };
    const previous = byKey.get(meter.key);
    if (previous && (previous.requestStartedAt ?? previous.observedAt ?? 0) >
        (meter.requestStartedAt ?? meter.observedAt ?? 0)) continue;
    byKey.set(meter.key, platform === "chatgpt" ? expireImageLimit(meter, now) : meter);
  }
  const meters = [...byKey.values()].sort((a, b) => {
    if (isChatGptPlanWindow(a) && isChatGptPlanWindow(b)) {
      return (a.windowSeconds ?? Infinity) - (b.windowSeconds ?? Infinity);
    }
    return priority(platform, a) - priority(platform, b);
  });
  const groups = new Map<string, UsageGroup>();
  const total = meters.find((item) => item.rawKind === "grokCreditsConfig:total");
  for (const meter of meters) {
    if (total && isContribution(meter)) continue;
    const id = groupId(platform, meter);
    let group = groups.get(id);
    if (!group) {
      group = { id, meters: [] };
      groups.set(id, group);
    }
    group.meters.push(meter);
    if (meter === total) group.contributions = meters.filter(isContribution);
  }
  return {
    groups: [...groups.values()], primary: primaryMeters(platform, meters),
    alerts: meters.filter((meter) => meterAlert(meter, now)), byKey
  };
}

export function orderGroups(groups: UsageGroup[], pinned: string[]): UsageGroup[] {
  const order = new Map(pinned.map((key, index) => [key, index]));
  return [...groups].sort((a, b) => (order.get(a.id) ?? pinned.length) - (order.get(b.id) ?? pinned.length));
}

export function peekMeters(view: UsageView, pinned: string[]): UsageMeter[] {
  const quick = new Set(view.primary);
  if (!view.primary.some(isChatGptPlanWindow)) {
    for (const alert of view.alerts) quick.add(alert);
    for (const group of orderGroups(view.groups, pinned)) {
      if (group.id !== "subscription" && !isContribution(group.meters[0])) quick.add(group.meters[0]);
    }
  }
  return [...quick].slice(0, 4);
}
