import type { PlatformId, UsageMeter } from "../platforms/types";
import { CHATGPT_SUBSCRIPTION_REFRESH_MS, isChatGptPlanWindow, STALE_METER_MS } from "../platforms/presentation";
import {
  displayPercent, formatAgeLocalized, formatConfidenceLabelLocalized, formatImageRecoveryLocalized, formatMeterLabelLocalized,
  formatMeterValueLocalized, formatPlanChipLocalized, formatResetLocalized, formatSourceLabelLocalized,
  formatSubscriptionExpiryLocalized, planPercent, t, type ResolvedLanguage
} from "../utils/i18n";
import { meterAlert, waitingForUpdate } from "./usageView";

export function shortName(lang: ResolvedLanguage, meter: UsageMeter): string {
  const window = isChatGptPlanWindow(meter) || meter.key === "gemini:5h" || meter.key === "gemini:weekly";
  if (meter.key === "five_hour" || (window && meter.windowSeconds === 18_000)) return t(lang, "quick.five");
  if (meter.key === "seven_day" || (window && meter.windowSeconds === 604_800)) return t(lang, "quick.week");
  return formatMeterLabelLocalized(lang, meter);
}

export function readingValue(lang: ResolvedLanguage, meter: UsageMeter, compact = false): string {
  if (meter.rawKind?.startsWith("grokCreditsConfig:") && typeof meter.usedPercent === "number") {
    return t(lang, "meter.usedPercent", { percent: planPercent(meter.usedPercent) });
  }
  if (meter.quotaState === "unknown" && meter.rawKind !== "chatgpt.image_recovery") return t(lang, "meter.unknown");
  if (compact && isChatGptPlanWindow(meter) && typeof meter.remainingPercent === "number") {
    return planPercent(meter.remainingPercent) + "%";
  }
  return formatMeterValueLocalized(lang, meter);
}

export function chipValue(lang: ResolvedLanguage, meter: UsageMeter, twoLines: boolean): string {
  if (isChatGptPlanWindow(meter)) return formatPlanChipLocalized(lang, meter);
  if (twoLines) {
    const prefix = meter.windowSeconds === 18_000 || meter.key === "five_hour" ? "5h" : lang === "zh-CN" ? "周" : "Wk";
    const value = meter.remainingPercent ?? meter.usedPercent;
    if (typeof value === "number") return prefix + " " + displayPercent(meter, value) + "%";
  }
  if (meter.remaining != null && !meter.quotaState && meter.remainingPercent == null && meter.unit !== "bytes" &&
    !meter.displayValue && meter.metricKind !== "balance") return String(meter.remaining);
  return readingValue(lang, meter);
}

export function compactSubscription(lang: ResolvedLanguage, meter: UsageMeter): string {
  const value = readingValue(lang, meter);
  // Preserve the renewal or expiry label and the two largest units of time.
  return value.replace(/(\d+(?:天|d) \d+(?:小时|h)) \d+(?:分钟|m) \d+(?:秒|s)/, "$1")
    .replace(/(\d+(?:小时|h) \d+(?:分钟|m)) \d+(?:秒|s)/, "$1");
}

export function readingTime(platform: PlatformId, lang: ResolvedLanguage, meter: UsageMeter): string {
  if (meter.key === "limits_progress:image_gen" && meter.quotaState === "blocked") {
    return formatImageRecoveryLocalized(lang, meter);
  }
  if (meter.rawKind === "muse.topup") return t(lang, "meter.neverExpires");
  if (meter.unit === "bytes" && typeof meter.used === "number" && typeof meter.total === "number") {
    const fmt = (n: number): string => (n / 1073741824).toLocaleString(lang, { maximumFractionDigits: 2 });
    return lang === "zh-CN" ? `已用 ${fmt(meter.used)} / 共 ${fmt(meter.total)} GiB` : `Used ${fmt(meter.used)} / ${fmt(meter.total)} GiB`;
  }
  if (meter.quotaState === "unknown") return "";
  if (meter.rawKind === "chatgpt.subscription") return formatSubscriptionExpiryLocalized(lang, meter);
  if (waitingForUpdate(meter)) return t(lang, platform === "kimi" ? "quick.expired" : "quick.pending");
  const duration = formatResetLocalized(lang, meter);
  return duration ? t(lang, platform === "kimi" ? "quick.expire" : "gpt.resetIn", { duration }) : "";
}

export function readingBadge(platform: PlatformId, lang: ResolvedLanguage, meter: UsageMeter): string {
  const source = meter.imageLimit ? lang === "zh-CN" ? "助手回复" : "Assistant reply"
    : formatSourceLabelLocalized(lang, meter.source);
  const confidence = meter.imageLimit ? "" : formatConfidenceLabelLocalized(lang, meter.confidence);
  const age = meter.observedAt ? formatAgeLocalized(lang, meter.observedAt) : "";
  const lifetime = meter.workspace ? CHATGPT_SUBSCRIPTION_REFRESH_MS : STALE_METER_MS;
  const stale = (platform === "chatgpt" || platform === "muse") && meter.observedAt && Date.now() - meter.observedAt > lifetime;
  return [source, confidence, age, stale && t(lang, "quick.stale")].filter(Boolean).join(" · ");
}

export function alertLabel(lang: ResolvedLanguage, meter: UsageMeter): string {
  const alert = meterAlert(meter);
  if (!alert) return "";
  if (meter.quotaState === "blocked") return t(lang, "quick.restricted");
  return t(lang, alert === "empty" ? "quick.emptyFlag" : "quick.lowFlag");
}
