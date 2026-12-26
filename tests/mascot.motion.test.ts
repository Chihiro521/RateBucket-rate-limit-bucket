import { describe, expect, it } from "vitest";
import { atRest, durations, radians, restPose, samplePose, type Action, type Point, type Pose } from "../src/content/mascot/motion";
import { MascotPlayer, mascotHit } from "../src/content/mascot/player";
import { IdleSequence, routines } from "../src/content/mascot/activity";
import { rotatePoint } from "../src/content/mascot/artwork";
import { flightAt } from "../src/content/mascot/flight";
import { armJoints, legJoints, neckJoints, palmPose, rightFingertip, satchelJoints, sleeveBlend, sleeveFit } from "../src/content/mascot/skeleton";
import { isKaomoji, kaomojiDurations, type Kaomoji } from "../src/content/mascot/kaomoji";
import { lidFrame } from "../src/content/mascot/eyelids";
import { gazeFrame } from "../src/content/mascot/expression";

const actions = Object.keys(durations) as Action[];
const left = { shoulder: { x: 327, y: 294 }, elbow: { x: 297, y: 384 }, wrist: { x: 254, y: 463 } };
const right = { shoulder: { x: 443, y: 287 }, elbow: { x: 482, y: 376 }, wrist: { x: 511, y: 463 } };

function finite({ kaomoji, ...pose }: Pose): boolean {
  if (kaomoji) {
    const { id, ...weights } = kaomoji;
    if (!isKaomoji(id) || !Object.values(weights).every(Number.isFinite)) return false;
  }
  return Object.values(pose).every(value => typeof value === "number" ? Number.isFinite(value) :
    Object.values(value).every(Number.isFinite));
}

function checkBookGrips(a: Point, b: Point): void {
  expect(b.x).toBeGreaterThan(a.x);
  expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(125, 5);
  expect(Math.abs(b.y - a.y)).toBeLessThan(9);
}

describe("seated mascot", () => {
  it.each(actions)("%s returns to the current idle pose without restarting the idle clock", action => {
    const duration = durations[action];
    const clock = 4130;
    expect(samplePose(clock, action, 0)).toEqual(samplePose(clock, null, 0));
    expect(samplePose(clock + duration, action, duration)).toEqual(samplePose(clock + duration, null, 0));
    for (let ms = 0; ms < duration; ms += 17) {
      const p = samplePose(clock + ms, action, ms);
      if (!finite(p) || p.lidL < 0 || p.lidL > 1 || p.lidR < 0 || p.lidR > 1) {
        throw new Error("Invalid pose at " + ms + "ms");
      }
      for (const side of ["left", "right"] as const) {
        const segment = side === "left" ? left : right;
        const { elbow, wrist } = armJoints(segment, side, p[side], p);
        if (![elbow.x, elbow.y, wrist.x, wrist.y].every(Number.isFinite)) {
          throw new Error("Unreachable joint at " + ms + "ms");
        }
      }
    }
  });

  it("holds both palms at the original seat contacts during a pat", () => {
    const pose = samplePose(1030, "pat", 1030);
    expect(pose.lidL).toBe(1);
    expect(pose.smile).toBeGreaterThan(0.5);
    expect(pose.blush).toBeGreaterThan(0.4);
    for (const side of ["left", "right"] as const) {
      const base = side === "left" ? left : right;
      expect(armJoints(base, side, pose[side], pose).wrist).toEqual(base.wrist);
    }
  });

  it("keeps both grips closed and elbows near the body through a page turn", () => {
    for (const ms of [1200, 1670, 2090, 2400, 3300]) {
      const p = samplePose(ms, "read", ms);
      const l = armJoints(left, "left", p.left, p);
      const r = armJoints(right, "right", p.right, p);
      expect(p.book).toBe(1);
      checkBookGrips(l.wrist, r.wrist);
      expect(r.elbow.x - l.elbow.x).toBeLessThan(160);
      expect(p.left.carry).toBe(1);
      expect(p.right.carry).toBe(1);
    }
  });

  it.each(["read", "peek"] as const)("%s transfers weight between grips without stretching the book", action => {
    const offsets: number[] = [];
    for (let ms = 0; ms < durations[action]; ms += 9) {
      const pose = samplePose(ms, action, ms);
      if (pose.book === 0) continue;
      const a = armJoints(left, "left", pose.left, pose);
      const b = armJoints(right, "right", pose.right, pose);
      checkBookGrips(a.wrist, b.wrist);
      expect(b.elbow.x - a.elbow.x).toBeLessThan(198);
      offsets.push(b.wrist.y - a.wrist.y);
    }
    expect(Math.min(...offsets)).toBeLessThan(-4);
    expect(Math.max(...offsets)).toBeGreaterThan(4);
  });

  it.each(["hum", "greet", "swing"] as const)("%s moves both knees across the lap before the shoes catch up", action => {
    const frames = Array.from({ length: Math.floor(durations[action] / 10) }, (_, i) => samplePose(i * 10, action, i * 10));
    for (const side of ["left", "right"] as const) {
      const track = frames.map(frame => legJoints(side, frame));
      const span = (v: number[]) => Math.max(...v) - Math.min(...v);
      expect(span(track.map(j => j.knee.x))).toBeGreaterThan(20);
      expect(span(track.map(j => j.knee.y))).toBeGreaterThan(3);
      expect(span(track.map(j => j.toe.x))).toBeGreaterThan(45);
      // Both feet remain attached to their own ankles through the arc.
      const sole = track.map(j => Math.hypot(j.toe.x - j.ankle.x, j.toe.y - j.ankle.y));
      expect(span(sole)).toBeCloseTo(0, 6);
    }
    const firstBeat = frames.slice(0, 95).map(p => legJoints("left", p));
    const peak = (v: number[]) => v.indexOf(Math.min(...v));
    const delay = peak(firstBeat.map(j => j.toe.x)) - peak(firstBeat.map(j => j.knee.x));
    expect(delay).toBeGreaterThan(1);
    expect(delay).toBeLessThan(28);
  });

  it("keeps the seated legs together and shoe targets attached throughout each action", () => {
    for (const action of actions) {
      for (let ms = 0; ms < durations[action]; ms += 33) {
        const p = samplePose(2860 + ms, action, ms);
        const l = legJoints("left", p), r = legJoints("right", p);
        const gap = r.knee.x - l.knee.x;
        if (gap < 47 || gap > 55 || r.ankle.x - l.ankle.x < 78 ||
            mascotHit(l.toe, p) !== "shoes" || mascotHit(r.toe, p) !== "shoes") {
          throw new Error(action + " lost leg contact at " + ms + "ms");
        }
      }
    }
    const kicked = samplePose(510, "hum", 510);
    const toe = legJoints("left", kicked).toe;
    expect(toe.x).toBeLessThan(230);
    expect(mascotHit(toe, kicked)).toBe("shoes");
    expect(mascotHit(toe, restPose())).toBeNull();
  });

  it("keeps reading quieter than singing and raises the knees on the shy peek", () => {
    const arc = (action: Action) => {
      const x: number[] = [];
      for (let ms = 0; ms < durations[action]; ms += 20) x.push(legJoints("left", samplePose(ms, action, ms)).knee.x);
      return Math.max(...x) - Math.min(...x);
    };
    expect(arc("read")).toBeGreaterThan(3);
    expect(arc("read")).toBeLessThan(arc("peek"));
    expect(arc("peek")).toBeLessThan(arc("hum"));
    const p = samplePose(2910, "peek", 2910);
    expect(legJoints("right", p).lift).toBeGreaterThan(4);
  });

  it("keeps the resting side on the seat through a wave", () => {
    const p = samplePose(1000, "wave", 1000);
    expect(p.left.rise).toBe(1);
    expect(p.right).toEqual(restPose().right);
  });

  it("keeps both painted fingertips on the moving hat while the elbows settle", () => {
    // These are independent measurements from hat.png, in cuff coordinates.
    const fingers = {
      left: { x: 20 * 0.62, y: -123 * 0.56 },
      right: { x: -28 * 0.62, y: -124 * 0.56 }
    };
    for (let ms = 720; ms <= 1850; ms += 35) {
      const p = samplePose(5300 + ms, "hat", ms);
      for (const side of ["left", "right"] as const) {
        const base = side === "left" ? left : right;
        const { wrist, elbow, shoulder, hand } = armJoints(base, side, p[side], p);
        const finger = fingers[side];
        const tip = rotatePoint({ x: wrist.x + finger.x, y: wrist.y + finger.y }, wrist, hand);
        const fixed = rotatePoint({
          x: tip.x - p.tilt * 0.32 - p.lean * 2.2,
          y: tip.y - p.nod + p.breath * 0.72
        }, { x: 373, y: 244 }, -radians(p.tilt));
        expect(fixed.x).toBeCloseTo(side === "left" ? 288.4 : 469.64);
        expect(fixed.y).toBeCloseTo(side === "left" ? 129.12 : 124.56);
        expect(elbow.y - shoulder.y).toBeGreaterThan(10);
        expect(side === "left" ? wrist.x - elbow.x : elbow.x - wrist.x).toBeGreaterThan(12);
      }
    }
  });

  const gestures = ["hat", "wave", "read", "stretch", "cheer", "butterfly", "peek", "greet"] as const;
  it("keeps the shoulder covered while the sleeve leaves and returns to the resting pose", () => {
    for (const action of gestures) {
      const transitions = new Set<string>();
      for (let ms = 0; ms <= durations[action]; ms += 4) {
        const pose = samplePose(ms, action, ms);
        for (const side of ["left", "right"] as const) {
          const { support, moving, pressed } = sleeveBlend(pose[side]);
          if (Math.max(support, moving) !== 1 || Math.min(support, moving, pressed) < 0 || pressed > 1) {
            throw new Error(action + " uncovered " + side + " sleeve at " + ms + "ms");
          }
          if (moving > 0 && moving < 1) transitions.add(ms < durations[action] / 2 ? "lift" : "land");
        }
      }
      expect([...transitions]).toEqual(["lift", "land"]);
    }
  });

  it.each(gestures)("%s keeps sleeve volume through lift, bend and return", action => {
    let movingFrames = 0;
    for (const side of ["left", "right"] as const) {
      const base = side === "left" ? left : right;
      for (let t = 0; t < durations[action]; t += 8) {
        const p = samplePose(t, action, t);
        const a = p[side];
        const j = armJoints(base, side, a, p);
        const fit = sleeveFit(j, side, a);
        if (!fit.moving) continue;
        movingFrames++;
        // Painted cross-sections at the widest pleat, before projection.
        const upper = 96 * fit.upperWidth;
        const lower = (a.carry ? 92 : 86) * fit.lowerWidth;
        if (upper < 60 || upper > 67 || lower < 56 || lower > 65) {
          throw new Error(action + " changed sleeve volume on " + side + " at " + t + "ms");
        }
        const reach = Math.hypot(fit.elbow.x - j.wrist.x, fit.elbow.y - j.wrist.y);
        const rim = fit.cuffDepth * fit.lowerWidth;
        if ((a.carry > 0 ? rim !== 0 : rim < 22 || rim > 29) || reach - rim < 15) {
          throw new Error(action + " crushed the cuff on " + side + " at " + t + "ms");
        }
      }
    }
    expect(movingFrames).toBeGreaterThan(0);
  });

  it("settles both sleeves on the seat when a two-handed action is interrupted", () => {
    for (const action of ["hat", "read", "peek", "cheer", "stretch"] as const) {
      const player = new MascotPlayer();
      const raised = player.seek(action, durations[action] / 2).pose;
      player.play("bunny");
      const during = player.frame().pose;
      const down = player.advance(550).pose;
      for (const side of ["left", "right"] as const) {
        expect(sleeveBlend(raised[side])).toEqual({ support: 0, moving: 1, pressed: 0 });
        expect(sleeveBlend(during[side])).toEqual(sleeveBlend(raised[side]));
        expect(sleeveBlend(down[side])).toEqual({ support: 1, moving: 0, pressed: 1 });
      }
    }
  });

  it.each(gestures)("%s keeps both sleeves connected along the lift and return", action => {
    const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const side of ["left", "right"] as const) {
      const base = side === "left" ? left : right;
      let previous = base;
      for (let ms = 0; ms <= durations[action]; ms += 8) {
        const p = samplePose(2740 + ms, action, ms);
        const j = armJoints(base, side, p[side], p);
        const upper = distance(j.shoulder, j.elbow);
        const lower = distance(j.elbow, j.wrist);
        // Allow perspective shortening. Catch elbow flips or wrist jumps
        // even on the few frames when the hand is edge on.
        // In the peek, both forearms point towards the viewer as the
        // book crosses elbow height, briefly shortening the projection.
        const minReach = action === "peek" && p.bookLift > 0 ? 31 : 48;
        if (upper < 70 || upper > 103 || lower < minReach || lower > 130 ||
            distance(previous.elbow, j.elbow) > 3 || distance(previous.wrist, j.wrist) > 7) {
          throw new Error(side + " arm discontinuity at " + ms + "ms");
        }
        previous = j;
      }
      expect(previous.wrist).toEqual(base.wrist);
    }
  });

  it("gathers the cheering hands above the seat and lifts each to its own beat", () => {
    for (let ms = 0; ms < durations.cheer; ms += 10) {
      const p = samplePose(ms, "cheer", ms);
      const l = armJoints(left, "left", p.left, p);
      const r = armJoints(right, "right", p.right, p);
      if (l.wrist.y > left.wrist.y || r.wrist.y > right.wrist.y ||
          l.wrist.x < left.wrist.x || r.wrist.x > right.wrist.x ||
          r.wrist.x - l.wrist.x < 56) throw new Error("Cheer reaches out of bounds at " + ms + "ms");
    }
    for (const [ms, high, low] of [[712, "left", "right"], [1240, "right", "left"]] as const) {
      const p = samplePose(ms, "cheer", ms);
      const l = armJoints(left, "left", p.left, p);
      const r = armJoints(right, "right", p.right, p);
      expect(l.wrist.x).toBeGreaterThan(l.elbow.x);
      expect(r.wrist.x).toBeLessThan(r.elbow.x);
      expect(p[high].up - p[low].up).toBeGreaterThan(16);
      expect(p[high].curl).toBeGreaterThan(p[low].curl);
    }
  });

  it("gradually curls and releases the fingers during a cheer, including when interrupted", () => {
    const sample = (ms: number) => samplePose(ms, "cheer", ms);
    for (const side of ["left", "right"] as const) {
      expect(sample(245)[side].curl).toBeLessThan(0.22);
      expect(sample(1530)[side].curl).toBeGreaterThan(0.6);
      expect(sample(2720)[side].curl).toBeLessThan(0.12);
      let prior = 0;
      for (let ms = 0; ms <= durations.cheer; ms += 10) {
        const curl = sample(ms)[side].curl;
        if (Math.abs(curl - prior) > 0.065 || curl < 0 || curl > 1) throw new Error("Finger jump at " + ms + "ms");
        prior = curl;
      }
    }
    const player = new MascotPlayer();
    const from = player.seek("cheer", 712);
    player.play("read");
    expect(player.frame().pose).toEqual(from.pose);
    const mid = player.advance(140).pose;
    expect(mid.left.curl).toBeLessThan(from.pose.left.curl);
    expect(mid.right.carry).toBe(0);
    const reading = player.advance(990).pose;
    expect(reading.left.curl).toBe(0);
    expect(reading.right.carry).toBe(1);
  });

  it.each([
    ["stretch", "left"], ["stretch", "right"], ["wave", "left"], ["greet", "left"], ["butterfly", "right"]
  ] as const)("%s keeps the %s palm full through the turn and return", (action, side) => {
    const shut = palmPose(restPose()[side]);
    const open = palmPose(samplePose(durations[action] / 2, action, durations[action] / 2)[side]);
    expect(open.width).toBeGreaterThan(0.6);
    expect(open.gathered).toBe(0);
    expect(shut.gathered).toBe(1);
    let previous = shut;
    for (let ms = 0; ms <= durations[action]; ms += 4) {
      const hand = palmPose(samplePose(ms, action, ms)[side]);
      if (hand.width < open.width * 0.85 || hand.height !== open.height ||
          Math.abs(hand.width - previous.width) > 0.006 || Math.abs(hand.gathered - previous.gathered) > 0.05) {
        throw new Error(action + " changed hand proportions at " + ms + "ms");
      }
      previous = hand;
    }
    expect(previous).toEqual(shut);
  });

  it("leads with one arm and extends the fingers at the top of a stretch", () => {
    const early = samplePose(540, "stretch", 540);
    const peak = samplePose(1700, "stretch", 1700);
    expect(early.right.rise).toBeGreaterThan(early.left.rise);
    expect(peak.right.up - peak.left.up).toBeGreaterThan(12);
    for (const side of ["left", "right"] as const) {
      const base = side === "left" ? left : right;
      const { shoulder, elbow, wrist } = armJoints(base, side, peak[side], peak);
      expect(shoulder.y - elbow.y).toBeGreaterThan(40);
      expect(elbow.y - wrist.y).toBeGreaterThan(70);
      expect(peak[side].fold).toBeLessThan(samplePose(930, "stretch", 930)[side].fold);
    }
  });

  it("keeps the support pose on both sides in every hands-free action", () => {
    const idle = restPose();
    const stationary = actions.filter(action => !gestures.some(key => key === action));
    expect(stationary.filter(action => !isKaomoji(action))).toHaveLength(15);
    expect(stationary.filter(isKaomoji)).toHaveLength(8);
    for (const action of stationary) {
      for (let ms = 0; ms < durations[action]; ms += 92) {
        const p = samplePose(900 + ms, action, ms);
        expect(p.left).toEqual(idle.left);
        expect(p.right).toEqual(idle.right);
      }
    }
  });

  it("returns through the resting position before starting a different hand gesture", () => {
    const player = new MascotPlayer();
    player.play("read");
    const page = player.advance(2000);
    player.play("hat");
    expect(player.frame().pose).toEqual(page.pose);
    const lowering = player.advance(115);
    expect(lowering.pose.book).toBeGreaterThan(0);
    expect(lowering.pose.left.grip).toBe(0);
    const catching = player.advance(580);
    expect(catching.pose.book).toBe(0);
    expect(catching.pose.left.grip).toBeGreaterThan(0);
    expect(player.advance(4000).action).toBeNull();
  });

  it("samples the same pose when paused, scrubbed or played at another frame rate", () => {
    const player = new MascotPlayer();
    player.play("bunny");
    for (let i = 0; i < 100; i++) player.advance(9);
    const pose = player.frame().pose;
    expect(player.advance(0).pose).toEqual(pose);
    expect(player.seek("bunny", 900).pose).toEqual(pose);
    expect(player.seek("bunny", 1e6).elapsed).toBe(durations.bunny);
    expect(player.seek(null, -10).elapsed).toBe(0);
  });

  it("lets her eyes find the visitor before her head turns", () => {
    const player = new MascotPlayer();
    player.lookAt({ x: 634, y: 201 });
    const early = player.advance(84).pose;
    const later = player.advance(461).pose;
    expect(early.gazeX).toBeGreaterThan(0.7);
    expect(early.tilt).toBeLessThan(2);
    expect(later.tilt).toBeGreaterThan(4);
    player.lookAt();
    expect(player.advance(1350).pose.gazeX).toBeLessThan(0.05);
  });

  it("looks up with a smile on approach and softens after the visitor leaves", () => {
    const player = new MascotPlayer();
    player.lookAt({ x: 370, y: 133 });
    const hello = player.advance(800).pose;
    expect(hello.nod).toBeLessThan(-3);
    expect(hello.sparkle).toBeGreaterThan(0.6);
    expect(hello.smile).toBeGreaterThan(0.4);
    player.lookAt();
    expect(player.advance(900).pose.smile).toBeLessThan(0.02);
  });

  it("follows the side being petted and keeps moving until release", () => {
    const player = new MascotPlayer();
    player.play("pat");
    player.pet({ x: 290, y: 133 });
    const a = player.advance(1000);
    player.pet({ x: 470, y: 133 });
    const b = player.advance(260);
    expect(b.pose.tilt).toBeGreaterThan(a.pose.tilt + 6);
    expect(b.pose.joy).toBeGreaterThan(a.pose.joy);
    const held = player.advance(5500);
    expect(held.action).toBe("pat");
    expect(held.pose.lidL).toBe(1);
    expect(held.pose.patTime).toBe(6760);
    expect(held.pose.toeL).not.toBe(b.pose.toeL);
    player.pet();
    const peek = player.advance(550);
    expect(peek.pose.lidL).toBeGreaterThan(peek.pose.lidR);
    expect(player.advance(1000).action).toBeNull();
  });

  it("drops a held pet on manual interruption and on seeking", () => {
    const player = new MascotPlayer();
    player.play("pat");
    player.pet({ x: 425, y: 97 });
    player.advance(8000);
    player.play("hat");
    const next = player.advance(1630);
    expect(next.pose.right.grip).toBe(1);
    expect(next.pose.patTime).toBe(0);
    player.play("pat");
    player.pet({ x: 381, y: 95 });
    player.seek("pat", 1200);
    expect(player.advance(1600).action).toBeNull();
  });

  it("pauses the butterfly at her moving fingertip, then lets it fly away", () => {
    for (let t = 3810; t <= 4800; t += 16) {
      const pose = samplePose(t, "butterfly", t);
      const joint = armJoints(right, "right", pose.right, pose);
      const tip = rightFingertip(joint);
      const local = rotatePoint(tip, joint.wrist, -joint.hand);
      // The painted tip sits about 48 px above the cuff after foreshortening.
      expect(local.x - joint.wrist.x).toBeCloseTo(7.5, 0);
      expect(joint.wrist.y - local.y).toBeCloseTo(48, 0);
      expect(flightAt(t, tip)).toEqual(tip);
      expect(pose.right.palm).toBe(1);
      expect(pose.right.fold).toBeGreaterThan(0.8);
      expect(pose.left).toEqual(restPose().left);
      expect(tip.x).toBeGreaterThan(513);
      expect(tip.y).toBeGreaterThan(155);
    }
    for (let t = 1; t <= 5970; t++) {
      const now = flightAt(t);
      const prev = flightAt(t - 1);
      if (Math.hypot(now.x - prev.x, now.y - prev.y) > 1) throw new Error("Jump at " + t);
    }
    expect(flightAt(5900).x).toBeGreaterThan(710);
  });

  it("keeps the sneeze, wink and rabbit reactions distinct", () => {
    const wink = samplePose(840, "blink", 840);
    expect(wink.lidL).toBe(1);
    expect(wink.lidR).toBe(0);
    const before = samplePose(790, "sneeze", 790);
    const after = samplePose(1220, "sneeze", 1220);
    expect(after.nod - before.nod).toBeGreaterThan(17);
    expect(after.lidR).toBe(1);
    expect(samplePose(226, "bunny", 226).bunnyLift).toBeGreaterThan(14);
    expect(samplePose(760, "bunny", 760).bunnyLift).toBeLessThan(2);
    expect(samplePose(1150, "bunny", 1150).bunnyLift).toBeGreaterThan(10);
  });

  it("keeps the buckle and bag in place through both hops and the return to rest", () => {
    const resting = satchelJoints(restPose());
    for (const ms of [0, 1, 110, 242, 436, 760, 1150, 1350, 2360, durations.bunny]) {
      const pose = samplePose(ms, "bunny", ms);
      const bag = satchelJoints(pose);
      expect(bag.end).toEqual(resting.end);
      expect(bag.tuck).toBe(0);
      expect(bag).toEqual(satchelJoints({ ...pose, earL: 0, earR: 0, bunnyTilt: 0, bunnyLift: 0, bunnyEyes: 0 }));
    }
  });

  it("slides the bag back with the strap when a book is interrupted by a hop", () => {
    const player = new MascotPlayer();
    const start = satchelJoints(player.seek("read", 1710).pose);
    expect(start.dx).toBeGreaterThan(0);
    player.play("bunny");
    let previous = start;
    for (let ms = 0; ms < 320; ms += 4) {
      const bag = satchelJoints(player.advance(4).pose);
      expect(bag.dx).toBeLessThanOrEqual(previous.dx);
      expect(Math.hypot(bag.end.x - previous.end.x, bag.end.y - previous.end.y)).toBeLessThan(2);
      previous = bag;
    }
    expect(previous.end).toEqual(satchelJoints(restPose()).end);
  });

  it("keeps the moving jaw over the collar opening through head turns and bounces", () => {
    for (const action of actions) {
      for (let ms = 0; ms < durations[action]; ms += 31) {
        const x = Math.sin(ms / 330), y = Math.cos(ms / 400);
        const focus = { ...atRest, face: { x, y }, touch: { x, y }, presence: 1, close: 1, stroke: 1 };
        const pose = samplePose(3078 + ms, action, ms, focus, "lively");
        const { left, right, chin, collarL, collarR } = neckJoints(pose);
        const overlap = Math.min(right.x, collarR.x) - Math.max(left.x, collarL.x);
        // The painted opening is 32 px wide, with its V at y = 269.
        if (!(overlap > 21 && chin.x >= collarL.x - 2 && chin.x < collarR.x && chin.y > 241 && chin.y < 271)) {
          throw new Error(action + " detached jaw at " + ms + "ms");
        }
      }
    }
  });

  it("keeps looks and expressions bounded as each action begins and ends", () => {
    const focus = { ...atRest, eyes: { x: 1, y: 1 }, face: { x: 1, y: 1 }, presence: 1, close: 1 };
    for (const action of actions) {
      const last = durations[action];
      for (const t of [0, 1, 17, 100, 173, 260, last - 145, last - 15, last - 1, last]) {
        const pose = samplePose(4170 + t, action, t, focus);
        for (const value of [pose.blush, pose.smile, pose.sparkle, pose.lidL, pose.lidR]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("prioritizes the rabbit over the sleeve and leaves the margins clear", () => {
    expect(mascotHit({ x: 386, y: 160 })).toBe("head");
    expect(mascotHit({ x: 444, y: 401 })).toBe("bunny");
    expect(mascotHit({ x: 349, y: 338 })).toBe("sleeve");
    expect(mascotHit({ x: 334, y: 681 })).toBe("shoes");
    expect(mascotHit({ x: 115, y: 395 })).toBeNull();
    expect(mascotHit({ x: 630, y: 708 })).toBeNull();
  });
});

describe("painted eyelids", () => {
  it("keeps the painted iris at rest and raises only the lower rim on an upward glance", () => {
    expect(gazeFrame(restPose())).toEqual({ dx: 0, dy: 0, look: 0, rise: 0 });
    const sideways = gazeFrame({ gazeX: -1, gazeY: 0 });
    expect(sideways).toMatchObject({ look: 1, rise: 0 });
    expect(gazeFrame({ gazeX: 0, gazeY: 1 }).rise).toBe(0);
    expect(gazeFrame({ gazeX: 0, gazeY: -0.09 }).look).toBeCloseTo(0.5);
    expect(gazeFrame({ gazeX: 3, gazeY: -3 })).toEqual(gazeFrame({ gazeX: 1, gazeY: -1 }));
  });

  it("clears the stationary iris before the butterfly crosses overhead, even on blink recovery", () => {
    const before = gazeFrame(samplePose(1830, "butterfly", 1830));
    const after = gazeFrame(samplePose(2570, "butterfly", 2570));
    expect(before.dx).toBeLessThan(-2);
    expect(after.dx).toBeGreaterThan(1);
    for (let t = 1600; t <= 2650; t += 10) {
      const { look, rise, dy } = gazeFrame(samplePose(t, "butterfly", t));
      expect(look).toBe(1);
      expect(rise).toBeGreaterThan(-dy * 0.5);
      expect(rise).toBeLessThan(-dy * 0.85);
    }
  });

  it("keeps the original open eye, follows a downward glance and fades the crease before closing", () => {
    for (const side of [-1, 1] as const) {
      const open = lidFrame(restPose(), side);
      const reading = lidFrame({ ...restPose(), gazeY: 1 }, side);
      const shut = lidFrame({ ...restPose(), lidL: 1, lidR: 1 }, side);
      const smile = lidFrame({ ...restPose(), lidL: 1, lidR: 1, smile: 1 }, side);
      expect(open.cover).toBe(0);
      expect(reading.gap).toBeLessThan(open.gap);
      expect(reading.fold).toBeGreaterThan(0);
      expect(shut).toMatchObject({ cover: 1, fold: 0, gap: 0, symbol: false });
      expect(smile).toMatchObject({ cover: 1, fold: 0, gap: 0, symbol: false });
      expect(shut.mid).toBeGreaterThan(shut.innerY);
      expect(smile.mid).toBeLessThan(smile.innerY);
    }
  });
});

describe("kaomoji expressions", () => {
  const peaks: Record<Kaomoji, number> = {
    kitty: 1130, raspberry: 990, dizzy: 1280, excited: 940,
    seethe: 1210, puzzled: 1260, bawl: 1180, siesta: 1720
  };
  const symbols = Object.keys(kaomojiDurations) as Kaomoji[];

  it.each(symbols)("%s has no exposed iris or crease during symbol playback and interruption", id => {
    const check = (p: Pose) => {
      for (const side of [-1, 1] as const) {
        const lid = lidFrame(p, side);
        if (id === "raspberry" && side > 0) {
          if (lid.symbol || lid.foldIn) throw new Error("wink leaked onto the open eye");
        } else if (lid.symbol || lid.foldIn > 0) {
          if (lid.cover !== 1 || lid.fold || lid.gap) throw new Error("exposed eye behind " + id);
          if (lid.symbol && lid.foldIn !== 1) throw new Error("overlapping eyelid on " + id);
        }
      }
    };
    const peak = samplePose(0, id, peaks[id]);
    expect(lidFrame(peak, -1)).toMatchObject({ symbol: true, opening: 1 });
    expect(lidFrame(peak, 1).symbol).toBe(id !== "raspberry");
    for (let t = 0; t < durations[id]; t += 5) check(samplePose(0, id, t));
    const player = new MascotPlayer();
    player.seek(id, peaks[id]);
    player.play("peek");
    for (let i = 0; i < 45; i++) check(player.advance(5).pose);
  });

  it.each(symbols)("%s hides the original iris before opening its strokes", id => {
    const at = peaks[id];
    const pose = samplePose(at, id, at);
    expect(pose.kaomoji).toMatchObject({ id, time: at, eyes: 1, mouth: 1 });
    expect(pose.lidL).toBe(1);
    expect(pose.lidR).toBe(id === "raspberry" ? 0 : 1);
    for (let t = 1; t < durations[id]; t += 11) {
      const p = samplePose(4870 + t, id, t);
      const { eyes, mouth, beat } = p.kaomoji!;
      if ([eyes, mouth, beat].some(value => value < 0 || value > 1)) {
        throw new Error(id + " symbol out of range at " + t + "ms");
      }
      if (eyes >= 0.4 && (p.lidL < 1 || (id !== "raspberry" && p.lidR < 1))) {
        throw new Error(id + " overlapping iris at " + t + "ms");
      }
    }
  });

  it("winks before sticking out her tongue and puts it away before reopening the eye", () => {
    const wink = (t: number) => samplePose(t, "raspberry", t).kaomoji!;
    expect(wink(465).eyes).toBeGreaterThan(0.9);
    expect(wink(465).beat).toBe(0);
    expect(wink(920).beat).toBe(1);
    expect(wink(1620).beat).toBe(0);
    expect(wink(1620).eyes).toBe(1);
  });

  it("uses the normal release clock when switching symbols or reaching for a book", () => {
    const player = new MascotPlayer("lively");
    for (const id of symbols) {
      const before = player.seek(id, peaks[id]);
      expect(player.advance(0).pose).toEqual(before.pose);
      player.play(id === "kitty" ? "dizzy" : "peek");
      expect(player.frame().pose).toEqual(before.pose);
      const halfway = player.advance(110).pose;
      expect(halfway.kaomoji?.id).toBe(id);
      expect(halfway.kaomoji!.eyes).toBeLessThan(1);
      expect(halfway.lidL).toBe(1);
      expect(halfway.left.carry).toBe(0);
      expect(player.advance(115).pose.kaomoji).toBeUndefined();
      const next = player.advance(1100).pose;
      if (id === "kitty") expect(next.kaomoji?.id).toBe("dizzy");
      else {
        expect(next.kaomoji).toBeUndefined();
        expect(next.book).toBe(1);
      }
    }
  });

  it("scales movement by activity without changing the expression or scheduling it during idle", () => {
    const cat = (level: "quiet" | "normal" | "lively") => samplePose(910, "kitty", 910, atRest, level);
    expect(cat("quiet").tilt).toBeLessThan(cat("normal").tilt);
    expect(cat("normal").tilt).toBeLessThan(cat("lively").tilt);
    expect(cat("quiet").kaomoji).toEqual(cat("lively").kaomoji);
    for (const { sequence } of Object.values(routines)) expect(sequence.some(isKaomoji)).toBe(false);
  });
});

describe("facial reactions", () => {
  it("looks towards a sound before tilting, then turns back with a smile", () => {
    const before = samplePose(230, "curious", 230);
    const listening = samplePose(850, "curious", 850);
    const answer = samplePose(1920, "curious", 1920);
    expect(before.gazeX).toBeLessThan(-0.8);
    expect(before.tilt).toBeGreaterThan(-2);
    expect(listening.tilt).toBeLessThan(-8);
    expect(listening.wonder).toBeGreaterThan(0.8);
    expect(answer.tilt).toBeGreaterThan(5);
    expect(answer.smile).toBeGreaterThan(0.7);
  });

  it("rounds the cheeks between inhaling and exhaling, then relaxes", () => {
    const puff = (t: number) => samplePose(t, "puff", t);
    expect(puff(286).wonder).toBeGreaterThan(0.6);
    expect(puff(286).puff).toBeLessThan(0.05);
    expect(puff(1160).puff).toBe(1);
    expect(puff(1160).pout).toBe(1);
    expect(puff(1160).gazeX).toBeGreaterThan(0.8);
    expect(puff(2005).puff).toBeLessThan(0.18);
    expect(puff(2005).lidR).toBe(1);
    expect(puff(2480).smile).toBeGreaterThan(0.75);
    expect(puff(2480).puff).toBe(0);
  });

  it("times each laugh to a smaller bounce, and follows the stars with open eyes", () => {
    const laughs = [680, 1120, 1690].map(t => samplePose(t, "giggle", t));
    expect(laughs.every(p => p.lidL === 1 && p.lidR === 1 && p.laugh > 0.9)).toBe(true);
    expect(laughs[0].joy).toBeGreaterThan(laughs[1].joy);
    expect(laughs[1].joy).toBeGreaterThan(laughs[2].joy);
    const left = samplePose(710, "stargaze", 710);
    const right = samplePose(1470, "stargaze", 1470);
    expect(left.star).toBeGreaterThan(0.7);
    expect(left.gazeX).toBeLessThan(-0.8);
    expect(right.gazeX).toBeGreaterThan(0.8);
    expect(right.lidL + right.lidR).toBe(0);
    expect(samplePose(3270, "stargaze", 3270).star).toBe(0);
  });

  it("tracks both cheeks through head rotation, breathing, leaning and the shy nod", () => {
    for (const action of ["shy", "curious", "giggle", "greet", "puff", "peek"] as const) {
      for (let t = 0; t < durations[action]; t += 107) {
        const p = samplePose(t, action, t);
        for (const [x, y, hit] of [[340, 229, "leftCheek"], [399, 220, "rightCheek"], [380, 99, "head"]] as const) {
          const pos = rotatePoint({ x, y }, { x: 373, y: 244 }, radians(p.tilt));
          pos.x += p.tilt * 0.32 + p.lean * 2.2;
          pos.y += p.nod - p.breath * 0.72;
          expect(mascotHit(pos, p)).toBe(hit);
        }
      }
    }
    const nod = samplePose(2110, "shy", 2110);
    expect(nod.lidR).toBe(1);
    expect(nod.blush).toBe(1);
    expect(nod.nod).toBeGreaterThan(8);
  });

  it("stays in range at every activity level and releases to the uninterrupted idle clock", () => {
    for (const level of ["quiet", "normal", "lively"] as const) {
      for (const action of actions) {
        const duration = durations[action];
        for (let t = 0; t <= duration; t += 19) {
          const p = samplePose(3700 + t, action, t, atRest, level);
          const weights = [p.lidL, p.lidR, p.blush, p.smile, p.sparkle, p.star, p.laugh, p.puff, p.wonder, p.pout, p.joy, p.mist];
          if (!finite(p) || weights.some(v => v < 0 || v > 1)) throw new Error(level + " " + action + " at " + t);
        }
        const now = 3700 + duration;
        expect(samplePose(now, action, duration, atRest, level)).toEqual(samplePose(now, null, 0, atRest, level));
      }
    }
  });

  it("moves from surprise to laughter and a quiet smile", () => {
    expect(samplePose(0, "cheer", 190).wonder).toBe(1);
    expect(samplePose(0, "cheer", 712).joy).toBeGreaterThan(0.95);
    const calm = samplePose(0, "cheer", 2440);
    expect(calm.joy).toBe(0);
    expect(calm.smile).toBeGreaterThan(0.4);
  });

  it("peeks from a pout only when the bucket is empty", () => {
    const peek = samplePose(0, "empty", 1770);
    expect(peek.lidL).toBe(1);
    expect(peek.lidR).toBe(0);
    expect(peek.pout).toBe(1);
    expect(peek.mist).toBe(0);
    expect(samplePose(0, "worry", 1000).mist).toBe(1);
  });
});

describe("companion activity", () => {
  const levels = ["quiet", "normal", "lively"] as const;

  it.each(levels)("settles back into the %s idle pose and can be replayed by seeking", level => {
    const { signature, still } = routines[level];
    const player = new MascotPlayer(level);
    player.play(signature);
    const keyframe = player.advance(still);
    expect(player.seek(signature, still)).toEqual(keyframe);
    const end = player.advance(durations[signature] - still);
    expect(end.action).toBeNull();
    expect(end.pose).toEqual(samplePose(end.time, null, 0, atRest, level));
  });

  it("keeps both hands on the book while looking up and lowering it on interruption", () => {
    const player = new MascotPlayer("quiet");
    const reading = player.seek("peek", 1200).pose;
    const glance = player.seek("peek", 1940).pose;
    expect(glance.gazeY).toBeLessThan(reading.gazeY);
    expect(glance.bookLift).toBeGreaterThan(reading.bookLift);
    const hiding = player.seek("peek", 2890).pose;
    expect(hiding.bookLift).toBe(1);
    player.play("greet", "lively");
    expect(player.frame().pose).toEqual(hiding);
    let p = hiding;
    while (p.bookLift > 0) {
      const l = armJoints(left, "left", p.left, p);
      const r = armJoints(right, "right", p.right, p);
      checkBookGrips(l.wrist, r.wrist);
      expect(p.left.rise + p.right.curl).toBe(0);
      const next = player.advance(10).pose;
      expect(next.bookLift).toBeLessThan(p.bookLift);
      p = next;
    }
    expect(p.book).toBeGreaterThan(0.95);
    expect(player.advance(1350).pose.left.rise).toBe(1);
  });

  it("alternates feet with the rabbit and winks only on the greeting beat", () => {
    const hum = (t: number) => samplePose(t, "hum", t);
    expect(hum(515).legL).toBeGreaterThan(10);
    expect(hum(777).bunnyLift).toBeGreaterThan(12);
    expect(hum(1235).legR).toBeLessThan(-8);
    const hello = samplePose(1010, "greet", 1010, atRest, "lively");
    expect(hello.left.palm).toBe(1);
    expect(hello.right.curl).toBeGreaterThan(0.6);
    expect(hello.lidL).toBe(1);
    expect(hello.lidR).toBe(0);
    expect(samplePose(1700, "greet", 1700).lidL).toBe(0);
  });

  it("responds differently to the same approach and held touch in each mode", () => {
    const reactions = levels.map(level => {
      const player = new MascotPlayer(level);
      player.lookAt({ x: 370, y: 201 });
      const near = player.advance(360).pose;
      player.play("pat");
      player.pet({ x: 380, y: 104 });
      const cuddle = player.advance(950).pose;
      expect(player.advance(2400).action).toBe("pat");
      player.pet();
      expect(player.advance(1500).action).toBeNull();
      return { near, cuddle };
    });
    const [quiet, normal, lively] = reactions;
    expect(quiet.near.blush).toBeGreaterThan(normal.near.blush);
    expect(normal.near.nod).toBeGreaterThan(lively.near.nod);
    expect(lively.near.lidL).toBeGreaterThan(lively.near.lidR);
    expect(quiet.cuddle.nod).toBeGreaterThan(normal.cuddle.nod);
    expect(lively.cuddle.nod).toBeLessThan(normal.cuddle.nod);
    expect(lively.cuddle.legR).toBeLessThan(-10);
    expect(quiet.cuddle.joy).toBe(0);
    expect(lively.cuddle.joy).toBeGreaterThan(normal.cuddle.joy);
    expect(lively.cuddle.lidR).toBe(0);
    expect(normal.cuddle.lidR).toBe(1);
    expect(quiet.cuddle.lidR).toBe(1);
  });

  it("keeps quiet idle and cycles the other two repertoires on distinct clocks", () => {
    const quiet = new IdleSequence("quiet");
    const normal = new IdleSequence("normal");
    const lively = new IdleSequence("lively");
    expect(quiet.advance(3600000)).toBeNull();
    expect(normal.advance(5000)).toBeNull();
    expect(lively.advance(5000)).toBe("butterfly");
    expect(lively.advance(5000)).toBeNull();
    lively.defer();
    expect(lively.advance(1000)).toBeNull();
    expect(lively.advance(5000)).toBe("blink");
    expect(normal.advance(10000)).toBe("read");
    for (const level of ["normal", "lively"] as const) {
      const sequence = new IdleSequence(level);
      const cycle = routines[level].sequence;
      const observed = Array.from({ length: cycle.length + 1 }, () => sequence.advance(30000));
      expect(observed).toEqual([...cycle, cycle[0]]);
      expect(observed).not.toContain("empty");
      expect(observed).not.toContain("cheer");
    }
  });
});
