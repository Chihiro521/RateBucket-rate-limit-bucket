(function() {
  "use strict";
  function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function asRecord(value) {
    return isRecord(value) ? value : null;
  }
  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }
  function asString(value) {
    return typeof value === "string" ? value : null;
  }
  function asNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }
  function asBoolean(value) {
    return typeof value === "boolean" ? value : null;
  }
  function getRecord(record2, key2) {
    return asRecord(record2[key2]);
  }
  function getArray(record2, key2) {
    return asArray(record2[key2]);
  }
  function getNumber(record2, key2) {
    return asNumber(record2[key2]);
  }
  function getString(record2, key2) {
    return asString(record2[key2]);
  }
  function percentFromRatioOrPercent(value) {
    if (value === null) {
      return null;
    }
    const percent = value >= 0 && value <= 1 ? value * 100 : value;
    return Math.max(0, Math.min(100, percent));
  }
  function titleFromKey(key2) {
    return key2.replace(/[_-]+/g, " ").trim().replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1));
  }
  const plans = {
    free: "Free",
    go: "Go",
    plus: "Plus",
    pro: "Pro",
    prolite: "Pro Lite",
    promax: "Pro Max",
    team: "Business",
    business: "Business",
    selfservebusinessprolite: "Business",
    businessstandard: "Business Standard",
    businesspremium: "Business Premium",
    enterprise: "Enterprise",
    edu: "Edu"
  };
  function chatGptPlanName(value) {
    const key2 = value?.toLowerCase().replace(/[^a-z]/g, "").replace(/^chatgpt/, "").replace(/plan$/, "");
    return key2 && Object.hasOwn(plans, key2) ? plans[key2] : void 0;
  }
  function dateField(record2, key2) {
    const value = getString(record2, key2);
    return value && Number.isFinite(Date.parse(value)) ? value : null;
  }
  function selectChatGptWorkspaces(json, activeId) {
    const root = asRecord(json);
    const accounts = root && getRecord(root, "accounts");
    if (!accounts) return [];
    const unique = /* @__PURE__ */ new Map();
    for (const [key2, value] of Object.entries(accounts)) {
      const record2 = asRecord(value);
      if (!record2 || key2 === "default") continue;
      const id = getString(getRecord(record2, "account") ?? {}, "account_id") || key2;
      unique.set(id, record2);
    }
    const alias = getRecord(accounts, "default");
    const defaultId = alias && getString(getRecord(alias, "account") ?? {}, "account_id");
    if (alias && !unique.has(defaultId ?? "") && (defaultId || !unique.size)) {
      unique.set(defaultId || "default", alias);
    }
    const entries = [...unique.values()];
    let current;
    if (entries.length === 1) {
      current = entries[0];
    }
    if (!current) return [];
    return [current, ...entries.filter((row) => row !== current)].map((row) => {
      const account = getRecord(row, "account") ?? {};
      const entitlement = getRecord(row, "entitlement") ?? {};
      const last = getRecord(row, "last_active_subscription") ?? {};
      return {
        structure: getString(account, "structure"),
        name: account.structure === "workspace" ? getString(account, "name")?.trim().slice(0, 120) : void 0,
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
  function normalizeChatGptAccountsCheck(json, source = "api", activeId) {
    const projected = asRecord(json)?.workspaces;
    const rows = Array.isArray(projected) ? projected : selectChatGptWorkspaces(json);
    const meters = [];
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
      const kind = row.structure === "workspace" || !row.structure && plan?.startsWith("Business") ? "workspace" : "personal";
      meters.push({
        key: index === 0 ? "chatgpt:subscription" : `chatgpt:subscription:${index}`,
        label: "ChatGPT subscription",
        workspace: { kind, plan, name: kind === "workspace" ? getString(row, "name")?.trim().slice(0, 120) : void 0 },
        requestKind: resetAt ? renewal ? "renews" : "expires" : void 0,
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
  function amount(value) {
    if (typeof value === "string") {
      const text = value.trim();
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
      value = text.replaceAll(",", "");
    }
    const number = asNumber(value);
    return number !== null && number >= 0 ? number : null;
  }
  function projectCreditBalance(json) {
    const record2 = asRecord(json);
    return { balance: amount(record2?.balance), unlimited: asBoolean(record2?.unlimited) === true };
  }
  function normalizeCreditBalance(json, source, key2, chatGptPlan) {
    const { balance, unlimited } = projectCreditBalance(json);
    if (balance === null && !unlimited) return [];
    return [{
      key: key2,
      label: unlimited ? "Credits (unlimited)" : "Credits",
      remaining: balance,
      source,
      chatGptPlan,
      confidence: key2 === "chatgpt:creditBalance" ? "high" : "medium",
      metricKind: "balance",
      unit: "credits",
      rawKind: "credits"
    }];
  }
  function normalizeMemberLimit(json, source, chatGptPlan) {
    const control = asRecord(json);
    const limit = control && getRecord(control, "individual_limit");
    if (!limit || limit.unit != null && limit.unit !== "credit" && limit.unit !== "credits" && limit.unit !== "usd") return [];
    const total = amount(limit.limit);
    const used = amount(limit.used);
    const remaining = amount(limit.remaining) ?? (total !== null && used !== null ? Math.max(0, total - used) : null);
    const percent = amount(limit.remaining_percent);
    const remainingPercent = percent !== null && percent <= 100 ? percent : null;
    if (remaining === null && remainingPercent === null && total === null) return [];
    const resetAt = typeof limit.reset_at === "string" || typeof limit.reset_at === "number" ? limit.reset_at : null;
    return [{
      key: "wham:memberLimit",
      label: "My monthly limit",
      remaining,
      total,
      used,
      remainingPercent,
      resetAt,
      source,
      chatGptPlan,
      confidence: "high",
      metricKind: "balance",
      unit: limit.unit === "usd" ? "usd" : "credits",
      rawKind: "chatgpt.member_limit"
    }];
  }
  function activeCreditScope(meters) {
    const active = meters.find((m) => m.key === "chatgpt:subscription")?.workspace;
    if (active) return active.kind;
    const plan = meters.find((m) => m.chatGptPlan)?.chatGptPlan;
    if (!plan) return void 0;
    return plan.startsWith("Business") || plan === "Enterprise" || plan === "Edu" ? "workspace" : "personal";
  }
  function visibleCreditRows(meters) {
    const scope = activeCreditScope(meters);
    const direct = meters.some((m) => m.key === "chatgpt:creditBalance");
    return meters.filter((m) => !direct || m.key !== "wham:credits").map((meter) => {
      if (meter.key === "chatgpt:creditBalance") return { ...meter, creditScope: scope };
      if (meter.key === "wham:credits" && scope === "personal") return { ...meter, creditScope: scope };
      return meter;
    });
  }
  const IMAGE_GENERATION_KEY = "limits_progress:image_gen";
  function imageSignal(value) {
    const record2 = asRecord(value);
    if (!record2) return null;
    if (record2.kind === "success" && record2.evidence === "server") return { kind: "success", evidence: "server" };
    if (record2.kind !== "daily_limit" || record2.evidence !== "assistant") return null;
    const seconds = record2.cooldownSeconds;
    return {
      kind: "daily_limit",
      evidence: "assistant",
      ...typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? { cooldownSeconds: Math.ceil(seconds) } : {}
    };
  }
  function imageLimitMeter(signal) {
    return {
      key: IMAGE_GENERATION_KEY,
      label: "Image Generation",
      imageLimit: true,
      quotaState: "blocked",
      source: "intercepted",
      confidence: "low",
      metricKind: "quota",
      unit: "count",
      resetAfterSeconds: signal.cooldownSeconds,
      rawKind: "limits_progress"
    };
  }
  function clearImageLimit(meter, observedAt) {
    return {
      key: IMAGE_GENERATION_KEY,
      label: "Image Generation",
      remaining: null,
      quotaState: "unknown",
      source: "unknown",
      confidence: "low",
      metricKind: "quota",
      unit: "count",
      observedAt,
      requestStartedAt: meter.requestStartedAt,
      rawKind: "limits_progress"
    };
  }
  const STALE_METER_MS = 2 * 6e4;
  const CHATGPT_SUBSCRIPTION_REFRESH_MS = 6 * 60 * 6e4;
  function isChatPassPath(path) {
    return path.split(/[.:]/).some((part) => part.replaceAll("_", "").toLowerCase().startsWith("chatpass"));
  }
  function currentChatGptMeters(meters) {
    const current = [];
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
  function isChatGptPlanWindow(meter) {
    return meter.key === "wham:primary_window" || meter.key === "wham:secondary_window";
  }
  function hasMeaningfulValue(meter) {
    return Boolean(meter.displayValue?.trim()) || meter.quotaState === "blocked" || meter.quotaState === "unknown" || meter.metricKind === "subscription" || meter.rawKind === "chatgpt.subscription" || [meter.remaining, meter.total, meter.used, meter.remainingPercent, meter.usedPercent].some((value) => typeof value === "number" && Number.isFinite(value)) || meter.label === "Credits (unlimited)";
  }
  function isAlertMeter(meter) {
    if (meter.metricKind === "balance" || meter.metricKind === "subscription" || meter.rawKind === "credits" || meter.rawKind === "chatgpt.subscription" || meter.source === "estimate") {
      return false;
    }
    if (meter.quotaState === "blocked") return true;
    if (meter.quotaState === "unknown") return false;
    return typeof meter.remaining === "number" && meter.remaining <= 0 || typeof meter.remainingPercent === "number" && meter.remainingPercent <= 5 || typeof meter.usedPercent === "number" && meter.usedPercent >= 95;
  }
  function meterProgress(meter) {
    if (meter.metricKind === "balance" || meter.metricKind === "subscription" || meter.rawKind === "credits" || meter.rawKind === "chatgpt.subscription") return null;
    const clamp2 = (value) => Math.max(0, Math.min(100, value));
    if (typeof meter.remainingPercent === "number") return clamp2(meter.remainingPercent);
    if (typeof meter.usedPercent === "number") return clamp2(meter.usedPercent);
    if (typeof meter.total === "number" && meter.total > 0) {
      if (typeof meter.used === "number") return clamp2(meter.used / meter.total * 100);
      if (typeof meter.remaining === "number") return clamp2((meter.total - meter.remaining) / meter.total * 100);
    }
    return null;
  }
  function chatGptPrimaryMeter(meters) {
    const quotas = currentChatGptMeters(meters).filter((meter) => hasMeaningfulValue(meter) && meter.metricKind !== "balance" && meter.metricKind !== "subscription" && meter.unit !== "bytes" && meter.rawKind !== "credits" && meter.rawKind !== "chatgpt.subscription" && meter.source !== "estimate");
    const windows = quotas.filter(isChatGptPlanWindow);
    return windows.sort((a, b) => (a.remainingPercent ?? Infinity) - (b.remainingPercent ?? Infinity))[0] ?? quotas.find((meter) => meter.quotaState === "blocked") ?? quotas.find((meter) => meter.quotaState !== "unknown") ?? quotas[0];
  }
  const FEATURE_LABELS$1 = {
    deep_research: "Deep Research",
    image_gen: "Image Generation",
    computer_control: "Computer Control",
    computer_use: "Computer Use",
    computer_use_preview: "Computer Use",
    file_upload: "File Upload",
    odyssey: "Odyssey",
    reason: "Reasoning Quota"
  };
  function explicitPercent(value) {
    return value === null ? null : Math.max(0, Math.min(100, value));
  }
  function normalizeChatGptConversationInit(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return { meters: [], blockedFeatures: [] };
    }
    const meters = [];
    for (const item of getArray(root, "limits_progress")) {
      const record2 = asRecord(item);
      if (!record2) {
        continue;
      }
      const featureName = getString(record2, "feature_name") ?? "unknown_feature";
      const remaining = getNumber(record2, "remaining");
      const isImage = featureName === "image_gen";
      if (isImage && remaining !== 0) continue;
      const resetAfter = resetAfterValue(record2.reset_after);
      const resetAt = resetAfter.resetAt ?? resetValueFromRecord(record2);
      const hasReset = resetAt !== null || resetAfter.resetAfterSeconds !== null;
      meters.push({
        key: `limits_progress:${featureName}`,
        label: FEATURE_LABELS$1[featureName] ?? titleFromKey(featureName),
        remaining,
        resetAt,
        resetAfterSeconds: resetAfter.resetAfterSeconds,
        source,
        metricKind: "quota",
        unit: "count",
        quotaState: isImage ? "blocked" : void 0,
        confidence: isImage || remaining !== null && hasReset ? "high" : "medium",
        rawKind: "limits_progress"
      });
    }
    const defaultModelSlug = getString(root, "default_model_slug") ?? void 0;
    const blocked = normalizeBlockedFeatures(root, source);
    for (const meter of blocked.meters) {
      const index = meters.findIndex((item) => item.key === meter.key);
      if (index < 0) {
        meters.push(meter);
        continue;
      }
      const progress2 = meters[index];
      if (progress2.quotaState === "blocked" && meter.resetAt == null && meter.resetAfterSeconds == null) {
        meter.resetAt = progress2.resetAt;
        meter.resetAfterSeconds = progress2.resetAfterSeconds;
      }
      meters[index] = meter;
    }
    return { meters, defaultModelSlug, blockedFeatures: blocked.names };
  }
  function normalizeBlockedFeatures(root, source) {
    const meters = [];
    const names = [];
    for (const item of asArray(root.blocked_features)) {
      if (typeof item === "string") {
        names.push(item);
        meters.push({ key: `limits_progress:${item}`, label: FEATURE_LABELS$1[item] ?? titleFromKey(item), source, confidence: "high", metricKind: "quota", unit: "count", quotaState: "blocked", rawKind: "blocked_features" });
        continue;
      }
      const record2 = asRecord(item);
      if (!record2) {
        continue;
      }
      const featureName = getString(record2, "name") ?? getString(record2, "feature_name") ?? getString(record2, "feature");
      if (!featureName) {
        continue;
      }
      names.push(featureName);
      const resetAfter = resetAfterValue(record2.reset_after ?? record2.resets_after);
      const resetAt = resetAfter.resetAt ?? resetValueFromRecord(record2);
      const rawTotal = getNumber(record2, "limit");
      meters.push({
        key: `limits_progress:${featureName}`,
        label: FEATURE_LABELS$1[featureName] ?? titleFromKey(featureName),
        remaining: featureName === "image_gen" ? null : getNumber(record2, "remaining"),
        metricKind: "quota",
        unit: "count",
        quotaState: "blocked",
        total: featureName !== "image_gen" && rawTotal !== null && rawTotal > 0 ? rawTotal : null,
        resetAt,
        resetAfterSeconds: resetAfter.resetAfterSeconds,
        source,
        confidence: resetAt !== null || resetAfter.resetAfterSeconds !== null ? "high" : "medium",
        rawKind: "blocked_features"
      });
    }
    return { meters, names };
  }
  function hasChatGptFeatureList(json) {
    const root = asRecord(json);
    return Array.isArray(root?.limits_progress) || Array.isArray(root?.blocked_features);
  }
  function windowDuration(record2) {
    return numberFromKeys(record2, [
      "limit_window_seconds",
      "limitWindowSeconds",
      "window_seconds",
      "windowSeconds",
      "window_size_seconds",
      "windowSizeSeconds"
    ]);
  }
  function relativeReset(record2, resetAt) {
    if (resetAt !== null) return null;
    const seconds = numberFromKeys(record2, ["reset_after_seconds", "resetAfterSeconds", "reset_after", "resetAfter"]);
    return seconds !== null && seconds >= 0 ? seconds : null;
  }
  function normalizeWindowMeter(args) {
    const explicitRemainingPercent = explicitPercent(
      numberFromKeys(args.record, [
        "remaining_percent",
        "remainingPercent",
        "percent_remaining",
        "percentRemaining",
        "remaining_percentage",
        "remainingPercentage",
        "remaining_pct",
        "remainingPct"
      ])
    );
    const rawUsedPercent = explicitPercent(
      numberFromKeys(args.record, [
        "used_percent",
        "usedPercent",
        "used_percentage",
        "usedPercentage",
        "percent_used",
        "percentUsed"
      ])
    );
    const remainingPercent = explicitRemainingPercent ?? (args.displayAsRemaining && rawUsedPercent !== null ? explicitPercent(100 - rawUsedPercent) : null);
    const usedPercent = rawUsedPercent ?? (remainingPercent !== null ? explicitPercent(100 - remainingPercent) : null);
    const resetValue = resetValueFromRecord(args.record);
    const resetAfterSeconds = relativeReset(args.record, resetValue);
    const windowSeconds = windowDuration(args.record);
    if (usedPercent === null && remainingPercent === null && resetValue === null && resetAfterSeconds === null && windowSeconds === null) {
      return null;
    }
    return {
      key: args.key,
      label: args.label,
      usedPercent,
      remainingPercent,
      resetAt: resetValue,
      resetAfterSeconds,
      windowSeconds,
      source: args.source,
      confidence: usedPercent !== null && (resetValue !== null || resetAfterSeconds !== null) ? "high" : "medium",
      metricKind: "quota",
      unit: "percent",
      rawKind: args.rawKind
    };
  }
  function normalizeChatGptWhamUsage(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return [];
    }
    const meters = [];
    const rateLimit = getRecord(root, "rate_limit");
    const chatGptPlan = chatGptPlanName(getString(root, "plan_type"));
    if (rateLimit) {
      for (const slot of ["primary_window", "secondary_window"]) {
        const record2 = getRecord(rateLimit, slot);
        if (!record2) continue;
        const meter = normalizeWindowMeter({
          key: `wham:${slot}`,
          label: codexWindowLabel(record2, slot === "primary_window" ? "Primary window" : "Secondary window"),
          record: record2,
          source,
          rawKind: `rate_limit.${slot}`,
          displayAsRemaining: true
        });
        if (meter && typeof meter.remainingPercent === "number") meters.push({ ...meter, chatGptPlan });
      }
    }
    const codeReviewRateLimit = getRecord(root, "code_review_rate_limit");
    const codeReviewPrimary = codeReviewRateLimit ? getRecord(codeReviewRateLimit, "primary_window") : null;
    if (codeReviewPrimary) {
      const meter = normalizeWindowMeter({
        key: "wham:code_review",
        label: "Code Review",
        record: codeReviewPrimary,
        source,
        rawKind: "code_review_rate_limit.primary_window",
        displayAsRemaining: true
      });
      if (meter) {
        meters.push(meter);
      }
    }
    meters.push(...normalizeCreditBalance(root.credits, source, "wham:credits", chatGptPlan));
    meters.push(...normalizeMemberLimit(root.spend_control, source, chatGptPlan));
    const resets = getRecord(root, "rate_limit_reset_credits");
    const available = resets ? getNumber(resets, "available_count") : null;
    if (available !== null && available >= 0 && Number.isInteger(available)) {
      meters.push({ key: "wham:resetCredits", label: "Available resets", remaining: available, source, confidence: "high", metricKind: "balance", unit: "count", rawKind: "chatgpt.reset_credits" });
    }
    meters.push(...normalizeAdditionalWhamUsageWindows(root, source));
    meters.push(...normalizeWhamCodexNamedUsage(root, source));
    return dedupeMeters(meters);
  }
  function normalizeAdditionalWhamUsageWindows(root, source) {
    const knownPaths = /* @__PURE__ */ new Set([
      "root.rate_limit.primary_window",
      "root.rate_limit.secondary_window",
      "root.code_review_rate_limit.primary_window",
      "root.credits",
      "root.spend_control.individual_limit"
    ]);
    return collectUsageCandidates(root, "root", {
      maxDepth: 7,
      includeRecord: (path, record2) => !knownPaths.has(path) && isGeneralChatGptUsageLike(path, record2)
    }).map((candidate) => {
      const additionalLabel = codexAdditionalRateLimitLabel(
        root,
        candidate.path,
        candidate.record
      );
      return normalizeGenericUsageObject(candidate.path, candidate.record, source, {
        keyPrefix: additionalLabel ? "codex" : "wham",
        rawKind: additionalLabel ? "codex.additional_rate_limit" : "chatgpt.usage.window",
        displayAsRemaining: true,
        label: additionalLabel ?? void 0
      });
    }).filter((meter) => meter !== null);
  }
  function normalizeWhamCodexNamedUsage(root, source) {
    const codexRoots = collectCodexNamedSubtrees(root);
    const meters = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of codexRoots) {
      for (const meter of normalizeCodexUsageRecordTree(
        item.record,
        `wham.${item.path}`,
        source
      )) {
        if (seen.has(meter.key)) {
          continue;
        }
        seen.add(meter.key);
        meters.push(meter);
      }
    }
    return meters;
  }
  function collectCodexNamedSubtrees(root) {
    const queue = [
      { path: "root", value: root, depth: 0 }
    ];
    const matches = [];
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item || item.depth > 4) {
        continue;
      }
      const record2 = asRecord(item.value);
      if (!record2) {
        continue;
      }
      for (const [key2, value] of Object.entries(record2)) {
        const path = `${item.path}.${key2}`;
        if (isChatPassPath(path)) continue;
        const childRecord = asRecord(value);
        if (childRecord) {
          if (isCodexPath(path)) {
            matches.push({ path, record: childRecord });
          }
          queue.push({ path, value, depth: item.depth + 1 });
        } else if (Array.isArray(value)) {
          value.forEach((entry, index) => {
            queue.push({
              path: `${path}.${index}`,
              value: entry,
              depth: item.depth + 1
            });
          });
        }
      }
    }
    return matches;
  }
  function isCodexPath(path) {
    const normalized = path.toLowerCase();
    return normalized.includes("codex") && !normalized.includes("code_review");
  }
  function normalizeTasksRateLimit(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return [];
    }
    const meters = [];
    const direct = normalizeWindowMeter({
      key: "tasks:rate_limit",
      label: "Tasks rate limit",
      record: root,
      source,
      rawKind: "tasks.rate_limit"
    });
    if (direct) {
      meters.push(direct);
    }
    return meters;
  }
  function normalizeCodexUsageRecordTree(root, rootPath, source) {
    const candidates = collectCodexUsageCandidates(root, rootPath);
    const meters = [];
    const seen = /* @__PURE__ */ new Set();
    for (const candidate of candidates) {
      const meter = normalizeCodexUsageObject(candidate.path, candidate.record, source);
      if (!meter || seen.has(meter.key)) {
        continue;
      }
      seen.add(meter.key);
      meters.push(meter);
    }
    return meters;
  }
  function collectCodexUsageCandidates(root, rootPath) {
    return collectUsageCandidates(root, rootPath, {
      maxDepth: 7,
      includeRecord: (_path, record2) => isCodexUsageLike(record2)
    });
  }
  function isCodexUsageLike(record2) {
    return numberFromKeys(record2, ["remaining", "remaining_credits", "remainingCredits"]) !== null || numberFromKeys(record2, ["total", "limit", "quota", "total_credits", "totalCredits"]) !== null || numberFromKeys(record2, ["used", "usage", "used_credits", "usedCredits"]) !== null || numberFromKeys(record2, ["used_percent", "usedPercent", "utilization"]) !== null || numberFromKeys(record2, [
      "remaining_percent",
      "remainingPercent",
      "percent_remaining",
      "percentRemaining",
      "remaining_percentage",
      "remainingPercentage"
    ]) !== null || numberFromKeys(record2, ["reset_after", "resetAfter", "reset_after_seconds"]) !== null || stringOrNumberFromKeys(record2, ["reset_at", "resetAt", "resets_at"]) !== null;
  }
  function isGeneralChatGptUsageLike(path, record2) {
    if (isCodexPath(path)) {
      return false;
    }
    if (!isCodexUsageLike(record2)) {
      return false;
    }
    const normalizedPath = path.toLowerCase();
    const label = usageLabel(record2, path).toLowerCase();
    const hasUsageNameSignal = normalizedPath.includes("limit") || normalizedPath.includes("window") || normalizedPath.includes("usage") || normalizedPath.includes("quota") || normalizedPath.includes("bucket") || label.includes("limit") || label.includes("window") || label.includes("usage") || label.includes("额度") || label.includes("使用限额");
    const hasCountQuotaSignal = numberFromKeys(record2, ["remaining", "remaining_credits", "remainingCredits"]) !== null && numberFromKeys(record2, [
      "total",
      "limit",
      "quota",
      "total_credits",
      "totalCredits"
    ]) !== null;
    const hasCurrentWindowSignal = hasCountQuotaSignal || numberFromKeys(record2, [
      "remaining_percent",
      "remainingPercent",
      "percent_remaining",
      "percentRemaining",
      "remaining_percentage",
      "remainingPercentage",
      "remaining_pct",
      "remainingPct",
      "used_percent",
      "usedPercent",
      "used_percentage",
      "usedPercentage",
      "percent_used",
      "percentUsed"
    ]) !== null || resetValueFromRecord(record2) !== null || numberFromKeys(record2, [
      "reset_after",
      "resetAfter",
      "reset_after_seconds",
      "limit_window_seconds",
      "limitWindowSeconds",
      "window_seconds",
      "windowSeconds",
      "window_size_seconds",
      "windowSizeSeconds"
    ]) !== null;
    return hasUsageNameSignal && hasCurrentWindowSignal;
  }
  function normalizeCodexUsageObject(path, record2, source) {
    return normalizeGenericUsageObject(path, record2, source, {
      keyPrefix: "codex",
      rawKind: "codex.settings.usage",
      displayAsRemaining: true
    });
  }
  function normalizeGenericUsageObject(path, record2, source, options) {
    const remaining = numberFromKeys(record2, [
      "remaining",
      "remaining_credits",
      "remainingCredits"
    ]);
    const total = numberFromKeys(record2, [
      "total",
      "limit",
      "quota",
      "total_credits",
      "totalCredits"
    ]);
    const used = numberFromKeys(record2, ["used", "usage", "used_credits", "usedCredits"]) ?? (remaining !== null && total !== null ? Math.max(0, total - remaining) : null);
    const explicitRemainingPercent = explicitPercent(
      numberFromKeys(record2, [
        "remaining_percent",
        "remainingPercent",
        "percent_remaining",
        "percentRemaining",
        "remaining_percentage",
        "remainingPercentage",
        "remaining_pct",
        "remainingPct"
      ])
    );
    const rawUsedPercent = explicitPercent(
      numberFromKeys(record2, [
        "used_percent",
        "usedPercent",
        "used_percentage",
        "usedPercentage",
        "percent_used",
        "percentUsed"
      ])
    );
    const remainingPercent = explicitRemainingPercent ?? (options.displayAsRemaining && rawUsedPercent !== null ? explicitPercent(100 - rawUsedPercent) : null);
    const usedPercent = rawUsedPercent ?? (remainingPercent !== null ? explicitPercent(100 - remainingPercent) : null);
    const resetAt = resetValueFromRecord(record2);
    const resetAfterSeconds = relativeReset(record2, resetAt);
    const windowSeconds = windowDuration(record2);
    const label = options.label ?? usageLabel(record2, path);
    if (remaining === null && total === null && used === null && usedPercent === null && remainingPercent === null && resetAt === null && resetAfterSeconds === null && windowSeconds === null) {
      return null;
    }
    return {
      key: `${options.keyPrefix}:${path}`,
      label,
      remaining,
      total,
      used,
      usedPercent: usedPercent ?? (used !== null && total !== null && total > 0 ? percentFromRatioOrPercent(used / total) : null),
      remainingPercent: remainingPercent ?? (remaining !== null && total !== null && total > 0 ? percentFromRatioOrPercent(remaining / total) : null),
      resetAt,
      resetAfterSeconds,
      windowSeconds,
      source,
      confidence: remaining !== null || total !== null || usedPercent !== null || remainingPercent !== null ? "medium" : "low",
      rawKind: options.rawKind
    };
  }
  function codexWindowLabel(record2, fallback) {
    const duration = windowDuration(record2);
    if (duration === 18e3) {
      return "5-hour window";
    }
    if (duration === 604800) {
      return "Weekly window";
    }
    return fallback;
  }
  function codexAdditionalRateLimitLabel(root, path, record2) {
    const normalized = path.toLowerCase();
    if (!normalized.includes("additional_rate_limits")) {
      return null;
    }
    const index = normalized.match(/^root\.additional_rate_limits\.(\d+)\./)?.[1];
    const group = index ? asRecord(getArray(root, "additional_rate_limits")[Number(index)]) : null;
    const name = getString(group ?? record2, "limit_name") ?? getString(record2, "model_name") ?? getString(record2, "model_slug") ?? getString(group ?? record2, "metered_feature") ?? "Additional";
    if (normalized.endsWith(".primary_window")) {
      return `${name} ${codexWindowLabel(record2, "Primary window")}`;
    }
    if (normalized.endsWith(".secondary_window")) {
      return `${name} ${codexWindowLabel(record2, "Secondary window")}`;
    }
    return `${name} usage limit`;
  }
  function collectUsageCandidates(root, rootPath, options) {
    const queue = [
      { path: rootPath, value: root, depth: 0 }
    ];
    const candidates = [];
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item || item.depth > options.maxDepth) {
        continue;
      }
      if (isChatPassPath(item.path)) continue;
      const record2 = asRecord(item.value);
      if (!record2) {
        continue;
      }
      if (options.includeRecord(item.path, record2)) {
        candidates.push({ path: item.path, record: record2 });
      }
      for (const [key2, value] of Object.entries(record2)) {
        if (Array.isArray(value)) {
          value.forEach((entry, index) => {
            queue.push({
              path: `${item.path}.${key2}.${index}`,
              value: entry,
              depth: item.depth + 1
            });
          });
        } else if (asRecord(value)) {
          queue.push({
            path: `${item.path}.${key2}`,
            value,
            depth: item.depth + 1
          });
        }
      }
    }
    return candidates;
  }
  function usageLabel(record2, path) {
    const direct = getString(record2, "label") ?? getString(record2, "title") ?? getString(record2, "name") ?? getString(record2, "display_name") ?? getString(record2, "displayName") ?? getString(record2, "feature_name") ?? getString(record2, "bucket_name") ?? getString(record2, "bucketName") ?? getString(record2, "limit_name") ?? getString(record2, "limitName");
    if (direct) {
      const titled = displayUsageLabel(direct);
      if (path.toLowerCase().includes("codex") && isSimpleUsageKey(direct) && !/codex|gpt/i.test(titled)) {
        return `Codex ${titled}`;
      }
      return titled;
    }
    const model = getString(record2, "model") ?? getString(record2, "model_name") ?? getString(record2, "modelName") ?? getString(record2, "model_slug") ?? getString(record2, "modelSlug");
    const windowName = getString(record2, "window") ?? getString(record2, "window_name") ?? getString(record2, "windowName") ?? getString(record2, "period") ?? getString(record2, "period_name") ?? getString(record2, "periodName");
    if (model && windowName) {
      return `${model} ${titleFromKey(windowName)} 使用限额`;
    }
    if (model) {
      return `${model} 使用限额`;
    }
    const normalizedPath = path.toLowerCase();
    if (normalizedPath === "codex" || normalizedPath.includes("codex_usage")) {
      return "Codex usage";
    }
    const pathLabel = path.split(".").filter((part) => part !== "root" && !/^\d+$/.test(part)).slice(-3).join(" ");
    return pathLabel ? titleFromKey(pathLabel) : "Codex usage";
  }
  function displayUsageLabel(value) {
    const trimmed = value.trim();
    if (!isSimpleUsageKey(trimmed)) {
      return trimmed;
    }
    return titleFromKey(trimmed);
  }
  function isSimpleUsageKey(value) {
    return /^[A-Za-z0-9_]+$/.test(value.trim());
  }
  function resetValueFromRecord(record2) {
    return stringOrNumberFromKeys(record2, [
      "reset_at",
      "resetAt",
      "resets_at",
      "resetsAt",
      "reset_time",
      "resetTime",
      "resets"
    ]);
  }
  function resetAfterValue(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return { resetAt: null, resetAfterSeconds: value };
    }
    if (typeof value !== "string") {
      return { resetAt: null, resetAfterSeconds: null };
    }
    const trimmed = value.trim();
    if (trimmed === "") {
      return { resetAt: null, resetAfterSeconds: null };
    }
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return { resetAt: null, resetAfterSeconds: numeric };
    }
    return { resetAt: trimmed, resetAfterSeconds: null };
  }
  function dedupeMeters(meters) {
    const seen = /* @__PURE__ */ new Set();
    const result = [];
    for (const meter of meters) {
      if (seen.has(meter.key)) {
        continue;
      }
      seen.add(meter.key);
      result.push(meter);
    }
    return result;
  }
  function numberFromKeys(record2, keys) {
    for (const key2 of keys) {
      const value = getNumber(record2, key2);
      if (value !== null) {
        return value;
      }
    }
    return null;
  }
  function stringOrNumberFromKeys(record2, keys) {
    for (const key2 of keys) {
      const value = record2[key2];
      if (typeof value === "string" || typeof value === "number") {
        return value;
      }
    }
    return null;
  }
  const CHATGPT_USAGE_ENDPOINTS = ["chatgpt:conversationInit", "chatgpt:whamUsage", "chatgpt:libraryStorage"];
  function normalizeChatGptLibraryStorage(json, source = "api") {
    const root = asRecord(json);
    if (!root) return [];
    const used = getNumber(root, "used_bytes"), total = getNumber(root, "allowed_bytes"), remaining = getNumber(root, "remaining_bytes");
    if (used === null || total === null || remaining === null || used < 0 || total <= 0 || remaining < 0) return [];
    return [{
      key: "chatgpt:libraryStorage",
      label: "Library storage",
      used,
      total,
      remaining,
      usedPercent: Math.min(100, used / total * 100),
      source,
      confidence: "high",
      metricKind: "quota",
      unit: "bytes",
      quotaState: asBoolean(root.is_over_limit) === true || remaining === 0 ? "blocked" : void 0,
      rawKind: "chatgpt.library_storage"
    }];
  }
  function normalizeChatGptEndpoint(key2, json, source = "api") {
    if (key2 === "chatgpt:conversationInit") return normalizeChatGptConversationInit(json, source).meters;
    if (key2 === "chatgpt:libraryStorage") return normalizeChatGptLibraryStorage(json, source);
    if (key2 === "chatgpt:accountsCheck") return normalizeChatGptAccountsCheck(json, source);
    if (key2 === "chatgpt:creditBalance") return normalizeCreditBalance(json, source, key2);
    return normalizeChatGptWhamUsage(json, source);
  }
  async function fetchChatGptUsage(fetcher) {
    const results = await Promise.all(CHATGPT_USAGE_ENDPOINTS.map(async (key2) => {
      const response = await fetcher(key2);
      return { response, meters: response.ok ? normalizeChatGptEndpoint(key2, response.json) : [] };
    }));
    const meters = results.flatMap((item) => item.meters);
    const failed = results.some((item) => !item.response.ok);
    return {
      platform: "chatgpt",
      meters: dedupeMeters(meters),
      source: meters.length ? "api" : "unknown",
      updatedAt: Date.now(),
      status: meters.length ? failed || meters.some((m) => m.quotaState === "blocked") ? "partial" : "ok" : "error",
      errorMessage: failed ? "部分查询失败，保留上次数据" : void 0,
      debug: { endpoint: CHATGPT_USAGE_ENDPOINTS.join(","), parser: "chatgpt" }
    };
  }
  function normalizeChatGptIntercepted(url, json) {
    const path = safePathname(url);
    if (path === "/backend-api/accounts/current/remaining_balance") {
      return normalizeCreditBalance(json, "intercepted", "chatgpt:creditBalance");
    }
    if (path === "/backend-api/conversation/init") {
      return normalizeChatGptConversationInit(json, "intercepted").meters;
    }
    if (path === "/backend-api/files/library/storage/usage") {
      return normalizeChatGptLibraryStorage(json, "intercepted");
    }
    if (path === "/backend-api/wham/usage") {
      return normalizeChatGptWhamUsage(json, "intercepted");
    }
    if (path === "/backend-api/codex/usage") {
      return normalizeChatGptWhamUsage(json, "intercepted");
    }
    if (path === "/backend-api/wham/tasks/rate_limit") {
      return normalizeTasksRateLimit(json, "intercepted");
    }
    if (/^\/backend-api\/accounts\/check\//.test(path)) {
      return normalizeChatGptAccountsCheck(json, "intercepted");
    }
    return [];
  }
  function safePathname(url) {
    try {
      return new URL(url).pathname;
    } catch {
      return "";
    }
  }
  function resolveResetMs(meter, now = Date.now()) {
    const anchor = meter.observedAt ?? now;
    if (typeof meter.resetAfterSeconds === "number" && !meter.resetAt) {
      return anchor + meter.resetAfterSeconds * 1e3;
    }
    if (typeof meter.resetAt === "number") {
      if (meter.resetAt > 1e10) {
        return meter.resetAt;
      }
      if (meter.resetAt > 1e9) {
        return meter.resetAt * 1e3;
      }
      if (meter.resetAt > 0) {
        return anchor + meter.resetAt * 1e3;
      }
    }
    if (typeof meter.resetAt === "string") {
      const numeric = Number(meter.resetAt.trim());
      if (Number.isFinite(numeric)) {
        return resolveNumericResetMs(numeric, anchor);
      }
      const parsed = Date.parse(meter.resetAt);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }
  function resolveNumericResetMs(value, now) {
    if (value > 1e10) {
      return value;
    }
    if (value > 1e9) {
      return value * 1e3;
    }
    if (value > 0) {
      return now + value * 1e3;
    }
    return null;
  }
  const MERGED_METER_TTL_MS = 30 * 6e4;
  function shouldRetainMeter(meter, now = Date.now(), fallbackObservedAt = now) {
    if (meter.rawKind === "chatgpt.image_recovery") return true;
    if (meter.key === IMAGE_GENERATION_KEY && meter.quotaState === "blocked") {
      const observedAt = meter.observedAt ?? fallbackObservedAt;
      const expiresAt = resolveResetMs({ ...meter, observedAt }, now) ?? observedAt + MERGED_METER_TTL_MS;
      return now < Math.min(expiresAt, observedAt + 864e5);
    }
    if (meter.metricKind === "subscription" || meter.rawKind === "chatgpt.subscription") {
      return true;
    }
    return now - (meter.observedAt ?? fallbackObservedAt) <= MERGED_METER_TTL_MS;
  }
  function expireImageLimit(meter, now = Date.now(), fallbackObservedAt = now) {
    return meter.key === IMAGE_GENERATION_KEY && meter.quotaState === "blocked" && !shouldRetainMeter(meter, now, fallbackObservedAt) ? { ...clearImageLimit(meter, now), rawKind: "chatgpt.image_recovery" } : meter;
  }
  function mergeUsageSnapshots(existing, incoming, now = Date.now()) {
    const normalizedIncoming = withObservedAt(incoming, incoming.updatedAt);
    if (!existing || existing.platform !== incoming.platform || existing.scopeKey !== incoming.scopeKey) {
      return {
        ...normalizedIncoming,
        cacheAgeMs: Math.max(0, now - normalizedIncoming.updatedAt)
      };
    }
    const normalizedExisting = withObservedAt(existing, existing.updatedAt);
    if (incoming.platform === "chatgpt") {
      const latestStart = (snapshot) => Math.max(...snapshot.meters.filter(isChatGptPlanWindow).map((meter) => meter.requestStartedAt ?? meter.observedAt ?? 0));
      const currentStart = latestStart(normalizedExisting);
      const nextStart = latestStart(normalizedIncoming);
      if (nextStart !== -Infinity && currentStart !== -Infinity) {
        const superseded = nextStart < currentStart ? normalizedIncoming : normalizedExisting;
        superseded.meters = superseded.meters.filter((meter) => !isChatGptPlanWindow(meter));
      }
    }
    const current = normalizedExisting.meters.find((meter) => meter.key === "chatgpt:subscription");
    const next = normalizedIncoming.meters.find((meter) => meter.key === "chatgpt:subscription");
    if (current && next) {
      const older = (next.requestStartedAt ?? next.observedAt ?? 0) < (current.requestStartedAt ?? current.observedAt ?? 0);
      const superseded = older ? normalizedIncoming : normalizedExisting;
      superseded.meters = superseded.meters.filter((meter) => meter.rawKind !== "chatgpt.subscription");
    }
    normalizedExisting.meters = normalizedExisting.meters.map((meter) => expireImageLimit(meter, now, existing.updatedAt));
    normalizedIncoming.meters = normalizedIncoming.meters.map((meter) => {
      const previous = normalizedExisting.meters.find((item) => item.key === meter.key);
      if (!previous) return meter;
      if ((meter.requestStartedAt ?? meter.observedAt ?? 0) < (previous.requestStartedAt ?? previous.observedAt ?? 0)) return previous;
      if (previous.quotaState === "blocked" && meter.quotaState === "unknown") {
        return now - (previous.observedAt ?? 0) <= MERGED_METER_TTL_MS ? previous : { ...meter, remaining: null };
      }
      return meter;
    });
    const incomingKeys = new Set(normalizedIncoming.meters.map((meter) => meter.key));
    const incomingHasAuthoritativeMeter = normalizedIncoming.meters.some(
      (meter) => meter.source !== "estimate"
    );
    const retainedExisting = normalizedExisting.meters.filter((meter) => {
      if (incomingKeys.has(meter.key)) {
        return false;
      }
      if (incomingHasAuthoritativeMeter && isLocalEstimateMeter(meter)) {
        return false;
      }
      return shouldRetainMeter(meter, now, normalizedExisting.updatedAt);
    });
    const meters = [...retainedExisting, ...normalizedIncoming.meters];
    const updatedAt = Math.max(normalizedExisting.updatedAt, normalizedIncoming.updatedAt);
    return {
      platform: incoming.platform,
      scopeKey: incoming.scopeKey,
      checkedAt: incoming.checkedAt ?? existing.checkedAt,
      meters,
      source: normalizedIncoming.source,
      updatedAt,
      cacheAgeMs: Math.max(0, now - updatedAt),
      status: mergedStatus(normalizedExisting, normalizedIncoming, meters.length),
      errorMessage: mergedErrorMessage(normalizedExisting, normalizedIncoming, meters.length),
      debug: {
        endpoint: joinDebugField(
          normalizedExisting.debug?.endpoint,
          normalizedIncoming.debug?.endpoint
        ),
        parser: joinDebugField(
          normalizedExisting.debug?.parser,
          normalizedIncoming.debug?.parser
        )
      }
    };
  }
  function isLocalEstimateMeter(meter) {
    return meter.rawKind === "localEstimate" || meter.key === "local:sent-count";
  }
  function withObservedAt(snapshot, fallbackObservedAt) {
    return {
      ...snapshot,
      meters: (snapshot.platform === "chatgpt" ? currentChatGptMeters(snapshot.meters) : snapshot.meters).map((meter) => ({
        ...meter,
        observedAt: meter.observedAt ?? fallbackObservedAt
      }))
    };
  }
  function mergedStatus(existing, incoming, meterCount) {
    if (meterCount === 0) {
      return incoming.status !== "unknown" ? incoming.status : existing.status;
    }
    if (incoming.status === "error") {
      return "partial";
    }
    if (incoming.status === "partial" || existing.status === "partial") {
      return "partial";
    }
    return "ok";
  }
  function mergedErrorMessage(existing, incoming, meterCount) {
    if (meterCount === 0) {
      return incoming.errorMessage ?? existing.errorMessage;
    }
    if (incoming.errorMessage === "部分功能被限制") {
      return incoming.errorMessage;
    }
    return void 0;
  }
  function joinDebugField(existing, incoming) {
    const values = [existing, incoming].filter(
      (value) => Boolean(value)
    );
    if (values.length === 0) {
      return void 0;
    }
    return Array.from(new Set(values.flatMap((value) => value.split(",")))).join(",");
  }
  const CHATGPT_POLL_CHECK_MS = 3e4;
  function startVisibleUsagePolling(options) {
    const refreshIfVisible = () => {
      if (options.isVisible()) {
        options.refresh();
      }
    };
    const stopVisibilityListener = options.onVisibilityChange(refreshIfVisible);
    const intervalId = options.setInterval(refreshIfVisible, options.intervalMs ?? CHATGPT_POLL_CHECK_MS);
    return () => {
      options.clearInterval(intervalId);
      stopVisibilityListener();
    };
  }
  function sameUsageValues(previous, next) {
    if (!previous || previous.platform !== next.platform) {
      return false;
    }
    if (previous.status !== next.status || previous.errorMessage !== next.errorMessage || previous.meters.length !== next.meters.length) {
      return false;
    }
    const previousValues = new Map(
      previous.meters.map((meter) => [meter.key, meterValue(meter)])
    );
    return next.meters.every(
      (meter) => previousValues.get(meter.key) === meterValue(meter)
    );
  }
  function meterValue(meter) {
    return JSON.stringify({
      label: meter.label,
      displayValue: meter.displayValue,
      modelName: meter.modelName,
      workspace: meter.workspace,
      requestKind: meter.requestKind,
      remaining: meter.remaining,
      total: meter.total,
      used: meter.used,
      usedPercent: meter.usedPercent,
      remainingPercent: meter.remainingPercent,
      resetAt: meter.quotaState === "unknown" ? null : meter.resetAt,
      resetAfterSeconds: meter.quotaState === "unknown" ? null : meter.resetAfterSeconds,
      windowSeconds: meter.windowSeconds,
      chatGptPlan: meter.chatGptPlan,
      source: meter.source,
      confidence: meter.confidence,
      rawKind: meter.rawKind,
      metricKind: meter.metricKind,
      unit: meter.unit,
      quotaState: meter.quotaState,
      imageLimit: meter.imageLimit
    });
  }
  const CHATGPT_REFRESH_MS = 3e4;
  const CHATGPT_OPERATION_INTERVAL_MS = 5e3;
  function readingEndpoint(meter) {
    if (meter.imageLimit || meter.rawKind === "chatgpt.image_recovery") return;
    if (meter.rawKind === "chatgpt.subscription") return "chatgpt:accountsCheck";
    if (meter.key === "chatgpt:libraryStorage" || meter.key === "chatgpt:creditBalance") return meter.key;
    if (meter.key.startsWith("limits_progress:")) return "chatgpt:conversationInit";
    if (/^(wham|codex|tasks):/.test(meter.key)) return "chatgpt:whamUsage";
  }
  class ChatGptUsageController {
    constructor(options) {
      this.options = options;
      this.now = options.now ?? Date.now;
    }
    snapshot = null;
    scope;
    latestScopedRequest = -Infinity;
    epoch = 0;
    states = /* @__PURE__ */ new Map();
    lastOperation = -Infinity;
    lastImageRequest = 0;
    lastImageObservation = 0;
    loading = 0;
    scopeLoad;
    subscriptionTimer;
    writes = Promise.resolve();
    disposed = false;
    now;
    reset() {
      clearTimeout(this.subscriptionTimer);
      this.subscriptionTimer = void 0;
      this.epoch++;
      this.scope = void 0;
      this.latestScopedRequest = -Infinity;
      this.scopeLoad = void 0;
      this.snapshot = null;
      this.states.clear();
      this.loading = 0;
      this.options.onLoading(false);
      this.lastOperation = -Infinity;
      this.lastImageRequest = 0;
      this.lastImageObservation = 0;
      this.options.onSnapshot(null);
    }
    destroy() {
      clearTimeout(this.subscriptionTimer);
      this.disposed = true;
      this.epoch++;
    }
    async refresh(reason = "poll") {
      if (this.disposed) return;
      if (this.loading > 0 && (reason === "manual" || reason === "operation")) {
        await Promise.all([...this.states.values()].flatMap((state) => state.flight ? [state.flight] : []));
        return;
      }
      const now = this.now();
      if (reason === "operation" || reason === "manual") {
        if (now - this.lastOperation < CHATGPT_OPERATION_INTERVAL_MS) return;
        this.lastOperation = now;
      }
      const epoch = this.epoch;
      const queries = [];
      const credits = this.refreshCredits(reason === "manual");
      if (credits) queries.push(credits);
      if (this.scope && (reason === "manual" || reason === "poll" && !this.subscriptionTimer)) {
        const check = this.refreshSubscriptions(reason === "manual");
        if (check) queries.push(check);
      }
      for (const key2 of CHATGPT_USAGE_ENDPOINTS) {
        const state = this.state(key2);
        if (state.flight) {
          queries.push(state.flight);
          continue;
        }
        if (state.retryAt > now) continue;
        if (reason === "poll" && state.lastSuccess > 0 && now - state.lastSuccess < CHATGPT_REFRESH_MS) continue;
        const flight = this.query(key2, state, epoch);
        state.flight = flight;
        void flight.finally(() => {
          if (state.flight === flight) state.flight = void 0;
        });
        queries.push(flight);
      }
      if (!queries.length) {
        this.publish();
        return;
      }
      this.loading++;
      this.options.onLoading(true);
      try {
        await Promise.all(queries);
        if (epoch === this.epoch && !this.disposed) {
          if (!this.snapshot) this.snapshot = this.empty();
          this.snapshot = { ...this.snapshot, checkedAt: this.now() };
          this.publish();
        }
      } finally {
        if (epoch === this.epoch && !this.disposed) {
          this.loading--;
          this.options.onLoading(this.loading > 0);
        }
      }
    }
    async acceptIntercept(key2, json, observedAt, requestedAt = observedAt, scope) {
      const epoch = this.epoch;
      if (key2 === "chatgpt:creditBalance" && (!scope || this.scope && this.scope !== scope)) return;
      if (this.scope && !scope) return;
      if (!await this.adoptScope(scope, requestedAt)) return;
      if (this.disposed || epoch !== this.epoch || scope && scope !== this.scope) return;
      if (key2 === "chatgpt:imageGeneration") {
        const signal = imageSignal(json);
        if (!signal) return;
        const previous = this.snapshot?.meters.find((meter) => meter.key === IMAGE_GENERATION_KEY);
        const newestRequest = Math.max(this.lastImageRequest, previous?.requestStartedAt ?? 0);
        if (requestedAt < newestRequest || requestedAt === newestRequest && observedAt < this.lastImageObservation) return;
        this.lastImageRequest = requestedAt;
        this.lastImageObservation = observedAt;
        if (signal.kind === "success" && !previous) return;
        const snapshot = this.snapshot ?? this.empty();
        const meters2 = snapshot.meters.filter((item) => item.key !== IMAGE_GENERATION_KEY);
        if (signal.kind === "daily_limit") meters2.push(...this.stamp([imageLimitMeter(signal)], observedAt, requestedAt));
        this.snapshot = {
          ...snapshot,
          source: "intercepted",
          updatedAt: Math.max(snapshot.updatedAt, observedAt),
          meters: meters2
        };
        this.publish(signal.kind === "success", { image: signal.kind, at: observedAt });
        return;
      }
      const meters = this.stamp(normalizeChatGptEndpoint(key2, json, "intercepted"), observedAt, requestedAt);
      this.clearUnavailableCredits(key2, json, meters, requestedAt);
      if (!meters.length && !(key2 === "chatgpt:conversationInit" && hasChatGptFeatureList(json))) return;
      const state = this.state(key2);
      state.lastSuccess = Math.max(state.lastSuccess, observedAt);
      state.retryAt = 0;
      state.failures = 0;
      this.accept(meters, observedAt);
      if (key2 === "chatgpt:accountsCheck" || key2 === "chatgpt:whamUsage" || key2 === "chatgpt:codexUsage") {
        await this.refreshCredits();
      }
    }
    refreshCredits(force = false) {
      if (!this.scope || activeCreditScope(this.snapshot?.meters ?? []) !== "workspace") return;
      const key2 = "chatgpt:creditBalance";
      const state = this.state(key2);
      if (state.flight) return state.flight;
      const now = this.now();
      if (state.retryAt > now || !force && state.lastSuccess && now - state.lastSuccess < CHATGPT_REFRESH_MS) return;
      const flight = this.query(key2, state, this.epoch);
      state.flight = flight;
      void flight.finally(() => {
        if (state.flight === flight) state.flight = void 0;
      });
      return flight;
    }
    clearUnavailableCredits(key2, json, meters, started) {
      if (key2 === "chatgpt:creditBalance" && !meters.length) this.clearCreditMeter(key2, started);
      if (key2 !== "chatgpt:whamUsage" && key2 !== "chatgpt:codexUsage") return;
      const usage = asRecord(json);
      if (usage?.spend_control === null || asRecord(usage?.spend_control)?.individual_limit === null) {
        this.clearCreditMeter("wham:memberLimit", started);
      }
      if (usage?.credits === null || asRecord(usage?.credits)?.balance === null && !meters.some((m) => m.key === "wham:credits")) {
        this.clearCreditMeter("wham:credits", started);
      }
    }
    clearCreditMeter(key2, started) {
      if (!this.snapshot) return;
      const meters = this.snapshot.meters.filter((m) => m.key !== key2 || (m.requestStartedAt ?? m.observedAt ?? 0) > started);
      if (meters.length === this.snapshot.meters.length) return;
      this.snapshot = { ...this.snapshot, meters };
      this.publish(true);
    }
    refreshSubscriptions(force) {
      const key2 = "chatgpt:accountsCheck";
      const state = this.state(key2);
      if (state.flight) return state.flight;
      const now = this.now();
      if (state.retryAt > now) return;
      const crossed = this.snapshot?.meters.some((meter) => {
        if (meter.rawKind !== "chatgpt.subscription" || typeof meter.resetAt !== "string") return false;
        const due = Date.parse(meter.resetAt);
        return state.lastSuccess < due && due <= now;
      });
      if (!force && !crossed && state.lastSuccess && now - state.lastSuccess < CHATGPT_SUBSCRIPTION_REFRESH_MS) return;
      const flight = this.query(key2, state, this.epoch);
      state.flight = flight;
      void flight.finally(() => {
        if (state.flight === flight) state.flight = void 0;
      });
      return flight;
    }
    state(key2) {
      let state = this.states.get(key2);
      if (!state) {
        state = { lastSuccess: 0, retryAt: 0, failures: 0 };
        this.states.set(key2, state);
      }
      return state;
    }
    async adoptScope(scope, started) {
      if (!scope) return true;
      if (scope !== this.scope && started < this.latestScopedRequest) return false;
      this.latestScopedRequest = Math.max(started, this.latestScopedRequest);
      if (this.scope === scope) {
        const load2 = this.scopeLoad;
        await load2;
        return this.scopeLoad === load2;
      }
      const epoch = this.epoch;
      if (this.scope) this.states.clear();
      this.scope = scope;
      clearTimeout(this.subscriptionTimer);
      this.subscriptionTimer = setTimeout(() => {
        this.subscriptionTimer = void 0;
        if (!this.disposed && this.scope === scope) void this.refreshSubscriptions(false);
      }, 2e3);
      this.snapshot = null;
      this.options.onSnapshot(null);
      this.lastImageRequest = 0;
      this.lastImageObservation = 0;
      const load = this.options.readCache(scope).then((cached) => {
        if (epoch !== this.epoch || this.scopeLoad !== load || this.disposed) return;
        if (cached?.scopeKey === scope) {
          this.snapshot = cached;
          this.publish(false, "cache");
        }
      }).catch(() => void 0);
      this.scopeLoad = load;
      await load;
      return this.scopeLoad === load;
    }
    async query(key2, state, epoch) {
      const started = this.now();
      let response;
      try {
        response = await this.options.fetcher(key2);
      } catch {
        response = { source: "ai-usage-floating-monitor", direction: "main-to-content", requestId: "failed", platform: "chatgpt", ok: false };
      }
      if (epoch !== this.epoch || this.disposed) return;
      if (this.states.get(key2) !== state) return;
      if (key2 === "chatgpt:creditBalance" && response.ok && response.scopeKey !== this.scope) return;
      if (response.ok) {
        if (this.scope && !response.scopeKey) return;
        if (!await this.adoptScope(response.scopeKey, response.requestStartedAt ?? started)) return;
        if (epoch !== this.epoch || this.disposed || response.scopeKey && response.scopeKey !== this.scope) return;
        if (!this.states.has(key2)) this.states.set(key2, state);
        const observedAt = response.observedAt ?? this.now();
        const meters = this.stamp(normalizeChatGptEndpoint(key2, response.json), observedAt, response.requestStartedAt ?? started);
        this.clearUnavailableCredits(key2, response.json, meters, response.requestStartedAt ?? started);
        if (meters.length || key2 === "chatgpt:conversationInit" && hasChatGptFeatureList(response.json)) {
          state.lastSuccess = observedAt;
          state.retryAt = 0;
          state.failures = 0;
          this.accept(meters, observedAt);
          if (key2 === "chatgpt:accountsCheck" || key2 === "chatgpt:whamUsage") await this.refreshCredits();
          return;
        }
      }
      if (state.lastSuccess > started) return;
      state.failures++;
      state.failedRequest = started;
      const status = response.error?.status;
      const denied = status === 403 || status === 404 || key2 === "chatgpt:creditBalance" && status === 401;
      if (key2 === "chatgpt:creditBalance" && denied) this.clearCreditMeter(key2, started);
      state.retryAt = this.now() + (denied ? 3e5 : [6e4, 12e4, 3e5][Math.min(state.failures - 1, 2)]);
      this.publish();
    }
    stamp(meters, observedAt, requestStartedAt) {
      return meters.filter((meter) => hasMeaningfulValue(meter) && (meter.key !== IMAGE_GENERATION_KEY || requestStartedAt >= this.lastImageRequest)).map((meter) => ({
        ...meter,
        observedAt,
        requestStartedAt,
        resetAt: meter.resetAt == null && typeof meter.resetAfterSeconds === "number" ? observedAt + meter.resetAfterSeconds * 1e3 : meter.resetAt
      }));
    }
    accept(meters, time) {
      if (!meters.length) {
        this.publish();
        return;
      }
      const previous = this.snapshot;
      const incoming = {
        platform: "chatgpt",
        scopeKey: this.scope,
        meters,
        source: meters[0]?.source ?? "api",
        updatedAt: time,
        status: "ok"
      };
      const merged = mergeUsageSnapshots(previous, incoming, this.now());
      if (sameUsageValues(previous, merged)) merged.updatedAt = previous.updatedAt;
      this.snapshot = merged;
      this.publish();
    }
    empty() {
      return { platform: "chatgpt", scopeKey: this.scope, meters: [], source: "unknown", updatedAt: this.now(), status: "unknown" };
    }
    publish(clearEmptyCache = false, origin = "live") {
      if (this.disposed) return;
      if (!this.snapshot) this.snapshot = this.empty();
      const now = this.now();
      const meters = currentChatGptMeters(this.snapshot.meters).map((meter) => expireImageLimit(meter, now, this.snapshot.updatedAt)).filter((meter) => shouldRetainMeter(meter, now, this.snapshot.updatedAt));
      const failed = [...this.states].some(([key2, state]) => key2 !== "chatgpt:creditBalance" && state.failures > 0);
      this.snapshot = {
        ...this.snapshot,
        meters,
        status: meters.length ? failed || meters.some((meter) => meter.quotaState === "blocked") ? "partial" : "ok" : failed ? "error" : "unknown",
        errorMessage: failed ? meters.length ? "部分查询失败，保留上次数据" : "暂时无法获取额度" : void 0
      };
      const previousKeys = meters.filter((meter) => {
        const key2 = readingEndpoint(meter);
        if (!key2) return false;
        const state = this.states.get(key2);
        return !!state?.failures && (meter.requestStartedAt ?? meter.observedAt ?? 0) <= (state.failedRequest ?? 0);
      }).map((meter) => meter.key);
      this.options.onSnapshot(this.snapshot, previousKeys, origin);
      if (this.scope && (meters.length || clearEmptyCache)) {
        const value = this.snapshot;
        this.writes = this.writes.then(() => this.options.writeCache(value)).catch(() => void 0);
      }
    }
  }
  const SOURCE = "ai-usage-floating-monitor";
  function isBridgeResponse(value) {
    return isRecord(value) && value.source === SOURCE && value.direction === "main-to-content" && typeof value.requestId === "string" && typeof value.ok === "boolean" && typeof value.platform === "string" && !("kind" in value);
  }
  function isInterceptedUsageMessage(value) {
    return isRecord(value) && value.source === SOURCE && value.direction === "main-to-content" && value.kind === "interceptedUsage" && typeof value.platform === "string" && typeof value.url === "string" && typeof value.ts === "number";
  }
  class BridgeClient {
    pending = /* @__PURE__ */ new Map();
    interceptHandlers = /* @__PURE__ */ new Set();
    contextHandlers = /* @__PURE__ */ new Set();
    onMessage = (event) => {
      if (event.origin !== window.location.origin) {
        return;
      }
      if (event.source === window && event.data && typeof event.data === "object" && event.data.kind === "chatgptContextChanged" && event.data.source === SOURCE && event.data.direction === "main-to-content") {
        for (const handler of this.contextHandlers) handler();
        return;
      }
      if (isInterceptedUsageMessage(event.data)) {
        for (const handler of this.interceptHandlers) {
          handler(event.data);
        }
        return;
      }
      if (event.source !== window) {
        return;
      }
      if (!isBridgeResponse(event.data)) {
        return;
      }
      const pending = this.pending.get(event.data.requestId);
      if (!pending) {
        return;
      }
      window.clearTimeout(pending.timeoutId);
      this.pending.delete(event.data.requestId);
      pending.resolve(event.data);
    };
    constructor() {
      window.addEventListener("message", this.onMessage);
    }
    destroy() {
      window.removeEventListener("message", this.onMessage);
      for (const pending of this.pending.values()) {
        window.clearTimeout(pending.timeoutId);
      }
      this.pending.clear();
      this.interceptHandlers.clear();
      this.contextHandlers.clear();
    }
    onContextChanged(handler) {
      this.contextHandlers.add(handler);
      return () => this.contextHandlers.delete(handler);
    }
    onIntercepted(handler) {
      this.interceptHandlers.add(handler);
      return () => this.interceptHandlers.delete(handler);
    }
    fetchUsage(platform2, endpointKey, payload) {
      return this.send(platform2, "fetchUsage", endpointKey, payload);
    }
    enableIntercept(platform2) {
      return this.send(platform2, "enableIntercept");
    }
    send(platform2, action, endpointKey, payload) {
      const requestId = makeRequestId();
      return new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          this.pending.delete(requestId);
          resolve({
            source: SOURCE,
            direction: "main-to-content",
            requestId,
            ok: false,
            platform: platform2,
            endpointKey,
            error: {
              message: "Bridge request timed out"
            }
          });
        }, 12e3);
        this.pending.set(requestId, {
          resolve,
          timeoutId,
          platform: platform2,
          endpointKey
        });
        window.postMessage(
          {
            source: SOURCE,
            direction: "content-to-main",
            requestId,
            action,
            platform: platform2,
            endpointKey,
            payload
          },
          window.location.origin
        );
      });
    }
  }
  function makeRequestId() {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  const CACHE_TTL_MS = 6e4;
  const MIN_REFRESH_INTERVAL_MS = 3e4;
  const FAILED_BACKOFF_STEPS_MS = [6e4, 12e4, 3e5];
  function snapshotKey(platform2, scope) {
    return platform2 === "chatgpt" && scope ? `aiUsage:chatgpt:${scope}:snapshot` : `aiUsage:${platform2}:snapshot`;
  }
  function lastRefreshKey(platform2) {
    return `aiUsage:${platform2}:lastRefreshAt`;
  }
  function backoffKey(platform2) {
    return `aiUsage:${platform2}:backoffUntil`;
  }
  function failureCountKey(platform2) {
    return `aiUsage:${platform2}:failureCount`;
  }
  function estimateKey(platform2) {
    return `aiUsage:${platform2}:estimate`;
  }
  function storageGet$1(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (items) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve(items);
      });
    });
  }
  function storageSet$1(items) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(items, () => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve();
      });
    });
  }
  async function getCachedSnapshot(platform2, scope) {
    if (platform2 === "chatgpt" && !scope) return null;
    const key2 = snapshotKey(platform2, scope);
    const items = await storageGet$1(key2);
    const value = items[key2];
    if (!isUsageSnapshot(value, platform2)) {
      return null;
    }
    return {
      ...value,
      // Older builds could cache the default personal plan under a team scope.
      meters: platform2 === "chatgpt" ? currentChatGptMeters(value.meters).filter((meter) => meter.rawKind !== "chatgpt.subscription" || meter.workspace) : value.meters,
      cacheAgeMs: Math.max(0, Date.now() - (value.checkedAt ?? value.updatedAt))
    };
  }
  function setCachedSnapshot(snapshot) {
    if (snapshot.platform === "chatgpt" && !snapshot.scopeKey) return Promise.resolve();
    const { cacheAgeMs: _cacheAgeMs, ...persisted } = snapshot;
    if (snapshot.platform === "chatgpt") {
      persisted.meters = currentChatGptMeters(snapshot.meters).filter(
        (meter) => meter.rawKind !== "chatgpt.subscription" || meter.key === "chatgpt:subscription"
      ).map((meter) => meter.workspace ? { ...meter, workspace: { kind: meter.workspace.kind, plan: meter.workspace.plan } } : meter);
    }
    return storageSet$1({ [snapshotKey(snapshot.platform, snapshot.scopeKey)]: persisted });
  }
  function clearCachedSnapshot(platform2) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.remove(snapshotKey(platform2), () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }
  async function getLastRefreshAt(platform2) {
    const key2 = lastRefreshKey(platform2);
    const items = await storageGet$1(key2);
    return typeof items[key2] === "number" ? items[key2] : 0;
  }
  function setLastRefreshAt(platform2, value) {
    return storageSet$1({ [lastRefreshKey(platform2)]: value });
  }
  async function getBackoffUntil(platform2) {
    const key2 = backoffKey(platform2);
    const items = await storageGet$1(key2);
    return typeof items[key2] === "number" ? items[key2] : 0;
  }
  function setBackoffUntil(platform2, value) {
    return storageSet$1({ [backoffKey(platform2)]: value });
  }
  async function getFailureCount(platform2) {
    const key2 = failureCountKey(platform2);
    const items = await storageGet$1(key2);
    return typeof items[key2] === "number" ? items[key2] : 0;
  }
  function setFailureCount(platform2, value) {
    return storageSet$1({ [failureCountKey(platform2)]: value });
  }
  async function getEstimateState(platform2) {
    const key2 = estimateKey(platform2);
    const items = await storageGet$1(key2);
    const value = items[key2];
    if (!isEstimateState(value)) {
      return null;
    }
    return value;
  }
  async function incrementEstimateState(platform2) {
    const existing = await getEstimateState(platform2);
    const now = Date.now();
    const next = {
      sentCount: (existing?.sentCount ?? 0) + 1,
      firstSentAt: existing?.firstSentAt ?? now,
      lastSentAt: now
    };
    await storageSet$1({ [estimateKey(platform2)]: next });
    return next;
  }
  function isUsageSnapshot(value, platform2) {
    return typeof value === "object" && value !== null && value.platform === platform2 && Array.isArray(value.meters) && typeof value.updatedAt === "number";
  }
  function isEstimateState(value) {
    return typeof value === "object" && value !== null && typeof value.sentCount === "number" && typeof value.firstSentAt === "number" && typeof value.lastSentAt === "number";
  }
  function installSendEstimator(platform2, onEstimate, options = {}) {
    let lastIncrementAt = 0;
    const increment = () => {
      const now = Date.now();
      if (now - lastIncrementAt < 1200) {
        return;
      }
      lastIncrementAt = now;
      if (options.recordCounts === false) {
        onEstimate({ platform: platform2, meters: [], source: "unknown", status: "unknown", updatedAt: now });
        return;
      }
      void incrementEstimateState(platform2).then((state) => {
        onEstimate(snapshotFromEstimate(platform2, state));
      });
    };
    const onClick = (event) => {
      if (isLikelySendButton(event.target)) {
        increment();
      }
    };
    const onSubmit = () => {
      increment();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }
  async function getEstimateSnapshot(platform2) {
    const state = await getEstimateState(platform2);
    if (!state || state.sentCount <= 0) {
      return null;
    }
    return snapshotFromEstimate(platform2, state);
  }
  function snapshotFromEstimate(platform2, state) {
    return {
      platform: platform2,
      meters: [
        {
          key: "local:sent-count",
          label: "Sent locally",
          used: state.sentCount,
          source: "estimate",
          confidence: "low",
          rawKind: "localEstimate"
        }
      ],
      source: "estimate",
      updatedAt: state.lastSentAt,
      status: "unknown",
      errorMessage: "Using local estimate only"
    };
  }
  function isLikelySendButton(target) {
    if (!(target instanceof Element)) {
      return false;
    }
    const button2 = target.closest("button,[role='button']");
    if (!button2) {
      return false;
    }
    const label = [
      button2.getAttribute("aria-label"),
      button2.getAttribute("title"),
      button2.getAttribute("data-testid"),
      button2.textContent
    ].filter((value) => Boolean(value)).join(" ").toLowerCase();
    return /\bsend\b|发送|submit|composer-submit|send-button/.test(label);
  }
  const DEFAULT_LANGUAGE_MODE = "auto";
  const ZH_TEXT = {
    "action.pin": "置顶{label}",
    "action.unpin": "取消置顶{label}",
    "action.fold": "折叠{label}",
    "action.unfold": "展开{label}",
    "action.nextAlert": "定位下一项预警",
    "action.retry": "重试",
    "settings.layout": "面板布局",
    "settings.scope": "仅在 {platform} 记住这些设置",
    "settings.scopeGpt": "按当前账号和工作空间分别保存",
    "settings.temporary": "工作空间尚未确认，暂不保存布局",
    "settings.unsaved": "布局未保存，本页仍可使用",
    "settings.hover": "悬停显示快捷详情",
    "settings.motion": "界面动效",
    "settings.reset": "恢复默认布局",
    "settings.foldOthers": "折叠次要项目",
    "settings.expandAll": "展开全部",
    "settings.layoutHint": "点亮星标置顶，点按箭头折叠。",
    "settings.savedPins": "已置顶 {pins} 项 · 折叠 {folds} 项",
    "quick.title": "{platform} 额度速览",
    "quick.five": "5 小时",
    "quick.week": "本周",
    "quick.low": "{label}额度偏低",
    "quick.empty": "{label}额度已用尽",
    "quick.used": "已用",
    "quick.expire": "{duration}后到期",
    "quick.expired": "已到期，等待更新",
    "quick.pending": "等待更新",
    "quick.estimate": "估算",
    "quick.stale": "数据较旧",
    "quick.previous": "上次读数",
    "quick.estimateOnly": "仅统计本地发送次数，实际额度未知",
    "meter.localCount": "约 {count} 次",
    "quick.loading": "正在更新",
    "quick.unavailable": "暂时无法获取额度，请稍后刷新",
    "quick.signIn": "请登录 {platform} 后刷新额度",
    "quick.geminiWait": "等待 Gemini 页面提供用量信息",
    "quick.claudeTeam": "尚未识别 Claude 工作空间，请确认登录后刷新",
    "quick.network": "网络连接失败，请稍后刷新",
    "quick.rateLimited": "查询过于频繁，请稍后重试",
    "quick.featureLimit": "部分功能已受限，请查看对应项目",
    "quick.partial": "部分查询失败，显示最近读数",
    "quick.lowFlag": "偏低",
    "quick.emptyFlag": "用尽",
    "quick.restricted": "受限",
    "quick.unknown": "暂无读数",
    "quick.unknownChip": "暂无",
    "quick.alertSingle": "1 项预警",
    "action.closeSettings": "关闭设置",
    "action.collapseWidget": "收起用量组件",
    "action.hidePanel": "隐藏用量面板",
    "action.openUsage": "打开 {platform} 用量",
    "action.refreshUsage": "刷新用量",
    "action.restoreGptPanel": "恢复 GPT 用量面板",
    "action.settings": "设置",
    "gpt.alertCount": "{count} 项预警",
    "gpt.title": "GPT 用量",
    "gpt.left": "剩余",
    "gpt.sharedUsage": "启用共享后，高级推理、语音、生图和 Codex 共用额度。Instant 文字聊天不扣减。",
    "gpt.resetIn": "{duration}后重置",
    "gpt.spaceCount": "{count} 个空间",
    "gpt.personal": "个人空间",
    "gpt.workspace": "工作空间",
    "gpt.current": "当前空间",
    "gpt.showAll": "展开全部空间",
    "gpt.showCurrent": "仅显示当前空间",
    "language.auto": "跟随浏览器",
    "language.en": "English",
    "language.label": "语言",
    "language.zhCN": "简体中文",
    "meta.cacheSeconds": "缓存 {seconds}秒",
    "meta.checkedAt": "最近查询 {age}",
    "meta.loading": "加载中",
    "meta.neverUpdated": "尚未更新",
    "meta.updatedAt": "更新于 {age}",
    "meta.waitSeconds": "等待 {seconds}秒",
    "meter.unknown": "未知",
    "meter.neverExpires": "从不过期",
    "meter.used": "已用 {used}/{total}",
    "meter.usedPercent": "{percent}% 已用",
    "meter.remaining": "剩余 {remaining}",
    "meter.remainingPercent": "{percent}% 剩余",
    "model.label": "模型",
    "settings.save": "保存",
    "settings.title": "设置",
    "usage.empty": "暂无用量数据",
    "usage.title": "{platform} 用量"
  };
  const EN_TEXT = {
    "action.pin": "Pin {label}",
    "action.unpin": "Unpin {label}",
    "action.fold": "Collapse {label}",
    "action.unfold": "Expand {label}",
    "action.nextAlert": "Show next alert",
    "action.retry": "Retry",
    "settings.layout": "Panel layout",
    "settings.scope": "Saved separately for {platform}",
    "settings.scopeGpt": "Saved for this account and workspace",
    "settings.temporary": "Layout is temporary until workspace confirmation",
    "settings.unsaved": "Layout not saved. Changes apply on this page.",
    "settings.hover": "Show details on hover",
    "settings.motion": "Interface animations",
    "settings.reset": "Reset layout",
    "settings.foldOthers": "Collapse other items",
    "settings.expandAll": "Expand all",
    "settings.layoutHint": "Star to pin. Use the arrows to collapse.",
    "settings.savedPins": "{pins} pinned · {folds} collapsed",
    "quick.title": "{platform} at a glance",
    "quick.five": "5 hours",
    "quick.week": "Weekly",
    "quick.low": "{label} running low",
    "quick.empty": "{label} limit reached",
    "quick.used": "Used",
    "quick.expire": "Expires in {duration}",
    "quick.expired": "Expired · Awaiting update",
    "quick.pending": "Awaiting update",
    "quick.estimate": "Estimate",
    "quick.stale": "Stale",
    "quick.previous": "Previous",
    "quick.estimateOnly": "Local send count only. Actual allowance unknown.",
    "meter.localCount": "≈ {count} sent",
    "quick.loading": "Updating",
    "quick.unavailable": "Usage unavailable. Try refreshing later.",
    "quick.signIn": "Sign in to {platform} and refresh usage.",
    "quick.geminiWait": "Waiting for usage details from the Gemini page.",
    "quick.claudeTeam": "Claude workspace not found. Check your sign-in and refresh.",
    "quick.network": "Connection failed. Try refreshing later.",
    "quick.rateLimited": "Too many requests. Try again later.",
    "quick.featureLimit": "Some features are limited. See the affected readings.",
    "quick.partial": "Some queries failed. Showing last readings.",
    "quick.lowFlag": "Low",
    "quick.emptyFlag": "Empty",
    "quick.restricted": "Limited",
    "quick.unknown": "No readings yet",
    "quick.unknownChip": "N/A",
    "quick.alertSingle": "1 alert",
    "action.closeSettings": "Close settings",
    "action.collapseWidget": "Collapse usage widget",
    "action.hidePanel": "Hide usage panel",
    "action.openUsage": "Open {platform} usage",
    "action.refreshUsage": "Refresh usage",
    "action.restoreGptPanel": "Restore GPT usage panel",
    "action.settings": "Settings",
    "gpt.alertCount": "{count} alerts",
    "gpt.title": "GPT Usage",
    "gpt.left": "Left",
    "gpt.sharedUsage": "On shared plans, higher reasoning, voice, images and Codex draw from the same allowance. Instant text chats are excluded.",
    "gpt.resetIn": "Resets in {duration}",
    "gpt.spaceCount": "{count} workspaces",
    "gpt.personal": "Personal",
    "gpt.workspace": "Workspace",
    "gpt.current": "Current",
    "gpt.showAll": "Show all workspaces",
    "gpt.showCurrent": "Show current workspace only",
    "language.auto": "Follow browser",
    "language.en": "English",
    "language.label": "Language",
    "language.zhCN": "Simplified Chinese",
    "meta.cacheSeconds": "Cached {seconds}s",
    "meta.checkedAt": "Queried {age}",
    "meta.loading": "Loading",
    "meta.neverUpdated": "Not updated yet",
    "meta.updatedAt": "Updated {age}",
    "meta.waitSeconds": "Wait {seconds}s",
    "meter.unknown": "Unknown",
    "meter.neverExpires": "Never expires",
    "meter.used": "Used {used}/{total}",
    "meter.usedPercent": "{percent}% used",
    "meter.remaining": "Remaining {remaining}",
    "meter.remainingPercent": "{percent}% remaining",
    "model.label": "Model",
    "settings.save": "Save",
    "settings.title": "Settings",
    "usage.empty": "No usage data yet",
    "usage.title": "{platform} Usage"
  };
  const TEXT = {
    "zh-CN": ZH_TEXT,
    en: EN_TEXT
  };
  const GPT_SECTION_LABELS = {
    "zh-CN": {
      subscription: "订阅",
      plan: "ChatGPT / Codex 套餐额度",
      input: "输入与附件",
      features: "GPT 功能额度",
      windows: "其他用量窗口",
      codex: "余额与额外限额",
      other: "其他"
    },
    en: {
      subscription: "Subscription",
      plan: "ChatGPT / Codex allowance",
      input: "Input and attachments",
      features: "GPT feature limits",
      windows: "Other usage windows",
      codex: "Balance and extra limits",
      other: "Other"
    }
  };
  const SOURCE_LABELS = {
    "zh-CN": {
      api: "接口",
      intercepted: "捕获",
      estimate: "估算",
      unknown: "未知"
    },
    en: {
      api: "API",
      intercepted: "Captured",
      estimate: "Estimate",
      unknown: "Unknown"
    }
  };
  const CONFIDENCE_LABELS = {
    "zh-CN": {
      high: "高",
      medium: "中",
      low: "低"
    },
    en: {
      high: "High",
      medium: "Medium",
      low: "Low"
    }
  };
  const METER_LABELS_ZH = {
    "5h": "5 小时",
    "7d all models": "全模型每周额度",
    "7d Sonnet": "Sonnet 每周额度",
    "7d Opus": "Opus 每周额度",
    "7d Design / Omelette": "Design / Omelette 每周额度",
    "Extra Usage": "额外用量",
    "Library storage": "文件库空间",
    "Available resets": "可用重置次数",
    "File Upload": "文件上传",
    "Paste Text To File": "粘贴文本转文件",
    Dictation: "听写",
    "Deep Research": "深度研究",
    "Image Generation": "图像生成",
    "Computer Control": "电脑操控",
    "Computer Use": "电脑操控",
    "Reasoning Quota": "思考额度",
    "Primary window": "主窗口",
    "Secondary window": "次窗口",
    "5-hour window": "5 小时窗口",
    "Weekly window": "每周窗口",
    "Additional Primary window": "额外主窗口",
    "Additional Weekly window": "额外每周窗口",
    "ChatGPT subscription": "ChatGPT 订阅",
    "Current Grok limit": "当前 Grok 限额",
    "Weekly Grok limit": "每周 Grok 限额",
    "Monthly Grok limit": "每月 Grok 限额",
    Chat: "聊天",
    "Grok Build": "Grok Build",
    API: "API",
    Build: "Build",
    Voice: "Voice",
    "Tasks rate limit": "任务限额",
    "Code Review": "代码审查",
    Credits: "余额",
    "My monthly limit": "我的月限额",
    "Credits (unlimited)": "余额（无限）",
    "Gemini 5h": "Gemini 5 小时",
    "Gemini weekly": "Gemini 每周",
    Pro: "Pro",
    Labs: "Labs",
    "Agentic Research": "智能体研究",
    "Free queries": "免费查询",
    "Muse weekly": "Muse 每周额度",
    "Additional usage": "额外的使用额度"
  };
  function isLanguageMode(value) {
    return value === "auto" || value === "zh-CN" || value === "en";
  }
  function languageModeFromValue(value) {
    return isLanguageMode(value) ? value : DEFAULT_LANGUAGE_MODE;
  }
  function resolveLanguage(mode, browserLanguages = browserLanguageCandidates()) {
    if (mode !== "auto") {
      return mode;
    }
    for (const language of browserLanguages) {
      const normalized = language.trim().toLowerCase();
      if (normalized.startsWith("zh")) {
        return "zh-CN";
      }
      if (normalized.startsWith("en")) {
        return "en";
      }
    }
    return "en";
  }
  function t(language, key2, params = {}) {
    return TEXT[language][key2].replace(
      /\{(\w+)\}/g,
      (_, name) => params[name] === void 0 ? "" : String(params[name])
    );
  }
  function formatAgeLocalized(language, timestamp, now = Date.now()) {
    const seconds = Math.max(0, Math.floor((now - timestamp) / 1e3));
    if (seconds < 5) {
      return language === "zh-CN" ? "刚刚" : "just now";
    }
    if (seconds < 60) {
      return language === "zh-CN" ? `${seconds}秒前` : `${seconds}s ago`;
    }
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
      return language === "zh-CN" ? `${minutes}分钟前` : `${minutes}m ago`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return language === "zh-CN" ? `${hours}小时前` : `${hours}h ago`;
    }
    const days = Math.floor(hours / 24);
    return language === "zh-CN" ? `${days}天前` : `${days}d ago`;
  }
  function formatResetLocalized(language, meter, now = Date.now()) {
    const resetMs = resolveResetMs(meter, now);
    if (resetMs === null) {
      return "";
    }
    const seconds = Math.max(0, Math.floor((resetMs - now) / 1e3));
    if (seconds < 60) {
      return language === "zh-CN" ? `${seconds}秒` : `${seconds}s`;
    }
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
      return language === "zh-CN" ? `${minutes}分钟` : `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      const remainingMinutes = minutes % 60;
      if (remainingMinutes > 0) {
        return language === "zh-CN" ? `${hours}小时 ${remainingMinutes}分钟` : `${hours}h ${remainingMinutes}m`;
      }
      return language === "zh-CN" ? `${hours}小时` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    if (remainingHours > 0) {
      return language === "zh-CN" ? `${days}天 ${remainingHours}小时` : `${days}d ${remainingHours}h`;
    }
    return language === "zh-CN" ? `${days}天` : `${days}d`;
  }
  function formatImageRecoveryLocalized(language, meter) {
    const resetMs = resolveResetMs(meter);
    if (resetMs === null) return language === "zh-CN" ? "恢复时间未知" : "Recovery time unknown";
    const date = new Date(resetMs);
    const exact = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    return language === "zh-CN" ? `${meter.imageLimit ? "预计恢复" : "恢复时间"} ${exact}` : `${meter.imageLimit ? "Estimated recovery" : "Recovers"} ${exact}`;
  }
  function formatSubscriptionExpiryLocalized(language, meter) {
    const resetMs = resolveResetMs(meter);
    if (resetMs === null) {
      return "";
    }
    const date = new Date(resetMs);
    const exact = [
      date.getFullYear(),
      pad2(date.getMonth() + 1),
      pad2(date.getDate())
    ].join("-") + ` ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
      date.getSeconds()
    )}`;
    const verb = meter.requestKind === "renews" ? language === "zh-CN" ? "续费" : "Renews" : language === "zh-CN" ? "到期" : "Expires";
    return `${verb} ${exact}`;
  }
  function planPercent(remaining) {
    if (remaining > 0 && remaining < 0.1) return "<0.1";
    if (remaining < 100 && remaining > 99.9) return ">99.9";
    return String(Math.round(remaining * 10) / 10);
  }
  function displayPercent(meter, value) {
    const rounded = Math.round(value);
    return isChatGptPlanWindow(meter) || rounded === 0 || rounded === 100 ? planPercent(value) : String(rounded);
  }
  function formatPlanChipLocalized(language, meter) {
    const prefix = meter.windowSeconds === 18e3 ? "5h" : meter.windowSeconds === 604800 ? language === "zh-CN" ? "周" : "Wk" : meter.key === "wham:primary_window" ? language === "zh-CN" ? "主" : "1" : language === "zh-CN" ? "次" : "2";
    return `${prefix} ${typeof meter.remainingPercent === "number" ? planPercent(meter.remainingPercent) + "%" : "?"}`;
  }
  function formatMeterValueLocalized(language, meter) {
    if (meter.rawKind === "chatgpt.image_recovery") return language === "zh-CN" ? "待确认恢复" : "Recovery unconfirmed";
    if (meter.key === "limits_progress:image_gen" && meter.quotaState === "blocked") {
      return language === "zh-CN" ? "已达到上限" : "Limit reached";
    }
    if (meter.quotaState === "blocked") return language === "zh-CN" ? "已达上限" : "Limit reached";
    if (meter.key === "limits_progress:image_gen") return t(language, "meter.unknown");
    if (meter.rawKind === "muse.unlimited") return language === "zh-CN" ? "无限" : "Unlimited";
    if (meter.displayValue?.trim()) return meter.displayValue;
    if (meter.unit === "bytes") {
      const gib = (n) => (n / 1073741824).toLocaleString(language, { maximumFractionDigits: 2 });
      return typeof meter.remaining === "number" ? (language === "zh-CN" ? "剩余 " : "Remaining ") + gib(meter.remaining) + " GiB" : t(language, "meter.unknown");
    }
    if (meter.label === "Credits (unlimited)") return language === "zh-CN" ? "无限" : "Unlimited";
    if (meter.rawKind === "credits" && typeof meter.remaining === "number") {
      return t(language, "meter.remaining", { remaining: formatCreditAmount(language, meter.remaining) });
    }
    if (meter.rawKind === "chatgpt.member_limit") {
      const amount2 = (value) => formatCreditAmount(language, value);
      const unit = meter.unit === "usd" ? "USD" : language === "zh-CN" ? "积分" : "credits";
      if (typeof meter.remaining === "number") {
        const total = typeof meter.total === "number" ? ` / ${amount2(meter.total)}` : "";
        return t(language, "meter.remaining", { remaining: `${amount2(meter.remaining)}${total} ${unit}` });
      }
      if (typeof meter.remainingPercent === "number") {
        return t(language, "meter.remainingPercent", { percent: planPercent(meter.remainingPercent) });
      }
      if (typeof meter.total === "number") return `${amount2(meter.total)} ${unit}`;
    }
    if (meter.rawKind === "chatgpt.subscription") {
      return formatSubscriptionRemainingLocalized(language, meter);
    }
    if (meter.source === "estimate" && meter.key === "local:sent-count" && typeof meter.used === "number") {
      return t(language, "meter.localCount", { count: meter.used });
    }
    if (typeof meter.remainingPercent === "number") {
      return t(language, "meter.remainingPercent", { percent: displayPercent(meter, meter.remainingPercent) });
    }
    if (typeof meter.remaining === "number" && typeof meter.total === "number") {
      return `${meter.remaining}/${meter.total}`;
    }
    if (typeof meter.remaining === "number") {
      return t(language, "meter.remaining", { remaining: meter.remaining });
    }
    if (typeof meter.used === "number" && typeof meter.total === "number") {
      return t(language, "meter.used", {
        used: meter.used,
        total: meter.total
      });
    }
    if (typeof meter.usedPercent === "number") {
      return t(language, "meter.usedPercent", {
        percent: displayPercent(meter, meter.usedPercent)
      });
    }
    return t(language, "meter.unknown");
  }
  function formatCreditAmount(language, amount2) {
    return amount2.toLocaleString(language, { maximumFractionDigits: 8 });
  }
  function formatSubscriptionRemainingLocalized(language, meter, now = Date.now()) {
    if (meter.workspace?.plan === "Free") return language === "zh-CN" ? "免费版" : "Free";
    const resetMs = resolveResetMs(meter, now);
    if (resetMs === null) {
      return t(language, "meter.unknown");
    }
    const seconds = Math.max(0, Math.floor((resetMs - now) / 1e3));
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds % 86400 / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const remainingSeconds = seconds % 60;
    const renews = meter.requestKind === "renews";
    if (meter.workspace && resetMs <= now) {
      if (renews) return language === "zh-CN" ? "待确认续费" : "Renewal pending";
      return language === "zh-CN" ? "已到期" : "Expired";
    }
    if (language === "zh-CN") {
      const prefix = meter.workspace ? renews ? "距续费" : "距到期" : "剩余";
      if (days > 0) {
        return `${prefix} ${days}天 ${hours}小时 ${minutes}分钟 ${remainingSeconds}秒`;
      }
      if (hours > 0) {
        return `${prefix} ${hours}小时 ${minutes}分钟 ${remainingSeconds}秒`;
      }
      return minutes > 0 ? `${prefix} ${minutes}分钟 ${remainingSeconds}秒` : `${prefix} ${remainingSeconds}秒`;
    }
    const duration = [
      days > 0 && `${days}d`,
      seconds >= 3600 && `${hours}h`,
      seconds >= 60 && `${minutes}m`,
      `${remainingSeconds}s`
    ].filter(Boolean).join(" ");
    if (!meter.workspace) return `${duration} left`;
    return renews ? `Renews in ${duration}` : `Expires in ${duration}`;
  }
  function pad2(value) {
    return String(value).padStart(2, "0");
  }
  function formatMeterLabelLocalized(language, meter) {
    if (isChatGptPlanWindow(meter)) {
      if (meter.windowSeconds === 18e3) return language === "zh-CN" ? "5 小时窗口" : "5-hour window";
      if (meter.windowSeconds === 604800) return language === "zh-CN" ? "每周窗口" : "Weekly window";
    }
    if (meter.key === "local:sent-count") return language === "zh-CN" ? "本地发送" : "Sent locally";
    if (meter.creditScope === "workspace") return language === "zh-CN" ? "工作空间额度" : "Workspace credits";
    if (meter.creditScope === "personal") return language === "zh-CN" ? "个人积分" : "Personal credits";
    if (meter.workspace?.plan) {
      return meter.workspace.plan === "Free" ? "ChatGPT" : `ChatGPT ${meter.workspace.plan}`;
    }
    if (language === "en") {
      return meter.label;
    }
    const direct = METER_LABELS_ZH[meter.label];
    if (direct) {
      return direct;
    }
    return meter.label.replace(/\bquery limit\b/gi, "查询额度").replace(/\btoken limit\b/gi, "token 额度").replace(/\bLow \/ Fast \/ Normal\b/g, "低 / 快速 / 普通").replace(/\bHigh \/ Thinking \/ Expert\b/g, "高 / 思考 / 专家").replace(/\bCodex usage\b/gi, "Codex 用量").replace(/\bPrimary window\b/gi, "主窗口").replace(/\bSecondary window\b/gi, "次窗口").replace(/\b5-hour window\b/gi, "5 小时窗口").replace(/\bWeekly window\b/gi, "每周窗口").replace(/\b5[- ]?hour\b/gi, "5 小时").replace(/\bweekly\b/gi, "每周").replace(/\busage limit\b/gi, "使用限额").replace(/\brate limit\b/gi, "使用限额");
  }
  function formatGptSectionLabelLocalized(language, section) {
    return GPT_SECTION_LABELS[language][section];
  }
  function formatSourceLabelLocalized(language, source) {
    return SOURCE_LABELS[language][source] ?? source;
  }
  function formatConfidenceLabelLocalized(language, confidence) {
    return CONFIDENCE_LABELS[language][confidence] ?? confidence;
  }
  function browserLanguageCandidates() {
    if (typeof navigator === "undefined") {
      return [];
    }
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      return [...navigator.languages];
    }
    return navigator.language ? [navigator.language] : [];
  }
  const PREFIX = "aiUsage:layout:v1:";
  function layoutKey(platform2, scope) {
    if (platform2 === "chatgpt") return scope?.trim() ? PREFIX + platform2 + ":" + scope : null;
    return PREFIX + platform2;
  }
  function defaultLayout() {
    return { version: 1, pinned: [], collapsed: [], hover: true, motion: true };
  }
  function validList(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 200 && !/\s/.test(id)))].slice(0, 256);
  }
  function parseLayout(value) {
    if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1) return defaultLayout();
    const data = value;
    return {
      version: 1,
      pinned: validList(data.pinned),
      collapsed: validList(data.collapsed),
      hover: data.hover !== false,
      motion: data.motion !== false
    };
  }
  const extensionLayoutStore = {
    async read(key2) {
      return (await chrome.storage.local.get(key2))[key2];
    },
    async write(key2, layout) {
      await chrome.storage.local.set({ [key2]: layout });
    },
    listen(receive) {
      const changed = (items, area) => {
        if (area !== "local") return;
        for (const [key2, change] of Object.entries(items)) {
          if (key2.startsWith(PREFIX)) receive(key2, change.newValue);
        }
      };
      chrome.storage.onChanged.addListener(changed);
      return () => chrome.storage.onChanged.removeListener(changed);
    }
  };
  class PanelLayouts {
    constructor(store, update) {
      this.store = store;
      this.update = update;
      this.unsubscribe = store?.listen?.((key2, value) => {
        const entry = this.entries.get(key2);
        if (!entry || entry.saving || entry.failed && entry.status === "ready") return;
        this.hydrate(key2, entry, value);
      });
    }
    entries = /* @__PURE__ */ new Map();
    current;
    unsubscribe;
    get value() {
      return this.current?.value ?? defaultLayout();
    }
    get failed() {
      return !!this.current?.failed;
    }
    key = null;
    get temporary() {
      return this.key === null;
    }
    select(key2) {
      if (this.current && key2 === this.key) return;
      this.key = key2;
      const cached = key2 ? this.entries.get(key2) : void 0;
      const entry = cached ?? { value: defaultLayout(), status: "ready", pending: [], failed: false };
      this.current = entry;
      if (!key2 || cached) return;
      this.entries.set(key2, entry);
      this.read(key2, entry);
    }
    read(key2, entry) {
      if (!this.store) return;
      entry.status = "reading";
      void this.store.read(key2).then(
        (value) => {
          if (entry.status === "reading") this.hydrate(key2, entry, value);
        },
        () => {
          if (entry.status !== "reading") return;
          entry.status = "unread";
          entry.failed = true;
          if (this.current === entry) this.update();
        }
      );
    }
    retry() {
      const entry = this.current;
      if (!entry?.failed || !this.key) return;
      if (entry.status === "unread") this.read(this.key, entry);
      else if (entry.status === "ready") this.save(this.key, entry);
    }
    hydrate(key2, entry, value) {
      entry.status = "ready";
      entry.failed = false;
      const edits = entry.pending.splice(0);
      entry.value = edits.reduce((layout, edit) => edit(layout), parseLayout(value));
      if (edits.length) this.save(key2, entry);
      if (this.current === entry) this.update();
    }
    edit(change) {
      const entry = this.current;
      if (!entry) return;
      entry.value = change(entry.value);
      if (entry.status !== "ready") entry.pending.push(change);
      else if (this.key) this.save(this.key, entry);
      this.update();
    }
    save(key2, entry) {
      const store = this.store;
      if (!store || entry.saving) return;
      const writing = entry.value;
      entry.saving = store.write(key2, writing).then(
        () => {
          entry.failed = false;
        },
        () => {
          entry.failed = true;
        }
      ).finally(() => {
        entry.saving = void 0;
        if (entry.value !== writing) this.save(key2, entry);
        if (this.current === entry) this.update();
      });
    }
    destroy() {
      this.unsubscribe?.();
      this.current = void 0;
      this.entries.clear();
    }
  }
  function key(node2) {
    return node2 instanceof Element ? node2.getAttribute("data-node-key") : null;
  }
  function compatible(a, b) {
    return a.nodeType === b.nodeType && (!(a instanceof Element) || b instanceof Element && a.tagName === b.tagName && key(a) === key(b));
  }
  function reconcileChildren(parent, desired) {
    const old = Array.from(parent.childNodes);
    const claimed = /* @__PURE__ */ new Set();
    let cursor = parent.firstChild;
    for (const next of desired) {
      const nodeKey = key(next);
      const previous = nodeKey !== null ? old.find((node22) => !claimed.has(node22) && key(node22) === nodeKey && compatible(node22, next)) : cursor && !claimed.has(cursor) && compatible(cursor, next) ? cursor : void 0;
      const node2 = previous ?? next;
      claimed.add(node2);
      if (previous) patch(previous, next);
      if (node2 !== cursor) parent.insertBefore(node2, cursor);
      cursor = node2.nextSibling;
    }
    for (const node2 of old) if (!claimed.has(node2) && node2.parentNode === parent) parent.removeChild(node2);
  }
  function patch(current, next) {
    if (!(current instanceof Element) || !(next instanceof Element)) {
      if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
      return;
    }
    for (const attr of Array.from(current.attributes)) if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
    for (const attr of Array.from(next.attributes)) if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
    if (next.hasAttribute("data-owned-children")) return;
    const selected = next instanceof HTMLSelectElement ? next.value : void 0;
    reconcileChildren(current, Array.from(next.childNodes));
    if (current instanceof HTMLSelectElement && selected !== void 0) current.value = selected;
  }
  const inset = 8;
  const clamp$1 = (value, min, max) => Math.max(min, Math.min(value, max));
  function nearestDock(x, y, viewport2, chip) {
    const distances = { left: x, right: viewport2.width - x, top: y, bottom: viewport2.height - y };
    const edges = Object.keys(distances);
    const edge = edges.reduce((best, next) => distances[next] < distances[best] ? next : best);
    const side = edge === "left" || edge === "right";
    return { edge, offset: side ? y - chip.height / 2 : x - chip.width / 2 };
  }
  function dragBox(x, y, chip, viewport2) {
    const { width, height } = chip;
    const right = viewport2.width - width - inset;
    const bottom = viewport2.height - height - inset - chip.feet;
    const top = Math.max(inset, Math.min(inset + chip.head, bottom));
    return { x: clamp$1(x, inset, right), y: clamp$1(y, top, bottom), width, height };
  }
  function chipBox(dock, chip, viewport2) {
    const { edge, offset } = dock;
    return dragBox(
      edge === "left" ? 0 : edge === "right" ? viewport2.width : offset,
      edge === "top" ? 0 : edge === "bottom" ? viewport2.height : offset,
      chip,
      viewport2
    );
  }
  function panelBox(dock, anchor, panel, viewport2) {
    const { width, height } = panel;
    const x = dock.edge === "left" ? anchor.x : dock.edge === "right" ? anchor.x + anchor.width - width : anchor.x + (anchor.width - width) / 2;
    const y = dock.edge === "top" ? inset : dock.edge === "bottom" ? viewport2.height - height - inset : anchor.y - Math.min(62, height / 2) + anchor.height / 2;
    return {
      x: clamp$1(x, inset, viewport2.width - width - inset),
      y: clamp$1(y, inset, viewport2.height - height - inset),
      width,
      height
    };
  }
  function noteBox(anchor, chip, note, viewport2) {
    const gap = 13;
    const left = anchor.x - gap - inset;
    const right = viewport2.width - anchor.x - anchor.width - gap - inset;
    const above = anchor.y - chip.head - gap - inset;
    const below = viewport2.height - anchor.y - anchor.height - chip.feet - gap - inset;
    const horizontal = Math.max(left, right) >= note.width;
    const side = horizontal ? left >= right ? "left" : "right" : above > below ? "top" : "bottom";
    const maxHeight = horizontal ? viewport2.height - 2 * inset : Math.max(90, above, below, (viewport2.height - anchor.height) / 2 - gap - inset);
    const height = Math.min(note.height, maxHeight);
    const centerX = anchor.x + anchor.width * 0.71;
    const centerY = anchor.y + anchor.height / 2;
    const x = clamp$1(horizontal ? side === "left" ? anchor.x - note.width - gap : anchor.x + anchor.width + gap : centerX - note.width / 2, inset, viewport2.width - note.width - inset);
    const y = clamp$1(
      horizontal ? centerY - height * 0.62 : side === "top" ? anchor.y - chip.head - gap - height : anchor.y + anchor.height + chip.feet + gap,
      inset,
      viewport2.height - height - inset
    );
    return {
      side,
      x,
      y,
      maxHeight,
      tail: horizontal ? clamp$1(centerY - y, 16, height - 16) : clamp$1(centerX - x, 16, note.width - 16)
    };
  }
  function isContribution(meter) {
    return !!meter.rawKind?.startsWith("grokCreditsConfig:product:");
  }
  function waitingForUpdate(meter, now = Date.now()) {
    if (meter.metricKind === "subscription" || meter.rawKind === "chatgpt.subscription" || meter.quotaState === "unknown" || meter.rawKind === "muse.topup") return false;
    const end = resolveResetMs(meter, now);
    return end !== null && end <= now;
  }
  function meterAlert(meter, now = Date.now()) {
    if (isContribution(meter) || meter.source === "unknown" || waitingForUpdate(meter, now) || !isAlertMeter(meter)) return null;
    return meter.quotaState === "blocked" || (meter.remaining ?? 1) <= 0 || (meter.remainingPercent ?? 1) <= 0 || (meter.usedPercent ?? 0) >= 100 ? "empty" : "low";
  }
  function groupId(platform2, meter) {
    if (platform2 === "chatgpt") {
      if (isChatGptPlanWindow(meter)) return "plan";
      if (meter.rawKind === "chatgpt.subscription") return "subscription";
      if (meter.key === "chatgpt:creditBalance" || meter.key === "wham:credits") return "credits";
      if (/^(limits_progress|blocked_features):/.test(meter.key)) return meter.key.replace(/^[^:]+:/, "feature:");
      if (/^(codex|wham):root\./.test(meter.key)) {
        return meter.rawKind === "codex.additional_rate_limit" ? "additional" : "other";
      }
    }
    return meter.key;
  }
  function rowId(meter) {
    return isChatGptPlanWindow(meter) && meter.windowSeconds ? "window:" + meter.windowSeconds : meter.key;
  }
  function priority(platform2, meter) {
    if (platform2 === "chatgpt") {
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
    if (platform2 === "grok" && meter.rawKind === "grokCreditsConfig:total" || platform2 === "claude" && meter.key === "five_hour" || platform2 === "muse" && meter.key === "muse:weekly" || platform2 === "gemini" && meter.windowSeconds === 18e3 || platform2 === "perplexity" && meter.key === "perplexity:pro") return 0;
    if (platform2 === "claude" && meter.key === "seven_day" || platform2 === "gemini" && meter.windowSeconds === 604800) return 1;
    return 5;
  }
  function primaryMeters(platform2, meters) {
    if (platform2 === "chatgpt") {
      const windows = meters.filter(isChatGptPlanWindow);
      if (windows.length) return windows;
      const primary = chatGptPrimaryMeter(meters);
      return primary ? [primary] : [];
    }
    if (platform2 === "muse") return meters.filter((m) => m.key === "muse:weekly");
    if (platform2 === "claude" || platform2 === "gemini") {
      const windows = meters.filter((meter) => priority(platform2, meter) <= 1);
      if (windows.length) return windows;
    }
    return meters.filter((m) => !isContribution(m)).slice(0, 1);
  }
  function usageView(platform2, snapshot, now = Date.now()) {
    const input = snapshot?.meters ?? [];
    const rows = platform2 === "chatgpt" ? visibleCreditRows(currentChatGptMeters(input)) : input;
    const byKey = /* @__PURE__ */ new Map();
    for (let meter of rows) {
      if (!hasMeaningfulValue(meter)) continue;
      if (meter.observedAt == null && snapshot) meter = { ...meter, observedAt: snapshot.updatedAt };
      const previous = byKey.get(meter.key);
      if (previous && (previous.requestStartedAt ?? previous.observedAt ?? 0) > (meter.requestStartedAt ?? meter.observedAt ?? 0)) continue;
      byKey.set(meter.key, platform2 === "chatgpt" ? expireImageLimit(meter, now) : meter);
    }
    const meters = [...byKey.values()].sort((a, b) => {
      if (isChatGptPlanWindow(a) && isChatGptPlanWindow(b)) {
        return (a.windowSeconds ?? Infinity) - (b.windowSeconds ?? Infinity);
      }
      return priority(platform2, a) - priority(platform2, b);
    });
    const groups = /* @__PURE__ */ new Map();
    const total = meters.find((item) => item.rawKind === "grokCreditsConfig:total");
    for (const meter of meters) {
      if (total && isContribution(meter)) continue;
      const id = groupId(platform2, meter);
      let group = groups.get(id);
      if (!group) {
        group = { id, meters: [] };
        groups.set(id, group);
      }
      group.meters.push(meter);
      if (meter === total) group.contributions = meters.filter(isContribution);
    }
    return {
      groups: [...groups.values()],
      primary: primaryMeters(platform2, meters),
      alerts: meters.filter((meter) => meterAlert(meter, now)),
      byKey
    };
  }
  function orderGroups(groups, pinned) {
    const order = new Map(pinned.map((key2, index) => [key2, index]));
    return [...groups].sort((a, b) => (order.get(a.id) ?? pinned.length) - (order.get(b.id) ?? pinned.length));
  }
  function peekMeters(view, pinned) {
    const quick = new Set(view.primary);
    if (!view.primary.some(isChatGptPlanWindow)) {
      for (const alert of view.alerts) quick.add(alert);
      for (const group of orderGroups(view.groups, pinned)) {
        if (group.id !== "subscription" && !isContribution(group.meters[0])) quick.add(group.meters[0]);
      }
    }
    return [...quick].slice(0, 4);
  }
  function shortName(lang, meter) {
    const window2 = isChatGptPlanWindow(meter) || meter.key === "gemini:5h" || meter.key === "gemini:weekly";
    if (meter.key === "five_hour" || window2 && meter.windowSeconds === 18e3) return t(lang, "quick.five");
    if (meter.key === "seven_day" || window2 && meter.windowSeconds === 604800) return t(lang, "quick.week");
    return formatMeterLabelLocalized(lang, meter);
  }
  function readingValue(lang, meter, compact = false) {
    if (meter.rawKind?.startsWith("grokCreditsConfig:") && typeof meter.usedPercent === "number") {
      return t(lang, "meter.usedPercent", { percent: planPercent(meter.usedPercent) });
    }
    if (meter.quotaState === "unknown" && meter.rawKind !== "chatgpt.image_recovery") return t(lang, "meter.unknown");
    if (compact && isChatGptPlanWindow(meter) && typeof meter.remainingPercent === "number") {
      return planPercent(meter.remainingPercent) + "%";
    }
    return formatMeterValueLocalized(lang, meter);
  }
  function chipValue(lang, meter, twoLines) {
    if (isChatGptPlanWindow(meter)) return formatPlanChipLocalized(lang, meter);
    if (twoLines) {
      const prefix = meter.windowSeconds === 18e3 || meter.key === "five_hour" ? "5h" : lang === "zh-CN" ? "周" : "Wk";
      const value = meter.remainingPercent ?? meter.usedPercent;
      if (typeof value === "number") return prefix + " " + displayPercent(meter, value) + "%";
    }
    if (meter.remaining != null && !meter.quotaState && meter.remainingPercent == null && meter.unit !== "bytes" && !meter.displayValue && meter.metricKind !== "balance") return String(meter.remaining);
    return readingValue(lang, meter);
  }
  function compactSubscription(lang, meter) {
    const value = readingValue(lang, meter);
    return value.replace(/(\d+(?:天|d) \d+(?:小时|h)) \d+(?:分钟|m) \d+(?:秒|s)/, "$1").replace(/(\d+(?:小时|h) \d+(?:分钟|m)) \d+(?:秒|s)/, "$1");
  }
  function readingTime(platform2, lang, meter) {
    if (meter.key === "limits_progress:image_gen" && meter.quotaState === "blocked") {
      return formatImageRecoveryLocalized(lang, meter);
    }
    if (meter.rawKind === "muse.topup") return t(lang, "meter.neverExpires");
    if (meter.unit === "bytes" && typeof meter.used === "number" && typeof meter.total === "number") {
      const fmt = (n) => (n / 1073741824).toLocaleString(lang, { maximumFractionDigits: 2 });
      return lang === "zh-CN" ? `已用 ${fmt(meter.used)} / 共 ${fmt(meter.total)} GiB` : `Used ${fmt(meter.used)} / ${fmt(meter.total)} GiB`;
    }
    if (meter.quotaState === "unknown") return "";
    if (meter.rawKind === "chatgpt.subscription") return formatSubscriptionExpiryLocalized(lang, meter);
    if (waitingForUpdate(meter)) return t(lang, platform2 === "kimi" ? "quick.expired" : "quick.pending");
    const duration = formatResetLocalized(lang, meter);
    return duration ? t(lang, platform2 === "kimi" ? "quick.expire" : "gpt.resetIn", { duration }) : "";
  }
  function readingBadge(platform2, lang, meter) {
    const source = meter.imageLimit ? lang === "zh-CN" ? "助手回复" : "Assistant reply" : formatSourceLabelLocalized(lang, meter.source);
    const confidence = meter.imageLimit ? "" : formatConfidenceLabelLocalized(lang, meter.confidence);
    const age = meter.observedAt ? formatAgeLocalized(lang, meter.observedAt) : "";
    const lifetime = meter.workspace ? CHATGPT_SUBSCRIPTION_REFRESH_MS : STALE_METER_MS;
    const stale = (platform2 === "chatgpt" || platform2 === "muse") && meter.observedAt && Date.now() - meter.observedAt > lifetime;
    return [source, confidence, age, stale && t(lang, "quick.stale")].filter(Boolean).join(" · ");
  }
  function alertLabel(lang, meter) {
    const alert = meterAlert(meter);
    if (!alert) return "";
    if (meter.quotaState === "blocked") return t(lang, "quick.restricted");
    return t(lang, alert === "empty" ? "quick.emptyFlag" : "quick.lowFlag");
  }
  function assetUrl(name) {
    const path = `assets/little-chihiro/${name}`;
    if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
      return chrome.runtime.getURL(path);
    }
    return path;
  }
  function decorativeAsset(name, className) {
    const image2 = document.createElement("img");
    image2.className = className;
    image2.src = assetUrl(name);
    image2.alt = "";
    image2.decoding = "async";
    image2.draggable = false;
    image2.setAttribute("aria-hidden", "true");
    return image2;
  }
  function titleNode(className, label, assetName) {
    const title = el("div", className);
    title.append(
      decorativeAsset(assetName, "title-icon"),
      textEl("span", "title-text", label)
    );
    return title;
  }
  function panelCorners(className) {
    const frame = el("div", className);
    frame.append(
      decorativeAsset("corner-top-left.png", "corner corner-top-left"),
      decorativeAsset("corner-top-right.png", "corner corner-top-right"),
      decorativeAsset("corner-bottom-left.png", "corner corner-bottom-left"),
      decorativeAsset("corner-bottom-right.png", "corner corner-bottom-right")
    );
    frame.setAttribute("aria-hidden", "true");
    return frame;
  }
  function cardCorners() {
    const frame = el("div", "card-corners");
    frame.append(
      decorativeAsset("corner-top-left.png", "card-corner card-corner-top-left"),
      decorativeAsset("corner-bottom-right.png", "card-corner card-corner-bottom-right")
    );
    frame.setAttribute("aria-hidden", "true");
    return frame;
  }
  function vineDivider() {
    const divider = el("div", "vine-divider");
    divider.append(decorativeAsset("divider-vine.png", "vine-divider-image"));
    divider.setAttribute("aria-hidden", "true");
    return divider;
  }
  function platformTitleAsset(platform2) {
    if (platform2 === "chatgpt") {
      return "clover-medallion.png";
    }
    if (platform2 === "claude") {
      return "leaf-emblem.png";
    }
    if (platform2 === "kimi") {
      return "leaf-emblem.png";
    }
    if (platform2 === "gemini") {
      return "gem-square.png";
    }
    if (platform2 === "perplexity") {
      return "gem-square.png";
    }
    return "leaf-small.png";
  }
  function el(tagName, className) {
    const element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    return element;
  }
  function textEl(tagName, className, text) {
    const element = el(tagName, className);
    element.textContent = text;
    return element;
  }
  function node(tagName, className, children) {
    const element = el(tagName, className);
    element.append(...children);
    return element;
  }
  const paths = {
    pin: "M12 2.8 14.9 9 21.8 9.9 16.8 14.6 18 21.3 12 18 6 21.3 7.2 14.6 2.2 9.9 9.1 9Z",
    fold: "M5.5 9 12 15.5 18.5 9",
    refresh: "M19.5 10A7.8 7.8 0 1 0 18 17M19.5 4.2V10H14",
    close: "M6 6 18 18M18 6 6 18",
    settings: "M9.8 3 9 5.5 6.8 6.8 4.4 6.3 2.4 9.7 4.1 11.5V13L2.5 14.7 4.5 18 6.9 17.6 9.2 19 10 21H14L14.9 18.9 17 17.6 19.5 18 21.5 14.6 19.9 12.9V11.1L21.5 9.5 19.5 6.1 17 6.7 15 5.5 14.1 3ZM15.2 12A3.2 3.2 0 1 1 8.8 12 3.2 3.2 0 0 1 15.2 12",
    alert: "M12 7.7v5.2M12 16.4v.2M21.5 12A9.5 9.5 0 1 1 2.5 12 9.5 9.5 0 0 1 21.5 12"
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "glyph glyph-" + name);
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", paths[name]);
    svg.append(path);
    return svg;
  }
  function actionButton(action, label, className, group) {
    const button2 = el("button", className);
    button2.type = "button";
    button2.dataset.action = action;
    button2.dataset.nodeKey = "action:" + action;
    if (group) button2.dataset.group = group;
    button2.setAttribute("aria-label", label);
    button2.title = label;
    return button2;
  }
  function timedText(kind, meter, value, className = "") {
    const element = textEl("span", className, value);
    element.dataset.time = kind;
    element.dataset.meterKey = meter.key;
    return element;
  }
  function meterTop(meter, lang) {
    const top = el("span", "meter-top");
    if (meter.rawKind === "muse.topup") top.classList.add("meter-top-detail");
    if (meter.rawKind === "chatgpt.member_limit" || meter.rawKind === "credits") top.classList.add("credit-row");
    const label = textEl("span", "meter-label", formatMeterLabelLocalized(lang, meter));
    const value = readingValue(lang, meter);
    top.append(label, meter.rawKind === "chatgpt.subscription" ? timedText("subscription", meter, value, "meter-value") : textEl("span", "meter-value", value));
    return top;
  }
  function meterIdentity(element, meter, ctx) {
    element.dataset.nodeKey = "meter:" + rowId(meter);
    element.dataset.meter = meter.key;
    if (meterAlert(meter)) element.classList.add("plan-low");
    if (ctx.target === meter.key) element.classList.add("alert-target");
    if (meter.workspace || meter.rawKind === "chatgpt.subscription") element.classList.add("subscription-row");
  }
  const productOrder = [5, 4, 1, 2];
  function productIndex(meter) {
    const index = productOrder.indexOf(Number(meter.rawKind?.split(":").at(-1)));
    return index < 0 ? productOrder.length : index;
  }
  function contributionChart(products, bar, progress2, lang) {
    const colors = ["var(--rb-blue)", "var(--rb-blue-soft)", "#9fb9e8", "#c4d2ef", "var(--rb-mustard)"];
    const stack = el("div", "grok-stack-fill");
    const details = el("div", "grok-contribution-list");
    const sorted = [...products].sort((a, b) => productIndex(a) - productIndex(b));
    for (const [i, product] of sorted.entries()) {
      const label = formatMeterLabelLocalized(lang, product);
      const value = readingValue(lang, product);
      const color = colors[i % colors.length];
      const width = Math.min(100, Math.max(0, product.usedPercent ?? 0));
      if (width > 0) {
        const segment2 = el("span", "grok-stack-segment");
        segment2.style.width = width + "%";
        segment2.style.background = color;
        segment2.title = label + " " + value;
        stack.append(segment2);
      }
      const dot = el("span", "grok-contribution-dot");
      dot.style.background = color;
      details.append(node("span", "grok-contribution", [
        dot,
        textEl("span", "grok-contribution-label", label),
        textEl("span", "grok-contribution-value", value)
      ]));
    }
    if (!stack.childElementCount) {
      const segment2 = el("span", "grok-stack-segment");
      segment2.style.width = progress2 + "%";
      segment2.style.background = colors[0];
      stack.append(segment2);
    }
    bar.append(stack);
    return details;
  }
  function meterDetail(meter, ctx, products) {
    const detail = el("div", "meter-detail");
    detail.dataset.nodeKey = "detail";
    const progress2 = meterProgress(meter);
    if (progress2 !== null) {
      const bar = el("div", "bar");
      bar.style.setProperty("--meter-progress", progress2 + "%");
      bar.setAttribute("aria-hidden", "true");
      detail.append(bar);
      if (products) {
        bar.classList.add("grok-stack-bar");
        const chart = contributionChart(products, bar, progress2, ctx.lang);
        if (products.length) detail.append(chart);
      } else {
        const fill = el("div", "bar-fill");
        if (meter.remainingPercent != null) fill.classList.add("remaining-fill");
        fill.style.width = progress2 + "%";
        bar.append(fill);
      }
      bar.append(decorativeAsset("leaf-small.png", "progress-leaf"));
    }
    detail.append(node("div", "meter-bottom", [
      timedText("badge", meter, readingBadge(ctx.platform, ctx.lang, meter), "badge"),
      timedText("reset", meter, readingTime(ctx.platform, ctx.lang, meter), "reset-time")
    ]));
    return detail;
  }
  function workspaceInfo(meter, index, multiple, lang) {
    const info = el("div", "workspace-info");
    const name = meter.workspace?.kind === "personal" ? t(lang, "gpt.personal") : meter.workspace?.name || t(lang, "gpt.workspace") + (multiple ? " " + (index + 1) : "");
    const title = textEl("span", "workspace-name", name);
    title.title = name;
    title.dir = "auto";
    info.append(title);
    if (multiple && !index) info.append(textEl("span", "workspace-current", t(lang, "gpt.current")));
    return info;
  }
  function groupLabel(group, lang) {
    switch (group.id) {
      case "plan":
      case "subscription":
      case "other":
        return formatGptSectionLabelLocalized(lang, group.id);
      case "additional":
        return formatGptSectionLabelLocalized(lang, "windows");
      default:
        return formatMeterLabelLocalized(lang, group.meters[0]);
    }
  }
  function flag(parent, meter, ctx) {
    const label = alertLabel(ctx.lang, meter);
    if (label) parent.append(textEl("span", "reading-flag", label));
    if (ctx.previousKeys.has(meter.key)) {
      parent.append(textEl("span", "reading-flag previous-value", t(ctx.lang, "quick.previous")));
    }
  }
  function describeReading(toggle, group, reading) {
    reading.id = "summary-" + encodeURIComponent(group);
    toggle.setAttribute("aria-describedby", reading.id);
  }
  function groupBody(group, ctx) {
    const { lang, subscriptionsExpanded } = ctx;
    const body = el("div", "group-body");
    body.dataset.nodeKey = "group-body";
    const multiple = group.id === "subscription" && group.meters.length > 1;
    if (multiple) {
      const label = t(lang, subscriptionsExpanded ? "gpt.showCurrent" : "gpt.showAll");
      const toggle = actionButton("workspaces", label, "subscription-toggle");
      toggle.setAttribute("aria-expanded", String(subscriptionsExpanded));
      toggle.append(textEl("span", "", label), textEl("span", "workspace-count", t(lang, "gpt.spaceCount", { count: group.meters.length })));
      body.append(toggle);
    }
    for (const [index, meter] of group.meters.entries()) {
      if (multiple && index && !subscriptionsExpanded) break;
      const row = el("div", "meter");
      meterIdentity(row, meter, ctx);
      if (meter.workspace && (multiple || meter.workspace.kind === "workspace")) {
        row.append(workspaceInfo(meter, index, multiple, lang));
      }
      const top = meterTop(meter, lang);
      flag(top.querySelector(".meter-label"), meter, ctx);
      row.append(top, meterDetail(meter, ctx));
      body.append(row);
    }
    const plan = group.meters[0].chatGptPlan ?? ctx.subscriptionPlan;
    if (group.id === "plan" && plan && /^(Plus|Pro|Business)\b/.test(plan)) {
      body.append(textEl("div", "plan-note", t(lang, "gpt.sharedUsage")));
    }
    return body;
  }
  function meterCard(group, ctx) {
    const { id, meters, contributions } = group;
    const { lang, layout } = ctx;
    const first = meters[0];
    const pinned = layout.pinned.includes(id);
    const folded = layout.collapsed.includes(id) && ctx.peekGroup !== id;
    const grouped = id === "plan" || id === "subscription" && first.workspace?.kind === "workspace" || meters.length > 1 || id === "additional" || id === "other";
    const title = groupLabel(group, lang);
    const section = el("section", "meter-section" + (grouped ? " grouped" : " single"));
    section.dataset.nodeKey = "section:" + id;
    section.dataset.group = id;
    if (pinned) section.classList.add("pinned");
    if (folded) section.classList.add("folded");
    if (id === "plan") section.classList.add("plan-section");
    section.append(cardCorners());
    const pin = actionButton("pin", t(lang, pinned ? "action.unpin" : "action.pin", { label: title }), "pin", id);
    pin.setAttribute("aria-pressed", String(pinned));
    pin.append(icon("pin"));
    const toggle = actionButton("fold", t(lang, folded ? "action.unfold" : "action.fold", { label: title }), "fold", id);
    toggle.setAttribute("aria-expanded", String(!folded));
    const head = node("div", "group-head", [pin, toggle]);
    if (!grouped) {
      const row = el("div", "meter");
      meterIdentity(row, first, ctx);
      const top = meterTop(first, lang);
      if (folded && id === "subscription") {
        const value = top.querySelector(".meter-value");
        value.dataset.time = "short-subscription";
        value.textContent = compactSubscription(lang, first);
      }
      flag(top.querySelector(".meter-label"), first, ctx);
      describeReading(toggle, id, top);
      toggle.append(top, icon("fold"));
      row.append(head);
      if (!folded) row.append(meterDetail(first, ctx, contributions));
      section.append(row);
      return section;
    }
    const heading = node("span", "group-title", [textEl("span", "section-title-text", title)]);
    if (folded) {
      const important = meters.find((meter) => meterAlert(meter)) ?? first;
      if (id === "plan") {
        const values = el("span", "plan-summary");
        for (const meter of meters) {
          if (!isChatGptPlanWindow(meter)) continue;
          const value = textEl("span", meterAlert(meter) ? "summary-low" : "", formatPlanChipLocalized(lang, meter));
          flag(value, meter, ctx);
          values.append(value);
        }
        describeReading(toggle, id, values);
        heading.append(values);
      } else {
        const value = readingValue(lang, important);
        const summary = id === "subscription" ? timedText("short-subscription", important, compactSubscription(lang, important), "summary") : textEl("span", "summary", value);
        flag(summary, important, ctx);
        describeReading(toggle, id, summary);
        heading.append(summary);
      }
    }
    toggle.append(heading, icon("fold"));
    section.append(head);
    if (!folded) section.append(groupBody(group, ctx));
    return section;
  }
  const WIDGET_CSS = `
:host {
  all: initial;
  position: fixed;
  display: block;
  width: max-content;
  max-width: calc(100vw - 16px);
  z-index: 2147483000;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.35;
  direction: ltr;
  text-align: left;
  color-scheme: light;
  --rb-ink: #253244;
  --rb-ink-soft: #405063;
  --rb-blue: #25364d;
  --rb-blue-deep: #1d2b3f;
  --rb-blue-soft: #3f5874;
  --rb-blue-pale: #8fa8c4;
  --rb-paper: #fbf5eb;
  --rb-paper-soft: #f4ebdd;
  --rb-paper-warm: #fffaf1;
  --rb-brown: #70675d;
  --rb-brown-soft: #b7aa99;
  --rb-line: rgba(111, 101, 89, 0.38);
  --rb-line-strong: rgba(35, 50, 70, 0.72);
  --rb-mustard: #d4a644;
  --rb-mustard-deep: #b98225;
  --rb-red: #b85a4a;
  --rb-shadow: 0 18px 42px rgba(25, 34, 46, 0.24);
  --rb-soft-shadow: 0 9px 22px rgba(37, 45, 56, 0.16);
  --rb-inner: inset 0 0 0 1px rgba(255, 255, 255, 0.76);
  color: var(--rb-ink);
}
*, *::before, *::after { box-sizing: border-box; }
button, select { font: inherit; color: inherit; }
button {
  appearance: none; border: 0; padding: 0; margin: 0; background: transparent;
  text-align: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
button:focus-visible, select:focus-visible {
  outline: 2px solid var(--rb-blue-soft); outline-offset: 1px;
}
.glyph {
  flex: none; width: 16px; height: 16px; display: block; fill: none; stroke: currentColor;
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}

/* The artwork and the chip keep their own dimensions when the text changes. */
.collapsed,
.gpt-restore-chip {
  position: relative;
  display: grid;
  width: max-content;
  max-width: calc(100vw - 16px);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  transition: border-color .16s, box-shadow .16s;
  min-width: min(172px, calc(100vw - 16px));
  height: 44px;
  min-height: 44px;
  grid-template-columns: 78px 7px minmax(0, auto);
  gap: 3px;
  align-items: center;
  overflow: visible;
  border: 1.5px solid var(--rb-line-strong);
  border-radius: 999px;
  background:
    linear-gradient(90deg, var(--rb-blue) 0 46px, transparent 46px),
    linear-gradient(180deg, var(--rb-paper-warm), var(--rb-paper-soft));
  color: var(--rb-ink);
  box-shadow: var(--rb-soft-shadow), var(--rb-inner);
  padding: 0 7px 0 6px;
}

.collapsed::before,
.gpt-restore-chip::before {
  content: "";
  position: absolute;
  top: 5px;
  bottom: 5px;
  left: 5px;
  width: 36px;
  border-radius: 999px 7px 7px 999px;
  background: linear-gradient(145deg, #344963, var(--rb-blue-deep));
  box-shadow:
    inset 0 0 0 1px rgba(255, 249, 237, 0.28),
    inset -8px 0 14px rgba(8, 17, 30, 0.18);
  pointer-events: none;
}

.collapsed::after,
.gpt-restore-chip::after {
  content: "";
  position: absolute;
  top: 8px;
  left: 11px;
  z-index: 1;
  width: 30px;
  height: 28px;
  border-radius: 999px;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpolygon fill='%23fffaf1' points='8,0 10.3,5.3 16,6 11.7,9.8 12.9,16 8,12.8 3.1,16 4.3,9.8 0,6 5.7,5.3'/%3E%3C/svg%3E") 3px 18px / 9px 9px no-repeat,
    radial-gradient(circle at 8px 7px, var(--rb-paper-warm) 0 4px, transparent 5px),
    radial-gradient(circle at 19px 20px, var(--rb-mustard) 0 3px, transparent 4px),
    radial-gradient(circle at 27px 8px, #c5cbd0 0 3px, transparent 4px);
  pointer-events: none;
}

.collapsed:hover,
.gpt-restore-chip:hover {
  border-color: rgba(35, 50, 70, 0.86);
  background:
    linear-gradient(90deg, #2d405a 0 46px, transparent 46px),
    linear-gradient(180deg, #fffdf7, #f1e9db);
  box-shadow: 0 9px 24px #25364d38, var(--rb-inner);
}

.chip-icon {
  position: absolute;
  top: 50%;
  left: 32px;
  z-index: 2;
  width: 14px;
  height: 14px;
  opacity: 0;
  transform: translateY(-50%);
  filter: drop-shadow(0 1px 2px rgba(10, 18, 30, 0.34));
}

.status-dot {
  border-radius: 50%;
  background: #959da4;
  position: relative;
  z-index: 3;
  grid-column: 2;
  justify-self: center;
  width: 7px;
  height: 7px;
  box-shadow: 0 0 0 1.5px rgba(255, 250, 241, 0.88);
}

.status-ok {
  background: var(--rb-blue-soft);
}

.status-partial {
  background: var(--rb-mustard);
}

.status-error {
  background: var(--rb-red);
}

.collapsed-main {
  position: relative;
  z-index: 2;
  display: grid;
  grid-column: 3;
  grid-template-columns: max-content 1px minmax(0, 1fr);
  column-gap: 4px;
  align-items: center;
  min-width: 0;
  padding-left: 0;
}

.collapsed-main::before {
  content: "";
  grid-column: 2;
  grid-row: 1;
  position: relative;
  z-index: 3;
  width: 1px;
  height: 22px;
  background: rgba(125, 114, 99, 0.34);
}

.platform {
  grid-column: 1;
  grid-row: 1;
  min-width: 0;
  color: var(--rb-ink-soft);
  overflow: hidden;
  font-size: 10px;
  font-weight: 760;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.primary {
  grid-column: 3;
  grid-row: 1;
  position: relative;
  z-index: 4;
  color: var(--rb-ink);
  font-size: 11px;
  font-weight: 780;
  line-height: 1;
  padding-left: 5px;
  background: linear-gradient(90deg, rgba(255, 250, 241, 0.08), var(--rb-paper-warm) 7px);
  text-align: right;
}

.capsule-mascot {
  position: absolute;
  left: 72px;
  bottom: -22px;
  z-index: 5;
  width: 166px;
  height: auto;
  aspect-ratio: 1;
  max-height: calc(100dvh - 16px);
  max-width: none;
  object-fit: contain;
  object-position: center bottom;
  pointer-events: none;
  transform: translateX(-50%);
  filter: drop-shadow(0 6px 9px rgba(24, 33, 44, 0.24));
}

.dragging button { cursor: grabbing; }
.primary {
  display: grid; gap: 3px; min-width: 0; white-space: nowrap;
  font-variant-numeric: tabular-nums; padding-left: 0; border-radius: 4px;
}
.primary > span { max-width: 140px; overflow: hidden; text-overflow: ellipsis; border-radius: 3px; }
.primary .pending { color: var(--rb-brown); }
.has-plan .primary { min-width: 48px; }
.plan-left { display: block; margin-top: 4px; font-weight: 600; }
.primary .plan-low, .plan-low .meter-value, .summary-low { color: #a34232; }
[aria-busy=true] .status-dot { animation: pulse 1s ease-in-out infinite alternate; }

@media (max-width: 480px) {
  .collapsed, .gpt-restore-chip {
    min-width: min(160px, calc(100vw - 16px)); height: 42px; min-height: 42px;
    grid-template-columns: 72px 7px minmax(0, auto); padding: 0 6px 0 5px;
    background:
      linear-gradient(90deg, var(--rb-blue) 0 42px, transparent 42px),
      linear-gradient(180deg, var(--rb-paper-warm), var(--rb-paper-soft));
  }

  .collapsed::before,
  .gpt-restore-chip::before {
    width: 32px;
  }

  .collapsed::after,
  .gpt-restore-chip::after {
    left: 10px;
    transform: scale(0.76);
    transform-origin: left center;
  }

  .collapsed:hover,
  .gpt-restore-chip:hover {
    background:
      linear-gradient(90deg, #2d405a 0 42px, transparent 42px),
      linear-gradient(180deg, #fffdf7, #f1e9db);
  }

  .collapsed-main {
    column-gap: 3px;
  }

  .collapsed-main::before {
    height: 20px;
  }
  .platform { font-size: 9px; }
  .primary { font-size: 10px; }
  .capsule-mascot { left: 66px; bottom: -20px; width: 154px; }
}

.panel,
.gpt-panel,
.settings-popover,
.quick-note {
  border: 1px solid var(--rb-line);
  background:
    linear-gradient(180deg, rgba(255, 252, 246, 0.98), rgba(246, 238, 225, 0.96)),
    repeating-linear-gradient(90deg, rgba(63, 88, 116, 0.03) 0 1px, transparent 1px 28px);
  color: var(--rb-ink);
  box-shadow: var(--rb-shadow), var(--rb-inner);
}
.quick-note {
  position: absolute; width: max-content; min-width: min(230px, calc(100vw - 16px));
  max-width: min(308px, calc(100vw - 16px)); font-size: 12px; font-variant-numeric: tabular-nums;
  background-color: var(--rb-paper-warm); border-radius: 13px; box-shadow: var(--rb-soft-shadow), var(--rb-inner);
  animation: appear .16s ease-out;
}
.quick-note::before {
  content: ""; position: absolute; pointer-events: none;
  width: 12px; height: 12px; border: solid var(--rb-line); border-width: 1px 1px 0 0;
  background: var(--rb-paper); transform: rotate(var(--rotation));
}
.quick-note[data-side=left]::before { --rotation: 45deg; right: -7px; top: calc(var(--tail) - 6px); }
.quick-note[data-side=right]::before { --rotation: -135deg; left: -7px; top: calc(var(--tail) - 6px); }
.quick-note[data-side=top]::before { --rotation: 135deg; bottom: -7px; left: calc(var(--tail) - 6px); }
.quick-note[data-side=bottom]::before { --rotation: -45deg; top: -7px; left: calc(var(--tail) - 6px); }
.quick-inner {
  padding: 11px 14px 8px; overflow: auto; scrollbar-width: thin; overscroll-behavior: contain;
  border-radius: inherit;
}
.quick-heading {
  display: flex; align-items: center; gap: 6px; margin-bottom: 5px;
  color: var(--rb-blue); font-weight: 760; font-size: 13px;
}
.quick-heading::after, .grouped:not(.folded) .group-title::after {
  content: ""; flex: 1; height: 1px;
  background: linear-gradient(90deg, #bd944b99, #bd944b08);
}
.section-title-icon { width: 14px; height: 14px; }
.quick-row {
  display: grid; grid-template-columns: 1fr auto minmax(93px, auto); gap: 3px 12px;
  align-items: baseline; padding: 6px 0; overflow-wrap: anywhere;
}
.quick-row + .quick-row { border-top: 1px solid #70675d2b; }
.quick-label small { display: block; color: var(--rb-brown); font-size: 10px; }
.quick-value { font-weight: 760; }
.quick-value, .quick-time { text-align: right; }
.quick-time, .quick-status { color: #655d54; }
.quick-general { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; }
.quick-general .quick-time { grid-column: 1 / -1; font-size: 11px; }
.quick-time:empty { display: none; }
.quick-balance .quick-value { grid-column: 1 / -1; text-align: left; }
.quick-status { padding: 5px 0; }

/* A fixed header and footer frame the one scrollable reading area. */
.panel, .gpt-panel, .settings-popover {
  position: relative; display: flex; flex-direction: column; max-height: calc(100dvh - 16px);
  width: min(364px, calc(100vw - 16px)); border-radius: 18px; overflow: hidden;
  background-color: var(--rb-paper); animation: open-sheet .18s cubic-bezier(.22,.8,.3,1);
}
[data-edge=left] .panel, [data-edge=left] .gpt-panel { transform-origin: left top; }
[data-edge=right] .panel, [data-edge=right] .gpt-panel { transform-origin: right top; }
[data-edge=bottom] .panel, [data-edge=bottom] .gpt-panel { transform-origin: center bottom; }
[data-edge=top] .panel, [data-edge=top] .gpt-panel { transform-origin: center top; }
.gpt-panel { width: min(390px, calc(100vw - 16px)); }
.panel, .gpt-panel { padding-bottom: 20px; }
.panel::before,
.gpt-panel::before,
.settings-popover::before {
  content: "";
  display: block;
  height: 4px; flex: none;
  background: linear-gradient(90deg, transparent, rgba(143, 168, 196, 0.7), rgba(212, 166, 68, 0.78), rgba(143, 168, 196, 0.7), transparent);
}

.panel::after,
.gpt-panel::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 20px;
  border-top: 1px solid rgba(255, 250, 241, 0.24);
  background:
    radial-gradient(circle at 22px 50%, var(--rb-mustard) 0 5px, transparent 6px),
    radial-gradient(circle at 46px 50%, #f0d78a 0 4px, transparent 5px),
    radial-gradient(circle at 70px 50%, var(--rb-blue-pale) 0 4px, transparent 5px),
    linear-gradient(180deg, var(--rb-blue), var(--rb-blue-deep));
  pointer-events: none;
  z-index: 0;
}
.panel-corners,
.card-corners {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}

.corner {
  position: absolute;
  width: 34px;
  height: 34px;
  opacity: 0.48;
}

.compact-corners .corner {
  width: 26px;
  height: 26px;
  opacity: 0.34;
}

.corner-top-left {
  top: 3px;
  left: 3px;
}

.corner-top-right {
  top: 3px;
  right: 3px;
}

.corner-bottom-left {
  bottom: 21px;
  left: 3px;
}

.corner-bottom-right {
  right: 3px;
  bottom: 21px;
}
.header, .meta, .model-meta, .vine-divider, .settings-header { flex: none; position: relative; }
.header, .meta, .settings-header, .settings-line, .layout-warning {
  display: flex; align-items: center; justify-content: space-between; gap: 7px;
}

.header {
  min-height: 52px;
  padding: 10px 12px 9px;
  border-bottom: 1px solid rgba(112, 103, 93, 0.22);
  background:
    linear-gradient(180deg, rgba(255, 250, 241, 0.9), rgba(244, 235, 221, 0.72)),
    linear-gradient(90deg, rgba(63, 88, 116, 0.12), transparent 52%, rgba(212, 166, 68, 0.12));
}

.header::after {
  content: "";
  position: absolute;
  right: 14px;
  bottom: -1px;
  left: 14px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(112, 103, 93, 0.58), rgba(212, 166, 68, 0.56), transparent);
}
.title, .settings-title, .layout-heading {
  display: flex; align-items: center; gap: 7px; min-width: 0; font-weight: 780; font-size: 16px;
  letter-spacing: 0; text-shadow: 0 1px 0 #ffffffdc;
}
.title-text { min-width: 0; overflow-wrap: anywhere; }
.gpt-title { font-size: 18px; }
.title-icon,
.section-title-icon,
.inline-icon,
.section-badge,
.progress-leaf,
.chip-icon,
.vine-divider-image,
.corner,
.card-corner {
  display: block;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}

.title-icon {
  width: 22px;
  height: 22px;
  flex: 0 0 22px;
  filter: drop-shadow(0 2px 4px rgba(31, 43, 59, 0.18));
}

.gpt-title .title-icon {
  width: 25px;
  height: 25px;
  flex-basis: 25px;
}

.settings-title .title-icon {
  width: 20px;
  height: 20px;
  flex-basis: 20px;
}
.gpt-header-right, .actions, .gpt-alerts {
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
}
.gpt-alerts {
  gap: 4px; white-space: nowrap; padding: 5px 8px; border-radius: 18px; font-size: 11px;
  color: #923b2c; border: 1px solid #b451352e; background: #f8eae0; font-weight: 650;
}
.gpt-alerts:hover { border-color: #af5c44; background: #fff1e5; }
.gpt-alerts .glyph { width: 13px; height: 13px; }
.alert-count { display: none; }
.icon-button, .settings-button {
  display: grid; place-items: center; flex: none; border-radius: 10px;
  border: 1px solid rgba(112, 103, 93, 0.35);
  background: linear-gradient(145deg, #fffaf1, #efe6d7eb);
  color: var(--rb-blue); box-shadow: 0 2px 7px #26303e18, var(--rb-inner);
  transition: transform .15s, border-color .15s;
}
.icon-button { width: 32px; height: 32px; }
.icon-button:hover, .settings-button:hover {
  border-color: #3f58749e; background: linear-gradient(145deg, #fffdf7, #e9edf1); transform: translateY(-1px);
}
.icon-button:active, .settings-button:active { transform: none; box-shadow: inset 0 2px 5px #263e5026; }
.icon-button[aria-disabled=true] { opacity: .62; cursor: wait; transform: none; }
.icon-button[aria-busy=true] .glyph { animation: spin 1.2s linear infinite; }
.meta,
.gpt-panel > .meta,
.model-meta {
  border-color: rgba(112, 103, 93, 0.2);
  background: rgba(255, 250, 241, 0.58);
}

.meta {
  padding: 8px 12px;
  font-size: 11px;
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.inline-icon {
  width: 12px;
  height: 12px;
  flex: 0 0 12px;
}

.vine-divider {
  height: 16px;
  margin: 0 12px 2px;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.panel .vine-divider {
  height: 12px;
  margin-inline: 10px;
}

.vine-divider-image {
  width: 100%;
  height: 100%;
  opacity: 0.68;
}
.meta, .model-meta {
  gap: 4px 8px; flex-wrap: wrap; font-size: 11.5px; line-height: 1.3; font-variant-numeric: tabular-nums;
  border-bottom: 1px solid #70675d2b; color: #675f55; padding: 8px 13px;
}
.model-meta { display: flex; }
.model-label { font-weight: 700; }
.model-value { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; flex: 1; text-align: right; }
.vine-divider { height: 13px; margin: 0 14px; }
.vine-divider-image { min-height: 0; max-height: 13px; width: 100%; }
.content, .settings-content {
  position: relative; overscroll-behavior: contain; min-height: 0; overflow-y: auto; overflow-x: hidden;
  scrollbar-width: thin; scrollbar-color: #3f58744f transparent;
}
.content {
  padding: 0 10px 12px; max-height: 505px; overflow-anchor: none;
  background: radial-gradient(ellipse at 50% 0%, #8fa8c422, transparent 42%);
}
.empty, .error, .layout-warning { color: #645e54; padding: 15px 8px; font-size: 12px; }
.error, .layout-warning {
  padding: 8px 10px; margin: 2px 0 6px; background: #fff3e6; border: 1px solid #e4c9ae;
  color: #934231; border-radius: 9px;
}
.meter-section {
  position: relative;
  margin-top: 8px;
  padding: 6px 9px;
  border: 1px solid rgba(112, 103, 93, 0.28);
  border-radius: 12px;
  background:
    linear-gradient(180deg, rgba(255, 253, 247, 0.92), rgba(247, 239, 225, 0.82)),
    radial-gradient(circle at 100% 0%, rgba(143, 168, 196, 0.16), transparent 32%);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.62), 0 7px 16px rgba(37, 45, 56, 0.08);
  overflow: hidden;
}

.meter-section::before {
  content: "";
  position: absolute;
  inset: 5px;
  border: 1px solid rgba(112, 103, 93, 0.12);
  border-radius: 8px;
  pointer-events: none;
  z-index: 0;
}
.card-corners {
  opacity: 0.34;
}

.card-corner {
  position: absolute;
  width: 18px;
  height: 18px;
  opacity: 0.48;
}

.card-corner-top-left {
  top: 3px;
  left: 3px;
}

.card-corner-bottom-right {
  display: none;
}
.meter-section:first-child { margin-top: 1px; }
.meter-section.pinned { border-color: #bd8f3d8c; }
.meter-section.pinned::before { border-color: #d3a34940; }
/* Adjacent individual limits share one double-rule paper border. */
.single:has(+ .single) {
  margin-bottom: 0; border-bottom-width: 0; border-radius: 12px 12px 0 0;
  background: #fffcf5;
}
.single:has(+ .single)::before { bottom: 0; border-bottom-width: 0; border-radius: 8px 8px 0 0; }
.single + .single {
  margin-top: 0; border-top-width: 0; border-radius: 0 0 12px 12px;
  box-shadow: inset 1px 0 #ffffffa6, inset -1px 0 #ffffffa6;
}
.single + .single::before { top: 0; border-top-width: 0; border-radius: 0 0 8px 8px; }
.single + .single:has(+ .single), .single + .single:has(+ .single)::before { border-radius: 0; }
.single + .single::after {
  content: ""; position: absolute; height: 1px; left: 13px; right: 13px; top: 0;
  background: linear-gradient(90deg, #70675d22, #70675d49, #70675d22);
}
.single + .single .card-corners { display: none; }
.group-head, .fold, .group-title, .meter-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.group-head { position: relative; gap: 2px; min-height: 34px; }
.fold { flex: 1; min-height: 32px; padding: 4px 3px; border-radius: 6px; font-weight: 700; }
.group-title, .meter-top { flex: 1; justify-content: space-between; gap: 5px 8px; }
.group-title { font-weight: 760; }
.pin {
  flex: none; width: 28px; height: 30px; display: grid; place-items: center; border-radius: 8px;
  color: #7a7063;
}
.pin .glyph { width: 15px; height: 15px; transition: transform .16s; stroke-width: 1.55; }
.pin:hover, .pin[aria-pressed=true] { color: #a36a16; }
.pin[aria-pressed=true] .glyph { fill: #dca739; }
.pin:hover .glyph { transform: scale(1.15); }
.fold:hover, .pin:hover, .toggle-option:hover, .subscription-toggle:hover { background-color: #8fa8c41c; }
.glyph-fold { color: #71665a; width: 14px; transition: transform .18s; }
.fold[aria-expanded=true] .glyph-fold { transform: rotate(180deg); }
.meter-top { align-items: baseline; }
.meter { position: relative; min-width: 0; border-radius: 8px; }
.group-body { padding: 0 5px; }
.group-body .meter { border-top: 1px solid #70675d2b; border-radius: 0; padding: 8px 0; }
.group-body .meter-top { padding-inline: 1px; }
.single .meter-detail { padding: 0 7px 6px; }
.single .meter-detail .bar { margin-top: 2px; }
.meter-label, .meter-value, .section-title-text, .summary { min-width: 0; overflow-wrap: anywhere; }
.meter-label { flex: 1 1 auto; font-weight: 680; line-height: 1.45; }
.meter-value, .summary {
  text-align: right; color: var(--rb-blue); font-weight: 760; font-variant-numeric: tabular-nums;
  max-width: 100%; flex: none; border-radius: 3px;
}
.plan-section .meter-value { font-size: 16px; }
.credit-row, .subscription-row .meter-top, .folded .group-title { flex-wrap: wrap; gap: 3px 6px; }
.credit-row .meter-value, .subscription-row .meter-value { text-align: left; }
.meter-top-detail { flex-direction: column; align-items: flex-start; gap: 2px; }
.meter-top-detail .meter-value { text-align: left; font-size: 12px; font-weight: 600; }
.reading-flag {
  display: inline-flex; align-items: center; border-radius: 5px; padding: 1px 5px; margin-left: 5px;
  color: #993b2b; background: #f8e6dc; font-size: 10.5px; font-weight: 650; white-space: nowrap;
}
.previous-value { color: #735123; background: #f1e6cf; }
.plan-summary { display: flex; flex-wrap: wrap; gap: 3px 12px; font-variant-numeric: tabular-nums; font-size: 12px; }
.plan-note { margin: 2px 0 6px; color: var(--rb-ink-soft); font-size: 11.5px; line-height: 1.5; }
.meter-bottom {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px;
  margin-top: 6px; color: #6e6356; line-height: 1.45; font-size: 11.5px;
}
.bar, .bar-fill { border-radius: 999px; }
.bar-fill { height: 100%; transition: width .3s ease-out; }
.progress-leaf { transition: left .3s ease-out; }
.bar {
  position: relative;
  height: 8px;
  margin-top: 8px;
  overflow: visible;
  border: 1px solid rgba(112, 103, 93, 0.2);
  background: linear-gradient(180deg, #e9dfd0, #f6eee2);
  box-shadow: inset 0 1px 2px rgba(54, 72, 94, 0.12);
}

.bar-fill {
  position: relative;
  background: linear-gradient(90deg, var(--rb-blue), var(--rb-blue-soft));
  box-shadow: 0 0 8px rgba(63, 88, 116, 0.24);
}

.bar-fill.remaining-fill {
  background: linear-gradient(90deg, var(--rb-blue-soft), var(--rb-mustard));
}

.bar-fill::after {
  content: none;
}

.progress-leaf {
  position: absolute;
  top: 50%;
  left: clamp(7px, var(--meter-progress), calc(100% - 7px));
  width: 14px;
  height: 14px;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 1px 2px rgba(31, 43, 59, 0.28));
  pointer-events: none;
}

.badge { padding: 1px 5px; border-radius: 99px; font-size: 11px; color: #46586b; background: #e6e6dc99; }
.badge::before { content: "•"; padding-right: 4px; color: var(--rb-blue-soft); }
.reset-time { font-variant-numeric: tabular-nums; }

.grok-stack-fill {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
}

.grok-stack-segment {
  display: block;
  height: 100%;
}

.grok-contribution-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 10px;
  margin-top: 8px;
  color: var(--rb-brown);
  font-size: 11px;
}

.grok-contribution {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.grok-contribution-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  box-shadow: 0 0 0 1px color-mix(in srgb, Canvas 35%, transparent);
}

.grok-contribution-value {
  color: var(--rb-ink);
  font-weight: 700;
}

.grok-stack-segment { transition: width .3s; }
.subscription-toggle {
  display: flex; width: 100%; justify-content: space-between; align-items: center; border-radius: 6px;
  padding: 5px 2px; color: var(--rb-ink-soft); font-size: 12px;
}
.workspace-count, .workspace-info { display: flex; align-items: center; gap: 7px; font-size: 12px; }
.workspace-count { order: 1; color: var(--rb-blue); font-weight: 650; }
.workspace-count::after {
  content: ""; width: 6px; height: 6px; margin: 0 3px 3px 0;
  border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg);
}
.subscription-toggle[aria-expanded="true"] .workspace-count::after { transform: rotate(225deg); margin-bottom: -3px; }
.workspace-info { margin-bottom: 4px; color: var(--rb-ink-soft); }
.workspace-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.workspace-current {
  flex: none; color: var(--rb-blue); font-size: 11px; font-weight: 650; padding: 1px 6px;
  border-radius: 10px; background: rgba(143, 168, 196, .18);
}

.settings-popover { position: fixed; z-index: 2; width: min(342px, calc(100vw - 16px)); }
.settings-header { padding: 10px 14px; border-bottom: 1px solid #70675d31; }
.settings-content { padding: 5px 15px 12px; }
.settings-line { min-height: 42px; width: 100%; padding: 4px; }
.settings-label { font-weight: 660; font-size: 13px; }
.settings-input {
  min-width: 0; max-width: 70%; height: 32px; padding: 0 8px;
  border: 1px solid #c7bcad; border-radius: 8px; background: #fffbf3; font-size: 12px;
}
.layout-box {
  border-radius: 12px; margin: 9px 0; padding: 13px; border: 1px solid #daccb8;
  background: linear-gradient(155deg,#fffdf8,#f4ead9); box-shadow: var(--rb-inner);
}
.layout-heading { font-size: 14px; }
.layout-heading .glyph { fill: #dba73e; color: #a56b13; }
.settings-help { margin: 5px 0; color: var(--rb-brown); font-size: 12px; line-height: 1.5; }
.layout-count { margin-top: 12px; font-weight: 660; color: var(--rb-blue-soft); }
.settings-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.settings-button, .text-button { padding: 5px 8px; font-size: 12px; font-weight: 640; border-radius: 7px; }
.text-button { color: #805119; }
.text-button:hover { text-decoration: underline; }
.toggle-option { border-radius: 6px; }
.toggle-track {
  position: relative; border-radius: 15px; height: 20px; width: 35px;
  box-shadow: inset 0 1px 2px #0002; background: #b3aba0; transition: background-color .18s;
}
.toggle-track::before {
  content: ""; position: absolute; top: 3px; left: 3px;
  width: 14px; height: 14px; border-radius: 50%; background: #fffaf2;
  box-shadow: 0 1px 3px #0003; transition: transform .18s;
}
[aria-checked=true] .toggle-track { background: var(--rb-blue); }
[aria-checked=true] .toggle-track::before { transform: translateX(15px); background: #f2d894; }

@media (max-width: 400px) {
  .gpt-title, .title { font-size: 15px; }
  .gpt-title .title-icon, .title-icon { width: 19px; height: 19px; flex-basis: 19px; }
  .header { padding: 8px 9px; }
  .gpt-header-right, .actions { gap: 4px; }
  .gpt-alerts { padding: 5px 6px; }
  .alert-label { display: none; }
  .alert-count { display: inline; }
  .meta { font-size: 11px; padding: 7px 9px; }
  .meter-section { padding-inline: 7px; }
  .meter-top { flex-wrap: wrap; gap: 2px 5px; }
  .meter-top:not(.meter-top-detail) .meter-label { flex: 1 1 68px; }
  .plan-section .meter-value { font-size: 14px; }
  .content { padding-inline: 7px; }
  .badge, .meter-bottom { font-size: 11px; }
}
@media (max-height: 430px) {
  .header { padding-block: 5px; min-height: 42px; }
  .meta { padding-block: 4px; }
  .vine-divider { display: none; }
  .panel, .gpt-panel { padding-bottom: 8px; }
  .panel::after, .gpt-panel::after { height: 8px; }
  .settings-header { padding-block: 6px; }
}
@media (max-height: 230px) {
  .meta, .model-meta { display: none; }
}
@keyframes open-sheet { from { opacity: .6; transform: scale(.98); } to { opacity: 1; transform: none; } }
@keyframes appear { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
@keyframes pulse { to { opacity: .4; } }
@keyframes spin { to { transform: rotate(360deg); } }
.motion-off *, .motion-off *::before, .motion-off *::after { animation: none !important; transition: none !important; }
.motion-off button:hover, .motion-off .pin:hover .glyph { transform: none; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  button:hover { transform: none !important; }
}
`;
  const COMPANION_KEY = "aiUsage:companion:v1";
  const COMPANION_MESSAGE = "AI_USAGE_COMPANION";
  const milestones = [
    { id: "five", points: 3 },
    { id: "hide", points: 8 },
    { id: "letter", points: 16 },
    { id: "pet", points: 30 },
    { id: "hug", points: 50 }
  ];
  const isActivity = (v) => v === "quiet" || v === "normal" || v === "lively";
  const count = (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const record = (v) => !!v && typeof v === "object";
  const validStep = (v) => record(v) && typeof v.id === "string" && /^[a-z0-9-]{1,64}$/.test(v.id) && (v.level === "ok" || v.level === "low" || v.level === "empty") && count(v.at) > 0 && count(v.previousAt) > 0 && Number(v.previousAt) <= Number(v.at);
  function localDay(now) {
    const d = new Date(now);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }
  function companionState(value) {
    const v = record(value) ? value : {};
    const points = count(v.points);
    const saved = Array.isArray(v.unlocked) ? v.unlocked : [];
    return {
      revision: count(v.revision),
      activity: isActivity(v.activity) ? v.activity : "lively",
      motion: v.motion !== false,
      speech: v.speech !== false,
      points,
      days: count(v.days),
      day: typeof v.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? v.day : "",
      open: v.open === true,
      touch: v.touch === true,
      lastChat: count(v.lastChat),
      unlocked: milestones.filter((m) => m.points <= points || saved.includes(m.id)).map((m) => m.id)
    };
  }
  function chatInterval(activity) {
    return activity === "quiet" ? Infinity : (activity === "normal" ? 30 : 10) * 6e4;
  }
  function companionQueue(read, save, clock = Date.now) {
    let tail = Promise.resolve();
    async function handle(cmd, now) {
      const value = await read();
      const state = companionState(value);
      const result = { state };
      const receipts = [];
      if (record(value) && Array.isArray(value.receipts)) {
        for (const entry of value.receipts.slice(-128)) {
          if (!record(entry) || !validStep({ ...entry, previousAt: entry.at })) continue;
          if (count(entry.at) > now - 864e5) {
            receipts.push({ id: String(entry.id), at: count(entry.at), level: entry.level });
          }
        }
      }
      switch (cmd.type) {
        case "read":
          return result;
        case "motion":
        case "speech":
        case "activity":
          if (state[cmd.type] === cmd.value) return result;
          if (cmd.type === "activity") state.activity = cmd.value;
          else state[cmd.type] = cmd.value;
          break;
        case "earn": {
          const day = localDay(now);
          if (day < state.day || day === state.day && state[cmd.event]) return result;
          if (day !== state.day) {
            state.day = day;
            state.days++;
            state.open = state.touch = false;
          }
          state[cmd.event] = true;
          state.points++;
          result.granted = true;
          const unlock = milestones.find((m) => m.points === state.points && !state.unlocked.includes(m.id));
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
            if (at > now + 6e4 || at < now - 864e5) continue;
            const last = receipts.findIndex((r) => r.id === id);
            if (last >= 0) {
              const r = receipts[last];
              if (r.at >= at || r.level === level && previousAt <= r.at) continue;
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
    return (command) => {
      const now = clock();
      const result = tail.then(() => handle(command, now));
      tail = result.then(() => void 0, () => void 0);
      return result;
    };
  }
  function memoryCompanionStore(initial, clock = Date.now) {
    let current = initial;
    const listeners = /* @__PURE__ */ new Set();
    const send = companionQueue(async () => current, async (next) => {
      current = next;
      listeners.forEach((receive) => receive(companionState(next)));
    }, clock);
    return { send, listen(receive) {
      listeners.add(receive);
      return () => listeners.delete(receive);
    } };
  }
  const extensionCompanionStore = {
    async send(command) {
      const reply = await chrome.runtime.sendMessage({ type: COMPANION_MESSAGE, command });
      if (!reply?.ok || !reply.result?.state) throw new Error("Companion storage unavailable");
      return reply.result;
    },
    listen(receive) {
      const change = (items, area) => {
        if (area === "local" && items[COMPANION_KEY]) receive(companionState(items[COMPANION_KEY].newValue));
      };
      chrome.storage.onChanged.addListener(change);
      return () => chrome.storage.onChanged.removeListener(change);
    }
  };
  const routines = {
    quiet: {
      signature: "peek",
      still: 1940,
      interval: Infinity,
      sequence: []
    },
    normal: {
      signature: "hum",
      still: 1550,
      interval: 17400,
      sequence: ["read", "swing", "bunny", "sleep", "stretch", "hum", "curious", "shy"]
    },
    lively: {
      signature: "greet",
      still: 1010,
      interval: 5200,
      sequence: ["butterfly", "blink", "sneeze", "greet", "bunny", "swing", "stargaze", "giggle"]
    }
  };
  const beats = [0.84, 1.14, 1, 1.32, 0.92];
  class IdleSequence {
    constructor(activity) {
      this.activity = activity;
      this.defer();
    }
    index = 0;
    remaining = 0;
    defer() {
      this.remaining = beats[this.index % beats.length] * routines[this.activity].interval;
    }
    advance(ms) {
      const { sequence } = routines[this.activity];
      if (!sequence.length) return null;
      this.remaining -= Math.max(0, ms);
      if (this.remaining > 0) return null;
      const action = sequence[this.index++ % sequence.length];
      this.defer();
      return action;
    }
  }
  const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
  const radians = (degrees) => degrees * Math.PI / 180;
  function ease(t2, start2, end) {
    const x = clamp((t2 - start2) / (end - start2));
    return x * x * (3 - 2 * x);
  }
  function hold(t2, start2, up, down, end) {
    return ease(t2, start2, up) - ease(t2, down, end);
  }
  function blink(t2, start2, length2 = 205) {
    return hold((t2 - start2) / length2, 0, 0.33, 0.46, 1);
  }
  function spring(t2, start2, period, decay) {
    const u = Math.max(0, t2 - start2);
    return Math.sin(u * 2 * Math.PI / period) * Math.exp(-u / decay);
  }
  function swing(p, t2, weight) {
    const a = Math.PI * t2 / 765;
    const b = Math.sin(a - 0.62);
    p.sway += 5.9 * Math.sin(a + 0.38) * weight;
    p.kneeL += (3.1 + 3.1 * Math.sin(a + 0.45)) * weight;
    p.kneeR += (3.1 - 3.1 * Math.sin(a - 0.09)) * weight;
    p.legL += (4.4 + 5.6 * Math.sin(a)) * weight;
    p.legR -= (4.4 - 5.6 * b) * weight;
    p.toeL += (6 * Math.sin(a - 0.57) - 1.5) * weight;
    p.toeR += (6 * Math.sin(a - 1.15) + 1.5) * weight;
    p.lean -= 0.95 * Math.sin(a - 0.35) * weight;
  }
  function shut(p, amount2) {
    p.lidL = p.lidR = Math.max(p.lidL, amount2);
  }
  const kaomojiDurations = {
    kitty: 3120,
    raspberry: 2510,
    dizzy: 3010,
    excited: 3040,
    seethe: 2890,
    puzzled: 2860,
    bawl: 3240,
    siesta: 3580
  };
  function isKaomoji(id) {
    return Object.hasOwn(kaomojiDurations, id);
  }
  const SYMBOL_CLOSED_AT = 0.39;
  function settleLids(p) {
    if (!p.kaomoji) return;
    const close = ease(p.kaomoji.eyes, 0, SYMBOL_CLOSED_AT);
    p.lidL = Math.max(p.lidL, close);
    if (p.kaomoji.id !== "raspberry") p.lidR = Math.max(p.lidR, close);
  }
  function emote(p, id, t2, activity) {
    const energy = activity === "quiet" ? 0.74 : activity === "lively" ? 1.14 : 1;
    const end = kaomojiDurations[id];
    const w = hold(t2, 0, 545, end - 782, end - 35);
    const frame = {
      id,
      time: t2,
      eyes: hold(t2, 210, 512, end - 795, end - 463),
      mouth: hold(t2, 300, 650, end - 754, end - 335),
      beat: 0
    };
    p.kaomoji = frame;
    switch (id) {
      case "kitty": {
        const left = hold(t2, 80, 554, 1120, 1660);
        const right = hold(t2, 1260, 1780, 2210, 2770);
        const twitch = spring(t2, 578, 412, 338) + spring(t2, 1665, 408, 385);
        frame.beat = (0.5 + 0.5 * Math.sin((t2 - 853) / 184)) * w;
        p.gazeX += 0.76 * (right - left);
        p.tilt += energy * (9.8 * left - 8.9 * right + 1.6 * twitch * w);
        p.lean += 1.9 * (left - right);
        p.nod += 3 * w - 6 * frame.beat;
        p.blush += 0.79 * w;
        p.earL += (23 * left + 15 * twitch) * w;
        p.earR -= (18 * right - 12 * twitch) * w;
        p.bunnyTilt += 6 * (left - right);
        p.sway -= 3.8 * (left - right);
        p.toeL -= 5.5 * w;
        p.toeR += 4.8 * w;
        break;
      }
      case "raspberry": {
        const wink = hold(t2, 200, 501, 1650, 1935);
        const hop = hold(t2, 248, 571, 726, 1140);
        frame.eyes = wink;
        frame.mouth = hold(t2, 260, 541, 1620, 1910);
        frame.beat = hold(t2, 489, 822, 1250, 1612);
        p.tilt -= (10.8 * w + 2.2 * spring(t2, 461, 536, 463) * w) * energy;
        p.lean -= 1.7 * w;
        p.nod += 3.4 * frame.beat - 6 * hop;
        p.playful = wink;
        p.sparkle += wink;
        p.smile += 0.75 * hold(t2, 56, 318, 1900, 2400);
        p.blush += 0.93 * w;
        p.earR -= 23 * spring(t2, 578, 462, 505) * w;
        p.kneeL += 5.4 * hop;
        p.sway += 5.2 * hop;
        p.legL += 9 * hold(t2, 372, 680, 865, 1330);
        p.toeL += 8 * hold(t2, 494, 771, 1e3, 1540);
        break;
      }
      case "dizzy": {
        const a = (t2 - 252) / 239;
        frame.beat = 0.5 + 0.5 * Math.sin(a * 2);
        p.tilt += 9.7 * Math.sin(a) * w * energy;
        p.lean += 2.1 * Math.sin(a - 0.41) * w;
        p.nod += (3.6 - 6.5 * Math.cos(a)) * w;
        p.gazeX -= 0.94 * Math.sin(a) * w;
        p.bunnyTilt -= 7.5 * Math.sin(a - 0.8) * w;
        p.earL += 16 * Math.sin(a - 0.64) * w;
        p.earR -= 14 * Math.sin(a - 1.4) * w;
        p.sway -= 4 * Math.sin(a - 0.84) * w;
        p.blush += 0.46 * w;
        break;
      }
      case "excited": {
        const bounce = (u) => hold(u, 280, 606, 694, 980) + 0.88 * hold(u, 966, 1250, 1302, 1570) + 0.7 * hold(u, 1588, 1802, 1870, 2180);
        frame.eyes = hold(t2, 117, 391, 2250, 2530);
        frame.beat = bounce(t2 - 65);
        p.nod -= (3 * w + 8.8 * bounce(t2)) * energy;
        p.breath += 3 * bounce(t2);
        p.tilt += (4.7 * Math.cos((t2 - 276) / 247) - 1.8) * w;
        p.earL += 22 * Math.sin((t2 - 530) / 102) * w;
        p.earR -= 23 * Math.sin((t2 - 627) / 102) * w;
        p.bunnyLift += 10 * bounce(t2 - 158);
        p.blush += 0.95 * w;
        p.smile += 0.79 * w;
        swing(p, t2 - 93, 0.93 * energy * w);
        break;
      }
      case "seethe": {
        const tense = hold(t2, 551, 963, 1510, 1830);
        const tap = hold(t2, 1180, 1405, 1450, 1640);
        frame.eyes = hold(t2, 127, 602, 2020, 2410);
        frame.beat = tense * (0.62 + 0.38 * Math.sin((t2 - 513) / 98));
        p.tilt += energy * (5.4 * w + 1.1 * tense * Math.sin(t2 / 41) - 4.1 * tap);
        p.nod += 4.8 * w - 5.9 * tap + 2.2 * tense * Math.sin(t2 / 58);
        p.lean += 1.5 * w;
        p.blush += 0.89 * tense;
        p.smile += 0.84 * w;
        p.legR -= 9.2 * tap;
        p.kneeR += 3.7 * tap;
        p.toeR -= 7.7 * hold(t2, 1280, 1480, 1570, 1860);
        p.bunnyEyes = hold(t2, 1105, 1280, 1680, 1970);
        p.earL -= 28 * spring(t2, 1434, 395, 438) * w;
        break;
      }
      case "puzzled": {
        const wait = hold(t2, 284, 663, 1330, 1820);
        const second = hold(t2, 1420, 1877, 1980, 2500);
        frame.beat = wait;
        p.tilt += (10.5 * wait - 6.5 * second) * energy;
        p.lean += 1.75 * wait - 1.19 * second;
        p.gazeX += (wait - second) * 0.76;
        p.nod += 3.5 * wait - 5.4 * second;
        p.earL += 14 * wait;
        p.earR += 19 * second;
        p.bunnyTilt = -9 * wait + 4 * second;
        p.toeL -= 5.3 * wait;
        break;
      }
      case "bawl": {
        const sob = (u) => hold(u, 341, 627, 721, 1040) + 0.95 * hold(u, 1025, 1275, 1390, 1700) + 0.6 * hold(u, 1730, 1916, 2010, 2337);
        frame.beat = sob(t2);
        const inhale = hold(t2, 12, 222, 291, 570);
        p.nod += 5.2 * w - 7 * inhale - 9.8 * frame.beat * energy;
        p.tilt += 5.5 * Math.sin((t2 - 316) / 247) * w * energy;
        p.breath += 3.4 * sob(t2 + 71);
        p.blush += 0.95 * w;
        p.concern = w;
        p.mist = Math.max(inhale, hold(t2, 2400, 2640, 2690, 3080));
        p.bunnyLift += 5.4 * sob(t2 - 133);
        p.earR -= 13 * sob(t2 - 197);
        p.kneeL += 4.1 * sob(t2 + 52);
        p.kneeR += 3.6 * sob(t2 - 66);
        break;
      }
      case "siesta": {
        const nod = hold(t2, 245, 843, 1810, 2480);
        frame.eyes = hold(t2, 334, 810, 2580, 3050);
        frame.mouth = hold(t2, 642, 1050, 2380, 2790);
        frame.beat = hold(t2, 760, 1850, 2040, 2420);
        p.tilt -= (9.2 * w + 2.8 * nod) * energy;
        p.nod += 9 * nod + 2 * w - 6.2 * spring(t2, 2330, 710, 420) * w;
        p.breath += 3.9 * frame.beat;
        p.blush += 0.44 * w;
        p.bunnyEyes = hold(t2, 780, 1120, 2460, 2930);
        p.earL -= 13 * w;
        p.earR += 7.8 * w;
        p.toeR += 5 * nod;
        p.smile += 0.56 * hold(t2, 2530, 2960, 3020, 3490);
        break;
      }
    }
    settleLids(p);
  }
  const approach = [
    [0, 80, 338, 63, -123],
    [638, 143, 178, 145, -48],
    [1180, 226, 214, 72, -84],
    [1650, 221, 96, 104, -224],
    [2220, 368, -4, 345, -8],
    [2870, 572, 113, 276, 221],
    [3140, 633, 140, 98, -70],
    [3430, 626, 117, -148, 13]
  ];
  const departure = [
    [4800, 0, 0, 0, 0],
    [5190, 631, 133, 168, 85],
    [5530, 669, 176, 121, -60],
    [5970, 740, 40, 83, -314]
  ];
  function segment(a, b, t2) {
    const dt = b[0] - a[0];
    const u = Math.min(1, Math.max(0, (t2 - a[0]) / dt));
    const s = u * u * (3 - 2 * u);
    const h = u * (1 - u) * dt / 1e3;
    return {
      x: a[1] + (b[1] - a[1]) * s + h * ((1 - u) * a[3] - u * b[3]),
      y: a[2] + (b[2] - a[2]) * s + h * ((1 - u) * a[4] - u * b[4])
    };
  }
  function flightAt(t2, finger = { x: 570, y: 213 }) {
    const glide = (time) => [time, finger.x, finger.y, 0, 0];
    if (t2 >= 3810 && t2 <= 4800) return finger;
    const path = t2 < 3810 ? approach : departure;
    for (let i = 1; i < path.length; i++) {
      if (t2 <= path[i][0]) {
        return segment(path === departure && i === 1 ? glide(4800) : path[i - 1], path[i], t2);
      }
    }
    if (path === approach) return segment(approach[approach.length - 1], glide(3810), t2);
    return { x: 740, y: 40 };
  }
  const reactionDurations = {
    curious: 2930,
    puff: 3140,
    giggle: 3090,
    stargaze: 3580,
    shy: 3320
  };
  function listen(p, t2, energy) {
    const notice = hold(t2, 20, 195, 1090, 1500);
    const tilt = hold(t2, 145, 650, 1110, 1700);
    const other = hold(t2, 1290, 1730, 1980, 2660);
    const smile = hold(t2, 1490, 1880, 2240, 2860);
    const ear = hold(t2, 72, 312, 1080, 1790);
    p.gazeX += -0.94 * notice + 0.61 * hold(t2, 1150, 1380, 1550, 2080);
    p.gazeY -= 0.7 * notice;
    p.tilt += energy * (-10.6 * tilt + 7.7 * other);
    p.lean += -1.9 * tilt + 1.26 * other;
    p.nod += -5.1 * notice + 4 * other - 2.2 * smile;
    p.wonder = 0.9 * hold(t2, 152, 514, 1220, 1660);
    p.sparkle += notice;
    p.smile += 0.84 * smile;
    p.blush += 0.53 * smile;
    p.earL -= (11 + 14 * spring(t2, 196, 448, 407)) * ear;
    p.earR += 25 * spring(t2, 467, 414, 392) * ear;
    p.bunnyTilt = -7 * tilt + 6 * other;
    p.bunnyEyes = blink(t2, 1500, 263);
    p.toeL += 8 * tilt;
    shut(p, Math.max(blink(t2, 90, 181), blink(t2, 1140), blink(t2, 1390, 165)));
  }
  function puff(p, t2, energy) {
    const inhale = hold(t2, 0, 325, 355, 658);
    const full = hold(t2, 279, 712, 1720, 2090);
    const away = hold(t2, 602, 1040, 1590, 2190);
    const huff = hold(t2, 1730, 1985, 2090, 2370);
    const forgive = hold(t2, 2070, 2450, 2570, 3070);
    const stamp2 = hold(t2, 560, 810, 850, 1130);
    p.breath += 3.4 * inhale + 2.5 * full - 3.3 * huff;
    p.nod += -4.1 * inhale + 5.7 * full + 4.8 * huff - 2.1 * forgive;
    p.tilt += energy * (8.2 * away - 4.3 * forgive);
    p.lean += 1.52 * away;
    p.gazeX += 0.94 * away;
    p.gazeY -= 0.44 * away;
    p.puff = full;
    p.pout = full;
    p.wonder = 0.68 * inhale + 0.77 * huff;
    p.blush += 0.92 * full + 0.46 * forgive;
    p.smile += 0.84 * forgive;
    p.legR -= 8.1 * stamp2 * energy;
    p.toeR -= 10 * stamp2;
    p.bunnyLift += 6 * hold(t2, 962, 1080, 1110, 1340);
    p.earR += 21 * spring(t2, 1020, 374, 365) * full;
    p.lidL = Math.max(p.lidL, 0.16 * away);
    p.lidR = Math.max(p.lidR, 0.13 * away);
    shut(p, Math.max(blink(t2, 303, 235), hold(t2, 1670, 1880, 2070, 2350)));
  }
  function giggle(p, t2, energy) {
    const grin = hold(t2, 12, 550, 2360, 3010);
    const laugh = hold(t2, 390, 714, 1790, 2200);
    const first = hold(t2, 437, 660, 706, 970);
    const second = hold(t2, 897, 1097, 1140, 1450);
    const last = hold(t2, 1470, 1670, 1720, 2060);
    const chuckle = first + 0.86 * second + 0.69 * last;
    const catchBreath = hold(t2, 1810, 2170, 2230, 2590);
    p.tilt += energy * (-7.3 * grin - 1.4 * first + 7.7 * last + 3 * catchBreath);
    p.nod += 4.6 * grin + 3.1 * catchBreath - energy * 10.3 * chuckle;
    p.breath += 2.9 * chuckle;
    p.lean += -1.8 * grin + 2.8 * last;
    p.laugh = laugh;
    p.smile += grin;
    p.joy = laugh * (0.26 + 0.74 * chuckle);
    p.blush += 0.94 * grin;
    p.sparkle += 0.75 * catchBreath;
    p.bunnyLift += 6.6 * chuckle;
    p.bunnyTilt = 5 * first - 7 * second + 4 * last;
    p.earR += 20 * spring(t2, 615, 431, 740) * grin;
    p.earL -= 16 * spring(t2, 681, 463, 880) * grin;
    swing(p, t2, 0.73 * energy * laugh);
    shut(p, hold(t2, 322, 542, 1920, 2220));
    p.lidR = Math.max(p.lidR, hold(t2, 372, 556, 2140, 2420));
  }
  function stargaze(p, t2, energy) {
    const awe = hold(t2, 148, 651, 2300, 3100);
    const left = hold(t2, 57, 227, 814, 1190);
    const right = hold(t2, 943, 1270, 1830, 2190);
    const lift = hold(t2, 241, 771, 1880, 2530);
    const smile = hold(t2, 1370, 1940, 2760, 3460);
    p.gazeX += 0.9 * (right - left);
    p.gazeY -= 0.84 * hold(t2, 70, 304, 1850, 2320);
    p.tilt += energy * (5.5 * hold(t2, 1080, 1540, 1830, 2450) - 6.1 * hold(t2, 235, 703, 910, 1410) - 4 * smile);
    p.lean += 1.04 * (right - left);
    p.nod += -8.6 * lift + 3.6 * smile;
    p.breath += 2.1 * lift;
    p.wonder = 0.89 * hold(t2, 141, 446, 1320, 1870);
    p.star = awe * (0.86 + 0.14 * Math.sin((t2 - 493) / 119));
    p.sparkle += awe;
    p.smile += 0.95 * smile;
    p.joy = 0.72 * hold(t2, 1590, 1990, 2460, 2900);
    p.blush += 0.8 * smile;
    p.earL += 16 * spring(t2, 470, 438, 520) * awe;
    p.earR -= 18 * spring(t2, 1220, 434, 491) * awe;
    p.legL += 6 * lift;
    p.legR -= 5 * lift;
    shut(p, Math.max(blink(t2, 90, 180), hold(t2, 2370, 2580, 2780, 3050)));
  }
  function shy(p, t2, energy) {
    const shy2 = hold(t2, 104, 697, 2260, 3220);
    const lower = hold(t2, 240, 780, 1270, 1870);
    const peek2 = hold(t2, 1090, 1430, 1820, 2200);
    const nod = hold(t2, 1790, 2110, 2160, 2590);
    const smile = hold(t2, 1140, 1710, 2480, 3210);
    p.gazeX += -0.98 * hold(t2, 0, 203, 966, 1280) + 0.32 * peek2;
    p.gazeY += 0.9 * lower - 1.18 * peek2;
    p.tilt += energy * (7.7 * lower - 6.1 * smile);
    p.lean += 1.38 * lower - 0.8 * peek2;
    p.nod += 11.3 * lower - 2 * peek2 + 9.5 * nod;
    p.blush += shy2;
    p.smile += 0.78 * smile;
    p.pout = 0.52 * lower;
    p.sparkle += 0.91 * peek2;
    p.toeL -= 9 * shy2;
    p.toeR += 8 * shy2;
    p.earL += 17 * spring(t2, 2070, 400, 330) * smile;
    p.earR -= 21 * spring(t2, 2110, 457, 354) * smile;
    shut(p, Math.max(hold(t2, 421, 670, 906, 1250), hold(t2, 1810, 1980, 2220, 2460)));
    p.lidL = Math.max(p.lidL, hold(t2, 430, 680, 1050, 1380));
  }
  const reactions = { curious: listen, puff, giggle, stargaze, shy };
  function react(p, action, t2, activity) {
    const energy = activity === "quiet" ? 0.75 : activity === "lively" ? 1.14 : 1;
    reactions[action](p, t2, energy);
  }
  function peek(p, t2) {
    const gather = hold(t2, 0, 865, 4510, 5390);
    const focus = hold(t2, 160, 740, 4330, 5170);
    const glance = hold(t2, 1470, 1700, 2650, 2910);
    const turn = hold(t2, 1610, 2020, 2460, 3020);
    const hide = hold(t2, 2240, 2840, 3180, 3900);
    const shy2 = hold(t2, 1780, 2460, 3600, 4780);
    p.left.carry = p.right.carry = gather;
    p.book = hold(t2, 489, 850, 4520, 4900);
    p.page = ease(t2, 865, 1470);
    p.bookLift = 0.63 * hold(t2, 710, 1840, 3440, 4530) + 0.37 * hide;
    p.bookRoll = -2.2 * hold(t2, 580, 1e3, 1080, 1580) + 2.5 * hold(t2, 1090, 1510, 1670, 2050) - 3.7 * hold(t2, 1640, 2140, 2420, 2930) + 1.6 * hide - 1.9 * hold(t2, 3520, 4070, 4390, 4870);
    p.gazeX += 0.72 * focus * (2 * p.page - 1) - 1.32 * glance;
    p.gazeY += focus - 1.63 * glance;
    p.nod += 8.7 * focus - 11.4 * turn + 4.2 * hide;
    p.tilt += 3 * focus - 11.5 * turn + 2 * hide;
    p.lean -= 1.3 * turn;
    p.sparkle += 0.81 * glance;
    p.blush += 0.95 * shy2;
    p.smile += 0.66 * hold(t2, 1860, 2310, 3760, 4630);
    shut(p, Math.max(blink(t2, 694), blink(t2, 1520), hold(t2, 2570, 2740, 3140, 3550)));
    p.sway += 3.8 * turn - 3.1 * hide;
    p.kneeL += 3.2 * shy2 + 3.5 * turn;
    p.kneeR += 5.1 * hide;
    p.legL += 3.1 * hold(t2, 1770, 2170, 2580, 3150);
    p.legR -= 2.6 * hold(t2, 2400, 3e3, 3320, 4090);
    p.toeL -= 8 * shy2;
    p.toeR += 6 * shy2;
    p.earL += 9 * spring(t2, 1770, 560, 440) * shy2;
  }
  function hum(p, t2) {
    const w = hold(t2, 0, 545, 3050, 3960);
    const look = hold(t2, 45, 270, 676, 1060);
    const sway = Math.sin((t2 - 135) * Math.PI / 730);
    const leftBeat = (u) => hold(u, 192, 496, 592, 952) + hold(u, 1640, 1975, 2090, 2400);
    const rightBeat = (u) => hold(u, 899, 1220, 1350, 1640) + hold(u, 2360, 2690, 2770, 3200);
    const left = leftBeat(t2), right = rightBeat(t2);
    const riseL = leftBeat(t2 + 115), riseR = rightBeat(t2 + 115);
    const answer2 = hold(t2, 520, 771, 810, 1130) + hold(t2, 2e3, 2220, 2280, 2560);
    const sing = hold(t2, 658, 1100, 2980, 3590);
    p.gazeX += 0.91 * look;
    p.gazeY += look;
    p.tilt += w * (8 * sway + 2.6 * look);
    p.lean += w * 1.9 * Math.sin((t2 - 60) * Math.PI / 730);
    p.nod += 7 * look + 3.2 * (left + right) - 4.5 * sing;
    p.ribbon += 3.5 * w * Math.sin((t2 - 240) * Math.PI / 730);
    p.sway += 7.1 * (riseL - riseR);
    p.kneeL += 7.6 * riseL + 1.6 * riseR;
    p.kneeR += 6.9 * riseR + 1.4 * riseL;
    p.legL += 11.5 * left;
    p.legR -= 9.8 * right;
    p.toeL += 7 * leftBeat(t2 - 94) - 4 * right;
    p.toeR -= 8 * rightBeat(t2 - 102) - 4 * left;
    p.bunnyLift = 15 * answer2;
    p.bunnyTilt = 10 * w * Math.sin((t2 - 325) * Math.PI / 730);
    p.earL += 22 * w * Math.sin((t2 - 510) * Math.PI / 365);
    p.earR -= 18 * w * Math.sin((t2 - 590) * Math.PI / 365);
    p.bunnyEyes = Math.max(blink(t2, 480, 320), hold(t2, 1210, 1460, 1830, 2200), blink(t2, 2640));
    p.smile += 0.86 * w;
    p.joy = sing * (0.25 + 0.63 * (left + right));
    p.blush += 0.64 * w;
    shut(p, Math.max(blink(t2, 335), hold(t2, 845, 1130, 1940, 2210), blink(t2, 2905)));
  }
  function greet(p, t2) {
    const w = hold(t2, 20, 552, 2330, 3130);
    const wink = hold(t2, 705, 934, 1280, 1600);
    const sweep = hold(t2, 440, 785, 1820, 2270);
    const beat = (offset) => Math.sin((t2 - offset) / 135) * sweep;
    const bounce = hold(t2, 422, 781, 839, 1220) + 0.63 * hold(t2, 1270, 1520, 1630, 2020);
    p.tilt -= 7 * w + 2.7 * wink - 2.2 * beat(690);
    p.lean -= 1.6 * w;
    p.breath += 2.4 * bounce;
    p.nod -= 2 * w + 5.4 * bounce;
    p.blush += 0.76 * w;
    p.sparkle += w;
    p.smile += 0.98 * w;
    p.joy = w * (0.36 + 0.58 * bounce);
    p.playful = wink;
    shut(p, blink(t2, 2215));
    p.lidL = Math.max(p.lidL, wink);
    p.earL += 28 * spring(t2, 725, 430, 610) * w;
    p.earR -= 28 * spring(t2, 795, 436, 580) * w;
    const first = hold(t2, 254, 675, 732, 1210);
    const second = hold(t2, 1090, 1390, 1550, 2110);
    p.sway += 7.6 * first - 6.4 * second + 2.6 * hold(t2, 1910, 2200, 2310, 2850);
    p.kneeL += 6.2 * first + 1.4 * second;
    p.kneeR += 3.2 * first + 5.9 * second;
    p.legL += 12 * bounce;
    p.legR -= 8 * wink;
    p.toeL += 7 * beat(802);
    p.toeR -= 6 * wink;
    const a = p.left;
    const k = hold(t2, 0, 664, 2190, 2930);
    a.rise = k;
    a.elbowOut = k * (38 + 3 * beat(494));
    a.elbowUp = k * (42 + 6 * bounce);
    a.out = k * (24 + 14 * beat(584));
    a.up = k * (208 + 7 * bounce);
    a.hand = k * (3 + 21 * beat(650));
    a.palm = hold(t2, 72, 373, 2440, 2900);
    a.fold = k * (0.23 + 0.16 * beat(694));
    const b = p.right;
    const lift = hold(t2, 224, 910, 1720, 2490);
    b.rise = lift;
    b.elbowOut = lift * 12;
    b.elbowUp = lift * (7 + 5 * bounce);
    b.out = lift * (-81 + 8 * wink);
    b.up = lift * (150 + 12 * bounce);
    b.hand = -4 * lift;
    b.palm = hold(t2, 312, 645, 1960, 2400);
    b.curl = lift * (2 - lift) * (0.1 + 0.61 * b.palm + 0.14 * wink);
  }
  function petReaction(p, t2, input, activity) {
    const w = hold(t2, 0, 378, 1590, 2210);
    const clock = t2 + input.held;
    p.patTime = clock;
    const nuzzle = Math.sin((clock - 380) / 210);
    const touch = input.touch;
    const press = hold(t2, 0, 200, 260, 541);
    const peek2 = hold(t2, 1420, 1710, 1810, 2110);
    p.nod += 8 * press + (3.2 + 3 * touch.y - input.stroke * 3) * w;
    p.tilt += (-3.2 + 7.6 * touch.x) * w;
    p.lean += 1.8 * touch.x * w;
    p.ribbon += 7 * spring(t2, 180, 574, 570) * w + touch.x * 4 * w;
    p.blush += (0.83 + 0.16 * input.stroke) * hold(t2, 60, 490, 1690, 2290);
    p.smile += (activity === "quiet" ? 0.63 : 0.94) * hold(t2, 70, 340, 1730, 2220);
    shut(p, hold(t2, 58, 203, 1440, 1710));
    p.lidL = Math.max(p.lidL, hold(t2, 90, 224, 1620, 1920));
    p.sparkle += peek2;
    p.gazeY -= 0.79 * peek2;
    p.earR -= 13 * spring(clock % 1130, 90, 415, 378) * w;
    if (activity === "quiet") {
      p.patRate = 0.42;
      p.nod += (6 + 1.6 * Math.sin(clock / 450)) * w - 3 * press;
      p.tilt -= 4.8 * w;
      p.blush += 0.15 * w;
      p.lidR = Math.max(p.lidR, hold(t2, 60, 228, 1620, 1940));
      p.toeR += 8 * w;
      p.toeL -= 7 * w;
      p.gazeX -= 0.73 * peek2;
    } else if (activity === "lively") {
      p.patRate = 1.45;
      const kick = 0.5 + 0.5 * Math.sin((clock - 260) / 144);
      const lead = Math.sin((clock - 178) / 144);
      p.sway += 4.7 * lead * w;
      p.kneeL += 3 * (1 + lead) * w;
      p.kneeR += 3 * (1 - lead) * w;
      const wink = hold(clock, 417, 692, 969, 1260);
      p.nod -= (7 + 4 * kick) * w;
      p.tilt += (4.6 + 5.1 * nuzzle) * w;
      p.lidR *= 1 - wink;
      p.gazeY -= 0.62 * wink;
      p.sparkle += wink;
      p.earL -= 16 * spring(clock, 460, 432, 588) * w;
      p.legL += 14 * kick * w;
      p.legR -= 13 * (1 - kick) * w;
      p.toeL += 9 * kick * w;
      p.toeR -= 8 * (1 - kick) * w;
      p.bunnyLift = 9 * kick * w;
      p.joy = (0.7 + 0.28 * input.stroke) * hold(t2, 140, 464, 1180, 1650);
      p.playful = Math.max(wink, peek2);
    } else {
      p.nod += 2.4 * Math.cos(clock / 161) * w;
      p.tilt += 3.6 * nuzzle * w;
      p.lean += 0.65 * nuzzle * w;
      p.joy = (0.27 + 0.5 * input.stroke) * hold(t2, 180, 510, 1180, 1600);
      swing(p, clock, w * (0.63 + 0.34 * input.stroke));
    }
  }
  const durations = {
    blink: 1710,
    butterfly: 6280,
    sneeze: 3210,
    pat: 2300,
    bunny: 2450,
    swing: 3800,
    hat: 2950,
    wave: 2900,
    watch: 2300,
    read: 4500,
    sleep: 4950,
    stretch: 3600,
    worry: 2650,
    empty: 2950,
    peek: 5460,
    hum: 4050,
    greet: 3200,
    cheer: 3100,
    ...reactionDurations,
    ...kaomojiDurations
  };
  function restPose() {
    return {
      tilt: 0,
      nod: 0,
      lean: 0,
      breath: 0,
      sway: 0,
      kneeL: 0,
      kneeR: 0,
      legL: 0,
      legR: 0,
      toeL: 0,
      toeR: 0,
      wonder: 0,
      puff: 0,
      star: 0,
      laugh: 0,
      pout: 0,
      playful: 0,
      mist: 0,
      lidL: 0,
      lidR: 0,
      smile: 0,
      blush: 0,
      gazeX: 0,
      gazeY: 0,
      earL: 0,
      earR: 0,
      bunnyEyes: 0,
      bunnyLift: 0,
      bunnyTilt: 0,
      sparkle: 0,
      ribbon: 0,
      patTime: 0,
      patRate: 1,
      left: { rise: 0, out: 0, up: 0, hand: 0, elbowOut: 0, elbowUp: 0, grip: 0, palm: 0, fold: 0, curl: 0, carry: 0 },
      right: { rise: 0, out: 0, up: 0, hand: 0, elbowOut: 0, elbowUp: 0, grip: 0, palm: 0, fold: 0, curl: 0, carry: 0 },
      book: 0,
      page: 0,
      bookLift: 0,
      bookRoll: 0,
      yawn: 0,
      concern: 0,
      joy: 0
    };
  }
  function celebrate(p, t2) {
    const joy = hold(t2, 44, 556, 2180, 2850);
    const gather = hold(t2, 0, 234, 244, 482);
    const leftBeat = hold(t2, 431, 712, 758, 1080);
    const rightBeat = hold(t2, 976, 1233, 1282, 1620);
    const settle = hold(t2, 1420, 1810, 1950, 2310);
    const bounce = leftBeat + 0.76 * rightBeat;
    const dip = hold(t2, 790, 1010, 1020, 1200) + 0.7 * hold(t2, 1360, 1600, 1610, 1870);
    p.tilt += -3.6 * joy - 2.1 * leftBeat + 4.8 * rightBeat - 1.5 * settle;
    p.nod += 2.5 * gather - 2.8 * joy - 5.3 * bounce + 2.75 * dip;
    p.lean += -0.38 * joy - 0.87 * leftBeat + 1.13 * rightBeat;
    p.breath += 1.85 * bounce;
    p.smile += 0.93 * joy;
    p.wonder = hold(t2, 12, 160, 226, 433);
    p.joy = joy * (0.43 + 0.57 * bounce + 0.26 * settle) * (1 - ease(t2, 1950, 2400));
    p.sparkle += joy;
    p.blush += 0.77 * joy;
    p.ribbon += 4 * (leftBeat - rightBeat);
    p.bunnyLift = 4.6 * bounce;
    p.bunnyTilt = -4.5 * leftBeat + 3 * rightBeat;
    p.earL += 16 * (spring(t2, 695, 351, 330) + spring(t2, 1250, 391, 354)) * joy;
    p.earR -= 18 * (spring(t2, 733, 385, 341) + spring(t2, 1275, 350, 321)) * joy;
    swing(p, t2, joy);
    shut(p, hold(t2, 390, 594, 1680, 2030));
    for (const side of ["left", "right"]) {
      const left = side === "left";
      const a = p[side];
      const v = t2 - (left ? 0 : 76);
      const k = hold(v, 46, 665, left ? 2260 : 2150, left ? 2960 : 2775);
      const lead = left ? leftBeat + 0.24 * rightBeat : rightBeat + 0.29 * leftBeat;
      const elbow = left ? hold(t2, 365, 661, 678, 1025) + 0.33 * rightBeat : hold(t2, 919, 1176, 1200, 1544) + 0.29 * leftBeat;
      a.rise = k;
      a.elbowOut = k * ((left ? 20 : 9) + 11 * elbow - 2 * settle);
      a.elbowUp = k * ((left ? 10 : 6) + 13 * elbow - 2 * settle);
      a.out = k * ((left ? -69 : -78) + (left ? 27 : 21) * lead - (left ? 9 : 12) * settle);
      a.up = k * ((left ? 159 : 155) + (left ? 40 : 34) * lead - 4.6 * dip - 3 * settle);
      a.hand = k * ((left ? -7 : -2) - 4 * lead + 5 * settle);
      a.palm = hold(v, 110, 365, 2390, 2752);
      a.curl = k * (2 - k) * (0.09 + 0.57 * a.palm + 0.33 * lead + 0.1 * settle);
    }
  }
  const center = { x: 0, y: 0 };
  const atRest = {
    eyes: center,
    face: center,
    presence: 0,
    close: 0,
    visit: 0,
    touch: center,
    stroke: 0,
    held: 0
  };
  const IDLE_PERIOD = 12800;
  function samplePose(time, action, elapsed, input = atRest, activity = "normal") {
    const p = poseAt(time, action, elapsed, input, activity);
    if (action && elapsed > 0 && elapsed < durations[action]) {
      const delay = Math.min(elapsed, 125);
      const past = poseAt(time - delay, action, elapsed - delay, input, activity);
      const lag = (past.tilt - p.tilt) * 0.86 + (past.nod - p.nod) * 0.23;
      p.ribbon += clamp(lag, -9, 9) * (1 - ease(elapsed, durations[action] - 180, durations[action]));
    }
    p.blush = clamp(p.blush);
    p.smile = clamp(p.smile);
    p.sparkle = clamp(p.sparkle);
    return p;
  }
  function poseAt(time, action, elapsed, input, activity) {
    const p = restPose();
    const t2 = Math.max(0, elapsed);
    const cycle = time % IDLE_PERIOD;
    const inhale = Math.sin(time * Math.PI / 1920);
    const drift = Math.sin(time * Math.PI / 3650);
    const attention = action ? 1 - hold(t2, 0, 275, durations[action] - 350, durations[action]) : 1;
    const alone = (1 - input.presence) * attention;
    const down = hold(cycle, 2420, 2680, 3600, 3980) * alone;
    const aside = hold(cycle, 8170, 8340, 9130, 9420) * alone;
    const lean = (hold(cycle, 2570, 3050, 3720, 4260) - hold(cycle, 8320, 8870, 9200, 9780)) * alone;
    const near = input.close * attention;
    p.breath = 3.3 * inhale;
    p.tilt = 1.35 * drift + 4.8 * lean + 5.3 * input.face.x * attention;
    p.lean = 0.57 * drift + 1.18 * lean + input.face.x * attention;
    p.nod = 1.3 * Math.sin(time * Math.PI / 1920 - 0.53) + 5.1 * input.face.y * attention + 4 * down - 3.5 * near;
    p.gazeX = input.eyes.x * attention + 0.9 * (down - aside);
    p.gazeY = input.eyes.y * attention + down - 0.42 * aside;
    p.earL = 2.2 * Math.sin(time / 530) + 19 * spring(cycle, 2360, 346, 370) * down;
    p.earR = -1.9 * Math.sin(time / 530 - 0.35) - 25 * spring(cycle, 2500, 386, 420) * down;
    p.ribbon = 1.2 * Math.sin(time / 630) + 3.2 * lean + 2.6 * (input.face.x - input.eyes.x) * attention;
    p.sparkle = 0.85 * near + 0.45 * down;
    p.smile = 0.46 * near + 0.48 * hold(cycle, 3400, 3990, 4740, 5630) * alone;
    p.blush = 0.28 * near;
    const feet = hold(cycle, 4010, 4980, 6840, 8140);
    swing(p, time, 0.09 + (activity === "quiet" ? 0 : (0.58 * feet + 0.18 * near) * attention));
    const idleBlink = Math.max(blink(cycle, 1720), blink(cycle, 5420), blink(cycle, 5780, 175), blink(cycle, 10350, 245));
    shut(p, idleBlink * attention);
    const hello = near * hold(input.visit, 30, 260, 344, 720);
    if (activity === "quiet") {
      p.nod += 7 * near;
      p.tilt -= 5.6 * hello;
      p.blush += 0.53 * near;
      p.gazeY += 0.93 * hello;
      p.toeL -= 5.5 * feet * attention;
      p.toeR += 4.5 * feet * attention;
      shut(p, blink(cycle, 7180, 490) * alone);
    } else if (activity === "lively") {
      const kick = hold(cycle, 590, 962, 1050, 1480) + hold(cycle, 9230, 9650, 9860, 10360);
      p.legL += 10 * (kick * alone + hello);
      p.legR -= 7 * near;
      p.bunnyLift += 8 * kick * alone;
      p.tilt -= 6.5 * hello;
      p.lidL = Math.max(p.lidL, near * hold(input.visit, 168, 308, 521, 742));
      p.smile += 0.48 * near;
      p.playful = hello;
    } else {
      p.nod += 10 * hello;
    }
    if (!action || t2 <= 0 || t2 >= durations[action]) return p;
    switch (action) {
      case "blink": {
        const wink = hold(t2, 425, 658, 1040, 1320);
        const play = hold(t2, 223, 672, 1040, 1640);
        shut(p, blink(t2, 65, 177));
        p.lidL = Math.max(p.lidL, wink);
        p.tilt -= 7.7 * play + 1.4 * spring(t2, 460, 640, 460) * play;
        p.nod += 2.8 * wink - 2.5 * play;
        p.smile += 0.94 * play;
        p.playful = wink;
        p.sparkle += wink;
        p.earL += 23 * spring(t2, 555, 350, 450) * play;
        p.blush += 0.83 * play;
        p.legL += 8 * wink;
        p.toeL += 6 * play;
        break;
      }
      case "peek":
        peek(p, t2);
        break;
      case "hum":
        hum(p, t2);
        break;
      case "greet":
        greet(p, t2);
        break;
      case "pat":
        petReaction(p, t2, input, activity);
        break;
      case "bunny": {
        const w = hold(t2, 80, 537, 1640, 2390);
        const ears = hold(t2, 0, 45, 1890, 2320);
        const hop = hold(t2, 60, 231, 269, 470);
        const reply = hold(t2, 954, 1110, 1160, 1420);
        const notice = hold(t2, 55, 170, 1530, 1920);
        p.gazeX += notice * 0.95;
        p.gazeY += notice;
        p.bunnyLift = 17 * hop + 12 * reply + 2.4 * spring(t2, 405, 280, 295) * ears;
        p.bunnyTilt = -10 * hop + 9 * reply + 5.4 * spring(t2, 287, 470, 630) * ears;
        p.earL += ears * (36 * spring(t2, 0, 395, 485) - 34 * spring(t2, 990, 390, 415));
        p.earR += ears * (-41 * spring(t2, 63, 434, 556) + 37 * spring(t2, 891, 390, 450));
        p.bunnyEyes = Math.max(blink(t2, 270, 306), blink(t2, 1260, 290));
        p.tilt += 8.1 * w - 2.4 * reply;
        p.nod += 8.7 * w - 5 * hop + 3.1 * spring(t2, 1210, 522, 520) * w;
        p.lean += 1.25 * w;
        p.wonder = 0.86 * hold(t2, 50, 252, 416, 708);
        p.smile += hold(t2, 552, 990, 1810, 2300);
        p.joy = 0.64 * hold(t2, 1200, 1490, 1720, 2030);
        p.blush += 0.57 * w;
        p.sparkle += 0.85 * w;
        shut(p, Math.max(blink(t2, 390), hold(t2, 1320, 1490, 1720, 1970)));
        swing(p, t2, reply * 0.55);
        break;
      }
      case "butterfly": {
        const sight = flightAt(t2 - 76);
        const follow = flightAt(t2 - 254);
        const wake = hold(t2, 155, 547, 5480, 6150);
        const wonder = hold(t2, 172, 417, 1990, 2520);
        const settle = hold(t2, 3510, 3890, 4130, 4510);
        const hello2 = hold(t2, 3770, 4180, 4900, 5570);
        const gaze = wake * (1 - 0.54 * hello2);
        p.gazeX += clamp((sight.x - 372) / 165, -1, 1) * gaze;
        p.gazeY += clamp((sight.y - 204) / 140, -1, 1) * gaze;
        p.tilt += clamp((follow.x - 375) / 195, -1, 1) * 7.6 * wake - 1.35 * hello2;
        p.nod += clamp((follow.y - 188) / 135, -1, 1) * 6.7 * wake + 4.2 * settle;
        p.lean += 1.15 * p.gazeX;
        p.wonder = wonder * (1 - 0.34 * ease(t2, 875, 1470));
        p.sparkle += wake;
        p.blush += 0.69 * hold(t2, 2310, 3760, 5020, 6140);
        p.smile += 0.87 * hold(t2, 2390, 3330, 5370, 6130);
        p.joy = 0.89 * hello2;
        shut(p, Math.max(blink(t2, 451), blink(t2, 1930, 174), hold(t2, 4100, 4330, 4580, 4860), blink(t2, 5520)));
        const a = p.right;
        const reach = hold(t2, 2370, 3330, 5010, 5940);
        a.rise = reach;
        const sendOff = hold(t2, 4760, 5050, 5110, 5490);
        a.elbowOut = 28 * reach + 1.8 * settle;
        a.elbowUp = 29 * reach - 2 * settle + 4 * sendOff;
        a.out = 32 * reach + 3.5 * settle;
        a.up = 211 * reach - 6 * settle + 8 * sendOff;
        a.hand = -12 * reach + 4 * settle + 6 * Math.sin((t2 - 4750) / 105) * hold(t2, 4810, 4930, 5320, 5560);
        a.palm = hold(t2, 2420, 2860, 5450, 5850);
        a.fold = hold(t2, 2670, 3390, 4780, 5190) - 0.11 * settle;
        p.earL -= 15 * spring(t2, 3730, 492, 601) * wake;
        p.earR += 18 * spring(t2, 3880, 441, 540) * wake;
        swing(p, t2, 0.61 * hello2);
        break;
      }
      case "sneeze": {
        const inhale2 = hold(t2, 33, 720, 991, 1205);
        const hitch = hold(t2, 412, 552, 633, 784);
        const achoo = hold(t2, 1015, 1215, 1290, 1700);
        const settle = hold(t2, 1220, 1390, 2130, 2840);
        const shy2 = hold(t2, 1510, 2260, 2550, 3100);
        const wobble = spring(t2, 1280, 527, 443) * settle;
        p.tilt += 4.5 * inhale2 - 8.3 * achoo + 2.8 * wobble + 6.2 * shy2;
        p.nod += -7.3 * inhale2 + 3.3 * hitch + 14.8 * achoo + 4.8 * wobble + 3 * shy2;
        p.lean -= 1.75 * achoo;
        p.breath += 3.8 * inhale2 - 4.4 * achoo;
        p.gazeY += -0.89 * inhale2 + 0.87 * shy2;
        p.gazeX -= 0.86 * shy2;
        p.yawn = Math.max(0.83 * inhale2 - 0.45 * hitch, achoo);
        p.concern = 0.88 * hold(t2, 250, 536, 1640, 2120);
        p.smile += 0.6 * shy2;
        p.blush += 0.92 * hold(t2, 320, 1150, 2240, 3100);
        shut(p, Math.max(0.54 * inhale2, hold(t2, 796, 978, 1510, 1810), blink(t2, 2140, 226)));
        p.bunnyLift = 11 * hold(t2, 1145, 1330, 1350, 1600);
        p.bunnyTilt = -7.3 * wobble;
        p.bunnyEyes = blink(t2, 1230, 320);
        p.earL += 45 * spring(t2, 1130, 414, 465) * settle;
        p.earR -= 38 * spring(t2, 1200, 441, 431) * settle;
        p.ribbon += 11 * achoo - 13 * wobble;
        p.legL += 9.5 * achoo + 3.3 * wobble;
        p.legR -= 7.5 * achoo + 4.4 * wobble;
        p.toeR -= 10 * achoo;
        p.toeL += 7 * achoo;
        break;
      }
      case "swing": {
        const w = hold(t2, 0, 500, 2900, 3800);
        swing(p, t2, w * 1.26);
        p.tilt -= 3.4 * w * Math.sin(t2 / 490);
        p.smile += 0.64 * w;
        shut(p, blink(t2, 1240));
        break;
      }
      case "hat": {
        const w = hold(t2, 0, 430, 2190, 2890);
        const peek2 = hold(t2, 1050, 1390, 1660, 1930);
        p.nod += w * (7.2 + 1.8 * Math.sin(t2 / 112)) - 4.3 * peek2;
        p.tilt += w * (-3.6 * Math.sin(t2 / 205)) + 2.7 * peek2;
        p.gazeY -= 0.9 * peek2;
        p.sparkle += peek2;
        p.blush += 0.9 * w;
        p.concern = w * 0.56;
        p.pout = hold(t2, 135, 540, 1410, 2020);
        p.smile += 0.62 * hold(t2, 1780, 2120, 2360, 2850);
        shut(p, Math.max(hold(t2, 90, 200, 1050, 1400), blink(t2, 1885)));
        p.lidL = Math.max(p.lidL, hold(t2, 115, 238, 1460, 1730));
        p.legR -= peek2 * 5.3;
        for (const side of ["left", "right"]) {
          const lead = side === "left";
          const v = lead ? t2 : t2 - 64;
          const lift = hold(v, 18, 654, lead ? 2e3 : 1850, lead ? 2740 : 2610);
          const a = p[side];
          a.rise = a.grip = lift;
          const tuck = ease(v, 422, 917);
          a.elbowOut = ((lead ? 48 : 38) - 9 * tuck + (lead ? -1.5 : 3.5) * peek2) * lift;
          a.elbowUp = ((lead ? 78 : 75) - 13 * tuck + (lead ? -2 : 5) * peek2) * lift;
          a.hand = 4.5 * Math.sin(Math.PI * lift);
        }
        break;
      }
      case "cheer":
        celebrate(p, t2);
        break;
      case "wave": {
        const w = hold(t2, 0, 500, 2210, 2850);
        const phase = Math.sin((t2 - 570) / 122);
        const wave = hold(t2, 380, 710, 2030, 2310);
        p.tilt += 4.5 * w + wave * phase * 1.6;
        p.nod -= 2.5 * w;
        p.lean += 1.8 * w;
        p.smile += w * 0.72;
        p.joy = w * (0.36 + 0.53 * hold(t2, 350, 742, 1020, 1510));
        p.sparkle += w;
        p.ribbon += -3 * phase * wave;
        p.blush += 0.74 * w;
        swing(p, t2, w * 0.4);
        shut(p, blink(t2, 1260));
        const a = p.left;
        const lift = hold(t2, 27, 588, 2180, 2800);
        a.rise = lift;
        a.elbowOut = 32 * lift + 2.1 * wave * phase;
        a.elbowUp = 28 * lift + 2.6 * wave * phase;
        a.out = 14 * lift + 9 * wave * phase;
        a.up = 196 * lift + 2.8 * wave * phase;
        a.hand = 6 * lift + 17 * Math.sin((t2 - 635) / 122) * wave;
        a.fold = lift * (0.18 + 0.16 * Math.sin((t2 - 690) / 122) * wave);
        a.palm = hold(t2, 52, 311, 2435, 2770);
        break;
      }
      case "watch": {
        const w = hold(t2, 0, 505, 1610, 2280);
        p.wonder = 0.73 * hold(t2, 214, 580, 967, 1270);
        p.smile += 0.62 * hold(t2, 1170, 1500, 1790, 2200);
        p.tilt += 7.25 * w;
        p.lean += 1.25 * w;
        p.nod += 5.2 * w;
        p.gazeX += w;
        p.gazeY += w * 0.94;
        shut(p, blink(t2, 1060));
        break;
      }
      case "read": {
        const w = hold(t2, 10, 845, 3590, 4430);
        const focus = hold(t2, 330, 1010, 3360, 4250);
        p.pout = 0.59 * hold(t2, 590, 935, 1580, 2090);
        p.book = hold(t2, 459, 840, 3550, 3980);
        p.page = ease(t2, 1670, 2400);
        p.bookRoll = -2.8 * hold(t2, 591, 1230, 1660, 2120) + 2.2 * hold(t2, 1780, 2220, 2430, 2900) - 1.3 * hold(t2, 2550, 3030, 3310, 3840);
        const shift = hold(t2, 1230, 1810, 2060, 2780);
        p.sway += 2.6 * shift - 1.5 * hold(t2, 2450, 3e3, 3200, 3960);
        p.kneeL += 4.2 * shift;
        p.legL += 3.9 * hold(t2, 1470, 2010, 2200, 2760);
        p.toeL -= 5 * hold(t2, 1600, 2130, 2270, 3020);
        p.nod += 7.2 * focus;
        p.tilt += 4.5 * focus * Math.sin((t2 - 1020) / 457);
        const line = ease(t2, 790, 1620) - ease(t2, 2030, 2290) + ease(t2, 2420, 3320);
        p.gazeX += 0.79 * focus * (2 * line - 1);
        p.nod += 2.3 * Math.sin(Math.PI * p.page);
        p.smile += 0.57 * hold(t2, 2410, 2900, 3480, 4015);
        p.gazeY += focus;
        shut(p, 0.08 * focus);
        shut(p, Math.max(blink(t2, 581), blink(t2, 2620)));
        p.left.carry = p.right.carry = w;
        break;
      }
      case "sleep": {
        const w = hold(t2, 0, 1220, 3870, 4780);
        const bob = 0.5 + 0.5 * Math.sin((t2 - 1260) / 405);
        const startle = hold(t2, 3790, 3970, 4050, 4640);
        p.tilt -= (9.7 + 1.8 * bob) * w - 7.4 * startle;
        p.gazeY -= startle;
        p.sparkle += startle;
        p.earR += 24 * spring(t2, 3920, 468, 372) * startle;
        p.legL += 5.1 * startle;
        p.nod += (10.5 + 3 * bob) * w - 12.1 * startle;
        p.lean -= 2.6 * w;
        shut(p, Math.max(hold(t2, 60, 540, 672, 1e3) * 0.74, hold(t2, 740, 1180, 3850, 3990), blink(t2, 4440)));
        p.yawn = w * (0.38 + 0.38 * bob);
        p.blush += w * 0.48;
        break;
      }
      case "stretch": {
        const w = hold(t2, 140, 1210, 2200, 3370);
        const rise = hold(t2, 0, 990, 2510, 3500);
        p.breath += 6 * w;
        p.tilt -= w * 5.3;
        p.nod -= w * 4;
        p.yawn = hold(t2, 420, 1120, 1780, 2320);
        p.smile += 0.65 * hold(t2, 2150, 2520, 2930, 3580);
        shut(p, hold(t2, 420, 623, 2550, 2850));
        p.blush += 0.52 * rise;
        for (const side of ["left", "right"]) {
          const a = p[side];
          const lead = side === "right";
          const v = lead ? t2 : t2 - 102;
          const reach = hold(v, 28, 1040, 2450, 3450);
          const push = hold(v, 580, 1500, 1830, 3020);
          a.rise = reach;
          a.elbowOut = (lead ? 33 : 55) * reach - 7 * push;
          a.elbowUp = (lead ? 140 : 134) * reach + 18 * push;
          a.out = (lead ? 36 : 58) * reach - 9 * push;
          a.up = (lead ? 310 : 290) * reach + 26 * push;
          a.hand = (lead ? -19 : -10) * reach + (lead ? 6 : 14) * push;
          a.palm = hold(v, 108, 593, 2820, 3330);
          a.fold = 0.46 * (reach - push) + (lead ? 0.05 : 0.21) * push;
        }
        p.legL += 7.5 * w;
        p.legR -= 8.4 * w;
        p.toeL -= 10 * w;
        p.toeR += 8 * w;
        break;
      }
      case "worry":
      case "empty": {
        const w = hold(t2, 0, 710, 1880, 2630);
        p.tilt += (action === "empty" ? -7 : 6) * w;
        p.nod += 8 * w;
        p.gazeY += w;
        p.gazeX += 0.75 * w;
        p.concern = w;
        if (action === "empty") {
          p.pout = hold(t2, 370, 832, 1920, 2440);
          p.lidR = Math.max(p.lidR, hold(t2, 740, 1170, 1360, 1750));
          p.lidL = Math.max(p.lidL, hold(t2, 740, 1170, 1820, 2250));
        } else {
          p.mist = hold(t2, 340, 936, 1610, 2380);
          shut(p, blink(t2, 1250));
        }
        p.lean -= 0.8 * w;
        break;
      }
      default:
        if (isKaomoji(action)) emote(p, action, t2, activity);
        else react(p, action, t2, activity);
    }
    return p;
  }
  function blendPose(from, to, amount2) {
    if (amount2 <= 0) return { ...from };
    if (amount2 >= 1) return { ...to };
    const mix = (a, b) => a + (b - a) * amount2;
    const out = { ...to, left: { ...to.left }, right: { ...to.right } };
    for (const key2 of Object.keys(out)) {
      if (key2 === "left" || key2 === "right") {
        for (const joint of Object.keys(out[key2])) {
          out[key2][joint] = mix(from[key2][joint], to[key2][joint]);
        }
      } else if (key2 !== "kaomoji") {
        out[key2] = mix(from[key2], to[key2]);
      }
    }
    const switching = from.kaomoji && to.kaomoji;
    const leaving = switching ? amount2 < 0.5 : !!from.kaomoji;
    const ink = leaving ? from.kaomoji : to.kaomoji;
    if (ink) {
      const weight = switching ? Math.abs(1 - amount2 * 2) : leaving ? 1 - amount2 : amount2;
      out.kaomoji = { ...ink, eyes: ink.eyes * weight, mouth: ink.mouth * weight };
      settleLids(out);
    }
    return out;
  }
  const ART_SIZE = 768;
  const PADDING = 64;
  const FRAME_SIZE = ART_SIZE + PADDING * 2;
  function shape(c, d, fill, stroke, width = 1) {
    const path = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(path);
    }
    if (stroke) {
      c.lineWidth = width;
      c.strokeStyle = stroke;
      c.stroke(path);
    }
  }
  function oval(c, x, y, rx, ry, color) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  function gradient(c, x, y, xx, yy, ...colors) {
    const g = c.createLinearGradient(x, y, xx, yy);
    colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
    return g;
  }
  function rotateAt(c, pivot2, angle) {
    c.translate(pivot2.x, pivot2.y);
    c.rotate(angle);
    c.translate(-pivot2.x, -pivot2.y);
  }
  function rotatePoint(p, pivot2, angle) {
    const dx = p.x - pivot2.x, dy = p.y - pivot2.y;
    return {
      x: pivot2.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: pivot2.y + dx * Math.sin(angle) + dy * Math.cos(angle)
    };
  }
  function stamp(c, part) {
    c.drawImage(part.bitmap, part.x, part.y);
  }
  const raisedIndex = { base: { x: 438, y: 427 }, tip: { x: 427, y: 386 } };
  function rigArtwork(image2, gestures) {
    function detail(source, x, y, w, h, outline, finish) {
      const bitmap = image2.ownerDocument.createElement("canvas");
      bitmap.width = w;
      bitmap.height = h;
      const c = bitmap.getContext("2d");
      c.translate(-x, -y);
      c.drawImage(source, x, y, w, h, x, y, w, h);
      finish?.(c);
      c.globalCompositeOperation = "destination-in";
      c.fillStyle = "black";
      c.fill(new Path2D(outline));
      return { x, y, bitmap };
    }
    const palm = detail(
      gestures.wave,
      400,
      420,
      69,
      74,
      "M403 451L409.5 440L419.5 430L431.5 425L445 423Q451 433 459 439Q466 450 459 469L459 479Q443 493 427 489L425 479L406 461Z"
    );
    const thumb = detail(gestures.wave, 437, 409, 32, 56, "M448 443L450 421L456 412L462 411L468 417L466 452Q465 460 458 464L447 461L440 458Z");
    const raisedHand = { palm, thumb };
    const fingers2 = [
      {
        ...raisedIndex,
        art: detail(gestures.wave, 419, 382, 32, 54, "M431.5 425L421 397V382H437L449 421L445 430L432 432Z")
      },
      {
        base: { x: 425, y: 431 },
        tip: { x: 406, y: 390 },
        art: detail(gestures.wave, 398, 384, 39, 60, "M419.5 430L399 398V387L411 386L425 404L431.5 425L431 432L422 438Z")
      },
      {
        base: { x: 415, y: 438 },
        tip: { x: 392, y: 405 },
        art: detail(gestures.wave, 386, 401, 46, 54, "M410 441L388 415V402L401 402L419.5 430L424 437L414 446Z")
      },
      {
        base: { x: 408, y: 448 },
        tip: { x: 385, y: 429 },
        art: detail(gestures.wave, 379, 422, 41, 41, "M380 423L396 424L410 440L416 446L408 454L380 439Z")
      }
    ];
    const hatHands = {
      left: detail(
        gestures.hat,
        409,
        196,
        55,
        145,
        "M411 284V226L440 211L453 201Q458 200 458 208C458 217 446 219 441 229Q457 218 458 223Q459 228 445 244L442 256Q447 274 454 286Q460 298 453 313L448 334L419 328Z"
      ),
      right: detail(
        gestures.hat,
        744,
        194,
        66,
        144,
        "M767 332Q764 315 757 300C753 282 766 269 765 258L758 244L748 236Q744 222 765 235L751 218Q746 212 751 208Q752 195 761 201L764 200Q784 209 791 222Q797 236 801 253L797 313L799 321Z"
      )
    };
    const hatSleeves = {
      left: detail(
        gestures.hat,
        366,
        315,
        103,
        190,
        "M366 370L408 319L416 321Q427 334 450 332L455 334L450 369Q467 393 452 410C461 433 448 480 423 482C390 487 374 460 366 423Z"
      ),
      right: detail(
        gestures.hat,
        749,
        312,
        108,
        190,
        "M759 333Q780 331 800 320L809 315L855 363V418C843 465 823 480 800 480C773 480 751 433 763 411Q749 394 768 367Z"
      )
    };
    const cap = "M712 431C735 424 749 447 760 474C771 501 778 529 777 550C775 578 754 590 731 590C705 591 686 575 685 550L677 495Q670 442 712 431Z";
    const upper = detail(gestures.read, 675, 426, 112, 170, cap, (c) => {
      c.drawImage(gestures.read, 704, 479, 48, 79, 675, 426, 112, 170);
      c.save();
      c.clip(new Path2D("M712 444Q722 431 730 437C751 459 765 504 771 539C777 570 737 586 706 570Q689 541 694 469Z"));
      c.drawImage(gestures.read, 675, 426, 112, 170, 675, 426, 112, 170);
      c.restore();
      shape(c, cap, gradient(c, 680, 513, 779, 502, "#101323ad", "#151a2e25", "#36446d0a", "#2a324618", "#17132668"), "#161622e0", 3);
      shape(c, "M690 538Q677 451 714 435C686 461 698 496 690 538Z", "#10172958");
      shape(c, "M687 484C689 450 708 427 728 435Q701 431 687 484", "#77707b46");
      shape(c, "M699 550Q721 532 731 500Q727 536 699 550", "#12131f54");
      shape(c, "M697 561Q718 536 752 547Q720 534 697 561", "#75677636");
      shape(c, "M759 477Q772 511 772 536C765 516 771 511 759 477", "#8e809143");
    });
    const puffOutline = "M418 486Q435 495 457 480L462 476Q466 477 471 494C493 504 487 534 493 548C501 595 485 627 458 627C426 627 410 594 401 557C395 535 395 511 417 496Z";
    const puff2 = detail(gestures.wave, 393, 469, 116, 178, puffOutline, (c) => {
      c.save();
      c.globalCompositeOperation = "destination-over";
      c.drawImage(gestures.wave, 419, 512, 58, 62, 394, 493, 109, 140);
      c.restore();
      const fold = "M398 560C420 574 430 604 452 610Q478 608 495 566V635H398Z";
      c.save();
      c.clip(new Path2D(fold));
      c.drawImage(gestures.wave, 421, 511, 61, 70, 396, 557, 106, 82);
      shape(c, fold, gradient(c, 403, 598, 495, 600, "#14142797", "#17192e52", "#19162772"));
      c.restore();
      shape(c, "M398 535Q397 506 419 494C408 508 408 512 398 535", "#17172c89");
      shape(c, "M411 572C426 584 432 606 452 610Q435 614 411 572", "#13162472");
      shape(c, "M462 611Q483 588 489 565Q490 590 462 611", "#17182c5e");
      shape(c, "M417 496C395 511 395 535 401 557C410 594 426 627 458 627C485 627 501 595 493 548", null, "#131423d9", 2.8);
    });
    const lapCuff = detail(
      gestures.read,
      455,
      658,
      48,
      62,
      "M459 693Q458 673 484 663Q490 661 492 669L496 678Q497 681 492 682Q479 683 475 700L480 714Q459 710 459 693Z"
    );
    const lapSleeve = detail(
      gestures.read,
      431,
      550,
      111,
      178,
      "M462 596C474 572 515 574 531 599C545 625 537 650 518 668Q510 681 497 688Q481 683 475 701Q473 708 461 697Q432 683 438 640Z",
      (c) => {
        c.save();
        c.clip(new Path2D("M485 640Q502 620 524 630L543 635V695H481Q486 686 485 640Z"));
        c.translate(543, 0);
        c.scale(-1, 1);
        c.drawImage(gestures.read, 448, 622, 36, 48, 0, 623, 64, 72);
        c.restore();
        c.save();
        c.clip(new Path2D("M487 662L509 669L497 688L487 686Z"));
        c.drawImage(gestures.read, 475, 662, 14, 26, 487, 662, 21, 26);
        c.restore();
        shape(c, "M485 641Q505 623 530 638Q504 628 489 649Z", "#14152280");
        shape(c, "M494 674Q494 643 528 640Q504 647 494 674", "#12152942");
        shape(c, "M501 679Q524 666 538 632L538 669L494 692Z", "#131b2673");
        shape(c, "M497 688Q510 681 518 668Q535 651 536 627", null, "#120f23aa", 2.8);
        c.save();
        c.clip(new Path2D("M455 684L469 677L477 690L466 705L455 698Z"));
        c.drawImage(gestures.read, 449, 631, 23, 29, 454, 676, 24, 31);
        c.restore();
      }
    );
    const book2 = detail(
      gestures.read,
      474,
      629,
      202,
      116,
      "M486 642L492 640L507 633Q536 634 568 659Q589 640 639 636L647 642L655 643L649 685L607 703L617 726L567 742L531 723L538 704L498 687Z"
    );
    const holdL = detail(
      gestures.read,
      465,
      673,
      76,
      67,
      "M474 700Q478 683 496 681L500 686L527 699Q532 701 530 706Q537 708 533 716Q535 720 525 724L518 729Q490 741 474 700Z"
    );
    const holdR = detail(
      gestures.read,
      603,
      680,
      81,
      63,
      "M650 686Q665 686 677 709Q654 740 634 732L615 725Q607 724 609 719Q606 714 612 711Q607 706 619 701Z"
    );
    function piece(x, y, w, h, path, finish) {
      return detail(image2, x, y, w, h, path, finish);
    }
    const strandPath = "M280 174L276 212L283 245H262V175Z";
    const tailPath = "M479 196L487 191L496 188L505 218L487 223Z";
    const strand = piece(260, 172, 25, 74, strandPath);
    const hatTail = piece(477, 186, 29, 38, tailPath);
    const nape = piece(
      323,
      212,
      103,
      54,
      "M324 220H425L418 243Q413 255 405 258Q408 255 409 249Q404 258 395 259L399 254Q396 256 388 257L364 258Q355 257 350 253L353 257Q345 255 340 248Q343 254 346 257Q334 255 328 246Z",
      (c) => {
        c.fillStyle = gradient(c, 332, 240, 420, 234, "#615951", "#6c6b65", "#484440", "#574f47", "#666560", "#464441");
        c.fillRect(323, 212, 103, 54);
        shape(c, "M330 229Q337 248 345 253Q338 243 337 230ZM343 234Q347 252 361 256Q349 247 351 229Z", "#4037305e");
        shape(c, "M352 234Q353 251 369 257Q355 247 358 231ZM405 227Q407 244 398 255Q411 245 410 224Z", "#92877b4c");
        shape(c, "M411 224Q416 245 409 251Q413 241 411 224ZM339 233Q341 249 355 256Q341 243 339 233Z", "#2d282268");
      }
    );
    const head = piece(
      250,
      18,
      265,
      258,
      "M250 18H515V264L454 257L441 258L433 252L425 252Q418 260 404 261Q412 255 414 241L401 241L399 239.8Q383 249.5 372 251.6Q353 250.7 337.7 245.1Q339.2 251 343.6 255.8Q336 254 335 249Q335 253 340 258.6Q331.4 256.7 327.6 250.1L320 265L284 273L250 250Z",
      (c) => {
        c.save();
        c.globalCompositeOperation = "destination-out";
        c.fill(new Path2D("M279 178L275 213L282 242H262V178ZM480 196L488 193L495 190L505 218L487 223Z"));
        c.restore();
      }
    );
    const earLeft = "M422 395C414 390 402 381 401.7 368C401 358 408 357 414 362Q424 369 429 388Z";
    const earRight = "M442 387C438 372 438 355 447 354.5C456 353 460 372 454 387Z";
    const bunnyShape = "M416.4 408C416 394 428 382 441 382.6C458 382 468 393 468.3 408.5Q469 418 459.5 425L465 426.5L466.4 430Q476 436 480 444Q482 454 473 454L485.5 468Q489 478 479 481.5Q471 484 466 475L462 465L458.4 466L464.6 478Q467 488 456 488.4Q448 490 445.7 482L440 466L437.5 463.5Q435 468 427.5 466.5Q420 466 422.3 451Q423.5 439 430 430Q416 424 416.4 408Z";
    const bunny = piece(410, 378, 83, 118, bunnyShape);
    const rabbitShade = { x: 406, y: 374, bitmap: image2.ownerDocument.createElement("canvas") };
    rabbitShade.bitmap.width = 92;
    rabbitShade.bitmap.height = 124;
    const shade = rabbitShade.bitmap.getContext("2d");
    shade.translate(-rabbitShade.x, -rabbitShade.y);
    shade.filter = "blur(1.6px)";
    shape(shade, bunnyShape, "#472810");
    const rabbitL = piece(397, 356, 36, 46, earLeft);
    const rabbitR = piece(432, 349, 34, 48, earRight);
    function behindRabbit(c) {
      c.save();
      c.clip(new Path2D("M397 356L413 355L432 383L438 380L436 352L457 349L461 378L458 385Q477 399 468 422L416 425L413 396L396 383Z"));
      c.drawImage(image2, 393, 310, 35, 46, 397, 354, 36, 46);
      c.drawImage(image2, 433, 303, 32, 46, 433, 348, 32, 46);
      c.drawImage(image2, 413, 305, 57, 43, 413, 390, 60, 44);
      shape(
        c,
        "M436 364Q443 400 452 423L477 424L477 380Q460 399 436 364Z",
        gradient(c, 440, 391, 466, 388, "#0c0e18a5", "#17182511")
      );
      c.restore();
    }
    const collar = "L326 268L356 251Q359 248.4 367.4 250L367.4 255.6L363.9 259.1L372 269.3L399.4 249.7L399.4 241.6Q406 239.5 411 243.4L414 248L446 262";
    const sleeveOpening = new Path2D("M0 0H224L305 242Q321 269 326 271H439Q451 264 468 217L544 0H768V768H0Z");
    const hem = "Q294 404 314 396L320 372L324 320Q313 282 318 278L325 270" + collar + "L447 265Q453 275 448 283Q423 288 425 327L433 360L439 382Q454 381 462 391Q469 397 468 413Q486 435 500 477L501 480L513 491L524 566H213L218 525Z";
    const seated = "M230 493Q259 468 269 448" + hem;
    const uncovered = "M230 493C253 470 258 474 269 448" + hem;
    const laceEdge = "M258 510Q266 513 269 500Q276 501 277 492Q283 492 285 484Q292 489 299 482Q305 488 313 485Q316 494 325 491Q329 492 333 487Q341 491 347 485Q352 491 359 488Q360 493 365 492Q366 500 375 499Q374 507 382 507Q383 516 391 514L395 520";
    const lace = piece(256, 449, 142, 76, laceEdge + "L398 467L332 449L263 471Z");
    function front(c) {
      behindRabbit(c);
      c.save();
      c.clip(new Path2D(satchelOutline + strapOutline));
      c.fillStyle = c.createPattern(fabric, "repeat") ?? "#202934";
      c.fillRect(352, 365, 158, 148);
      c.drawImage(image2, 377, 333, 18, 17, 374, 378, 18, 17);
      shape(c, "M407 402Q426 487 401 522L420 522Q436 465 407 402", "#12182799");
      c.restore();
      c.save();
      c.globalCompositeOperation = "destination-out";
      c.fill(new Path2D("M245 514Q253 517 258 509L274 488Q296 468 325 483Q360 468 384 501L395 519Q398 523 402 520L409 531V540H245Z"));
      c.restore();
    }
    const lining = piece(
      246,
      472,
      161,
      58,
      "M247 511L291 473L357 476L405 520Q400 526 393 525Q387 528 381 525Q373 529 367 524Q361 527 352 524Q344 529 337 525Q330 528 323 524Q317 528 311 523Q304 526 296 522Q287 526 279 522Q272 524 267 520Q260 522 259 516Q251 518 247 511Z",
      (c) => {
        c.fillStyle = gradient(c, 321, 491, 320, 527, "#412b28", "#1a1d24", "#252832", "#916f5a");
        c.fillRect(246, 472, 161, 58);
        for (let x = 246; x < 407; x += 12) {
          const edge = 521 + 0.047 * (x - 266);
          c.drawImage(image2, 268, 506, 6, 14, x, edge - 17, 12.5, 19);
        }
        shape(
          c,
          "M246 498L407 502V517L246 512Z",
          gradient(c, 328, 504, 328, 516, "#231f25", "#2323303b", "#1e233100")
        );
      }
    );
    const thighL = piece(
      272,
      462,
      61,
      74,
      "M284 462H332L327 496L325 518L322 529L276 529L275 518L278 493Z",
      (c) => {
        shape(
          c,
          "M272 459H334V501L325 502Q303 481 275 504Z",
          gradient(c, 305, 476, 305, 499, "#ac6248", "#edb08b", "#f7ccad")
        );
        shape(c, "M275.5 521Q277 491 285 469M325 504L330 470", null, "#794435", 1.7);
      }
    );
    const thighR = piece(
      323,
      462,
      64,
      76,
      "M330 462H380L381 508L377 518L380 533L330 537L325 517L325 501Z",
      (c) => {
        shape(
          c,
          "M323 460H385V516L376 511Q350 484 324 504Z",
          gradient(c, 349, 481, 346, 504, "#b3674e", "#e9a67d", "#f8ccae")
        );
        shape(c, "M325 511Q325 489 332 473M377 518L381 504L379 465", null, "#804432", 1.9);
      }
    );
    const jacketTop = piece(282, 219, 187, 157, seated, behindRabbit);
    const left = {
      shoulder: { x: 327, y: 294 },
      elbow: { x: 297, y: 384 },
      wrist: { x: 254, y: 463 },
      support: piece(208, 254, 128, 249, "M209 274H336V478H268V490H207Z")
    };
    const right = {
      shoulder: { x: 443, y: 287 },
      elbow: { x: 482, y: 376 },
      wrist: { x: 511, y: 463 },
      support: piece(400, 253, 166, 243, "M416 291Q430 272 441 265.5L447 267L563 264L566 491L415 491Z", behindRabbit)
    };
    const liftingHand = piece(491, 451, 75, 46, "M504 469L519 461L564 466V497L519 488L505 477Z");
    const satchelOutline = "M399.5 410L409 402.5L414 403.8Q438 394 466.4 414Q478 425 486.6 440.7L486.4 444Q505 473 498 482Q495 489 485 493Q459 505 441 505Q420 505 418.5 492Q410 468 405 424Q401 421 399.5 410Z";
    const strapOutline = "M362 363L376 353L414 405L401 415Z";
    const strap = piece(360, 352, 56, 66, strapOutline);
    const fabric = image2.ownerDocument.createElement("canvas");
    fabric.width = 42;
    fabric.height = 58;
    const material = fabric.getContext("2d");
    material.translate(21, 29);
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        material.save();
        material.scale(x, y);
        material.drawImage(image2, 437, 311, 21, 29, 0, 0, 21, 29);
        material.restore();
      }
    }
    const skirtBase = piece(210, 368, 320, 170, seated, front);
    const uncoveredSkirt = piece(210, 368, 320, 170, uncovered, front);
    const satchel = piece(396, 394, 108, 115, satchelOutline, (c) => {
      c.save();
      c.clip(new Path2D("M415.5 395H470L468 417L462 425Q475 432 482 445L482 458L488 467Q491 480 481 484L469 487L462 492.4L451 492Q445 489 440 475Q419 475 420.5 448L424 434Q415.5 425 415.5 395Z"));
      c.fillStyle = gradient(c, 433, 413, 458, 489, "#a77535", "#c99344", "#e1b566", "#e2b762", "#cc9f50");
      c.fillRect(410, 392, 85, 107);
      c.globalAlpha = 0.19;
      c.drawImage(image2, 415, 440, 7, 34, 419, 427, 70, 67);
      c.globalAlpha = 1;
      shape(c, "M408 400Q431 388 465 413L473 419L445 400L415 407Z", "#815228");
      shape(c, "M420.2 425Q426 452 436.7 479M424.2 425Q430 452 440.2 479", null, "#805020c4", 1.25);
      shape(c, "M422 425Q428 452 438.3 479", null, "#ffdb8d92", 1.7);
      shape(
        c,
        "M415 415Q454 400 475 417L487 442Q477 447 430 448Q424 446 421 431Z",
        gradient(c, 453, 417, 441, 449, "#a47034", "#cc964d", "#e1b766"),
        "#93622f",
        1.2
      );
      shape(c, "M425 436Q425 444 432 444Q466 445 483 439", null, "#f2cc79b8", 1.15);
      c.restore();
    });
    const bowL = piece(350, 280, 23, 43, "M368 285L370 284L365 319L353 315L357 300Z");
    const bowR = piece(369, 281, 23, 43, "M372 285L376 285L385 300L388 316L375 320Z");
    const jacket = piece(350, 282, 43, 44, "M369 288L365 320L353 316L361 300ZM372 286L375 320L388 317L383 301Z", (c) => {
      c.fillStyle = c.createPattern(fabric, "repeat") ?? "#202934";
      c.fillRect(350, 282, 43, 44);
    });
    return {
      head,
      nape,
      hatTail,
      strand,
      skirtBase,
      uncoveredSkirt,
      jacketTop,
      sleeveOpening,
      strap,
      satchel,
      satchelOutline: new Path2D(satchelOutline),
      bunny,
      rabbitShade,
      bowL,
      bowR,
      jacket,
      rabbitL,
      rabbitR,
      left,
      right,
      liftingHand,
      raisedHand,
      fingers: fingers2,
      hatHands,
      hatSleeves,
      upper,
      puff: puff2,
      lapSleeve,
      lapCuff,
      book: book2,
      holdL,
      holdR,
      lining,
      lace,
      thighL,
      thighR,
      shinL: piece(235, 491, 92, 173, "M275 516Q279 492 301 493Q323 493 325 516L325 520L322 528L320 553L298 653L242 651L255 550L273 523Z"),
      shinR: piece(323, 491, 81, 173, "M325 517Q326 492 349 494Q375 495 377 517L390 570L397 653L341 656L329 535Z"),
      footL: piece(222, 623, 87, 115, "M247 634L302 639L310 732L230 738L221 660Z"),
      footR: piece(303, 630, 99, 112, "M324 640L394 635L401 733L305 742Z")
    };
  }
  const sideEdge = 456;
  const topEdge = 302;
  const pivot = { x: 373, y: 244 };
  const lip$1 = 29;
  function onPanel(point, offset) {
    const q = offset.rim?.angle ? rotatePoint(point, pivot, offset.rim.angle) : point;
    return { x: q.x + offset.dx, y: q.y + offset.dy };
  }
  function onFigure(point, offset) {
    const q = { x: point.x - offset.dx, y: point.y - offset.dy };
    return offset.rim?.angle ? rotatePoint(q, pivot, -offset.rim.angle) : q;
  }
  function fullPlacement(form, x, y, size, flip = false) {
    const scale = size / 768;
    const pad = scale * PADDING;
    return {
      form,
      flip,
      scale,
      x: x - size / 2 - pad,
      y: y - pad,
      width: scale * FRAME_SIZE,
      height: scale * FRAME_SIZE,
      x0: pad,
      y0: pad
    };
  }
  function panelPlacement(panel, viewport2, icon2, previous) {
    const left = panel.x - 8;
    const right = viewport2.width - panel.x - panel.width - 8;
    const space = Math.max(left, right);
    const margin = previous === "peek" || previous === "badge" ? 10 : 0;
    if (space >= 100 + margin && viewport2.height >= 166 && panel.height >= 132) {
      const scale2 = Math.min(0.317, space / 330, (panel.height - 2) / 504);
      const flip = right > left;
      const width = (330 + lip$1) * scale2;
      return {
        form: "side",
        flip,
        scale: scale2,
        x: flip ? panel.width - lip$1 * scale2 : -330 * scale2,
        y: Math.min(9, Math.max(0, panel.height - 504 * scale2)),
        width,
        height: 504 * scale2,
        x0: (330 - sideEdge) * scale2,
        y0: 0
      };
    }
    if (panel.y >= 76 + (previous === "badge" ? 8 : 0)) {
      const scale2 = Math.min(0.31, (panel.y - 5) / (topEdge + 8), panel.width / 470);
      const width = 448 * scale2;
      return {
        form: "peek",
        flip: false,
        scale: scale2,
        x: (panel.width - width) / 2,
        y: -310 * scale2,
        width,
        height: (topEdge + 8 + lip$1) * scale2,
        x0: -160 * scale2,
        y0: 8 * scale2
      };
    }
    const size = Math.min(icon2.width + 5, 30);
    const scale = size / 202;
    return {
      form: "badge",
      flip: false,
      scale,
      x: icon2.x + (icon2.width - size) / 2,
      y: icon2.y + (icon2.height - size) / 2,
      width: size,
      height: size,
      x0: size / 2 - 375 * scale,
      y0: size / 2 - 177 * scale
    };
  }
  const signatureDuration = { side: 3760, peek: 3540, badge: 2220, chip: 0, stage: 0 };
  function grip(x, y, mirror, t2, flex) {
    return { x, y, mirror, reach: ease(t2, 0, 200), curl: clamp(ease(t2, 128, 336) - flex) };
  }
  function sideLook(p, t2, gain, enter, reacting) {
    const hand = enter ? t2 - 55 : 500;
    const lean = enter ? ease(t2, 212, 918) : 1;
    const decay = 1 - ease(t2, 3090, signatureDuration.side);
    const bounce = enter ? spring(t2, 775, 595, 327) * decay : 0;
    const look = hold(t2, 506, 1010, 1380, 1860);
    const follow = hold(t2, 1209, 1600, 2100, 2530);
    const happy = hold(t2, 1890, 2330, 2930, 3590);
    const retreat = hold(t2, 1250, 1640, 1690, 2330);
    const back = enter ? 1 - ease(t2, 1055, 1740) : hold(t2, 60, 665, 1020, 1660);
    const hop = spring(t2, 1520, 568, 391) * decay;
    const ear = spring(t2, 1700, 476, 432) * decay;
    const angle = -31 + (1 - lean) * 19 + gain * (6 * retreat - 4 * happy - 4.5 * bounce);
    const offset = {
      dx: 39 + 180 * (1 - lean) + gain * (19 * retreat - 9 * bounce - 12 * happy),
      dy: 9 + (1 - lean) * 28 + gain * (6 * look - 5 * happy),
      rim: {
        kind: "side",
        angle: radians(angle),
        grips: [grip(sideEdge, 290, false, hand, 0.15 * look)],
        bunny: {
          x: 432 + 106 * back - gain * (11 * hop + 9 * happy),
          y: 393 + 28 * back - gain * (14 * hop + 5 * happy),
          angle: radians(-25 + 20 * back + 6 * ear * gain)
        }
      }
    };
    p.tilt += 9 * lean;
    if (!reacting) {
      p.tilt += gain * (6 * follow - 7 * happy + 4 * bounce);
      p.gazeX += 0.83 * look + 0.17 * follow;
      p.gazeY += 0.65 * look + 0.95 * follow;
      p.nod += 3 * follow - 3 * happy;
      p.wonder = 0.76 * follow;
      p.blush += 0.78 * happy;
      p.smile = Math.max(p.smile, happy);
      shut(p, Math.max(blink(t2, 1185), hold(t2, 2240, 2400, 2680, 2930)));
      p.bunnyEyes = hold(t2, 2420, 2570, 2820, 3040);
      p.earL += 20 * ear * gain;
      p.earR -= 19 * spring(t2, 1780, 421, 380) * gain * decay;
      p.ribbon -= 4 * follow;
      const flash = hold(t2, 1710, 1980, 2040, 2580) * gain;
      if (flash > 0) offset.star = { x: 333, y: 370 - 18 * flash, size: 17 * flash };
    }
    return offset;
  }
  function peekOver(p, t2, gain, enter, reacting) {
    const lift = enter ? ease(t2, 374, 1100) : 1;
    const decay = 1 - ease(t2, 3140, signatureDuration.peek);
    const springUp = enter ? spring(t2, 982, 522, 314) * decay : 0;
    const check = hold(t2, 764, 1170, 1450, 1930);
    const tuck = hold(t2, 1490, 1905, 2e3, 2570);
    const rise = hold(t2, 2070, 2580, 2760, 3300);
    const settle = spring(t2, 2480, 464, 314) * decay;
    const smile = hold(t2, 2040, 2430, 3010, 3520);
    const offset = {
      dx: gain * (-17 * check + 14 * rise),
      dy: 23 + 263 * (1 - lift) + gain * (77 * tuck - 18 * check - 19 * springUp - 17 * rise - 11 * settle),
      rim: {
        kind: "peek",
        angle: 0,
        grips: [
          grip(292, topEdge, false, enter ? t2 - 25 : 500, 0.12 * check),
          grip(467, topEdge, true, enter ? t2 - 152 : 500, 0.22 * tuck)
        ]
      }
    };
    if (!reacting) {
      p.tilt += gain * (-8 * check + 9 * rise + 2.9 * settle);
      p.ribbon += 4 * (rise - check);
      p.gazeX += 0.91 * (rise - check);
      p.gazeY += 0.79 * (check + rise);
      p.wonder = 0.95 * check;
      p.smile = Math.max(p.smile, smile);
      p.blush += 0.79 * smile;
      shut(p, Math.max(blink(t2, 1270), hold(t2, 1660, 1820, 2070, 2240)));
      const flash = hold(t2, 2230, 2480, 2650, 3110) * gain;
      if (flash > 0) offset.star = { x: 540, y: 140 - 26 * flash, size: 19 * flash };
    }
    return offset;
  }
  function perform(p, form, t2, activity, enter = true, reacting = false) {
    const gain = activity === "quiet" ? 0.58 : activity === "lively" ? 1 : 0.81;
    const offset = { dx: 0, dy: 0 };
    if (form === "side" || form === "peek") {
      const end = signatureDuration[form];
      const at = clamp(t2, 0, end);
      const pose = form === "side" ? sideLook : peekOver;
      return pose(p, at, gain, enter && at < end, reacting);
    }
    if (form === "badge" && t2 >= 0 && t2 < signatureDuration.badge) {
      const track = ease(t2, 65, 1065);
      const focus = hold(t2, 0, 164, 1050, 1330);
      const wink = hold(t2, 950, 1110, 1460, 1720);
      const arc = Math.sin(track * Math.PI);
      const smile = hold(t2, 706, 1180, 1630, 2150);
      p.gazeX += (2 * track - 1) * focus;
      p.gazeY -= 0.86 * arc;
      p.tilt += gain * ((track - 0.5) * 13 * focus - 10 * wink);
      p.nod += 4 * arc - 6 * wink;
      p.sparkle = Math.max(p.sparkle, focus);
      p.lidL = Math.max(p.lidL, wink);
      p.lidR *= 1 - wink;
      p.smile = Math.max(p.smile, smile);
      p.blush += smile * 0.96;
      p.playful = wink;
      offset.star = { x: 301 + 147 * track, y: 161 - 53 * arc, size: 23 * hold(t2, 0, 206, 1160, 1540) };
    }
    return offset;
  }
  const neck = { x: 373, y: 244 };
  const waist = { x: 373, y: 372 };
  const wavingPalm = { x: 441, y: 480, width: 0.627, height: 0.555 };
  const hatGrip = {
    left: { cuff: { x: 435, y: 325 }, elbow: { x: 414, y: 453 }, wrist: { x: 276, y: 198 } },
    right: { cuff: { x: 782, y: 325 }, elbow: { x: 801, y: 453 }, wrist: { x: 487, y: 194 } }
  };
  const seatedLegs = {
    left: { hip: { x: 316, y: 435 }, knee: { x: 301, y: 514 }, ankle: { x: 277, y: 646 }, toe: { x: 261, y: 703 } },
    right: { hip: { x: 366, y: 438 }, knee: { x: 350.5, y: 517 }, ankle: { x: 362, y: 646 }, toe: { x: 337, y: 708 } }
  };
  function legJoints(side, p) {
    const base = seatedLegs[side];
    const left = side === "left";
    const kick = left ? p.legL : p.legR;
    const lift = clamp((left ? p.kneeL : p.kneeR) + 0.22 * Math.abs(kick), 0, 11);
    const thigh = radians(clamp(p.sway + 0.13 * (p.legL + p.legR) + 0.1 * kick, -10.5, 10.5));
    const knee = rotatePoint(base.knee, base.hip, thigh);
    knee.y -= lift;
    const shin = radians(kick * 0.62) + 0.19 * thigh;
    const length2 = 1 - 0.043 * clamp((kick / 12) ** 2);
    const ankle = rotatePoint({
      x: knee.x + base.ankle.x - base.knee.x,
      y: knee.y + (base.ankle.y - base.knee.y) * length2
    }, knee, shin);
    const shoe = shin + radians(left ? p.toeL : p.toeR);
    const toe = rotatePoint({
      x: ankle.x + base.toe.x - base.ankle.x,
      y: ankle.y + base.toe.y - base.ankle.y
    }, ankle, shoe);
    return { base, knee, ankle, toe, thigh, shin, shoe, length: length2, lift };
  }
  function leg(c, art, left, joints) {
    const { base, knee, ankle, thigh, shin, shoe, length: length2, lift } = joints;
    c.save();
    c.translate(knee.x, knee.y);
    c.rotate(thigh);
    c.scale(1, 1 - lift / (base.knee.y - base.hip.y));
    c.translate(-base.knee.x, -base.knee.y);
    stamp(c, left ? art.thighL : art.thighR);
    c.restore();
    c.save();
    c.translate(knee.x, knee.y);
    c.rotate(shin);
    c.scale(1, length2);
    c.translate(-base.knee.x, -base.knee.y);
    stamp(c, left ? art.shinL : art.shinR);
    c.restore();
    c.save();
    c.translate(ankle.x, ankle.y);
    c.rotate(shoe);
    c.translate(-base.ankle.x, -base.ankle.y);
    stamp(c, left ? art.footL : art.footR);
    c.restore();
  }
  function seatedLegsAndSkirt(c, art, p) {
    const left = legJoints("left", p), right = legJoints("right", p);
    stamp(c, art.lining);
    leg(c, art, false, right);
    leg(c, art, true, left);
    stamp(c, p.left.rise || p.left.carry ? art.uncoveredSkirt : art.skirtBase);
    c.save();
    c.translate(
      (left.knee.x - left.base.knee.x + right.knee.x - right.base.knee.x) * 0.079,
      -0.19 * (left.lift + right.lift)
    );
    rotateAt(c, { x: 325, y: 490 }, radians((left.lift - right.lift) * 0.17));
    stamp(c, art.lace);
    c.restore();
  }
  function touchesLeg(point, p) {
    for (const side of ["left", "right"]) {
      const { ankle, knee, toe, shoe } = legJoints(side, p);
      const foot = rotatePoint(point, toe, -shoe);
      if (((foot.x - toe.x) / 39) ** 2 + ((foot.y - toe.y) / 31) ** 2 <= 1) return true;
      const t2 = clamp((point.y - knee.y) / (ankle.y - knee.y), 0, 1.29);
      if (point.y <= ankle.y + 38 && Math.abs(point.x - (knee.x + (ankle.x - knee.x) * t2)) < 31) return true;
    }
    return false;
  }
  function chestShift(p) {
    return clamp(-0.42 * p.breath + 0.12 * p.nod, -3.4, 2.6);
  }
  function chestAngle(p) {
    return radians(clamp(p.lean * 0.94, -2.45, 2.45));
  }
  function chestScale(p) {
    return 1 + 38e-4 * clamp(0.72 * p.breath - p.nod - 3, 0, 15);
  }
  function chestTransform(c, p) {
    c.translate(0, chestShift(p));
    rotateAt(c, waist, chestAngle(p));
    c.translate(0, waist.y);
    c.scale(1, chestScale(p));
    c.translate(0, -waist.y);
  }
  function headTranslation(p, point) {
    return {
      x: (point?.x ?? 0) + p.tilt * 0.32 + p.lean * 2.2,
      y: (point?.y ?? 0) + p.nod - p.breath * 0.72
    };
  }
  function headPoint(point, pose) {
    const offset = headTranslation(pose);
    return rotatePoint({ x: point.x - offset.x, y: point.y - offset.y }, neck, -radians(pose.tilt));
  }
  function headPosition(point, pose) {
    return headTranslation(pose, rotatePoint(point, neck, radians(pose.tilt)));
  }
  function headTransform(c, p) {
    const offset = headTranslation(p);
    c.translate(offset.x, offset.y);
    rotateAt(c, neck, radians(p.tilt));
  }
  function neckJoints(p) {
    const jaw = (x, y) => {
      const q = headTranslation(p, rotatePoint({ x, y }, neck, radians(p.tilt)));
      const local = rotatePoint({ x: q.x, y: q.y - chestShift(p) }, waist, -chestAngle(p));
      return { x: local.x, y: waist.y + (local.y - waist.y) / chestScale(p) };
    };
    return {
      left: jaw(367.5, 249.9),
      chin: jaw(372, 251),
      right: jaw(399, 239.5),
      collarL: { x: 367.5, y: 255.8 },
      collarR: { x: 399.2, y: 249.8 }
    };
  }
  function throat(c, p) {
    const { left, right, chin, collarL, collarR } = neckJoints(p);
    const x1 = left.x, x2 = right.x;
    const y1 = Math.min(left.y - 8, collarL.y - 10);
    const y2 = Math.min(right.y - 8, collarR.y - 10);
    c.save();
    c.lineCap = "round";
    const edgeL = `M${x1} ${y1} Q${collarL.x} ${(y1 + collarL.y) / 2} ${collarL.x} ${collarL.y}`;
    const edgeR = `M${x2} ${y2} Q${collarR.x} ${(y2 + collarR.y) / 2} ${collarR.x} ${collarR.y}`;
    const skin = new Path2D(edgeL);
    skin.lineTo(361, 259);
    skin.lineTo(371, 273);
    skin.lineTo(403, 251);
    skin.lineTo(collarR.x, collarR.y);
    skin.quadraticCurveTo(collarR.x, (y2 + collarR.y) / 2, x2, y2);
    skin.closePath();
    c.fillStyle = gradient(c, 367, 242, 382, 268, "#b97b59", "#dfa382", "#efbf9e");
    c.fill(skin);
    c.save();
    c.clip(skin);
    c.translate(chin.x, chin.y);
    c.rotate(radians(p.tilt) - chestAngle(p));
    shape(
      c,
      "M-28 -25H38V-16Q20 -2 4 8Q-13 5 -28 -6Z",
      gradient(c, 0, -4, 3, 8, "#753827cf", "#a15a3c94", "#ac674517")
    );
    c.restore();
    shape(c, edgeL + edgeR, null, "#6b3929", 1.4);
    c.restore();
  }
  function hair(c, art, p) {
    const sway = clamp(-0.45 * p.tilt + 0.61 * p.ribbon, -6, 6);
    c.save();
    rotateAt(c, { x: 481, y: 192 }, radians(sway * 1.8));
    stamp(c, art.hatTail);
    c.restore();
    c.save();
    rotateAt(c, { x: 280, y: 168 }, radians(Math.min(0.9, sway * 0.55)));
    stamp(c, art.strand);
    c.restore();
    stamp(c, art.head);
  }
  function bow(c, art, p) {
    stamp(c, art.jacket);
    for (const side of ["left", "right"]) {
      c.save();
      const angle = p.ribbon + 1.34 * p.lean + (side === "left" ? 0.6 : -0.68) * p.breath;
      rotateAt(c, { x: side === "left" ? 369 : 373, y: 285 }, radians(angle));
      stamp(c, side === "left" ? art.bowL : art.bowR);
      c.restore();
    }
  }
  const strapTop = { x: 382, y: 375 };
  const buckle = { x: 407, y: 409 };
  const hinge = { x: 409, y: 413 };
  const toyPivot = { x: 448, y: 436 };
  function satchelJoints(p, tuck = ease(p.left.carry, 0.03, 0.52) * (1 - 0.6 * p.bookLift)) {
    const top = rotatePoint({ x: strapTop.x, y: waist.y + (strapTop.y - waist.y) * chestScale(p) }, waist, chestAngle(p));
    top.y += chestShift(p);
    const dx = 17 * tuck, dy = 4 * tuck, angle = 0.11 * tuck;
    const end = rotatePoint(buckle, hinge, angle);
    return { top, end: { x: end.x + dx, y: end.y + dy }, dx, dy, angle, tuck };
  }
  function shoulderStrap(c, art, bag) {
    c.save();
    c.beginPath();
    c.rect(350, bag.top.y - 1.5, 106, 64);
    c.clip();
    sleeve(c, art.strap, strapTop, buckle, bag.top, bag.end, 1);
    c.restore();
  }
  function rabbit(c, art, p, bag, detached = false) {
    c.save();
    c.translate(bag.dx, bag.dy);
    rotateAt(c, hinge, bag.angle);
    stamp(c, art.satchel);
    if (detached) {
      c.restore();
      return;
    }
    c.save();
    c.clip(art.satchelOutline);
    c.translate(1.3, 3.7 - 0.74 * p.bunnyLift);
    rotateAt(c, toyPivot, radians(p.bunnyTilt));
    c.globalAlpha = 0.34 - clamp(p.bunnyLift / 17) * 0.24;
    stamp(c, art.rabbitShade);
    c.restore();
    toy(c, art, p);
    c.restore();
  }
  function toy(c, art, p) {
    c.save();
    c.translate(0, -p.bunnyLift);
    rotateAt(c, toyPivot, radians(p.bunnyTilt));
    c.save();
    rotateAt(c, { x: 424, y: 391 }, radians(p.earL));
    stamp(c, art.rabbitL);
    c.restore();
    c.save();
    rotateAt(c, { x: 448, y: 385 }, radians(p.earR));
    stamp(c, art.rabbitR);
    c.restore();
    stamp(c, art.bunny);
    if (p.bunnyEyes > 0.03) {
      c.save();
      c.globalAlpha = p.bunnyEyes;
      oval(c, 436.5, 413.3, 4.4, 5.8, "#fbf1e8");
      oval(c, 458.3, 407.8, 4.1, 5.3, "#f5e3d4");
      shape(c, "M433.3 413Q436.5 416 439.2 412M455.3 408Q458.5 410 461 406", null, "#493122", 1.65);
      c.restore();
    }
    c.restore();
  }
  function curlingHand(c, a, left) {
    const turn = ease(a.rise, 0.01, 0.5);
    const flex = (delay) => ease(a.curl, delay, 0.68 + delay);
    const fold = flex(0.065);
    const index = -47.5 + 15 * flex(0.09);
    const middle = -49 + 15.8 * flex(0.056);
    const ring = -45 + 14 * flex(0.022);
    const small = -39.5 + 12 * flex(0);
    const spread = 1 - ease(a.curl, 0, 0.35);
    const thumb = -24.2 + (left ? 0.8 : 2.2) * fold - spread * 4.1;
    const web = -22.5 + 4.8 * spread;
    const tuck = -2.9 * fold + 1.5 * spread;
    c.save();
    const unfurl = ease(a.rise, 0, 0.12);
    const width = 0.53 + 0.16 * unfurl + (left ? 0.26 : 0.3) * turn;
    c.scale((left ? 1 : -1) * width, 0.93 + 0.07 * unfurl);
    const skin = gradient(c, -11, -35, 9, 1, "#ffebd3", "#fff0de", "#ffdec6", "#e8a482");
    shape(
      c,
      `M-9.6 7C-9 -3 -16 -7 -17.7 -14
    Q${-20 - 5 * spread} -19 ${-17 - spread * 7.5} ${thumb + 2}
    C${-16 - spread * 9} ${thumb - 2} ${-14 - spread * 5} ${thumb - 2} ${-13.4 - spread * 3} ${thumb + spread * 2}
    Q${-13 - 3 * spread} ${thumb + 4 * spread} ${-14 + spread} ${web}
    Q${-14 + tuck} -28 ${-12 + tuck} ${index + 6}
    C${-12 + tuck} ${index} ${-9 + tuck} ${index - 2} ${-5 + tuck} ${index + 1.4}
    Q${-1.5 + tuck} ${middle - 2.5} ${3 + tuck} ${middle + 1.6}
    Q${9 + tuck} ${ring - 1.7} ${11 + tuck} ${ring + 3.7}
    C${14 + tuck} ${small + 0.6} 16.8 ${small + 4.2} 16 ${small + 7}
    L15.2 -17Q14.8 -13 11 -7Q9 -3 9.3 6Z`,
      skin,
      "#905438",
      1.36
    );
    shape(c, `M-14 ${web}Q-14 -18 -10 -13Q-14 -13 -16 -16Q-15 -12 -12 -9
    Q-5 -3 11 -10Q8 -4 9 4L-9 4C-8 -4 -16 -8 -17 -13Q-19 -20 -14 ${web}Z`, "#ca6c4e49");
    shape(c, `M-13.4 ${web}Q-14 -17 -9.2 -12.6Q-15.4 -16 -14.7 ${web}Z`, "#aa6047b5");
    shape(c, `M${-17 - spread * 6.5} ${thumb + 4.4}q0 -3 2.6 -4q-1.5 2 -0.8 5Z`, "#fff2e5");
    for (const [x, y, end] of [[-5, index + 1, -25], [3, middle + 1.2, -24], [11, ring + 3, -21]]) {
      const top = x + tuck;
      const tip = end - 2 * fold;
      shape(c, `M${top - 0.8} ${y}Q${top - 0.7} ${y + 4} ${x - 0.5} ${tip}
      Q${top + 1} ${y + 5} ${top + 0.75} ${y - 0.3}Z`, "#a86046bb");
      shape(c, `M${top - 4} ${y + 1.1}l1.9 0.4`, null, "#fffaf0", 1.3);
    }
    shape(c, "M-7 -23Q-4 -16 -2 -16Q-5 -16 -7 -23ZM3 -19Q5 -15 9 -14Q5 -14 3 -19Z", "#db8e6f69");
    c.restore();
  }
  const between = (a, b, t2) => a + (b - a) * t2;
  const length = (from, to) => Math.hypot(to.y - from.y, to.x - from.x);
  function polar(from, to, side) {
    const a = Math.atan2(side * (to.x - from.x), to.y - from.y);
    return a < -Math.PI / 2 ? a + Math.PI * 2 : a;
  }
  function along(start2, side, angle, radius) {
    return { x: start2.x + side * Math.sin(angle) * radius, y: start2.y + Math.cos(angle) * radius };
  }
  function readingArm(segment2, side, k, p) {
    const left = side === "left";
    const { shoulder, elbow, wrist } = segment2;
    const gather = ease(k, left ? 0 : 0.05, left ? 0.49 : 0.55);
    const turn = Math.sin(Math.PI * p.page);
    const inwards = left ? 1 : -1;
    const raise = p.bookLift * ease(k, 0.55, 0.92);
    const arc = Math.sin(raise * Math.PI);
    const roll = radians(p.bookRoll * p.book);
    const lift = p.book * (6 + 1.15 * p.breath + 2.8 * turn);
    const mid = 356 + 10 * raise + 6 * arc + 1.9 * p.book * Math.sin(radians(p.tilt * 9));
    const grip2 = {
      x: between(wrist.x, mid - inwards * 62.5 * Math.cos(roll), gather),
      y: wrist.y - 31 * k - lift + 4.8 * Math.sin(Math.PI * k) - 137 * raise - inwards * 62.5 * Math.sin(roll)
    };
    const cradle = ease(raise, 0, 0.39) - ease(raise, 0.48, 0.99);
    const tuck = ease(raise, 0.44, 1);
    const reach = Math.sin(Math.PI * gather);
    return {
      shoulder,
      elbow: {
        x: between(elbow.x, left ? 296 : 447, gather) - inwards * (4 * reach + (left ? 28 : 17) * cradle + 10 * tuck),
        y: between(elbow.y, left ? 370 : 368, k) - lift * 0.33 + 4 * tuck - inwards * 19 * Math.sin(roll)
      },
      wrist: grip2,
      hand: -inwards * radians(143 * ease(k, 0, 0.32)) + roll,
      roll: 0
    };
  }
  function armJoints(segment2, side, arm, p) {
    const sign = side === "left" ? -1 : 1;
    const { shoulder, elbow, wrist } = segment2;
    if (arm.carry > 0) return readingArm(segment2, side, arm.carry, p);
    const k = arm.rise;
    if (k <= 0) return { shoulder, elbow, wrist, hand: 0, roll: 0 };
    const endElbow = { x: elbow.x + sign * arm.elbowOut / k, y: elbow.y - arm.elbowUp / k };
    const grip2 = arm.grip > 0;
    let endWrist;
    if (grip2) {
      const rim = rotatePoint(hatGrip[side].wrist, neck, radians(p.tilt));
      endWrist = headTranslation(p, rim);
    } else {
      endWrist = { x: wrist.x + sign * arm.out / k, y: wrist.y - arm.up / k };
    }
    const shrug = clamp((elbow.y - endElbow.y) / 112);
    const endShoulder = { x: shoulder.x + p.lean * 1.2 + sign * 2.5 * shrug, y: shoulder.y - 8.7 * shrug - p.breath * 0.28 };
    const base = { x: between(shoulder.x, endShoulder.x, k), y: between(shoulder.y, endShoulder.y, k) };
    const arc = Math.sin(k * Math.PI);
    const upper = between(polar(shoulder, elbow, sign), polar(endShoulder, endElbow, sign), k - arc * 0.082);
    const bend = along(base, sign, upper, between(length(shoulder, elbow), length(endShoulder, endElbow), k));
    const start2 = polar(elbow, wrist, sign);
    const inward = arm.curl > 0;
    const finish = inward ? Math.atan2(sign * (endWrist.x - endElbow.x), endWrist.y - endElbow.y) : polar(endElbow, endWrist, sign);
    const lower = between(start2, finish, k + (grip2 ? 0.11 : inward ? 0.034 : 0.063) * arc);
    const scoop = inward ? (1 - (1 - clamp(k / 0.18)) ** 2) * (1 - ease(k, 0.18, 0.46)) : 0;
    const depth = (grip2 ? 0.425 : inward ? 0.268 : 0.165) * arc * arc + 0.298 * scoop;
    const reach = between(length(elbow, wrist), length(endElbow, endWrist), k) * (1 - depth);
    const palm = along(bend, sign, lower, reach);
    if (inward) {
      const release = (radians(60) - start2) * (1 - ease(k, 0.03, 0.33));
      return {
        shoulder: base,
        elbow: bend,
        wrist: palm,
        hand: -sign * (Math.PI + lower + release + radians(arm.hand)),
        roll: 0
      };
    }
    const roll = -sign * (lower - start2) * 0.42;
    const resting = sign * radians(grip2 ? 122 : 93) + roll;
    const turn = -sign * (radians(arm.hand) + lower - finish) + (grip2 ? radians(p.tilt * k) : 0);
    return {
      shoulder: base,
      elbow: bend,
      wrist: palm,
      hand: between(resting, turn, ease(k, 0.08, 0.52)),
      roll
    };
  }
  const fingerMotion = [
    { length: 0.81, thickness: 1.18, flex: 0, fan: 0, bend: 0, tuck: 11 },
    { length: 0.835, thickness: 1.16, flex: 0.26, fan: -1, bend: 4, tuck: 0 },
    { length: 0.81, thickness: 1.18, flex: 0.31, fan: -0.5, bend: 7, tuck: -10 },
    { length: 0.78, thickness: 1.2, flex: 0.425, fan: -1, bend: 10, tuck: -26 }
  ];
  function palmPose(a) {
    const turn = ease(a.palm, 0, 0.71);
    const gathered = 1 - ease(a.palm, 0.05, 0.88);
    return {
      width: between(0.538, wavingPalm.width, turn),
      height: wavingPalm.height,
      tucked: 1 - turn,
      gathered,
      fold: clamp(a.fold + 0.18 * gathered)
    };
  }
  function openHand(c, art, j, a, sign, pressed) {
    const { x, y } = wavingPalm;
    const { width, height, tucked, gathered, fold } = palmPose(a);
    c.translate(-sign * 1.4 * pressed, 1.4 * pressed);
    c.rotate(j.hand + sign * (0.087 * pressed - 0.046 * tucked));
    c.scale(-sign * width, height);
    c.translate(-x, -y);
    const across = -0.404;
    const dx = Math.cos(across), dy = Math.sin(across);
    for (const [i, finger] of art.fingers.entries()) {
      const { base, tip } = finger;
      const d = fingerMotion[i];
      const inset2 = 0.395 * pressed * (dx * (base.x - x) + dy * (base.y - y));
      const angle = Math.atan2(tip.y - base.y, tip.x - base.x);
      const swing2 = radians(d.fan + d.bend * fold + d.tuck * gathered);
      c.save();
      c.translate(base.x - dx * inset2, base.y - dy * inset2);
      c.rotate(angle - swing2);
      c.scale(d.length * (1 - d.flex * fold), d.thickness);
      c.rotate(-angle);
      c.translate(-base.x, -base.y);
      stamp(c, finger.art);
      c.restore();
    }
    c.translate(x, y);
    c.rotate(across);
    c.scale(1 - 0.29 * pressed, 1);
    c.rotate(-across);
    c.translate(-x, -y);
    stamp(c, art.raisedHand.palm);
    c.translate(455 - 6 * tucked - 34 * pressed, 450 + 4 * tucked + 21 * pressed);
    c.rotate(radians(-60 * tucked - 15 * pressed));
    c.scale(1.08 + 0.15 * pressed, 0.95 - 0.13 * tucked);
    c.translate(-455, -450);
    stamp(c, art.raisedHand.thumb);
  }
  function rightFingertip(j) {
    const { base, tip } = raisedIndex;
    const reach = fingerMotion[0].length;
    const { x, y, width, height } = wavingPalm;
    return rotatePoint({
      x: j.wrist.x + (x - between(base.x, tip.x, reach)) * width,
      y: j.wrist.y + (between(base.y, tip.y, reach) - y) * height
    }, j.wrist, j.hand);
  }
  function sleeveBlend(a) {
    const t2 = a.carry > 0 ? a.carry / 0.036 : a.rise / 0.02;
    const swap = a.carry === 0 && a.grip === 0 && a.curl === 0 ? t2 * 2.5 : t2;
    return {
      support: 1 - ease(swap, 0.5, 1),
      moving: ease(swap, 0, 0.5),
      pressed: 1 - ease(t2, 0.6, 5)
    };
  }
  function sleeveFit(j, side, a) {
    const { support, moving, pressed } = sleeveBlend(a);
    return {
      support,
      moving,
      pressed,
      elbow: { x: j.elbow.x + (side === "left" ? 10 : -10) * pressed, y: j.elbow.y },
      upperWidth: 0.66 + 0.014 * pressed,
      lowerWidth: a.grip > 0 ? 0.68 : a.carry > 0 ? 0.665 + 0.02 * pressed : 0.694,
      cuffDepth: a.grip > 0 ? 41 : a.carry > 0 ? 0 : 34
    };
  }
  function sleeve(c, art, a, b, from, to, width, cuff = 0) {
    const size = length(a, b);
    const reach = length(from, to);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const rim = Math.abs(width) * cuff;
    c.save();
    c.translate(from.x, from.y);
    c.rotate(Math.atan2(to.y - from.y, to.x - from.x));
    if (cuff) {
      c.save();
      c.beginPath();
      c.rect(-65, -75, 66 + rim, 150);
      c.clip();
      c.scale(Math.abs(width), width);
      c.rotate(-angle);
      c.translate(-a.x, -a.y);
      stamp(c, art);
      c.restore();
      c.beginPath();
      c.rect(rim - 0.5, -75, 230, 150);
      c.clip();
    }
    c.translate(rim, 0);
    c.scale((reach - rim) / (size - cuff), width);
    c.translate(-cuff, 0);
    c.rotate(-angle);
    c.translate(-a.x, -a.y);
    stamp(c, art);
    c.restore();
  }
  function underarm(c, art, j, elbow, flip, a) {
    const reach = length(j.shoulder, elbow);
    const ux = flip * (elbow.x - j.shoulder.x) / reach;
    const uy = (elbow.y - j.shoulder.y) / reach;
    const low = ease(uy, 0.28, 0.95);
    const held = low * (1 - ease(a.rise + a.carry, 0.03, 0.23));
    const run = reach * (0.46 + 0.39 * low + 0.14 * held);
    const x = ux * run - uy * 23, y = uy * run + ux * 23;
    const side = flip < 0 ? -3 : -16;
    const hem = 42 + 47 * low + 27 * held;
    c.save();
    c.translate(j.shoulder.x, j.shoulder.y);
    c.scale(flip, 1);
    const path = new Path2D();
    path.moveTo(-34, -2);
    path.lineTo(0, -10);
    path.lineTo(ux * run, uy * run);
    path.lineTo(x, y);
    path.bezierCurveTo(x - ux * 20, y - uy * (15 - 10 * held), side + 8, 23 + 33 * low + 42 * held, side - 7, hem);
    path.lineTo(-34, hem);
    path.closePath();
    c.clip(path);
    c.drawImage(art.upper.bitmap, 25, 61, 57, 77, -35, -15, 118, 136);
    c.fillStyle = gradient(c, -17, 43, 26, 39, "#11162944", "#19192c66", "#26243422");
    c.fillRect(-36, -13, 112, 133);
    c.strokeStyle = "#161427d6";
    c.lineWidth = 2.7;
    c.stroke(path);
    c.restore();
  }
  function upperArm(c, art, side, j, pose) {
    const a = pose[side];
    const { support, moving, elbow, upperWidth } = sleeveFit(j, side, a);
    if (support > 0) {
      c.save();
      c.globalAlpha *= support;
      stamp(c, art[side].support);
      c.restore();
    }
    if (!moving) return;
    c.save();
    c.globalAlpha *= moving;
    const world = c.getTransform();
    chestTransform(c, pose);
    c.clip(art.sleeveOpening);
    c.setTransform(world);
    const flip = side === "left" ? -1 : 1;
    underarm(c, art, j, elbow, flip, a);
    sleeve(c, art.upper, { x: 722, y: 460 }, { x: 732, y: 565 }, j.shoulder, elbow, flip * upperWidth);
    c.restore();
  }
  function forearm(c, art, side, j, a) {
    const { moving, pressed, elbow, lowerWidth, cuffDepth } = sleeveFit(j, side, a);
    if (!moving) return;
    const left = side === "left";
    const sign = left ? -1 : 1;
    c.save();
    c.globalAlpha *= moving;
    c.save();
    c.translate(j.wrist.x, j.wrist.y);
    if (a.carry > 0) {
      const dy = clamp((elbow.y - j.wrist.y) / 4, -5, 6);
      const open = 1 - ease(a.carry, 0.22, 0.29);
      oval(c, sign * (5 - 2.8 * open), dy, 10.4 + 2.3 * open, 10.2 + 0.8 * open, "#272431");
    } else oval(c, 0, 0, 10.1, 10.2, "#f7c9aa");
    if (a.curl > 0) {
      c.rotate(j.hand);
      curlingHand(c, a, left);
    } else if (a.grip > 0.09) {
      c.rotate(j.hand);
      c.scale(0.62, 0.45 + 0.11 * ease(a.grip, 0.09, 0.74));
      const { cuff } = hatGrip[side];
      c.translate(-cuff.x, -cuff.y);
      stamp(c, art.hatHands[side]);
    } else if (a.carry === 0 && a.grip === 0) {
      openHand(c, art, j, a, sign, pressed);
    } else if (a.carry < 0.26) {
      const close = ease(a.carry, 0.155, 0.25);
      c.globalAlpha *= 1 - ease(a.carry, 0.245, 0.26);
      c.rotate(a.carry ? j.hand : j.roll);
      c.scale(sign * (1.02 - 0.53 * close), 1.08 - 0.38 * close);
      if (a.carry > 0) oval(c, 0, 1, 9, 8.5, "#efbd9c");
      c.translate(-511, -465);
      stamp(c, art.liftingHand);
    }
    c.restore();
    if (a.grip > 0) {
      const grip2 = hatGrip[side];
      sleeve(c, art.hatSleeves[side], grip2.cuff, grip2.elbow, j.wrist, elbow, lowerWidth, cuffDepth);
    } else if (a.carry > 0) {
      const depth = 1 - ease(length(elbow, j.wrist), 35, 69);
      if (depth > 0) {
        c.save();
        c.globalAlpha *= depth;
        c.translate(elbow.x, elbow.y);
        c.scale(sign, 1);
        c.beginPath();
        c.ellipse(0, 0, 23.4, 22, 0, 0, Math.PI * 2);
        c.clip();
        c.drawImage(art.upper.bitmap, 25, 71, 67, 70, -24, -23, 48, 46);
        c.restore();
      }
      sleeve(c, art.lapSleeve, { x: 498, y: 609 }, { x: 484, y: 695 }, elbow, j.wrist, -sign * lowerWidth);
      const slope = Math.atan2(elbow.y - j.wrist.y, sign * (elbow.x - j.wrist.x));
      const tipped = ease(slope, -0.9, 1.17);
      c.translate(j.wrist.x, j.wrist.y + 4.5 * ease(slope, 0.5, 1.22));
      c.rotate(sign * (0.86 * slope + 0.85));
      c.scale(-sign * 0.65, 0.65 - 0.18 * tipped);
      c.translate(-482, -703 + 8 * tipped);
      stamp(c, art.lapCuff);
    } else {
      sleeve(c, art.puff, { x: 443, y: 486 }, { x: 455, y: 594 }, j.wrist, elbow, -sign * lowerWidth, cuffDepth);
    }
    c.restore();
  }
  const LOWER_BOOK_MS = 314;
  class MascotPlayer {
    constructor(activity = "normal") {
      this.activity = activity;
    }
    active = null;
    time = 0;
    elapsed = 0;
    attention = atRest;
    target;
    touch;
    impulse = 0;
    release;
    get action() {
      return this.active;
    }
    lookAt(point) {
      this.target = point;
    }
    // Coordinates stay in the original artwork even when the host resizes.
    pet(point) {
      if (!point || this.active !== "pat") {
        this.touch = void 0;
        return;
      }
      const x = clamp((point.x - 380) / 90, -1, 1);
      const y = clamp((point.y - 104) / 92, -1, 1);
      if (this.touch) this.impulse = Math.min(1, this.impulse + Math.abs(x - this.touch.x) * 0.74);
      else this.attention = { ...this.attention, touch: { x, y } };
      this.touch = { x, y };
    }
    follow(dt) {
      const current = this.attention;
      const target = this.target;
      const dx = target ? (target.x - 370) / 178 : 0;
      const dy = target ? (target.y - 201) / 211 : 0;
      const look = { x: clamp(dx, -1, 1), y: clamp(dy, -1, 1) };
      const approach2 = (a, b, time) => b + (a - b) * Math.exp(-dt / time);
      const move = (a, b, time) => ({ x: approach2(a.x, b.x, time), y: approach2(a.y, b.y, time) });
      const close = approach2(current.close, target ? 1 - ease(Math.hypot(dx, dy), 0.46, 1.38) : 0, 218);
      this.attention = {
        eyes: move(current.eyes, look, target ? 57 : 163),
        face: move(current.face, look, target ? 244 : 355),
        close,
        visit: close > 0.08 ? current.visit + dt : 0,
        presence: approach2(current.presence, target ? 1 : 0, target ? 112 : 478),
        touch: this.touch ? move(current.touch, this.touch, 87) : current.touch,
        stroke: approach2(current.stroke, this.impulse, 84),
        held: current.held
      };
      this.impulse *= Math.exp(-dt / 383);
    }
    play(action, activity = this.activity) {
      this.release = this.active || this.release || activity !== this.activity ? this.frame().pose : void 0;
      this.activity = activity;
      this.elapsed = this.release ? -225 - LOWER_BOOK_MS * this.release.bookLift : 0;
      this.active = action;
      this.attention = { ...this.attention, touch: atRest.touch, stroke: 0, held: 0 };
      this.touch = void 0;
      this.impulse = 0;
    }
    seek(action, ms) {
      this.active = action;
      this.elapsed = clamp(ms, 0, action ? durations[action] : IDLE_PERIOD);
      this.time = this.elapsed;
      this.release = void 0;
      this.attention = atRest;
      this.target = this.touch = void 0;
      this.impulse = 0;
      return this.frame();
    }
    advance(ms) {
      const dt = Math.max(0, ms);
      this.time += dt;
      this.elapsed += dt;
      if (this.elapsed >= 0) this.release = void 0;
      if (this.touch && this.active === "pat" && this.elapsed > 1090) {
        this.attention = { ...this.attention, held: this.attention.held + this.elapsed - 1090 };
        this.elapsed = 1090;
      }
      if (this.active && this.elapsed >= durations[this.active]) {
        this.elapsed = 0;
        this.active = null;
      }
      if (dt > 0) this.follow(dt);
      return this.frame();
    }
    frame() {
      const elapsed = Math.max(0, this.elapsed);
      let pose = samplePose(this.time, this.active, elapsed, this.attention, this.activity);
      if (this.release) {
        pose = blendPose(this.release, pose, ease(this.elapsed, -225, 0));
        if (this.release.bookLift > 0) {
          const lift = this.release.bookLift;
          pose.bookLift = lift * (1 - ease(this.elapsed, -225 - LOWER_BOOK_MS * lift, -225));
        }
      }
      return { action: this.active, time: this.time, elapsed, pose };
    }
  }
  function mascotHit({ x, y }, pose) {
    if (x > 396 && x < 499 && y > 343 && y < 504) return "bunny";
    const face = pose ? headPoint({ x, y }, pose) : { x, y };
    const cheek = (cx, cy) => ((face.x - cx) / 21) ** 2 + ((face.y - cy) / 15) ** 2 < 1;
    if (cheek(340, 229)) return "leftCheek";
    if (cheek(399, 220)) return "rightCheek";
    if (((face.x - 382) / 117) ** 2 + ((face.y - 151) / 117) ** 2 < 1) return "head";
    if (y > 264 && y < 476 && Math.abs(x - 382) < 65 + (y - 264) * 0.36) return "sleeve";
    if (y >= 521 && (pose ? touchesLeg({ x, y }, pose) : y < 734 && x > 230 && x < 395)) return "shoes";
    return null;
  }
  const spark$1 = "M0 -11C1 -3 3 -1 8 0Q1 1 0 11Q-1 1 -8 0Q-1 -1 0 -11Z";
  const heart = "M0 9C-21 -4 -7 -14 0 -6C7 -14 21 -4 0 9Z";
  function book(c, art, pose, left, right, cover = true) {
    const carry2 = pose.left.carry;
    if (carry2 <= 0.216) return;
    const w = Math.min(pose.book, ease(carry2, 0.55, 0.73));
    const mid = (left.x + right.x) / 2;
    const y = (left.y + right.y) / 2;
    const roll = Math.atan2(right.y - left.y, right.x - left.x);
    const width = Math.hypot(right.x - left.x, right.y - left.y) / 197;
    if (cover && w > 5e-3) {
      c.save();
      c.translate(mid, y);
      c.rotate(roll);
      c.globalAlpha = ease(w, 0, 0.53);
      c.scale(width, 0.67 * (0.51 + 0.49 * w));
      c.translate(-575, -705);
      shape(c, "M491 647L567 663L650 645L642 719L567 739L506 721Z", "#282734");
      stamp(c, art.book);
      if (pose.page > 0 && pose.page < 1) {
        const lift = Math.sin(Math.PI * pose.page);
        const x = 568 + 77 * Math.cos(Math.PI * pose.page);
        const top = 638 - lift * 31;
        const paper = gradient(c, x, top, 568, 659, "#fff8e8", "#f4ddbf", "#fff6de");
        c.beginPath();
        c.moveTo(568, 660);
        c.quadraticCurveTo((568 + x) * 0.5 + 17 * lift, 629 - lift * 24, x, top);
        c.lineTo(x + 3, top + 5 + lift * 21);
        c.quadraticCurveTo((568 + x) * 0.5 + 8 * lift, 641 - 18 * lift, 568, 660);
        c.fillStyle = paper;
        c.fill();
        c.lineWidth = 1.65;
        c.strokeStyle = "#a87956";
        c.stroke();
      }
      c.restore();
    }
    for (const side of ["left", "right"]) {
      const point = side === "left" ? left : right;
      c.save();
      c.translate(point.x, point.y);
      c.globalAlpha = ease(carry2, 0.216, 0.249);
      const nudge = side === "right" ? Math.sin(Math.PI * ease(pose.page, 0, 0.54)) * w : 0;
      c.rotate(roll + (side === "left" ? 1 : -1) * (1 - ease(carry2, 0.21, 0.55)) * 0.53 + 0.14 * nudge);
      c.translate(-nudge, -1.9 * nudge);
      c.scale(0.64, 0.67);
      c.translate(side === "left" ? -482 : -670, -704);
      stamp(c, side === "left" ? art.holdL : art.holdR);
      c.restore();
    }
  }
  function patSatchel(c, art, wrist, weight) {
    if (weight <= 0.2) return;
    c.save();
    c.translate(wrist.x, wrist.y);
    c.rotate(-0.18);
    c.globalAlpha *= ease(weight, 0.2, 0.25);
    c.scale(0.64, 0.67);
    c.translate(-670, -704);
    stamp(c, art.holdR);
    c.restore();
  }
  function butterfly(c, t2, tip) {
    const opacity = ease(t2, 0, 327) * (1 - ease(t2, 5440, 5970));
    if (!opacity) return;
    const perched = ease(t2, 3500, 3810) - ease(t2, 4800, 5110);
    const point = flightAt(t2, tip);
    const past = flightAt(t2 - 35, tip);
    const beat = Math.cos(t2 / 48 - (Math.min(4800, Math.max(3810, t2)) - 3810) / 65);
    const width = 0.62 + 0.37 * beat;
    for (let i = 1; i <= 4; i++) {
      const trail = flightAt(t2 - 69 * i, tip);
      c.save();
      c.globalAlpha = opacity * (1 - perched) * (5 - i) * 0.17;
      c.translate(trail.x, trail.y + 2 * i + 5 * Math.cos(t2 / 140 + i));
      const s = 0.45 - 0.055 * i;
      c.scale(s, s);
      shape(c, spark$1, "#dda450");
      c.restore();
    }
    c.save();
    c.globalAlpha = opacity;
    c.translate(point.x, point.y);
    c.rotate(clamp((point.x - past.x) * 0.031, -0.62, 0.62) + 0.12 * Math.cos(t2 / 211));
    c.translate(0, -10);
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign * width, 1);
      const fill = gradient(c, 0, 0, 24, -21, "#fdf2b1", "#f8c060", "#ed9249", "#915136");
      shape(c, "M2 2C9 -19 31 -27 30 -18Q29 -4 20 0C32 11 15 22 8 13L2 5Z", fill, "#743d30", 2.1);
      shape(c, "M3 2Q17 -3 25 -16M2 4Q18 1 22 6M9 -8L16 -5", null, "#a8572b", 1.08);
      oval(c, 22, -15, 3.2, 1.9, "#fff4c6");
      oval(c, 15, 9, 2.6, 2.6, "#fff3cc");
      oval(c, 19, -9.6, 1.6, 1.35, "#fff8dc");
      c.restore();
    }
    oval(c, 0, -0.3, 2.6, 10, "#5f4037");
    shape(c, "M0 -8Q-1 -15 -7 -16M0 -8Q1 -15 7 -16", null, "#623f34", 1.5);
    c.restore();
  }
  function accents(c, action, t2, pose) {
    const end = durations[action];
    const w = ease(t2, 90, 520) * (1 - ease(t2, end - 660, end - 130));
    if (w <= 0) return;
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    if (action === "pat" || action === "cheer") {
      const isPat = action === "pat";
      const time = isPat ? pose.patTime : t2;
      const interval = isPat ? 218 / pose.patRate : 157;
      const count2 = isPat ? Math.floor((time - t2) / interval) + Math.ceil(1200 / interval) : 11;
      for (let i = Math.max(0, count2 - 11); i < count2; i++) {
        const progress2 = (time - 125 - i * interval) / (isPat ? 1070 : 1230);
        if (progress2 < 0 || progress2 >= 1) continue;
        const side = i % 2 ? 1 : -1;
        const phase = Math.sin(progress2 * Math.PI);
        const x = 381 + side * (124 + i % 4 * 10 + 52 * progress2 + 10 * Math.sin(i * 3 + progress2 * 5));
        const y = 141 + i % 3 * 38 - progress2 * (isPat ? 146 : 173);
        c.save();
        c.translate(x, y);
        c.rotate(0.25 * Math.sin(i + progress2 * 5));
        const size = (1.26 + i % 3 * 0.35) * (0.4 + 0.6 * phase) * Math.min(1, 0.5 + pose.patRate / 2);
        c.scale(size, size);
        c.globalAlpha = w * Math.min(1, 2.5 * phase);
        const pink = isPat && (pose.patRate < 1 || i % 3 !== 1);
        shape(c, pink ? heart : spark$1, pink ? "#ef8987" : "#efb84f", pink ? "#ffe4dc" : "#fff4ca", 1.45);
        if (pink) oval(c, -5.1, -4.6, 1.7, 1.45, "#fff4e4");
        c.restore();
      }
    } else if (action === "curious") {
      const wonder = hold(t2, 275, 611, 1120, 1570);
      c.globalAlpha = wonder;
      c.translate(505 + 6 * wonder, 136 - 19 * wonder);
      c.rotate(0.31 - 0.5 * wonder);
      const question = "M-10 -7C-12 -23 14 -26 10 -8C9 -1 -2 -3 -2 6";
      shape(c, question, null, "#fff6dd", 8);
      shape(c, question, null, "#be803b", 4);
      oval(c, -2, 15, 5, 5, "#fff6dd");
      oval(c, -2, 15, 3, 3, "#be803b");
    } else if (action === "puff") {
      const exhale = ease(t2, 1780, 2420);
      c.globalAlpha = Math.sin(Math.PI * exhale);
      c.translate(288 - 62 * exhale, 245 - 20 * exhale);
      c.scale(0.5 + 0.8 * exhale, 0.5 + 0.8 * exhale);
      shape(c, "M15 0C4 -3 8 -13 -3 -12Q-11 -13 -11 -5C-21 -4 -19 8 -11 8Q-7 16 1 10Z", "#fff9ee", "#c5a18e", 1.8);
      shape(c, "M-20 -11l-5 -5M-21 9l-6 3", null, "#d59a74", 2.2);
    } else if (action === "giggle") {
      const lift = pose.laugh * (0.4 + 0.6 * pose.joy);
      for (const side of [-1, 1]) {
        c.save();
        c.globalAlpha = lift;
        c.translate(373 + side * (134 + 16 * lift), 190 - 18 * lift + 12 * side);
        c.scale(side, 1);
        const lines = "M0 -6L11 -20M6 1L23 -5M6 9L19 13";
        shape(c, lines, null, "#fff4de", 6.2);
        shape(c, lines, null, "#d68d49", 3.2);
        c.restore();
      }
    } else if (action === "stargaze") {
      for (const [start2, x, y, size] of [
        [132, 224, 157, 1.9],
        [351, 253, 120, 0.94],
        [1027, 521, 108, 2.3],
        [1280, 555, 139, 1.1],
        [1800, 247, 202, 1.25],
        [2150, 509, 208, 1.55]
      ]) {
        const u = ease(t2, start2, start2 + 1180);
        if (!u || u >= 1) continue;
        const scale = size * Math.sin(u * Math.PI);
        c.save();
        c.translate(x, y - 49 * u);
        c.globalAlpha = Math.min(1, scale * 1.6) * w;
        c.rotate(0.35 * u - 0.18);
        c.scale(scale, scale);
        shape(c, spark$1, gradient(c, 0, -10, 0, 10, "#ffd983", "#f4bc54", "#e38e4a"), "#fff2ba", 1.1);
        c.restore();
      }
    } else if (action === "shy") {
      const u = ease(t2, 1740, 3e3);
      c.globalAlpha = Math.sin(Math.PI * u);
      c.translate(501 + 8 * u, 144 - 66 * u);
      c.rotate(0.28 * Math.sin(5 * u));
      shape(c, heart, "#ec8984", "#ffebd9", 1.55);
      oval(c, -5.1, -4.6, 1.8, 1.45, "#fff4e4");
    } else if (action === "hum") {
      for (let i = 0; i < 4; i++) {
        const u = (t2 - 416 - i * 704) / 1150;
        if (u <= 0 || u >= 1) continue;
        const reply = i % 2 === 1;
        const color = reply ? "#b27162" : "#c1893b";
        c.save();
        c.globalAlpha = w * Math.sin(Math.PI * u);
        c.translate(reply ? 509 + 50 * u : 249 - 48 * u, (reply ? 379 : 233) - 127 * u);
        c.rotate(0.22 * Math.sin(u * 5 + i));
        c.scale(reply ? 0.93 : 1.3, reply ? 0.93 : 1.3);
        const line = reply ? "M0 0V-21Q12 -16 9 -9" : "M-6 0V-20L10 -25V-5";
        shape(c, line, null, "#fffaeb", 6.2);
        shape(c, line, null, color, 3.3);
        oval(c, reply ? -4 : -10, 0, 6, 4.3, color);
        if (!reply) oval(c, 6, -5, 6, 4.3, color);
        c.restore();
      }
    } else if (action === "blink" || action === "greet") {
      const greeting = action === "greet";
      const k = greeting ? pose.playful : ease(t2, 430, 623) * (1 - ease(t2, 940, 1330));
      c.translate(greeting ? 502 + 17 * k : 245 - 20 * k, 205 - 5 * k);
      c.scale(1.9 * k, 1.9 * k);
      shape(c, spark$1, "#f1be53", "#fff0c8", 1.7);
      c.translate(-10, -13);
      c.scale(0.54, 0.54);
      shape(c, spark$1, "#ed927b", "#fff0c8", 1.7);
    } else if (action === "sneeze") {
      const k = ease(t2, 1100, 1640);
      c.globalAlpha = ease(t2, 1060, 1150) * (1 - k * k);
      c.translate(317 - 98 * k, 254 + 30 * k);
      c.scale(0.33 + k, 0.33 + k);
      shape(c, "M19 2C32 -5 22 -17 12 -15C7 -26 -11 -25 -13 -13C-31 -17 -37 8 -17 11C-16 26 2 20 6 14Q19 17 19 2Z", "#fffaf0", "#abacbd", 1.85);
      shape(c, "M31 -7l11 3M24 9l10 -1M-32 -19l-8 -9M-30 16l-9 5", null, "#c98b50", 2.8);
    } else if (action === "sleep") {
      for (let i = 0; i < 3; i++) {
        const u = (t2 + i * 735) % 2205 / 2205;
        c.save();
        c.globalAlpha = w * Math.sin(Math.PI * u);
        c.translate(494 + 48 * u + 9 * Math.sin(4 * u), 146 - 127 * u);
        c.rotate(0.11 - 0.45 * u);
        c.scale(0.5 + u, 0.5 + u);
        shape(c, "M-9 -10H9L-9 10H9", null, "#fff6e5", 7);
        shape(c, "M-9 -10H9L-9 10H9", null, "#526a87", 4);
        c.restore();
      }
    } else if (action === "bunny" || action === "wave") {
      c.globalAlpha = w * (0.64 + 0.36 * Math.sin(t2 / 125));
      c.translate(action === "bunny" ? 464 : 186, action === "bunny" ? 359 : 218);
      if (action === "wave") c.scale(-1.4, 1.4);
      shape(c, "M1 -3L8 -15M9 3L23 -3M11 12L25 14", null, "#fff0ce", 6);
      shape(c, "M1 -3L8 -15M9 3L23 -3M11 12L25 14", null, "#da9334", 3.25);
    } else if (action === "worry") {
      c.globalAlpha = w;
      c.translate(501, 116 + 12 * Math.sin(t2 / 400));
      shape(c, "M0 -12Q-19 13 0 15Q18 12 0 -12Z", "#92c2dc", "#5c788e", 2);
      oval(c, -2.6, 5, 2, 3.5, "#dff6ff");
    } else if (action === "empty") {
      c.globalAlpha = w;
      c.translate(474, 29 + 4 * Math.sin(t2 / 413));
      shape(c, "M-23 3C-45 4 -47 -19 -29 -20C-27 -34 -10 -39 1 -27C15 -37 31 -28 30 -18C49 -15 45 4 29 4Z", "#8293a7", "#53647c", 2);
      c.translate(0, 6 * Math.sin(t2 / 147));
      shape(c, "M-14 9L-19 18M3 13L-2 22M20 8L15 16", null, "#7498bf", 3.6);
    } else if (action === "watch") {
      c.globalAlpha = w;
      c.translate(528, 183 + 3 * Math.cos(t2 / 220));
      shape(c, spark$1, "#f5c36a", "#fff1ca", 1.65);
    }
    c.restore();
  }
  const lash$1 = "#412b2a";
  const lip = "#8b4139";
  const glint$1 = "M0 -12Q1.6 -2.2 10.3 0Q1.8 1.8 0 12Q-1.8 1.8 -10.3 0Q-1.6 -2.2 0 -12Z";
  function symbolEye(c, frame, side) {
    const { id, beat, time } = frame;
    switch (id) {
      case "kitty": {
        const shift = 2.5 * Math.sin((time - 1060) / 302) * side;
        const outline = "M-14 1Q-4 -13 14 -6Q10 8 -1 10Q-10 9 -14 1Z";
        shape(c, outline, "#fff6e4", "#95604a", 1.15);
        c.save();
        c.clip(new Path2D(outline));
        c.translate(shift, 0);
        oval(c, 0, 0, 10.7, 11, gradient(c, 0, -8, 0, 9, "#233545", "#598f92", "#c9deae", "#ffca59"));
        const slit = 3.8 + beat * 1.15;
        shape(c, `M0 -9Q${slit} -1 0 9.5Q${-slit} -1 0 -9Z`, "#1d1a24");
        oval(c, -4.3 * side, -3.1, 2.25, 1.98, "#fffdf0");
        oval(c, 4.7 * side, 4.2, 1.34, 1.16, "#fff0c6");
        c.restore();
        shape(c, "M-15 2Q-6 -15 12 -8L17 -10Q15 -4 11 -4.5Q-4 -9 -15 2Z", lash$1);
        break;
      }
      case "raspberry":
      case "bawl": {
        const lift = (id === "bawl" ? 7.7 : 7.2) + 1.9 * beat;
        const point = id === "bawl" ? -11 : -10;
        shape(c, `M13.8 ${-lift - 1.2} Q3 ${-lift - 0.35} ${point} -1.2
        Q${point - 2.6} 0.8 ${point} 2.6 Q3 ${lift} 13.5 ${lift + 1.1}
        Q13.2 ${lift - 1.2} 10.2 ${lift - 2.6} Q3 2.7 -4.3 0.7
        Q3 -2.4 10.7 ${-lift + 2.5} Q13.4 ${-lift + 1.5} 13.8 ${-lift - 1.2}Z`, lash$1);
        break;
      }
      case "dizzy": {
        oval(c, 0, 0, 13.9, 12.3, gradient(c, 0, -12, 0, 11, "#f6cfaf", "#fff5e4", "#fff2dc"));
        c.rotate(time / 456);
        c.beginPath();
        for (let i = 0; i <= 66; i++) {
          const theta = i * 0.195;
          const r = 0.55 + 0.91 * theta;
          const x = r * Math.cos(theta), y = r * 0.91 * Math.sin(theta);
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.lineWidth = 3.12;
        c.strokeStyle = "#4b3541";
        c.stroke();
        break;
      }
      case "excited": {
        const s = 0.93 + beat * 0.14;
        c.scale(s, s);
        c.rotate(0.085 * Math.sin(time / 107));
        shape(c, glint$1, "#ffbb36", "#874a24", 3.7);
        shape(c, glint$1, gradient(c, -3, -10, 3, 10, "#fffad4", "#ffda54", "#ffac37"));
        c.scale(0.61, 0.76);
        shape(c, glint$1, "#fffce1");
        oval(c, 13.8, -9.3, 2.35, 1.98, "#f5a134");
        break;
      }
      case "seethe":
        shape(c, "M-14.5 5.5C-10 -5.8 1 -12 13.5 1Q15.4 3 14.8 5C3 -4.5 -4 -4.1 -14.5 5.5Z", lash$1);
        break;
      case "puzzled":
        c.translate(0, side * (1.4 * beat - 0.55));
        shape(c, "M-12 -4L13 -4.2M-12 4.1L13 4", null, lash$1, 3.54);
        break;
      case "siesta":
        c.translate(0, 1.75 + beat);
        shape(c, "M-13.6 -5.2C-8.1 6.7 7.6 7.8 14.3 -6.8C12 11.8 -10.4 12.2 -13.6 -5.2Z", lash$1);
        break;
    }
  }
  function symbolMouth(c, frame) {
    const { id, mouth, beat, time } = frame;
    if (mouth <= 1e-3) return;
    c.save();
    c.translate(369, 236.4);
    c.rotate(-0.13);
    c.globalAlpha = ease(mouth, 0, 0.62);
    oval(c, 0, 0, 9, 4.5, gradient(c, 0, -4, 0, 4, "#fbe6d1", "#fce4cd"));
    c.scale(0.54 + 0.46 * mouth, 0.23 + 0.77 * mouth);
    const inner = gradient(c, 0, -5, 0, 9, "#75312e", "#ad4947", "#ed8677");
    const tongue = gradient(c, 0, 0, 0, 10, "#cd5d5d", "#f99087", "#ffc1aa");
    switch (id) {
      case "kitty":
        c.scale(1 + 0.11 * beat, 1 + 0.3 * beat);
        shape(c, "M-10 -1C-10 4 -4 5 0 -1C4 5 10 4 10 -1", null, lip, 2.25);
        break;
      case "raspberry":
        shape(c, "M-9 -2Q-3 2 9 -3Q5 7 -2 4Q-6 3 -9 -2Z", inner, lip, 1.46);
        if (beat > 1e-3) {
          c.save();
          c.translate(2.6, 0.7);
          c.rotate(-0.26 + 0.18 * Math.sin(time / 139));
          c.scale(0.88 + 0.12 * beat, beat);
          shape(c, "M-4.4 0Q0 -1.9 4.4 -0.9C5.3 2.8 5 9 1 9.5C-3.9 10.2 -5.1 5.2 -4.4 0Z", tongue, lip, 1.15);
          shape(c, "M0 0.6Q0.6 2.5 0.4 3.5", null, "#ae504e", 0.94);
          oval(c, 2.1, 6, 1, 0.63, "#ffcfb8");
          c.restore();
        }
        break;
      case "excited":
      case "seethe": {
        const happy = id === "excited";
        const depth = happy ? 9 + 4 * beat : 5.5 + beat;
        const grin = `M-11 -4.5Q0 ${happy ? -1 : -4} 11 -4.5C9 ${depth} -8 ${depth} -11 -4.5Z`;
        shape(c, grin, inner, lip, 1.6);
        c.clip(new Path2D(grin));
        shape(c, happy ? "M-11 -4Q0 1 11 -4V-6H-11Z" : "M-11 -6H11V0Q0 2 -11 -1Z", "#fff5dc");
        if (happy) oval(c, 0.5, depth * 0.7, 7.7, 4.3, "#ffa594");
        break;
      }
      case "puzzled":
        c.rotate(-0.11 * beat);
        shape(c, "M-7 2.6L0 -1.7L7.2 2.6", null, lip, 2.12);
        break;
      case "bawl": {
        const height = 4.2 + 3.1 * beat;
        const cry = `M-10 3.2Q-7 ${-1.8 * height} 0 ${-height}Q7 ${-1.8 * height} 10 3.2Q10 ${height + 2} 0 ${height - 0.6}Q-10 ${height + 2} -10 3.2Z`;
        shape(c, cry, inner, lip, 1.6);
        c.clip(new Path2D(cry));
        oval(c, 1, height + 0.6, 8.2, 4.2, "#ffab94");
        break;
      }
      case "dizzy":
      case "siesta": {
        const size = id === "dizzy" ? 1 : 0.75;
        c.scale(size, size);
        oval(c, 0, 0, 4.65 + beat, 5.5 + 1.15 * beat, inner);
        oval(c, 0.7, 2.4, 2.95, 1.8, "#ffad95");
        break;
      }
    }
    c.restore();
  }
  function spark(c, x, y, scale, turn = 0) {
    if (scale < 0.02) return;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.scale(scale, scale);
    shape(c, glint$1, gradient(c, -4, -9, 2, 9, "#fff3a2", "#ffc443", "#e99543"), "#fff7db", 1.8);
    c.restore();
  }
  function catMarks(c, t2) {
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side < 0 ? 336 : 405, side < 0 ? 230 : 218);
      c.rotate(-0.15);
      c.scale(side, 1);
      shape(c, "M-1 -1Q7 -5 15 -3Q6 -2 -1 0ZM0 2Q9 2 13 7Q6 4 0 3Z", "#8c483dea");
      c.restore();
      const u = ease(t2, side < 0 ? 330 : 1210, side < 0 ? 1680 : 2640);
      if (u <= 0 || u >= 1) continue;
      c.save();
      c.translate(378 + side * (146 + 7 * u), 204 - 61 * u - 13 * side);
      c.rotate(side * radians(27 - 12 * u));
      const size = 1.24 * Math.sin(Math.PI * u);
      c.scale(size, size);
      shape(c, "M-10 4Q-5 -5 0 -5Q5 -5 10 4C15 14 6 14 0 11C-6 14 -15 14 -10 4Z", "#e69483", "#fff7e2", 1.8);
      for (const [x, y] of [[-13, -4], [-5, -12], [5, -12], [13, -4]]) {
        oval(c, x, y, 4.65, 5.75, "#fff8ed");
        oval(c, x, y, 3.52, 4.52, "#eeab98");
      }
      c.restore();
    }
  }
  function tears(c, t2, beat) {
    for (const side of [-1, 1]) {
      const x = side < 0 ? 332 : 404, y = (side < 0 ? 220 : 210) + 1.65 * beat;
      c.save();
      c.translate(x, y);
      c.rotate(-0.14);
      c.scale(side, 1 + beat * 0.14);
      shape(c, "M-4 -2.5Q1 -.5 7 .4C11 .8 10 6 5 5Q-1 4.5 -4 -2.5Z", "#bce7fa", "#6888a4", 1.1);
      oval(c, 5.6, 1.95, 2.05, 1.08, "#fffef4");
      c.restore();
      for (const start2 of [420, 1120, 1820]) {
        const u = (t2 - start2 - (side > 0 ? 116 : 0)) / 737;
        if (u <= 0 || u >= 1) continue;
        const slide = ease(u, 0, 0.58);
        const drop = Math.max(0, (u - 0.48) / 0.52);
        c.save();
        c.translate(x + side * (6 - slide * 3 + drop * 11), y + 3 + slide * 14 + drop * drop * 33);
        c.rotate(-0.18 * side);
        const size = Math.sin(Math.PI * u) ** 0.65;
        c.scale(size, size * (1 + 0.4 * drop));
        shape(
          c,
          "M0 -9C2 -5 5 0 4.3 3C3 8 -4 8 -4.6 3Q-5 0 0 -9Z",
          gradient(c, 0, -7, 0, 7, "#d0effb", "#80bada", "#f0ffff"),
          "#6897b5",
          1.12
        );
        oval(c, -1.65, 1, 1.04, 2.35, "#fffefa");
        c.restore();
      }
    }
  }
  function dream(c, t2, beat) {
    const radius = 11.8 * beat * (1 - ease(t2, 2175, 2240));
    if (radius > 0.02) {
      const x = 364 + radius * 0.92, y = 225 - radius * 0.44;
      const color = c.createRadialGradient(x - 1, y - 1, 0, x, y, radius);
      color.addColorStop(0, "#e2f6ff18");
      color.addColorStop(0.74, "#c1edff65");
      color.addColorStop(1, "#aed5ebb0");
      oval(c, x, y, radius, radius, color);
      c.strokeStyle = "#7494a6cf";
      c.lineWidth = 1.05;
      c.stroke();
      oval(c, x - 0.38 * radius, y - 0.53 * radius, 0.21 * radius, 0.13 * radius, "#fffef6");
      oval(c, x + 0.57 * radius, y + 0.46 * radius, 0.12 * radius, 0.1 * radius, "#fffef6");
    }
    const pop = ease(t2, 2210, 2490);
    if (pop > 0 && pop < 1) {
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4;
        const r = 11 + 14 * pop;
        oval(c, 375 + r * Math.cos(a), 220 + r * Math.sin(a), 2.5 * (1 - pop), 2.5 * (1 - pop), "#e7f9ff");
      }
    }
    for (const start2 of [514, 1270]) {
      const u = ease(t2, start2, start2 + 1570);
      if (u <= 0 || u >= 1) continue;
      c.save();
      c.translate(517 + 30 * u, 156 - 86 * u);
      c.rotate(-0.38 + 0.65 * u);
      c.globalAlpha *= Math.sin(Math.PI * u);
      const scale = 0.66 + 0.67 * u;
      c.scale(scale, scale);
      shape(c, "M-7 -8H7L-7 8H7", null, "#fffaf0", 6.3);
      shape(c, "M-7 -8H7L-7 8H7", null, "#728fa9", 3.2);
      c.restore();
    }
  }
  function symbolAccents(c, frame) {
    const { id, time: t2, eyes: eyes2, beat } = frame;
    if (eyes2 <= 0.01) return;
    c.save();
    c.globalAlpha *= eyes2;
    switch (id) {
      case "kitty":
        catMarks(c, t2);
        break;
      case "raspberry": {
        const u = hold(t2, 490, 832, 1080, 1490);
        c.translate(231, 169 - 28 * ease(t2, 450, 1650));
        c.rotate(-0.36);
        c.scale(u * 1.54, u * 1.54);
        shape(c, "M0 11C-25 -4 -8 -15 0 -6C9 -16 23 -4 0 11Z", "#ee8f86", "#fff4df", 1.65);
        oval(c, -5.2, -4.3, 2.1, 1.46, "#fff1df");
        break;
      }
      case "dizzy": {
        c.translate(366, 66);
        c.rotate(-0.12);
        shape(
          c,
          "M-115 0C-115 38 115 38 115 0M-125 -3Q-129 9 -112 16M78 26Q98 23 110 13",
          null,
          "#ffe2a5cd",
          2.6
        );
        for (let i = 0; i < 3; i++) {
          const a = t2 / 321 + i * Math.PI * 2 / 3;
          spark(c, 115 * Math.cos(a), 28.5 * Math.sin(a), 1.14 + 0.39 * Math.sin(a), a);
        }
        break;
      }
      case "excited":
        for (let i = 0; i < 6; i++) {
          const u = ease(t2, 185 + i * 303, 1225 + i * 303);
          const side = i % 2 ? 1 : -1;
          const x = 381 + side * (135 + u * 27);
          const y = 182 + i % 3 * 21 - u * 73;
          spark(c, x, y, 1.78 * Math.sin(Math.PI * u), u * 0.38 - 0.15);
          spark(c, x + 19 * side, y + 11, 0.77 * Math.sin(Math.PI * u));
        }
        break;
      case "seethe": {
        const scale = hold(t2, 442, 775, 1820, 2210) * (0.83 + 0.31 * beat);
        c.translate(448, 146);
        c.rotate(0.08 + 0.18 * beat);
        c.scale(scale, scale);
        const mark = "M-16 -4Q-4 -4 -4 -16M4 -16Q4 -4 16 -4M16 4Q4 4 4 16M-4 16Q-4 4 -16 4";
        shape(c, mark, null, "#ffefd6", 7.5);
        shape(c, mark, null, "#c44c3a", 4);
        break;
      }
      case "puzzled": {
        c.translate(511, 136 - 14 * beat);
        c.rotate(0.24 - 0.59 * beat);
        const mark = "M-11 -8C-10 -27 17 -23 10 -8C7 -1 -2 -4 -2 7";
        shape(c, mark, null, "#fff8e7", 8.6);
        shape(c, mark, null, "#9c7444", 4.5);
        oval(c, -2, 17, 5.8, 5.8, "#fff8e7");
        oval(c, -2, 17, 3.5, 3.5, "#9c7444");
        break;
      }
      case "bawl":
        c.globalAlpha *= ease(eyes2, 0.72, 0.97);
        tears(c, t2, beat);
        break;
      case "siesta":
        dream(c, t2, beat);
        break;
    }
    c.restore();
  }
  const SYMBOL_START = 0.5;
  function lidFrame(p, side) {
    const right = side > 0;
    const blink2 = clamp(right ? p.lidR : p.lidL);
    const closed = blink2 + (1 - blink2) * 0.105 * clamp(p.gazeY);
    const cover = ease(closed, 5e-3, 0.135);
    const frame = p.kaomoji;
    const signal = frame && !(right && frame.id === "raspberry") ? frame.eyes : 0;
    const foldIn = ease(signal, SYMBOL_CLOSED_AT, SYMBOL_START);
    const joy = clamp(0.9 * p.smile + 0.24 * p.playful + 0.4 * p.laugh);
    const inner = right ? -19.7 : -15.4;
    const outer = right ? 15.4 : 14.8;
    const innerY = (right ? -6.4 : -4.5) * (1 - closed) + (3.1 - 0.7 * joy) * closed;
    const outerY = (right ? -5.3 : -4.4) * (1 - closed) + (1.55 - 1.2 * joy) * closed;
    const mid = (right ? -11.15 : -10.8) * (1 - closed) + (8.72 - 14.12 * joy) * closed;
    return {
      side,
      closed,
      cover,
      foldIn,
      inner,
      outer,
      innerY,
      outerY,
      mid,
      gap: (1 - closed) * (right ? 18.5 : 18.7),
      fold: cover * (1 - ease(closed, 8e-3, 0.8)),
      thickness: 5.06 - 3.05 * closed,
      symbol: signal >= SYMBOL_START,
      opening: ease(signal, SYMBOL_START, 0.97)
    };
  }
  function paintSkin(c, image2, right) {
    const x = right ? 399 : 334, y = right ? 201 : 211;
    if (right) {
      c.save();
      c.clip(new Path2D("M413.35 185Q418 188 425 192L422 198L415 206L412 198Z"));
      c.drawImage(image2, 420, 202, 12, 19, 413.3, 185.5, 12, 23);
      shape(
        c,
        "M414.7 185Q418.2 192 415.6 205L414 208Q415.6 197 414.7 185",
        gradient(c, 414, 187, 417, 203, "#9e7c68", "#87644e", "#966e52")
      );
      c.restore();
    } else {
      shape(
        c,
        "M311.7 209.4Q313 205.7 317 201.5L321.4 201V209L318 215L315 212.5Z",
        gradient(c, 312, 204, 319, 210, "#d19870", "#edb487", "#ffe0bb")
      );
    }
    const region = right ? "M374 192Q377 187 377 182Q390 178 411 182L414.8 184Q417.7 200 411.4 215Q400 219.8 387 215Z" : "M312.3 209.7L315.8 204.3L319.3 202.1L321.1 200.9L324.5 199.1L324.35 193Q329.4 190.8 334.7 193.1L336.55 194.4L340 193.5L346 193.5L353.4 199L352 224Q344 229 332 225Q322 221 312.3 209.7Z";
    c.clip(new Path2D(region));
    c.fillStyle = gradient(c, x, y - 19, x, y + 15, "#fbe0c8", "#fbe4ce", "#fae4d0", "#fbe4cf", "#fad7be");
    c.fillRect(x - 35, y - 23, 70, 47);
    c.globalAlpha = 0.22;
    c.drawImage(image2, 353, 195, 23, 27, x - 29, y - 20, 58, 38);
    c.globalAlpha = 1;
    const tint = (dx, dy, radius, color) => {
      const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, color.slice(0, 7) + "00");
      c.fillStyle = g;
      c.fillRect(x - 30, y - 23, 60, 46);
    };
    tint(right ? 16 : -18, right ? 13 : -5, 21, right ? "#f5ae8a8c" : "#e7a27279");
    tint(right ? -19 : 16, 4, 15, "#fae4cdde");
  }
  const skinCache = /* @__PURE__ */ new WeakMap();
  function coverEye(c, image2, lid, look) {
    if (!lid.cover && !look) return;
    const right = lid.side > 0;
    const x = right ? 366 : 303, y = right ? 174 : 184;
    let layers = skinCache.get(image2);
    if (!layers) {
      layers = /* @__PURE__ */ new Map();
      skinCache.set(image2, layers);
    }
    let skin = layers.get(lid.side);
    if (!skin) {
      const base = image2.ownerDocument.createElement("canvas");
      base.width = 64 * 3;
      base.height = 53 * 3;
      const paint = base.getContext("2d");
      paint.scale(3, 3);
      paint.translate(-x, -y);
      paintSkin(paint, image2, right);
      skin = image2.ownerDocument.createElement("canvas");
      skin.width = base.width;
      skin.height = base.height;
      const layer = skin.getContext("2d");
      layer.filter = "blur(2.85px)";
      layer.drawImage(base, 0, 0);
      layer.filter = "none";
      layer.drawImage(base, 0, 0);
      layer.globalCompositeOperation = "destination-in";
      layer.filter = "blur(2.7px)";
      layer.drawImage(base, 0, 0);
      layers.set(lid.side, skin);
    }
    if (look && lid.cover < 1) {
      c.save();
      c.globalAlpha *= look;
      c.clip(new Path2D(right ? "M387 197Q400 195 413 196C414 211 410 219 398 219Q388 215 387 197Z" : "M325 208Q338 205 347 207Q353 211 353 218Q351 226 342 228C330 226 324 214 325 208Z"));
      c.drawImage(skin, x, y, 64, 53);
      c.restore();
    }
    if (!lid.cover) return;
    c.save();
    c.globalAlpha *= lid.cover;
    c.drawImage(skin, x, y, 64, 53);
    c.restore();
  }
  function clipOpening(c, lid) {
    const { inner, outer, innerY, outerY, mid, gap } = lid;
    c.beginPath();
    c.moveTo(inner, innerY);
    c.bezierCurveTo(inner + 7, mid - 0.36, outer - 6, mid - 1.24, outer, outerY);
    c.bezierCurveTo(outer - 6, mid - 1.24 + gap * 1.44, inner + 7, mid - 0.36 + gap * 1.73, inner, innerY);
    c.closePath();
    c.clip();
  }
  function lash(c, lid) {
    const { inner, outer, innerY, outerY, mid, thickness: h, closed, foldIn } = lid;
    const path = new Path2D();
    path.moveTo(inner, innerY);
    path.bezierCurveTo(inner + 6, mid - h * 0.94, outer - 7.2, mid - h * 1.95, outer + 1.3, outerY - h * 0.67);
    path.quadraticCurveTo(outer + 3.5, outerY - h * 0.41, outer + 5 - closed * 0.45, outerY - h * 0.48);
    const tail = outerY + 1.45 - closed * 0.9;
    path.quadraticCurveTo(outer + 2, outerY - 0.3, outer - 0.3, tail);
    path.bezierCurveTo(outer - 5, mid - 1.24, inner + 7, mid - 0.36, inner, innerY);
    path.closePath();
    c.save();
    c.translate(0, -0.8);
    c.fillStyle = "#ba71433f";
    c.strokeStyle = "#db885629";
    c.lineWidth = 1.2;
    c.fill(path);
    c.stroke(path);
    c.restore();
    c.fillStyle = gradient(c, inner, 0, outer + 5, 0, "#9b5b3d", "#48291b", "#2a1a14", "#291812", "#613a23");
    c.fill(path);
    const rootY = 0.659 * tail + 0.295 * (mid - 1.24) + 0.044 * (mid - 0.36) + 2e-3 * innerY;
    c.globalAlpha *= 1 - foldIn;
    c.translate(outer - 2.91, rootY - 0.92);
    c.rotate(0.074 * (outerY - mid));
    shape(c, "M-1.8 -.18Q1.1 .36 4.8 2.18Q2.1 2.6 .4 1.1Q.48 2.45 1.85 3.95Q-.45 3.3 -1.8 -.18Z", "#492719db");
  }
  function drawLid(c, lid, frame) {
    const { side, closed, fold, foldIn, cover, opening, mid } = lid;
    if (fold > 0) {
      c.save();
      c.globalAlpha *= fold;
      c.translate(0, 5.1 * closed);
      const line = side > 0 ? "M-20 -13Q-15 -22 12 -15Q-12 -19.4 -20 -13Z" : "M-12 -13.7Q-8 -20.1 10 -16Q-6 -17.8 -12 -13.7Z";
      shape(c, line, gradient(c, -20, -13, 13, -15, "#bd714750", "#ac5b37a8", "#be79526d", "#c6794300"));
      c.restore();
    }
    const center2 = 0.74 * mid - 0.38;
    if (frame && lid.symbol) {
      c.save();
      c.translate(0, center2 * (1 - opening));
      c.scale(0.94 + 0.06 * opening, 0.16 + 0.84 * opening);
      symbolEye(c, frame, side);
      c.restore();
    } else if (cover > 0) {
      c.save();
      c.globalAlpha *= cover;
      c.translate(0, center2 * 0.66 * foldIn);
      c.scale(1 - 0.25 * foldIn, 1 - 0.66 * foldIn);
      lash(c, lid);
      c.restore();
    }
  }
  const eyes = [
    {
      side: -1,
      x: 337.5,
      y: 212,
      center: 334.5,
      angle: -0.165,
      top: 204.4,
      iris: "M327 198L346 198Q351.2 207.4 347.4 218Q345 224 338 222.3Q327 218 327 198Z"
    },
    {
      side: 1,
      x: 401.3,
      y: 202.1,
      center: 401.3,
      angle: -0.125,
      top: 194.2,
      iris: "M390 188L411 189Q414.5 202.5 406.8 212Q404 214 399 213Q389.8 210 390 188Z"
    }
  ];
  function gazeFrame(p) {
    const dx = clamp(p.gazeX, -1, 1) * 3.5;
    const dy = clamp(p.gazeY, -1, 1) * 3.1;
    const look = ease(Math.abs(p.gazeX) + Math.abs(p.gazeY), 0, 0.18);
    return { dx, dy, look, rise: Math.max(-dy, 0) * 0.62 };
  }
  function clipSclera(c, eye, rise) {
    c.beginPath();
    if (eye.side < 0) {
      c.moveTo(320.4, 208.5);
      c.quadraticCurveTo(331, 200, 343.4, 204.3);
      c.bezierCurveTo(350, 206, 350.4, 216 - rise, 347.6, 219.8 - rise);
      c.quadraticCurveTo(345.7, 223.4 - rise, 340, 223 - rise);
      c.quadraticCurveTo(328, 222 - rise, 320.4, 208.5);
    } else {
      c.moveTo(385, 196);
      c.quadraticCurveTo(398, 190, 414.3, 194.8);
      c.quadraticCurveTo(414.6, 207 - rise, 407.6, 212 - rise);
      c.quadraticCurveTo(398, 216 - rise, 392, 210.8 - rise);
      c.quadraticCurveTo(388, 207, 385, 196);
    }
    c.clip();
  }
  function iris(c, image2, eye, p, closed, gaze) {
    const { x, y, angle, top } = eye;
    const { dx, dy, look, rise } = gaze;
    clipSclera(c, eye, rise);
    if (look > 0) {
      c.save();
      c.globalAlpha *= look;
      c.fillStyle = gradient(c, x, y - 10, x, y + 12, "#9e806c", "#fff4e9", "#fff5e9", "#ffeada", "#f8d8be");
      c.fillRect(x - 22, y - 15, 44, 32);
      c.translate(dx, dy);
      c.clip(new Path2D(eye.iris));
      c.fillStyle = "#1d2630";
      c.fillRect(x - 16, y - 18, 32, 35);
      const height = y + 14 - top;
      c.drawImage(image2, x - 15, top, 30, height, x - 15, top, 30, height);
      const shadow = c.createLinearGradient(x, top - 5, x, top + 1.8);
      shadow.addColorStop(0, "#191a1c");
      shadow.addColorStop(0.72, "#192631");
      shadow.addColorStop(0.81, "#1f2b34d4");
      shadow.addColorStop(1, "#23323a00");
      c.fillStyle = shadow;
      c.fillRect(x - 15, top - 5, 30, 7);
      c.restore();
    }
    const light = clamp(p.sparkle + p.mist + p.wonder) * (1 - ease(closed, 0.08, 0.54));
    if (light <= 0.01) return;
    c.globalAlpha *= light;
    const px = x + dx - 3.3;
    const py = y + dy - 1.6;
    oval(c, px, py, 2.25, 2.18, "#fff7e1");
    if (p.star > 0) {
      c.save();
      c.translate(px + 2.5, py + 2.9);
      c.globalAlpha *= p.star;
      c.rotate(angle);
      const radius = 5.4 + 1.9 * p.star;
      const amber = c.createRadialGradient(0, 0, 0, 0, 0, radius + 2.4);
      amber.addColorStop(0, "#ffefb2ed");
      amber.addColorStop(1, "#ffae4f00");
      oval(c, 0, 0, radius + 2.4, radius + 2.4, amber);
      c.scale(radius / 7, radius / 7);
      shape(c, "M0 -8Q1 -1.4 6.7 0Q1 1 0 8Q-1 1 -6.7 0Q-1 -1 0 -8Z", "#fffddd", "#ffd575", 0.84);
      oval(c, 5.4, -4.4, 1.3, 1.3, "#fff9db");
      c.restore();
    } else if (p.wonder || p.playful) {
      c.save();
      c.translate(px, py);
      c.scale(1, 1.16);
      c.globalAlpha *= Math.max(p.wonder, p.playful);
      shape(c, "M0 -5Q0 0 4.6 0Q0 0 0 5Q0 0 -4.6 0Q0 0 0 -5Z", "#fffced");
      c.restore();
    }
    if (p.mist) {
      c.save();
      c.globalAlpha *= p.mist;
      c.translate(x, y);
      c.rotate(angle);
      shape(c, "M-12 6 Q0 12 12 5 Q4 18 -12 10Z", "#badbeaac");
      shape(c, "M-9 8 Q-5 10 1 9", null, "#fff8e9", 1.6);
      c.restore();
    }
    oval(c, px + 8, py + 7.4, 1.34, 1.28, "#fffced");
  }
  function eyesAndLids(c, image2, p) {
    const resting = Math.abs(p.gazeX) + Math.abs(p.gazeY) < 1e-3 && p.sparkle + p.mist + p.wonder < 0.01;
    const gaze = gazeFrame(p);
    for (const eye of eyes) {
      const { side, center: center2, x, y, angle } = eye;
      const lid = lidFrame(p, side);
      if (resting && !lid.cover) continue;
      coverEye(c, image2, lid, gaze.look);
      c.save();
      c.translate(center2, y);
      c.rotate(angle);
      c.scale(side, 1);
      if (lid.gap > 0.08) {
        c.save();
        clipOpening(c, lid);
        c.scale(side, 1);
        c.rotate(-angle);
        c.translate(-center2, -y);
        if (lid.cover && gaze.look < 1) {
          c.save();
          c.globalAlpha *= 1 - gaze.look;
          c.drawImage(image2, x - 27, y - 16, 54, 34, x - 27, y - 16, 54, 34);
          c.restore();
        }
        iris(c, image2, eye, p, lid.closed, gaze);
        c.restore();
      }
      drawLid(c, lid, p.kaomoji);
      c.restore();
    }
  }
  function expression(c, image2, p) {
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    eyesAndLids(c, image2, p);
    if (p.puff > 0) {
      c.save();
      const air = p.puff;
      c.globalAlpha = air;
      c.beginPath();
      const contour = () => c.bezierCurveTo(332 - 4 * air, 242 + 3.6 * air, 329 - 7.5 * air, 238 - air, 322.5, 222);
      c.moveTo(322.5, 222);
      c.bezierCurveTo(337, 223, 348, 231, 349, 246.5);
      contour();
      c.fillStyle = gradient(c, 323, 240, 329, 225, "#edb095", "#ffd9bf", "#ffe1c9", "#fce0c700");
      c.fill();
      c.beginPath();
      c.moveTo(349, 246.5);
      contour();
      c.strokeStyle = "#8b513f";
      c.lineWidth = 1.15;
      c.stroke();
      c.restore();
    }
    if (p.blush > 0.015) {
      for (const [x, y] of [[340, 229], [399, 220]]) {
        c.save();
        c.translate(x + (x < 369 ? -3 : 1) * p.puff, y + p.puff);
        c.rotate(-0.17);
        c.globalAlpha = p.blush;
        c.scale(1 + 0.12 * p.puff, 0.53 + 0.08 * p.puff);
        const blush = c.createRadialGradient(0, 0, 0, 0, 0, 17);
        blush.addColorStop(0, "#f37369bd");
        blush.addColorStop(1, "#ff7c6200");
        oval(c, 0, 0, 17, 17, blush);
        c.scale(1, 1.89);
        shape(c, "M-6 2l1.8-4M-1.5 2.3l1.9-4.6M3 2l1.8-4", null, "#c46d5ec9", 1.18);
        if (p.puff > 0) {
          c.globalAlpha *= p.puff;
          c.scale(x < 369 ? -1 : 1, 1);
          shape(c, "M-6 -1Q-2 -4 1 -2.4", null, "#fff1dda1", 1.4);
          shape(c, "M4 7Q9 6 10 3", null, "#b9694d70", 1.1);
        }
        c.restore();
      }
    }
    const face = Math.max(p.smile, p.yawn, p.concern, p.pout, p.wonder);
    if (face > 5e-3) {
      c.save();
      c.translate(369, 237);
      c.rotate(-0.13);
      c.globalAlpha = clamp(face * 4) * (1 - ease(p.kaomoji?.mouth ?? 0, 0, 0.55));
      oval(c, 0, 0, 8.7, 4.35, gradient(c, 0, -4, 0, 4, "#fbe6d1", "#fce4cd"));
      if (p.yawn > 0.02) {
        oval(c, 0, 0.5, 1.6 + 3.3 * p.yawn, 0.9 + 5.7 * p.yawn, "#915542");
        oval(c, 0.2, 2.1 * p.yawn, 0.7 + 2.9 * p.yawn, 3.2 * p.yawn, "#e78b77");
      } else {
        const round = p.wonder;
        const grin = p.smile * (1 - round) * (1 - p.pout);
        const size = 2.6 + 5.5 * grin + 2.4 * p.concern + 1.8 * round + 2.3 * p.laugh + 2 * p.puff;
        const corner = -2 * grin + p.concern + p.pout + 0.9 * p.puff;
        const mid = 3.15 * grin - 1.4 * p.concern - 1.6 * p.pout - 0.55 * p.puff;
        const open = p.joy * (1 - round);
        const top = mid - 4.9 * round - 3.3 * open;
        const bottom = mid + 5.4 * round + (5 + 1.5 * p.laugh) * open;
        const tip = 1.9 * p.playful;
        c.beginPath();
        c.moveTo(-size, corner - 1.3 * p.puff);
        const bend = size * (0.35 + 0.65 * round);
        const tuck = 1.3 * p.puff;
        c.bezierCurveTo(-bend + tuck, top * 1.33 + tuck, bend - tuck, top * 1.33 + tuck, size, corner - tip - tuck);
        c.lineWidth = 1.35;
        c.strokeStyle = "#9a5542";
        if (round + open > 1e-3) {
          c.bezierCurveTo(bend - tuck, bottom * 1.33 + tuck, -bend + tuck, bottom * 1.33 + tuck, -size, corner - tuck);
          c.fillStyle = gradient(c, 0, top, 0, bottom, "#873e39", "#bd6157", "#f7a58c");
          c.fill();
          c.stroke();
          c.save();
          c.clip();
          if (p.laugh > 0) {
            c.save();
            c.globalAlpha *= p.laugh * open;
            shape(c, "M-9 -4H9V-0.8Q0 2 -9 -0.8Z", "#ffedcf");
            c.restore();
          }
          oval(c, 0, bottom, size * 0.76, 3.1 * (round + open), "#ffad99");
          c.restore();
        } else {
          c.stroke();
        }
      }
      c.restore();
    }
    if (p.kaomoji) symbolMouth(c, p.kaomoji);
    const brow = p.kaomoji ? 0 : Math.max(p.wonder, p.concern, p.puff);
    if (brow > 0.01) {
      c.clip(new Path2D("M380 164L400 163L410 176L379 180Z"));
      c.globalAlpha = brow;
      shape(
        c,
        "M378 166Q394 165 409 170L410 174Q395 170 378 172Z",
        gradient(c, 379, 169, 405, 169, "#f7d6b7", "#fce3ca", "#fce4ca")
      );
      c.beginPath();
      c.moveTo(378, 169 - 2 * p.concern + 7 * p.puff);
      c.quadraticCurveTo(393, 167 - 3 * p.wonder + 2 * p.puff, 408, 171 + 3 * p.concern);
      c.strokeStyle = "#a07c60c4";
      c.lineWidth = 1.98;
      c.stroke();
    }
    c.restore();
  }
  const finishTime = 2420;
  const storyTimeout = 18e3;
  const invitationTime = { five: 780, hide: 975, letter: 1060, pet: 1470, hug: 780 };
  function startStory(id, side = 1) {
    return { id, side, time: 0, response: null, opened: false, cancelled: false };
  }
  function answer(story) {
    if (story.response !== null) return;
    if (story.id === "letter" && !story.opened) {
      story.opened = true;
      story.openedAt = Math.max(story.time, invitationTime.letter);
    } else {
      const earliest = story.openedAt === void 0 ? invitationTime[story.id] : story.openedAt + 420;
      story.response = Math.min(0, story.time - earliest);
    }
  }
  function advanceStory(story, delta) {
    story.time += delta;
    if (story.response !== null) story.response += delta;
    else if (story.time - (story.openedAt ?? 0) >= storyTimeout) {
      story.response = 0;
      story.cancelled = true;
    }
    return (story.response ?? 0) >= finishTime;
  }
  function carry(p, amount2, lift, angle) {
    p.left.carry = p.left.rise = amount2;
    p.right.carry = p.right.rise = amount2;
    p.book = ease(amount2, 0.49, 0.86);
    p.bookLift = lift;
    p.bookRoll = angle;
  }
  function storyPose(p, s) {
    const { id, time: t2, side } = s;
    const r = s.response ?? -1;
    const leave = ease(r, 1530, finishTime);
    const weight = ease(t2, 0, 780) * (1 - leave);
    const yes = s.cancelled ? 0 : hold(r, 0, 270, 1480, 2220);
    const rock = Math.sin(t2 / 549);
    const prop = { id, lift: 0, open: 0 };
    p.lean *= 1 - weight;
    p.tilt = p.tilt * (1 - weight) + (rock * 2.3 - 4.2 * yes) * weight;
    p.gazeX *= 1 - weight;
    p.gazeY *= 1 - weight;
    p.blush = Math.max(p.blush, weight * (0.36 + 0.62 * yes));
    p.smile = Math.max(p.smile, weight * 0.64 + 0.36 * yes);
    p.lidL = p.lidR = Math.max(p.lidL * (1 - weight), blink(t2 % 3420, 1700));
    if (id === "five" || id === "hug") {
      const arms = id === "five" || s.cancelled ? weight : weight * (1 - ease(r, 0, 440));
      const contact = s.cancelled ? 0 : hold(r, 0, 90, 122, 480);
      const wave = Math.sin(t2 / 255) * (1 - yes);
      for (const which of ["left", "right"]) {
        if (which === "right" && id === "five") continue;
        const a = p[which];
        const high = id === "five";
        a.rise = a.palm = arms;
        a.up = (high ? 223 + 5 * wave - 14 * contact : 132 + 8 * rock) * arms;
        a.out = (high ? 32 + 9 * wave : 73 - 5 * rock) * arms;
        a.elbowUp = (high ? 43 : 35) * arms;
        a.elbowOut = (high ? 31 : 53) * arms;
        a.hand = (high ? -6 + 6 * wave : -33) * arms;
        a.fold = high ? 0 : 0.38 * arms;
      }
      if (id === "five") {
        const palm = { x: 211 - 9 * wave, y: 214 - 5 * wave + 14 * contact };
        prop.target = { ...palm, radius: 65 };
        prop.burst = { ...palm, amount: s.cancelled ? 0 : hold(r, 0, 140, 240, 860) };
        p.nod -= 7 * contact;
        p.lean += 3 * contact;
        p.tilt -= 5 * yes;
        p.joy = yes;
        if (!s.cancelled) shut(p, hold(r, 0, 103, 563, 790));
        swing(p, t2, yes);
      } else {
        prop.target = { x: 375, y: 359, radius: 135 };
        const take = ease(r, 430, 1140) * (1 - ease(r, 1600, 2320));
        const cuddle = ease(r, 650, 1140) * (1 - ease(r, 1620, 2100));
        if (take > 0 && !s.cancelled) {
          carry(p, take, 0.49 * cuddle, -4 * Math.sin(r / 160));
          const u = ease(r, 755, 1120) * (1 - ease(r, 1640, 2040));
          prop.bunny = { x: 448 + 15 * take - 103 * u, y: 410 + 6 * take - 74 * u, scale: 1 + 0.59 * u };
          p.bunnyEyes = u;
          p.nod += 6 * u;
          p.tilt += 5 * u * Math.sin(r / 154);
          p.bunnyTilt = 9 * Math.sin(r / 154) * u;
          shut(p, u);
          p.sway += 6 * Math.sin(r / 178) * u;
        }
      }
    } else if (id === "hide") {
      const away = ease(t2, 53, 975) * (1 - ease(r, 85, 1040));
      const hop = Math.sin(away * Math.PI);
      const behind = ease(away, 0.28, 0.53);
      const x = 448 + (side * (88 + 5 * rock) - 65) * away - 17 * hop;
      const y = 410 - 39 * hop - (133 + 6 * rock) * away;
      if (away > 0) prop.bunny = { x, y, behind, scale: 1 + away * 0.12 };
      prop.target = { x: x + (side === 1 ? 28 : -45) * away, y: y - 41 * away, radius: 53 };
      p.bunnyTilt = side * away * ((side === 1 ? 32 : 16) + 6 * rock);
      p.gazeX = side * away;
      p.gazeY = 0.86 * weight;
      p.tilt += side * 6 * away;
      p.wonder = away;
      p.earR -= 19 * spring(r, 816, 411, 570);
      p.earL += 16 * spring(r, 907, 371, 570);
      p.joy = yes;
      if (!s.cancelled) {
        prop.pat = hold(r, 915, 1275, 1720, 2130);
        p.right.carry = p.right.rise = prop.pat;
        p.nod += 6 * prop.pat;
        shut(p, hold(r, 874, 1098, 1420, 1600));
      }
    } else {
      const pet = id === "pet";
      const pass = pet ? ease(t2, 667, 1470) * (1 - ease(r, 1120, 1890)) : ease(t2, 260, 1060) * (1 - ease(r, 1270, 2070));
      const angle = 3.9 * rock * weight;
      prop.lift = pass;
      p.nod += weight * 3;
      if (pet) {
        const grip2 = ease(t2, 0, 650) * (1 - ease(r, 1900, finishTime));
        if (pass < 0.59) {
          for (const side2 of ["left", "right"]) {
            const a = p[side2];
            a.rise = a.grip = grip2;
            a.elbowOut = (side2 === "left" ? 39 : 29) * grip2;
            a.elbowUp = (side2 === "left" ? 65 : 62) * grip2;
            a.hand = 4.5 * Math.sin(Math.PI * grip2);
          }
          p.bookRoll = angle;
        } else carry(p, 1, 0.42, angle);
        const blink2 = hold(pass, 0.2, 0.32, 0.58, 0.83);
        shut(p, blink2);
        prop.target = { ...headPosition({ x: 374, y: 108 }, p), radius: 104 };
        p.tilt += 6.4 * yes * Math.sin(r / 208);
        p.nod += 3.6 * yes;
        p.smile = Math.max(p.smile, yes);
        shut(p, yes * ease(pass, 0.55, 1));
        swing(p, t2, yes * 0.55);
        prop.burst = { x: 495, y: 90, amount: yes };
      } else {
        carry(p, weight, 0.32 * pass, angle);
        prop.target = { x: 356, y: 369, radius: 94 };
        prop.open = s.opened ? ease(t2 - (s.openedAt ?? 0), 0, 350) * (1 - ease(r, 0, 518)) : 0;
        p.gazeY += 0.8 * pass;
        p.sparkle += prop.open;
        p.lidL = Math.max(p.lidL, prop.open * 0.86);
      }
    }
    return prop;
  }
  const beretPath = "M263 169L247 24H524V236L481 222L462 150Q412 75 351 86Q299 93 277 168Z";
  function hatFrame(p, k) {
    const start2 = headPosition({ x: 382, y: 128 }, p);
    const arc = Math.sin(k * Math.PI);
    return {
      x: start2.x * (1 - k) + 365 * k - 27 * arc,
      y: start2.y * (1 - k) + (355 - p.breath) * k - 67 * arc,
      roll: radians((1 - k) * p.tilt + k * p.bookRoll - 9 * arc),
      width: 1 - 0.23 * k,
      height: 1 - 0.31 * k
    };
  }
  function reachProp(j, side, p, prop, s) {
    const sign = side === "left" ? -1 : 1;
    const k = prop.lift;
    if (prop.id === "pet" && k > 0) {
      const hat = hatFrame(p, k);
      const turn = ease(k, 0.22, 0.82);
      const wrist = rotatePoint({
        x: hat.x + sign * (105.5 - 24 * turn) * hat.width,
        y: hat.y + (68 - 38 * turn) * hat.height
      }, hat, hat.roll);
      const elbow = {
        x: (sign < 0 ? 258 + 8 * k : 511 - 42 * k) + sign * 13 * Math.sin(k * Math.PI),
        y: (sign < 0 ? 319 : 314) + k * 48 - 22 * Math.sin(k * Math.PI)
      };
      return { ...j, elbow, wrist, hand: hat.roll - sign * turn * 1.48 };
    }
    if (prop.id === "hide" && side === "right" && prop.pat) {
      const tap = Math.sin(((s.response ?? 0) - 1250) * Math.PI / 196);
      const a = prop.pat;
      return {
        ...j,
        wrist: { x: 511 - 32 * a, y: 463 - (39 + 9 * tap) * a },
        elbow: { x: 482 + 24 * a, y: 376 - 11 * a }
      };
    }
    if (prop.id === "letter") {
      const reach = Math.sin(Math.PI * k);
      return { ...j, wrist: { x: j.wrist.x + (sign < 0 ? 35 : 13) * reach, y: j.wrist.y - 14 * reach } };
    }
    return j;
  }
  function bareHead(c, art) {
    c.save();
    const crown = "M275 187C273 16 481 9 474 199L448 188L418 155H303Z";
    shape(c, crown, gradient(c, 272, 106, 472, 112, "#69605b", "#a09183", "#bcae9f", "#c3b5a6", "#9a8e82", "#675c56"), "#544940", 2.6);
    c.save();
    c.clip(new Path2D(crown));
    const shade = gradient(c, 348, 51, 369, 138, "#4a413c94", "#86756522", "#fff4d90e");
    c.fillStyle = shade;
    c.fillRect(270, 50, 226, 133);
    for (let i = -32; i <= 32; i++) {
      const root = 369 + i * 0.91;
      const tip = 367 + i * 3.9;
      const ink = i % 3 === 0 ? "#ffeed92e" : i % 5 ? "#59483c24" : "#4d372337";
      shape(
        c,
        "M" + root + " 55Q" + (370 + i * 3.15) + " " + (60 + i % 7) + " " + tip + " 161",
        null,
        ink,
        i % 4 ? 0.92 : 1.9
      );
    }
    c.restore();
    c.clip(new Path2D("M268 195L282 160Q309 91 360 91Q419 87 464 163L474 189L482 214V280H252V191Z"));
    stamp(c, art.strand);
    stamp(c, art.head);
    const seam = gradient(c, 365, 92, 365, 127, "#ac9e90", "#b4a699af", "#c0b2a100");
    shape(c, "M292 146Q339 45 440 126L446 162Q389 115 292 146Z", seam);
    c.restore();
  }
  function carriedHat(c, art, p, k) {
    c.save();
    const frame = hatFrame(p, k);
    c.translate(frame.x, frame.y);
    c.rotate(frame.roll);
    c.scale(frame.width, frame.height);
    c.translate(-382, -128);
    c.save();
    c.globalAlpha *= ease(k, 0.02, 0.27);
    shape(
      c,
      "M273 155C281 29 456 24 487 157C475 193 293 205 273 155Z",
      gradient(c, 355, 95, 371, 192, "#141520", "#252636", "#333340", "#1c1e2e"),
      "#191622",
      3
    );
    shape(c, "M282 155Q350 196 471 159Q339 204 282 155Z", "#ba9874a6");
    c.restore();
    c.clip(new Path2D(beretPath));
    stamp(c, art.head);
    stamp(c, art.hatTail);
    c.restore();
  }
  function envelope(c, left, right, lift, open) {
    if (lift <= 0) return;
    c.save();
    const reach = ease(lift, 0, 0.61);
    c.translate(
      447 * (1 - reach) + reach * (left.x + right.x) / 2,
      420 * (1 - reach) + reach * ((left.y + right.y) / 2 - 13) - 25 * Math.sin(Math.PI * reach)
    );
    c.rotate(Math.atan2(right.y - left.y, right.x - left.x) + 0.44 * (1 - reach));
    c.scale(0.35 + 0.65 * reach, 0.35 + 0.65 * reach);
    c.globalAlpha *= ease(lift, 0, 0.12);
    const paper = gradient(c, 0, -84, 0, 25, "#fff9e8", "#f7d9a8");
    shape(c, "M-63 -41H63V34H-63Z", paper, "#8c5b37", 2.3);
    if (open) {
      shape(c, "M-63 -40L0 " + (-40 - 55 * ease(open, 0, 0.48)) + "L63 -40", "#e0b884", "#8c5b37", 2.4);
      c.save();
      c.beginPath();
      c.rect(-60, -100, 120, 123);
      c.clip();
      c.translate(0, 76 * (1 - ease(open, 0.26, 1)));
      shape(c, "M-52 19V-75H52V19Z", "#fffbee", "#ba926e", 2);
      shape(c, "M-37 -54H38M-37 -40H23M-37 -26H32", null, "#907258", 2.5);
      c.restore();
    }
    shape(c, "M-63 -38L0 8L63 -38V34H-63Z", paper, "#a5724c", 2);
    if (open < 0.3) shape(c, "M-63 -40L0 " + (15 - 55 * ease(open, 0, 0.3)) + "L63 -40Z", "#fff1da", "#a5724c", 2);
    oval(c, 0, 6, 13, 13, "#a64536");
    shape(c, "M0 -2L2 4L8 6L2 8L0 14L-2 8L-8 6L-2 4Z", "#ffdfaa");
    c.restore();
  }
  function glint(c, x, y, radius) {
    if (radius <= 0) return;
    c.save();
    c.translate(x, y);
    c.scale(radius, radius);
    shape(c, "M0 -1Q.15 -.12 .84 0Q.15 .10 0 1Q-.15 .12 -.84 0Q-.15 -.12 0 -1Z", "#ffcc54", "#ffffed", 0.09);
    c.restore();
  }
  function storyEffects(c, prop, story) {
    if (prop.target && story.time >= invitationTime[story.id] && story.response === null && !story.opened) {
      const { x, y, radius } = prop.target;
      c.save();
      c.strokeStyle = "#d39633d9";
      c.lineWidth = 3.2;
      c.setLineDash([7, 11]);
      const phase = Math.sin(story.time / 261);
      c.lineDashOffset = story.time * 0.019;
      c.beginPath();
      if (prop.id === "pet") c.arc(x, y + 23, radius * (0.95 + 0.04 * phase), Math.PI * 1.05, Math.PI * 1.95);
      else c.arc(x, y, radius * (0.76 + 0.045 * phase), 0, Math.PI * 2);
      c.stroke();
      glint(c, x + radius * 0.56, y - radius * 0.54, 14 + 3 * phase);
      c.restore();
    }
    if (prop.burst?.amount) {
      const { x, y, amount: amount2 } = prop.burst;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * i / 3.5;
        const d = 43 + 29 * amount2;
        glint(c, x + d * Math.cos(a), y + d * Math.sin(a), clamp(amount2) * (10 + i % 3 * 3));
      }
    }
  }
  function fingers(c, grip2, side) {
    const { x, y, reach, mirror, curl } = grip2;
    if (!reach) return;
    c.save();
    c.translate(x, y);
    if (side) c.rotate(-Math.PI / 2);
    if (mirror) c.scale(-1, 1);
    c.beginPath();
    c.rect(-40, -44, 80, 44 + 27 * curl);
    c.clip();
    if (curl) {
      c.save();
      c.globalAlpha = 0.37 * curl;
      oval(c, 1, 7, 24, 11, "#5533295c");
      oval(c, 1, 6, 19, 15, "#79503485");
      c.restore();
    }
    c.translate(0, 23 * (1 - reach));
    const pinky = 1 + 6.5 * curl;
    const ring = 1 + 13.6 * curl;
    const middle = 2.6 + 14.8 * curl;
    const index = 1 + 12.8 * curl;
    const outline = `M-22 -3 C-21 -9 -18 -12 -14 -12 Q-11 -16 -6 -15
    Q-2 -19 4 -17 C8 -17 10 -14 13 -13 Q19 -13 21 -4
    Q23.5 3 21.4 ${index - 3} C20 ${index + 2} 14 ${index + 2} 11.6 ${index - 2.6}
    C10.2 ${middle + 3} 3 ${middle + 1.6} 0 ${middle - 3.5}
    C-3 ${ring + 2.6} -10 ${ring + 1} -10.9 ${ring - 5.8}
    C-12.6 ${pinky + 2.1} -18.8 ${pinky + 1.7} -20.2 ${pinky - 2.8} Q-22 1 -22 -3Z`;
    shape(c, outline, gradient(
      c,
      -5,
      -17,
      1,
      middle + 2,
      "#eba476",
      "#ffcfab",
      "#ffe7ce",
      "#ffedd6",
      "#f1ad85"
    ), "#78412b", 1.65);
    c.save();
    c.clip(new Path2D(outline));
    shape(c, "M-24 11Q-19 16 -17 -7L-14 -15L-25 -16Z", "#b956393d");
    shape(c, "M-12 -11Q-1 -18 10 -13Q14 -11 18 -7Q3 -10 -12 -6Z", "#ffefda7d");
    for (const [xx, bottom, tip] of [[-10.9, ring - 5.8, -3], [0, middle - 3.5, -6], [11.6, index - 2.6, -4.5]]) {
      c.save();
      c.translate(xx, bottom);
      const n = tip - bottom;
      shape(c, `M-2 2Q-0.4 -4 -2 ${n}Q3 -7 1 4Z`, "#d5724557");
      shape(c, `M-0.85 0.3 Q-0.3 -5 -1.9 ${n} Q1.4 -7 0.6 0.2Z`, "#9d4e2e");
      shape(c, `M-3 ${n + 1}q0.9 -1 1.3 -0.7`, null, "#ce79467a", 0.8);
      c.restore();
    }
    for (const [xx, yy] of [[-16, pinky], [-5, ring], [6, middle], [16, index]]) {
      oval(c, xx - 0.5, yy - 5, 2.7, 3, "#fff5e5b0");
      oval(c, xx + 0.7, yy - 3.4, 2.4, 1, "#f3a98857");
      oval(c, xx, -6, 2.1, 1.3, "#fff3db99");
    }
    c.restore();
    c.restore();
  }
  function shoulders(c, art, off, rim) {
    for (const g of rim.grips) {
      const upper = g.mirror ? art.right : art.left;
      const shoulder = onPanel(upper.shoulder, off);
      const elbow = rim.kind === "side" ? { x: shoulder.x + 9, y: shoulder.y + 46 } : { x: g.x + (g.mirror ? 6 : -6), y: shoulder.y + 74 };
      sleeve(c, art.upper, { x: 722, y: 460 }, { x: 732, y: 565 }, shoulder, elbow, g.mirror ? 0.65 : -0.65);
    }
  }
  function forearms(c, art, off, rim) {
    for (const g of rim.grips) {
      if (!g.reach) continue;
      const sign = g.mirror ? 1 : -1;
      const side = rim.kind === "side";
      const behind = 45 * (1 - g.reach);
      const cuff = side ? { x: g.x - 12 + behind, y: g.y + 9 } : { x: g.x + sign * 10, y: g.y - 14 + behind };
      const elbow = side ? { x: Math.min(g.x + 12, onPanel(art.left.shoulder, off).x + 6) + behind, y: g.y + 82 } : { x: g.x + sign * 49, y: g.y + 52 + behind };
      sleeve(c, art.puff, { x: 443, y: 486 }, { x: 455, y: 594 }, cuff, elbow, -sign * 0.71, 34);
    }
  }
  function drawRim(c, art, p, off, rim, drawBust) {
    const side = rim.kind === "side";
    c.save();
    c.beginPath();
    c.rect(-64, -64, side ? sideEdge + 64 : 896, side ? 896 : topEdge + 64);
    c.clip();
    shoulders(c, art, off, rim);
    c.save();
    if (side) {
      c.clip(new Path2D("M0 -64H456V382Q426 371 393 351L0 306Z"));
    }
    c.translate(off.dx, off.dy);
    rotateAt(c, pivot, rim.angle);
    drawBust();
    c.restore();
    forearms(c, art, off, rim);
    if (rim.bunny) {
      c.save();
      c.translate(rim.bunny.x, rim.bunny.y);
      c.rotate(rim.bunny.angle);
      c.scale(1.16, 1.16);
      c.translate(-448, -410);
      toy(c, art, p);
      c.restore();
    }
    if (off.star) glint(c, off.star.x, off.star.y, off.star.size);
    c.restore();
    for (const g of rim.grips) fingers(c, g, side);
  }
  class MascotRenderer {
    constructor(canvas, source, sources) {
      this.canvas = canvas;
      this.source = source;
      const context = canvas.getContext("2d");
      if (!context || !source.naturalWidth) throw new Error("Mascot artwork unavailable");
      this.c = context;
      this.art = rigArtwork(source, sources);
    }
    art;
    c;
    torso(pose) {
      const { c, art } = this;
      c.save();
      headTransform(c, pose);
      stamp(c, art.nape);
      c.restore();
      c.save();
      chestTransform(c, pose);
      throat(c, pose);
      stamp(c, art.jacketTop);
      bow(c, art, pose);
      c.restore();
    }
    face(pose, effects, prop) {
      const { c, art } = this;
      c.save();
      headTransform(c, pose);
      if (prop?.id === "pet" && prop.lift > 0) bareHead(c, art);
      else hair(c, art, pose);
      expression(c, this.source, pose);
      if (effects && pose.kaomoji) symbolAccents(c, pose.kaomoji);
      c.restore();
    }
    draw(pose, action = null, elapsed = 0, effects = true, extra = {}) {
      const { c, canvas, art } = this;
      c.save();
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.scale(canvas.width / FRAME_SIZE, canvas.height / FRAME_SIZE);
      c.translate(PADDING, PADDING);
      const { prop, offset, story } = extra;
      c.imageSmoothingQuality = "high";
      c.lineCap = "round";
      c.lineJoin = "round";
      if (offset?.rim) {
        drawRim(c, art, pose, offset, offset.rim, () => {
          this.torso(pose);
          this.face(pose, effects);
          if (effects && action) accents(c, action, elapsed, pose);
        });
        c.restore();
        return;
      }
      if (offset) c.translate(offset.dx, offset.dy);
      const sides = ["left", "right"];
      const joints = {
        left: armJoints(art.left, "left", pose.left, pose),
        right: armJoints(art.right, "right", pose.right, pose)
      };
      if (story && prop) {
        for (const side of sides) joints[side] = reachProp(joints[side], side, pose, prop, story);
      }
      const drawBunny = (opacity) => {
        if (!prop?.bunny || !opacity) return;
        const { x, y, scale } = prop.bunny;
        c.save();
        c.globalAlpha *= opacity;
        c.translate(x, y);
        c.scale(scale, scale);
        c.translate(-448, -410);
        toy(c, art, pose);
        c.restore();
      };
      const behind = prop?.bunny?.behind ?? 0;
      if (behind) drawBunny(behind);
      const foreground = (side) => {
        const { carry: carry2, curl, rise } = pose[side];
        return carry2 > 0 || curl > 0 || rise >= 0.4;
      };
      for (const side of sides) {
        upperArm(c, art, side, joints[side], pose);
        if (!foreground(side)) forearm(c, art, side, joints[side], pose[side]);
      }
      seatedLegsAndSkirt(c, art, pose);
      const bag = satchelJoints(pose, prop?.id === "pet" ? 0.75 * prop.lift : void 0);
      if (!bag.tuck) shoulderStrap(c, art, bag);
      this.torso(pose);
      if (!bag.tuck) rabbit(c, art, pose, bag, !!prop?.bunny);
      this.face(pose, effects, prop);
      if (prop?.id === "pet" && prop.lift > 0) carriedHat(c, art, pose, prop.lift);
      for (const side of sides) {
        if (foreground(side)) forearm(c, art, side, joints[side], pose[side]);
      }
      if (bag.tuck) {
        const gathered = pose.left.carry >= 0.55;
        if (!gathered) book(c, art, pose, joints.left.wrist, joints.right.wrist, !prop);
        shoulderStrap(c, art, bag);
        rabbit(c, art, pose, bag, !!prop?.bunny);
      }
      const left = joints.left.wrist, right = joints.right.wrist;
      if (prop?.id === "letter") envelope(c, left, right, prop.lift, prop.open);
      if (prop?.bunny) drawBunny(1 - behind);
      if (prop?.pat) patSatchel(c, art, right, prop.pat);
      if (bag.tuck && pose.left.carry >= 0.55) book(c, art, pose, left, right, !prop);
      if (effects && action === "butterfly") butterfly(c, elapsed, rightFingertip(joints.right));
      if (effects && action) accents(c, action, elapsed, pose);
      if (offset?.star) glint(c, offset.star.x, offset.star.y, offset.star.size);
      if (prop && story) storyEffects(c, prop, story);
      c.restore();
      return joints;
    }
  }
  async function image(name) {
    const art = new Image();
    art.src = assetUrl(name);
    await art.decode();
    return art;
  }
  function strip(a, b, start2, end) {
    const length2 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const x = (b.y - a.y) / length2, y = (a.x - b.x) / length2;
    const edge = (p, d) => ({ x: p.x + d * x, y: p.y + d * y });
    return [edge(a, start2), edge(b, end), edge(b, -end), edge(a, -start2)];
  }
  function hitArea(place, pose, offset, arms, target) {
    if (place.form === "badge") return "circle(50%)";
    const project = (v) => {
      const x = place.x0 + v.x * place.scale;
      return (place.flip ? place.width - x : x).toFixed(1) + " " + (place.y0 + v.y * place.scale).toFixed(1);
    };
    const rim = offset.rim;
    const behind = (q) => {
      if (rim?.kind === "side") return project({ x: Math.min(q.x, sideEdge), y: q.y });
      if (rim?.kind === "peek") return project({ x: q.x, y: Math.min(q.y, topEdge) });
      return project(q);
    };
    const xy = (v) => behind(onPanel(v, offset));
    if (target) {
      const [x, y] = xy(target).split(" ");
      return `circle(${Math.max(17, target.radius * place.scale)}px at ${x}px ${y}px)`;
    }
    const head = [
      [272, 149],
      [274, 103],
      [297, 63],
      [338, 43],
      [384, 38],
      [427, 49],
      [468, 78],
      [491, 124],
      [470, 176],
      [470, 228],
      [440, 244],
      [382, 249],
      [309, 251],
      [278, 214]
    ];
    const outline = head.map(([x, y]) => xy(headPosition({ x, y }, pose)));
    let d = "M" + outline.join("L") + "Z";
    if (rim) {
      const torso = [[327, 248], [430, 243], [449, 302], [409, 324], [322, 309]];
      d += "M" + torso.map(([x, y]) => xy({ x, y })).join("L") + "Z";
      for (const g of rim.grips) {
        if (g.reach < 0.28) continue;
        const r = 19 * g.reach;
        const x = g.x, y = g.y, front = 15 * g.curl;
        const hand = rim.kind === "side" ? [[x - r, y - r], [x + front, y - r], [x + front, y + r], [x - r, y + r]] : [[x - r, y - r], [x + r, y - r], [x + r, y + front], [x - r, y + front]];
        d += "M" + hand.map(([x2, y2]) => project({ x: x2, y: y2 })).join("L") + "Z";
        if (rim.kind === "side" && g.reach > 0.87) {
          const elbow = { x: Math.min(g.x + 12, onPanel({ x: 327, y: 294 }, offset).x + 6), y: g.y + 82 };
          d += "M" + strip({ x: x - 10, y: y + 15 }, elbow, 15, 24).map(behind).join("L") + "Z";
        }
      }
      if (rim.bunny) {
        const bunny = rim.bunny;
        const toy2 = [[-59, -26], [-33, -39], [-26, -56], [-11, -61], [28, -19], [27, 33], [7, 49], [-29, 18], [-33, -5]];
        d += "M" + toy2.map(([x, y]) => behind({ x: bunny.x + x, y: bunny.y + y - pose.bunnyLift })).join("L") + "Z";
      }
    } else if (arms) {
      const body = [[327, 266], [439, 266], [449, 374], [489, 458], [482, 483], [388, 493], [260, 487], [315, 386]];
      d += "M" + body.map(([x, y]) => xy({ x, y })).join("L") + "Z";
      for (const side of ["left", "right"]) {
        const { shoulder, elbow, wrist, hand } = arms[side];
        const angle = pose[side].rise > 0 ? hand : side === "left" ? -1.87 : 1.87;
        const finger = { x: wrist.x + Math.sin(angle) * 30, y: wrist.y - Math.cos(angle) * 30 };
        for (const link of [strip(shoulder, elbow, 19, 22), strip(elbow, wrist, 23, 14), strip(wrist, finger, 12, 9)]) {
          d += "M" + link.map(xy).join("L") + "Z";
        }
        const { knee, ankle, toe } = legJoints(side, pose);
        const points = [
          [knee.x - 22, knee.y - 21],
          [knee.x + 21, knee.y - 21],
          [ankle.x + 20, ankle.y + 10],
          [toe.x + 25, toe.y + 7],
          [toe.x + 14, toe.y + 22],
          [toe.x - 21, toe.y + 17],
          [toe.x - 25, toe.y - 3],
          [ankle.x - 19, ankle.y]
        ];
        d += "M" + points.map(([x, y]) => xy({ x, y })).join("L") + "Z";
      }
    }
    return 'path("' + d + '")';
  }
  const staticFrame = {
    butterfly: 4100,
    blink: 720,
    cheer: 1234,
    peek: 2720,
    hum: 1240,
    greet: 1010,
    kitty: 1130,
    raspberry: 990,
    dizzy: 1280,
    excited: 940,
    seethe: 1210,
    puzzled: 990,
    bawl: 1180,
    siesta: 1720
  };
  class CompanionActor {
    constructor(hooks) {
      this.hooks = hooks;
      this.stage.hidden = true;
      this.hit.type = "button";
      this.canvas.width = this.canvas.height = 448;
      this.canvas.setAttribute("aria-hidden", "true");
      this.stage.append(this.canvas, this.hit);
      this.installPointer();
    }
    stage = el("div", "friend-stage");
    canvas = el("canvas", "friend-canvas");
    hit = el("button", "friend-touch");
    renderer;
    player = new MascotPlayer();
    idle = new IdleSequence("normal");
    place;
    pose;
    offset = { dx: 0, dy: 0 };
    prop;
    room;
    pending;
    signature = Infinity;
    entering = false;
    frame = 0;
    previous = 0;
    timer = 0;
    stillTimer = 0;
    stillStory;
    paused = true;
    reduced = false;
    dead = false;
    lastPat = -Infinity;
    pointer;
    lastTouch = -Infinity;
    ignoreClick = 0;
    async load() {
      if (typeof Path2D === "undefined" || !HTMLImageElement.prototype.decode) return;
      try {
        const [base, wave, hat, read] = await Promise.all([
          image("capsule-mascot.png"),
          image("motion-wave.png"),
          image("motion-hat.png"),
          image("motion-read.png")
        ]);
        if (this.dead) return;
        this.renderer = new MascotRenderer(this.canvas, base, { wave, hat, read });
        this.hooks.ready();
      } catch {
        this.stage.hidden = true;
      }
    }
    get loaded() {
      return !!this.renderer;
    }
    get busy() {
      return !!this.pointer || performance.now() - this.lastTouch < 700;
    }
    layout(place, room, state, label) {
      const level = state.activity;
      if (this.idle.activity !== level) {
        this.idle = new IdleSequence(level);
        this.player.play(null, level);
      }
      if (room !== this.room) {
        this.stopTouch();
        this.room = room;
        this.player.play(null, level);
        if (room) this.pending = void 0;
      }
      const reduced = !state.motion || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (this.reduced !== reduced) {
        this.reduced = reduced;
        window.clearTimeout(this.timer);
        this.previous = 0;
        this.player.seek(null, 0);
        this.idle.defer();
      }
      if (place && this.place?.form !== place.form) {
        if (signatureDuration[place.form] && !this.busy) this.player.play(null, level);
        this.signature = 0;
        this.entering = true;
        this.stopTouch();
        this.idle.defer();
      }
      this.place = place;
      this.paused = !place || document.visibilityState === "hidden";
      this.stage.hidden = !place || !this.renderer;
      if (!place || this.paused) {
        this.pause();
        return;
      }
      if (!this.renderer) {
        this.syncStillStory(room?.story);
        return;
      }
      const { x, y, width, height, scale, flip, x0, y0, form } = place;
      this.stage.dataset.form = form;
      this.stage.dataset.facing = flip ? "left" : "right";
      this.hit.setAttribute("aria-label", label);
      this.hit.tabIndex = room ? -1 : 0;
      this.hit.disabled = false;
      Object.assign(this.stage.style, { left: x + "px", top: y + "px", width: width + "px", height: height + "px" });
      const pixels = FRAME_SIZE * scale;
      Object.assign(this.canvas.style, {
        width: pixels + "px",
        height: pixels + "px",
        top: y0 - PADDING * scale + "px",
        left: (flip ? width - x0 - pixels + PADDING * scale : x0 - PADDING * scale) + "px",
        transform: flip ? "scaleX(-1)" : "none"
      });
      if (this.pending && !room) {
        const action = this.pending;
        this.pending = void 0;
        this.play(action);
      } else this.refresh();
    }
    forward(action) {
      if (this.paused) this.pending = action;
      else this.play(action);
    }
    play(action) {
      if (this.place?.form !== "side" && this.place?.form !== "peek") this.signature = Infinity;
      this.idle.defer();
      window.clearTimeout(this.timer);
      if (this.reduced) {
        this.player.seek(action, action ? staticFrame[action] ?? durations[action] * 0.45 : 0);
        if (!this.room) this.timer = window.setTimeout(() => {
          this.player.seek(null, 0);
          this.refresh();
        }, 1750);
      } else this.player.play(action, this.idle.activity);
      this.refresh();
    }
    refresh() {
      if (!this.renderer || !this.place || this.paused || this.dead) return;
      if (this.reduced) {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.signature = Infinity;
      }
      this.syncStillStory(this.reduced ? this.room?.story : void 0);
      this.draw(0);
      this.schedule();
    }
    // Reduced motion uses discrete invitation / reply / return frames. Keep
    // those playable without a continuous animation loop or hidden-tab timers.
    syncStillStory(story) {
      const previous = this.stillStory;
      if (story && previous?.story === story && previous.answered === (story.response !== null) && previous.opened === story.opened) return;
      window.clearTimeout(this.stillTimer);
      this.stillStory = void 0;
      if (!story) return;
      const answered = story.response !== null;
      const remaining = answered ? finishTime - Math.max(0, story.response ?? 0) : storyTimeout - story.time + (story.openedAt ?? 0);
      this.stillStory = { story, start: performance.now(), answered, opened: story.opened };
      this.stillTimer = window.setTimeout(() => {
        this.stillStory = void 0;
        if (this.dead || this.paused || this.room?.story !== story) return;
        if (!answered) {
          story.cancelled = true;
          story.response = 0;
          this.hooks.ready();
        } else this.hooks.finished();
      }, Math.max(0, remaining));
    }
    schedule() {
      if (!this.frame && !this.paused && !this.reduced && !this.dead && this.renderer) {
        this.frame = requestAnimationFrame(this.tick);
      }
    }
    tick = (now) => {
      this.frame = 0;
      if (this.paused || this.dead || this.reduced || !this.place) return;
      const active = this.room?.story || this.player.action || this.signature < signatureDuration[this.place.form];
      const elapsed = this.previous ? now - this.previous : 0;
      if (!this.previous || elapsed >= (active ? 31 : 72)) {
        this.previous = now;
        this.draw(Math.min(elapsed, 120));
      }
      this.schedule();
    };
    draw(dt) {
      if (!this.place || !this.renderer) return;
      const { form } = this.place;
      const story = this.room?.story;
      if (this.pointer && this.pointer.story !== story) this.stopTouch();
      const level = this.idle.activity;
      const extra = {};
      const frame = this.player.advance(dt);
      let pose = frame.pose;
      this.offset = { dx: 0, dy: 0 };
      if (story) {
        const wasCancelled = story.cancelled;
        if (advanceStory(story, dt)) {
          this.hooks.finished();
          return;
        }
        if (!wasCancelled && story.cancelled) this.hooks.ready();
        const at = this.reduced ? {
          ...story,
          time: Math.max(1580, (story.openedAt ?? 0) + 360),
          response: story.response === null ? null : story.cancelled ? finishTime : story.id === "five" ? 196 : 1160
        } : story;
        pose = samplePose(at.time, null, 0, void 0, level);
        extra.story = at;
        extra.prop = storyPose(pose, at);
        if (at.id === "pet" && at.response === null && extra.prop.lift >= 0.99 && this.pointer && !this.reduced) {
          const { start: start2, last } = this.pointer;
          pose.tilt += 5.8 * Math.tanh((last.x - start2.x) / 60);
          pose.nod += 3.5;
          pose.smile = pose.blush = pose.lidL = pose.lidR = 1;
        }
      } else {
        const active = this.signature < signatureDuration[form];
        if (active || form === "side" || form === "peek") {
          extra.offset = this.offset = perform(pose, form, this.signature, level, this.entering, !!frame.action);
          if (active) this.signature += dt;
        }
        if (!active && !frame.action && !this.reduced && !this.room && this.hooks.available() && !this.pointer) {
          const action2 = this.idle.advance(dt);
          if (action2) {
            if (signatureDuration[form]) {
              this.entering = false;
              this.signature = 0;
            } else this.player.play(action2, level);
          }
        }
      }
      this.pose = pose;
      this.prop = extra.prop;
      const action = story ? null : frame.action;
      const marker = story?.id ?? action ?? (this.signature < signatureDuration[form] ? form : "idle");
      if (this.stage.dataset.performing !== marker) this.stage.dataset.performing = marker;
      const joints = this.renderer.draw(pose, action, frame.elapsed, true, extra);
      this.hit.style.clipPath = hitArea(this.place, pose, this.offset, joints, extra.prop?.target);
    }
    point(e) {
      const box = this.stage.getBoundingClientRect();
      const place = this.place;
      const x = (e.clientX - box.left) * place.width / (box.width || place.width);
      const y = (e.clientY - box.top) * place.height / (box.height || place.height);
      return onFigure({
        x: ((place.flip ? place.width - x : x) - place.x0) / place.scale,
        y: (y - place.y0) / place.scale
      }, this.offset);
    }
    stopTouch() {
      const id = this.pointer?.id;
      this.pointer = void 0;
      this.player.pet();
      this.player.lookAt();
      if (id !== void 0) {
        this.ignoreClick = performance.now() + 600;
        if (this.hit.hasPointerCapture?.(id)) this.hit.releasePointerCapture(id);
      }
    }
    hitPart(point) {
      if (this.place?.form === "badge" || this.room?.story) return "head";
      const rim = this.offset.rim;
      if (rim) {
        const q = onPanel(point, this.offset);
        if (rim.grips.some((g) => Math.abs(q.x - g.x) < 23 && Math.abs(q.y - g.y) < 24)) return "sleeve";
        if (rim.bunny && q.y > rim.bunny.y - 65 && q.x > rim.bunny.x - 68) return "bunny";
        const face = mascotHit(point, this.pose);
        return face === "head" || face === "leftCheek" || face === "rightCheek" ? face : "sleeve";
      }
      return mascotHit(point, this.pose) ?? "sleeve";
    }
    gesture(hit, point) {
      const now = performance.now();
      this.lastTouch = now;
      let action;
      switch (hit) {
        case "head":
          action = now - this.lastPat <= 1500 ? "hat" : "pat";
          this.lastPat = now;
          break;
        case "bunny":
          action = "bunny";
          break;
        case "shoes":
          action = "swing";
          break;
        case "sleeve":
          action = this.offset.rim ? "giggle" : this.idle.activity === "normal" ? "wave" : routines[this.idle.activity].signature;
          break;
        default: {
          const left = hit === "leftCheek" !== !!this.place?.flip;
          const symbols = this.room && isKaomoji(this.room.action);
          action = symbols ? left ? "kitty" : "raspberry" : left ? "puff" : "giggle";
        }
      }
      if (this.place?.form === "badge") {
        this.player.play(null);
        this.signature = 0;
        if (this.reduced) this.play("raspberry");
      } else if (action !== "pat" || !point || this.player.action !== "pat") this.play(action);
      this.hooks.gesture(action);
    }
    installPointer() {
      this.hit.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || this.pointer || !this.place) return;
        e.preventDefault();
        const point = this.point(e);
        const hit = this.hitPart(point);
        this.pointer = { id: e.pointerId, hit, start: point, last: point, story: this.room?.story };
        this.hit.setPointerCapture?.(e.pointerId);
        if (hit === "head" && !this.room?.story && this.place.form !== "badge" && performance.now() - this.lastPat > 1500) {
          this.play("pat");
          this.player.pet(point);
        }
      });
      this.hit.addEventListener("pointermove", (e) => {
        if (!this.place) return;
        const point = this.point(e);
        if (!this.pointer) {
          this.player.lookAt(point);
          return;
        }
        if (e.pointerId !== this.pointer.id) return;
        this.pointer.last = point;
        if (this.pointer.hit === "head") this.player.pet(point);
      });
      this.hit.addEventListener("pointerleave", () => {
        if (!this.pointer) this.player.lookAt();
      });
      const end = (e) => {
        if (!this.pointer || this.pointer.id !== e.pointerId) return;
        const { hit, start: start2, last } = this.pointer;
        this.stopTouch();
        if (e.type !== "pointerup") return;
        const distance = Math.hypot(last.x - start2.x, last.y - start2.y);
        if (distance > (hit === "head" && (!this.room?.story || this.room.story.id === "pet") ? 310 : 78)) return;
        if (this.room?.story && this.prop?.target) this.hooks.answer();
        else this.gesture(hit, last);
      };
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) this.hit.addEventListener(type, end);
      this.hit.addEventListener("click", (e) => {
        e.stopPropagation();
        if (e.detail && performance.now() < this.ignoreClick) return;
        if (this.room?.story) this.hooks.answer();
        else this.gesture("head");
      });
    }
    pause() {
      cancelAnimationFrame(this.frame);
      this.frame = this.previous = 0;
      if (this.stillStory) {
        const { story, start: start2 } = this.stillStory;
        advanceStory(story, Math.max(0, performance.now() - start2));
        this.syncStillStory();
      }
      this.stopTouch();
    }
    suspend() {
      this.paused = true;
      this.pause();
    }
    leave() {
      this.suspend();
      this.place = void 0;
    }
    destroy() {
      this.dead = true;
      this.pause();
      window.clearTimeout(this.timer);
      this.stage.remove();
    }
  }
  const words = {
    name: ["小千寻", "Chihiro"],
    room: ["陪伴手账", "Companion journal"],
    back: ["返回设置", "Back to settings"],
    visit: ["和她玩", "Play"],
    motion: ["人物动画", "Character animation"],
    speech: ["主动台词", "Proactive messages"],
    quiet: ["安静", "Quiet"],
    normal: ["日常", "Daily"],
    lively: ["活泼", "Lively"],
    quietHint: ["静静陪着你，重要的额度变化才开口。", "Quiet company, with essential quota updates."],
    normalHint: ["翻翻书，哼哼歌，偶尔和你搭话。", "Reading, humming and an occasional hello."],
    livelyHint: ["追蝴蝶、踢踢腿，打字时也会来找你。", "Chasing butterflies and chatting as you type."],
    petLabel: ["轻触小千寻 · 摸摸头", "Pat Chihiro"],
    gestures: ["动作与表情", "Actions & expressions"],
    iconic: ["颜文字", "Kaomoji"],
    surprise: ["亲密互动", "Special moments"],
    replay: ["再玩一次", "Replay"],
    done: ["这次先到这里", "Finish"],
    saveFailed: ["暂时无法保存，互动仍可继续。", "Progress unavailable. You can still play."],
    rules: ["七站共享 · 每天首开面板和首次互动各得 1 点", "Shared across 7 sites. +1 daily for opening the panel and +1 for interacting."],
    all: ["全部互动已解锁", "All moments unlocked"],
    tip: ["试试摸头、戳脸颊、兔兔和小鞋子。", "Try the hat, cheeks, bunny and shoes."],
    kaomojiTip: ["左脸变小猫，右脸眨眼吐舌。", "Tap the left cheek for cat eyes or the right for a wink."],
    fiveInvite: ["隔空击掌，来吗？点一下我！", "High five? Tap me!"],
    hideInvite: ["咦，兔兔又躲哪儿去了？点我一起找找。", "Where did Bunny go? Tap me to help look."],
    letterInvite: ["偷偷给你写了张纸条，点我收下吧。", "I wrote you a little note. Tap me to read it."],
    petInvite: ["帽子可以先摘掉，想让你摸摸头。", "I can take my hat off. A little pat?"],
    hugInvite: ["兔兔和我都想要个抱抱，点我一下嘛。", "Bunny and I could use a hug. Tap me?"],
    greet: ["今天也一起加油呀！", "We’ve got this!"],
    rest: ["喝口水，松松肩膀吧。", "A sip of water and a shoulder stretch?"],
    evening: ["夜深啦，兔兔已经打瞌睡了。", "It’s late. Bunny is nodding off."],
    read: ["我帮你守着这一页。", "I’ll keep your place."],
    five: ["隔空击掌", "High five"],
    hide: ["兔兔捉迷藏", "Find Bunny"],
    letter: ["偷偷递纸条", "A little note"],
    pet: ["主动求摸头", "A pat, please"],
    hug: ["主动求抱抱", "A bunny hug"],
    fiveAsk: ["碰一下我的手心！", "Tap my palm!"],
    hideAsk: ["兔兔藏在哪儿？点点它的耳朵。", "Where’s Bunny? Tap an ear."],
    letterAsk: ["这张小纸条，给你的。", "A little note for you."],
    petAsk: ["帽子摘好啦，摸摸头嘛。", "My hat’s off. A little pat?"],
    hugAsk: ["伸出手，一起抱抱兔兔吧。", "Let’s give Bunny a hug."],
    fiveYes: ["啪！配合得真好！", "High five! Great timing!"],
    hideYes: ["找到啦！快回包里来。", "Found you! Back in the bag."],
    letterYes: ["替你收好啦。", "I’ll keep it safe for you."],
    petYes: ["嘿嘿，再待一会儿吧。", "Hehe. Stay a little longer?"],
    hugYes: ["唔，好暖和呀。", "So cozy!"],
    respond: ["回应她", "Respond"],
    unfold: ["展开纸条", "Open the note"],
    fold: ["收好纸条", "Fold the note"],
    finished: ["下次再一起玩吧。", "Let’s play again soon."],
    patSay: ["嘿嘿，帽子要歪啦。", "Hehe, my hat’s slipping!"],
    winkSay: ["刚才那颗星星，看见了吗？", "Did you catch that star?"],
    bunnySay: ["兔兔也来打招呼啦。", "Bunny says hello!"],
    puffSay: ["脸颊都要鼓起来了！", "Puffy cheeks!"],
    smileSay: ["好痒呀！", "That tickles!"],
    shoeSay: ["一、二，跟上节拍！", "One, two, tap along!"],
    hatSay: ["这次我护住啦。", "Got my hat this time!"]
  };
  const actionNames = {
    butterfly: ["追蝴蝶", "Butterfly"],
    pat: ["摸摸头", "Head pat"],
    bunny: ["戳兔兔", "Bunny"],
    read: ["翻翻书", "Turn a page"],
    hat: ["护帽子", "Hold hat"],
    wave: ["招招手", "Wave"],
    blink: ["眨眨眼", "Blink"],
    swing: ["晃晃腿", "Swing legs"],
    watch: ["看读数", "Look over"],
    sneeze: ["打喷嚏", "Sneeze"],
    sleep: ["打瞌睡", "Nod off"],
    stretch: ["伸懒腰", "Stretch"],
    worry: ["有点担心", "Worried"],
    empty: ["小乌云", "Rain cloud"],
    cheer: ["开心庆祝", "Celebrate"],
    stargaze: ["星星眼", "Starry eyes"],
    puff: ["鼓鼓脸", "Puffy cheeks"],
    giggle: ["笑出声", "Giggle"],
    curious: ["歪头听", "Listen"],
    shy: ["害羞点头", "Shy nod"],
    peek: ["捧书偷瞄", "Peek over book"],
    hum: ["和兔兔哼歌", "Hum with Bunny"],
    greet: ["眨眼招手", "Wink & wave"],
    kitty: ["猫里猫气", "Cat eyes"],
    raspberry: ["调皮", "Teasing"],
    dizzy: ["混乱", "Dizzy"],
    excited: ["迫不及待", "Excited"],
    seethe: ["强压怒火", "Fuming"],
    puzzled: ["疑惑不解", "Puzzled"],
    bawl: ["大哭", "Cry"],
    siesta: ["休憩", "Nap"]
  };
  const phrase = (lang, key2) => words[key2][lang === "zh-CN" ? 0 : 1];
  function progressText(lang, state) {
    return lang === "zh-CN" ? `陪伴 ${state.days} 天 · 好感 ${state.points}` : `${state.days} ${state.days === 1 ? "day" : "days"} · ${state.points} bond`;
  }
  function unlockText(lang, id) {
    return (lang === "zh-CN" ? "新互动 · " : "New · ") + phrase(lang, id);
  }
  const notes = [
    ["忙完这一小段，就和我一起伸个懒腰吧。", "When you finish this bit, let’s stretch together."],
    ["兔兔留了半块饼干，说是特意给你的。", "Bunny saved half a biscuit just for you."],
    ["今天的风很轻，正好翻到喜欢的那一页。", "A soft breeze turned the book to my favourite page."],
    ["我在这一页夹了朵小花。下次再一起看呀。", "I pressed a flower here. Let’s find it next time."],
    ["我数了三颗星星，最亮的那颗归你。", "I counted three stars. The brightest one is yours."]
  ];
  function storyText(lang, story) {
    if (story.cancelled) return phrase(lang, "finished");
    if (story.response !== null) return phrase(lang, `${story.id}Yes`);
    if (story.opened) return "“" + notes[(story.message ?? 0) % notes.length][lang === "zh-CN" ? 0 : 1] + "”";
    return phrase(lang, `${story.id}Ask`);
  }
  function button(id, label, style) {
    const b = actionButton("friend-" + id, label, style);
    b.textContent = label;
    return b;
  }
  function progress(lang, state, journal, recent) {
    const zh = lang === "zh-CN";
    const next = milestones.find((m) => !state.unlocked.includes(m.id));
    const bar = el("div", "friend-track");
    const fill = el("span", "");
    fill.style.width = (next ? Math.min(100, state.points / next.points * 100) : 100) + "%";
    bar.append(fill);
    const status = textEl("span", "friend-progress", progressText(lang, state));
    const line = node("div", "friend-head", [
      node("span", "friend-portrait", [decorativeAsset("capsule-mascot.png", "")]),
      node("div", "friend-name", [textEl("strong", "", phrase(lang, "name")), status])
    ]);
    if (!journal) line.append(button("journal", phrase(lang, "visit") + " ›", "friend-primary"));
    else line.append(textEl("span", "friend-bond", "♥ " + state.unlocked.length + " / " + milestones.length));
    const hint = next ? (zh ? `再得 ${next.points - state.points} 点 · ` : `${next.points - state.points} more · `) + phrase(lang, next.id) : phrase(lang, "all");
    const statusLine = textEl("div", "friend-next", recent ? "✦ " + unlockText(lang, recent) : hint);
    statusLine.setAttribute("role", "status");
    return node("div", "friend-overview", [line, bar, statusLine]);
  }
  function companionSettings(lang, state, failed, recent) {
    const box = node("div", "layout-box friend-box", [progress(lang, state, false, recent)]);
    box.dataset.nodeKey = "friend-settings";
    const choices = el("div", "friend-levels");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", lang === "zh-CN" ? "活跃程度" : "Activity");
    for (const level of ["quiet", "normal", "lively"]) {
      const item = button(level, phrase(lang, level), "friend-level");
      item.setAttribute("aria-pressed", String(state.activity === level));
      choices.append(item);
    }
    box.append(choices, textEl("div", "settings-help", phrase(lang, `${state.activity}Hint`)));
    for (const key2 of ["motion", "speech"]) {
      const item = actionButton("friend-" + key2, phrase(lang, key2), "settings-line toggle-option");
      item.setAttribute("role", "switch");
      item.setAttribute("aria-checked", String(state[key2]));
      item.append(textEl("span", "settings-label", phrase(lang, key2)), el("span", "toggle-track"));
      box.append(item);
    }
    if (failed) box.append(textEl("div", "layout-warning", phrase(lang, "saveFailed")));
    return box;
  }
  function companionJournal(lang, state, room, select, recent) {
    const zh = lang === "zh-CN";
    const story = room.story;
    const container = el("section", "settings-popover friend-journal");
    container.dataset.nodeKey = "journal";
    container.setAttribute("role", "dialog");
    container.setAttribute("aria-label", phrase(lang, "room"));
    const back = button("back", "‹ " + phrase(lang, "back"), "text-button");
    container.append(node("div", "settings-header", [textEl("strong", "settings-title", phrase(lang, "room")), back]));
    const content = node("div", "settings-content", [progress(lang, state, true, recent)]);
    const stage = el("div", "friend-stage-slot");
    stage.dataset.nodeKey = "friend-slot";
    stage.dataset.ownedChildren = "";
    stage.append(decorativeAsset("capsule-mascot.png", "friend-fallback"));
    const caption = story ? storyText(lang, story) : phrase(lang, isKaomoji(room.action) ? "kaomojiTip" : "tip");
    const cue = textEl("div", "friend-cue", caption);
    cue.setAttribute("role", "status");
    if (story?.opened && story.response === null) cue.classList.add("friend-letter");
    content.append(stage, cue);
    if (story) {
      const label = story.id === "letter" ? story.opened ? "fold" : "unfold" : "respond";
      const reply = button("answer", phrase(lang, label), "friend-primary");
      reply.setAttribute("aria-disabled", String(story.response !== null));
      const leave = button("end", phrase(lang, "done"), "text-button");
      content.append(node("div", "friend-controls", [reply, leave]));
    } else {
      const actions = el("select", "settings-input friend-picker");
      actions.dataset.nodeKey = "friend-select";
      actions.setAttribute("aria-label", phrase(lang, "gestures"));
      for (const name of Object.keys(actionNames)) {
        const title = actionNames[name][zh ? 0 : 1];
        const option = textEl("option", "", isKaomoji(name) ? phrase(lang, "iconic") + " · " + title : title);
        option.value = name;
        actions.append(option);
      }
      actions.value = room.action;
      actions.addEventListener("change", () => select(actions.value));
      const replay = button("replay", phrase(lang, "replay"), "friend-primary");
      content.append(node("div", "friend-controls", [actions, replay]));
    }
    const list = el("div", "friend-list");
    for (const entry of milestones) {
      const open = state.unlocked.includes(entry.id);
      const tile = button("play-" + entry.id, phrase(lang, entry.id), "friend-tile");
      tile.disabled = !open;
      tile.setAttribute("aria-pressed", String(story?.id === entry.id));
      const cost = textEl("small", "", open ? "✦" : "♡ " + entry.points);
      tile.append(cost);
      if (!open) tile.setAttribute("aria-label", phrase(lang, entry.id) + (zh ? "，解锁好感 " : ", bond ") + entry.points);
      list.append(tile);
    }
    content.append(
      textEl("div", "friend-subtitle", phrase(lang, "surprise")),
      list,
      textEl("div", "settings-help", phrase(lang, "rules"))
    );
    container.append(content);
    return container;
  }
  function bucket(key2) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < key2.length; i++) {
      a = Math.imul(a ^ key2.charCodeAt(i), 16777619);
      b = Math.imul(b, 33) ^ key2.charCodeAt(i);
    }
    return (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36);
  }
  function usable(meter) {
    return meter.metricKind !== "balance" && meter.metricKind !== "subscription" && meter.rawKind !== "credits" && meter.rawKind !== "chatgpt.subscription" && !isContribution(meter) && (!isChatGptPlanWindow(meter) || !!meter.windowSeconds) && meter.quotaState !== "unknown" && meter.source !== "estimate" && meter.source !== "unknown" && (meter.quotaState === "blocked" || [meter.remaining, meter.remainingPercent, meter.usedPercent].some(Number.isFinite));
  }
  class QuotaTracker {
    last = /* @__PURE__ */ new Map();
    ignored = /* @__PURE__ */ new Map();
    scope = "";
    plan = "";
    reset() {
      this.last.clear();
      this.ignored.clear();
      this.scope = this.plan = "";
    }
    // Re-check before speaking. A different endpoint may have published a
    // newer observation or changed the active plan while storage was busy.
    latest(change) {
      const last = this.last.get(change.id);
      if (change.imageSuccess) {
        return !last && this.ignored.get(change.id) === change.at ? change : void 0;
      }
      if (last?.level !== change.level || last.since !== change.at) return;
      return { ...change, meter: last.meter };
    }
    accept(snapshot, view, previous, origin = "live", now = Date.now()) {
      if (!snapshot || snapshot.errorCode === "UNAUTHORIZED" || snapshot.platform === "chatgpt" && !snapshot.scopeKey) {
        this.reset();
        return [];
      }
      const { platform: platform2, scopeKey } = snapshot;
      const scope = platform2 + "/" + (scopeKey ?? "");
      const plan = view.primary.find((m) => m.chatGptPlan)?.chatGptPlan;
      if (scope !== this.scope || plan && this.plan && plan !== this.plan) {
        this.reset();
        this.scope = scope;
      }
      if (plan) this.plan = plan;
      const changes = [];
      const imageId = bucket(scope + "/" + IMAGE_GENERATION_KEY + "/");
      if (typeof origin === "object" && origin.image === "success") {
        const old = this.last.get(imageId);
        if (old?.level === "empty" && origin.at > old.at && now - origin.at <= STALE_METER_MS && origin.at <= now + 6e4) {
          changes.push({
            id: imageId,
            before: "empty",
            level: "ok",
            at: origin.at,
            previousAt: old.at,
            meter: old.meter,
            imageSuccess: true
          });
          this.last.delete(imageId);
          this.ignored.set(imageId, origin.at);
        }
      }
      if (snapshot.status === "error") return changes;
      const present = /* @__PURE__ */ new Set();
      for (const meter of view.byKey.values()) {
        const window2 = isChatGptPlanWindow(meter) ? meter.chatGptPlan : meter.windowSeconds;
        const id = bucket(scope + "/" + rowId(meter) + "/" + (window2 ?? ""));
        present.add(id);
        const at = meter.observedAt ?? snapshot.updatedAt;
        const started = meter.requestStartedAt ?? at;
        if (!Number.isSafeInteger(at) || at <= 0 || at > now + 6e4 || !Number.isFinite(started)) continue;
        if (origin === "cache" || previous.has(meter.key)) {
          this.ignored.set(id, Math.max(at, this.ignored.get(id) ?? 0));
          continue;
        }
        if (at <= (this.ignored.get(id) ?? 0) || !usable(meter) || waitingForUpdate(meter, now) || now - at > STALE_METER_MS) continue;
        const old = this.last.get(id);
        if (old && (started < old.started || at <= old.at)) continue;
        const level = meterAlert(meter, now) ?? "ok";
        this.last.set(id, { level, at, started, meter, since: old?.level === level ? old.since : at });
        this.ignored.delete(id);
        if (!old) {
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
        for (const [key2, old] of this.last) {
          if (!present.has(key2) && old.at < snapshot.updatedAt) this.last.delete(key2);
        }
      }
      for (const [key2, at] of this.ignored) if (now - at > STALE_METER_MS) this.ignored.delete(key2);
      return changes;
    }
  }
  function describeQuota(notices, view, lang, previous = /* @__PURE__ */ new Set(), now = Date.now()) {
    const zh = lang === "zh-CN";
    const empty = notices.find((n) => n.level === "empty");
    const low = notices.find((n) => n.level === "low" && n.before !== "empty");
    const restored = notices.find((n) => n.before === "empty" && n.level !== "empty");
    const change = empty ?? low ?? restored;
    if (!change) return;
    const meter = change.meter;
    const name = shortName(lang, meter);
    const live = (m) => !previous.has(m.key) && usable(m) && !!m.observedAt && now - m.observedAt <= STALE_METER_MS && m.observedAt <= now + 6e4 && !waitingForUpdate(m, now);
    const left = (m) => m.remainingPercent != null ? (zh ? "还剩 " : "") + planPercent(m.remainingPercent) + (zh ? "%" : "% left") : m.usedPercent != null ? (zh ? "已用 " : "") + planPercent(m.usedPercent) + (zh ? "%" : "% used") : readingValue(lang, m);
    const line = (m) => shortName(lang, m) + (zh ? "" : " ") + left(m);
    if (empty) {
      const second = notices.find((n) => n !== empty && n.level === "empty");
      const lowRow = low?.meter ?? view.primary.find((m) => live(m) && meterAlert(m, now) === "low");
      const names = second ? name + (zh ? "和" : " and ") + shortName(lang, second.meter) : name;
      const time = !second && !meter.imageLimit && isChatGptPlanWindow(meter) ? formatResetLocalized(lang, meter, now) : "";
      const tail2 = lowRow ? (zh ? "，" : ". ") + line(lowRow) : time ? zh ? "，" + time + "后重置" : ". Resets in " + time : "";
      const exhausted = meter.quotaState === "blocked" ? zh ? "已达上限" : " limit reached" : zh ? "用完啦" : " used up";
      return { action: "empty", text: names + exhausted + tail2 + (zh ? "。" : ".") };
    }
    if (low) return { action: "worry", text: line(meter) + (zh ? "，省着点用呀。" : ". Running low.") };
    const blocked = view.alerts.find((m) => live(m) && meterAlert(m, now) === "empty");
    const tail = blocked ? zh ? "，" + shortName(lang, blocked) + "仍用尽" : ". " + shortName(lang, blocked) + " still empty" : "";
    const value = change.imageSuccess ? zh ? "可以继续生成图片啦" : "Image generation is available again" : meter.remainingPercent != null ? name + (zh ? "恢复到 " : " is back to ") + planPercent(meter.remainingPercent) + (zh ? "% 了" : "%") : name + (zh ? "恢复啦，" : " available again, ") + left(meter);
    return {
      action: blocked || change.level === "low" ? "watch" : "cheer",
      text: value + tail + (zh ? "。" : ".")
    };
  }
  const sayOnTouch = {
    pat: "patSay",
    hat: "hatSay",
    bunny: "bunnySay",
    swing: "shoeSay",
    puff: "puffSay",
    giggle: "smileSay"
  };
  function relativeBox(item, host) {
    let x = 0, y = 0;
    for (let e = item; e && e !== host; e = e.offsetParent) {
      x += e.offsetLeft;
      y += e.offsetTop;
    }
    return { x, y, width: item.offsetWidth, height: item.offsetHeight };
  }
  class Companion {
    constructor(shadow, root, store, callbacks) {
      this.shadow = shadow;
      this.root = root;
      this.store = store;
      this.callbacks = callbacks;
      this.voice.hidden = true;
      this.voice.setAttribute("role", "status");
      this.actor = new CompanionActor({
        gesture: (action) => this.gesture(action),
        answer: () => this.respond(),
        finished: () => this.finishStory(),
        ready: () => this.callbacks.render(),
        available: () => !this.busy && this.voice.hidden
      });
      this.shadow.append(this.actor.stage, this.voice);
      this.unsubscribe = store.listen((s) => this.apply(s));
      this.media?.addEventListener?.("change", this.redraw);
      void this.send({ type: "read" });
    }
    actor;
    voice = el("div", "friend-bubble");
    quota = new QuotaTracker();
    media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    state = companionState();
    place;
    context = { settings: false, note: false, dragging: false, lang: "zh-CN" };
    room;
    nextAction;
    invitation;
    voiceTimer = 0;
    voicePriority = 0;
    chatTime = 0;
    lastTick = Date.now();
    chatIndex = 0;
    noteIndex = 0;
    dead = false;
    failed = false;
    sequence = 0;
    pending = /* @__PURE__ */ new Map();
    previous = /* @__PURE__ */ new Set();
    noticeTimer = 0;
    unlockTimer = 0;
    recent;
    unsubscribe;
    lastView;
    mount() {
      void this.actor.load();
    }
    get visiting() {
      return !!this.room;
    }
    get busy() {
      return this.context.settings || this.context.note || this.context.dragging || this.actor.busy;
    }
    get foreground() {
      return !this.dead && document.visibilityState !== "hidden" && document.hasFocus();
    }
    redraw = () => this.callbacks.render();
    apply(state) {
      if (this.dead || state.revision < this.state.revision) return;
      const previous = this.state;
      const changed = state.revision !== previous.revision || this.failed;
      this.state = state;
      this.failed = false;
      if (state.activity !== previous.activity) {
        this.chatTime = 0;
        if (state.activity === "quiet") this.clearVoice();
      }
      if (!state.speech && previous.speech) this.clearVoice();
      if (changed) this.callbacks.render();
    }
    async send(cmd) {
      try {
        const result = await this.store.send(cmd);
        if (this.dead) return;
        this.apply(result.state);
        if (result.unlock && this.foreground) {
          if (this.context.settings) {
            this.recent = result.unlock;
            this.callbacks.render();
            window.clearTimeout(this.unlockTimer);
            this.unlockTimer = window.setTimeout(() => {
              this.recent = void 0;
              if (!this.dead) this.callbacks.render();
            }, 4200);
          } else this.speak(unlockText(this.context.lang, result.unlock), 3, 4200);
        }
        return result;
      } catch {
        if (!this.failed && !this.dead) {
          this.failed = true;
          this.callbacks.render();
        }
      }
    }
    opened() {
      this.context.note = false;
      if (document.visibilityState !== "hidden") void this.send({ type: "earn", event: "open" });
    }
    gesture(action) {
      if (this.context.note) {
        this.context.note = false;
        this.callbacks.dismissNote();
      }
      if (document.visibilityState !== "hidden") void this.send({ type: "earn", event: "touch" });
      if (this.invitation) {
        const reward = this.invitation;
        this.clearVoice();
        this.room = { action: "greet", story: this.invite(reward) };
        this.callbacks.visit();
        return;
      }
      const hint = this.place?.form === "badge" ? "winkSay" : sayOnTouch[action];
      if (hint && !this.context.settings) this.speak(phrase(this.context.lang, hint), 1, 2100);
    }
    watch(snapshot, view, previous, origin) {
      this.lastView = view;
      this.previous = previous;
      const changes = this.quota.accept(snapshot, view, previous, origin);
      if (!changes.length || !this.foreground || this.context.settings || this.context.note || this.context.dragging) return;
      for (const change of changes) this.pending.set(change.id, change);
      if (!this.noticeTimer) this.noticeTimer = window.setTimeout(() => void this.flush(), 115);
    }
    latest(changes) {
      return changes.map((c) => this.quota.latest(c)).filter((c) => !!c && !this.previous.has(c.meter.key));
    }
    // Adjacent responses (e.g. weekly and 5-hour windows) share one sentence.
    // Don't let an old receipt take over after an identity or visibility change.
    async flush() {
      this.noticeTimer = 0;
      const serial = this.sequence;
      const changes = this.latest(Array.from(this.pending.values())).slice(0, 64);
      this.pending.clear();
      if (!changes.length || !this.foreground || this.context.settings || this.context.note || this.context.dragging) return;
      const result = await this.send({ type: "quota", changes: changes.map(({ id, at, previousAt, level }) => ({ id, at, previousAt, level })) });
      if (!result?.accepted?.length || serial !== this.sequence || !this.foreground || !this.lastView) return;
      const fresh = this.latest(changes.filter((c) => result.accepted.includes(c.id)));
      this.notify(fresh, this.lastView);
    }
    notify(changes, view) {
      const feedback = describeQuota(changes, view, this.context.lang, this.previous);
      if (!feedback || this.context.settings || this.context.dragging || this.context.note) return;
      if (!this.actor.busy) this.actor.play(feedback.action);
      if (this.state.speech) this.speak(feedback.text, 2, 4200);
    }
    cancelNotices() {
      this.sequence++;
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = 0;
      this.pending.clear();
    }
    resetScope() {
      this.cancelNotices();
      this.quota.reset();
      this.clearVoice();
      this.lastView = void 0;
    }
    glance(loading = false) {
      if (!this.busy && !this.voicePriority && !this.room) this.actor.play(loading ? "read" : "watch");
    }
    tick() {
      const now = Date.now();
      const dt = Math.max(0, Math.min(now - this.lastTick, 1500));
      this.lastTick = now;
      if (!this.foreground || this.busy || !this.state.speech || this.voicePriority || this.state.activity === "quiet") return;
      this.chatTime += dt;
      const interval = chatInterval(this.state.activity);
      const greeting = this.state.activity === "lively" ? 9e4 : 36e4;
      if (this.chatTime < (this.chatIndex ? interval : greeting) || now - this.state.lastChat < interval) return;
      this.chatTime = 0;
      void this.send({ type: "chat" }).then((result) => {
        if (!result?.granted || !this.foreground || this.busy || this.voicePriority || !this.state.speech || this.state.activity === "quiet") return;
        const round = this.chatIndex++;
        const { unlocked: choices, days, points } = this.state;
        if (choices.length && round % 2 === 0) {
          const start2 = milestones.some((m) => m.points === points) ? choices.length - 1 : days;
          this.invitation = choices[(start2 + round / 2) % choices.length];
          this.speak(phrase(this.context.lang, `${this.invitation}Invite`), 1, 7e3);
          this.actor.play("greet");
        } else {
          const hour = (/* @__PURE__ */ new Date()).getHours();
          const key2 = hour >= 23 || hour < 6 ? "evening" : ["greet", "rest", "read"][round % 3];
          this.actor.play(key2 === "evening" ? "sleep" : key2 === "rest" ? "stretch" : key2 === "read" ? "peek" : "wave");
          this.speak(phrase(this.context.lang, key2), 1, 3300);
        }
      });
    }
    speak(text, priority2, time) {
      if (this.dead || this.voicePriority > priority2 || this.context.settings || this.context.note || this.context.dragging) return;
      window.clearTimeout(this.voiceTimer);
      if (priority2 > 1) this.invitation = void 0;
      this.voicePriority = priority2;
      this.voice.textContent = text;
      this.voice.hidden = false;
      this.callbacks.render();
      this.voiceTimer = window.setTimeout(() => this.clearVoice(), time);
    }
    clearVoice() {
      window.clearTimeout(this.voiceTimer);
      this.invitation = void 0;
      this.voicePriority = 0;
      this.voice.hidden = true;
      this.voice.textContent = "";
      this.root.classList.remove("friend-inline");
    }
    visibility() {
      if (document.visibilityState === "hidden") {
        this.cancelNotices();
        this.clearVoice();
        this.actor.suspend();
      }
      this.callbacks.render();
    }
    settings(lang) {
      return this.room ? companionJournal(lang, this.state, this.room, this.selectAction, this.recent) : companionSettings(lang, this.state, this.failed, this.recent);
    }
    selectAction = (action) => {
      if (!this.room) return;
      this.room.action = action;
      this.nextAction = action;
      this.callbacks.render();
    };
    respond() {
      const story = this.room?.story;
      if (!story || story.response !== null) return;
      answer(story);
      void this.send({ type: "earn", event: "touch" });
      this.callbacks.render();
    }
    invite(id) {
      const story = startStory(id, Math.random() > 0.5 ? 1 : -1);
      if (id === "letter") story.message = this.state.days + this.noteIndex++;
      return story;
    }
    finishStory() {
      if (!this.room?.story) return;
      const focus = this.shadow.activeElement?.closest(".friend-controls");
      this.room.story = void 0;
      this.actor.play(null);
      this.callbacks.render(focus ? ".friend-picker" : void 0);
    }
    close() {
      this.room = void 0;
      this.nextAction = void 0;
      this.actor.leave();
    }
    handle(action) {
      const id = action.slice("friend-".length);
      switch (id) {
        case "motion":
        case "speech":
          void this.send({ type: id, value: !this.state[id] });
          return;
        case "quiet":
        case "normal":
        case "lively":
          void this.send({ type: "activity", value: id }).then(() => {
            if (!this.dead) this.actor.forward(routines[id].signature);
          });
          return;
        case "journal":
          this.room = { action: routines[this.state.activity].signature };
          this.nextAction = this.room.action;
          this.callbacks.render(".friend-picker");
          return;
        case "back":
          this.close();
          this.callbacks.render('[data-action="friend-journal"]');
          return;
        case "replay":
          if (this.room) this.selectAction(this.room.action);
          return;
        case "answer":
          this.respond();
          return;
        case "end":
          this.finishStory();
          return;
      }
      const m = milestones.find((item) => id === "play-" + item.id);
      if (!m || !this.room || !this.state.unlocked.includes(m.id)) return;
      this.room.story = this.invite(m.id);
      this.actor.play(null);
      this.callbacks.render('[data-action="friend-answer"]');
    }
    position(box, size, ctx) {
      if (ctx.settings || ctx.note || ctx.dragging || this.context.lang !== ctx.lang) this.clearVoice();
      this.context = ctx;
      const room = this.room;
      const slot = this.root.querySelector(".friend-stage-slot");
      const chip = this.root.querySelector(".capsule-mascot");
      const icon2 = this.root.querySelector(".header .title-icon");
      const { host } = this.shadow;
      const stage = this.actor.stage;
      const parent = slot ?? this.shadow;
      if (stage.parentNode !== parent) parent.appendChild(stage);
      let place;
      if (slot) {
        const h = slot.clientHeight || 200;
        place = fullPlacement("stage", slot.clientWidth / 2, -h * 0.018, h);
      } else if (!ctx.settings && chip) {
        const width = Math.min(chip.offsetWidth || 166, chip.offsetHeight || 166);
        place = fullPlacement(
          "chip",
          chip.offsetLeft + (chip.parentElement?.clientLeft ?? 1),
          chip.offsetTop + chip.offsetHeight - width + (chip.parentElement?.clientTop ?? 1),
          width
        );
      } else if (!ctx.settings && icon2) {
        place = panelPlacement(box, size, relativeBox(icon2, host), this.place?.form);
      }
      this.place = place;
      this.root.classList.toggle("friend-ready", this.actor.loaded);
      this.root.classList.toggle("friend-badge", place?.form === "badge");
      this.actor.layout(place, room, this.state, phrase(ctx.lang, "petLabel"));
      if (room && this.nextAction && this.actor.loaded) {
        this.actor.play(this.nextAction);
        this.nextAction = void 0;
      }
      if (!this.voice.hidden && place) this.placeVoice(box, size, place);
    }
    placeVoice(box, size, place) {
      const { voice } = this;
      this.root.classList.remove("friend-inline");
      if (voice.parentNode !== this.shadow) this.shadow.appendChild(voice);
      voice.classList.remove("inline");
      const w = voice.offsetWidth, h = voice.offsetHeight;
      const top = place.y + place.y0 + 79 * place.scale;
      const center2 = place.x + place.width / 2;
      const right = center2 + 143 * place.scale + 6;
      const left = center2 - 143 * place.scale - 6 - w;
      const target = document.activeElement;
      const editor = target?.matches("textarea,input,[contenteditable]") ? target.getBoundingClientRect() : void 0;
      const candidates = [
        { x: right, y: top },
        { x: left, y: top },
        { x: Math.max(7 - box.x, Math.min(size.width - box.x - w - 7, center2 - w / 2)), y: top - h - 24 },
        { x: 0, y: box.height + 27 }
      ];
      for (const { x, y } of candidates) {
        const vx = x + box.x, vy = y + box.y;
        if (vx < 5 || vx + w > size.width - 5 || vy < 5 || vy + h > size.height - 5) continue;
        if (x < box.width && x + w > 0 && y < box.height && y + h > -2) continue;
        if (editor && vx < editor.right && vx + w > editor.left && vy < editor.bottom && vy + h > editor.top) continue;
        voice.style.left = Math.round(x) + "px";
        voice.style.top = Math.round(y) + "px";
        return;
      }
      const meta = this.root.querySelector(".meta");
      if (meta) {
        this.root.classList.add("friend-inline");
        voice.classList.add("inline");
        meta.append(voice);
      } else this.clearVoice();
    }
    destroy() {
      this.dead = true;
      this.cancelNotices();
      window.clearTimeout(this.unlockTimer);
      this.unsubscribe();
      this.media?.removeEventListener?.("change", this.redraw);
      this.clearVoice();
      this.voice.remove();
      this.actor.destroy();
    }
  }
  const COMPANION_CSS = `
.friend-ready .capsule-mascot, .friend-ready.friend-badge .header .title-icon { opacity: 0; }
.friend-stage, .friend-bubble {
  position: absolute; z-index: 1; pointer-events: none;
}
.friend-stage { user-select: none; -webkit-user-select: none; overflow: hidden; isolation: isolate; }
.friend-stage[hidden], .friend-bubble[hidden] { display: none; }
.friend-canvas, .friend-touch { position: absolute; display: block; }
.friend-canvas {
  pointer-events: none; max-width: none; max-height: none;
  filter: drop-shadow(0 4px 4px #2b213423);
}
.friend-stage[data-form=chip] { overflow: visible; }
.friend-stage[data-form=chip] .friend-canvas { filter: drop-shadow(0 6px 9px #18212c3d); }
.friend-touch {
  inset: 0; width: 100%; height: 100%; pointer-events: auto; touch-action: none;
  cursor: pointer; border-radius: 0;
}
.friend-touch:focus-visible { outline: none; background: #ffcd6638; }
.friend-stage:has(.friend-touch:focus-visible) .friend-canvas {
  filter: drop-shadow(0 0 2px #bd8124) drop-shadow(0 0 3px #f2ce88);
}
.friend-stage[data-form=badge] {
  background: #fff9e9; border-radius: 50%; box-shadow: 0 0 0 1px #b99760, 0 0 0 3px #fffbf0;
}
.friend-bubble {
  max-width: min(228px,calc(100vw - 24px)); width: max-content; border: 1px solid #c6ab7e;
  padding: 9px 13px; border-radius: 15px 15px 15px 5px; background: #fffaf0;
  box-shadow: 0 6px 18px #3627131c; font-size: 13px; line-height: 1.55; color: #493c30;
  overflow-wrap: anywhere; text-wrap: pretty;
}
.friend-inline .meta > :not(.friend-bubble) { display: none; }
.friend-inline .meta .friend-bubble.inline {
  position: static; max-width: none; width: 100%; padding: 0; font-size: inherit; line-height: inherit;
  border: none; box-shadow: none; color: #765024; background: transparent;
}
.friend-box { background: linear-gradient(135deg,#fffdf8,#f7efe0); padding: 11px 12px 6px; }
.friend-head, .friend-levels, .friend-controls, .friend-tile {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.friend-portrait {
  background: #eee3cf; border-radius: 50%; position: relative; flex: none;
  width: 38px; height: 38px; overflow: hidden; box-shadow: 0 0 0 1px #c5ac84, 0 0 0 3px #fffaf2;
}
.friend-portrait img { position: absolute; width: 118px; top: -4px; left: -40px; max-width: none; }
.friend-name { flex: 1; display: grid; gap: 2px; font-size: 14px; }
.friend-progress { font-size: 12px; color: #675443; }
.friend-primary, .friend-level, .friend-tile {
  padding: 6px 10px; border-radius: 9px; font-size: 12px; line-height: 1.4; font-weight: 650;
}
.friend-primary {
  background: linear-gradient(160deg,#3e5872,#23374d); color: #fffbef; min-height: 32px;
  border: 1px solid #223850; box-shadow: inset 0 0 0 1px #ffffff25, 0 2px 4px #16233310;
}
.friend-primary:hover { background: #3f5975; }
.friend-primary[aria-disabled=true] { opacity: .6; cursor: default; }
.friend-track { height: 5px; background: #ded6c9; border-radius: 4px; margin: 12px 0 5px; overflow: hidden; }
.friend-track span { display: block; height: 100%; background: linear-gradient(90deg,#bc8335,#e8bb60); border-radius: 4px; }
.friend-next, .friend-bond { color: #895c22; font-size: 12px; font-weight: 620; }
.friend-levels {
  padding: 3px; margin: 10px 0 7px; background: #ebe4d7; border-radius: 19px; gap: 2px;
  box-shadow: inset 0 1px 3px #82624018;
}
.friend-level { flex: 1; color: #615348; border-radius: inherit; padding: 6px 3px; }
.friend-level:hover { background: #ffffff55; }
.friend-level[aria-pressed=true] { background: #fffdf7; color: var(--rb-blue-deep); box-shadow: 0 1px 4px #52442932; }
.friend-level[aria-pressed=true]::before { content: "✦"; color: #b47829; font-size: 10px; margin-right: 4px; }
.friend-box .toggle-option { min-height: 34px; padding: 3px 0; }
.friend-journal { width: min(354px,calc(100vw - 16px)); }
.friend-journal .settings-header .text-button { white-space: nowrap; }
.friend-journal .settings-content { padding-top: 11px; }
.friend-stage-slot {
  position: relative; height: clamp(138px,30vh,235px); flex: none; margin: 10px 0 0; overflow: hidden;
  border: 1px solid #d6c6ac; border-radius: 13px 13px 0 0;
  background: radial-gradient(#d4b58566 .7px,transparent .9px) 0 0 / 15px 15px, radial-gradient(ellipse at 50% 46%,#fffefa,#f7ecd8);
}
.friend-stage-slot::after {
  content: ""; position: absolute; top: 59%; left: 50%; transform: translateX(-50%); width: 49%;
  height: 7px; border-radius: 7px; background: linear-gradient(#47617b,#253c52);
  box-shadow: 0 4px 6px #22344826; border-bottom: 2px solid #ae8646;
}
.friend-fallback { position: absolute; z-index: 1; height: 100%; left: 50%; transform: translateX(-50%); }
.friend-ready .friend-fallback { display: none; }
.friend-cue {
  color: #684f30; text-align: center; font-size: 12.5px; line-height: 1.55;
  padding: 8px 10px; background: #f4e9d5; border: 1px solid #d6c6ac; border-top: 0; border-radius: 0 0 13px 13px;
}
.friend-letter { font: 15px/1.7 KaiTi, STKaiti, Georgia, serif; color: #5d3614; }
.friend-controls { margin-top: 10px; }
.friend-controls .friend-picker { height: 34px; max-width: none; width: 0; flex: 1; }
.friend-subtitle { font-size: 13px; font-weight: 700; margin: 14px 0 7px; }
.friend-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 6px; }
.friend-tile { border: 1px solid #ccb389; background: #fffaf1; font-size: 12px; padding: 7px; gap: 3px; }
.friend-tile small { color: #9a661d; white-space: nowrap; font-size: 11px; }
.friend-tile:disabled { cursor: default; color: #756a5c; background: #f3ecdf; border-color: #d9cdbb; }
.friend-tile:not(:disabled):hover, .friend-tile[aria-pressed=true] { border-color: #ad7326; background: #fdeac3; }
.friend-journal .settings-help { margin: 10px 0 0; }
@media(max-width:360px) {
  .friend-journal .settings-header { gap: 5px; padding-inline: 10px; }
  .friend-journal .settings-title { font-size: 14px; }
  .friend-journal .settings-header .text-button { padding-inline: 5px; }
  .friend-portrait { display: none; }
  .friend-tile { font-size: 11px; }
  .friend-journal .settings-content { padding-inline: 10px; }
}
`;
  const PLATFORM_LABEL = {
    grok: "Grok",
    claude: "Claude",
    chatgpt: "GPT",
    kimi: "Kimi",
    gemini: "Gemini",
    perplexity: "Perplexity",
    muse: "Muse"
  };
  const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
  const chipSelector = ".collapsed,.gpt-restore-chip";
  const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const setMember = (list, key2, active) => active ? [.../* @__PURE__ */ new Set([...list, key2])] : list.filter((item) => item !== key2);
  class UsageWidget {
    constructor(platform2, onRefresh, handlers = {}) {
      this.platform = platform2;
      this.onRefresh = onRefresh;
      this.handlers = handlers;
      this.view = usageView(platform2, null);
      this.host.id = "ai-usage-floating-monitor";
      this.host.dataset.platform = platform2;
      const style = document.createElement("style");
      style.textContent = WIDGET_CSS + COMPANION_CSS;
      this.shadow.append(style, this.root);
      this.companion = new Companion(this.shadow, this.root, handlers.companionStore ?? memoryCompanionStore(), {
        dismissNote: () => this.hideNote(),
        render: (focus) => {
          if (focus) this.nextFocus = focus;
          this.render();
        },
        visit: () => {
          this.hideNote();
          this.expanded = this.settingsOpen = true;
          this.nextFocus = '[data-action="friend-answer"]';
          this.render();
        }
      });
      this.layouts = new PanelLayouts(handlers.layoutStore, () => {
        if (!this.layouts.value.hover && !this.keyboardNote) this.hideNote();
        this.render();
      });
      this.layouts.select(layoutKey(platform2));
      this.timerId = window.setInterval(() => this.tickTimes(), 1e3);
      this.mountWatchId = window.setInterval(() => this.ensureMounted(), 2e3);
      this.root.addEventListener("keydown", this.onKey);
      this.root.addEventListener("click", this.onAction);
      document.addEventListener("keydown", this.onPageKey);
      document.addEventListener("visibilitychange", this.onVisibility);
      window.addEventListener("resize", this.position);
      if (typeof ResizeObserver !== "undefined") this.observer = new ResizeObserver(this.position);
    }
    host = document.createElement("div");
    shadow = this.host.attachShadow({ mode: "open" });
    root = document.createElement("div");
    layouts;
    companion;
    expanded = false;
    dock = { edge: "right", offset: 96 };
    chip = { width: 183, height: 44, head: 100, feet: 22 };
    loading = false;
    settingsOpen = false;
    subscriptionsExpanded = false;
    alertTarget;
    nextFocus;
    resetScroll = false;
    reorder = false;
    renderFrame = 0;
    destroyed = false;
    snapshot = null;
    previousKeys = /* @__PURE__ */ new Set();
    view;
    nextExpiry = Infinity;
    backoffUntil = 0;
    languageMode = DEFAULT_LANGUAGE_MODE;
    resolvedLanguage = resolveLanguage(DEFAULT_LANGUAGE_MODE);
    timerId;
    mountWatchId;
    observer;
    noteOpen = false;
    noteTimer = 0;
    overChip = false;
    overNote = false;
    keyboardNote = false;
    dismissed = false;
    drag;
    pressedPointer = false;
    locate = false;
    mount() {
      this.ensureMounted();
      void this.companion.mount();
      this.observer?.observe(this.root);
      this.render();
    }
    destroy() {
      this.destroyed = true;
      window.clearInterval(this.timerId);
      window.clearInterval(this.mountWatchId);
      this.cancelNoteTimer();
      cancelAnimationFrame(this.renderFrame);
      this.observer?.disconnect();
      document.removeEventListener("keydown", this.onPageKey);
      document.removeEventListener("visibilitychange", this.onVisibility);
      window.removeEventListener("resize", this.position);
      this.layouts.destroy();
      this.companion.destroy();
      this.shadow.activeElement?.blur();
      this.host.remove();
    }
    setSnapshot(snapshot, previousKeys = [], origin = "live") {
      if (this.destroyed || snapshot && snapshot.platform !== this.platform) return;
      if (!snapshot || snapshot.scopeKey !== this.snapshot?.scopeKey) {
        this.companion.resetScope();
        this.subscriptionsExpanded = false;
        this.alertTarget = void 0;
        this.resetScroll = true;
        this.locate = false;
        this.layouts.select(layoutKey(this.platform, snapshot?.scopeKey));
      }
      this.snapshot = snapshot;
      const savedMuse = this.platform === "muse" && snapshot?.errorCode && snapshot.status === "partial";
      this.previousKeys = new Set(savedMuse ? snapshot.meters.map((meter) => meter.key) : previousKeys);
      this.refreshView();
      this.companion.watch(snapshot, this.view, this.previousKeys, origin);
      this.render();
    }
    refreshView() {
      const now = Date.now();
      this.view = usageView(this.platform, this.snapshot, now);
      this.nextExpiry = Infinity;
      for (const meter of this.view.byKey.values()) {
        const reset = resolveResetMs(meter, now);
        if (reset && reset > now) this.nextExpiry = Math.min(this.nextExpiry, reset);
        if (meter.observedAt) {
          const stale = meter.observedAt + STALE_METER_MS + 1;
          if (stale > now) this.nextExpiry = Math.min(this.nextExpiry, stale);
          if (meter.key === "limits_progress:image_gen" && meter.quotaState === "blocked") {
            const expires = meter.observedAt + (reset ? 864e5 : MERGED_METER_TTL_MS);
            if (expires > now) this.nextExpiry = Math.min(this.nextExpiry, expires);
          }
        }
      }
      if (!this.view.alerts.some((m) => m.key === this.alertTarget)) this.alertTarget = void 0;
    }
    setLoading(value) {
      this.loading = value;
      this.render();
    }
    setBackoffUntil(value) {
      this.backoffUntil = value;
      this.render();
    }
    setLanguageMode(value) {
      this.languageMode = value;
      this.resolvedLanguage = resolveLanguage(value);
      this.render();
    }
    text(key2, params) {
      return t(this.resolvedLanguage, key2, params);
    }
    get animate() {
      return this.layouts.value.motion && !prefersReducedMotion() && document.visibilityState !== "hidden";
    }
    render() {
      if (this.destroyed || this.renderFrame) return;
      this.renderFrame = requestAnimationFrame(() => {
        this.renderFrame = 0;
        if (!this.destroyed) this.renderNow();
      });
    }
    onVisibility = () => {
      this.companion.visibility();
      if (document.visibilityState === "hidden") {
        this.hideNote();
        for (const animation of this.root.getAnimations?.({ subtree: true }) ?? []) animation.cancel();
      } else {
        this.tickTimes();
        this.position();
      }
    };
    tickTimes() {
      if (document.visibilityState === "hidden") return;
      this.companion.tick();
      const now = Date.now();
      if (now >= this.nextExpiry || this.backoffUntil > 0 && this.backoffUntil <= now) {
        if (this.backoffUntil <= now) this.backoffUntil = 0;
        this.refreshView();
        this.render();
      }
      if (!this.noteOpen && !this.expanded) return;
      for (const item of this.root.querySelectorAll("[data-time]")) {
        const meter = this.view.byKey.get(item.dataset.meterKey ?? "");
        let value = item.textContent ?? "";
        switch (item.dataset.time) {
          case "updated":
            if (this.snapshot) value = this.text("meta.updatedAt", { age: formatAgeLocalized(this.resolvedLanguage, this.snapshot.updatedAt) });
            break;
          case "checked":
            if (this.snapshot?.checkedAt) value = this.text("meta.checkedAt", { age: formatAgeLocalized(this.resolvedLanguage, this.snapshot.checkedAt) });
            break;
          case "backoff":
            value = this.text("meta.waitSeconds", { seconds: Math.max(0, Math.ceil((this.backoffUntil - now) / 1e3)) });
            break;
          case "reset":
            if (meter) value = readingTime(this.platform, this.resolvedLanguage, meter);
            break;
          case "badge":
            if (meter) value = readingBadge(this.platform, this.resolvedLanguage, meter);
            break;
          case "subscription":
            if (meter) value = readingValue(this.resolvedLanguage, meter);
            break;
          case "short-subscription":
            if (meter) value = compactSubscription(this.resolvedLanguage, meter);
            break;
        }
        if (item.textContent !== value) item.textContent = value;
      }
    }
    ensureMounted() {
      if (!this.destroyed && !this.host.isConnected) document.documentElement.append(this.host);
    }
    position = () => {
      if (this.destroyed || !this.host.isConnected) return;
      const size = viewport();
      const button2 = this.root.querySelector(chipSelector);
      if (button2) {
        const mascot = button2.querySelector(".capsule-mascot");
        const height = button2.offsetHeight || 44;
        const artHeight = mascot?.offsetHeight || (size.width <= 480 ? 154 : 166);
        const feet = size.width <= 480 ? 20 : 22;
        this.chip = { width: button2.offsetWidth || 183, height, head: Math.max(0, artHeight - height - feet), feet };
      }
      const anchor = this.drag ? dragBox(this.drag.x, this.drag.y, this.chip, size) : chipBox(this.dock, this.chip, size);
      const panel = this.root.querySelector(".panel,.gpt-panel");
      const box = panel ? panelBox(this.dock, anchor, { width: panel.offsetWidth, height: panel.offsetHeight }, size) : anchor;
      this.host.style.left = Math.round(box.x) + "px";
      this.host.style.top = Math.round(box.y) + "px";
      this.root.dataset.edge = this.dock.edge;
      const note = this.root.querySelector(".quick-note");
      if (note) {
        const inner = note.querySelector(".quick-inner");
        const target = noteBox(anchor, this.chip, { width: note.offsetWidth, height: inner.scrollHeight + 2 }, size);
        note.dataset.side = target.side;
        note.style.left = Math.round(target.x - anchor.x) + "px";
        note.style.top = Math.round(target.y - anchor.y) + "px";
        note.style.setProperty("--tail", Math.round(target.tail) + "px");
        inner.style.maxHeight = Math.max(0, target.maxHeight - 2) + "px";
      }
      const settings = this.root.querySelector(".settings-popover");
      if (settings) {
        const x = Math.min(size.width - settings.offsetWidth - 8, box.x + box.width - settings.offsetWidth);
        const y = Math.min(size.height - settings.offsetHeight - 8, box.y);
        settings.style.left = Math.max(8, x) + "px";
        settings.style.top = Math.max(8, y) + "px";
      }
      this.companion.position(box, size, {
        settings: this.settingsOpen,
        note: this.noteOpen,
        dragging: !!this.drag,
        lang: this.resolvedLanguage
      });
    };
    renderNow() {
      this.ensureMounted();
      const focused = document.activeElement === this.host ? this.shadow.activeElement : null;
      const content = this.root.querySelector(".content");
      const scroll = this.resetScroll ? 0 : content?.scrollTop ?? 0;
      const animate = this.animate;
      const order = /* @__PURE__ */ new Map();
      if (animate && this.reorder) {
        for (const card of this.root.querySelectorAll(".meter-section")) order.set(card, card.getBoundingClientRect().top);
      }
      const values = /* @__PURE__ */ new Map();
      if (!this.resetScroll && animate) {
        for (const value of this.root.querySelectorAll(".meter-value:not([data-time]),.primary > span")) {
          values.set(value, value.textContent ?? "");
        }
      }
      this.root.classList.toggle("motion-off", !animate);
      this.root.lang = this.resolvedLanguage;
      const main = this.expanded ? this.renderPanel() : this.renderChip();
      const next = [main];
      if (this.settingsOpen) {
        main.setAttribute("inert", "");
        next.push(this.companion.visiting ? this.companion.settings(this.resolvedLanguage) : this.renderSettings());
      } else if (this.noteOpen) next.push(this.renderNote());
      reconcileChildren(this.root, next);
      this.position();
      const liveContent = this.root.querySelector(".content");
      if (liveContent && liveContent.scrollTop !== scroll) liveContent.scrollTop = scroll;
      if (this.nextFocus) {
        const target = this.root.querySelector(this.nextFocus);
        target?.focus({ preventScroll: true });
        const journal = target?.closest(".friend-journal .settings-content");
        const stage = journal?.querySelector(".friend-stage-slot");
        if (journal && stage && target) {
          const top = journal.getBoundingClientRect().top;
          const start2 = stage.getBoundingClientRect().top - top - 6;
          const end = target.getBoundingClientRect().bottom - top + 6 - journal.clientHeight;
          journal.scrollTop += Math.max(end, Math.min(0, start2));
        }
      } else if (focused && !this.shadow.activeElement) {
        if (focused.isConnected && !focused.closest("[inert]")) {
          focused.focus({ preventScroll: true });
        } else if (this.expanded) {
          this.root.querySelector(this.settingsOpen ? ".settings-input" : '[data-action="refresh"]')?.focus({ preventScroll: true });
        }
      }
      if (this.locate || this.reorder) {
        const target = this.locate ? this.root.querySelector(".alert-target") : focused?.closest(".meter-section");
        if (target && liveContent) {
          const r = target.getBoundingClientRect();
          const c = liveContent.getBoundingClientRect();
          if (r.top < c.top || r.bottom > c.bottom) {
            liveContent.scrollTop += r.top - c.top - (this.locate ? Math.max(8, (c.height - r.height) / 2) : 6);
          }
          if (this.locate && animate) target.animate?.([{ background: "#f3d99c" }, { background: "transparent" }], 850);
        }
      }
      for (const [card, top] of order) {
        const dy = top - card.getBoundingClientRect().top;
        if (card.isConnected && Math.abs(dy) > 1) {
          card.animate?.([{ transform: "translateY(" + dy + "px)" }, { transform: "none" }], { duration: 190, easing: "ease-out" });
        }
      }
      for (const [value, before] of values) {
        if (value.isConnected && value.textContent !== before) {
          value.animate?.([{ backgroundColor: "#f4da94" }, { backgroundColor: "transparent" }], 520);
        }
      }
      this.nextFocus = void 0;
      this.resetScroll = this.reorder = this.locate = false;
    }
    cancelNoteTimer() {
      window.clearTimeout(this.noteTimer);
      document.removeEventListener("pointermove", this.crossNoteGap, true);
    }
    showNote() {
      this.cancelNoteTimer();
      if (this.destroyed || this.dismissed || this.expanded || this.pressedPointer) return;
      if (!this.keyboardNote && (!this.overChip || !this.layouts.value.hover)) return;
      this.noteOpen = true;
      this.companion.glance();
      this.render();
    }
    hideNote() {
      this.cancelNoteTimer();
      this.overNote = false;
      this.keyboardNote = false;
      if (!this.noteOpen) return;
      this.noteOpen = false;
      this.render();
    }
    // Let the pointer cross the gap without putting an invisible click target
    // over the site. A vertically placed note can be a full mascot-height away.
    crossNoteGap = (event) => {
      const chip = this.root.querySelector(chipSelector)?.getBoundingClientRect();
      const note = this.root.querySelector(".quick-note")?.getBoundingClientRect();
      if (!chip || !note) return;
      const { clientX: x, clientY: y } = event;
      const inBounds = x >= Math.min(chip.left, note.left) && x <= Math.max(chip.right, note.right) && y >= Math.min(chip.top, note.top) && y <= Math.max(chip.bottom, note.bottom);
      if (inBounds) {
        window.clearTimeout(this.noteTimer);
        this.noteTimer = window.setTimeout(() => this.hideNote(), 320);
      }
    };
    scheduleHide() {
      this.cancelNoteTimer();
      if (!this.noteOpen || this.keyboardNote || this.overChip || this.overNote) return;
      document.addEventListener("pointermove", this.crossNoteGap, true);
      this.noteTimer = window.setTimeout(() => this.hideNote(), 160);
    }
    openPanel(dock) {
      if (dock) this.dock = dock;
      if (this.expanded) {
        if (this.settingsOpen && document.activeElement === this.host) this.nextFocus = '[data-action="settings"]';
        this.settingsOpen = false;
        this.companion.close();
      }
      this.hideNote();
      this.overChip = false;
      this.expanded = true;
      this.render();
    }
    installChipEvents(button2) {
      let pointer;
      let startX = 0;
      let startY = 0;
      let offsetX = 0;
      let offsetY = 0;
      let suppressUntil = 0;
      button2.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "touch" || this.pressedPointer) return;
        this.overChip = true;
        this.dismissed = false;
        this.cancelNoteTimer();
        if (!this.noteOpen && this.layouts.value.hover) this.noteTimer = window.setTimeout(() => this.showNote(), 200);
      });
      button2.addEventListener("pointerleave", () => {
        this.overChip = false;
        this.scheduleHide();
      });
      button2.addEventListener("focus", () => {
        if (this.pressedPointer || this.nextFocus === chipSelector) return;
        this.dismissed = false;
        this.keyboardNote = true;
        this.showNote();
      });
      button2.addEventListener("blur", () => {
        this.keyboardNote = false;
        this.scheduleHide();
      });
      button2.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || pointer !== void 0) return;
        pointer = event.pointerId;
        startX = event.clientX;
        startY = event.clientY;
        const box = button2.getBoundingClientRect();
        offsetX = startX - box.left;
        offsetY = startY - box.top;
        this.pressedPointer = true;
        suppressUntil = 0;
        this.cancelNoteTimer();
        button2.setPointerCapture?.(event.pointerId);
      });
      button2.addEventListener("pointermove", (event) => {
        if (pointer !== event.pointerId) return;
        if (!this.drag && Math.hypot(event.clientX - startX, event.clientY - startY) < 4) return;
        this.drag = { x: event.clientX - offsetX, y: event.clientY - offsetY };
        this.dismissed = true;
        this.hideNote();
        this.root.classList.add("dragging");
        this.position();
      });
      const open = (keyboard) => {
        if (this.expanded) return;
        this.companion.opened();
        if (keyboard) this.nextFocus = '[data-action="settings"]';
        this.openPanel();
      };
      const finish = (event) => {
        if (pointer !== event.pointerId) return;
        pointer = void 0;
        if (this.drag || event.type !== "pointerup") {
          suppressUntil = Date.now() + 350;
          event.preventDefault();
          this.hideNote();
        } else if (event.pointerType === "touch") {
          suppressUntil = Date.now() + 350;
          event.preventDefault();
          open(false);
        }
        if (this.drag) {
          const size = viewport();
          const before = dragBox(this.drag.x, this.drag.y, this.chip, size);
          if (event.type === "pointerup") {
            const { edge } = nearestDock(event.clientX, event.clientY, size, this.chip);
            this.dock = { edge, offset: edge === "left" || edge === "right" ? before.y : before.x };
          }
          this.drag = void 0;
          this.position();
          const after = chipBox(this.dock, this.chip, size);
          const dx = before.x - after.x;
          const dy = before.y - after.y;
          if (this.animate && Math.hypot(dx, dy) > 2) {
            button2.animate?.([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], {
              duration: 160,
              easing: "ease-out"
            });
          }
        }
        this.pressedPointer = false;
        this.root.classList.remove("dragging");
        if (button2.hasPointerCapture?.(event.pointerId)) button2.releasePointerCapture(event.pointerId);
      };
      button2.addEventListener("pointerup", finish);
      button2.addEventListener("pointercancel", finish);
      button2.addEventListener("lostpointercapture", finish);
      button2.addEventListener("click", (event) => {
        if (event.detail > 0 && Date.now() < suppressUntil) {
          event.preventDefault();
          event.stopPropagation();
          suppressUntil = 0;
          return;
        }
        open(event.detail === 0);
      });
    }
    closeSettings() {
      if (this.companion.visiting) {
        this.companion.handle("friend-back");
        return;
      }
      this.settingsOpen = false;
      this.nextFocus = '[data-action="settings"]';
      this.render();
    }
    collapse() {
      this.companion.close();
      this.expanded = false;
      this.settingsOpen = false;
      this.alertTarget = void 0;
      this.nextFocus = chipSelector;
      this.dismissed = true;
      this.render();
    }
    onKey = (event) => {
      if (event.key === "Escape") {
        if (this.settingsOpen) this.closeSettings();
        else if (this.noteOpen) {
          this.dismissed = true;
          this.hideNote();
        } else if (this.expanded) this.collapse();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }
      if (event.key === "Tab" && this.settingsOpen) {
        const controls = this.root.querySelectorAll('.settings-popover :is(button,select):not(:disabled,[tabindex="-1"])');
        const last = controls[controls.length - 1];
        const first = controls[0];
        if (event.shiftKey ? first === this.shadow.activeElement : last === this.shadow.activeElement) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    };
    onPageKey = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !this.noteOpen && !this.expanded) return;
      const focus = document.activeElement;
      if (focus && focus !== document.body && focus !== document.documentElement && focus !== this.host) return;
      this.onKey(event);
    };
    onAction = (event) => {
      const button2 = event.target instanceof Element ? event.target.closest("button[data-action]") : null;
      if (!button2 || button2.disabled || button2.closest("[inert]")) return;
      const { action, group } = button2.dataset;
      if (action?.startsWith("friend-")) {
        this.companion.handle(action);
        return;
      }
      const layout = this.layouts.value;
      switch (action) {
        case "close":
          this.collapse();
          return;
        case "settings":
          this.settingsOpen = true;
          this.nextFocus = ".settings-input";
          break;
        case "back":
          this.closeSettings();
          return;
        case "refresh":
          if (!this.loading && this.backoffUntil <= Date.now()) {
            this.companion.glance(true);
            this.onRefresh();
          }
          return;
        case "workspaces":
          this.subscriptionsExpanded = !this.subscriptionsExpanded;
          break;
        case "pin": {
          if (!group) return;
          this.reorder = true;
          const pin = !layout.pinned.includes(group);
          this.layouts.edit((l) => ({ ...l, pinned: setMember(l.pinned, group, pin) }));
          break;
        }
        case "fold": {
          if (!group) return;
          const fold = button2.getAttribute("aria-expanded") === "true";
          this.alertTarget = void 0;
          this.layouts.edit((l) => ({ ...l, collapsed: setMember(l.collapsed, group, fold) }));
          break;
        }
        case "alerts": {
          const alerts = this.view.alerts;
          if (!alerts.length) return;
          const index = alerts.findIndex((m) => m.key === this.alertTarget);
          this.alertTarget = alerts[(index + 1) % alerts.length].key;
          this.locate = true;
          break;
        }
        case "hover":
          this.layouts.edit((l) => ({ ...l, hover: !layout.hover }));
          break;
        case "motion":
          this.layouts.edit((l) => ({ ...l, motion: !layout.motion }));
          break;
        case "fold-others": {
          const primary = this.view.primary.map((m) => groupId(this.platform, m));
          const ids = this.view.groups.map((g) => g.id);
          this.alertTarget = void 0;
          this.layouts.edit((l) => ({
            ...l,
            collapsed: [...l.collapsed.filter((id) => !ids.includes(id)), ...ids.filter((id) => !primary.includes(id) && !l.pinned.includes(id))]
          }));
          break;
        }
        case "expand-all":
          this.alertTarget = void 0;
          this.layouts.edit((l) => ({ ...l, collapsed: [] }));
          break;
        case "reset-layout":
          this.alertTarget = void 0;
          this.resetScroll = true;
          this.subscriptionsExpanded = false;
          this.layouts.edit((l) => ({ ...l, pinned: [], collapsed: [] }));
          break;
        case "retry":
          this.layouts.retry();
          break;
        default:
          return;
      }
      this.render();
    };
    renderChip() {
      const lang = this.resolvedLanguage;
      const gpt = this.platform === "chatgpt";
      const button2 = el("button", gpt ? "gpt-restore-chip" : "collapsed");
      button2.dataset.nodeKey = "chip";
      button2.dataset.action = "open";
      button2.type = "button";
      const { primary } = this.view;
      const readings = el("span", "primary");
      const platform2 = textEl("span", "platform", PLATFORM_LABEL[this.platform]);
      const split = primary.length > 1;
      if (split || primary.some(isChatGptPlanWindow)) {
        button2.classList.add("has-plan");
        platform2.append(textEl("span", "plan-left", this.text(primary[0].remainingPercent == null ? "quick.used" : "gpt.left")));
      }
      for (const meter of primary) {
        const part = textEl("span", meterAlert(meter) ? "plan-low" : "", chipValue(lang, meter, split));
        if (waitingForUpdate(meter) || this.previousKeys.has(meter.key)) part.classList.add("pending");
        part.dataset.nodeKey = "chip:" + (isChatGptPlanWindow(meter) ? meter.windowSeconds ?? meter.key : meter.key);
        readings.append(part);
      }
      if (!primary.length) readings.textContent = this.loading ? "…" : this.text("quick.unknownChip");
      const summary = primary.map((meter) => [
        formatMeterLabelLocalized(lang, meter),
        readingValue(lang, meter),
        this.previousKeys.has(meter.key) && this.text("quick.previous"),
        waitingForUpdate(meter) && readingTime(this.platform, lang, meter)
      ].filter(Boolean).join(" "));
      const label = gpt ? this.text("action.restoreGptPanel") : this.text("action.openUsage", { platform: PLATFORM_LABEL[this.platform] });
      button2.setAttribute("aria-label", [label, ...summary].join(" · "));
      button2.setAttribute("aria-expanded", "false");
      if (this.noteOpen) button2.setAttribute("aria-describedby", "usage-note");
      if (this.loading) button2.setAttribute("aria-busy", "true");
      button2.append(
        decorativeAsset("capsule-mascot.png", "capsule-mascot"),
        decorativeAsset(platformTitleAsset(this.platform), "chip-icon"),
        el("span", "status-dot status-" + (this.snapshot?.status ?? "unknown")),
        node("span", "collapsed-main", [platform2, readings])
      );
      this.installChipEvents(button2);
      return button2;
    }
    get queryIssue() {
      return !!this.snapshot?.errorMessage || this.snapshot?.status === "error" || this.snapshot?.source === "estimate";
    }
    queryMessage() {
      const snapshot = this.snapshot;
      if (snapshot?.source === "estimate") return this.text("quick.estimateOnly");
      if (snapshot?.errorCode === "UNAUTHORIZED") {
        return this.text("quick.signIn", { platform: PLATFORM_LABEL[this.platform] });
      }
      if (this.platform === "gemini" && snapshot?.status === "unknown") return this.text("quick.geminiWait");
      if (snapshot?.errorMessage === "No Claude organization id found") return this.text("quick.claudeTeam");
      if (snapshot?.errorMessage === "部分功能被限制") return this.text("quick.featureLimit");
      if (this.view.groups.length) return this.text("quick.partial");
      if (snapshot?.errorCode === "RATE_LIMITED") return this.text("quick.rateLimited");
      if (snapshot?.errorCode === "NETWORK_ERROR") return this.text("quick.network");
      return this.text("quick.unavailable");
    }
    renderNote() {
      const lang = this.resolvedLanguage;
      const note = el("aside", "quick-note");
      note.id = "usage-note";
      note.dataset.nodeKey = "quick";
      note.setAttribute("role", "tooltip");
      note.addEventListener("pointerenter", () => {
        this.overNote = true;
        this.cancelNoteTimer();
      });
      note.addEventListener("pointerleave", () => {
        this.overNote = false;
        this.scheduleHide();
      });
      const inner = el("div", "quick-inner");
      const meters = peekMeters(this.view, this.layouts.value.pinned);
      const alert = meters.find((m) => meterAlert(m) === "empty") ?? meters.find((m) => meterAlert(m));
      const title = alert && isChatGptPlanWindow(alert) ? this.text(meterAlert(alert) === "empty" ? "quick.empty" : "quick.low", { label: shortName(lang, alert) }) : this.text("quick.title", { platform: PLATFORM_LABEL[this.platform] });
      const heading = node("div", "quick-heading", [decorativeAsset("leaf-small.png", "section-title-icon"), textEl("span", "", title)]);
      inner.append(heading);
      if (!meters.length && !this.loading && !this.queryIssue) inner.append(textEl("div", "quick-status", this.text("quick.unknown")));
      for (const meter of meters) {
        const row = el("div", "quick-row");
        row.dataset.nodeKey = "peek:" + meter.key;
        const name = textEl("span", "quick-label", shortName(lang, meter));
        const value = textEl("strong", meterAlert(meter) ? "quick-value summary-low" : "quick-value", readingValue(lang, meter, true));
        const time = textEl("span", "quick-time", readingTime(this.platform, lang, meter));
        time.dataset.time = "reset";
        time.dataset.meterKey = meter.key;
        if (meter.source === "estimate") name.append(textEl("small", "", this.text("quick.estimate")));
        if (this.previousKeys.has(meter.key)) {
          name.append(textEl("small", "", this.text("quick.previous")));
        } else if (meter.observedAt && Date.now() - meter.observedAt > STALE_METER_MS && (this.platform === "chatgpt" || this.platform === "muse")) {
          name.append(textEl("small", "", this.text("quick.stale")));
        }
        if (!isChatGptPlanWindow(meter)) row.classList.add("quick-general");
        if (meter.rawKind === "muse.topup") row.classList.add("quick-balance");
        row.append(name, value, time);
        inner.append(row);
      }
      if (this.loading || this.queryIssue) {
        inner.append(textEl("div", "quick-status", this.loading ? this.text("quick.loading") : this.queryMessage()));
      }
      note.append(inner);
      return note;
    }
    renderPanel() {
      const gpt = this.platform === "chatgpt";
      const panel = el("section", gpt ? "gpt-panel" : "panel");
      panel.dataset.nodeKey = "panel";
      const title = gpt ? this.text("gpt.title") : this.text("usage.title", { platform: PLATFORM_LABEL[this.platform] });
      panel.setAttribute("aria-label", title);
      const header = el("div", gpt ? "header gpt-header" : "header");
      header.append(titleNode(gpt ? "title gpt-title" : "title", title, platformTitleAsset(this.platform)));
      const right = el("div", "gpt-header-right");
      const count2 = this.view.alerts.length;
      if (count2) {
        const label = this.text(count2 === 1 ? "quick.alertSingle" : "gpt.alertCount", { count: count2 });
        const jump = actionButton("alerts", label + " · " + this.text("action.nextAlert"), "gpt-alerts");
        jump.append(icon("alert"), textEl("span", "alert-label", label), textEl("span", "alert-count", String(count2)));
        right.append(jump);
      }
      const actions = el("div", "actions");
      actions.dataset.nodeKey = "actions";
      const settings = actionButton("settings", this.text("action.settings"), "icon-button");
      settings.setAttribute("aria-haspopup", "dialog");
      settings.setAttribute("aria-expanded", String(this.settingsOpen));
      settings.append(icon("settings"));
      const refresh = actionButton("refresh", this.text("action.refreshUsage"), "icon-button");
      refresh.setAttribute("aria-busy", String(this.loading));
      refresh.setAttribute("aria-disabled", String(this.loading || this.backoffUntil > Date.now()));
      refresh.append(icon("refresh"));
      const close = actionButton("close", this.text(gpt ? "action.hidePanel" : "action.collapseWidget"), "icon-button");
      close.append(icon("close"));
      actions.append(settings, refresh, close);
      right.append(actions);
      header.append(right);
      panel.append(panelCorners(gpt ? "panel-corners" : "panel-corners compact-corners"), header, this.renderMeta(), vineDivider());
      if (this.platform === "grok") {
        const models = [...this.view.byKey.values()].filter((m) => !!m.modelName).map((m) => m.requestKind && m.requestKind !== "DEFAULT" ? m.modelName + " · " + m.requestKind : m.modelName);
        const label = [...new Set(models)].join(", ");
        if (label) {
          const summary = textEl("span", "model-value", label);
          summary.title = label;
          panel.append(node("div", "model-meta", [textEl("span", "model-label", this.text("model.label")), summary]));
        }
      }
      panel.append(this.renderContent());
      return panel;
    }
    renderMeta() {
      const meta = el("div", "meta");
      const snapshot = this.snapshot;
      const updated = textEl("span", "", snapshot ? this.text("meta.updatedAt", { age: formatAgeLocalized(this.resolvedLanguage, snapshot.updatedAt) }) : this.text("meta.neverUpdated"));
      updated.dataset.time = "updated";
      const status = el("span", "meta-item");
      const wait = this.backoffUntil - Date.now();
      if (this.loading) {
        status.textContent = this.text("quick.loading");
      } else if (wait > 0) {
        status.dataset.time = "backoff";
        status.textContent = this.text("meta.waitSeconds", { seconds: Math.ceil(wait / 1e3) });
      } else if (snapshot?.checkedAt) {
        status.dataset.time = "checked";
        status.textContent = this.text("meta.checkedAt", { age: formatAgeLocalized(this.resolvedLanguage, snapshot.checkedAt) });
      } else if (snapshot?.cacheAgeMs !== void 0 && snapshot.cacheAgeMs >= 1e3) {
        status.textContent = this.text("meta.cacheSeconds", { seconds: Math.floor(snapshot.cacheAgeMs / 1e3) });
      }
      meta.append(node("span", "meta-item", [decorativeAsset("leaf-small.png", "inline-icon"), updated]), status);
      return meta;
    }
    warning() {
      const banner = el("div", "layout-warning");
      banner.dataset.nodeKey = "layout-warning";
      banner.setAttribute("role", "status");
      const retry = actionButton("retry", this.text("action.retry"), "text-button");
      retry.textContent = this.text("action.retry");
      banner.append(textEl("span", "", this.text("settings.unsaved")), retry);
      return banner;
    }
    renderContent() {
      const content = el("div", this.platform === "chatgpt" ? "content gpt-content" : "content");
      content.dataset.nodeKey = "content";
      const layout = this.layouts.value;
      if (this.layouts.failed) content.append(this.warning());
      if (this.queryIssue) {
        const status = textEl("div", "error", this.queryMessage());
        status.dataset.nodeKey = "query-error";
        status.setAttribute("role", "status");
        content.append(status);
      }
      if (!this.view.groups.length && !this.queryIssue) {
        content.append(textEl("div", "empty", this.text(this.loading ? "meta.loading" : "usage.empty")));
      }
      const target = this.alertTarget ? this.view.byKey.get(this.alertTarget) : void 0;
      const ctx = {
        platform: this.platform,
        lang: this.resolvedLanguage,
        layout,
        target: this.alertTarget,
        previousKeys: this.previousKeys,
        peekGroup: target && groupId(this.platform, target),
        subscriptionPlan: this.view.byKey.get("chatgpt:subscription")?.workspace?.plan,
        subscriptionsExpanded: this.subscriptionsExpanded
      };
      for (const group of orderGroups(this.view.groups, layout.pinned)) content.append(meterCard(group, ctx));
      return content;
    }
    renderSettings() {
      const panel = el("section", "settings-popover");
      panel.dataset.nodeKey = "settings";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", this.text("settings.title"));
      const back = actionButton("back", this.text("action.closeSettings"), "icon-button");
      back.append(icon("close"));
      panel.append(node("div", "settings-header", [titleNode("settings-title", this.text("settings.title"), "clover-medallion.png"), back]));
      const content = el("div", "settings-content");
      const select = el("select", "settings-input");
      select.dataset.nodeKey = "language";
      select.id = "usage-language";
      const label = textEl("label", "settings-label", this.text("language.label"));
      label.htmlFor = select.id;
      for (const [value, key2] of [["auto", "language.auto"], ["zh-CN", "language.zhCN"], ["en", "language.en"]]) {
        const option = textEl("option", "", this.text(key2));
        option.value = value;
        select.append(option);
      }
      select.value = this.languageMode;
      select.addEventListener("change", () => {
        const mode = languageModeFromValue(select.value);
        this.setLanguageMode(mode);
        this.handlers.onLanguageModeSave?.(mode);
      });
      content.append(node("div", "settings-line", [label, select]));
      content.append(this.companion.settings(this.resolvedLanguage));
      const scope = this.layouts.temporary ? this.text("settings.temporary") : this.platform === "chatgpt" ? this.text("settings.scopeGpt") : this.text("settings.scope", { platform: PLATFORM_LABEL[this.platform] });
      const layout = this.layouts.value;
      const names = this.view.groups.map((g) => g.id);
      const count2 = (keys) => keys.filter((id) => names.includes(id)).length;
      const group = el("div", "layout-box");
      group.append(
        node("div", "layout-heading", [icon("pin"), textEl("strong", "", this.text("settings.layout"))]),
        textEl("div", "settings-help", scope),
        textEl("div", "layout-count", this.text("settings.savedPins", { pins: count2(layout.pinned), folds: count2(layout.collapsed) })),
        textEl("div", "settings-help", this.text("settings.layoutHint"))
      );
      const buttons = el("div", "settings-actions");
      for (const [action, key2] of [["fold-others", "settings.foldOthers"], ["expand-all", "settings.expandAll"], ["reset-layout", "settings.reset"]]) {
        const button2 = actionButton(action, this.text(key2), action === "reset-layout" ? "text-button" : "settings-button");
        button2.textContent = this.text(key2);
        buttons.append(button2);
      }
      group.append(buttons);
      content.append(group);
      for (const [key2, caption] of [["hover", "settings.hover"], ["motion", "settings.motion"]]) {
        const button2 = actionButton(key2, this.text(caption), "settings-line toggle-option");
        button2.setAttribute("role", "switch");
        button2.setAttribute("aria-checked", String(layout[key2]));
        button2.append(textEl("span", "settings-label", this.text(caption)), el("span", "toggle-track"));
        content.append(button2);
      }
      if (this.layouts.failed) content.append(this.warning());
      panel.append(content);
      return panel;
    }
  }
  function detectPlatform(location) {
    const hostname = location.hostname.toLowerCase();
    if (hostname === "grok.com" || hostname.endsWith(".grok.com")) {
      return "grok";
    }
    if (hostname === "claude.ai" || hostname.endsWith(".claude.ai")) {
      return "claude";
    }
    if (hostname === "chatgpt.com" || hostname.endsWith(".chatgpt.com")) {
      return "chatgpt";
    }
    if (hostname === "gemini.google.com") {
      return "gemini";
    }
    if (hostname === "www.kimi.com" || hostname === "kimi.com") {
      return "kimi";
    }
    if (hostname === "www.perplexity.ai" || hostname === "perplexity.ai") {
      return "perplexity";
    }
    if (hostname === "muse.ai") {
      return "muse";
    }
    return null;
  }
  function usageErrorFromBridge(response) {
    const status = response.error?.status;
    if (response.error?.code) {
      return { code: response.error.code, message: response.error.message, status };
    }
    if (status === 401 || status === 403) {
      return {
        code: "UNAUTHORIZED",
        message: "未授权或当前页面无法读取",
        status
      };
    }
    if (status === 429) {
      return {
        code: "RATE_LIMITED",
        message: "接口限流，稍后手动刷新",
        status
      };
    }
    if (typeof status === "number" && status >= 500) {
      return {
        code: "NETWORK_ERROR",
        message: "平台接口暂时不可用",
        status
      };
    }
    return {
      code: "UNKNOWN",
      message: response.error?.message ?? "Unknown usage fetch error",
      status
    };
  }
  function formatUsageError(error, endpoint) {
    const prefix = endpoint ? `${endpoint}: ` : "";
    const status = error.status ? `${error.status} ` : "";
    return `${prefix}${status}${error.message}`;
  }
  const FRIENDLY_LABELS = {
    five_hour: "5h",
    seven_day: "7d all models",
    seven_day_sonnet: "7d Sonnet",
    seven_day_opus: "7d Opus",
    seven_day_omelette: "7d Design / Omelette",
    extra_usage: "Extra Usage"
  };
  function extractClaudeOrgId(json) {
    const root = asRecord(json);
    const candidates = Array.isArray(json) ? json : root ? asArray(root.organizations) : [];
    for (const item of candidates) {
      const record2 = asRecord(item);
      if (!record2) {
        continue;
      }
      const uuid = getString(record2, "uuid");
      const id = getString(record2, "id");
      if (uuid) {
        return uuid;
      }
      if (id) {
        return id;
      }
    }
    return null;
  }
  function isUsageLike(record2) {
    return "utilization" in record2 || "used_percentage" in record2 || "used_credits" in record2 || "monthly_limit" in record2;
  }
  function normalizeUsageObject(key2, record2, source) {
    if (!isUsageLike(record2)) {
      return null;
    }
    const utilization = getNumber(record2, "utilization");
    const usedPercentage = getNumber(record2, "used_percentage");
    const usedPercent = utilization !== null ? percentFromRatioOrPercent(utilization) : usedPercentage === null ? null : Math.max(0, Math.min(100, usedPercentage));
    const resetAt = getString(record2, "resets_at");
    const total = getNumber(record2, "monthly_limit");
    const used = getNumber(record2, "used_credits");
    const remaining = total !== null && used !== null ? Math.max(0, total - used) : null;
    const isEnabled = asBoolean(record2.is_enabled);
    const hasAnyValue = usedPercent !== null || resetAt !== null || total !== null || used !== null || isEnabled !== null;
    if (!hasAnyValue) {
      return null;
    }
    return {
      key: key2,
      label: FRIENDLY_LABELS[key2] ?? titleFromKey(key2),
      remaining,
      total,
      used,
      usedPercent,
      resetAt,
      source,
      confidence: usedPercent !== null && resetAt !== null ? "high" : usedPercent !== null || total !== null || used !== null ? "medium" : "low",
      rawKind: key2
    };
  }
  function normalizeClaudeUsage(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return [];
    }
    const meters = [];
    for (const [key2, value] of Object.entries(root)) {
      const record2 = asRecord(value);
      if (!record2) {
        continue;
      }
      const meter = normalizeUsageObject(key2, record2, source);
      if (meter) {
        meters.push(meter);
      }
    }
    return meters;
  }
  function responseFailure$3(response) {
    return formatUsageError(
      usageErrorFromBridge(response),
      response.endpointKey ?? "claude"
    );
  }
  async function fetchClaudeUsage(fetcher) {
    const organizations = await fetcher("claude:organizations");
    if (!organizations.ok) {
      return {
        platform: "claude",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage: responseFailure$3(organizations),
        debug: {
          endpoint: "claude:organizations",
          parser: "claude.organizations"
        }
      };
    }
    const orgId = extractClaudeOrgId(organizations.json);
    if (!orgId) {
      return {
        platform: "claude",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage: "No Claude organization id found",
        debug: {
          endpoint: "claude:organizations",
          parser: "claude.organizations"
        }
      };
    }
    const usage = await fetcher("claude:usage", { orgId });
    if (!usage.ok) {
      return {
        platform: "claude",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage: responseFailure$3(usage),
        debug: {
          endpoint: "claude:usage",
          parser: "claude.usage"
        }
      };
    }
    const meters = normalizeClaudeUsage(usage.json, "api");
    return {
      platform: "claude",
      meters,
      source: meters.length > 0 ? "api" : "unknown",
      updatedAt: Date.now(),
      status: meters.length > 0 ? "ok" : "unknown",
      debug: {
        endpoint: "claude:usage",
        parser: "claude.usage"
      }
    };
  }
  const GEMINI_ENDPOINT_KEY = "gemini:usageBatchExecute";
  const GEMINI_USAGE_RPC_ID = "jSf9Qc";
  function parseGeminiBatchExecuteFrames(text) {
    const withoutXssi = text.startsWith(")]}'") ? text.slice(4) : text;
    const frames = [];
    for (const line of withoutXssi.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || /^\d+$/.test(trimmed)) {
        continue;
      }
      frames.push(JSON.parse(trimmed));
    }
    return frames;
  }
  function normalizeGeminiUsageText(text, source = "api") {
    let frames;
    try {
      frames = parseGeminiBatchExecuteFrames(text);
    } catch {
      return {
        meters: [],
        errorMessage: "Gemini batchexecute 响应结构变化"
      };
    }
    const errorStatus = findGeminiErrorStatus(frames);
    if (errorStatus !== null) {
      return {
        meters: [],
        errorStatus,
        errorMessage: `Gemini usage RPC failed (${errorStatus})`
      };
    }
    const payloadString = findWrbPayloadString(frames);
    if (!payloadString) {
      return {
        meters: [],
        errorMessage: "Gemini usage payload missing"
      };
    }
    let payload;
    try {
      payload = JSON.parse(payloadString);
    } catch {
      return {
        meters: [],
        errorMessage: "Gemini usage payload parse failed"
      };
    }
    const values = asArray(payload);
    const payloadStatus = asNumber(values[0]) ?? void 0;
    const buckets = asArray(values[1]);
    const meters = buckets.map((bucket2) => normalizeGeminiBucket(bucket2, source)).filter((meter) => meter !== null);
    return {
      meters,
      payloadStatus,
      errorMessage: meters.length === 0 ? "Gemini usage buckets missing" : void 0
    };
  }
  async function fetchGeminiUsage(fetcher) {
    const response = await fetcher(GEMINI_ENDPOINT_KEY);
    if (!response.ok) {
      const missingReplayParams = response.error?.message === "Missing Gemini usage replay parameters";
      return {
        platform: "gemini",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: missingReplayParams ? "unknown" : "error",
        errorMessage: missingReplayParams ? "等待 Gemini 页面用量参数" : responseFailure$2(response),
        debug: {
          endpoint: GEMINI_ENDPOINT_KEY,
          parser: "gemini.batchexecute"
        }
      };
    }
    if (typeof response.text !== "string") {
      return {
        platform: "gemini",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage: "Gemini usage response text missing",
        debug: {
          endpoint: GEMINI_ENDPOINT_KEY,
          parser: "gemini.batchexecute"
        }
      };
    }
    const parsed = normalizeGeminiUsageText(response.text, "api");
    return {
      platform: "gemini",
      meters: parsed.meters,
      source: parsed.meters.length > 0 ? "api" : "unknown",
      updatedAt: Date.now(),
      status: parsed.meters.length > 0 ? "ok" : "error",
      errorMessage: parsed.errorMessage,
      debug: {
        endpoint: GEMINI_ENDPOINT_KEY,
        parser: parsed.payloadStatus !== void 0 ? `gemini.status=${parsed.payloadStatus}` : "gemini.batchexecute"
      }
    };
  }
  function normalizeGeminiBucket(value, source) {
    const bucket2 = asArray(value);
    const remaining = asNumber(bucket2[0]);
    const ratio = asNumber(bucket2[1]);
    const type = asNumber(bucket2[2]);
    const resetAt = resetAtFromBucket(bucket2[3]);
    if (remaining === null || ratio === null || type === null) {
      return null;
    }
    const usedPercent = percentFromRatioOrPercent(ratio);
    const remainingPercent = usedPercent === null ? null : clampPercent(100 - usedPercent);
    const total = ratio >= 0 && ratio < 1 ? Math.round(remaining / (1 - ratio)) : null;
    const label = labelForBucketType(type);
    return {
      key: keyForBucketType(type),
      label,
      remaining,
      total,
      used: total !== null ? Math.max(0, Math.round(total - remaining)) : null,
      usedPercent,
      remainingPercent,
      resetAt,
      windowSeconds: windowSecondsForBucketType(type),
      source,
      confidence: resetAt !== null ? "high" : "medium",
      rawKind: `type:${type}`
    };
  }
  function resetAtFromBucket(value) {
    const timestamp = asArray(asArray(value)[0]);
    const sec = asNumber(timestamp[0]);
    const nano = asNumber(timestamp[1]) ?? 0;
    if (sec === null) {
      return null;
    }
    return Math.round((sec + nano / 1e9) * 1e3);
  }
  function clampPercent(value) {
    return Math.max(0, Math.min(100, value));
  }
  function labelForBucketType(type) {
    if (type === 1) {
      return "Gemini 5h";
    }
    if (type === 2) {
      return "Gemini weekly";
    }
    return `Gemini bucket ${type}`;
  }
  function keyForBucketType(type) {
    if (type === 1) {
      return "gemini:5h";
    }
    if (type === 2) {
      return "gemini:weekly";
    }
    return `gemini:type-${type}`;
  }
  function windowSecondsForBucketType(type) {
    if (type === 1) {
      return 5 * 60 * 60;
    }
    if (type === 2) {
      return 7 * 24 * 60 * 60;
    }
    return null;
  }
  function findWrbPayloadString(value) {
    if (Array.isArray(value)) {
      if (value[0] === "wrb.fr" && value[1] === GEMINI_USAGE_RPC_ID && typeof value[2] === "string") {
        return value[2];
      }
      for (const item of value) {
        const found = findWrbPayloadString(item);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }
  function findGeminiErrorStatus(value) {
    if (Array.isArray(value)) {
      if (value[0] === "er") {
        return asNumber(value[5]);
      }
      for (const item of value) {
        const found = findGeminiErrorStatus(item);
        if (found !== null) {
          return found;
        }
      }
    }
    return null;
  }
  function responseFailure$2(response) {
    return formatUsageError(
      usageErrorFromBridge(response),
      response.endpointKey ?? "gemini"
    );
  }
  const GROK_ENDPOINT_KEY = "grok:credits-config";
  const GRPC_WEB_DATA_FRAME = 0;
  const USAGE_PERIOD_LABELS = {
    1: "monthly",
    2: "weekly"
  };
  const PRODUCT_LABELS = {
    1: "Grok Build",
    2: "API",
    4: "Chat",
    5: "Imagine",
    6: "Build",
    7: "Voice",
    8: "API"
  };
  function normalizeGrokCreditsConfig(base64Text, options = {}) {
    const config = parseGrokCreditsConfig(base64Text);
    if (!config) {
      return [];
    }
    const source = options.source ?? "api";
    const resetAt = config.currentPeriod?.end ?? null;
    const period = config.currentPeriod?.type ?? "current";
    const meters = [];
    const validProductUsage = config.productUsage.filter(
      (item) => Number.isFinite(item.usagePercent)
    );
    if (config.creditUsagePercent !== null || validProductUsage.length > 0) {
      const rawUsedPercent = validProductUsage.length > 0 ? validProductUsage.reduce((sum, item) => sum + item.usagePercent, 0) : config.creditUsagePercent ?? 0;
      const usedPercent = percentFromGrokPercent(rawUsedPercent);
      meters.push({
        key: `grok:${period}:total`,
        label: `${titleCase(period)} Grok limit`,
        usedPercent,
        resetAt,
        source,
        confidence: resetAt ? "high" : "medium",
        rawKind: "grokCreditsConfig:total"
      });
    }
    for (const item of config.productUsage) {
      const label = PRODUCT_LABELS[item.product] ?? `Product ${item.product}`;
      const usedPercent = percentFromGrokPercent(item.usagePercent);
      if (usedPercent === null) {
        continue;
      }
      meters.push({
        key: `grok:${period}:${label.toLowerCase().replace(/\s+/g, "-")}`,
        label,
        usedPercent,
        resetAt,
        source,
        confidence: resetAt ? "high" : "medium",
        rawKind: `grokCreditsConfig:product:${item.product}`
      });
    }
    return meters;
  }
  function responseFailure$1(response) {
    return formatUsageError(
      usageErrorFromBridge(response),
      response.endpointKey ?? "grok"
    );
  }
  async function fetchGrokUsage(fetcher) {
    const response = await fetcher(GROK_ENDPOINT_KEY);
    const meters = response.ok ? normalizeGrokCreditsConfig(response.text, { source: "api" }) : [];
    const failure = response.ok ? void 0 : responseFailure$1(response);
    return {
      platform: "grok",
      meters,
      source: meters.length > 0 ? "api" : "unknown",
      updatedAt: Date.now(),
      status: meters.length > 0 ? "ok" : failure ? "error" : "unknown",
      errorMessage: failure,
      debug: {
        endpoint: GROK_ENDPOINT_KEY,
        parser: "grok.creditsConfig.grpcWeb"
      }
    };
  }
  function parseGrokCreditsConfig(base64Text) {
    if (!base64Text) {
      return null;
    }
    let message;
    try {
      message = firstGrpcWebMessage(base64ToBytes(base64Text));
    } catch {
      return null;
    }
    if (!message) {
      return null;
    }
    const rootConfig = fields(message).find(
      (field) => field.field === 1 && field.wireType === 2
    );
    if (!rootConfig?.bytes) {
      return null;
    }
    let creditUsagePercent = null;
    let currentPeriod = null;
    const productUsage = [];
    for (const field of fields(rootConfig.bytes)) {
      if (field.field === 1 && field.wireType === 5) {
        creditUsagePercent = finiteNumber(field.float);
      } else if (field.field === 7 && field.wireType === 2 && field.bytes) {
        const item = parseProductUsage(field.bytes);
        if (item) {
          productUsage.push(item);
        }
      } else if (field.field === 8 && field.wireType === 2 && field.bytes) {
        currentPeriod = parseCurrentPeriod(field.bytes);
      }
    }
    if (creditUsagePercent === null && productUsage.length === 0) {
      return null;
    }
    return {
      creditUsagePercent,
      currentPeriod,
      productUsage
    };
  }
  function parseProductUsage(bytes) {
    let product = null;
    let usagePercent = null;
    for (const field of fields(bytes)) {
      if (field.field === 1 && field.wireType === 0 && field.varint !== void 0) {
        product = Number(field.varint);
      } else if (field.field === 2 && field.wireType === 5) {
        usagePercent = finiteNumber(field.float);
      }
    }
    if (product === null || usagePercent === null) {
      return null;
    }
    return { product, usagePercent };
  }
  function parseCurrentPeriod(bytes) {
    let type = "unspecified";
    let start2 = null;
    let end = null;
    for (const field of fields(bytes)) {
      if (field.field === 1 && field.wireType === 0 && field.varint !== void 0) {
        type = USAGE_PERIOD_LABELS[Number(field.varint)] ?? "unspecified";
      } else if (field.field === 2 && field.wireType === 2 && field.bytes) {
        start2 = parseTimestamp(field.bytes);
      } else if (field.field === 3 && field.wireType === 2 && field.bytes) {
        end = parseTimestamp(field.bytes);
      }
    }
    return { type, start: start2, end };
  }
  function parseTimestamp(bytes) {
    let seconds = null;
    let nanos = 0;
    for (const field of fields(bytes)) {
      if (field.field === 1 && field.wireType === 0 && field.varint !== void 0) {
        seconds = field.varint;
      } else if (field.field === 2 && field.wireType === 0 && field.varint !== void 0) {
        nanos = Number(field.varint);
      }
    }
    if (seconds === null) {
      return null;
    }
    const millis = Number(seconds) * 1e3 + Math.floor(nanos / 1e6);
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  function firstGrpcWebMessage(bytes) {
    let offset = 0;
    while (offset + 5 <= bytes.length) {
      const flag2 = bytes[offset];
      const length2 = readUint32Be(bytes, offset + 1);
      const start2 = offset + 5;
      const end = start2 + length2;
      if (end > bytes.length) {
        return null;
      }
      if (flag2 === GRPC_WEB_DATA_FRAME) {
        return bytes.slice(start2, end);
      }
      offset = end;
    }
    return null;
  }
  function fields(bytes) {
    const result = [];
    let offset = 0;
    while (offset < bytes.length) {
      const key2 = readVarint(bytes, offset);
      if (!key2) {
        break;
      }
      offset = key2.offset;
      const field = Number(key2.value >> 3n);
      const wireType = Number(key2.value & 7n);
      if (field <= 0) {
        break;
      }
      if (wireType === 0) {
        const value = readVarint(bytes, offset);
        if (!value) {
          break;
        }
        offset = value.offset;
        result.push({ field, wireType, varint: value.value });
      } else if (wireType === 2) {
        const length2 = readVarint(bytes, offset);
        if (!length2) {
          break;
        }
        offset = length2.offset;
        const end = offset + Number(length2.value);
        if (end > bytes.length) {
          break;
        }
        result.push({ field, wireType, bytes: bytes.slice(offset, end) });
        offset = end;
      } else if (wireType === 5) {
        if (offset + 4 > bytes.length) {
          break;
        }
        result.push({
          field,
          wireType,
          float: new DataView(
            bytes.buffer,
            bytes.byteOffset + offset,
            4
          ).getFloat32(0, true)
        });
        offset += 4;
      } else {
        break;
      }
    }
    return result;
  }
  function readVarint(bytes, offset) {
    let value = 0n;
    let shift = 0n;
    let cursor = offset;
    while (cursor < bytes.length) {
      const byte = BigInt(bytes[cursor]);
      cursor += 1;
      value |= (byte & 0x7fn) << shift;
      if ((byte & 0x80n) === 0n) {
        return { value, offset: cursor };
      }
      shift += 7n;
      if (shift > 63n) {
        return null;
      }
    }
    return null;
  }
  function readUint32Be(bytes, offset) {
    return bytes[offset] * 16777216 + bytes[offset + 1] * 65536 + bytes[offset + 2] * 256 + bytes[offset + 3];
  }
  function base64ToBytes(value) {
    const binary = atob(value.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  function finiteNumber(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }
  function percentFromGrokPercent(value) {
    if (!Number.isFinite(value)) {
      return null;
    }
    return Math.max(0, Math.min(100, value));
  }
  function titleCase(value) {
    return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
  }
  const FEATURE_LABELS = {
    FEATURE_OMNI: "Credit"
  };
  function parseDateToTimestamp(value) {
    const str = typeof value === "string" ? value : null;
    if (!str) {
      return null;
    }
    const date = new Date(str);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    return date.getTime();
  }
  function normalizeKimiUsage(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return [];
    }
    const balances = asArray(root.balances);
    const subscription = asRecord(root.subscription);
    const meters = [];
    let planTitle = null;
    if (subscription) {
      const goods = getRecord(subscription, "goods");
      planTitle = goods ? getString(goods, "title") : null;
    }
    for (const item of balances) {
      const record2 = asRecord(item);
      if (!record2) {
        continue;
      }
      const feature = getString(record2, "feature") ?? "unknown";
      const usedRatio = getNumber(record2, "amountUsedRatio");
      const expireTime = parseDateToTimestamp(record2.expireTime);
      if (usedRatio === null) {
        continue;
      }
      const usedPercent = usedRatio >= 0 && usedRatio <= 1 ? usedRatio * 100 : usedRatio;
      const remainingPercent = Math.max(0, Math.min(100, 100 - usedPercent));
      meters.push({
        key: feature.toLowerCase().replace(/^feature_/, ""),
        label: planTitle ?? FEATURE_LABELS[feature] ?? feature,
        usedPercent,
        remainingPercent,
        resetAt: expireTime,
        source,
        confidence: "high",
        rawKind: feature
      });
    }
    return meters;
  }
  async function fetchKimiUsage() {
    return {
      platform: "kimi",
      meters: [],
      source: "unknown",
      updatedAt: Date.now(),
      status: "unknown"
    };
  }
  const PERPLEXITY_ENDPOINT_KEY = "perplexity:rateLimitAll";
  const FIELD_METERS = [
    {
      field: "remaining_pro",
      key: "perplexity:pro",
      label: "Pro"
    },
    {
      field: "remaining_research",
      key: "perplexity:research",
      label: "Deep Research"
    },
    {
      field: "remaining_labs",
      key: "perplexity:labs",
      label: "Labs"
    },
    {
      field: "remaining_agentic_research",
      key: "perplexity:agentic-research",
      label: "Agentic Research"
    },
    {
      field: "free_queries",
      key: "perplexity:free-queries",
      label: "Free queries"
    }
  ];
  function normalizePerplexityRateLimit(json, source = "api") {
    const root = asRecord(json);
    if (!root) {
      return [];
    }
    const meters = FIELD_METERS.flatMap((definition) => {
      const remaining = getNumber(root, definition.field);
      return remaining === null ? [] : [
        makeRemainingMeter({
          key: definition.key,
          label: definition.label,
          remaining,
          source,
          rawKind: definition.field
        })
      ];
    });
    meters.push(...normalizeModelSpecificLimits(root.model_specific_limits, source));
    return meters;
  }
  async function fetchPerplexityUsage(fetcher) {
    const response = await fetcher(PERPLEXITY_ENDPOINT_KEY);
    if (!response.ok) {
      return {
        platform: "perplexity",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorMessage: responseFailure(response),
        debug: {
          endpoint: PERPLEXITY_ENDPOINT_KEY,
          parser: "perplexity.rateLimitAll"
        }
      };
    }
    const meters = normalizePerplexityRateLimit(response.json, "api");
    return {
      platform: "perplexity",
      meters,
      source: meters.length > 0 ? "api" : "unknown",
      updatedAt: Date.now(),
      status: meters.length > 0 ? "ok" : "error",
      errorMessage: meters.length > 0 ? void 0 : "Perplexity rate-limit fields missing",
      debug: {
        endpoint: PERPLEXITY_ENDPOINT_KEY,
        parser: "perplexity.rateLimitAll"
      }
    };
  }
  function normalizeModelSpecificLimits(value, source) {
    const limits = asRecord(value);
    if (!limits) {
      return [];
    }
    const meters = [];
    for (const [modelName, rawLimit] of Object.entries(limits)) {
      const limit = asRecord(rawLimit);
      if (!limit) {
        continue;
      }
      const remaining = getNumber(limit, "remaining") ?? getNumber(limit, "remaining_queries") ?? getNumber(limit, "remainingQueries");
      const total = getNumber(limit, "limit") ?? getNumber(limit, "total") ?? getNumber(limit, "total_queries") ?? getNumber(limit, "totalQueries");
      if (remaining === null) {
        continue;
      }
      meters.push(
        makeRemainingMeter({
          key: `perplexity:model:${modelName}`,
          label: `${titleFromKey(modelName)} model limit`,
          modelName,
          remaining,
          total,
          source,
          rawKind: `model_specific_limits.${modelName}`
        })
      );
    }
    return meters;
  }
  function makeRemainingMeter(args) {
    const total = args.total ?? null;
    const used = args.remaining !== null && total !== null ? Math.max(0, total - args.remaining) : null;
    const usedPercent = used !== null && total !== null && total > 0 ? used / total * 100 : null;
    const remainingPercent = args.remaining !== null && total !== null && total > 0 ? Math.max(0, Math.min(100, args.remaining / total * 100)) : null;
    return {
      key: args.key,
      label: args.label,
      modelName: args.modelName,
      remaining: args.remaining,
      total,
      used,
      usedPercent,
      remainingPercent,
      source: args.source,
      confidence: total !== null ? "high" : "medium",
      rawKind: args.rawKind
    };
  }
  function responseFailure(response) {
    return formatUsageError(
      usageErrorFromBridge(response),
      response.endpointKey ?? "perplexity"
    );
  }
  const MUSE_ENDPOINT_KEY = "muse:subscription";
  function parseMuseSubscriptionJson(value) {
    const root = asRecord(value);
    if (!root || typeof root.success !== "boolean") return null;
    if (!root.success) {
      const recovery = asRecord(root.sessionRecovery);
      const unauthorized = root.unauthorized === true || recovery?.scope === "hatch" && (recovery.reason === "authentication" || recovery.reason === "checkpoint");
      return {
        success: false,
        unauthorized,
        error: unauthorized ? "请登录 Muse 后刷新额度" : "Muse 额度查询失败"
      };
    }
    const subscription = asRecord(root.subscription);
    if (!subscription) return null;
    const tier = asRecord(subscription.tier);
    const usage = asRecord(subscription.usage);
    return {
      success: true,
      subscription: {
        tier: tier ? {
          name: getString(tier, "name") ?? void 0,
          tierId: getString(tier, "tierId") ?? void 0
        } : void 0,
        usage: usage ? {
          state: getString(usage, "state") ?? void 0,
          percentUsed: getNumber(usage, "percentUsed") ?? void 0,
          resetsAt: getNumber(usage, "resetsAt") ?? void 0
        } : void 0,
        usageRowLabel: getString(subscription, "usageRowLabel") ?? void 0,
        topupBalance: getNumber(subscription, "topupBalance") ?? void 0,
        topupTotal: getNumber(subscription, "topupTotal") ?? void 0,
        topupRowLabel: getString(subscription, "topupRowLabel") ?? void 0,
        topupRowValueLabel: getString(subscription, "topupRowValueLabel") ?? void 0
      }
    };
  }
  function parseMuseSubscriptionText(text) {
    for (const line of text.split(/\r?\n/)) {
      const match = /^[0-9a-f]+:(\{.*\})$/i.exec(line);
      if (!match) continue;
      try {
        const result = parseMuseSubscriptionJson(JSON.parse(match[1]));
        if (result) return result;
      } catch {
      }
    }
    return null;
  }
  function normalizeMuseUsage(value, source = "api") {
    const result = parseMuseSubscriptionJson(value);
    if (!result?.success) return [];
    const subscription = result.subscription;
    const meters = [];
    const usage = subscription.usage;
    if (usage) {
      const metered = usage.state === "METERED" && typeof usage.percentUsed === "number";
      const unlimited = usage.state === "UNLIMITED";
      const usedPercent = metered ? Math.max(0, Math.min(100, usage.percentUsed)) : void 0;
      meters.push({
        key: "muse:weekly",
        label: subscription.usageRowLabel || subscription.tier?.name || "Muse weekly",
        usedPercent,
        remainingPercent: usedPercent === void 0 ? void 0 : 100 - usedPercent,
        resetAt: metered && typeof usage.resetsAt === "number" && usage.resetsAt > 0 ? usage.resetsAt * 1e3 : void 0,
        windowSeconds: metered ? 7 * 24 * 60 * 60 : void 0,
        quotaState: !metered && !unlimited ? "unknown" : void 0,
        displayValue: unlimited ? "Unlimited" : void 0,
        metricKind: "quota",
        unit: "percent",
        source,
        confidence: metered || unlimited ? "high" : "low",
        rawKind: unlimited ? "muse.unlimited" : "muse.weekly"
      });
    }
    const balance = subscription.topupBalance;
    const total = subscription.topupTotal;
    const displayValue = subscription.topupRowValueLabel?.trim();
    if (typeof balance === "number" && typeof total === "number" && total > 0 && displayValue) {
      const usedPercent = Math.round(100 * (total - Math.min(Math.max(balance, 0), total)) / total);
      meters.push({
        key: "muse:topup",
        label: subscription.topupRowLabel || "Additional usage",
        displayValue,
        usedPercent,
        remainingPercent: 100 - usedPercent,
        metricKind: "balance",
        unit: "percent",
        source,
        confidence: "high",
        rawKind: "muse.topup"
      });
    }
    return meters;
  }
  function museSnapshotFromResult(result, source, observedAt, requestStartedAt = observedAt) {
    const meters = normalizeMuseUsage(result, source).map((meter) => ({ ...meter, observedAt, requestStartedAt }));
    const errorCode = result === null || result.success && !meters.length ? "PARSER_ERROR" : !result.success ? result.unauthorized ? "UNAUTHORIZED" : "UNKNOWN" : void 0;
    return {
      platform: "muse",
      meters,
      source: meters.length ? source : "unknown",
      updatedAt: observedAt,
      checkedAt: errorCode ? void 0 : observedAt,
      status: errorCode ? "error" : meters.some((meter) => meter.quotaState === "unknown") ? "partial" : "ok",
      errorCode,
      errorMessage: errorCode ? result && !result.success ? result.error : "Muse 额度响应结构变化" : void 0,
      debug: { endpoint: MUSE_ENDPOINT_KEY, parser: "muse.subscription" }
    };
  }
  async function fetchMuseUsage(fetcher) {
    const response = await fetcher(MUSE_ENDPOINT_KEY);
    if (!response.ok) {
      const error = usageErrorFromBridge(response);
      return {
        platform: "muse",
        meters: [],
        source: "unknown",
        updatedAt: Date.now(),
        status: "error",
        errorCode: error.code,
        errorMessage: error.code === "UNAUTHORIZED" ? "请登录 Muse 后刷新额度" : formatUsageError(error, MUSE_ENDPOINT_KEY)
      };
    }
    return museSnapshotFromResult(
      typeof response.text === "string" ? parseMuseSubscriptionText(response.text) : parseMuseSubscriptionJson(response.json),
      "api",
      response.observedAt ?? Date.now(),
      response.requestStartedAt
    );
  }
  function mergeMuseUsageSnapshots(previous, incoming, now = Date.now()) {
    const newestPreviousRequest = Math.max(0, ...previous?.meters.map((meter) => meter.requestStartedAt ?? meter.observedAt ?? 0) ?? []);
    if (previous && incoming.meters.length && incoming.meters.every((meter) => newestPreviousRequest > (meter.requestStartedAt ?? meter.observedAt ?? incoming.updatedAt))) {
      return previous;
    }
    if (incoming.errorCode === "UNAUTHORIZED" || incoming.status !== "error") return incoming;
    const merged = mergeUsageSnapshots(previous, incoming, now);
    return {
      ...merged,
      source: merged.meters.length ? previous?.source ?? "unknown" : "unknown",
      updatedAt: previous?.updatedAt ?? incoming.updatedAt,
      checkedAt: previous?.checkedAt,
      errorCode: incoming.errorCode,
      errorMessage: incoming.errorMessage
    };
  }
  function fetchPlatformUsage(platform2, fetcher) {
    if (platform2 === "grok") {
      return fetchGrokUsage(fetcher);
    }
    if (platform2 === "claude") {
      return fetchClaudeUsage(fetcher);
    }
    if (platform2 === "kimi") {
      return fetchKimiUsage();
    }
    if (platform2 === "gemini") {
      return fetchGeminiUsage(fetcher);
    }
    if (platform2 === "perplexity") {
      return fetchPerplexityUsage(fetcher);
    }
    if (platform2 === "muse") {
      return fetchMuseUsage(fetcher);
    }
    return fetchChatGptUsage(fetcher);
  }
  function normalizeInterceptedUsage(args) {
    if (args.platform === "muse") {
      return museSnapshotFromResult(
        typeof args.text === "string" ? parseMuseSubscriptionText(args.text) : parseMuseSubscriptionJson(args.json),
        "intercepted",
        args.ts,
        args.requestStartedAt
      );
    }
    const meters = normalizeInterceptedMeters(args);
    return {
      platform: args.platform,
      meters,
      source: meters.length > 0 ? "intercepted" : "unknown",
      updatedAt: args.ts,
      status: meters.length > 0 ? "ok" : "unknown",
      debug: {
        endpoint: args.url,
        parser: `${args.platform}.intercepted`
      }
    };
  }
  function normalizeInterceptedMeters(args) {
    if (args.platform === "grok") {
      return normalizeGrokCreditsConfig(args.text, { source: "intercepted" });
    }
    if (args.platform === "claude") {
      return normalizeClaudeUsage(args.json, "intercepted");
    }
    if (args.platform === "kimi") {
      return normalizeKimiUsage(args.json, "intercepted");
    }
    if (args.platform === "gemini") {
      return typeof args.text === "string" ? normalizeGeminiUsageText(args.text, "intercepted").meters : [];
    }
    if (args.platform === "perplexity") {
      return normalizePerplexityRateLimit(args.json, "intercepted");
    }
    return normalizeChatGptIntercepted(args.url, args.json);
  }
  const LANGUAGE_SETTINGS_KEY = "aiUsage:language";
  async function getLanguageMode() {
    const items = await storageGet(LANGUAGE_SETTINGS_KEY);
    return languageModeFromStorageValue(items[LANGUAGE_SETTINGS_KEY]);
  }
  async function saveLanguageMode(mode) {
    const next = languageModeFromValue(mode);
    await storageSet({ [LANGUAGE_SETTINGS_KEY]: next });
    return next;
  }
  function languageModeFromStorageValue(value) {
    return languageModeFromValue(value);
  }
  function storageGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (items) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve(items);
      });
    });
  }
  function storageSet(items) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(items, () => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }
        resolve();
      });
    });
  }
  function isDebugEnabled() {
    try {
      return globalThis.localStorage?.getItem("aiUsageDebug") === "1";
    } catch {
      return false;
    }
  }
  function debugLog(message, details) {
    if (!isDebugEnabled()) {
      return;
    }
    if (details === void 0) {
      console.debug(`[ai-usage] ${message}`);
      return;
    }
    console.debug(`[ai-usage] ${message}`, details);
  }
  const platform = detectPlatform(window.location);
  const MUSE_POLL_CHECK_MS = 5e3;
  const MUSE_NETWORK_BACKOFF_STEPS_MS = [5e3, 15e3, 6e4];
  if (platform && shouldStartOnThisFrame(platform) && !window.__AI_USAGE_FLOATING_MONITOR_CONTENT__) {
    window.__AI_USAGE_FLOATING_MONITOR_CONTENT__ = true;
    if (window.top === window) void start(platform);
    else {
      const startWhenSized = () => {
        if (window.innerWidth < 640 || window.innerHeight < 480) return;
        window.removeEventListener("resize", startWhenSized);
        void start(platform);
      };
      window.addEventListener("resize", startWhenSized);
      startWhenSized();
    }
  }
  function shouldStartOnThisFrame(platformId) {
    if (window.top === window) {
      return true;
    }
    if (platformId !== "perplexity") {
      return false;
    }
    const parents = window.location.ancestorOrigins;
    const topOrigin = parents?.item(parents.length - 1);
    return topOrigin !== "https://www.perplexity.ai" && topOrigin !== "https://perplexity.ai";
  }
  async function start(platformId) {
    let widget;
    const bridge = new BridgeClient();
    let currentSnapshot = null;
    let refreshing = false;
    let chatGptController;
    let pendingEstimatorRefresh = 0;
    let museSessionVerified = false;
    let museInitialCheckPending = platformId === "muse";
    let museSessionGeneration = 0;
    const saveLanguage = async (mode) => {
      widget.setLanguageMode(await saveLanguageMode(mode));
    };
    widget = new UsageWidget(
      platformId,
      () => {
        void refreshUsage({ force: true });
      },
      {
        layoutStore: extensionLayoutStore,
        companionStore: extensionCompanionStore,
        onLanguageModeSave: (mode) => {
          void saveLanguage(mode).catch((error) => {
            debugLog("failed to save language settings", error);
          });
        }
      }
    );
    widget.mount();
    widget.setLanguageMode(await getLanguageMode());
    const applySnapshot = async (snapshot) => {
      const shouldReplace = platformId === "grok" && snapshot.source === "intercepted";
      const previous = shouldReplace ? null : currentSnapshot;
      const merged = platformId === "muse" ? mergeMuseUsageSnapshots(previous, snapshot) : mergeUsageSnapshots(previous, snapshot);
      if (platformId === "muse" && previous && sameUsageValues(previous, merged)) merged.updatedAt = previous.updatedAt;
      if (platformId === "muse") {
        if (snapshot.errorCode === "UNAUTHORIZED") {
          museSessionVerified = false;
          museSessionGeneration++;
        } else if (snapshot.status !== "error" && snapshot.meters.length > 0) {
          museSessionVerified = true;
          museInitialCheckPending = false;
        }
      }
      currentSnapshot = merged;
      widget.setSnapshot(currentSnapshot);
      if (platformId === "muse" && snapshot.errorCode === "UNAUTHORIZED") await clearCachedSnapshot("muse");
      else if (platformId !== "muse" || museSessionVerified) await setCachedSnapshot(currentSnapshot);
    };
    const refreshUsage = async (options) => {
      if (chatGptController) {
        await chatGptController.refresh(options.force ? "manual" : "poll");
        return;
      }
      if (refreshing) {
        return;
      }
      const now = Date.now();
      const retryMuseNetworkFailure = platformId === "muse" && currentSnapshot?.errorCode === "NETWORK_ERROR";
      const backoffUntil = await getBackoffUntil(platformId);
      widget.setBackoffUntil(museInitialCheckPending ? 0 : backoffUntil);
      if (backoffUntil > now && !museInitialCheckPending) {
        return;
      }
      const cached2 = platformId === "muse" && !museSessionVerified ? null : await getCachedSnapshot(platformId);
      if (!options.force && !retryMuseNetworkFailure && cached2 && now - (cached2.checkedAt ?? cached2.updatedAt) < CACHE_TTL_MS) {
        currentSnapshot = cached2;
        widget.setSnapshot(cached2, [], "cache");
        return;
      }
      const lastRefreshAt = await getLastRefreshAt(platformId);
      if (!museInitialCheckPending && !retryMuseNetworkFailure && !(platformId === "muse" && options.force) && lastRefreshAt > 0 && now - lastRefreshAt < MIN_REFRESH_INTERVAL_MS) {
        if (cached2) {
          currentSnapshot = cached2;
          widget.setSnapshot(cached2, [], "cache");
        }
        return;
      }
      if (refreshing) return;
      refreshing = true;
      museInitialCheckPending = false;
      const museGeneration = museSessionGeneration;
      widget.setLoading(true);
      await setLastRefreshAt(platformId, now);
      try {
        const snapshot = await withEstimateFallback(platformId, await fetchPlatformUsage(platformId, (key2, payload) => bridge.fetchUsage(platformId, key2, payload)));
        if (platformId === "muse" && museGeneration !== museSessionGeneration) return;
        await applySnapshot(snapshot);
        await updateFailureState(
          platformId,
          snapshot,
          widget
        );
      } catch (error) {
        if (platformId === "muse" && museGeneration !== museSessionGeneration) return;
        const snapshot = await withEstimateFallback(platformId, {
          platform: platformId,
          meters: [],
          source: "unknown",
          updatedAt: Date.now(),
          status: "error",
          errorMessage: error instanceof Error ? error.message : "Unknown usage refresh error"
        });
        await applySnapshot(snapshot);
        await updateFailureState(platformId, snapshot, widget);
      } finally {
        refreshing = false;
        widget.setLoading(false);
      }
    };
    if (platformId === "chatgpt") {
      chatGptController = new ChatGptUsageController({
        fetcher: (key2) => bridge.fetchUsage(platformId, key2),
        onSnapshot: (snapshot, previousKeys, origin) => {
          currentSnapshot = snapshot;
          widget.setSnapshot(snapshot, previousKeys, origin);
        },
        onLoading: (loading) => widget.setLoading(loading),
        readCache: (scope) => getCachedSnapshot("chatgpt", scope),
        writeCache: setCachedSnapshot
      });
      bridge.onContextChanged(() => {
        chatGptController?.reset();
        void chatGptController?.refresh("startup");
      });
    }
    const cached = platformId === "muse" ? null : await getCachedSnapshot(platformId);
    if (cached) {
      currentSnapshot = cached;
      widget.setSnapshot(cached, [], "cache");
    }
    widget.setBackoffUntil(platformId === "chatgpt" || platformId === "muse" ? 0 : await getBackoffUntil(platformId));
    const onStorageChanged = (changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      const languageChange = changes[LANGUAGE_SETTINGS_KEY];
      if (languageChange) {
        widget.setLanguageMode(
          languageModeFromStorageValue(languageChange.newValue)
        );
      }
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    bridge.onIntercepted((message) => {
      if (message.platform !== platformId) {
        return;
      }
      if (chatGptController && message.endpointKey) {
        void chatGptController.acceptIntercept(message.endpointKey, message.json, message.ts, message.requestStartedAt, message.scopeKey);
        return;
      }
      const snapshot = normalizeInterceptedUsage({
        platform: platformId,
        url: message.url,
        json: message.json,
        text: message.text,
        ts: message.ts,
        endpointKey: message.endpointKey,
        requestStartedAt: message.requestStartedAt
      });
      if (snapshot.meters.length === 0 && !(platformId === "muse" && snapshot.errorCode === "UNAUTHORIZED")) {
        return;
      }
      void applySnapshot(snapshot).catch((error) => {
        debugLog("failed to cache intercepted usage", error);
      });
      if (platformId === "muse") void updateFailureState(platformId, snapshot, widget).catch((error) => debugLog("failed to update Muse retry state", error));
    });
    const stopEstimator = installSendEstimator(platformId, (snapshot) => {
      if (platformId !== "chatgpt" && platformId !== "muse" && (!currentSnapshot || currentSnapshot.meters.length === 0)) {
        currentSnapshot = snapshot;
        widget.setSnapshot(snapshot);
      }
      window.clearTimeout(pendingEstimatorRefresh);
      pendingEstimatorRefresh = window.setTimeout(() => {
        if (chatGptController) void chatGptController.refresh("operation");
        else void refreshUsage({ force: false });
      }, 1500);
    }, { recordCounts: platformId !== "chatgpt" && platformId !== "muse" });
    try {
      await injectMainWorld();
      await bridge.enableIntercept(platformId);
    } catch (error) {
      debugLog("main world bridge injection failed", error);
    }
    await refreshUsage({ force: false });
    const stopUsagePolling = platformId === "chatgpt" || platformId === "muse" ? startVisibleUsagePolling({
      // Successful Muse readings stay fresh for a minute. Check sooner so
      // startup/network failures can recover as soon as their backoff ends.
      intervalMs: platformId === "muse" ? MUSE_POLL_CHECK_MS : void 0,
      isVisible: () => document.visibilityState === "visible",
      onVisibilityChange: (callback) => {
        document.addEventListener("visibilitychange", callback);
        return () => document.removeEventListener("visibilitychange", callback);
      },
      setInterval: (callback, intervalMs) => window.setInterval(callback, intervalMs),
      clearInterval: (id) => window.clearInterval(id),
      refresh: () => {
        void refreshUsage({ force: false });
      }
    }) : null;
    window.addEventListener("pagehide", (event) => {
      if (event.persisted) return;
      stopEstimator();
      widget.destroy();
      stopUsagePolling?.();
      chatGptController?.destroy();
      bridge.destroy();
      window.clearTimeout(pendingEstimatorRefresh);
      chrome.storage.onChanged.removeListener(onStorageChanged);
    });
  }
  async function injectMainWorld() {
    const response = await new Promise(
      (resolve, reject) => {
        chrome.runtime.sendMessage(
          { type: "AI_USAGE_INJECT_MAIN_WORLD" },
          (value) => {
            const error = chrome.runtime.lastError;
            if (error) {
              reject(new Error(error.message));
              return;
            }
            resolve(value ?? { ok: false, error: "No injection response" });
          }
        );
      }
    );
    if (!response.ok) {
      throw new Error(response.error ?? "Injection failed");
    }
  }
  async function withEstimateFallback(platform2, snapshot) {
    if (platform2 === "muse") return snapshot;
    if (snapshot.meters.length > 0 && snapshot.status !== "error") {
      return snapshot;
    }
    const estimate = await getEstimateSnapshot(platform2);
    if (!estimate) {
      return snapshot;
    }
    return {
      ...estimate,
      status: snapshot.status === "error" ? "partial" : estimate.status,
      errorMessage: snapshot.errorMessage ?? estimate.errorMessage,
      updatedAt: Math.max(snapshot.updatedAt, estimate.updatedAt)
    };
  }
  async function updateFailureState(platform2, snapshot, widget, retryableEndpointFailure = false) {
    if (snapshot.status !== "error" && !retryableEndpointFailure) {
      await setFailureCount(platform2, 0);
      await setBackoffUntil(platform2, 0);
      widget.setBackoffUntil(0);
      return;
    }
    const failures = await getFailureCount(platform2);
    const nextFailures = failures + 1;
    const steps = platform2 === "muse" && snapshot.errorCode === "NETWORK_ERROR" ? MUSE_NETWORK_BACKOFF_STEPS_MS : FAILED_BACKOFF_STEPS_MS;
    const step = steps[Math.min(nextFailures - 1, steps.length - 1)];
    const backoffUntil = Date.now() + step;
    await setFailureCount(platform2, nextFailures);
    await setBackoffUntil(platform2, backoffUntil);
    widget.setBackoffUntil(backoffUntil);
  }
})();
