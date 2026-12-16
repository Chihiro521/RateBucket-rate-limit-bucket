import { asRecord, asNumber, asBoolean, getRecord } from "../utils/safeJson";
import type { UsageMeter, UsageSource } from "./types";

function amount(value: unknown): number | null {
  if (typeof value === "string") {
    const text = value.trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
    value = text.replaceAll(",", "");
  }
  const number = asNumber(value);
  return number !== null && number >= 0 ? number : null;
}

// Only these fields from the account-specific response cross the page bridge.
export function projectCreditBalance(json: unknown) {
  const record = asRecord(json);
  return { balance: amount(record?.balance), unlimited: asBoolean(record?.unlimited) === true };
}

export function normalizeCreditBalance(json: unknown, source: UsageSource, key: "chatgpt:creditBalance" | "wham:credits",
  chatGptPlan?: string): UsageMeter[] {
  const { balance, unlimited } = projectCreditBalance(json);
  if (balance === null && !unlimited) return [];
  return [{
    key, label: unlimited ? "Credits (unlimited)" : "Credits", remaining: balance, source, chatGptPlan,
    confidence: key === "chatgpt:creditBalance" ? "high" : "medium",
    metricKind: "balance", unit: "credits", rawKind: "credits"
  }];
}

export function normalizeMemberLimit(json: unknown, source: UsageSource, chatGptPlan?: string): UsageMeter[] {
  const control = asRecord(json);
  const limit = control && getRecord(control, "individual_limit");
  if (!limit || (limit.unit != null && limit.unit !== "credit" && limit.unit !== "credits" && limit.unit !== "usd")) return [];
  const total = amount(limit.limit);
  const used = amount(limit.used);
  const remaining = amount(limit.remaining) ?? (total !== null && used !== null ? Math.max(0, total - used) : null);
  const percent = amount(limit.remaining_percent);
  const remainingPercent = percent !== null && percent <= 100 ? percent : null;
  if (remaining === null && remainingPercent === null && total === null) return [];
  const resetAt = typeof limit.reset_at === "string" || typeof limit.reset_at === "number" ? limit.reset_at : null;
  return [{
    key: "wham:memberLimit", label: "My monthly limit", remaining, total, used, remainingPercent, resetAt,
    source, chatGptPlan, confidence: "high", metricKind: "balance", unit: limit.unit === "usd" ? "usd" : "credits",
    rawKind: "chatgpt.member_limit"
  }];
}

export function activeCreditScope(meters: UsageMeter[]): UsageMeter["creditScope"] {
  const active = meters.find((m) => m.key === "chatgpt:subscription")?.workspace;
  if (active) return active.kind;
  const plan = meters.find((m) => m.chatGptPlan)?.chatGptPlan;
  if (!plan) return undefined;
  return plan.startsWith("Business") || plan === "Enterprise" || plan === "Edu" ? "workspace" : "personal";
}

// Keep the usage fallback in the scoped cache, but show only one balance.
export function visibleCreditRows(meters: UsageMeter[]): UsageMeter[] {
  const scope = activeCreditScope(meters);
  const direct = meters.some((m) => m.key === "chatgpt:creditBalance");
  return meters.filter((m) => !direct || m.key !== "wham:credits").map((meter) => {
    if (meter.key === "chatgpt:creditBalance") return { ...meter, creditScope: scope };
    if (meter.key === "wham:credits" && scope === "personal") return { ...meter, creditScope: scope };
    return meter;
  });
}
