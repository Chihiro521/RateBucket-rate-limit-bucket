import type { UsageSnapshot } from "../../platforms/types";
import {
  chatInterval, companionState, milestones, type CompanionCommand, type CompanionResult,
  type CompanionState, type CompanionStore, type Reward
} from "../../storage/companion";
import type { ResolvedLanguage } from "../../utils/i18n";
import type { UsageView } from "../usageView";
import { el } from "../widgetParts";
import type { Box, Size } from "../widgetPosition";
import { CompanionActor } from "./actor";
import { routines } from "./activity";
import { phrase, unlockText, type Word } from "./companionText";
import { companionJournal, companionSettings, type Room } from "./companionUI";
import type { Action } from "./motion";
import { fullPlacement, panelPlacement, type Placement } from "./panelMotion";
import { describeQuota, QuotaTracker, type Notice, type Observation } from "./quota";
import { answer, startStory } from "./stories";

type Context = { settings: boolean; note: boolean; dragging: boolean; lang: ResolvedLanguage };
type Callbacks = { render: (focus?: string) => void; visit: () => void; dismissNote: () => void };

const sayOnTouch: Partial<Record<Action, Word>> = {
  pat: "patSay", hat: "hatSay", bunny: "bunnySay", swing: "shoeSay", puff: "puffSay", giggle: "smileSay"
};

// Unscaled coordinates stay stable during the panel's entrance.
function relativeBox(item: HTMLElement, host: Element): Box {
  let x = 0, y = 0;
  for (let e: HTMLElement | null = item; e && e !== host; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { x, y, width: item.offsetWidth, height: item.offsetHeight };
}

export class Companion {
  private readonly actor: CompanionActor;
  private readonly voice = el("div", "friend-bubble");
  private readonly quota = new QuotaTracker();
  private readonly media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  private state = companionState();
  private place?: Placement;
  private context: Context = { settings: false, note: false, dragging: false, lang: "zh-CN" };
  private room?: Room;
  private nextAction?: Action;
  private invitation?: Reward;
  private voiceTimer = 0;
  private voicePriority = 0;
  private chatTime = 0;
  private lastTick = Date.now();
  private chatIndex = 0;
  private noteIndex = 0;
  private dead = false;
  private failed = false;
  private sequence = 0;
  private pending = new Map<string, Notice>();
  private previous = new Set<string>();
  private noticeTimer = 0;
  private unlockTimer = 0;
  private recent?: Reward;
  private readonly unsubscribe: () => void;
  private lastView?: UsageView;

  constructor(
    private readonly shadow: ShadowRoot, private readonly root: HTMLElement,
    private readonly store: CompanionStore, private readonly callbacks: Callbacks
  ) {
    this.voice.hidden = true;
    this.voice.setAttribute("role", "status");
    this.actor = new CompanionActor({
      gesture: action => this.gesture(action),
      answer: () => this.respond(),
      finished: () => this.finishStory(),
      ready: () => this.callbacks.render(),
      available: () => !this.busy && this.voice.hidden
    });
    this.shadow.append(this.actor.stage, this.voice);
    this.unsubscribe = store.listen(s => this.apply(s));
    this.media?.addEventListener?.("change", this.redraw);
    void this.send({ type: "read" });
  }

  mount(): void { void this.actor.load(); }

  get visiting(): boolean { return !!this.room; }

  private get busy(): boolean {
    return this.context.settings || this.context.note || this.context.dragging || this.actor.busy;
  }

  private get foreground(): boolean {
    return !this.dead && document.visibilityState !== "hidden" && document.hasFocus();
  }

  private readonly redraw = (): void => this.callbacks.render();

  private apply(state: CompanionState): void {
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

  private async send(cmd: CompanionCommand): Promise<CompanionResult | undefined> {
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
            this.recent = undefined;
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

  opened(): void {
    this.context.note = false;
    if (document.visibilityState !== "hidden") void this.send({ type: "earn", event: "open" });
  }

  private gesture(action: Action): void {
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

  watch(snapshot: UsageSnapshot | null, view: UsageView, previous: Set<string>, origin: Observation): void {
    this.lastView = view;
    this.previous = previous;
    const changes = this.quota.accept(snapshot, view, previous, origin);
    if (!changes.length || !this.foreground || this.context.settings || this.context.note || this.context.dragging) return;
    for (const change of changes) this.pending.set(change.id, change);
    if (!this.noticeTimer) this.noticeTimer = window.setTimeout(() => void this.flush(), 115);
  }

  private latest(changes: Notice[]): Notice[] {
    return changes.map(c => this.quota.latest(c))
      .filter((c): c is Notice => !!c && !this.previous.has(c.meter.key));
  }

  // Adjacent responses (e.g. weekly and 5-hour windows) share one sentence.
  // Don't let an old receipt take over after an identity or visibility change.
  private async flush(): Promise<void> {
    this.noticeTimer = 0;
    const serial = this.sequence;
    const changes = this.latest(Array.from(this.pending.values())).slice(0, 64);
    this.pending.clear();
    if (!changes.length || !this.foreground || this.context.settings || this.context.note || this.context.dragging) return;
    const result = await this.send({ type: "quota", changes: changes.map(({ id, at, previousAt, level }) =>
      ({ id, at, previousAt, level })) });
    if (!result?.accepted?.length || serial !== this.sequence || !this.foreground || !this.lastView) return;
    const fresh = this.latest(changes.filter(c => result.accepted!.includes(c.id)));
    this.notify(fresh, this.lastView);
  }

  private notify(changes: Notice[], view: UsageView): void {
    const feedback = describeQuota(changes, view, this.context.lang, this.previous);
    if (!feedback || this.context.settings || this.context.dragging || this.context.note) return;
    if (!this.actor.busy) this.actor.play(feedback.action);
    if (this.state.speech) this.speak(feedback.text, 2, 4200);
  }

  private cancelNotices(): void {
    this.sequence++;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = 0;
    this.pending.clear();
  }

  resetScope(): void {
    this.cancelNotices();
    this.quota.reset();
    this.clearVoice();
    this.lastView = undefined;
  }

  glance(loading = false): void {
    if (!this.busy && !this.voicePriority && !this.room) this.actor.play(loading ? "read" : "watch");
  }

  tick(): void {
    const now = Date.now();
    const dt = Math.max(0, Math.min(now - this.lastTick, 1500));
    this.lastTick = now;
    if (!this.foreground || this.busy || !this.state.speech || this.voicePriority || this.state.activity === "quiet") return;
    this.chatTime += dt;
    const interval = chatInterval(this.state.activity);
    const greeting = this.state.activity === "lively" ? 90_000 : 360_000;
    if (this.chatTime < (this.chatIndex ? interval : greeting) || now - this.state.lastChat < interval) return;
    this.chatTime = 0;
    void this.send({ type: "chat" }).then(result => {
      if (!result?.granted || !this.foreground || this.busy || this.voicePriority || !this.state.speech || this.state.activity === "quiet") return;
      const round = this.chatIndex++;
      const { unlocked: choices, days, points } = this.state;
      if (choices.length && round % 2 === 0) {
        // A newly unlocked game gets the first invitation. Rotate the
        // starting choice across companion days, even on a fresh tab.
        const start = milestones.some(m => m.points === points) ? choices.length - 1 : days;
        this.invitation = choices[(start + round / 2) % choices.length];
        this.speak(phrase(this.context.lang, `${this.invitation}Invite`), 1, 7000);
        this.actor.play("greet");
      } else {
        const hour = new Date().getHours();
        const key = hour >= 23 || hour < 6 ? "evening" : (["greet", "rest", "read"] as const)[round % 3];
        this.actor.play(key === "evening" ? "sleep" : key === "rest" ? "stretch" : key === "read" ? "peek" : "wave");
        this.speak(phrase(this.context.lang, key), 1, 3300);
      }
    });
  }

  private speak(text: string, priority: number, time: number): void {
    if (this.dead || this.voicePriority > priority || this.context.settings || this.context.note || this.context.dragging) return;
    window.clearTimeout(this.voiceTimer);
    if (priority > 1) this.invitation = undefined;
    this.voicePriority = priority;
    this.voice.textContent = text;
    this.voice.hidden = false;
    this.callbacks.render();
    this.voiceTimer = window.setTimeout(() => this.clearVoice(), time);
  }

  private clearVoice(): void {
    window.clearTimeout(this.voiceTimer);
    this.invitation = undefined;
    this.voicePriority = 0;
    this.voice.hidden = true;
    this.voice.textContent = "";
    this.root.classList.remove("friend-inline");
  }

  visibility(): void {
    if (document.visibilityState === "hidden") {
      this.cancelNotices();
      this.clearVoice();
      this.actor.suspend();
    }
    this.callbacks.render();
  }

  settings(lang: ResolvedLanguage): HTMLElement {
    return this.room ? companionJournal(lang, this.state, this.room, this.selectAction, this.recent) :
      companionSettings(lang, this.state, this.failed, this.recent);
  }

  private readonly selectAction = (action: Action): void => {
    if (!this.room) return;
    this.room.action = action;
    this.nextAction = action;
    this.callbacks.render();
  };

  private respond(): void {
    const story = this.room?.story;
    if (!story || story.response !== null) return;
    answer(story);
    void this.send({ type: "earn", event: "touch" });
    this.callbacks.render();
  }

  private invite(id: Reward) {
    const story = startStory(id, Math.random() > 0.5 ? 1 : -1);
    if (id === "letter") story.message = this.state.days + this.noteIndex++;
    return story;
  }

  private finishStory(): void {
    if (!this.room?.story) return;
    const focus = this.shadow.activeElement?.closest(".friend-controls");
    this.room.story = undefined;
    this.actor.play(null);
    this.callbacks.render(focus ? ".friend-picker" : undefined);
  }

  close(): void {
    this.room = undefined;
    this.nextAction = undefined;
    this.actor.leave();
  }

  handle(action: string): void {
    const id = action.slice("friend-".length);
    switch (id) {
      case "motion": case "speech":
        void this.send({ type: id, value: !this.state[id] });
        return;
      case "quiet": case "normal": case "lively":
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
      case "replay": if (this.room) this.selectAction(this.room.action); return;
      case "answer": this.respond(); return;
      case "end": this.finishStory(); return;
    }
    const m = milestones.find(item => id === "play-" + item.id);
    if (!m || !this.room || !this.state.unlocked.includes(m.id)) return;
    this.room.story = this.invite(m.id);
    this.actor.play(null);
    this.callbacks.render('[data-action="friend-answer"]');
  }

  position(box: Box, size: Size, ctx: Context): void {
    if (ctx.settings || ctx.note || ctx.dragging || this.context.lang !== ctx.lang) this.clearVoice();
    this.context = ctx;
    const room = this.room;
    const slot = this.root.querySelector<HTMLElement>(".friend-stage-slot");
    const chip = this.root.querySelector<HTMLElement>(".capsule-mascot");
    const icon = this.root.querySelector<HTMLElement>(".header .title-icon");
    const { host } = this.shadow;
    const stage = this.actor.stage;
    const parent = slot ?? this.shadow;
    if (stage.parentNode !== parent) parent.appendChild(stage);
    let place: Placement | undefined;
    if (slot) {
      const h = slot.clientHeight || 200;
      place = fullPlacement("stage", slot.clientWidth / 2, -h * 0.018, h);
    } else if (!ctx.settings && chip) {
      const width = Math.min(chip.offsetWidth || 166, chip.offsetHeight || 166);
      place = fullPlacement("chip", chip.offsetLeft + (chip.parentElement?.clientLeft ?? 1),
        chip.offsetTop + chip.offsetHeight - width + (chip.parentElement?.clientTop ?? 1), width);
    } else if (!ctx.settings && icon) {
      place = panelPlacement(box, size, relativeBox(icon, host), this.place?.form);
    }
    this.place = place;
    this.root.classList.toggle("friend-ready", this.actor.loaded);
    this.root.classList.toggle("friend-badge", place?.form === "badge");
    this.actor.layout(place, room, this.state, phrase(ctx.lang, "petLabel"));
    if (room && this.nextAction && this.actor.loaded) {
      this.actor.play(this.nextAction);
      this.nextAction = undefined;
    }
    if (!this.voice.hidden && place) this.placeVoice(box, size, place);
  }

  private placeVoice(box: Box, size: Size, place: Placement): void {
    const { voice } = this;
    this.root.classList.remove("friend-inline");
    if (voice.parentNode !== this.shadow) this.shadow.appendChild(voice);
    voice.classList.remove("inline");
    const w = voice.offsetWidth, h = voice.offsetHeight;
    const top = place.y + place.y0 + 79 * place.scale;
    const center = place.x + place.width / 2;
    const right = center + 143 * place.scale + 6;
    const left = center - 143 * place.scale - 6 - w;
    const target = document.activeElement;
    const editor = target?.matches("textarea,input,[contenteditable]") ? target.getBoundingClientRect() : undefined;
    const candidates = [
      { x: right, y: top }, { x: left, y: top },
      { x: Math.max(7 - box.x, Math.min(size.width - box.x - w - 7, center - w / 2)), y: top - h - 24 },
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
    const meta = this.root.querySelector<HTMLElement>(".meta");
    if (meta) {
      this.root.classList.add("friend-inline");
      voice.classList.add("inline");
      meta.append(voice);
    } else this.clearVoice();
  }

  destroy(): void {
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
