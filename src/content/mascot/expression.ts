import { gradient, oval, shape, type Ink } from "./artwork";
import { clamp, ease } from "./curves";
import { clipOpening, coverEye, drawLid, lidFrame } from "./eyelids";
import { symbolMouth } from "./kaomojiArt";
import type { Pose } from "./motion";

const eyes = [
  {
    side: -1, x: 337.5, y: 212, center: 334.5, angle: -0.165, top: 204.4,
    iris: "M327 198L346 198Q351.2 207.4 347.4 218Q345 224 338 222.3Q327 218 327 198Z"
  },
  {
    side: 1, x: 401.3, y: 202.1, center: 401.3, angle: -0.125, top: 194.2,
    iris: "M390 188L411 189Q414.5 202.5 406.8 212Q404 214 399 213Q389.8 210 390 188Z"
  }
] as const;

type Eye = typeof eyes[number];

export function gazeFrame(p: Pick<Pose, "gazeX" | "gazeY">) {
  const dx = clamp(p.gazeX, -1, 1) * 3.5;
  const dy = clamp(p.gazeY, -1, 1) * 3.1;
  const look = ease(Math.abs(p.gazeX) + Math.abs(p.gazeY), 0, 0.18);
  // Let the lower lid follow part of the upward glance. A little of the
  // white still shows below the iris at the highest point of the flight.
  return { dx, dy, look, rise: Math.max(-dy, 0) * 0.62 };
}

// Keep the lash and corners of each eye fixed as the lower contour lifts.
function clipSclera(c: Ink, eye: Eye, rise: number): void {
  c.beginPath();
  if (eye.side < 0) {
    c.moveTo(320.4, 208.5);
    c.quadraticCurveTo(331, 200, 343.4, 204.3);
    c.bezierCurveTo(350, 206, 350.4, 216 - rise, 347.6, 219.8 - rise);
    c.quadraticCurveTo(345.7, 223.4 - rise, 340, 223 - rise);
    c.quadraticCurveTo(328, 222 - rise, 320.4, 208.5);
  } else {
    c.moveTo(385, 196);
    c.quadraticCurveTo(398, 190, 414.3, 194.8);
    c.quadraticCurveTo(414.6, 207 - rise, 407.6, 212 - rise);
    c.quadraticCurveTo(398, 216 - rise, 392, 210.8 - rise);
    c.quadraticCurveTo(388, 207, 385, 196);
  }
  c.clip();
}

function iris(c: Ink, image: HTMLImageElement, eye: Eye, p: Pose, closed: number, gaze: ReturnType<typeof gazeFrame>): void {
  const { x, y, angle, top } = eye;
  const { dx, dy, look, rise } = gaze;
  clipSclera(c, eye, rise);
  if (look > 0) {
    c.save();
    c.globalAlpha *= look;
    c.fillStyle = gradient(c, x, y - 10, x, y + 12, "#9e806c", "#fff4e9", "#fff5e9", "#ffeada", "#f8d8be");
    c.fillRect(x - 22, y - 15, 44, 32);
    c.translate(dx, dy);
    c.clip(new Path2D(eye.iris));
    // Slide only the painted iris. The dark strip under the lash is
    // revealed on a downward glance, without copying the lash itself.
    c.fillStyle = "#1d2630";
    c.fillRect(x - 16, y - 18, 32, 35);
    const height = y + 14 - top;
    c.drawImage(image, x - 15, top, 30, height, x - 15, top, 30, height);
    const shadow = c.createLinearGradient(x, top - 5, x, top + 1.8);
    shadow.addColorStop(0, "#191a1c");
    shadow.addColorStop(0.72, "#192631");
    shadow.addColorStop(0.81, "#1f2b34d4");
    shadow.addColorStop(1, "#23323a00");
    c.fillStyle = shadow;
    c.fillRect(x - 15, top - 5, 30, 7);
    c.restore();
  }
  const light = clamp(p.sparkle + p.mist + p.wonder) * (1 - ease(closed, 0.08, 0.54));
  if (light <= 0.01) return;
  c.globalAlpha *= light;
  const px = x + dx - 3.3;
  const py = y + dy - 1.6;
  oval(c, px, py, 2.25, 2.18, "#fff7e1");
  if (p.star > 0) {
    c.save();
    c.translate(px + 2.5, py + 2.9);
    c.globalAlpha *= p.star;
    c.rotate(angle);
    const radius = 5.4 + 1.9 * p.star;
    const amber = c.createRadialGradient(0, 0, 0, 0, 0, radius + 2.4);
    amber.addColorStop(0, "#ffefb2ed");
    amber.addColorStop(1, "#ffae4f00");
    oval(c, 0, 0, radius + 2.4, radius + 2.4, amber);
    c.scale(radius / 7, radius / 7);
    shape(c, "M0 -8Q1 -1.4 6.7 0Q1 1 0 8Q-1 1 -6.7 0Q-1 -1 0 -8Z", "#fffddd", "#ffd575", 0.84);
    oval(c, 5.4, -4.4, 1.3, 1.3, "#fff9db");
    c.restore();
  } else if (p.wonder || p.playful) {
    c.save();
    c.translate(px, py);
    c.scale(1, 1.16);
    c.globalAlpha *= Math.max(p.wonder, p.playful);
    shape(c, "M0 -5Q0 0 4.6 0Q0 0 0 5Q0 0 -4.6 0Q0 0 0 -5Z", "#fffced");
    c.restore();
  }
  if (p.mist) {
    c.save();
    c.globalAlpha *= p.mist;
    c.translate(x, y);
    c.rotate(angle);
    shape(c, "M-12 6 Q0 12 12 5 Q4 18 -12 10Z", "#badbeaac");
    shape(c, "M-9 8 Q-5 10 1 9", null, "#fff8e9", 1.6);
    c.restore();
  }
  oval(c, px + 8, py + 7.4, 1.34, 1.28, "#fffced");
}

function eyesAndLids(c: Ink, image: HTMLImageElement, p: Pose): void {
  const resting = Math.abs(p.gazeX) + Math.abs(p.gazeY) < 0.001 && p.sparkle + p.mist + p.wonder < 0.01;
  const gaze = gazeFrame(p);
  for (const eye of eyes) {
    const { side, center, x, y, angle } = eye;
    const lid = lidFrame(p, side);
    if (resting && !lid.cover) continue;
    coverEye(c, image, lid, gaze.look);
    c.save();
    c.translate(center, y);
    c.rotate(angle);
    c.scale(side, 1);
    // Never resample the original face through a zero-area path. Even a
    // subpixel seam in a closed eye can look like an extra line at small sizes.
    if (lid.gap > 0.08) {
      c.save();
      clipOpening(c, lid);
      c.scale(side, 1);
      c.rotate(-angle);
      c.translate(-center, -y);
      // Only restore the original eye while it is still visible. Otherwise
      // the old iris reappears outside the new one as a blink opens.
      if (lid.cover && gaze.look < 1) {
        c.save();
        c.globalAlpha *= 1 - gaze.look;
        c.drawImage(image, x - 27, y - 16, 54, 34, x - 27, y - 16, 54, 34);
        c.restore();
      }
      iris(c, image, eye, p, lid.closed, gaze);
      c.restore();
    }
    drawLid(c, lid, p.kaomoji);
    c.restore();
  }
}

export function expression(c: Ink, image: HTMLImageElement, p: Pose): void {
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  eyesAndLids(c, image, p);
  if (p.puff > 0) {
    // The far cheek is under her hair. Round out the exposed cheek
    // from the ear to the jaw while keeping both endpoints attached.
    c.save();
    const air = p.puff;
    c.globalAlpha = air;
    c.beginPath();
    const contour = () => c.bezierCurveTo(332 - 4 * air, 242 + 3.6 * air, 329 - 7.5 * air, 238 - air, 322.5, 222);
    c.moveTo(322.5, 222);
    c.bezierCurveTo(337, 223, 348, 231, 349, 246.5);
    contour();
    c.fillStyle = gradient(c, 323, 240, 329, 225, "#edb095", "#ffd9bf", "#ffe1c9", "#fce0c700");
    c.fill();
    c.beginPath();
    c.moveTo(349, 246.5);
    contour();
    c.strokeStyle = "#8b513f";
    c.lineWidth = 1.15;
    c.stroke();
    c.restore();
  }
  if (p.blush > 0.015) {
    for (const [x, y] of [[340, 229], [399, 220]]) {
      c.save();
      c.translate(x + (x < 369 ? -3 : 1) * p.puff, y + p.puff);
      c.rotate(-0.17);
      c.globalAlpha = p.blush;
      c.scale(1 + 0.12 * p.puff, 0.53 + 0.08 * p.puff);
      const blush = c.createRadialGradient(0, 0, 0, 0, 0, 17);
      blush.addColorStop(0, "#f37369bd");
      blush.addColorStop(1, "#ff7c6200");
      oval(c, 0, 0, 17, 17, blush);
      c.scale(1, 1.89);
      shape(c, "M-6 2l1.8-4M-1.5 2.3l1.9-4.6M3 2l1.8-4", null, "#c46d5ec9", 1.18);
      if (p.puff > 0) {
        c.globalAlpha *= p.puff;
        c.scale(x < 369 ? -1 : 1, 1);
        shape(c, "M-6 -1Q-2 -4 1 -2.4", null, "#fff1dda1", 1.4);
        shape(c, "M4 7Q9 6 10 3", null, "#b9694d70", 1.1);
      }
      c.restore();
    }
  }
  const face = Math.max(p.smile, p.yawn, p.concern, p.pout, p.wonder);
  if (face > 0.005) {
    c.save();
    c.translate(369, 237);
    c.rotate(-0.13);
    c.globalAlpha = clamp(face * 4) * (1 - ease(p.kaomoji?.mouth ?? 0, 0, 0.55));
    oval(c, 0, 0, 8.7, 4.35, gradient(c, 0, -4, 0, 4, "#fbe6d1", "#fce4cd"));
    if (p.yawn > 0.02) {
      oval(c, 0, 0.5, 1.6 + 3.3 * p.yawn, 0.9 + 5.7 * p.yawn, "#915542");
      oval(c, 0.2, 2.1 * p.yawn, 0.7 + 2.9 * p.yawn, 3.2 * p.yawn, "#e78b77");
    } else {
      // Two curves share the corners so a gasp can flow into a grin.
      const round = p.wonder;
      const grin = p.smile * (1 - round) * (1 - p.pout);
      const size = 2.6 + 5.5 * grin + 2.4 * p.concern + 1.8 * round + 2.3 * p.laugh + 2 * p.puff;
      const corner = -2 * grin + p.concern + p.pout + 0.9 * p.puff;
      const mid = 3.15 * grin - 1.4 * p.concern - 1.6 * p.pout - 0.55 * p.puff;
      const open = p.joy * (1 - round);
      const top = mid - 4.9 * round - 3.3 * open;
      const bottom = mid + 5.4 * round + (5 + 1.5 * p.laugh) * open;
      const tip = 1.9 * p.playful;
      c.beginPath();
      c.moveTo(-size, corner - 1.3 * p.puff);
      const bend = size * (0.35 + 0.65 * round);
      const tuck = 1.3 * p.puff;
      c.bezierCurveTo(-bend + tuck, top * 1.33 + tuck, bend - tuck, top * 1.33 + tuck, size, corner - tip - tuck);
      c.lineWidth = 1.35;
      c.strokeStyle = "#9a5542";
      if (round + open > 0.001) {
        c.bezierCurveTo(bend - tuck, bottom * 1.33 + tuck, -bend + tuck, bottom * 1.33 + tuck, -size, corner - tuck);
        c.fillStyle = gradient(c, 0, top, 0, bottom, "#873e39", "#bd6157", "#f7a58c");
        c.fill();
        c.stroke();
        c.save();
        c.clip();
        if (p.laugh > 0) {
          c.save();
          c.globalAlpha *= p.laugh * open;
          shape(c, "M-9 -4H9V-0.8Q0 2 -9 -0.8Z", "#ffedcf");
          c.restore();
        }
        oval(c, 0, bottom, size * 0.76, 3.1 * (round + open), "#ffad99");
        c.restore();
      } else {
        c.stroke();
      }
    }
    c.restore();
  }
  if (p.kaomoji) symbolMouth(c, p.kaomoji);
  // A symbol already carries the expression. Keep the painted brow under
  // the bangs, including on the open side of a wink.
  const brow = p.kaomoji ? 0 : Math.max(p.wonder, p.concern, p.puff);
  if (brow > 0.01) {
    // Only the right brow is fully visible between the bangs. Replace
    // the painted stroke in that opening before drawing the lifted brow.
    c.clip(new Path2D("M380 164L400 163L410 176L379 180Z"));
    c.globalAlpha = brow;
    shape(c, "M378 166Q394 165 409 170L410 174Q395 170 378 172Z",
      gradient(c, 379, 169, 405, 169, "#f7d6b7", "#fce3ca", "#fce4ca"));
    c.beginPath();
    c.moveTo(378, 169 - 2 * p.concern + 7 * p.puff);
    c.quadraticCurveTo(393, 167 - 3 * p.wonder + 2 * p.puff, 408, 171 + 3 * p.concern);
    c.strokeStyle = "#a07c60c4";
    c.lineWidth = 1.98;
    c.stroke();
  }
  c.restore();
}
