import type { PlatformId, UsageMeter } from "../platforms/types";
import { isChatGptPlanWindow, meterProgress } from "../platforms/presentation";
import type { PanelLayout } from "../storage/panelLayout";
import { formatGptSectionLabelLocalized, formatMeterLabelLocalized, formatPlanChipLocalized, t, type ResolvedLanguage } from "../utils/i18n";
import { alertLabel, compactSubscription, readingBadge, readingTime, readingValue } from "./readingText";
import { meterAlert, rowId, type UsageGroup } from "./usageView";
import { actionButton, cardCorners, decorativeAsset, el, icon, node, textEl } from "./widgetParts";

type CardContext = {
  platform: PlatformId;
  lang: ResolvedLanguage;
  layout: PanelLayout;
  previousKeys: ReadonlySet<string>;
  peekGroup?: string;
  target?: string;
  subscriptionPlan?: string;
  subscriptionsExpanded: boolean;
};

function timedText(kind: string, meter: UsageMeter, value: string, className = ""): HTMLElement {
  const element = textEl("span", className, value);
  element.dataset.time = kind;
  element.dataset.meterKey = meter.key;
  return element;
}

function meterTop(meter: UsageMeter, lang: ResolvedLanguage): HTMLElement {
  const top = el("span", "meter-top");
  if (meter.rawKind === "muse.topup") top.classList.add("meter-top-detail");
  if (meter.rawKind === "chatgpt.member_limit" || meter.rawKind === "credits") top.classList.add("credit-row");
  const label = textEl("span", "meter-label", formatMeterLabelLocalized(lang, meter));
  const value = readingValue(lang, meter);
  top.append(label, meter.rawKind === "chatgpt.subscription"
    ? timedText("subscription", meter, value, "meter-value") : textEl("span", "meter-value", value));
  return top;
}

function meterIdentity(element: HTMLElement, meter: UsageMeter, ctx: CardContext): void {
  element.dataset.nodeKey = "meter:" + rowId(meter);
  element.dataset.meter = meter.key;
  if (meterAlert(meter)) element.classList.add("plan-low");
  if (ctx.target === meter.key) element.classList.add("alert-target");
  if (meter.workspace || meter.rawKind === "chatgpt.subscription") element.classList.add("subscription-row");
}

const productOrder = [5, 4, 1, 2];
function productIndex(meter: UsageMeter): number {
  const index = productOrder.indexOf(Number(meter.rawKind?.split(":").at(-1)));
  return index < 0 ? productOrder.length : index;
}

function contributionChart(products: UsageMeter[], bar: HTMLElement, progress: number, lang: ResolvedLanguage): HTMLElement {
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
      const segment = el("span", "grok-stack-segment");
      segment.style.width = width + "%";
      segment.style.background = color;
      segment.title = label + " " + value;
      stack.append(segment);
    }
    const dot = el("span", "grok-contribution-dot");
    dot.style.background = color;
    details.append(node("span", "grok-contribution", [dot,
      textEl("span", "grok-contribution-label", label), textEl("span", "grok-contribution-value", value)]));
  }
  if (!stack.childElementCount) {
    const segment = el("span", "grok-stack-segment");
    segment.style.width = progress + "%";
    segment.style.background = colors[0];
    stack.append(segment);
  }
  bar.append(stack);
  return details;
}

function meterDetail(meter: UsageMeter, ctx: CardContext, products?: UsageMeter[]): HTMLElement {
  const detail = el("div", "meter-detail");
  detail.dataset.nodeKey = "detail";
  const progress = meterProgress(meter);
  if (progress !== null) {
    const bar = el("div", "bar");
    bar.style.setProperty("--meter-progress", progress + "%");
    bar.setAttribute("aria-hidden", "true");
    detail.append(bar);
    if (products) {
      bar.classList.add("grok-stack-bar");
      const chart = contributionChart(products, bar, progress, ctx.lang);
      if (products.length) detail.append(chart);
    } else {
      const fill = el("div", "bar-fill");
      if (meter.remainingPercent != null) fill.classList.add("remaining-fill");
      fill.style.width = progress + "%";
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

function workspaceInfo(meter: UsageMeter, index: number, multiple: boolean, lang: ResolvedLanguage): HTMLElement {
  const info = el("div", "workspace-info");
  const name = meter.workspace?.kind === "personal" ? t(lang, "gpt.personal")
    : meter.workspace?.name || t(lang, "gpt.workspace") + (multiple ? " " + (index + 1) : "");
  const title = textEl("span", "workspace-name", name);
  title.title = name;
  title.dir = "auto";
  info.append(title);
  if (multiple && !index) info.append(textEl("span", "workspace-current", t(lang, "gpt.current")));
  return info;
}

function groupLabel(group: UsageGroup, lang: ResolvedLanguage): string {
  switch (group.id) {
    case "plan": case "subscription": case "other": return formatGptSectionLabelLocalized(lang, group.id);
    case "additional": return formatGptSectionLabelLocalized(lang, "windows");
    default: return formatMeterLabelLocalized(lang, group.meters[0]);
  }
}

function flag(parent: HTMLElement, meter: UsageMeter, ctx: CardContext): void {
  const label = alertLabel(ctx.lang, meter);
  if (label) parent.append(textEl("span", "reading-flag", label));
  if (ctx.previousKeys.has(meter.key)) {
    parent.append(textEl("span", "reading-flag previous-value", t(ctx.lang, "quick.previous")));
  }
}

function describeReading(toggle: HTMLButtonElement, group: string, reading: HTMLElement): void {
  // The accessible name describes the action. Keep the value readable as it changes.
  reading.id = "summary-" + encodeURIComponent(group);
  toggle.setAttribute("aria-describedby", reading.id);
}

function groupBody(group: UsageGroup, ctx: CardContext): HTMLElement {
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
    flag(top.querySelector<HTMLElement>(".meter-label")!, meter, ctx);
    row.append(top, meterDetail(meter, ctx));
    body.append(row);
  }
  const plan = group.meters[0].chatGptPlan ?? ctx.subscriptionPlan;
  if (group.id === "plan" && plan && /^(Plus|Pro|Business)\b/.test(plan)) {
    body.append(textEl("div", "plan-note", t(lang, "gpt.sharedUsage")));
  }
  return body;
}

export function meterCard(group: UsageGroup, ctx: CardContext): HTMLElement {
  const { id, meters, contributions } = group;
  const { lang, layout } = ctx;
  const first = meters[0];
  const pinned = layout.pinned.includes(id);
  const folded = layout.collapsed.includes(id) && ctx.peekGroup !== id;
  const grouped = id === "plan" || id === "subscription" && first.workspace?.kind === "workspace" ||
    meters.length > 1 || id === "additional" || id === "other";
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
      const value = top.querySelector<HTMLElement>(".meter-value")!;
      value.dataset.time = "short-subscription";
      value.textContent = compactSubscription(lang, first);
    }
    flag(top.querySelector<HTMLElement>(".meter-label")!, first, ctx);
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
      const summary = id === "subscription" ? timedText("short-subscription", important, compactSubscription(lang, important), "summary")
        : textEl("span", "summary", value);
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
