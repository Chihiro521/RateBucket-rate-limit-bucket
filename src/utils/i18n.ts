import type { UsageMeter } from "../platforms/types";
import { isChatGptPlanWindow } from "../platforms/presentation";
import { resolveResetMs } from "./time";

export type LanguageMode = "auto" | "zh-CN" | "en";
export type ResolvedLanguage = "zh-CN" | "en";

export const DEFAULT_LANGUAGE_MODE: LanguageMode = "auto";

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
} as const;

export type TextKey = keyof typeof ZH_TEXT;

const EN_TEXT: Record<TextKey, string> = {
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

const TEXT: Record<ResolvedLanguage, Record<TextKey, string>> = {
  "zh-CN": ZH_TEXT,
  en: EN_TEXT
};

const GPT_SECTION_LABELS: Record<
  ResolvedLanguage,
  Record<"subscription" | "plan" | "input" | "features" | "windows" | "codex" | "other", string>
> = {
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

const SOURCE_LABELS: Record<ResolvedLanguage, Record<string, string>> = {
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

const CONFIDENCE_LABELS: Record<ResolvedLanguage, Record<string, string>> = {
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

const STATUS_LABELS: Record<ResolvedLanguage, Record<string, string>> = {
  "zh-CN": {
    ok: "正常",
    partial: "部分可用",
    unknown: "未知",
    error: "错误"
  },
  en: {
    ok: "OK",
    partial: "Partial",
    unknown: "Unknown",
    error: "Error"
  }
};

const METER_LABELS_ZH: Record<string, string> = {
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

export function isLanguageMode(value: unknown): value is LanguageMode {
  return value === "auto" || value === "zh-CN" || value === "en";
}

export function languageModeFromValue(value: unknown): LanguageMode {
  return isLanguageMode(value) ? value : DEFAULT_LANGUAGE_MODE;
}

export function resolveLanguage(
  mode: LanguageMode,
  browserLanguages = browserLanguageCandidates()
): ResolvedLanguage {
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

export function t(
  language: ResolvedLanguage,
  key: TextKey,
  params: Record<string, string | number> = {}
): string {
  return TEXT[language][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] === undefined ? "" : String(params[name])
  );
}

export function formatAgeLocalized(
  language: ResolvedLanguage,
  timestamp: number,
  now = Date.now()
): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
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

export function formatResetLocalized(
  language: ResolvedLanguage,
  meter: UsageMeter,
  now = Date.now()
): string {
  const resetMs = resolveResetMs(meter, now);
  if (resetMs === null) {
    return "";
  }
  const seconds = Math.max(0, Math.floor((resetMs - now) / 1000));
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
      return language === "zh-CN"
        ? `${hours}小时 ${remainingMinutes}分钟`
        : `${hours}h ${remainingMinutes}m`;
    }
    return language === "zh-CN" ? `${hours}小时` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  if (remainingHours > 0) {
    return language === "zh-CN"
      ? `${days}天 ${remainingHours}小时`
      : `${days}d ${remainingHours}h`;
  }
  return language === "zh-CN" ? `${days}天` : `${days}d`;
}

export function formatImageRecoveryLocalized(language: ResolvedLanguage, meter: UsageMeter): string {
  const resetMs = resolveResetMs(meter);
  if (resetMs === null) return language === "zh-CN" ? "恢复时间未知" : "Recovery time unknown";
  const date = new Date(resetMs);
  const exact = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return language === "zh-CN" ? `${meter.imageLimit ? "预计恢复" : "恢复时间"} ${exact}`
    : `${meter.imageLimit ? "Estimated recovery" : "Recovers"} ${exact}`;
}

export function formatSubscriptionExpiryLocalized(
  language: ResolvedLanguage,
  meter: UsageMeter
): string {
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
  const verb =
    meter.requestKind === "renews"
      ? language === "zh-CN"
        ? "续费"
        : "Renews"
      : language === "zh-CN"
        ? "到期"
        : "Expires";
  return `${verb} ${exact}`;
}

export function planPercent(remaining: number): string {
  // Keep a fractional balance distinct from a fully depleted or untouched window.
  if (remaining > 0 && remaining < 0.1) return "<0.1";
  if (remaining < 100 && remaining > 99.9) return ">99.9";
  return String(Math.round(remaining * 10) / 10);
}

export function displayPercent(meter: UsageMeter, value: number): string {
  const rounded = Math.round(value);
  return isChatGptPlanWindow(meter) || rounded === 0 || rounded === 100 ? planPercent(value) : String(rounded);
}

export function formatPlanChipLocalized(language: ResolvedLanguage, meter: UsageMeter): string {
  const prefix = meter.windowSeconds === 18_000 ? "5h"
    : meter.windowSeconds === 604_800 ? (language === "zh-CN" ? "周" : "Wk")
    : meter.key === "wham:primary_window" ? (language === "zh-CN" ? "主" : "1")
    : (language === "zh-CN" ? "次" : "2");
  return `${prefix} ${typeof meter.remainingPercent === "number" ? planPercent(meter.remainingPercent) + "%" : "?"}`;
}

export function formatMeterValueLocalized(
  language: ResolvedLanguage,
  meter: UsageMeter
): string {
  if (meter.rawKind === "chatgpt.image_recovery") return language === "zh-CN" ? "待确认恢复" : "Recovery unconfirmed";
  if (meter.key === "limits_progress:image_gen" && meter.quotaState === "blocked") {
    return language === "zh-CN" ? "已达到上限" : "Limit reached";
  }
  if (meter.quotaState === "blocked") return language === "zh-CN" ? "已达上限" : "Limit reached";
  if (meter.key === "limits_progress:image_gen") return t(language, "meter.unknown");
  if (meter.rawKind === "muse.unlimited") return language === "zh-CN" ? "无限" : "Unlimited";
  if (meter.displayValue?.trim()) return meter.displayValue;
  if (meter.unit === "bytes") {
    const gib = (n: number): string => (n / 1073741824).toLocaleString(language, { maximumFractionDigits: 2 });
    return typeof meter.remaining === "number" ? (language === "zh-CN" ? "剩余 " : "Remaining ") + gib(meter.remaining) + " GiB" : t(language, "meter.unknown");
  }
  if (meter.label === "Credits (unlimited)") return language === "zh-CN" ? "无限" : "Unlimited";
  if (meter.rawKind === "credits" && typeof meter.remaining === "number") {
    return t(language, "meter.remaining", { remaining: formatCreditAmount(language, meter.remaining) });
  }
  if (meter.rawKind === "chatgpt.member_limit") {
    const amount = (value: number) => formatCreditAmount(language, value);
    const unit = meter.unit === "usd" ? "USD" : language === "zh-CN" ? "积分" : "credits";
    if (typeof meter.remaining === "number") {
      const total = typeof meter.total === "number" ? ` / ${amount(meter.total)}` : "";
      return t(language, "meter.remaining", { remaining: `${amount(meter.remaining)}${total} ${unit}` });
    }
    if (typeof meter.remainingPercent === "number") {
      return t(language, "meter.remainingPercent", { percent: planPercent(meter.remainingPercent) });
    }
    if (typeof meter.total === "number") return `${amount(meter.total)} ${unit}`;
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

function formatCreditAmount(language: ResolvedLanguage, amount: number): string {
  return amount.toLocaleString(language, { maximumFractionDigits: 8 });
}

function formatSubscriptionRemainingLocalized(
  language: ResolvedLanguage,
  meter: UsageMeter,
  now = Date.now()
): string {
  if (meter.workspace?.plan === "Free") return language === "zh-CN" ? "免费版" : "Free";
  const resetMs = resolveResetMs(meter, now);
  if (resetMs === null) {
    return t(language, "meter.unknown");
  }
  const seconds = Math.max(0, Math.floor((resetMs - now) / 1000));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  const renews = meter.requestKind === "renews";
  if (meter.workspace && resetMs <= now) {
    if (renews) return language === "zh-CN" ? "待确认续费" : "Renewal pending";
    return language === "zh-CN" ? "已到期" : "Expired";
  }
  if (language === "zh-CN") {
    const prefix = meter.workspace ? (renews ? "距续费" : "距到期") : "剩余";
    if (days > 0) {
      return `${prefix} ${days}天 ${hours}小时 ${minutes}分钟 ${remainingSeconds}秒`;
    }
    if (hours > 0) {
      return `${prefix} ${hours}小时 ${minutes}分钟 ${remainingSeconds}秒`;
    }
    return minutes > 0 ? `${prefix} ${minutes}分钟 ${remainingSeconds}秒` : `${prefix} ${remainingSeconds}秒`;
  }
  const duration = [days > 0 && `${days}d`, seconds >= 3600 && `${hours}h`,
    seconds >= 60 && `${minutes}m`, `${remainingSeconds}s`].filter(Boolean).join(" ");
  if (!meter.workspace) return `${duration} left`;
  return renews ? `Renews in ${duration}` : `Expires in ${duration}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatMeterLabelLocalized(
  language: ResolvedLanguage,
  meter: UsageMeter
): string {
  if (isChatGptPlanWindow(meter)) {
    if (meter.windowSeconds === 18_000) return language === "zh-CN" ? "5 小时窗口" : "5-hour window";
    if (meter.windowSeconds === 604_800) return language === "zh-CN" ? "每周窗口" : "Weekly window";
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
  return meter.label
    .replace(/\bquery limit\b/gi, "查询额度")
    .replace(/\btoken limit\b/gi, "token 额度")
    .replace(/\bLow \/ Fast \/ Normal\b/g, "低 / 快速 / 普通")
    .replace(/\bHigh \/ Thinking \/ Expert\b/g, "高 / 思考 / 专家")
    .replace(/\bCodex usage\b/gi, "Codex 用量")
    .replace(/\bPrimary window\b/gi, "主窗口")
    .replace(/\bSecondary window\b/gi, "次窗口")
    .replace(/\b5-hour window\b/gi, "5 小时窗口")
    .replace(/\bWeekly window\b/gi, "每周窗口")
    .replace(/\b5[- ]?hour\b/gi, "5 小时")
    .replace(/\bweekly\b/gi, "每周")
    .replace(/\busage limit\b/gi, "使用限额")
    .replace(/\brate limit\b/gi, "使用限额");
}

export function formatGptSectionLabelLocalized(
  language: ResolvedLanguage,
  section: keyof typeof GPT_SECTION_LABELS.en
): string {
  return GPT_SECTION_LABELS[language][section];
}

export function formatSourceLabelLocalized(
  language: ResolvedLanguage,
  source: string
): string {
  return SOURCE_LABELS[language][source] ?? source;
}

export function formatConfidenceLabelLocalized(
  language: ResolvedLanguage,
  confidence: string
): string {
  return CONFIDENCE_LABELS[language][confidence] ?? confidence;
}

export function formatStatusLabelLocalized(
  language: ResolvedLanguage,
  status: string
): string {
  return STATUS_LABELS[language][status] ?? status;
}

function browserLanguageCandidates(): string[] {
  if (typeof navigator === "undefined") {
    return [];
  }
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return [...navigator.languages];
  }
  return navigator.language ? [navigator.language] : [];
}
