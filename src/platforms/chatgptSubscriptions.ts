import { asBoolean, asRecord, getRecord, getString, type JsonRecord } from "../utils/safeJson";
import type { UsageMeter, UsageSource } from "./types";

const plans: Record<string, string> = {
  free: "Free", go: "Go", plus: "Plus", pro: "Pro", prolite: "Pro Lite",
  promax: "Pro Max", team: "Business", business: "Business",
  selfservebusinessprolite: "Business", businessstandard: "Business Standard",
  businesspremium: "Business Premium", enterprise: "Enterprise", edu: "Edu"
};

export function chatGptPlanName(value: string | null): string | undefined {
  const key = value?.toLowerCase().replace(/[^a-z]/g, "").replace(/^chatgpt/, "").replace(/plan$/, "");
  return key && Object.hasOwn(plans, key) ? plans[key] : undefined;
}

function dateField(record: JsonRecord, key: string): string | null {
  const value = getString(record, key);
  return value && Number.isFinite(Date.parse(value)) ? value : null;
}

// Do the ID matching in the page. Only the fields used by the widget cross the bridge.
export function selectChatGptWorkspaces(json: unknown, activeId?: string) {
  const root = asRecord(json);
  const accounts = root && getRecord(root, "accounts");
  if (!accounts) return [];
  const unique = new Map<string, JsonRecord>();
  for (const [key, value] of Object.entries(accounts)) {
    const record = asRecord(value);
    if (!record || key === "default") continue;
    const id = getString(getRecord(record, "account") ?? {}, "account_id") || key;
    unique.set(id, record);
  }
  const alias = getRecord(accounts, "default");
  const defaultId = alias && getString(getRecord(alias, "account") ?? {}, "account_id");
  if (alias && !unique.has(defaultId ?? "") && (defaultId || !unique.size)) {
    unique.set(defaultId || "default", alias);
  }
  const entries = [...unique.values()];
  let current: JsonRecord | undefined;
  if (activeId) {
    current = unique.get(activeId) ?? entries.find((row) => row === accounts[activeId]);
  } else if (activeId === "") {
    const personal = entries.filter((row) => getRecord(row, "account")?.structure === "personal");
    if (personal.length === 1) current = personal[0];
    else if (entries.length === 1 && !getRecord(entries[0], "account")?.structure) current = entries[0];
  } else if (entries.length === 1) {
    current = entries[0];
  }
  // A different workspace's dates must never become the current subscription.
  if (!current) return [];
  return [current, ...entries.filter((row) => row !== current)]
    .map((row) => {
      const account = getRecord(row, "account") ?? {};
      const entitlement = getRecord(row, "entitlement") ?? {};
      const last = getRecord(row, "last_active_subscription") ?? {};
      return {
        structure: getString(account, "structure"),
        name: account.structure === "workspace" ? getString(account, "name")?.trim().slice(0, 120) : undefined,
        plan: getString(account, "plan_type"),
        subscription: getString(entitlement, "subscription_plan"),
        active: asBoolean(entitlement.has_active_subscription),
        expires: dateField(entitlement, "expires_at"),
        renews: dateField(entitlement, "renews_at"),
        cancels: dateField(entitlement, "cancels_at"),
        willRenew: asBoolean(last.will_renew) ?? asBoolean(entitlement.will_renew)
      };
    });
}

export function normalizeChatGptAccountsCheck(
  json: unknown,
  source: UsageSource = "api",
  activeId?: string
): UsageMeter[] {
  const projected = asRecord(json)?.workspaces;
  const rows: unknown[] = Array.isArray(projected) ? projected : selectChatGptWorkspaces(json, activeId);
  const meters: UsageMeter[] = [];
  for (const [index, value] of rows.entries()) {
    const row = asRecord(value);
    if (!row) continue;
    const subscription = getString(row, "subscription");
    const plan = chatGptPlanName(getString(row, "plan")) ?? chatGptPlanName(subscription);
    const free = plan === "Free";
    const expires = dateField(row, "expires");
    const renews = dateField(row, "renews");
    const cancels = dateField(row, "cancels");
    const continuing = row.willRenew !== false && !cancels && row.active !== false;
    const renewal = continuing && (row.willRenew === true || !expires) ? renews : null;
    const resetAt = free ? null : renewal ?? expires ?? cancels;
    if (!resetAt && asBoolean(row.active) === null && !subscription && !plan && !row.structure) continue;
    const kind = row.structure === "workspace" || (!row.structure && plan?.startsWith("Business")) ? "workspace" : "personal";
    meters.push({
      key: index === 0 ? "chatgpt:subscription" : `chatgpt:subscription:${index}`,
      label: "ChatGPT subscription",
      workspace: { kind, plan, name: kind === "workspace" ? getString(row, "name")?.trim().slice(0, 120) : undefined },
      requestKind: resetAt ? renewal ? "renews" : "expires" : undefined,
      modelName: subscription ?? plan,
      resetAt,
      source,
      confidence: resetAt || free ? "high" : "medium",
      metricKind: "subscription",
      rawKind: "chatgpt.subscription"
    });
  }
  return meters[0]?.key === "chatgpt:subscription" ? meters : [];
}
