import type { PlatformId, UsageMeter, UsageSnapshot } from "../platforms/types";
import { isChatGptPlanWindow, STALE_METER_MS } from "../platforms/presentation";
import { MERGED_METER_TTL_MS } from "../platforms/merge";
import { resolveResetMs } from "../utils/time";
import {
  DEFAULT_LANGUAGE_MODE, formatAgeLocalized, formatMeterLabelLocalized, languageModeFromValue, resolveLanguage, t,
  type LanguageMode, type TextKey
} from "../utils/i18n";
import { layoutKey, PanelLayouts, type LayoutStore } from "../storage/panelLayout";
import { reconcileChildren } from "./reconcileDom";
import { chipBox, dragBox, nearestDock, noteBox, panelBox, type ChipSize, type Dock } from "./widgetPosition";
import { groupId, meterAlert, orderGroups, peekMeters, usageView, waitingForUpdate, type UsageView } from "./usageView";
import { chipValue, compactSubscription, readingBadge, readingTime, readingValue, shortName } from "./readingText";
import { meterCard } from "./meterCards";
import { actionButton, decorativeAsset, el, icon, node, panelCorners, platformTitleAsset, textEl, titleNode, vineDivider } from "./widgetParts";
import { WIDGET_CSS } from "./styles";
import { Companion } from "./mascot/companion";
import type { Observation } from "./mascot/quota";
import { COMPANION_CSS } from "./mascot/companionStyles";
import { memoryCompanionStore, type CompanionStore } from "../storage/companion";

type WidgetHandlers = {
  onLanguageModeSave?: (mode: LanguageMode) => void;
  layoutStore?: LayoutStore;
  companionStore?: CompanionStore;
};

const PLATFORM_LABEL: Record<PlatformId, string> = {
  grok: "Grok", claude: "Claude", chatgpt: "GPT", kimi: "Kimi", gemini: "Gemini", perplexity: "Perplexity", muse: "Muse"
};

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
const chipSelector = ".collapsed,.gpt-restore-chip";
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const setMember = (list: string[], key: string, active: boolean) => active
  ? [...new Set([...list, key])] : list.filter((item) => item !== key);

export class UsageWidget {
  private readonly host = document.createElement("div");
  private readonly shadow = this.host.attachShadow({ mode: "open" });
  private readonly root = document.createElement("div");
  private readonly layouts: PanelLayouts;
  private readonly companion: Companion;
  private expanded = false;
  private dock: Dock = { edge: "right", offset: 96 };
  private chip: ChipSize = { width: 183, height: 44, head: 100, feet: 22 };
  private loading = false;
  private settingsOpen = false;
  private subscriptionsExpanded = false;
  private alertTarget?: string;
  private nextFocus?: string;
  private resetScroll = false;
  private reorder = false;
  private renderFrame = 0;
  private destroyed = false;
  private snapshot: UsageSnapshot | null = null;
  private previousKeys = new Set<string>();
  private view: UsageView;
  private nextExpiry = Infinity;
  private backoffUntil = 0;
  private languageMode: LanguageMode = DEFAULT_LANGUAGE_MODE;
  private resolvedLanguage = resolveLanguage(DEFAULT_LANGUAGE_MODE);
  private readonly timerId: number;
  private readonly mountWatchId: number;
  private readonly observer?: ResizeObserver;
  private noteOpen = false;
  private noteTimer = 0;
  private overChip = false;
  private overNote = false;
  private keyboardNote = false;
  private dismissed = false;
  private drag?: { x: number; y: number };
  private pressedPointer = false;
  private locate = false;

  constructor(
    private readonly platform: PlatformId,
    private readonly onRefresh: () => void,
    private readonly handlers: WidgetHandlers = {}
  ) {
    this.view = usageView(platform, null);
    this.host.id = "ai-usage-floating-monitor";
    this.host.dataset.platform = platform;
    const style = document.createElement("style");
    style.textContent = WIDGET_CSS + COMPANION_CSS;
    this.shadow.append(style, this.root);
    this.companion = new Companion(this.shadow, this.root, handlers.companionStore ?? memoryCompanionStore(), {
      dismissNote: () => this.hideNote(),
      render: focus => {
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
    this.layouts.select(layoutKey(platform));
    this.timerId = window.setInterval(() => this.tickTimes(), 1_000);
    this.mountWatchId = window.setInterval(() => this.ensureMounted(), 2_000);
    this.root.addEventListener("keydown", this.onKey);
    this.root.addEventListener("click", this.onAction);
    document.addEventListener("keydown", this.onPageKey);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("resize", this.position);
    if (typeof ResizeObserver !== "undefined") this.observer = new ResizeObserver(this.position);
  }

  mount(): void {
    this.ensureMounted();
    void this.companion.mount();
    this.observer?.observe(this.root);
    this.render();
  }

  destroy(): void {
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
    (this.shadow.activeElement as HTMLElement | null)?.blur();
    this.host.remove();
  }

  setSnapshot(snapshot: UsageSnapshot | null, previousKeys: readonly string[] = [], origin: Observation = "live"): void {
    if (this.destroyed || snapshot && snapshot.platform !== this.platform) return;
    if (!snapshot || snapshot.scopeKey !== this.snapshot?.scopeKey) {
      this.companion.resetScope();
      this.subscriptionsExpanded = false;
      this.alertTarget = undefined;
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

  private refreshView(): void {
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
          const expires = meter.observedAt + (reset ? 86_400_000 : MERGED_METER_TTL_MS);
          if (expires > now) this.nextExpiry = Math.min(this.nextExpiry, expires);
        }
      }
    }
    if (!this.view.alerts.some((m) => m.key === this.alertTarget)) this.alertTarget = undefined;
  }

  setLoading(value: boolean): void {
    this.loading = value;
    this.render();
  }

  setBackoffUntil(value: number): void {
    this.backoffUntil = value;
    this.render();
  }

  setLanguageMode(value: LanguageMode): void {
    this.languageMode = value;
    this.resolvedLanguage = resolveLanguage(value);
    this.render();
  }

  private text(key: TextKey, params?: Record<string, string | number>): string {
    return t(this.resolvedLanguage, key, params);
  }

  private get animate(): boolean {
    return this.layouts.value.motion && !prefersReducedMotion() && document.visibilityState !== "hidden";
  }

  private render(): void {
    if (this.destroyed || this.renderFrame) return;
    this.renderFrame = requestAnimationFrame(() => {
      this.renderFrame = 0;
      if (!this.destroyed) this.renderNow();
    });
  }

  private readonly onVisibility = (): void => {
    this.companion.visibility();
    if (document.visibilityState === "hidden") {
      this.hideNote();
      for (const animation of this.root.getAnimations?.({ subtree: true }) ?? []) animation.cancel();
    } else {
      this.tickTimes();
      this.position();
    }
  };

  private tickTimes(): void {
    if (document.visibilityState === "hidden") return;
    this.companion.tick();
    const now = Date.now();
    if (now >= this.nextExpiry || this.backoffUntil > 0 && this.backoffUntil <= now) {
      if (this.backoffUntil <= now) this.backoffUntil = 0;
      this.refreshView();
      this.render();
    }
    if (!this.noteOpen && !this.expanded) return;
    for (const item of this.root.querySelectorAll<HTMLElement>("[data-time]")) {
      const meter = this.view.byKey.get(item.dataset.meterKey ?? "");
      let value = item.textContent ?? "";
      switch (item.dataset.time) {
        case "updated": if (this.snapshot) value = this.text("meta.updatedAt", { age: formatAgeLocalized(this.resolvedLanguage, this.snapshot.updatedAt) }); break;
        case "checked": if (this.snapshot?.checkedAt) value = this.text("meta.checkedAt", { age: formatAgeLocalized(this.resolvedLanguage, this.snapshot.checkedAt) }); break;
        case "backoff": value = this.text("meta.waitSeconds", { seconds: Math.max(0, Math.ceil((this.backoffUntil - now) / 1000)) }); break;
        case "reset": if (meter) value = readingTime(this.platform, this.resolvedLanguage, meter); break;
        case "badge": if (meter) value = readingBadge(this.platform, this.resolvedLanguage, meter); break;
        case "subscription": if (meter) value = readingValue(this.resolvedLanguage, meter); break;
        case "short-subscription": if (meter) value = compactSubscription(this.resolvedLanguage, meter); break;
      }
      if (item.textContent !== value) item.textContent = value;
    }
  }

  private ensureMounted(): void {
    if (!this.destroyed && !this.host.isConnected) document.documentElement.append(this.host);
  }

  private readonly position = (): void => {
    if (this.destroyed || !this.host.isConnected) return;
    const size = viewport();
    const button = this.root.querySelector<HTMLElement>(chipSelector);
    if (button) {
      const mascot = button.querySelector<HTMLElement>(".capsule-mascot");
      const height = button.offsetHeight || 44;
      const artHeight = mascot?.offsetHeight || (size.width <= 480 ? 154 : 166);
      const feet = size.width <= 480 ? 20 : 22;
      this.chip = { width: button.offsetWidth || 183, height, head: Math.max(0, artHeight - height - feet), feet };
    }
    const anchor = this.drag ? dragBox(this.drag.x, this.drag.y, this.chip, size) : chipBox(this.dock, this.chip, size);
    const panel = this.root.querySelector<HTMLElement>(".panel,.gpt-panel");
    const box = panel ? panelBox(this.dock, anchor, { width: panel.offsetWidth, height: panel.offsetHeight }, size) : anchor;
    this.host.style.left = Math.round(box.x) + "px";
    this.host.style.top = Math.round(box.y) + "px";
    this.root.dataset.edge = this.dock.edge;
    const note = this.root.querySelector<HTMLElement>(".quick-note");
    if (note) {
      const inner = note.querySelector<HTMLElement>(".quick-inner")!;
      const target = noteBox(anchor, this.chip, { width: note.offsetWidth, height: inner.scrollHeight + 2 }, size);
      note.dataset.side = target.side;
      note.style.left = Math.round(target.x - anchor.x) + "px";
      note.style.top = Math.round(target.y - anchor.y) + "px";
      note.style.setProperty("--tail", Math.round(target.tail) + "px");
      inner.style.maxHeight = Math.max(0, target.maxHeight - 2) + "px";
    }
    const settings = this.root.querySelector<HTMLElement>(".settings-popover");
    if (settings) {
      const x = Math.min(size.width - settings.offsetWidth - 8, box.x + box.width - settings.offsetWidth);
      const y = Math.min(size.height - settings.offsetHeight - 8, box.y);
      settings.style.left = Math.max(8, x) + "px";
      settings.style.top = Math.max(8, y) + "px";
    }
    this.companion.position(box, size, {
      settings: this.settingsOpen, note: this.noteOpen, dragging: !!this.drag, lang: this.resolvedLanguage
    });
  };

  private renderNow(): void {
    this.ensureMounted();
    const focused = document.activeElement === this.host ? this.shadow.activeElement as HTMLElement | null : null;
    const content = this.root.querySelector<HTMLElement>(".content");
    const scroll = this.resetScroll ? 0 : content?.scrollTop ?? 0;
    const animate = this.animate;
    const order = new Map<HTMLElement, number>();
    if (animate && this.reorder) {
      for (const card of this.root.querySelectorAll<HTMLElement>(".meter-section")) order.set(card, card.getBoundingClientRect().top);
    }
    const values = new Map<HTMLElement, string>();
    if (!this.resetScroll && animate) {
      for (const value of this.root.querySelectorAll<HTMLElement>(".meter-value:not([data-time]),.primary > span")) {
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
    const liveContent = this.root.querySelector<HTMLElement>(".content");
    if (liveContent && liveContent.scrollTop !== scroll) liveContent.scrollTop = scroll;
    if (this.nextFocus) {
      const target = this.root.querySelector<HTMLElement>(this.nextFocus);
      target?.focus({ preventScroll: true });
      // On a short screen the user scrolls down to choose a moment. Bring
      // both the character and the answer back into view within the journal.
      const journal = target?.closest<HTMLElement>(".friend-journal .settings-content");
      const stage = journal?.querySelector<HTMLElement>(".friend-stage-slot");
      if (journal && stage && target) {
        const top = journal.getBoundingClientRect().top;
        const start = stage.getBoundingClientRect().top - top - 6;
        const end = target.getBoundingClientRect().bottom - top + 6 - journal.clientHeight;
        journal.scrollTop += Math.max(end, Math.min(0, start));
      }
    } else if (focused && !this.shadow.activeElement) {
      if (focused.isConnected && !focused.closest("[inert]")) {
        focused.focus({ preventScroll: true });
      } else if (this.expanded) {
        // A refreshed result can remove the focused alert or a whole group.
        this.root.querySelector<HTMLElement>(this.settingsOpen ? ".settings-input" : '[data-action="refresh"]')
          ?.focus({ preventScroll: true });
      }
    }
    if (this.locate || this.reorder) {
      const target = this.locate ? this.root.querySelector<HTMLElement>(".alert-target") : focused?.closest<HTMLElement>(".meter-section");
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
    this.nextFocus = undefined;
    this.resetScroll = this.reorder = this.locate = false;
  }

  private cancelNoteTimer(): void {
    window.clearTimeout(this.noteTimer);
    document.removeEventListener("pointermove", this.crossNoteGap, true);
  }

  private showNote(): void {
    this.cancelNoteTimer();
    if (this.destroyed || this.dismissed || this.expanded || this.pressedPointer) return;
    if (!this.keyboardNote && (!this.overChip || !this.layouts.value.hover)) return;
    this.noteOpen = true;
    this.companion.glance();
    this.render();
  }

  private hideNote(): void {
    this.cancelNoteTimer();
    this.overNote = false;
    this.keyboardNote = false;
    if (!this.noteOpen) return;
    this.noteOpen = false;
    this.render();
  }

  // Let the pointer cross the gap without putting an invisible click target
  // over the site. A vertically placed note can be a full mascot-height away.
  private readonly crossNoteGap = (event: PointerEvent): void => {
    const chip = this.root.querySelector<HTMLElement>(chipSelector)?.getBoundingClientRect();
    const note = this.root.querySelector<HTMLElement>(".quick-note")?.getBoundingClientRect();
    if (!chip || !note) return;
    const { clientX: x, clientY: y } = event;
    const inBounds = x >= Math.min(chip.left, note.left) && x <= Math.max(chip.right, note.right)
      && y >= Math.min(chip.top, note.top) && y <= Math.max(chip.bottom, note.bottom);
    if (inBounds) {
      window.clearTimeout(this.noteTimer);
      this.noteTimer = window.setTimeout(() => this.hideNote(), 320);
    }
  };

  private scheduleHide(): void {
    this.cancelNoteTimer();
    if (!this.noteOpen || this.keyboardNote || this.overChip || this.overNote) return;
    document.addEventListener("pointermove", this.crossNoteGap, true);
    this.noteTimer = window.setTimeout(() => this.hideNote(), 160);
  }

  openPanel(dock?: Dock): void {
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

  private installChipEvents(button: HTMLButtonElement): void {
    let pointer: number | undefined;
    let startX = 0;
    let startY = 0;
    let offsetX = 0;
    let offsetY = 0;
    let suppressUntil = 0;
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || this.pressedPointer) return;
      this.overChip = true;
      this.dismissed = false;
      this.cancelNoteTimer();
      if (!this.noteOpen && this.layouts.value.hover) this.noteTimer = window.setTimeout(() => this.showNote(), 200);
    });
    button.addEventListener("pointerleave", () => {
      this.overChip = false;
      this.scheduleHide();
    });
    button.addEventListener("focus", () => {
      if (this.pressedPointer || this.nextFocus === chipSelector) return;
      this.dismissed = false;
      this.keyboardNote = true;
      this.showNote();
    });
    button.addEventListener("blur", () => {
      this.keyboardNote = false;
      this.scheduleHide();
    });
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || pointer !== undefined) return;
      pointer = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      const box = button.getBoundingClientRect();
      offsetX = startX - box.left;
      offsetY = startY - box.top;
      this.pressedPointer = true;
      suppressUntil = 0;
      this.cancelNoteTimer();
      button.setPointerCapture?.(event.pointerId);
    });
    button.addEventListener("pointermove", (event) => {
      if (pointer !== event.pointerId) return;
      if (!this.drag && Math.hypot(event.clientX - startX, event.clientY - startY) < 4) return;
      // Keep the original grab point under the pointer until release.
      this.drag = { x: event.clientX - offsetX, y: event.clientY - offsetY };
      this.dismissed = true;
      this.hideNote();
      this.root.classList.add("dragging");
      this.position();
    });
    const open = (keyboard: boolean): void => {
      if (this.expanded) return;
      this.companion.opened();
      if (keyboard) this.nextFocus = '[data-action="settings"]';
      this.openPanel();
    };
    const finish = (event: PointerEvent): void => {
      if (pointer !== event.pointerId) return;
      pointer = undefined;
      if (this.drag || event.type !== "pointerup") {
        suppressUntil = Date.now() + 350;
        event.preventDefault();
        this.hideNote();
      } else if (event.pointerType === "touch") {
        // A tap immediately after a drag may have no synthesized click.
        // Activate on release and consume any subsequent compatibility click.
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
        this.drag = undefined;
        this.position();
        const after = chipBox(this.dock, this.chip, size);
        const dx = before.x - after.x;
        const dy = before.y - after.y;
        if (this.animate && Math.hypot(dx, dy) > 2) {
          button.animate?.([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], {
            duration: 160, easing: "ease-out"
          });
        }
      }
      this.pressedPointer = false;
      this.root.classList.remove("dragging");
      if (button.hasPointerCapture?.(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener("pointerup", finish);
    button.addEventListener("pointercancel", finish);
    button.addEventListener("lostpointercapture", finish);
    button.addEventListener("click", (event) => {
      if (event.detail > 0 && Date.now() < suppressUntil) {
        event.preventDefault();
        event.stopPropagation();
        suppressUntil = 0;
        return;
      }
      open(event.detail === 0);
    });
  }

  private closeSettings(): void {
    if (this.companion.visiting) {
      this.companion.handle("friend-back");
      return;
    }
    this.settingsOpen = false;
    this.nextFocus = '[data-action="settings"]';
    this.render();
  }

  private collapse(): void {
    this.companion.close();
    this.expanded = false;
    this.settingsOpen = false;
    this.alertTarget = undefined;
    this.nextFocus = chipSelector;
    this.dismissed = true;
    this.render();
  }

  private readonly onKey = (event: KeyboardEvent): void => {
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
      const controls = this.root.querySelectorAll<HTMLElement>('.settings-popover :is(button,select):not(:disabled,[tabindex="-1"])');
      const last = controls[controls.length - 1];
      const first = controls[0];
      if (event.shiftKey ? first === this.shadow.activeElement : last === this.shadow.activeElement) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  };

  private readonly onPageKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !this.noteOpen && !this.expanded) return;
    const focus = document.activeElement;
    if (focus && focus !== document.body && focus !== document.documentElement && focus !== this.host) return;
    this.onKey(event);
  };

  private readonly onAction = (event: MouseEvent): void => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-action]") : null;
    if (!button || button.disabled || button.closest("[inert]")) return;
    const { action, group } = button.dataset;
    if (action?.startsWith("friend-")) {
      this.companion.handle(action);
      return;
    }
    const layout = this.layouts.value;
    switch (action) {
      case "close": this.collapse(); return;
      case "settings":
        this.settingsOpen = true;
        this.nextFocus = ".settings-input";
        break;
      case "back": this.closeSettings(); return;
      case "refresh":
        if (!this.loading && this.backoffUntil <= Date.now()) {
          this.companion.glance(true);
          this.onRefresh();
        }
        return;
      case "workspaces": this.subscriptionsExpanded = !this.subscriptionsExpanded; break;
      case "pin": {
        if (!group) return;
        this.reorder = true;
        const pin = !layout.pinned.includes(group);
        this.layouts.edit((l) => ({ ...l, pinned: setMember(l.pinned, group, pin) }));
        break;
      }
      case "fold": {
        if (!group) return;
        const fold = button.getAttribute("aria-expanded") === "true";
        this.alertTarget = undefined;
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
      case "hover": this.layouts.edit((l) => ({ ...l, hover: !layout.hover })); break;
      case "motion": this.layouts.edit((l) => ({ ...l, motion: !layout.motion })); break;
      case "fold-others": {
        const primary = this.view.primary.map((m) => groupId(this.platform, m));
        const ids = this.view.groups.map((g) => g.id);
        this.alertTarget = undefined;
        this.layouts.edit((l) => ({
          ...l, collapsed: [...l.collapsed.filter((id) => !ids.includes(id)), ...ids.filter((id) => !primary.includes(id) && !l.pinned.includes(id))]
        }));
        break;
      }
      case "expand-all":
        this.alertTarget = undefined;
        this.layouts.edit((l) => ({ ...l, collapsed: [] }));
        break;
      case "reset-layout":
        this.alertTarget = undefined;
        this.resetScroll = true;
        this.subscriptionsExpanded = false;
        this.layouts.edit((l) => ({ ...l, pinned: [], collapsed: [] }));
        break;
      case "retry": this.layouts.retry(); break;
      default: return;
    }
    this.render();
  };

  private renderChip(): HTMLElement {
    const lang = this.resolvedLanguage;
    const gpt = this.platform === "chatgpt";
    const button = el("button", gpt ? "gpt-restore-chip" : "collapsed");
    button.dataset.nodeKey = "chip";
    button.dataset.action = "open";
    button.type = "button";
    const { primary } = this.view;
    const readings = el("span", "primary");
    const platform = textEl("span", "platform", PLATFORM_LABEL[this.platform]);
    const split = primary.length > 1;
    if (split || primary.some(isChatGptPlanWindow)) {
      button.classList.add("has-plan");
      platform.append(textEl("span", "plan-left", this.text(primary[0].remainingPercent == null ? "quick.used" : "gpt.left")));
    }
    for (const meter of primary) {
      const part = textEl("span", meterAlert(meter) ? "plan-low" : "", chipValue(lang, meter, split));
      if (waitingForUpdate(meter) || this.previousKeys.has(meter.key)) part.classList.add("pending");
      part.dataset.nodeKey = "chip:" + (isChatGptPlanWindow(meter) ? meter.windowSeconds ?? meter.key : meter.key);
      readings.append(part);
    }
    if (!primary.length) readings.textContent = this.loading ? "…" : this.text("quick.unknownChip");
    const summary = primary.map((meter) => [
      formatMeterLabelLocalized(lang, meter), readingValue(lang, meter),
      this.previousKeys.has(meter.key) && this.text("quick.previous"),
      waitingForUpdate(meter) && readingTime(this.platform, lang, meter)
    ].filter(Boolean).join(" "));
    const label = gpt ? this.text("action.restoreGptPanel") : this.text("action.openUsage", { platform: PLATFORM_LABEL[this.platform] });
    button.setAttribute("aria-label", [label, ...summary].join(" · "));
    button.setAttribute("aria-expanded", "false");
    if (this.noteOpen) button.setAttribute("aria-describedby", "usage-note");
    if (this.loading) button.setAttribute("aria-busy", "true");
    button.append(
      decorativeAsset("capsule-mascot.png", "capsule-mascot"),
      decorativeAsset(platformTitleAsset(this.platform), "chip-icon"),
      el("span", "status-dot status-" + (this.snapshot?.status ?? "unknown")),
      node("span", "collapsed-main", [platform, readings])
    );
    this.installChipEvents(button);
    return button;
  }

  private get queryIssue(): boolean {
    return !!this.snapshot?.errorMessage || this.snapshot?.status === "error" || this.snapshot?.source === "estimate";
  }

  private queryMessage(): string {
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

  private renderNote(): HTMLElement {
    const lang = this.resolvedLanguage;
    const note = el("aside", "quick-note");
    note.id = "usage-note";
    note.dataset.nodeKey = "quick";
    note.setAttribute("role", "tooltip");
    note.addEventListener("pointerenter", () => {
      this.overNote = true;
      this.cancelNoteTimer();
    });
    note.addEventListener("pointerleave", () => { this.overNote = false; this.scheduleHide(); });
    const inner = el("div", "quick-inner");
    const meters = peekMeters(this.view, this.layouts.value.pinned);
    const alert = meters.find((m) => meterAlert(m) === "empty") ?? meters.find((m) => meterAlert(m));
    const title = alert && isChatGptPlanWindow(alert)
      ? this.text(meterAlert(alert) === "empty" ? "quick.empty" : "quick.low", { label: shortName(lang, alert) })
      : this.text("quick.title", { platform: PLATFORM_LABEL[this.platform] });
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

  private renderPanel(): HTMLElement {
    const gpt = this.platform === "chatgpt";
    const panel = el("section", gpt ? "gpt-panel" : "panel");
    panel.dataset.nodeKey = "panel";
    const title = gpt ? this.text("gpt.title") : this.text("usage.title", { platform: PLATFORM_LABEL[this.platform] });
    panel.setAttribute("aria-label", title);
    const header = el("div", gpt ? "header gpt-header" : "header");
    header.append(titleNode(gpt ? "title gpt-title" : "title", title, platformTitleAsset(this.platform)));
    const right = el("div", "gpt-header-right");
    const count = this.view.alerts.length;
    if (count) {
      const label = this.text(count === 1 ? "quick.alertSingle" : "gpt.alertCount", { count });
      const jump = actionButton("alerts", label + " · " + this.text("action.nextAlert"), "gpt-alerts");
      jump.append(icon("alert"), textEl("span", "alert-label", label), textEl("span", "alert-count", String(count)));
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
      const models = [...this.view.byKey.values()].filter((m) => !!m.modelName)
        .map((m) => m.requestKind && m.requestKind !== "DEFAULT" ? m.modelName + " · " + m.requestKind : m.modelName);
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

  private renderMeta(): HTMLElement {
    const meta = el("div", "meta");
    const snapshot = this.snapshot;
    const updated = textEl("span", "", snapshot
      ? this.text("meta.updatedAt", { age: formatAgeLocalized(this.resolvedLanguage, snapshot.updatedAt) })
      : this.text("meta.neverUpdated"));
    updated.dataset.time = "updated";
    const status = el("span", "meta-item");
    const wait = this.backoffUntil - Date.now();
    if (this.loading) {
      status.textContent = this.text("quick.loading");
    } else if (wait > 0) {
      status.dataset.time = "backoff";
      status.textContent = this.text("meta.waitSeconds", { seconds: Math.ceil(wait / 1000) });
    } else if (snapshot?.checkedAt) {
      status.dataset.time = "checked";
      status.textContent = this.text("meta.checkedAt", { age: formatAgeLocalized(this.resolvedLanguage, snapshot.checkedAt) });
    } else if (snapshot?.cacheAgeMs !== undefined && snapshot.cacheAgeMs >= 1000) {
      status.textContent = this.text("meta.cacheSeconds", { seconds: Math.floor(snapshot.cacheAgeMs / 1000) });
    }
    meta.append(node("span", "meta-item", [decorativeAsset("leaf-small.png", "inline-icon"), updated]), status);
    return meta;
  }

  private warning(): HTMLElement {
    const banner = el("div", "layout-warning");
    banner.dataset.nodeKey = "layout-warning";
    banner.setAttribute("role", "status");
    const retry = actionButton("retry", this.text("action.retry"), "text-button");
    retry.textContent = this.text("action.retry");
    banner.append(textEl("span", "", this.text("settings.unsaved")), retry);
    return banner;
  }

  private renderContent(): HTMLElement {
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
    const target = this.alertTarget ? this.view.byKey.get(this.alertTarget) : undefined;
    const ctx = {
      platform: this.platform, lang: this.resolvedLanguage, layout, target: this.alertTarget,
      previousKeys: this.previousKeys,
      peekGroup: target && groupId(this.platform, target),
      subscriptionPlan: this.view.byKey.get("chatgpt:subscription")?.workspace?.plan,
      subscriptionsExpanded: this.subscriptionsExpanded
    };
    for (const group of orderGroups(this.view.groups, layout.pinned)) content.append(meterCard(group, ctx));
    return content;
  }

  private renderSettings(): HTMLElement {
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
    for (const [value, key] of [["auto", "language.auto"], ["zh-CN", "language.zhCN"], ["en", "language.en"]] as const) {
      const option = textEl("option", "", this.text(key));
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
    const scope = this.layouts.temporary ? this.text("settings.temporary") : this.platform === "chatgpt"
      ? this.text("settings.scopeGpt") : this.text("settings.scope", { platform: PLATFORM_LABEL[this.platform] });
    const layout = this.layouts.value;
    const names = this.view.groups.map((g) => g.id);
    const count = (keys: string[]) => keys.filter((id) => names.includes(id)).length;
    const group = el("div", "layout-box");
    group.append(
      node("div", "layout-heading", [icon("pin"), textEl("strong", "", this.text("settings.layout"))]),
      textEl("div", "settings-help", scope),
      textEl("div", "layout-count", this.text("settings.savedPins", { pins: count(layout.pinned), folds: count(layout.collapsed) })),
      textEl("div", "settings-help", this.text("settings.layoutHint"))
    );
    const buttons = el("div", "settings-actions");
    for (const [action, key] of [["fold-others", "settings.foldOthers"], ["expand-all", "settings.expandAll"], ["reset-layout", "settings.reset"]] as const) {
      const button = actionButton(action, this.text(key), action === "reset-layout" ? "text-button" : "settings-button");
      button.textContent = this.text(key);
      buttons.append(button);
    }
    group.append(buttons);
    content.append(group);
    for (const [key, caption] of [["hover", "settings.hover"], ["motion", "settings.motion"]] as const) {
      const button = actionButton(key, this.text(caption), "settings-line toggle-option");
      button.setAttribute("role", "switch");
      button.setAttribute("aria-checked", String(layout[key]));
      button.append(textEl("span", "settings-label", this.text(caption)), el("span", "toggle-track"));
      content.append(button);
    }
    if (this.layouts.failed) content.append(this.warning());
    panel.append(content);
    return panel;
  }
}
