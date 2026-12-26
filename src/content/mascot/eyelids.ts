import { gradient, shape, type Ink } from "./artwork";
import { clamp, ease } from "./curves";
import { SYMBOL_CLOSED_AT } from "./kaomoji";
import { symbolEye } from "./kaomojiArt";
import type { Pose } from "./motion";

type Side = -1 | 1;
const SYMBOL_START = 0.5;

// The lid and the iris have slightly different centers in the three-quarter view.
// In each lid's local coordinates, positive X points towards the temple.
export function lidFrame(p: Pose, side: Side) {
  const right = side > 0;
  const blink = clamp(right ? p.lidR : p.lidL);
  const closed = blink + (1 - blink) * 0.105 * clamp(p.gazeY);
  const cover = ease(closed, 0.005, 0.135);
  const frame = p.kaomoji;
  const signal = frame && !(right && frame.id === "raspberry") ? frame.eyes : 0;
  const foldIn = ease(signal, SYMBOL_CLOSED_AT, SYMBOL_START);
  const joy = clamp(0.9 * p.smile + 0.24 * p.playful + 0.4 * p.laugh);
  const inner = right ? -19.7 : -15.4;
  const outer = right ? 15.4 : 14.8;
  const innerY = (right ? -6.4 : -4.5) * (1 - closed) + (3.1 - 0.7 * joy) * closed;
  const outerY = (right ? -5.3 : -4.4) * (1 - closed) + (1.55 - 1.2 * joy) * closed;
  const mid = (right ? -11.15 : -10.8) * (1 - closed) + (8.72 - 14.12 * joy) * closed;
  return {
    side, closed, cover, foldIn, inner, outer, innerY, outerY, mid,
    gap: (1 - closed) * (right ? 18.5 : 18.7),
    fold: cover * (1 - ease(closed, 0.008, 0.8)),
    thickness: 5.06 - 3.05 * closed,
    symbol: signal >= SYMBOL_START,
    opening: ease(signal, SYMBOL_START, 0.97)
  };
}

type Lid = ReturnType<typeof lidFrame>;

// Restore the skin, watercolor grain and the lock of hair behind the painted lash.
// Only the two small patches are cached. No canvas filters run during playback.
function paintSkin(c: Ink, image: HTMLImageElement, right: boolean): void {
  const x = right ? 399 : 334, y = right ? 201 : 211;
  if (right) {
    c.save();
    c.clip(new Path2D("M413.35 185Q418 188 425 192L422 198L415 206L412 198Z"));
    c.drawImage(image, 420, 202, 12, 19, 413.3, 185.5, 12, 23);
    shape(c, "M414.7 185Q418.2 192 415.6 205L414 208Q415.6 197 414.7 185",
      gradient(c, 414, 187, 417, 203, "#9e7c68", "#87644e", "#966e52"));
    c.restore();
  } else {
    shape(c, "M311.7 209.4Q313 205.7 317 201.5L321.4 201V209L318 215L315 212.5Z",
      gradient(c, 312, 204, 319, 210, "#d19870", "#edb487", "#ffe0bb"));
  }
  const region = right
    ? "M374 192Q377 187 377 182Q390 178 411 182L414.8 184Q417.7 200 411.4 215Q400 219.8 387 215Z"
    : "M312.3 209.7L315.8 204.3L319.3 202.1L321.1 200.9L324.5 199.1L324.35 193Q329.4 190.8 334.7 193.1L336.55 194.4L340 193.5L346 193.5L353.4 199L352 224Q344 229 332 225Q322 221 312.3 209.7Z";
  c.clip(new Path2D(region));
  c.fillStyle = gradient(c, x, y - 19, x, y + 15, "#fbe0c8", "#fbe4ce", "#fae4d0", "#fbe4cf", "#fad7be");
  c.fillRect(x - 35, y - 23, 70, 47);
  c.globalAlpha = 0.22;
  c.drawImage(image, 353, 195, 23, 27, x - 29, y - 20, 58, 38);
  c.globalAlpha = 1;
  const tint = (dx: number, dy: number, radius: number, color: string) => {
    const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    c.fillStyle = g;
    c.fillRect(x - 30, y - 23, 60, 46);
  };
  tint(right ? 16 : -18, right ? 13 : -5, 21, right ? "#f5ae8a8c" : "#e7a27279");
  tint(right ? -19 : 16, 4, 15, "#fae4cdde");
}

const skinCache = new WeakMap<HTMLImageElement, Map<Side, HTMLCanvasElement>>();

export function coverEye(c: Ink, image: HTMLImageElement, lid: Lid, look: number): void {
  if (!lid.cover && !look) return;
  const right = lid.side > 0;
  const x = right ? 366 : 303, y = right ? 174 : 184;
  let layers = skinCache.get(image);
  if (!layers) {
    layers = new Map();
    skinCache.set(image, layers);
  }
  let skin = layers.get(lid.side);
  if (!skin) {
    const base = image.ownerDocument.createElement("canvas");
    base.width = 64 * 3;
    base.height = 53 * 3;
    const paint = base.getContext("2d")!;
    paint.scale(3, 3);
    paint.translate(-x, -y);
    paintSkin(paint, image, right);
    skin = image.ownerDocument.createElement("canvas");
    skin.width = base.width;
    skin.height = base.height;
    const layer = skin.getContext("2d")!;
    // Feather only the perimeter. The center must fully occlude the original iris.
    layer.filter = "blur(2.85px)";
    layer.drawImage(base, 0, 0);
    layer.filter = "none";
    layer.drawImage(base, 0, 0);
    layer.globalCompositeOperation = "destination-in";
    layer.filter = "blur(2.7px)";
    layer.drawImage(base, 0, 0);
    layers.set(lid.side, skin);
  }
  // The original iris extends beyond the moving eye opening. Clear its
  // full footprint below the lash before applying the animated lid clip.
  if (look && lid.cover < 1) {
    c.save();
    c.globalAlpha *= look;
    c.clip(new Path2D(right
      ? "M387 197Q400 195 413 196C414 211 410 219 398 219Q388 215 387 197Z"
      : "M325 208Q338 205 347 207Q353 211 353 218Q351 226 342 228C330 226 324 214 325 208Z"));
    c.drawImage(skin, x, y, 64, 53);
    c.restore();
  }
  if (!lid.cover) return;
  c.save();
  c.globalAlpha *= lid.cover;
  c.drawImage(skin, x, y, 64, 53);
  c.restore();
}

export function clipOpening(c: Ink, lid: Lid): void {
  const { inner, outer, innerY, outerY, mid, gap } = lid;
  c.beginPath();
  c.moveTo(inner, innerY);
  c.bezierCurveTo(inner + 7, mid - 0.36, outer - 6, mid - 1.24, outer, outerY);
  c.bezierCurveTo(outer - 6, mid - 1.24 + gap * 1.44, inner + 7, mid - 0.36 + gap * 1.73, inner, innerY);
  c.closePath();
  c.clip();
}

function lash(c: Ink, lid: Lid): void {
  const { inner, outer, innerY, outerY, mid, thickness: h, closed, foldIn } = lid;
  const path = new Path2D();
  path.moveTo(inner, innerY);
  path.bezierCurveTo(inner + 6, mid - h * 0.94, outer - 7.2, mid - h * 1.95, outer + 1.3, outerY - h * 0.67);
  path.quadraticCurveTo(outer + 3.5, outerY - h * 0.41, outer + 5 - closed * 0.45, outerY - h * 0.48);
  const tail = outerY + 1.45 - closed * 0.9;
  path.quadraticCurveTo(outer + 2, outerY - 0.3, outer - 0.3, tail);
  path.bezierCurveTo(outer - 5, mid - 1.24, inner + 7, mid - 0.36, inner, innerY);
  path.closePath();
  c.save();
  c.translate(0, -0.8);
  c.fillStyle = "#ba71433f";
  c.strokeStyle = "#db885629";
  c.lineWidth = 1.2;
  c.fill(path);
  c.stroke(path);
  c.restore();
  c.fillStyle = gradient(c, inner, 0, outer + 5, 0, "#9b5b3d", "#48291b", "#2a1a14", "#291812", "#613a23");
  c.fill(path);
  // Root the short lashes on the same curve at 13% from the outer corner.
  // Pull them in as the single line turns into a symbol.
  const rootY = 0.659 * tail + 0.295 * (mid - 1.24) + 0.044 * (mid - 0.36) + 0.002 * innerY;
  c.globalAlpha *= 1 - foldIn;
  c.translate(outer - 2.91, rootY - 0.92);
  c.rotate(0.074 * (outerY - mid));
  shape(c, "M-1.8 -.18Q1.1 .36 4.8 2.18Q2.1 2.6 .4 1.1Q.48 2.45 1.85 3.95Q-.45 3.3 -1.8 -.18Z", "#492719db");
}

export function drawLid(c: Ink, lid: Lid, frame: Pose["kaomoji"]): void {
  const { side, closed, fold, foldIn, cover, opening, mid } = lid;
  if (fold > 0) {
    c.save();
    c.globalAlpha *= fold;
    c.translate(0, 5.1 * closed);
    const line = side > 0 ? "M-20 -13Q-15 -22 12 -15Q-12 -19.4 -20 -13Z" : "M-12 -13.7Q-8 -20.1 10 -16Q-6 -17.8 -12 -13.7Z";
    shape(c, line, gradient(c, -20, -13, 13, -15, "#bd714750", "#ac5b37a8", "#be79526d", "#c6794300"));
    c.restore();
  }
  // Switch at the narrowest point instead of crossfading the two outlines.
  // Even a paused frame or a release in mid-wink has a single eye contour.
  const center = 0.74 * mid - 0.38;
  if (frame && lid.symbol) {
    c.save();
    c.translate(0, center * (1 - opening));
    c.scale(0.94 + 0.06 * opening, 0.16 + 0.84 * opening);
    symbolEye(c, frame, side);
    c.restore();
  } else if (cover > 0) {
    c.save();
    c.globalAlpha *= cover;
    c.translate(0, center * 0.66 * foldIn);
    c.scale(1 - 0.25 * foldIn, 1 - 0.66 * foldIn);
    lash(c, lid);
    c.restore();
  }
}
