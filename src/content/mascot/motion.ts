import { blink, clamp, ease, hold, shut, spring, swing } from "./curves";
import { flightAt } from "./flight";
import { react, reactionDurations } from "./reactions";
import { emote, isKaomoji, kaomojiDurations, settleLids, type KaomojiFrame } from "./kaomoji";
import type { Activity } from "./activity";
import { greet, hum, peek, petReaction } from "./gestures";
export { clamp, ease, hold, radians } from "./curves";

// Coordinates are in the 768 px original. Arm offsets are measured from
// the painted support pose. Positive "out" moves away from the body.
export const durations = {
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
} as const;

export type Action = keyof typeof durations;
export type Point = { x: number; y: number };
export type Side = "left" | "right";
export type Arm = {
  rise: number;
  out: number;
  up: number;
  hand: number;
  elbowOut: number;
  elbowUp: number;
  grip: number;
  palm: number;
  fold: number;
  curl: number;
  carry: number;
};

export type Pose = {
  kaomoji?: KaomojiFrame;
  tilt: number;
  nod: number;
  lean: number;
  breath: number;
  sway: number;
  kneeL: number;
  kneeR: number;
  legL: number;
  legR: number;
  toeL: number;
  toeR: number;
  lidL: number;
  lidR: number;
  wonder: number;
  puff: number;
  star: number;
  laugh: number;
  pout: number;
  playful: number;
  mist: number;
  smile: number;
  blush: number;
  gazeX: number;
  gazeY: number;
  earL: number;
  earR: number;
  bunnyEyes: number;
  bunnyLift: number;
  bunnyTilt: number;
  sparkle: number;
  ribbon: number;
  patTime: number;
  patRate: number;
  left: Arm;
  right: Arm;
  book: number;
  page: number;
  bookLift: number;
  bookRoll: number;
  yawn: number;
  concern: number;
  joy: number;
};

export function restPose(): Pose {
  return {
    tilt: 0, nod: 0, lean: 0, breath: 0, sway: 0, kneeL: 0, kneeR: 0,
    legL: 0, legR: 0, toeL: 0, toeR: 0,
    wonder: 0, puff: 0, star: 0, laugh: 0, pout: 0, playful: 0, mist: 0,
    lidL: 0, lidR: 0, smile: 0, blush: 0, gazeX: 0, gazeY: 0,
    earL: 0, earR: 0, bunnyEyes: 0,
    bunnyLift: 0, bunnyTilt: 0, sparkle: 0, ribbon: 0, patTime: 0, patRate: 1,
    left: { rise: 0, out: 0, up: 0, hand: 0, elbowOut: 0, elbowUp: 0, grip: 0, palm: 0, fold: 0, curl: 0, carry: 0 },
    right: { rise: 0, out: 0, up: 0, hand: 0, elbowOut: 0, elbowUp: 0, grip: 0, palm: 0, fold: 0, curl: 0, carry: 0 },
    book: 0, page: 0, bookLift: 0, bookRoll: 0, yawn: 0, concern: 0, joy: 0
  };
}

// The hands come up in front of the jacket. One small lift leads, the
// other answers, and both settle at the collar before opening on the lap.
function celebrate(p: Pose, t: number): void {
  const joy = hold(t, 44, 556, 2180, 2850);
  const gather = hold(t, 0, 234, 244, 482);
  const leftBeat = hold(t, 431, 712, 758, 1080);
  const rightBeat = hold(t, 976, 1233, 1282, 1620);
  const settle = hold(t, 1420, 1810, 1950, 2310);
  const bounce = leftBeat + 0.76 * rightBeat;
  const dip = hold(t, 790, 1010, 1020, 1200) + 0.7 * hold(t, 1360, 1600, 1610, 1870);
  p.tilt += -3.6 * joy - 2.1 * leftBeat + 4.8 * rightBeat - 1.5 * settle;
  p.nod += 2.5 * gather - 2.8 * joy - 5.3 * bounce + 2.75 * dip;
  p.lean += -0.38 * joy - 0.87 * leftBeat + 1.13 * rightBeat;
  p.breath += 1.85 * bounce;
  p.smile += 0.93 * joy;
  p.wonder = hold(t, 12, 160, 226, 433);
  p.joy = joy * (0.43 + 0.57 * bounce + 0.26 * settle) * (1 - ease(t, 1950, 2400));
  p.sparkle += joy;
  p.blush += 0.77 * joy;
  p.ribbon += 4 * (leftBeat - rightBeat);
  p.bunnyLift = 4.6 * bounce;
  p.bunnyTilt = -4.5 * leftBeat + 3 * rightBeat;
  p.earL += 16 * (spring(t, 695, 351, 330) + spring(t, 1250, 391, 354)) * joy;
  p.earR -= 18 * (spring(t, 733, 385, 341) + spring(t, 1275, 350, 321)) * joy;
  swing(p, t, joy);
  shut(p, hold(t, 390, 594, 1680, 2030));

  for (const side of ["left", "right"] as const) {
    const left = side === "left";
    const a = p[side];
    const v = t - (left ? 0 : 76);
    const k = hold(v, 46, 665, left ? 2260 : 2150, left ? 2960 : 2775);
    const lead = left ? leftBeat + 0.24 * rightBeat : rightBeat + 0.29 * leftBeat;
    const elbow = left
      ? hold(t, 365, 661, 678, 1025) + 0.33 * rightBeat
      : hold(t, 919, 1176, 1200, 1544) + 0.29 * leftBeat;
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

export type Attention = {
  eyes: Point;
  face: Point;
  presence: number;
  close: number;
  visit: number;
  touch: Point;
  stroke: number;
  held: number;
};

const center = { x: 0, y: 0 };
export const atRest: Attention = {
  eyes: center, face: center, presence: 0, close: 0, visit: 0, touch: center, stroke: 0, held: 0
};

export const IDLE_PERIOD = 12800;

// Curves use elapsed time so poses are repeatable at any display refresh rate.
export function samplePose(time: number, action: Action | null, elapsed: number, input = atRest, activity: Activity = "normal"): Pose {
  const p = poseAt(time, action, elapsed, input, activity);
  if (action && elapsed > 0 && elapsed < durations[action]) {
    // A short finite difference keeps loose cloth trailing the change in
    // direction, with the same result when scrubbing back and forth.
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

function poseAt(time: number, action: Action | null, elapsed: number, input: Attention, activity: Activity): Pose {
  const p = restPose();
  const t = Math.max(0, elapsed);
  const cycle = time % IDLE_PERIOD;
  const inhale = Math.sin(time * Math.PI / 1920);
  const drift = Math.sin(time * Math.PI / 3650);
  const attention = action ? 1 - hold(t, 0, 275, durations[action] - 350, durations[action]) : 1;
  // The eyes lead a change of attention. Without a pointer, glance at the
  // rabbit, look back at the visitor, then let the feet follow a beat later.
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
  // Only react once per visit. Fade with attention so a gesture can
  // take over without a second pair of hands or a competing head turn.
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
  if (!action || t <= 0 || t >= durations[action]) return p;

  switch (action) {
    case "blink": {
      const wink = hold(t, 425, 658, 1040, 1320);
      const play = hold(t, 223, 672, 1040, 1640);
      shut(p, blink(t, 65, 177));
      p.lidL = Math.max(p.lidL, wink);
      p.tilt -= 7.7 * play + 1.4 * spring(t, 460, 640, 460) * play;
      p.nod += 2.8 * wink - 2.5 * play;
      p.smile += 0.94 * play;
      p.playful = wink;
      p.sparkle += wink;
      p.earL += 23 * spring(t, 555, 350, 450) * play;
      p.blush += 0.83 * play;
      p.legL += 8 * wink;
      p.toeL += 6 * play;
      break;
    }
    case "peek":
      peek(p, t);
      break;
    case "hum":
      hum(p, t);
      break;
    case "greet":
      greet(p, t);
      break;
    case "pat":
      petReaction(p, t, input, activity);
      break;
    case "bunny": {
      const w = hold(t, 80, 537, 1640, 2390);
      const ears = hold(t, 0, 45, 1890, 2320);
      const hop = hold(t, 60, 231, 269, 470);
      const reply = hold(t, 954, 1110, 1160, 1420);
      const notice = hold(t, 55, 170, 1530, 1920);
      p.gazeX += notice * 0.95;
      p.gazeY += notice;
      p.bunnyLift = 17 * hop + 12 * reply + 2.4 * spring(t, 405, 280, 295) * ears;
      p.bunnyTilt = -10 * hop + 9 * reply + 5.4 * spring(t, 287, 470, 630) * ears;
      p.earL += ears * (36 * spring(t, 0, 395, 485) - 34 * spring(t, 990, 390, 415));
      p.earR += ears * (-41 * spring(t, 63, 434, 556) + 37 * spring(t, 891, 390, 450));
      p.bunnyEyes = Math.max(blink(t, 270, 306), blink(t, 1260, 290));
      p.tilt += 8.1 * w - 2.4 * reply;
      p.nod += 8.7 * w - 5 * hop + 3.1 * spring(t, 1210, 522, 520) * w;
      p.lean += 1.25 * w;
      p.wonder = 0.86 * hold(t, 50, 252, 416, 708);
      p.smile += hold(t, 552, 990, 1810, 2300);
      p.joy = 0.64 * hold(t, 1200, 1490, 1720, 2030);
      p.blush += 0.57 * w;
      p.sparkle += 0.85 * w;
      shut(p, Math.max(blink(t, 390), hold(t, 1320, 1490, 1720, 1970)));
      swing(p, t, reply * 0.55);
      break;
    }
    case "butterfly": {
      // Look, turn, then offer the hand. The second glance follows takeoff.
      const sight = flightAt(t - 76);
      const follow = flightAt(t - 254);
      const wake = hold(t, 155, 547, 5480, 6150);
      const wonder = hold(t, 172, 417, 1990, 2520);
      const settle = hold(t, 3510, 3890, 4130, 4510);
      const hello = hold(t, 3770, 4180, 4900, 5570);
      const gaze = wake * (1 - 0.54 * hello);
      p.gazeX += clamp((sight.x - 372) / 165, -1, 1) * gaze;
      p.gazeY += clamp((sight.y - 204) / 140, -1, 1) * gaze;
      p.tilt += clamp((follow.x - 375) / 195, -1, 1) * 7.6 * wake - 1.35 * hello;
      p.nod += clamp((follow.y - 188) / 135, -1, 1) * 6.7 * wake + 4.2 * settle;
      p.lean += 1.15 * p.gazeX;
      p.wonder = wonder * (1 - 0.34 * ease(t, 875, 1470));
      p.sparkle += wake;
      p.blush += 0.69 * hold(t, 2310, 3760, 5020, 6140);
      p.smile += 0.87 * hold(t, 2390, 3330, 5370, 6130);
      p.joy = 0.89 * hello;
      shut(p, Math.max(blink(t, 451), blink(t, 1930, 174), hold(t, 4100, 4330, 4580, 4860), blink(t, 5520)));
      const a = p.right;
      const reach = hold(t, 2370, 3330, 5010, 5940);
      a.rise = reach;
      const sendOff = hold(t, 4760, 5050, 5110, 5490);
      a.elbowOut = 28 * reach + 1.8 * settle;
      a.elbowUp = 29 * reach - 2 * settle + 4 * sendOff;
      a.out = 32 * reach + 3.5 * settle;
      a.up = 211 * reach - 6 * settle + 8 * sendOff;
      a.hand = -12 * reach + 4 * settle + 6 * Math.sin((t - 4750) / 105) * hold(t, 4810, 4930, 5320, 5560);
      a.palm = hold(t, 2420, 2860, 5450, 5850);
      a.fold = hold(t, 2670, 3390, 4780, 5190) - 0.11 * settle;
      p.earL -= 15 * spring(t, 3730, 492, 601) * wake;
      p.earR += 18 * spring(t, 3880, 441, 540) * wake;
      swing(p, t, 0.61 * hello);
      break;
    }
    case "sneeze": {
      const inhale = hold(t, 33, 720, 991, 1205);
      const hitch = hold(t, 412, 552, 633, 784);
      const achoo = hold(t, 1015, 1215, 1290, 1700);
      const settle = hold(t, 1220, 1390, 2130, 2840);
      const shy = hold(t, 1510, 2260, 2550, 3100);
      const wobble = spring(t, 1280, 527, 443) * settle;
      p.tilt += 4.5 * inhale - 8.3 * achoo + 2.8 * wobble + 6.2 * shy;
      p.nod += -7.3 * inhale + 3.3 * hitch + 14.8 * achoo + 4.8 * wobble + 3 * shy;
      p.lean -= 1.75 * achoo;
      p.breath += 3.8 * inhale - 4.4 * achoo;
      p.gazeY += -0.89 * inhale + 0.87 * shy;
      p.gazeX -= 0.86 * shy;
      p.yawn = Math.max(0.83 * inhale - 0.45 * hitch, achoo);
      p.concern = 0.88 * hold(t, 250, 536, 1640, 2120);
      p.smile += 0.6 * shy;
      p.blush += 0.92 * hold(t, 320, 1150, 2240, 3100);
      shut(p, Math.max(0.54 * inhale, hold(t, 796, 978, 1510, 1810), blink(t, 2140, 226)));
      p.bunnyLift = 11 * hold(t, 1145, 1330, 1350, 1600);
      p.bunnyTilt = -7.3 * wobble;
      p.bunnyEyes = blink(t, 1230, 320);
      p.earL += 45 * spring(t, 1130, 414, 465) * settle;
      p.earR -= 38 * spring(t, 1200, 441, 431) * settle;
      p.ribbon += 11 * achoo - 13 * wobble;
      p.legL += 9.5 * achoo + 3.3 * wobble;
      p.legR -= 7.5 * achoo + 4.4 * wobble;
      p.toeR -= 10 * achoo;
      p.toeL += 7 * achoo;
      break;
    }
    case "swing": {
      const w = hold(t, 0, 500, 2900, 3800);
      swing(p, t, w * 1.26);
      p.tilt -= 3.4 * w * Math.sin(t / 490);
      p.smile += 0.64 * w;
      shut(p, blink(t, 1240));
      break;
    }
    case "hat": {
      const w = hold(t, 0, 430, 2190, 2890);
      const peek = hold(t, 1050, 1390, 1660, 1930);
      p.nod += w * (7.2 + 1.8 * Math.sin(t / 112)) - 4.3 * peek;
      p.tilt += w * (-3.6 * Math.sin(t / 205)) + 2.7 * peek;
      p.gazeY -= 0.9 * peek;
      p.sparkle += peek;
      p.blush += 0.9 * w;
      p.concern = w * 0.56;
      p.pout = hold(t, 135, 540, 1410, 2020);
      p.smile += 0.62 * hold(t, 1780, 2120, 2360, 2850);
      shut(p, Math.max(hold(t, 90, 200, 1050, 1400), blink(t, 1885)));
      p.lidL = Math.max(p.lidL, hold(t, 115, 238, 1460, 1730));
      p.legR -= peek * 5.3;
      for (const side of ["left", "right"] as const) {
        const lead = side === "left";
        const v = lead ? t : t - 64;
        const lift = hold(v, 18, 654, lead ? 2000 : 1850, lead ? 2740 : 2610);
        const a = p[side];
        a.rise = a.grip = lift;
        // One hand finds the brim first. The elbows tuck in after contact,
        // with the free side lifting a little as she peeks out.
        const tuck = ease(v, 422, 917);
        a.elbowOut = ((lead ? 48 : 38) - 9 * tuck + (lead ? -1.5 : 3.5) * peek) * lift;
        a.elbowUp = ((lead ? 78 : 75) - 13 * tuck + (lead ? -2 : 5) * peek) * lift;
        a.hand = 4.5 * Math.sin(Math.PI * lift);
      }
      break;
    }
    case "cheer":
      celebrate(p, t);
      break;
    case "wave": {
      const w = hold(t, 0, 500, 2210, 2850);
      const phase = Math.sin((t - 570) / 122);
      const wave = hold(t, 380, 710, 2030, 2310);
      p.tilt += 4.5 * w + wave * phase * 1.6;
      p.nod -= 2.5 * w;
      p.lean += 1.8 * w;
      p.smile += w * 0.72;
      p.joy = w * (0.36 + 0.53 * hold(t, 350, 742, 1020, 1510));
      p.sparkle += w;
      p.ribbon += -3 * phase * wave;
      p.blush += 0.74 * w;
      swing(p, t, w * 0.4);
      shut(p, blink(t, 1260));
      // Keep the elbow tucked. The wrist lags behind the forearm sweep.
      const a = p.left;
      const lift = hold(t, 27, 588, 2180, 2800);
      a.rise = lift;
      a.elbowOut = 32 * lift + 2.1 * wave * phase;
      a.elbowUp = 28 * lift + 2.6 * wave * phase;
      a.out = 14 * lift + 9 * wave * phase;
      a.up = 196 * lift + 2.8 * wave * phase;
      a.hand = 6 * lift + 17 * Math.sin((t - 635) / 122) * wave;
      a.fold = lift * (0.18 + 0.16 * Math.sin((t - 690) / 122) * wave);
      a.palm = hold(t, 52, 311, 2435, 2770);
      break;
    }
    case "watch": {
      const w = hold(t, 0, 505, 1610, 2280);
      p.wonder = 0.73 * hold(t, 214, 580, 967, 1270);
      p.smile += 0.62 * hold(t, 1170, 1500, 1790, 2200);
      p.tilt += 7.25 * w;
      p.lean += 1.25 * w;
      p.nod += 5.2 * w;
      p.gazeX += w;
      p.gazeY += w * 0.94;
      shut(p, blink(t, 1060));
      break;
    }
    case "read": {
      const w = hold(t, 10, 845, 3590, 4430);
      const focus = hold(t, 330, 1010, 3360, 4250);
      // First gather both hands on her lap, then tip the book toward her.
      p.pout = 0.59 * hold(t, 590, 935, 1580, 2090);
      p.book = hold(t, 459, 840, 3550, 3980);
      p.page = ease(t, 1670, 2400);
      // The page goes over the spine. The supporting wrist takes the
      // weight first, then the opposite corner settles under the thumb.
      p.bookRoll = -2.8 * hold(t, 591, 1230, 1660, 2120)
        + 2.2 * hold(t, 1780, 2220, 2430, 2900) - 1.3 * hold(t, 2550, 3030, 3310, 3840);
      const shift = hold(t, 1230, 1810, 2060, 2780);
      p.sway += 2.6 * shift - 1.5 * hold(t, 2450, 3000, 3200, 3960);
      p.kneeL += 4.2 * shift;
      p.legL += 3.9 * hold(t, 1470, 2010, 2200, 2760);
      p.toeL -= 5 * hold(t, 1600, 2130, 2270, 3020);
      p.nod += 7.2 * focus;
      p.tilt += 4.5 * focus * Math.sin((t - 1020) / 457);
      // Scan each line, then skip back when the new page comes into view.
      const line = ease(t, 790, 1620) - ease(t, 2030, 2290) + ease(t, 2420, 3320);
      p.gazeX += 0.79 * focus * (2 * line - 1);
      p.nod += 2.3 * Math.sin(Math.PI * p.page);
      p.smile += 0.57 * hold(t, 2410, 2900, 3480, 4015);
      p.gazeY += focus;
      shut(p, 0.08 * focus);
      shut(p, Math.max(blink(t, 581), blink(t, 2620)));
      p.left.carry = p.right.carry = w;
      break;
    }
    case "sleep": {
      const w = hold(t, 0, 1220, 3870, 4780);
      const bob = 0.5 + 0.5 * Math.sin((t - 1260) / 405);
      const startle = hold(t, 3790, 3970, 4050, 4640);
      p.tilt -= (9.7 + 1.8 * bob) * w - 7.4 * startle;
      p.gazeY -= startle;
      p.sparkle += startle;
      p.earR += 24 * spring(t, 3920, 468, 372) * startle;
      p.legL += 5.1 * startle;
      p.nod += (10.5 + 3 * bob) * w - 12.1 * startle;
      p.lean -= 2.6 * w;
      shut(p, Math.max(hold(t, 60, 540, 672, 1000) * 0.74, hold(t, 740, 1180, 3850, 3990), blink(t, 4440)));
      p.yawn = w * (0.38 + 0.38 * bob);
      p.blush += w * 0.48;
      break;
    }
    case "stretch": {
      const w = hold(t, 140, 1210, 2200, 3370);
      const rise = hold(t, 0, 990, 2510, 3500);
      p.breath += 6 * w;
      p.tilt -= w * 5.3;
      p.nod -= w * 4;
      p.yawn = hold(t, 420, 1120, 1780, 2320);
      p.smile += 0.65 * hold(t, 2150, 2520, 2930, 3580);
      shut(p, hold(t, 420, 623, 2550, 2850));
      p.blush += 0.52 * rise;
      for (const side of ["left", "right"] as const) {
        const a = p[side];
        const lead = side === "right";
        const v = lead ? t : t - 102;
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
      const w = hold(t, 0, 710, 1880, 2630);
      p.tilt += (action === "empty" ? -7 : 6) * w;
      p.nod += 8 * w;
      p.gazeY += w;
      p.gazeX += 0.75 * w;
      p.concern = w;
      if (action === "empty") {
        p.pout = hold(t, 370, 832, 1920, 2440);
        p.lidR = Math.max(p.lidR, hold(t, 740, 1170, 1360, 1750));
        p.lidL = Math.max(p.lidL, hold(t, 740, 1170, 1820, 2250));
      } else {
        p.mist = hold(t, 340, 936, 1610, 2380);
        shut(p, blink(t, 1250));
      }
      p.lean -= 0.8 * w;
      break;
    }
    default:
      if (isKaomoji(action)) emote(p, action, t, activity);
      else react(p, action, t, activity);
  }
  return p;
}

// Interrupting an action starts from the last displayed pose, including the
// sleeve bends and the current eyelid position.
export function blendPose(from: Pose, to: Pose, amount: number): Pose {
  if (amount <= 0) return { ...from };
  if (amount >= 1) return { ...to };
  const mix = (a: number, b: number) => a + (b - a) * amount;
  const out = { ...to, left: { ...to.left }, right: { ...to.right } };
  for (const key of Object.keys(out) as (keyof Pose)[]) {
    if (key === "left" || key === "right") {
      for (const joint of Object.keys(out[key]) as (keyof Arm)[]) {
        out[key][joint] = mix(from[key][joint], to[key][joint]);
      }
    } else if (key !== "kaomoji") {
      out[key] = mix(from[key], to[key]);
    }
  }
  // A new action starts only after release. Keep the outgoing ink
  // aligned with its own pose instead of switching to the new symbol.
  const switching = from.kaomoji && to.kaomoji;
  const leaving = switching ? amount < 0.5 : !!from.kaomoji;
  const ink = leaving ? from.kaomoji : to.kaomoji;
  if (ink) {
    const weight = switching ? Math.abs(1 - amount * 2) : leaving ? 1 - amount : amount;
    out.kaomoji = { ...ink, eyes: ink.eyes * weight, mouth: ink.mouth * weight };
    settleLids(out);
  }
  return out;
}
