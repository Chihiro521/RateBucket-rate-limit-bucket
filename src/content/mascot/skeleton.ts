import { type Artwork, type Cutout, type Ink, gradient, oval, raisedIndex, rotateAt, rotatePoint, shape, stamp } from "./artwork";
import { clamp, ease, radians, type Arm, type Point, type Pose, type Side } from "./motion";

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

// The hip is hidden by the dress. Project its arc into the image plane,
// then hinge the shin at the displaced kneecap, well above the sock.
export function legJoints(side: Side, p: Pose) {
  const base = seatedLegs[side];
  const left = side === "left";
  const kick = left ? p.legL : p.legR;
  const lift = clamp((left ? p.kneeL : p.kneeR) + 0.22 * Math.abs(kick), 0, 11);
  const thigh = radians(clamp(p.sway + 0.13 * (p.legL + p.legR) + 0.1 * kick, -10.5, 10.5));
  const knee = rotatePoint(base.knee, base.hip, thigh);
  knee.y -= lift;
  const shin = radians(kick * 0.62) + 0.19 * thigh;
  const length = 1 - 0.043 * clamp((kick / 12) ** 2);
  const ankle = rotatePoint({
    x: knee.x + base.ankle.x - base.knee.x,
    y: knee.y + (base.ankle.y - base.knee.y) * length
  }, knee, shin);
  const shoe = shin + radians(left ? p.toeL : p.toeR);
  const toe = rotatePoint({
    x: ankle.x + base.toe.x - base.ankle.x, y: ankle.y + base.toe.y - base.ankle.y
  }, ankle, shoe);
  return { base, knee, ankle, toe, thigh, shin, shoe, length, lift };
}

type Leg = ReturnType<typeof legJoints>;

function leg(c: Ink, art: Artwork, left: boolean, joints: Leg): void {
  const { base, knee, ankle, thigh, shin, shoe, length, lift } = joints;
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
  c.scale(1, length);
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

export function seatedLegsAndSkirt(c: Ink, art: Artwork, p: Pose): void {
  const left = legJoints("left", p), right = legJoints("right", p);
  stamp(c, art.lining);
  leg(c, art, false, right);
  leg(c, art, true, left);
  stamp(c, p.left.rise || p.left.carry ? art.uncoveredSkirt : art.skirtBase);
  // Only the central fold rests on the knees. Leave the outside edge
  // held down by the palms and the satchel.
  c.save();
  c.translate((left.knee.x - left.base.knee.x + right.knee.x - right.base.knee.x) * 0.079,
    -0.19 * (left.lift + right.lift));
  rotateAt(c, { x: 325, y: 490 }, radians((left.lift - right.lift) * 0.17));
  stamp(c, art.lace);
  c.restore();
}

export function touchesLeg(point: Point, p: Pose): boolean {
  for (const side of ["left", "right"] as const) {
    const { ankle, knee, toe, shoe } = legJoints(side, p);
    const foot = rotatePoint(point, toe, -shoe);
    if (((foot.x - toe.x) / 39) ** 2 + ((foot.y - toe.y) / 31) ** 2 <= 1) return true;
    const t = clamp((point.y - knee.y) / (ankle.y - knee.y), 0, 1.29);
    if (point.y <= ankle.y + 38 && Math.abs(point.x - (knee.x + (ankle.x - knee.x) * t)) < 31) return true;
  }
  return false;
}

function chestShift(p: Pose): number {
  return clamp(-0.42 * p.breath + 0.12 * p.nod, -3.4, 2.6);
}

function chestAngle(p: Pose): number {
  return radians(clamp(p.lean * 0.94, -2.45, 2.45));
}

// The collar follows a strong lift while the jacket stays anchored at the waist.
function chestScale(p: Pose): number {
  return 1 + 0.0038 * clamp(0.72 * p.breath - p.nod - 3, 0, 15);
}

// Lean from the waist, keeping both supporting palms planted.
export function chestTransform(c: Ink, p: Pose): void {
  c.translate(0, chestShift(p));
  rotateAt(c, waist, chestAngle(p));
  c.translate(0, waist.y);
  c.scale(1, chestScale(p));
  c.translate(0, -waist.y);
}

// Use the same translation for the hat grips, the painted head and its hit area.
function headTranslation(p: Pose, point?: Point): Point {
  return {
    x: (point?.x ?? 0) + p.tilt * 0.32 + p.lean * 2.2,
    y: (point?.y ?? 0) + p.nod - p.breath * 0.72
  };
}

export function headPoint(point: Point, pose: Pose): Point {
  const offset = headTranslation(pose);
  return rotatePoint({ x: point.x - offset.x, y: point.y - offset.y }, neck, -radians(pose.tilt));
}

export function headPosition(point: Point, pose: Pose): Point {
  return headTranslation(pose, rotatePoint(point, neck, radians(pose.tilt)));
}

export function headTransform(c: Ink, p: Pose): void {
  const offset = headTranslation(p);
  c.translate(offset.x, offset.y);
  rotateAt(c, neck, radians(p.tilt));
}

// The jaw moves with the skull, the V of the collar moves with the chest.
// Express both in chest coordinates so the join also follows a blended pose.
export function neckJoints(p: Pose) {
  const jaw = (x: number, y: number) => {
    const q = headTranslation(p, rotatePoint({ x, y }, neck, radians(p.tilt)));
    const local = rotatePoint({ x: q.x, y: q.y - chestShift(p) }, waist, -chestAngle(p));
    return { x: local.x, y: waist.y + (local.y - waist.y) / chestScale(p) };
  };
  return {
    left: jaw(367.5, 249.9), chin: jaw(372, 251), right: jaw(399, 239.5),
    collarL: { x: 367.5, y: 255.8 }, collarR: { x: 399.2, y: 249.8 }
  };
}

// Let the neck run underneath the jaw and both sides of the collar. On
// a deep nod the upper ends stay tucked inside the head, never inverted.
export function throat(c: Ink, p: Pose): void {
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
  // Shading follows the chin rather than staying at the collar when she jumps.
  c.translate(chin.x, chin.y);
  c.rotate(radians(p.tilt) - chestAngle(p));
  shape(c, "M-28 -25H38V-16Q20 -2 4 8Q-13 5 -28 -6Z",
    gradient(c, 0, -4, 3, 8, "#753827cf", "#a15a3c94", "#ac674517"));
  c.restore();
  shape(c, edgeL + edgeR, null, "#6b3929", 1.4);
  c.restore();
}

export function hair(c: Ink, art: Artwork, p: Pose): void {
  // Two loose details trail behind the head. Keep the fringe and eyes together.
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

export function bow(c: Ink, art: Artwork, p: Pose): void {
  stamp(c, art.jacket);
  for (const side of ["left", "right"] as const) {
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

// Only a book can move the bag. The toy has its own pivot within that frame.
export function satchelJoints(p: Pose, tuck = ease(p.left.carry, 0.03, 0.52) * (1 - 0.6 * p.bookLift)) {
  const top = rotatePoint({ x: strapTop.x, y: waist.y + (strapTop.y - waist.y) * chestScale(p) }, waist, chestAngle(p));
  top.y += chestShift(p);
  const dx = 17 * tuck, dy = 4 * tuck, angle = 0.11 * tuck;
  const end = rotatePoint(buckle, hinge, angle);
  return { top, end: { x: end.x + dx, y: end.y + dy }, dx, dy, angle, tuck };
}

type Satchel = ReturnType<typeof satchelJoints>;

export function shoulderStrap(c: Ink, art: Artwork, bag: Satchel): void {
  // Start where the upper, painted part of the strap leaves the jacket.
  // The overlap stays inside the band when the book pushes it sideways.
  c.save();
  c.beginPath();
  c.rect(350, bag.top.y - 1.5, 106, 64);
  c.clip();
  sleeve(c, art.strap, strapTop, buckle, bag.top, bag.end, 1);
  c.restore();
}

export function rabbit(c: Ink, art: Artwork, p: Pose, bag: Satchel, detached = false): void {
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

export function toy(c: Ink, art: Artwork, p: Pose): void {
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

function curlingHand(c: Ink, a: Arm, left: boolean): void {
  // Palm towards the collar, with the pinky closing first. Project the
  // knuckles at separate heights so the fingertips fold behind the hand.
  const turn = ease(a.rise, 0.01, 0.5);
  const flex = (delay: number) => ease(a.curl, delay, 0.68 + delay);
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
  const width = 0.53 + 0.16 * unfurl + (left ? 0.26 : 0.30) * turn;
  c.scale((left ? 1 : -1) * width, 0.93 + 0.07 * unfurl);
  const skin = gradient(c, -11, -35, 9, 1, "#ffebd3", "#fff0de", "#ffdec6", "#e8a482");
  // The thumb curls to the far side as the outer knuckle rolls in.
  shape(c, `M-9.6 7C-9 -3 -16 -7 -17.7 -14
    Q${-20 - 5 * spread} -19 ${-17 - spread * 7.5} ${thumb + 2}
    C${-16 - spread * 9} ${thumb - 2} ${-14 - spread * 5} ${thumb - 2} ${-13.4 - spread * 3} ${thumb + spread * 2}
    Q${-13 - 3 * spread} ${thumb + 4 * spread} ${-14 + spread} ${web}
    Q${-14 + tuck} -28 ${-12 + tuck} ${index + 6}
    C${-12 + tuck} ${index} ${-9 + tuck} ${index - 2} ${-5 + tuck} ${index + 1.4}
    Q${-1.5 + tuck} ${middle - 2.5} ${3 + tuck} ${middle + 1.6}
    Q${9 + tuck} ${ring - 1.7} ${11 + tuck} ${ring + 3.7}
    C${14 + tuck} ${small + 0.6} 16.8 ${small + 4.2} 16 ${small + 7}
    L15.2 -17Q14.8 -13 11 -7Q9 -3 9.3 6Z`,
    skin, "#905438", 1.36);
  shape(c, `M-14 ${web}Q-14 -18 -10 -13Q-14 -13 -16 -16Q-15 -12 -12 -9
    Q-5 -3 11 -10Q8 -4 9 4L-9 4C-8 -4 -16 -8 -17 -13Q-19 -20 -14 ${web}Z`, "#ca6c4e49");
  shape(c, `M-13.4 ${web}Q-14 -17 -9.2 -12.6Q-15.4 -16 -14.7 ${web}Z`, "#aa6047b5");
  shape(c, `M${-17 - spread * 6.5} ${thumb + 4.4}q0 -3 2.6 -4q-1.5 2 -0.8 5Z`, "#fff2e5");
  // A tapered crease trails from each knuckle as the fingers uncurl.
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

export type Joint = {
  shoulder: Point;
  elbow: Point;
  wrist: Point;
  hand: number;
  roll: number;
};

type Segment = Pick<Artwork["left"], "shoulder" | "elbow" | "wrist">;
const between = (a: number, b: number, t: number) => a + (b - a) * t;
const length = (from: Point, to: Point) => Math.hypot(to.y - from.y, to.x - from.x);

// Measure angles from the hanging arm, increasing toward the outside. A
// forearm can then fold past vertical toward the hat without changing sides.
function polar(from: Point, to: Point, side: number): number {
  const a = Math.atan2(side * (to.x - from.x), to.y - from.y);
  return a < -Math.PI / 2 ? a + Math.PI * 2 : a;
}

function along(start: Point, side: number, angle: number, radius: number): Point {
  return { x: start.x + side * Math.sin(angle) * radius, y: start.y + Math.cos(angle) * radius };
}

function readingArm(segment: Segment, side: Side, k: number, p: Pose): Joint {
  const left = side === "left";
  const { shoulder, elbow, wrist } = segment;
  const gather = ease(k, left ? 0 : 0.05, left ? 0.49 : 0.55);
  const turn = Math.sin(Math.PI * p.page);
  const inwards = left ? 1 : -1;
  const raise = p.bookLift * ease(k, 0.55, 0.92);
  const arc = Math.sin(raise * Math.PI);
  const roll = radians(p.bookRoll * p.book);
  const lift = p.book * (6 + 1.15 * p.breath + 2.8 * turn);
  // Both hands carry one rigid book. Anchor each wrist to a point on
  // its lower edge and allow a small, shared roll about the spine.
  const mid = 356 + 10 * raise + 6 * arc + 1.9 * p.book * Math.sin(radians(p.tilt * 9));
  const grip = {
    x: between(wrist.x, mid - inwards * 62.5 * Math.cos(roll), gather),
    y: wrist.y - 31 * k - lift + 4.8 * Math.sin(Math.PI * k) - 137 * raise - inwards * 62.5 * Math.sin(roll)
  };
  // Her forearms point towards the viewer as they pass elbow height.
  // Let them foreshorten instead of driving the elbows up and out.
  const cradle = ease(raise, 0, 0.39) - ease(raise, 0.48, 0.99);
  const tuck = ease(raise, 0.44, 1);
  const reach = Math.sin(Math.PI * gather);
  return {
    shoulder,
    elbow: {
      x: between(elbow.x, left ? 296 : 447, gather) - inwards * (4 * reach + (left ? 28 : 17) * cradle + 10 * tuck),
      y: between(elbow.y, left ? 370 : 368, k) - lift * 0.33 + 4 * tuck - inwards * 19 * Math.sin(roll)
    },
    wrist: grip,
    hand: -inwards * radians(143 * ease(k, 0, 0.32)) + roll,
    roll: 0
  };
}

export function armJoints(segment: Segment, side: Side, arm: Arm, p: Pose): Joint {
  const sign = side === "left" ? -1 : 1;
  const { shoulder, elbow, wrist } = segment;
  if (arm.carry > 0) return readingArm(segment, side, arm.carry, p);
  const k = arm.rise;
  if (k <= 0) return { shoulder, elbow, wrist, hand: 0, roll: 0 };
  // Offsets already carry their animation weight. Recover the end pose for
  // interpolation in joint angles, avoiding a straight line through the torso.
  const endElbow = { x: elbow.x + sign * arm.elbowOut / k, y: elbow.y - arm.elbowUp / k };
  const grip = arm.grip > 0;
  let endWrist: Point;
  if (grip) {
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
  const start = polar(elbow, wrist, sign);
  // To celebrate the forearm rolls towards the chest, travelling through
  // the lap side of the arc instead of swinging out past the shoulders.
  const inward = arm.curl > 0;
  const finish = inward
    ? Math.atan2(sign * (endWrist.x - endElbow.x), endWrist.y - endElbow.y)
    : polar(endElbow, endWrist, sign);
  const lower = between(start, finish, k + (grip ? 0.11 : inward ? 0.034 : 0.063) * arc);
  // Clear the seat as the elbows bend towards the viewer. Without this
  // early foreshortening the fingertips dip below the cushion on the way in.
  const scoop = inward ? (1 - (1 - clamp(k / 0.18)) ** 2) * (1 - ease(k, 0.18, 0.46)) : 0;
  const depth = (grip ? 0.425 : inward ? 0.268 : 0.165) * arc * arc + 0.298 * scoop;
  const reach = between(length(elbow, wrist), length(endElbow, endWrist), k) * (1 - depth);
  const palm = along(bend, sign, lower, reach);
  if (inward) {
    const release = (radians(60) - start) * (1 - ease(k, 0.03, 0.33));
    return {
      shoulder: base, elbow: bend, wrist: palm,
      hand: -sign * (Math.PI + lower + release + radians(arm.hand)),
      roll: 0
    };
  }
  // Roll off the seat on the heel of the hand. At first the fingers
  // follow the resting palm, then the wrist takes over as the arm turns.
  const roll = -sign * (lower - start) * 0.42;
  const resting = sign * radians(grip ? 122 : 93) + roll;
  const turn = -sign * (radians(arm.hand) + lower - finish) + (grip ? radians(p.tilt * k) : 0);
  return {
    shoulder: base, elbow: bend, wrist: palm,
    hand: between(resting, turn, ease(k, 0.08, 0.52)), roll
  };
}

// Knuckle order follows the wave artwork, index to little finger. Flex shortens
// the projected length only. The index stays extended for the butterfly.
const fingerMotion = [
  { length: 0.81, thickness: 1.18, flex: 0, fan: 0, bend: 0, tuck: 11 },
  { length: 0.835, thickness: 1.16, flex: 0.26, fan: -1, bend: 4, tuck: 0 },
  { length: 0.81, thickness: 1.18, flex: 0.31, fan: -0.5, bend: 7, tuck: -10 },
  { length: 0.78, thickness: 1.2, flex: 0.425, fan: -1, bend: 10, tuck: -26 }
];

export function palmPose(a: Arm) {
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

function openHand(c: Ink, art: Artwork, j: Joint, a: Arm, sign: number, pressed: number): void {
  const { x, y } = wavingPalm;
  const { width, height, tucked, gathered, fold } = palmPose(a);
  // Follow the heel of the resting hand until the wrist lifts clear.
  c.translate(-sign * 1.4 * pressed, 1.4 * pressed);
  c.rotate(j.hand + sign * (0.087 * pressed - 0.046 * tucked));
  c.scale(-sign * width, height);
  c.translate(-x, -y);

  // Move the knuckles closer across the palm when edge on. Keep each
  // finger's thickness independent of the distance between the knuckles.
  const across = -0.404;
  const dx = Math.cos(across), dy = Math.sin(across);
  for (const [i, finger] of art.fingers.entries()) {
    const { base, tip } = finger;
    const d = fingerMotion[i];
    const inset = 0.395 * pressed * (dx * (base.x - x) + dy * (base.y - y));
    const angle = Math.atan2(tip.y - base.y, tip.x - base.x);
    const swing = radians(d.fan + d.bend * fold + d.tuck * gathered);
    c.save();
    c.translate(base.x - dx * inset, base.y - dy * inset);
    c.rotate(angle - swing);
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

  // The thumb rolls across the palm before the fingers fan out.
  c.translate(455 - 6 * tucked - 34 * pressed, 450 + 4 * tucked + 21 * pressed);
  c.rotate(radians(-60 * tucked - 15 * pressed));
  c.scale(1.08 + 0.15 * pressed, 0.95 - 0.13 * tucked);
  c.translate(-455, -450);
  stamp(c, art.raisedHand.thumb);
}

export function rightFingertip(j: Joint): Point {
  // The palm is fully turned throughout approach, contact and departure.
  const { base, tip } = raisedIndex;
  const reach = fingerMotion[0].length;
  const { x, y, width, height } = wavingPalm;
  return rotatePoint({
    x: j.wrist.x + (x - between(base.x, tip.x, reach)) * width,
    y: j.wrist.y + (between(base.y, tip.y, reach) - y) * height
  }, j.wrist, j.hand);
}

// The palm turns more slowly when reaching for the book. Bring the complete
// moving sleeve in before uncovering the background behind the resting one.
export function sleeveBlend(a: Arm) {
  const t = a.carry > 0 ? a.carry / 0.036 : a.rise / 0.02;
  // The resting painting includes the fingers. Exchange the two silhouettes
  // while the wrist is still planted, before the palm rolls towards the viewer.
  const swap = a.carry === 0 && a.grip === 0 && a.curl === 0 ? t * 2.5 : t;
  return {
    support: 1 - ease(swap, 0.5, 1),
    moving: ease(swap, 0, 0.5),
    pressed: 1 - ease(t, 0.6, 5)
  };
}

// In painting space the upper sleeve is about 96 px across and the
// forearm 86–92 px. Retain the fabric as the arm lifts away from the skirt.
export function sleeveFit(j: Joint, side: Side, a: Arm) {
  const { support, moving, pressed } = sleeveBlend(a);
  return {
    support, moving, pressed,
    elbow: { x: j.elbow.x + (side === "left" ? 10 : -10) * pressed, y: j.elbow.y },
    upperWidth: 0.66 + 0.014 * pressed,
    lowerWidth: a.grip > 0 ? 0.68 : a.carry > 0 ? 0.665 + 0.02 * pressed : 0.694,
    cuffDepth: a.grip > 0 ? 41 : a.carry > 0 ? 0 : 34
  };
}

export function sleeve(c: Ink, art: Cutout, a: Point, b: Point, from: Point, to: Point, width: number, cuff = 0): void {
  const size = length(a, b);
  const reach = length(from, to);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const rim = Math.abs(width) * cuff;
  c.save();
  c.translate(from.x, from.y);
  c.rotate(Math.atan2(to.y - from.y, to.x - from.x));
  // A turned wrist foreshortens the pleats, not the button. Join the two
  // projections inside the fold just above the cuff.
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

// Continue the lining from the side of the dress to the inside of the
// arm. A low elbow keeps more cloth in the armpit than an overhead reach.
function underarm(c: Ink, art: Artwork, j: Joint, elbow: Point, flip: number, a: Arm): void {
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

export function upperArm(c: Ink, art: Artwork, side: Side, j: Joint, pose: Pose): void {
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
  // The collar follows the chest, while the elbow and hand move in world
  // space. Keep this clip local to the upper sleeve, including during a turn.
  const world = c.getTransform();
  chestTransform(c, pose);
  c.clip(art.sleeveOpening);
  c.setTransform(world);
  const flip = side === "left" ? -1 : 1;
  underarm(c, art, j, elbow, flip, a);
  sleeve(c, art.upper, { x: 722, y: 460 }, { x: 732, y: 565 }, j.shoulder, elbow, flip * upperWidth);
  c.restore();
}

export function forearm(c: Ink, art: Artwork, side: Side, j: Joint, a: Arm): void {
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
    const grip = hatGrip[side];
    sleeve(c, art.hatSleeves[side], grip.cuff, grip.elbow, j.wrist, elbow, lowerWidth, cuffDepth);
  } else if (a.carry > 0) {
    // Keep the cuff round as the forearm points towards the viewer.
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
    // The painted cuff follows the wrist. Rotate partway toward the
    // elbow so its button stays on the outside as the book lifts.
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
