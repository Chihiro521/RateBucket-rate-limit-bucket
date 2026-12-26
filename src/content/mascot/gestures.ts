import { blink, ease, hold, shut, spring, swing } from "./curves";
import type { Attention, Pose } from "./motion";
import type { Activity } from "./activity";

// A page turns, her eyes lift before her chin does, then she retreats
// behind the book for a moment before putting it back on her lap.
export function peek(p: Pose, t: number): void {
  const gather = hold(t, 0, 865, 4510, 5390);
  const focus = hold(t, 160, 740, 4330, 5170);
  const glance = hold(t, 1470, 1700, 2650, 2910);
  const turn = hold(t, 1610, 2020, 2460, 3020);
  const hide = hold(t, 2240, 2840, 3180, 3900);
  const shy = hold(t, 1780, 2460, 3600, 4780);
  p.left.carry = p.right.carry = gather;
  p.book = hold(t, 489, 850, 4520, 4900);
  p.page = ease(t, 865, 1470);
  // She pauses at chest height, then pulls the book closer after eye
  // contact. The spine changes angle as the weight shifts between hands.
  p.bookLift = 0.63 * hold(t, 710, 1840, 3440, 4530) + 0.37 * hide;
  p.bookRoll = -2.2 * hold(t, 580, 1000, 1080, 1580) + 2.5 * hold(t, 1090, 1510, 1670, 2050)
    - 3.7 * hold(t, 1640, 2140, 2420, 2930) + 1.6 * hide - 1.9 * hold(t, 3520, 4070, 4390, 4870);
  p.gazeX += 0.72 * focus * (2 * p.page - 1) - 1.32 * glance;
  p.gazeY += focus - 1.63 * glance;
  p.nod += 8.7 * focus - 11.4 * turn + 4.2 * hide;
  p.tilt += 3 * focus - 11.5 * turn + 2 * hide;
  p.lean -= 1.3 * turn;
  p.sparkle += 0.81 * glance;
  p.blush += 0.95 * shy;
  p.smile += 0.66 * hold(t, 1860, 2310, 3760, 4630);
  shut(p, Math.max(blink(t, 694), blink(t, 1520), hold(t, 2570, 2740, 3140, 3550)));
  // She tucks her knees up as the book comes to her cheeks, then
  // lets her shoes dangle again before lowering the book.
  p.sway += 3.8 * turn - 3.1 * hide;
  p.kneeL += 3.2 * shy + 3.5 * turn;
  p.kneeR += 5.1 * hide;
  p.legL += 3.1 * hold(t, 1770, 2170, 2580, 3150);
  p.legR -= 2.6 * hold(t, 2400, 3000, 3320, 4090);
  p.toeL -= 8 * shy;
  p.toeR += 6 * shy;
  p.earL += 9 * spring(t, 1770, 560, 440) * shy;
}

// Two pairs of beats. The rabbit echoes the first foot tap, then
// anticipates the last one. Keep the hands planted on the seat.
export function hum(p: Pose, t: number): void {
  const w = hold(t, 0, 545, 3050, 3960);
  const look = hold(t, 45, 270, 676, 1060);
  const sway = Math.sin((t - 135) * Math.PI / 730);
  const leftBeat = (u: number) => hold(u, 192, 496, 592, 952) + hold(u, 1640, 1975, 2090, 2400);
  const rightBeat = (u: number) => hold(u, 899, 1220, 1350, 1640) + hold(u, 2360, 2690, 2770, 3200);
  const left = leftBeat(t), right = rightBeat(t);
  const riseL = leftBeat(t + 115), riseR = rightBeat(t + 115);
  const answer = hold(t, 520, 771, 810, 1130) + hold(t, 2000, 2220, 2280, 2560);
  const sing = hold(t, 658, 1100, 2980, 3590);
  p.gazeX += 0.91 * look;
  p.gazeY += look;
  p.tilt += w * (8 * sway + 2.6 * look);
  p.lean += w * 1.9 * Math.sin((t - 60) * Math.PI / 730);
  p.nod += 7 * look + 3.2 * (left + right) - 4.5 * sing;
  p.ribbon += 3.5 * w * Math.sin((t - 240) * Math.PI / 730);
  p.sway += 7.1 * (riseL - riseR);
  p.kneeL += 7.6 * riseL + 1.6 * riseR;
  p.kneeR += 6.9 * riseR + 1.4 * riseL;
  p.legL += 11.5 * left;
  p.legR -= 9.8 * right;
  p.toeL += 7 * leftBeat(t - 94) - 4 * right;
  p.toeR -= 8 * rightBeat(t - 102) - 4 * left;
  p.bunnyLift = 15 * answer;
  p.bunnyTilt = 10 * w * Math.sin((t - 325) * Math.PI / 730);
  p.earL += 22 * w * Math.sin((t - 510) * Math.PI / 365);
  p.earR -= 18 * w * Math.sin((t - 590) * Math.PI / 365);
  p.bunnyEyes = Math.max(blink(t, 480, 320), hold(t, 1210, 1460, 1830, 2200), blink(t, 2640));
  p.smile += 0.86 * w;
  p.joy = sing * (0.25 + 0.63 * (left + right));
  p.blush += 0.64 * w;
  shut(p, Math.max(blink(t, 335), hold(t, 845, 1130, 1940, 2210), blink(t, 2905)));
}

// A quick wave followed by a smaller one. The free hand comes to the
// collar on the wink, using the same inward wrist roll as celebration.
export function greet(p: Pose, t: number): void {
  const w = hold(t, 20, 552, 2330, 3130);
  const wink = hold(t, 705, 934, 1280, 1600);
  const sweep = hold(t, 440, 785, 1820, 2270);
  const beat = (offset: number) => Math.sin((t - offset) / 135) * sweep;
  const bounce = hold(t, 422, 781, 839, 1220) + 0.63 * hold(t, 1270, 1520, 1630, 2020);
  p.tilt -= 7 * w + 2.7 * wink - 2.2 * beat(690);
  p.lean -= 1.6 * w;
  p.breath += 2.4 * bounce;
  p.nod -= 2 * w + 5.4 * bounce;
  p.blush += 0.76 * w;
  p.sparkle += w;
  p.smile += 0.98 * w;
  p.joy = w * (0.36 + 0.58 * bounce);
  p.playful = wink;
  shut(p, blink(t, 2215));
  p.lidL = Math.max(p.lidL, wink);
  p.earL += 28 * spring(t, 725, 430, 610) * w;
  p.earR -= 28 * spring(t, 795, 436, 580) * w;
  const first = hold(t, 254, 675, 732, 1210);
  const second = hold(t, 1090, 1390, 1550, 2110);
  p.sway += 7.6 * first - 6.4 * second + 2.6 * hold(t, 1910, 2200, 2310, 2850);
  p.kneeL += 6.2 * first + 1.4 * second;
  p.kneeR += 3.2 * first + 5.9 * second;
  p.legL += 12 * bounce;
  p.legR -= 8 * wink;
  p.toeL += 7 * beat(802);
  p.toeR -= 6 * wink;
  const a = p.left;
  const k = hold(t, 0, 664, 2190, 2930);
  a.rise = k;
  a.elbowOut = k * (38 + 3 * beat(494));
  a.elbowUp = k * (42 + 6 * bounce);
  a.out = k * (24 + 14 * beat(584));
  a.up = k * (208 + 7 * bounce);
  a.hand = k * (3 + 21 * beat(650));
  a.palm = hold(t, 72, 373, 2440, 2900);
  a.fold = k * (0.23 + 0.16 * beat(694));
  const b = p.right;
  const lift = hold(t, 224, 910, 1720, 2490);
  b.rise = lift;
  b.elbowOut = lift * 12;
  b.elbowUp = lift * (7 + 5 * bounce);
  b.out = lift * (-81 + 8 * wink);
  b.up = lift * (150 + 12 * bounce);
  b.hand = -4 * lift;
  b.palm = hold(t, 312, 645, 1960, 2400);
  b.curl = lift * (2 - lift) * (0.1 + 0.61 * b.palm + 0.14 * wink);
}

// The same pointer stroke is followed in all modes. Quiet leans down
// into the touch, lively looks up and kicks, normal nuzzles side to side.
export function petReaction(p: Pose, t: number, input: Attention, activity: Activity): void {
  const w = hold(t, 0, 378, 1590, 2210);
  const clock = t + input.held;
  p.patTime = clock;
  const nuzzle = Math.sin((clock - 380) / 210);
  const touch = input.touch;
  const press = hold(t, 0, 200, 260, 541);
  const peek = hold(t, 1420, 1710, 1810, 2110);
  p.nod += 8 * press + (3.2 + 3 * touch.y - input.stroke * 3) * w;
  p.tilt += (-3.2 + 7.6 * touch.x) * w;
  p.lean += 1.8 * touch.x * w;
  p.ribbon += 7 * spring(t, 180, 574, 570) * w + touch.x * 4 * w;
  p.blush += (0.83 + 0.16 * input.stroke) * hold(t, 60, 490, 1690, 2290);
  p.smile += (activity === "quiet" ? 0.63 : 0.94) * hold(t, 70, 340, 1730, 2220);
  shut(p, hold(t, 58, 203, 1440, 1710));
  p.lidL = Math.max(p.lidL, hold(t, 90, 224, 1620, 1920));
  p.sparkle += peek;
  p.gazeY -= 0.79 * peek;
  p.earR -= 13 * spring(clock % 1130, 90, 415, 378) * w;
  if (activity === "quiet") {
    p.patRate = 0.42;
    p.nod += (6 + 1.6 * Math.sin(clock / 450)) * w - 3 * press;
    p.tilt -= 4.8 * w;
    p.blush += 0.15 * w;
    p.lidR = Math.max(p.lidR, hold(t, 60, 228, 1620, 1940));
    p.toeR += 8 * w;
    p.toeL -= 7 * w;
    p.gazeX -= 0.73 * peek;
  } else if (activity === "lively") {
    p.patRate = 1.45;
    const kick = 0.5 + 0.5 * Math.sin((clock - 260) / 144);
    const lead = Math.sin((clock - 178) / 144);
    p.sway += 4.7 * lead * w;
    p.kneeL += 3 * (1 + lead) * w;
    p.kneeR += 3 * (1 - lead) * w;
    // Look up once on the first kick. A long stroke then settles into
    // a closed-eye smile without freezing the expression halfway open.
    const wink = hold(clock, 417, 692, 969, 1260);
    p.nod -= (7 + 4 * kick) * w;
    p.tilt += (4.6 + 5.1 * nuzzle) * w;
    p.lidR *= 1 - wink;
    p.gazeY -= 0.62 * wink;
    p.sparkle += wink;
    p.earL -= 16 * spring(clock, 460, 432, 588) * w;
    p.legL += 14 * kick * w;
    p.legR -= 13 * (1 - kick) * w;
    p.toeL += 9 * kick * w;
    p.toeR -= 8 * (1 - kick) * w;
    p.bunnyLift = 9 * kick * w;
    p.joy = (0.7 + 0.28 * input.stroke) * hold(t, 140, 464, 1180, 1650);
    p.playful = Math.max(wink, peek);
  } else {
    p.nod += 2.4 * Math.cos(clock / 161) * w;
    p.tilt += 3.6 * nuzzle * w;
    p.lean += 0.65 * nuzzle * w;
    p.joy = (0.27 + 0.5 * input.stroke) * hold(t, 180, 510, 1180, 1600);
    swing(p, clock, w * (0.63 + 0.34 * input.stroke));
  }
}
