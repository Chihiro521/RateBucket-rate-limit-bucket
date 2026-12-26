import { gradient, oval, rotateAt, shape, type Artwork, type Ink } from "./artwork";
import type { Pose } from "./motion";
import { onPanel, pivot, sideEdge, topEdge, type Grip, type Offset, type Rim } from "./panelMotion";
import { sleeve, toy } from "./skeleton";
import { glint } from "./stories";

// Local +y points over the lip, towards the reader. The thumb rests on
// the hidden face. Staggered knuckles and separate fingertip arcs keep the
// palm full-sized as the four visible fingers curl down over the edge.
function fingers(c: Ink, grip: Grip, side: boolean): void {
  const { x, y, reach, mirror, curl } = grip;
  if (!reach) return;
  c.save();
  c.translate(x, y);
  if (side) c.rotate(-Math.PI / 2);
  if (mirror) c.scale(-1, 1);
  c.beginPath();
  c.rect(-40, -44, 80, 44 + 27 * curl);
  c.clip();
  if (curl) {
    c.save();
    c.globalAlpha = 0.37 * curl;
    oval(c, 1, 7, 24, 11, "#5533295c");
    oval(c, 1, 6, 19, 15, "#79503485");
    c.restore();
  }
  c.translate(0, 23 * (1 - reach));
  const pinky = 1 + 6.5 * curl;
  const ring = 1 + 13.6 * curl;
  const middle = 2.6 + 14.8 * curl;
  const index = 1 + 12.8 * curl;
  const outline = `M-22 -3 C-21 -9 -18 -12 -14 -12 Q-11 -16 -6 -15
    Q-2 -19 4 -17 C8 -17 10 -14 13 -13 Q19 -13 21 -4
    Q23.5 3 21.4 ${index - 3} C20 ${index + 2} 14 ${index + 2} 11.6 ${index - 2.6}
    C10.2 ${middle + 3} 3 ${middle + 1.6} 0 ${middle - 3.5}
    C-3 ${ring + 2.6} -10 ${ring + 1} -10.9 ${ring - 5.8}
    C-12.6 ${pinky + 2.1} -18.8 ${pinky + 1.7} -20.2 ${pinky - 2.8} Q-22 1 -22 -3Z`;
  shape(c, outline, gradient(c, -5, -17, 1, middle + 2,
    "#eba476", "#ffcfab", "#ffe7ce", "#ffedd6", "#f1ad85"), "#78412b", 1.65);
  c.save();
  c.clip(new Path2D(outline));
  shape(c, "M-24 11Q-19 16 -17 -7L-14 -15L-25 -16Z", "#b956393d");
  shape(c, "M-12 -11Q-1 -18 10 -13Q14 -11 18 -7Q3 -10 -12 -6Z", "#ffefda7d");
  for (const [xx, bottom, tip] of [[-10.9, ring - 5.8, -3], [0, middle - 3.5, -6], [11.6, index - 2.6, -4.5]]) {
    c.save();
    c.translate(xx, bottom);
    const n = tip - bottom;
    shape(c, `M-2 2Q-0.4 -4 -2 ${n}Q3 -7 1 4Z`, "#d5724557");
    shape(c, `M-0.85 0.3 Q-0.3 -5 -1.9 ${n} Q1.4 -7 0.6 0.2Z`, "#9d4e2e");
    shape(c, `M-3 ${n + 1}q0.9 -1 1.3 -0.7`, null, "#ce79467a", 0.8);
    c.restore();
  }
  for (const [xx, yy] of [[-16, pinky], [-5, ring], [6, middle], [16, index]]) {
    oval(c, xx - 0.5, yy - 5, 2.7, 3, "#fff5e5b0");
    oval(c, xx + 0.7, yy - 3.4, 2.4, 1, "#f3a98857");
    oval(c, xx, -6, 2.1, 1.3, "#fff3db99");
  }
  c.restore();
  c.restore();
}

function shoulders(c: Ink, art: Artwork, off: Offset, rim: Rim): void {
  for (const g of rim.grips) {
    const upper = g.mirror ? art.right : art.left;
    const shoulder = onPanel(upper.shoulder, off);
    const elbow = rim.kind === "side"
      ? { x: shoulder.x + 9, y: shoulder.y + 46 }
      : { x: g.x + (g.mirror ? 6 : -6), y: shoulder.y + 74 };
    sleeve(c, art.upper, { x: 722, y: 460 }, { x: 732, y: 565 }, shoulder, elbow, g.mirror ? 0.65 : -0.65);
  }
}

// Use the original navy sleeve and its button. The cuff is attached to the
// back of the wrist, so the shoulders can move without dragging the hand.
function forearms(c: Ink, art: Artwork, off: Offset, rim: Rim): void {
  for (const g of rim.grips) {
    if (!g.reach) continue;
    const sign = g.mirror ? 1 : -1;
    const side = rim.kind === "side";
    const behind = 45 * (1 - g.reach);
    const cuff = side
      ? { x: g.x - 12 + behind, y: g.y + 9 }
      : { x: g.x + sign * 10, y: g.y - 14 + behind };
    const elbow = side
      ? { x: Math.min(g.x + 12, onPanel(art.left.shoulder, off).x + 6) + behind, y: g.y + 82 }
      : { x: g.x + sign * 49, y: g.y + 52 + behind };
    sleeve(c, art.puff, { x: 443, y: 486 }, { x: 455, y: 594 }, cuff, elbow, -sign * 0.71, 34);
  }
}

export function drawRim(c: Ink, art: Artwork, p: Pose, off: Offset, rim: Rim, drawBust: () => void): void {
  const side = rim.kind === "side";
  c.save();
  c.beginPath();
  c.rect(-64, -64, side ? sideEdge + 64 : 896, side ? 896 : topEdge + 64);
  c.clip();
  shoulders(c, art, off, rim);
  c.save();
  if (side) {
    c.clip(new Path2D("M0 -64H456V382Q426 371 393 351L0 306Z"));
  }
  c.translate(off.dx, off.dy);
  rotateAt(c, pivot, rim.angle);
  drawBust();
  c.restore();
  forearms(c, art, off, rim);
  if (rim.bunny) {
    c.save();
    c.translate(rim.bunny.x, rim.bunny.y);
    c.rotate(rim.bunny.angle);
    c.scale(1.16, 1.16);
    c.translate(-448, -410);
    toy(c, art, p);
    c.restore();
  }
  if (off.star) glint(c, off.star.x, off.star.y, off.star.size);
  c.restore();
  for (const g of rim.grips) fingers(c, g, side);
}
