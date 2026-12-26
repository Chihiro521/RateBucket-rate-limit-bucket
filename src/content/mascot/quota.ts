import { IMAGE_GENERATION_KEY } from "../../platforms/chatgptImage";
import { isChatGptPlanWindow, STALE_METER_MS } from "../../platforms/presentation";
import type { UsageMeter, UsageSnapshot } from "../../platforms/types";
import type { QuotaChange, QuotaLevel } from "../../storage/companion";
import { formatResetLocalized, planPercent, type ResolvedLanguage } from "../../utils/i18n";
import { readingValue, shortName } from "../readingText";
import { isContribution, meterAlert, rowId, waitingForUpdate, type UsageView } from "../usageView";

export type Observation = "live" | "cache" | { image: "success" | "daily_limit"; at: number };
type Baseline = { level: QuotaLevel; since: number; at: number; started: number; meter: UsageMeter };
export type Notice = QuotaChange & { before: QuotaLevel; meter: UsageMeter; imageSuccess?: boolean };

// Only a short opaque bucket identifier and transition times reach the
// background ledger. Labels and quota values stay in the widget.
function bucket(key: string): string {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ key.charCodeAt(i);
  }
  return (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36);
}

function usable(meter: UsageMeter): boolean {
  return meter.metricKind !== "balance" && meter.metricKind !== "subscription" &&
    meter.rawKind !== "credits" && meter.rawKind !== "chatgpt.subscription" && !isContribution(meter) &&
    (!isChatGptPlanWindow(meter) || !!meter.windowSeconds) &&
    meter.quotaState !== "unknown" && meter.source !== "estimate" && meter.source !== "unknown" &&
    (meter.quotaState === "blocked" || [meter.remaining, meter.remainingPercent, meter.usedPercent].some(Number.isFinite));
}

export class QuotaTracker {
  private last = new Map<string, Baseline>();
  private ignored = new Map<string, number>();
  private scope = "";
  private plan = "";

  reset(): void {
    this.last.clear();
    this.ignored.clear();
    this.scope = this.plan = "";
  }

  // Re-check before speaking. A different endpoint may have published a
  // newer observation or changed the active plan while storage was busy.
  latest(change: Notice): Notice | undefined {
    const last = this.last.get(change.id);
    if (change.imageSuccess) {
      return !last && this.ignored.get(change.id) === change.at ? change : undefined;
    }
    // Keep the original transition time for deduplication but speak the
    // latest value, even when a second observation arrived during the batch.
    if (last?.level !== change.level || last.since !== change.at) return;
    return { ...change, meter: last.meter };
  }

  accept(snapshot: UsageSnapshot | null, view: UsageView, previous: Set<string>,
    origin: Observation = "live", now = Date.now()): Notice[] {
    if (!snapshot || snapshot.errorCode === "UNAUTHORIZED" || snapshot.platform === "chatgpt" && !snapshot.scopeKey) {
      this.reset();
      return [];
    }
    const { platform, scopeKey } = snapshot;
    const scope = platform + "/" + (scopeKey ?? "");
    const plan = view.primary.find(m => m.chatGptPlan)?.chatGptPlan;
    if (scope !== this.scope || (plan && this.plan && plan !== this.plan)) {
      this.reset();
      this.scope = scope;
    }
    if (plan) this.plan = plan;
    const changes: Notice[] = [];
    const imageId = bucket(scope + "/" + IMAGE_GENERATION_KEY + "/");
    if (typeof origin === "object" && origin.image === "success") {
      const old = this.last.get(imageId);
      if (old?.level === "empty" && origin.at > old.at && now - origin.at <= STALE_METER_MS && origin.at <= now + 60_000) {
        changes.push({ id: imageId, before: "empty", level: "ok", at: origin.at, previousAt: old.at,
          meter: old.meter, imageSuccess: true });
        this.last.delete(imageId);
        this.ignored.set(imageId, origin.at);
      }
    }
    if (snapshot.status === "error") return changes;
    const present = new Set<string>();
    for (const meter of view.byKey.values()) {
      const window = isChatGptPlanWindow(meter) ? meter.chatGptPlan : meter.windowSeconds;
      const id = bucket(scope + "/" + rowId(meter) + "/" + (window ?? ""));
      present.add(id);
      const at = meter.observedAt ?? snapshot.updatedAt;
      const started = meter.requestStartedAt ?? at;
      if (!Number.isSafeInteger(at) || at <= 0 || at > now + 60_000 || !Number.isFinite(started)) continue;
      if (origin === "cache" || previous.has(meter.key)) {
        // Partial refreshes include untouched rows. Never promote a cached or
        // failed row to a live observation just because a sibling changed.
        this.ignored.set(id, Math.max(at, this.ignored.get(id) ?? 0));
        continue;
      }
      if (at <= (this.ignored.get(id) ?? 0) || !usable(meter) || waitingForUpdate(meter, now) ||
          now - at > STALE_METER_MS) continue;
      const old = this.last.get(id);
      if (old && (started < old.started || at <= old.at)) continue;
      const level = meterAlert(meter, now) ?? "ok";
      this.last.set(id, { level, at, started, meter, since: old?.level === level ? old.since : at });
      this.ignored.delete(id);
      if (!old) {
        // A newly intercepted refusal is an event, unlike a stored limit.
        if (meter.imageLimit && typeof origin === "object" && origin.image === "daily_limit") {
          changes.push({ id, at, level, previousAt: at, before: "ok", meter });
        }
        continue;
      }
      if (level !== old.level) {
        changes.push({ id, level, at, previousAt: old.at, before: old.level, meter });
      }
    }
    if (origin !== "cache" && snapshot.status === "ok") {
      for (const [key, old] of this.last) {
        if (!present.has(key) && old.at < snapshot.updatedAt) this.last.delete(key);
      }
    }
    for (const [key, at] of this.ignored) if (now - at > STALE_METER_MS) this.ignored.delete(key);
    return changes;
  }
}

export function describeQuota(notices: Notice[], view: UsageView, lang: ResolvedLanguage,
  previous = new Set<string>(), now = Date.now()) {
  const zh = lang === "zh-CN";
  const empty = notices.find(n => n.level === "empty");
  const low = notices.find(n => n.level === "low" && n.before !== "empty");
  const restored = notices.find(n => n.before === "empty" && n.level !== "empty");
  const change = empty ?? low ?? restored;
  if (!change) return;
  const meter = change.meter;
  const name = shortName(lang, meter);
  const live = (m: UsageMeter) => !previous.has(m.key) && usable(m) && !!m.observedAt &&
    now - m.observedAt <= STALE_METER_MS && m.observedAt <= now + 60_000 && !waitingForUpdate(m, now);
  const left = (m: UsageMeter) => m.remainingPercent != null
    ? (zh ? "还剩 " : "") + planPercent(m.remainingPercent) + (zh ? "%" : "% left")
    : m.usedPercent != null ? (zh ? "已用 " : "") + planPercent(m.usedPercent) + (zh ? "%" : "% used") : readingValue(lang, m);
  const line = (m: UsageMeter) => shortName(lang, m) + (zh ? "" : " ") + left(m);
  if (empty) {
    const second = notices.find(n => n !== empty && n.level === "empty");
    const lowRow = low?.meter ?? view.primary.find(m => live(m) && meterAlert(m, now) === "low");
    const names = second ? name + (zh ? "和" : " and ") + shortName(lang, second.meter) : name;
    const time = !second && !meter.imageLimit && isChatGptPlanWindow(meter) ? formatResetLocalized(lang, meter, now) : "";
    const tail = lowRow ? (zh ? "，" : ". ") + line(lowRow) :
      time ? (zh ? "，" + time + "后重置" : ". Resets in " + time) : "";
    const exhausted = meter.quotaState === "blocked" ? (zh ? "已达上限" : " limit reached") : (zh ? "用完啦" : " used up");
    return { action: "empty" as const, text: names + exhausted + tail + (zh ? "。" : ".") };
  }
  if (low) return { action: "worry" as const, text: line(meter) + (zh ? "，省着点用呀。" : ". Running low.") };
  const blocked = view.alerts.find(m => live(m) && meterAlert(m, now) === "empty");
  const tail = blocked ? (zh ? "，" + shortName(lang, blocked) + "仍用尽" : ". " + shortName(lang, blocked) + " still empty") : "";
  const value = change.imageSuccess ? (zh ? "可以继续生成图片啦" : "Image generation is available again")
    : meter.remainingPercent != null ? name + (zh ? "恢复到 " : " is back to ") + planPercent(meter.remainingPercent) + (zh ? "% 了" : "%")
    : name + (zh ? "恢复啦，" : " available again, ") + left(meter);
  return {
    action: blocked || change.level === "low" ? "watch" as const : "cheer" as const,
    text: value + tail + (zh ? "。" : ".")
  };
}
