import type { UsageMeter } from "./types";
import { IMAGE_GENERATION_KEY } from "./chatgptImage";

export const STALE_METER_MS = 2 * 60_000;
export const CHATGPT_SUBSCRIPTION_REFRESH_MS = 6 * 60 * 60_000;

// App-sharing sublimits are not additional ordinary ChatGPT plan windows.
export function isChatPassPath(path: string): boolean {
  return path.split(/[.:]/).some((part) =>
    part.replaceAll("_", "").toLowerCase().startsWith("chatpass"));
}

// Old scoped snapshots can contain image counts or blocks without a quotaState.
export function currentChatGptMeters(meters: UsageMeter[]): UsageMeter[] {
  const current: UsageMeter[] = [];
  for (const meter of meters) {
    if (isChatPassPath(meter.key) || meter.key === "wham:root.spend_control.individual_limit") continue;
    if (meter.key !== IMAGE_GENERATION_KEY || meter.rawKind === "chatgpt.image_recovery") {
      current.push(meter);
    } else if (meter.quotaState === "blocked" || meter.rawKind === "blocked_features") {
      const remaining = meter.remaining == null || meter.remaining === 0 ? meter.remaining : null;
      current.push({ ...meter, quotaState: "blocked", remaining, total: null });
    }
  }
  return current;
}

export function isChatGptPlanWindow(meter: UsageMeter): boolean {
  return meter.key === "wham:primary_window" || meter.key === "wham:secondary_window";
}

export function hasMeaningfulValue(meter: UsageMeter): boolean {
  return Boolean(meter.displayValue?.trim()) || meter.quotaState === "blocked" || meter.quotaState === "unknown" || meter.metricKind === "subscription" ||
    meter.rawKind === "chatgpt.subscription" ||
    [meter.remaining, meter.total, meter.used, meter.remainingPercent, meter.usedPercent]
      .some((value) => typeof value === "number" && Number.isFinite(value)) ||
    meter.label === "Credits (unlimited)";
}

export function isAlertMeter(meter: UsageMeter): boolean {
  if (meter.metricKind === "balance" || meter.metricKind === "subscription" ||
      meter.rawKind === "credits" || meter.rawKind === "chatgpt.subscription" ||
      meter.source === "estimate") {
    return false;
  }
  if (meter.quotaState === "blocked") return true;
  if (meter.quotaState === "unknown") return false;
  return (typeof meter.remaining === "number" && meter.remaining <= 0) ||
    (typeof meter.remainingPercent === "number" && meter.remainingPercent <= 5) ||
    (typeof meter.usedPercent === "number" && meter.usedPercent >= 95);
}

export function meterProgress(meter: UsageMeter): number | null {
  if (meter.metricKind === "balance" || meter.metricKind === "subscription" ||
      meter.rawKind === "credits" || meter.rawKind === "chatgpt.subscription") return null;
  const clamp = (value: number): number => Math.max(0, Math.min(100, value));
  if (typeof meter.remainingPercent === "number") return clamp(meter.remainingPercent);
  if (typeof meter.usedPercent === "number") return clamp(meter.usedPercent);
  if (typeof meter.total === "number" && meter.total > 0) {
    if (typeof meter.used === "number") return clamp(meter.used / meter.total * 100);
    if (typeof meter.remaining === "number") return clamp((meter.total - meter.remaining) / meter.total * 100);
  }
  return null;
}

export function chatGptPrimaryMeter(meters: UsageMeter[]): UsageMeter | undefined {
  const quotas = currentChatGptMeters(meters).filter((meter) => hasMeaningfulValue(meter) &&
    meter.metricKind !== "balance" && meter.metricKind !== "subscription" &&
    meter.unit !== "bytes" && meter.rawKind !== "credits" &&
    meter.rawKind !== "chatgpt.subscription" && meter.source !== "estimate");
  const windows = quotas.filter(isChatGptPlanWindow);
  return windows.sort((a, b) => (a.remainingPercent ?? Infinity) - (b.remainingPercent ?? Infinity))[0] ??
    quotas.find((meter) => meter.quotaState === "blocked") ??
    quotas.find((meter) => meter.quotaState !== "unknown") ?? quotas[0];
}
