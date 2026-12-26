import { IDLE_PERIOD, atRest, blendPose, clamp, durations, ease, samplePose, type Action, type Attention, type Point, type Pose } from "./motion";
import type { Activity } from "./activity";
import { headPoint, touchesLeg } from "./skeleton";

export type MotionFrame = { action: Action | null; elapsed: number; time: number; pose: Pose };
const RELEASE_MS = 225;
// When interrupted mid-peek, lower the book before opening the hands.
const LOWER_BOOK_MS = 314;

/** One clock for a seated character. The host provides visible elapsed time so
 * a background tab, pause or reduced motion doesn't advance the action. */
export class MascotPlayer {
  private active: Action | null = null;
  private time = 0;
  private elapsed = 0;
  private attention: Attention = atRest;
  private target?: Point;
  private touch?: Point;
  private impulse = 0;
  private release: Pose | undefined;

  constructor(private activity: Activity = "normal") {}

  get action(): Action | null {
    return this.active;
  }

  lookAt(point?: Point): void {
    this.target = point;
  }

  // Coordinates stay in the original artwork even when the host resizes.
  pet(point?: Point): void {
    if (!point || this.active !== "pat") {
      this.touch = undefined;
      return;
    }
    const x = clamp((point.x - 380) / 90, -1, 1);
    const y = clamp((point.y - 104) / 92, -1, 1);
    if (this.touch) this.impulse = Math.min(1, this.impulse + Math.abs(x - this.touch.x) * 0.74);
    else this.attention = { ...this.attention, touch: { x, y } };
    this.touch = { x, y };
  }

  private follow(dt: number): void {
    const current = this.attention;
    const target = this.target;
    const dx = target ? (target.x - 370) / 178 : 0;
    const dy = target ? (target.y - 201) / 211 : 0;
    const look = { x: clamp(dx, -1, 1), y: clamp(dy, -1, 1) };
    const approach = (a: number, b: number, time: number) => b + (a - b) * Math.exp(-dt / time);
    const move = (a: Point, b: Point, time: number) =>
      ({ x: approach(a.x, b.x, time), y: approach(a.y, b.y, time) });
    const close = approach(current.close, target ? 1 - ease(Math.hypot(dx, dy), 0.46, 1.38) : 0, 218);
    // A fast glance, then a slower turn. Keep a short tap pointing toward
    // the part of the beret that was touched until the smile has settled.
    this.attention = {
      eyes: move(current.eyes, look, target ? 57 : 163),
      face: move(current.face, look, target ? 244 : 355),
      close,
      visit: close > 0.08 ? current.visit + dt : 0,
      presence: approach(current.presence, target ? 1 : 0, target ? 112 : 478),
      touch: this.touch ? move(current.touch, this.touch, 87) : current.touch,
      stroke: approach(current.stroke, this.impulse, 84),
      held: current.held
    };
    this.impulse *= Math.exp(-dt / 383);
  }

  play(action: Action | null, activity = this.activity): void {
    // Return to the supporting pose before taking a different prop. No two
    // actions can own her hands at the same time.
    this.release = this.active || this.release || activity !== this.activity ? this.frame().pose : undefined;
    this.activity = activity;
    this.elapsed = this.release ? -RELEASE_MS - LOWER_BOOK_MS * this.release.bookLift : 0;
    this.active = action;
    this.attention = { ...this.attention, touch: atRest.touch, stroke: 0, held: 0 };
    this.touch = undefined;
    this.impulse = 0;
  }

  seek(action: Action | null, ms: number): MotionFrame {
    this.active = action;
    this.elapsed = clamp(ms, 0, action ? durations[action] : IDLE_PERIOD);
    this.time = this.elapsed;
    this.release = undefined;
    this.attention = atRest;
    this.target = this.touch = undefined;
    this.impulse = 0;
    return this.frame();
  }

  advance(ms: number): MotionFrame {
    const dt = Math.max(0, ms);
    this.time += dt;
    this.elapsed += dt;
    if (this.elapsed >= 0) this.release = undefined;
    if (this.touch && this.active === "pat" && this.elapsed > 1090) {
      // Stay in the cuddle while pressed. Keep breathing, kicking and
      // spawning hearts on the continuous clock, then finish on release.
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

  frame(): MotionFrame {
    const elapsed = Math.max(0, this.elapsed);
    let pose = samplePose(this.time, this.active, elapsed, this.attention, this.activity);
    if (this.release) {
      pose = blendPose(this.release, pose, ease(this.elapsed, -RELEASE_MS, 0));
      if (this.release.bookLift > 0) {
        const lift = this.release.bookLift;
        pose.bookLift = lift * (1 - ease(this.elapsed, -RELEASE_MS - LOWER_BOOK_MS * lift, -RELEASE_MS));
      }
    }
    return { action: this.active, time: this.time, elapsed, pose };
  }
}

export type Hit = "head" | "bunny" | "sleeve" | "shoes" | "leftCheek" | "rightCheek";

export function mascotHit({ x, y }: Point, pose?: Pose): Hit | null {
  if (x > 396 && x < 499 && y > 343 && y < 504) return "bunny";
  const face = pose ? headPoint({ x, y }, pose) : { x, y };
  const cheek = (cx: number, cy: number) => ((face.x - cx) / 21) ** 2 + ((face.y - cy) / 15) ** 2 < 1;
  if (cheek(340, 229)) return "leftCheek";
  if (cheek(399, 220)) return "rightCheek";
  if (((face.x - 382) / 117) ** 2 + ((face.y - 151) / 117) ** 2 < 1) return "head";
  if (y > 264 && y < 476 && Math.abs(x - 382) < 65 + (y - 264) * 0.36) return "sleeve";
  if (y >= 521 && (pose ? touchesLeg({ x, y }, pose) : y < 734 && x > 230 && x < 395)) return "shoes";
  return null;
}
