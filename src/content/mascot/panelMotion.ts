import type { Box, Size } from "../widgetPosition";
import type { Activity } from "./activity";
import { blink, clamp, ease, hold, radians, shut, spring } from "./curves";
import type { Point, Pose } from "./motion";
import { FRAME_SIZE, PADDING, rotatePoint } from "./artwork";

export type Form = "chip" | "side" | "peek" | "badge" | "stage";
export type Placement = Box & { form: Form; flip: boolean; scale: number; x0: number; y0: number };
export type Grip = Point & { mirror: boolean; reach: number; curl: number };
export type Rim = {
  kind: "side" | "peek";
  angle: number;
  grips: Grip[];
  bunny?: Point & { angle: number };
};
export type Offset = { dx: number; dy: number; star?: Point & { size: number }; rim?: Rim };

// The grip plane stays in panel coordinates, even when the head dips or
// tilts. Only curled fingertips may cross onto the paper.
export const sideEdge = 456;
export const topEdge = 302;
export const pivot = { x: 373, y: 244 };
const lip = 29;

export function onPanel(point: Point, offset: Offset): Point {
  const q = offset.rim?.angle ? rotatePoint(point, pivot, offset.rim.angle) : point;
  return { x: q.x + offset.dx, y: q.y + offset.dy };
}

export function onFigure(point: Point, offset: Offset): Point {
  const q = { x: point.x - offset.dx, y: point.y - offset.dy };
  return offset.rim?.angle ? rotatePoint(q, pivot, -offset.rim.angle) : q;
}

export function fullPlacement(form: "chip" | "stage", x: number, y: number, size: number, flip = false): Placement {
  const scale = size / 768;
  const pad = scale * PADDING;
  return {
    form, flip, scale, x: x - size / 2 - pad, y: y - pad, width: scale * FRAME_SIZE,
    height: scale * FRAME_SIZE, x0: pad, y0: pad
  };
}

// Coordinates are relative to the widget. Measure the untransformed panel,
// not its opening animation. A small reserve stops resizing at a breakpoint
// from repeatedly switching forms.
export function panelPlacement(
  panel: Box, viewport: Size, icon: Box, previous?: Form
): Placement {
  const left = panel.x - 8;
  const right = viewport.width - panel.x - panel.width - 8;
  const space = Math.max(left, right);
  const margin = previous === "peek" || previous === "badge" ? 10 : 0;
  if (space >= 100 + margin && viewport.height >= 166 && panel.height >= 132) {
    const scale = Math.min(0.317, space / 330, (panel.height - 2) / 504);
    const flip = right > left;
    const width = (330 + lip) * scale;
    return {
      form: "side", flip, scale, x: flip ? panel.width - lip * scale : -330 * scale,
      y: Math.min(9, Math.max(0, panel.height - 504 * scale)), width, height: 504 * scale,
      x0: (330 - sideEdge) * scale, y0: 0
    };
  }
  if (panel.y >= 76 + (previous === "badge" ? 8 : 0)) {
    const scale = Math.min(0.31, (panel.y - 5) / (topEdge + 8), panel.width / 470);
    const width = 448 * scale;
    return {
      form: "peek", flip: false, scale, x: (panel.width - width) / 2,
      y: -(topEdge + 8) * scale, width, height: (topEdge + 8 + lip) * scale,
      x0: -160 * scale, y0: 8 * scale
    };
  }
  const size = Math.min(icon.width + 5, 30);
  const scale = size / 202;
  return {
    form: "badge", flip: false, scale, x: icon.x + (icon.width - size) / 2, y: icon.y + (icon.height - size) / 2,
    width: size, height: size, x0: size / 2 - 375 * scale, y0: size / 2 - 177 * scale
  };
}

export const signatureDuration = { side: 3760, peek: 3540, badge: 2220, chip: 0, stage: 0 };

// First the knuckles crest the rim, then the fingertips curl over it.
// The stationary contact is also used between actions and in still mode.
function grip(x: number, y: number, mirror: boolean, t: number, flex: number): Grip {
  return { x, y, mirror, reach: ease(t, 0, 200), curl: clamp(ease(t, 128, 336) - flex) };
}

function sideLook(p: Pose, t: number, gain: number, enter: boolean, reacting: boolean): Offset {
  const hand = enter ? t - 55 : 500;
  const lean = enter ? ease(t, 212, 918) : 1;
  const decay = 1 - ease(t, 3090, signatureDuration.side);
  const bounce = enter ? spring(t, 775, 595, 327) * decay : 0;
  const look = hold(t, 506, 1010, 1380, 1860);
  const follow = hold(t, 1209, 1600, 2100, 2530);
  const happy = hold(t, 1890, 2330, 2930, 3590);
  const retreat = hold(t, 1250, 1640, 1690, 2330);
  const back = enter ? 1 - ease(t, 1055, 1740) : hold(t, 60, 665, 1020, 1660);
  const hop = spring(t, 1520, 568, 391) * decay;
  const ear = spring(t, 1700, 476, 432) * decay;
  // The chest stays behind the jamb. She looks down at Bunny first, then
  // peeks further out while the ears catch up to the second bounce.
  const angle = -31 + (1 - lean) * 19 + gain * (6 * retreat - 4 * happy - 4.5 * bounce);
  const offset: Offset = {
    dx: 39 + 180 * (1 - lean) + gain * (19 * retreat - 9 * bounce - 12 * happy),
    dy: 9 + (1 - lean) * 28 + gain * (6 * look - 5 * happy),
    rim: {
      kind: "side", angle: radians(angle),
      grips: [grip(sideEdge, 290, false, hand, 0.15 * look)],
      bunny: { x: 432 + 106 * back - gain * (11 * hop + 9 * happy),
        y: 393 + 28 * back - gain * (14 * hop + 5 * happy), angle: radians(-25 + 20 * back + 6 * ear * gain) }
    }
  };
  p.tilt += 9 * lean;
  if (!reacting) {
    p.tilt += gain * (6 * follow - 7 * happy + 4 * bounce);
    p.gazeX += 0.83 * look + 0.17 * follow;
    p.gazeY += 0.65 * look + 0.95 * follow;
    p.nod += 3 * follow - 3 * happy;
    p.wonder = 0.76 * follow;
    p.blush += 0.78 * happy;
    p.smile = Math.max(p.smile, happy);
    shut(p, Math.max(blink(t, 1185), hold(t, 2240, 2400, 2680, 2930)));
    p.bunnyEyes = hold(t, 2420, 2570, 2820, 3040);
    p.earL += 20 * ear * gain;
    p.earR -= 19 * spring(t, 1780, 421, 380) * gain * decay;
    p.ribbon -= 4 * follow;
    const flash = hold(t, 1710, 1980, 2040, 2580) * gain;
    if (flash > 0) offset.star = { x: 333, y: 370 - 18 * flash, size: 17 * flash };
  }
  return offset;
}

function peekOver(p: Pose, t: number, gain: number, enter: boolean, reacting: boolean): Offset {
  const lift = enter ? ease(t, 374, 1100) : 1;
  const decay = 1 - ease(t, 3140, signatureDuration.peek);
  const springUp = enter ? spring(t, 982, 522, 314) * decay : 0;
  const check = hold(t, 764, 1170, 1450, 1930);
  const tuck = hold(t, 1490, 1905, 2000, 2570);
  const rise = hold(t, 2070, 2580, 2760, 3300);
  const settle = spring(t, 2480, 464, 314) * decay;
  const smile = hold(t, 2040, 2430, 3010, 3520);
  const offset: Offset = {
    dx: gain * (-17 * check + 14 * rise),
    dy: 23 + 263 * (1 - lift) + gain * (77 * tuck - 18 * check - 19 * springUp - 17 * rise - 11 * settle),
    rim: {
      kind: "peek", angle: 0,
      grips: [grip(292, topEdge, false, enter ? t - 25 : 500, 0.12 * check),
        grip(467, topEdge, true, enter ? t - 152 : 500, 0.22 * tuck)]
    }
  };
  if (!reacting) {
    p.tilt += gain * (-8 * check + 9 * rise + 2.9 * settle);
    p.ribbon += 4 * (rise - check);
    p.gazeX += 0.91 * (rise - check);
    p.gazeY += 0.79 * (check + rise);
    p.wonder = 0.95 * check;
    p.smile = Math.max(p.smile, smile);
    p.blush += 0.79 * smile;
    shut(p, Math.max(blink(t, 1270), hold(t, 1660, 1820, 2070, 2240)));
    const flash = hold(t, 2230, 2480, 2650, 3110) * gain;
    if (flash > 0) offset.star = { x: 540, y: 140 - 26 * flash, size: 19 * flash };
  }
  return offset;
}

export function perform(p: Pose, form: Form, t: number, activity: Activity, enter = true, reacting = false): Offset {
  const gain = activity === "quiet" ? 0.58 : activity === "lively" ? 1 : 0.81;
  const offset: Offset = { dx: 0, dy: 0 };
  if (form === "side" || form === "peek") {
    const end = signatureDuration[form];
    const at = clamp(t, 0, end);
    const pose = form === "side" ? sideLook : peekOver;
    return pose(p, at, gain, enter && at < end, reacting);
  }
  if (form === "badge" && t >= 0 && t < signatureDuration.badge) {
    const track = ease(t, 65, 1065);
    const focus = hold(t, 0, 164, 1050, 1330);
    const wink = hold(t, 950, 1110, 1460, 1720);
    const arc = Math.sin(track * Math.PI);
    const smile = hold(t, 706, 1180, 1630, 2150);
    p.gazeX += (2 * track - 1) * focus;
    p.gazeY -= 0.86 * arc;
    p.tilt += gain * ((track - 0.5) * 13 * focus - 10 * wink);
    p.nod += 4 * arc - 6 * wink;
    p.sparkle = Math.max(p.sparkle, focus);
    p.lidL = Math.max(p.lidL, wink);
    p.lidR *= 1 - wink;
    p.smile = Math.max(p.smile, smile);
    p.blush += smile * 0.96;
    p.playful = wink;
    offset.star = { x: 301 + 147 * track, y: 161 - 53 * arc, size: 23 * hold(t, 0, 206, 1160, 1540) };
  }
  return offset;
}
