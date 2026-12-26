import { blink, hold, shut, spring, swing } from "./curves";
import type { Activity } from "./activity";
import type { Pose } from "./motion";

export const reactionDurations = {
  curious: 2930,
  puff: 3140,
  giggle: 3090,
  stargaze: 3580,
  shy: 3320
} as const;

// The eyes find a sound first. Both ears perk up, one a little later.
// The second tilt goes the other way as she figures it out.
function listen(p: Pose, t: number, energy: number): void {
  const notice = hold(t, 20, 195, 1090, 1500);
  const tilt = hold(t, 145, 650, 1110, 1700);
  const other = hold(t, 1290, 1730, 1980, 2660);
  const smile = hold(t, 1490, 1880, 2240, 2860);
  const ear = hold(t, 72, 312, 1080, 1790);
  p.gazeX += -0.94 * notice + 0.61 * hold(t, 1150, 1380, 1550, 2080);
  p.gazeY -= 0.7 * notice;
  p.tilt += energy * (-10.6 * tilt + 7.7 * other);
  p.lean += -1.9 * tilt + 1.26 * other;
  p.nod += -5.1 * notice + 4 * other - 2.2 * smile;
  p.wonder = 0.9 * hold(t, 152, 514, 1220, 1660);
  p.sparkle += notice;
  p.smile += 0.84 * smile;
  p.blush += 0.53 * smile;
  p.earL -= (11 + 14 * spring(t, 196, 448, 407)) * ear;
  p.earR += 25 * spring(t, 467, 414, 392) * ear;
  p.bunnyTilt = -7 * tilt + 6 * other;
  p.bunnyEyes = blink(t, 1500, 263);
  p.toeL += 8 * tilt;
  shut(p, Math.max(blink(t, 90, 181), blink(t, 1140), blink(t, 1390, 165)));
}

// Inhale, hold the air, glance off to one side and let it out.
// The cheek volume, mouth and exhale share the same release instant.
function puff(p: Pose, t: number, energy: number): void {
  const inhale = hold(t, 0, 325, 355, 658);
  const full = hold(t, 279, 712, 1720, 2090);
  const away = hold(t, 602, 1040, 1590, 2190);
  const huff = hold(t, 1730, 1985, 2090, 2370);
  const forgive = hold(t, 2070, 2450, 2570, 3070);
  const stamp = hold(t, 560, 810, 850, 1130);
  p.breath += 3.4 * inhale + 2.5 * full - 3.3 * huff;
  p.nod += -4.1 * inhale + 5.7 * full + 4.8 * huff - 2.1 * forgive;
  p.tilt += energy * (8.2 * away - 4.3 * forgive);
  p.lean += 1.52 * away;
  p.gazeX += 0.94 * away;
  p.gazeY -= 0.44 * away;
  p.puff = full;
  p.pout = full;
  p.wonder = 0.68 * inhale + 0.77 * huff;
  p.blush += 0.92 * full + 0.46 * forgive;
  p.smile += 0.84 * forgive;
  p.legR -= 8.1 * stamp * energy;
  p.toeR -= 10 * stamp;
  p.bunnyLift += 6 * hold(t, 962, 1080, 1110, 1340);
  p.earR += 21 * spring(t, 1020, 374, 365) * full;
  p.lidL = Math.max(p.lidL, 0.16 * away);
  p.lidR = Math.max(p.lidR, 0.13 * away);
  shut(p, Math.max(blink(t, 303, 235), hold(t, 1670, 1880, 2070, 2350)));
}

function giggle(p: Pose, t: number, energy: number): void {
  const grin = hold(t, 12, 550, 2360, 3010);
  const laugh = hold(t, 390, 714, 1790, 2200);
  const first = hold(t, 437, 660, 706, 970);
  const second = hold(t, 897, 1097, 1140, 1450);
  const last = hold(t, 1470, 1670, 1720, 2060);
  const chuckle = first + 0.86 * second + 0.69 * last;
  const catchBreath = hold(t, 1810, 2170, 2230, 2590);
  p.tilt += energy * (-7.3 * grin - 1.4 * first + 7.7 * last + 3 * catchBreath);
  p.nod += 4.6 * grin + 3.1 * catchBreath - energy * 10.3 * chuckle;
  p.breath += 2.9 * chuckle;
  p.lean += -1.8 * grin + 2.8 * last;
  p.laugh = laugh;
  p.smile += grin;
  p.joy = laugh * (0.26 + 0.74 * chuckle);
  p.blush += 0.94 * grin;
  p.sparkle += 0.75 * catchBreath;
  p.bunnyLift += 6.6 * chuckle;
  p.bunnyTilt = 5 * first - 7 * second + 4 * last;
  p.earR += 20 * spring(t, 615, 431, 740) * grin;
  p.earL -= 16 * spring(t, 681, 463, 880) * grin;
  swing(p, t, 0.73 * energy * laugh);
  shut(p, hold(t, 322, 542, 1920, 2220));
  p.lidR = Math.max(p.lidR, hold(t, 372, 556, 2140, 2420));
}

function stargaze(p: Pose, t: number, energy: number): void {
  const awe = hold(t, 148, 651, 2300, 3100);
  const left = hold(t, 57, 227, 814, 1190);
  const right = hold(t, 943, 1270, 1830, 2190);
  const lift = hold(t, 241, 771, 1880, 2530);
  const smile = hold(t, 1370, 1940, 2760, 3460);
  p.gazeX += 0.9 * (right - left);
  p.gazeY -= 0.84 * hold(t, 70, 304, 1850, 2320);
  p.tilt += energy * (5.5 * hold(t, 1080, 1540, 1830, 2450) - 6.1 * hold(t, 235, 703, 910, 1410) - 4 * smile);
  p.lean += 1.04 * (right - left);
  p.nod += -8.6 * lift + 3.6 * smile;
  p.breath += 2.1 * lift;
  p.wonder = 0.89 * hold(t, 141, 446, 1320, 1870);
  p.star = awe * (0.86 + 0.14 * Math.sin((t - 493) / 119));
  p.sparkle += awe;
  p.smile += 0.95 * smile;
  p.joy = 0.72 * hold(t, 1590, 1990, 2460, 2900);
  p.blush += 0.8 * smile;
  p.earL += 16 * spring(t, 470, 438, 520) * awe;
  p.earR -= 18 * spring(t, 1220, 434, 491) * awe;
  p.legL += 6 * lift;
  p.legR -= 5 * lift;
  shut(p, Math.max(blink(t, 90, 180), hold(t, 2370, 2580, 2780, 3050)));
}

function shy(p: Pose, t: number, energy: number): void {
  const shy = hold(t, 104, 697, 2260, 3220);
  const lower = hold(t, 240, 780, 1270, 1870);
  const peek = hold(t, 1090, 1430, 1820, 2200);
  const nod = hold(t, 1790, 2110, 2160, 2590);
  const smile = hold(t, 1140, 1710, 2480, 3210);
  p.gazeX += -0.98 * hold(t, 0, 203, 966, 1280) + 0.32 * peek;
  p.gazeY += 0.9 * lower - 1.18 * peek;
  p.tilt += energy * (7.7 * lower - 6.1 * smile);
  p.lean += 1.38 * lower - 0.8 * peek;
  p.nod += 11.3 * lower - 2 * peek + 9.5 * nod;
  p.blush += shy;
  p.smile += 0.78 * smile;
  p.pout = 0.52 * lower;
  p.sparkle += 0.91 * peek;
  p.toeL -= 9 * shy;
  p.toeR += 8 * shy;
  p.earL += 17 * spring(t, 2070, 400, 330) * smile;
  p.earR -= 21 * spring(t, 2110, 457, 354) * smile;
  shut(p, Math.max(hold(t, 421, 670, 906, 1250), hold(t, 1810, 1980, 2220, 2460)));
  p.lidL = Math.max(p.lidL, hold(t, 430, 680, 1050, 1380));
}

const reactions = { curious: listen, puff, giggle, stargaze, shy };

export function react(p: Pose, action: keyof typeof reactions, t: number, activity: Activity): void {
  const energy = activity === "quiet" ? 0.75 : activity === "lively" ? 1.14 : 1;
  reactions[action](p, t, energy);
}
