import type { CompanionState } from "../../storage/companion";
import { assetUrl, el } from "../widgetParts";
import { IdleSequence, routines } from "./activity";
import type { Room } from "./companionUI";
import { isKaomoji } from "./kaomoji";
import { durations, samplePose, type Action, type Point, type Pose } from "./motion";
import {
  onFigure, onPanel, perform, sideEdge, signatureDuration, topEdge, type Offset, type Placement
} from "./panelMotion";
import { mascotHit, MascotPlayer, type Hit } from "./player";
import { FRAME_SIZE, MascotRenderer, PADDING, type ExtraArt } from "./renderer";
import { headPosition, legJoints, type Joint } from "./skeleton";
import { advanceStory, finishTime, storyPose, storyTimeout, type Prop, type Story } from "./stories";

type Callbacks = {
  gesture: (action: Action) => void;
  answer: () => void;
  finished: () => void;
  ready: () => void;
  available: () => boolean;
};

async function image(name: Parameters<typeof assetUrl>[0]): Promise<HTMLImageElement> {
  const art = new Image();
  art.src = assetUrl(name);
  await art.decode();
  return art;
}

// A tapered strip follows the painted limb without filling the gap below
// a waving hand. Keep the same winding as the torso for overlapping links.
function strip(a: Point, b: Point, start: number, end: number): Point[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const x = (b.y - a.y) / length, y = (a.x - b.x) / length;
  const edge = (p: Point, d: number) => ({ x: p.x + d * x, y: p.y + d * y });
  return [edge(a, start), edge(b, end), edge(b, -end), edge(a, -start)];
}

// Use the same joints as the renderer, including during a gesture transition.
function hitArea(place: Placement, pose: Pose, offset: Offset,
  arms: { left: Joint; right: Joint } | undefined, target?: Prop["target"]): string {
  if (place.form === "badge") return "circle(50%)";
  const project = (v: Point) => {
    const x = place.x0 + v.x * place.scale;
    return (place.flip ? place.width - x : x).toFixed(1) + " " +
      (place.y0 + v.y * place.scale).toFixed(1);
  };
  const rim = offset.rim;
  const behind = (q: Point) => {
    if (rim?.kind === "side") return project({ x: Math.min(q.x, sideEdge), y: q.y });
    if (rim?.kind === "peek") return project({ x: q.x, y: Math.min(q.y, topEdge) });
    return project(q);
  };
  const xy = (v: Point) => behind(onPanel(v, offset));
  if (target) {
    const [x, y] = xy(target).split(" ");
    return `circle(${Math.max(17, target.radius * place.scale)}px at ${x}px ${y}px)`;
  }
  const head = [[272, 149], [274, 103], [297, 63], [338, 43], [384, 38], [427, 49],
    [468, 78], [491, 124], [470, 176], [470, 228], [440, 244], [382, 249], [309, 251], [278, 214]];
  const outline = head.map(([x, y]) => xy(headPosition({ x, y }, pose)));
  let d = "M" + outline.join("L") + "Z";
  if (rim) {
    // Leave the page clickable between the hands while only the fingers
    // are showing. Body and hair always stop at the physical panel edge.
    const torso = [[327, 248], [430, 243], [449, 302], [409, 324], [322, 309]];
    d += "M" + torso.map(([x, y]) => xy({ x, y })).join("L") + "Z";
    for (const g of rim.grips) {
      if (g.reach < 0.28) continue;
      const r = 19 * g.reach;
      const x = g.x, y = g.y, front = 15 * g.curl;
      const hand = rim.kind === "side"
        ? [[x - r, y - r], [x + front, y - r], [x + front, y + r], [x - r, y + r]]
        : [[x - r, y - r], [x + r, y - r], [x + r, y + front], [x - r, y + front]];
      d += "M" + hand.map(([x, y]) => project({ x, y })).join("L") + "Z";
      if (rim.kind === "side" && g.reach > 0.87) {
        const elbow = { x: Math.min(g.x + 12, onPanel({ x: 327, y: 294 }, offset).x + 6), y: g.y + 82 };
        d += "M" + strip({ x: x - 10, y: y + 15 }, elbow, 15, 24).map(behind).join("L") + "Z";
      }
    }
    if (rim.bunny) {
      const bunny = rim.bunny;
      const toy = [[-59, -26], [-33, -39], [-26, -56], [-11, -61], [28, -19], [27, 33], [7, 49], [-29, 18], [-33, -5]];
      d += "M" + toy.map(([x, y]) => behind({ x: bunny.x + x, y: bunny.y + y - pose.bunnyLift })).join("L") + "Z";
    }
  } else if (arms) {
    const body = [[327, 266], [439, 266], [449, 374], [489, 458], [482, 483], [388, 493], [260, 487], [315, 386]];
    d += "M" + body.map(([x, y]) => xy({ x, y })).join("L") + "Z";
    for (const side of ["left", "right"] as const) {
      const { shoulder, elbow, wrist, hand } = arms[side];
      const angle = pose[side].rise > 0 ? hand : (side === "left" ? -1.87 : 1.87);
      const finger = { x: wrist.x + Math.sin(angle) * 30, y: wrist.y - Math.cos(angle) * 30 };
      for (const link of [strip(shoulder, elbow, 19, 22), strip(elbow, wrist, 23, 14), strip(wrist, finger, 12, 9)]) {
        d += "M" + link.map(xy).join("L") + "Z";
      }
      const { knee, ankle, toe } = legJoints(side, pose);
      const points = [[knee.x - 22, knee.y - 21], [knee.x + 21, knee.y - 21],
        [ankle.x + 20, ankle.y + 10], [toe.x + 25, toe.y + 7], [toe.x + 14, toe.y + 22],
        [toe.x - 21, toe.y + 17], [toe.x - 25, toe.y - 3], [ankle.x - 19, ankle.y]];
      d += "M" + points.map(([x, y]) => xy({ x, y })).join("L") + "Z";
    }
  }
  return 'path("' + d + '")';
}

const staticFrame: Partial<Record<Action, number>> = {
  butterfly: 4100, blink: 720, cheer: 1234, peek: 2720, hum: 1240, greet: 1010,
  kitty: 1130, raspberry: 990, dizzy: 1280, excited: 940, seethe: 1210, puzzled: 990, bawl: 1180, siesta: 1720
};

export class CompanionActor {
  readonly stage = el("div", "friend-stage");
  private readonly canvas = el("canvas", "friend-canvas");
  private readonly hit = el("button", "friend-touch");
  private renderer?: MascotRenderer;
  private readonly player = new MascotPlayer();
  private idle = new IdleSequence("normal");
  private place?: Placement;
  private pose?: Pose;
  private offset: Offset = { dx: 0, dy: 0 };
  private prop?: Prop;
  private room?: Room;
  private pending?: Action;
  private signature = Infinity;
  private entering = false;
  private frame = 0;
  private previous = 0;
  private timer = 0;
  private stillTimer = 0;
  private stillStory?: { story: Story; start: number; answered: boolean; opened: boolean };
  private paused = true;
  private reduced = false;
  private dead = false;
  private lastPat = -Infinity;
  private pointer?: { id: number; hit: Hit; start: Point; last: Point; story?: Story };
  private lastTouch = -Infinity;
  private ignoreClick = 0;

  constructor(private readonly hooks: Callbacks) {
    this.stage.hidden = true;
    this.hit.type = "button";
    this.canvas.width = this.canvas.height = 448;
    this.canvas.setAttribute("aria-hidden", "true");
    this.stage.append(this.canvas, this.hit);
    this.installPointer();
  }

  async load(): Promise<void> {
    if (typeof Path2D === "undefined" || !HTMLImageElement.prototype.decode) return;
    try {
      const [base, wave, hat, read] = await Promise.all([
        image("capsule-mascot.png"), image("motion-wave.png"), image("motion-hat.png"), image("motion-read.png")
      ]);
      if (this.dead) return;
      this.renderer = new MascotRenderer(this.canvas, base, { wave, hat, read });
      this.hooks.ready();
    } catch {
      // The original image stays visible and the meter remains usable.
      this.stage.hidden = true;
    }
  }

  get loaded(): boolean { return !!this.renderer; }
  get busy(): boolean { return !!this.pointer || performance.now() - this.lastTouch < 700; }

  layout(place: Placement | undefined, room: Room | undefined, state: CompanionState, label: string): void {
    const level = state.activity;
    if (this.idle.activity !== level) {
      this.idle = new IdleSequence(level);
      this.player.play(null, level);
    }
    if (room !== this.room) {
      this.stopTouch();
      this.room = room;
      this.player.play(null, level);
      if (room) this.pending = undefined;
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
      // A hover glance should settle into the new panel performance.
      // A deliberate touch, in contrast, carries across the layout change.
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
      // If an image fails to decode, keyboard and text replies still have
      // the same return and timeout behaviour as reduced motion.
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
      width: pixels + "px", height: pixels + "px", top: y0 - PADDING * scale + "px",
      left: (flip ? width - x0 - pixels + PADDING * scale : x0 - PADDING * scale) + "px",
      transform: flip ? "scaleX(-1)" : "none"
    });
    if (this.pending && !room) {
      const action = this.pending;
      this.pending = undefined;
      this.play(action);
    } else this.refresh();
  }

  forward(action: Action): void {
    if (this.paused) this.pending = action;
    else this.play(action);
  }

  play(action: Action | null): void {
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

  refresh(): void {
    if (!this.renderer || !this.place || this.paused || this.dead) return;
    if (this.reduced) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.signature = Infinity;
    }
    this.syncStillStory(this.reduced ? this.room?.story : undefined);
    this.draw(0);
    this.schedule();
  }

  // Reduced motion uses discrete invitation / reply / return frames. Keep
  // those playable without a continuous animation loop or hidden-tab timers.
  private syncStillStory(story?: Story): void {
    const previous = this.stillStory;
    if (story && previous?.story === story && previous.answered === (story.response !== null) &&
      previous.opened === story.opened) return;
    window.clearTimeout(this.stillTimer);
    this.stillStory = undefined;
    if (!story) return;
    const answered = story.response !== null;
    const remaining = answered ? finishTime - Math.max(0, story.response ?? 0) : storyTimeout - story.time + (story.openedAt ?? 0);
    this.stillStory = { story, start: performance.now(), answered, opened: story.opened };
    this.stillTimer = window.setTimeout(() => {
      this.stillStory = undefined;
      if (this.dead || this.paused || this.room?.story !== story) return;
      if (!answered) {
        story.cancelled = true;
        story.response = 0;
        this.hooks.ready();
      } else this.hooks.finished();
    }, Math.max(0, remaining));
  }

  private schedule(): void {
    if (!this.frame && !this.paused && !this.reduced && !this.dead && this.renderer) {
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number): void => {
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

  private draw(dt: number): void {
    if (!this.place || !this.renderer) return;
    const { form } = this.place;
    const story = this.room?.story;
    if (this.pointer && this.pointer.story !== story) this.stopTouch();
    const level = this.idle.activity;
    const extra: ExtraArt = {};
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
      const at = this.reduced ? { ...story, time: Math.max(1580, (story.openedAt ?? 0) + 360),
        response: story.response === null ? null : story.cancelled ? finishTime : story.id === "five" ? 196 : 1160 } : story;
      pose = samplePose(at.time, null, 0, undefined, level);
      extra.story = at;
      extra.prop = storyPose(pose, at);
      if (at.id === "pet" && at.response === null && extra.prop.lift >= 0.99 && this.pointer && !this.reduced) {
        const { start, last } = this.pointer;
        pose.tilt += 5.8 * Math.tanh((last.x - start.x) / 60);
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
        const action = this.idle.advance(dt);
        if (action) {
          if (signatureDuration[form]) {
            this.entering = false;
            this.signature = 0;
          } else this.player.play(action, level);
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

  private point(e: PointerEvent): Point {
    const box = this.stage.getBoundingClientRect();
    const place = this.place!;
    const x = (e.clientX - box.left) * place.width / (box.width || place.width);
    const y = (e.clientY - box.top) * place.height / (box.height || place.height);
    return onFigure({
      x: ((place.flip ? place.width - x : x) - place.x0) / place.scale,
      y: (y - place.y0) / place.scale
    }, this.offset);
  }

  private stopTouch(): void {
    const id = this.pointer?.id;
    this.pointer = undefined;
    this.player.pet();
    this.player.lookAt();
    if (id !== undefined) {
      this.ignoreClick = performance.now() + 600;
      if (this.hit.hasPointerCapture?.(id)) this.hit.releasePointerCapture(id);
    }
  }

  private hitPart(point: Point): Hit {
    if (this.place?.form === "badge" || this.room?.story) return "head";
    const rim = this.offset.rim;
    if (rim) {
      const q = onPanel(point, this.offset);
      if (rim.grips.some(g => Math.abs(q.x - g.x) < 23 && Math.abs(q.y - g.y) < 24)) return "sleeve";
      if (rim.bunny && q.y > rim.bunny.y - 65 && q.x > rim.bunny.x - 68) return "bunny";
      const face = mascotHit(point, this.pose);
      return face === "head" || face === "leftCheek" || face === "rightCheek" ? face : "sleeve";
    }
    return mascotHit(point, this.pose) ?? "sleeve";
  }

  private gesture(hit: Hit, point?: Point): void {
    const now = performance.now();
    this.lastTouch = now;
    let action: Action;
    switch (hit) {
      case "head":
        action = now - this.lastPat <= 1500 ? "hat" : "pat";
        this.lastPat = now;
        break;
      case "bunny": action = "bunny"; break;
      case "shoes": action = "swing"; break;
      case "sleeve":
        action = this.offset.rim ? "giggle" : this.idle.activity === "normal" ? "wave" : routines[this.idle.activity].signature;
        break;
      default: {
        const left = (hit === "leftCheek") !== !!this.place?.flip;
        const symbols = this.room && isKaomoji(this.room.action);
        action = symbols ? (left ? "kitty" : "raspberry") : (left ? "puff" : "giggle");
      }
    }
    if (this.place?.form === "badge") {
      this.player.play(null);
      this.signature = 0;
      if (this.reduced) this.play("raspberry");
    } else if (action !== "pat" || !point || this.player.action !== "pat") this.play(action);
    this.hooks.gesture(action);
  }

  private installPointer(): void {
    this.hit.addEventListener("pointerdown", e => {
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
    this.hit.addEventListener("pointermove", e => {
      if (!this.place) return;
      const point = this.point(e);
      if (!this.pointer) { this.player.lookAt(point); return; }
      if (e.pointerId !== this.pointer.id) return;
      this.pointer.last = point;
      if (this.pointer.hit === "head") this.player.pet(point);
    });
    this.hit.addEventListener("pointerleave", () => { if (!this.pointer) this.player.lookAt(); });
    const end = (e: PointerEvent) => {
      if (!this.pointer || this.pointer.id !== e.pointerId) return;
      const { hit, start, last } = this.pointer;
      this.stopTouch();
      if (e.type !== "pointerup") return;
      const distance = Math.hypot(last.x - start.x, last.y - start.y);
      if (distance > (hit === "head" && (!this.room?.story || this.room.story.id === "pet") ? 310 : 78)) return;
      if (this.room?.story && this.prop?.target) this.hooks.answer();
      else this.gesture(hit, last);
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) this.hit.addEventListener(type, end);
    this.hit.addEventListener("click", e => {
      e.stopPropagation();
      if (e.detail && performance.now() < this.ignoreClick) return;
      if (this.room?.story) this.hooks.answer();
      else this.gesture("head");
    });
  }

  private pause(): void {
    cancelAnimationFrame(this.frame);
    this.frame = this.previous = 0;
    if (this.stillStory) {
      const { story, start } = this.stillStory;
      advanceStory(story, Math.max(0, performance.now() - start));
      this.syncStillStory();
    }
    this.stopTouch();
  }

  suspend(): void {
    this.paused = true;
    this.pause();
  }

  leave(): void {
    this.suspend();
    this.place = undefined;
  }

  destroy(): void {
    this.dead = true;
    this.pause();
    window.clearTimeout(this.timer);
    this.stage.remove();
  }
}
