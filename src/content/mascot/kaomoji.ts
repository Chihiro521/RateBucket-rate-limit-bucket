import type { Activity } from "./activity";
import { ease, hold, spring, swing } from "./curves";
import type { Pose } from "./motion";

export const kaomojiDurations = {
  kitty: 3120,
  raspberry: 2510,
  dizzy: 3010,
  excited: 3040,
  seethe: 2890,
  puzzled: 2860,
  bawl: 3240,
  siesta: 3580
} as const;

export type Kaomoji = keyof typeof kaomojiDurations;

// Keep the expression on the sampled pose, including during an interruption.
// Eyes lead the mouth and can return to the painted face independently.
export type KaomojiFrame = {
  id: Kaomoji;
  time: number;
  eyes: number;
  mouth: number;
  beat: number;
};

export function isKaomoji(id: string): id is Kaomoji {
  return Object.hasOwn(kaomojiDurations, id);
}

export const SYMBOL_CLOSED_AT = 0.39;

// The original iris must be hidden before a symbol opens. Use the
// same rule when the player interrupts a reaction mid-blink.
export function settleLids(p: Pose): void {
  if (!p.kaomoji) return;
  const close = ease(p.kaomoji.eyes, 0, SYMBOL_CLOSED_AT);
  p.lidL = Math.max(p.lidL, close);
  if (p.kaomoji.id !== "raspberry") p.lidR = Math.max(p.lidR, close);
}

export function emote(p: Pose, id: Kaomoji, t: number, activity: Activity): void {
  const energy = activity === "quiet" ? 0.74 : activity === "lively" ? 1.14 : 1;
  const end = kaomojiDurations[id];
  const w = hold(t, 0, 545, end - 782, end - 35);
  const frame: KaomojiFrame = {
    id, time: t, eyes: hold(t, 210, 512, end - 795, end - 463),
    mouth: hold(t, 300, 650, end - 754, end - 335), beat: 0
  };
  p.kaomoji = frame;
  switch (id) {
    case "kitty": {
      // Two short, inquisitive head tilts. The rabbit's ears answer.
      const left = hold(t, 80, 554, 1120, 1660);
      const right = hold(t, 1260, 1780, 2210, 2770);
      const twitch = spring(t, 578, 412, 338) + spring(t, 1665, 408, 385);
      frame.beat = (0.5 + 0.5 * Math.sin((t - 853) / 184)) * w;
      p.gazeX += 0.76 * (right - left);
      p.tilt += energy * (9.8 * left - 8.9 * right + 1.6 * twitch * w);
      p.lean += 1.9 * (left - right);
      p.nod += 3 * w - 6 * frame.beat;
      p.blush += 0.79 * w;
      p.earL += (23 * left + 15 * twitch) * w;
      p.earR -= (18 * right - 12 * twitch) * w;
      p.bunnyTilt += 6 * (left - right);
      p.sway -= 3.8 * (left - right);
      p.toeL -= 5.5 * w;
      p.toeR += 4.8 * w;
      break;
    }
    case "raspberry": {
      // Wink first. The tongue peeks out, curls and disappears before
      // the closed eye opens again.
      const wink = hold(t, 200, 501, 1650, 1935);
      const hop = hold(t, 248, 571, 726, 1140);
      frame.eyes = wink;
      frame.mouth = hold(t, 260, 541, 1620, 1910);
      frame.beat = hold(t, 489, 822, 1250, 1612);
      p.tilt -= (10.8 * w + 2.2 * spring(t, 461, 536, 463) * w) * energy;
      p.lean -= 1.7 * w;
      p.nod += 3.4 * frame.beat - 6 * hop;
      p.playful = wink;
      p.sparkle += wink;
      p.smile += 0.75 * hold(t, 56, 318, 1900, 2400);
      p.blush += 0.93 * w;
      p.earR -= 23 * spring(t, 578, 462, 505) * w;
      p.kneeL += 5.4 * hop;
      p.sway += 5.2 * hop;
      p.legL += 9 * hold(t, 372, 680, 865, 1330);
      p.toeL += 8 * hold(t, 494, 771, 1000, 1540);
      break;
    }
    case "dizzy": {
      const a = (t - 252) / 239;
      frame.beat = 0.5 + 0.5 * Math.sin(a * 2);
      p.tilt += 9.7 * Math.sin(a) * w * energy;
      p.lean += 2.1 * Math.sin(a - 0.41) * w;
      p.nod += (3.6 - 6.5 * Math.cos(a)) * w;
      p.gazeX -= 0.94 * Math.sin(a) * w;
      p.bunnyTilt -= 7.5 * Math.sin(a - 0.8) * w;
      p.earL += 16 * Math.sin(a - 0.64) * w;
      p.earR -= 14 * Math.sin(a - 1.4) * w;
      p.sway -= 4 * Math.sin(a - 0.84) * w;
      p.blush += 0.46 * w;
      break;
    }
    case "excited": {
      const bounce = (u: number) => hold(u, 280, 606, 694, 980)
        + 0.88 * hold(u, 966, 1250, 1302, 1570) + 0.7 * hold(u, 1588, 1802, 1870, 2180);
      frame.eyes = hold(t, 117, 391, 2250, 2530);
      frame.beat = bounce(t - 65);
      p.nod -= (3 * w + 8.8 * bounce(t)) * energy;
      p.breath += 3 * bounce(t);
      p.tilt += (4.7 * Math.cos((t - 276) / 247) - 1.8) * w;
      p.earL += 22 * Math.sin((t - 530) / 102) * w;
      p.earR -= 23 * Math.sin((t - 627) / 102) * w;
      p.bunnyLift += 10 * bounce(t - 158);
      p.blush += 0.95 * w;
      p.smile += 0.79 * w;
      swing(p, t - 93, 0.93 * energy * w);
      break;
    }
    case "seethe": {
      // A held smile, a small tremor, then one impatient foot tap.
      const tense = hold(t, 551, 963, 1510, 1830);
      const tap = hold(t, 1180, 1405, 1450, 1640);
      frame.eyes = hold(t, 127, 602, 2020, 2410);
      frame.beat = tense * (0.62 + 0.38 * Math.sin((t - 513) / 98));
      p.tilt += energy * (5.4 * w + 1.1 * tense * Math.sin(t / 41) - 4.1 * tap);
      p.nod += 4.8 * w - 5.9 * tap + 2.2 * tense * Math.sin(t / 58);
      p.lean += 1.5 * w;
      p.blush += 0.89 * tense;
      p.smile += 0.84 * w;
      p.legR -= 9.2 * tap;
      p.kneeR += 3.7 * tap;
      p.toeR -= 7.7 * hold(t, 1280, 1480, 1570, 1860);
      p.bunnyEyes = hold(t, 1105, 1280, 1680, 1970);
      p.earL -= 28 * spring(t, 1434, 395, 438) * w;
      break;
    }
    case "puzzled": {
      const wait = hold(t, 284, 663, 1330, 1820);
      const second = hold(t, 1420, 1877, 1980, 2500);
      frame.beat = wait;
      p.tilt += (10.5 * wait - 6.5 * second) * energy;
      p.lean += 1.75 * wait - 1.19 * second;
      p.gazeX += (wait - second) * 0.76;
      p.nod += 3.5 * wait - 5.4 * second;
      p.earL += 14 * wait;
      p.earR += 19 * second;
      p.bunnyTilt = -9 * wait + 4 * second;
      p.toeL -= 5.3 * wait;
      break;
    }
    case "bawl": {
      const sob = (u: number) => hold(u, 341, 627, 721, 1040) + 0.95 * hold(u, 1025, 1275, 1390, 1700)
        + 0.6 * hold(u, 1730, 1916, 2010, 2337);
      frame.beat = sob(t);
      const inhale = hold(t, 12, 222, 291, 570);
      p.nod += 5.2 * w - 7 * inhale - 9.8 * frame.beat * energy;
      p.tilt += 5.5 * Math.sin((t - 316) / 247) * w * energy;
      p.breath += 3.4 * sob(t + 71);
      p.blush += 0.95 * w;
      p.concern = w;
      p.mist = Math.max(inhale, hold(t, 2400, 2640, 2690, 3080));
      p.bunnyLift += 5.4 * sob(t - 133);
      p.earR -= 13 * sob(t - 197);
      p.kneeL += 4.1 * sob(t + 52);
      p.kneeR += 3.6 * sob(t - 66);
      break;
    }
    case "siesta": {
      const nod = hold(t, 245, 843, 1810, 2480);
      frame.eyes = hold(t, 334, 810, 2580, 3050);
      frame.mouth = hold(t, 642, 1050, 2380, 2790);
      frame.beat = hold(t, 760, 1850, 2040, 2420);
      p.tilt -= (9.2 * w + 2.8 * nod) * energy;
      p.nod += 9 * nod + 2 * w - 6.2 * spring(t, 2330, 710, 420) * w;
      p.breath += 3.9 * frame.beat;
      p.blush += 0.44 * w;
      p.bunnyEyes = hold(t, 780, 1120, 2460, 2930);
      p.earL -= 13 * w;
      p.earR += 7.8 * w;
      p.toeR += 5 * nod;
      p.smile += 0.56 * hold(t, 2530, 2960, 3020, 3490);
      break;
    }
  }
  settleLids(p);
}
