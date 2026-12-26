import type { Reward } from "../../storage/companion";
import { gradient, oval, rotatePoint, shape, stamp, type Artwork, type Ink } from "./artwork";
import { blink, clamp, ease, hold, radians, shut, spring, swing } from "./curves";
import type { Point, Pose, Side } from "./motion";
import { headPosition, type armJoints } from "./skeleton";

type Target = Point & { radius: number };
export type Story = {
  id: Reward;
  time: number;
  response: number | null;
  opened: boolean;
  openedAt?: number;
  message?: number;
  cancelled: boolean;
  side: number;
};
export type Prop = {
  id: Reward;
  target?: Target;
  lift: number;
  open: number;
  bunny?: Point & { scale: number; behind?: number };
  pat?: number;
  burst?: Point & { amount: number };
};

export const finishTime = 2420;
export const storyTimeout = 18_000;
const invitationTime: Record<Reward, number> = { five: 780, hide: 975, letter: 1060, pet: 1470, hug: 780 };

export function startStory(id: Reward, side = 1): Story {
  return { id, side, time: 0, response: null, opened: false, cancelled: false };
}

export function answer(story: Story): void {
  if (story.response !== null) return;
  // Queue an early tap behind the entrance. A fast keyboard reply must
  // never teleport the hat or the hands to their final positions.
  if (story.id === "letter" && !story.opened) {
    story.opened = true;
    story.openedAt = Math.max(story.time, invitationTime.letter);
  } else {
    const earliest = story.openedAt === undefined ? invitationTime[story.id] : story.openedAt + 420;
    story.response = Math.min(0, story.time - earliest);
  }
}

export function advanceStory(story: Story, delta: number): boolean {
  story.time += delta;
  if (story.response !== null) story.response += delta;
  else if (story.time - (story.openedAt ?? 0) >= storyTimeout) {
    story.response = 0;
    story.cancelled = true;
  }
  return (story.response ?? 0) >= finishTime;
}

function carry(p: Pose, amount: number, lift: number, angle: number): void {
  p.left.carry = p.left.rise = amount;
  p.right.carry = p.right.rise = amount;
  p.book = ease(amount, 0.49, 0.86);
  p.bookLift = lift;
  p.bookRoll = angle;
}

// Each scene has an invitation, a waiting loop and
// a separate response track. Rendering must not advance the interaction.
export function storyPose(p: Pose, s: Story): Prop {
  const { id, time: t, side } = s;
  const r = s.response ?? -1;
  const leave = ease(r, 1530, finishTime);
  const weight = ease(t, 0, 780) * (1 - leave);
  const yes = s.cancelled ? 0 : hold(r, 0, 270, 1480, 2220);
  const rock = Math.sin(t / 549);
  const prop: Prop = { id, lift: 0, open: 0 };
  p.lean *= 1 - weight;
  p.tilt = p.tilt * (1 - weight) + (rock * 2.3 - 4.2 * yes) * weight;
  p.gazeX *= 1 - weight;
  p.gazeY *= 1 - weight;
  p.blush = Math.max(p.blush, weight * (0.36 + 0.62 * yes));
  p.smile = Math.max(p.smile, weight * 0.64 + 0.36 * yes);
  p.lidL = p.lidR = Math.max(p.lidL * (1 - weight), blink(t % 3420, 1700));
  if (id === "five" || id === "hug") {
    const arms = id === "five" || s.cancelled ? weight : weight * (1 - ease(r, 0, 440));
    const contact = s.cancelled ? 0 : hold(r, 0, 90, 122, 480);
    const wave = Math.sin(t / 255) * (1 - yes);
    for (const which of ["left", "right"] as const) {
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
      swing(p, t, yes);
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
    const away = ease(t, 53, 975) * (1 - ease(r, 85, 1040));
    const hop = Math.sin(away * Math.PI);
    const behind = ease(away, 0.28, 0.53);
    // Bunny slips behind the coat, then peeks just beyond the bob. The
    // visible part of the ear, not the centre of the hidden toy, is the hit.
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
    const pass = pet ? ease(t, 667, 1470) * (1 - ease(r, 1120, 1890)) :
      ease(t, 260, 1060) * (1 - ease(r, 1270, 2070));
    const angle = 3.9 * rock * weight;
    prop.lift = pass;
    p.nod += weight * 3;
    if (pet) {
      const grip = ease(t, 0, 650) * (1 - ease(r, 1900, finishTime));
      if (pass < 0.59) {
        for (const side of ["left", "right"] as const) {
          const a = p[side];
          a.rise = a.grip = grip;
          a.elbowOut = (side === "left" ? 39 : 29) * grip;
          a.elbowUp = (side === "left" ? 65 : 62) * grip;
          a.hand = 4.5 * Math.sin(Math.PI * grip);
        }
        p.bookRoll = angle;
      } else carry(p, 1, 0.42, angle);
      const blink = hold(pass, 0.20, 0.32, 0.58, 0.83);
      shut(p, blink);
      prop.target = { ...headPosition({ x: 374, y: 108 }, p), radius: 104 };
      p.tilt += 6.4 * yes * Math.sin(r / 208);
      p.nod += 3.6 * yes;
      p.smile = Math.max(p.smile, yes);
      shut(p, yes * ease(pass, 0.55, 1));
      swing(p, t, yes * 0.55);
      prop.burst = { x: 495, y: 90, amount: yes };
    } else {
      carry(p, weight, 0.32 * pass, angle);
      prop.target = { x: 356, y: 369, radius: 94 };
      prop.open = s.opened ? ease(t - (s.openedAt ?? 0), 0, 350) * (1 - ease(r, 0, 518)) : 0;
      p.gazeY += 0.8 * pass;
      p.sparkle += prop.open;
      p.lidL = Math.max(p.lidL, prop.open * 0.86);
    }
  }
  return prop;
}

const beretPath = "M263 169L247 24H524V236L481 222L462 150Q412 75 351 86Q299 93 277 168Z";

// The hat and the wrists follow one rigid transform. First lift the brim
// clear of her fringe, then turn the palms in to take the hat on her lap.
function hatFrame(p: Pose, k: number) {
  const start = headPosition({ x: 382, y: 128 }, p);
  const arc = Math.sin(k * Math.PI);
  return {
    x: start.x * (1 - k) + 365 * k - 27 * arc,
    y: start.y * (1 - k) + (355 - p.breath) * k - 67 * arc,
    roll: radians((1 - k) * p.tilt + k * p.bookRoll - 9 * arc),
    width: 1 - 0.23 * k, height: 1 - 0.31 * k
  };
}

export function reachProp(j: ReturnType<typeof armJoints>, side: Side, p: Pose, prop: Prop, s: Story) {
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
    return { ...j, wrist: { x: 511 - 32 * a, y: 463 - (39 + 9 * tap) * a },
      elbow: { x: 482 + 24 * a, y: 376 - 11 * a } };
  }
  if (prop.id === "letter") {
    const reach = Math.sin(Math.PI * k);
    return { ...j, wrist: { x: j.wrist.x + (sign < 0 ? 35 : 13) * reach, y: j.wrist.y - 14 * reach } };
  }
  return j;
}

// Complete the crown behind the detachable beret. The fringe and face keep
// their original paint and transform, even halfway through the lift.
export function bareHead(c: Ink, art: Artwork): void {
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
    shape(c, "M" + root + " 55Q" + (370 + i * 3.15) + " " + (60 + i % 7) + " " + tip + " 161",
      null, ink, i % 4 ? 0.92 : 1.9);
  }
  c.restore();
  c.clip(new Path2D("M268 195L282 160Q309 91 360 91Q419 87 464 163L474 189L482 214V280H252V191Z"));
  stamp(c, art.strand);
  stamp(c, art.head);
  const seam = gradient(c, 365, 92, 365, 127, "#ac9e90", "#b4a699af", "#c0b2a100");
  shape(c, "M292 146Q339 45 440 126L446 162Q389 115 292 146Z", seam);
  c.restore();
}

export function carriedHat(c: Ink, art: Artwork, p: Pose, k: number): void {
  c.save();
  const frame = hatFrame(p, k);
  c.translate(frame.x, frame.y);
  c.rotate(frame.roll);
  c.scale(frame.width, frame.height);
  c.translate(-382, -128);
  c.save();
  c.globalAlpha *= ease(k, 0.02, 0.27);
  shape(c, "M273 155C281 29 456 24 487 157C475 193 293 205 273 155Z",
    gradient(c, 355, 95, 371, 192, "#141520", "#252636", "#333340", "#1c1e2e"), "#191622", 3);
  shape(c, "M282 155Q350 196 471 159Q339 204 282 155Z", "#ba9874a6");
  c.restore();
  c.clip(new Path2D(beretPath));
  stamp(c, art.head);
  stamp(c, art.hatTail);
  c.restore();
}

export function envelope(c: Ink, left: Point, right: Point, lift: number, open: number): void {
  if (lift <= 0) return;
  c.save();
  const reach = ease(lift, 0, 0.61);
  c.translate(447 * (1 - reach) + reach * (left.x + right.x) / 2,
    420 * (1 - reach) + reach * ((left.y + right.y) / 2 - 13) - 25 * Math.sin(Math.PI * reach));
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

export function glint(c: Ink, x: number, y: number, radius: number): void {
  if (radius <= 0) return;
  c.save();
  c.translate(x, y);
  c.scale(radius, radius);
  shape(c, "M0 -1Q.15 -.12 .84 0Q.15 .10 0 1Q-.15 .12 -.84 0Q-.15 -.12 0 -1Z", "#ffcc54", "#ffffed", 0.09);
  c.restore();
}

export function storyEffects(c: Ink, prop: Prop, story: Story): void {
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
    const { x, y, amount } = prop.burst;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * i / 3.5;
      const d = 43 + 29 * amount;
      glint(c, x + d * Math.cos(a), y + d * Math.sin(a), clamp(amount) * (10 + i % 3 * 3));
    }
  }
}
