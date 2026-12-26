import { type Artwork, type Ink, gradient, oval, shape, stamp } from "./artwork";
import { flightAt } from "./flight";
import { type Action, type Point, type Pose, clamp, durations, ease, hold } from "./motion";

const spark = "M0 -11C1 -3 3 -1 8 0Q1 1 0 11Q-1 1 -8 0Q-1 -1 0 -11Z";
const heart = "M0 9C-21 -4 -7 -14 0 -6C7 -14 21 -4 0 9Z";

export function book(c: Ink, art: Artwork, pose: Pose, left: Point, right: Point, cover = true): void {
  const carry = pose.left.carry;
  if (carry <= 0.216) return;
  // The two grips define a rigid spine and a shared cover plane. The
  // cover tips towards the lap before the hands separate.
  const w = Math.min(pose.book, ease(carry, 0.55, 0.73));
  const mid = (left.x + right.x) / 2;
  const y = (left.y + right.y) / 2;
  const roll = Math.atan2(right.y - left.y, right.x - left.x);
  const width = Math.hypot(right.x - left.x, right.y - left.y) / 197;
  if (cover && w > 0.005) {
    c.save();
    c.translate(mid, y);
    c.rotate(roll);
    c.globalAlpha = ease(w, 0, 0.53);
    c.scale(width, 0.67 * (0.51 + 0.49 * w));
    c.translate(-575, -705);
    // Preserve the same painted spine and cover throughout the opening arc.
    shape(c, "M491 647L567 663L650 645L642 719L567 739L506 721Z", "#282734");
    stamp(c, art.book);
    if (pose.page > 0 && pose.page < 1) {
      const lift = Math.sin(Math.PI * pose.page);
      const x = 568 + 77 * Math.cos(Math.PI * pose.page);
      const top = 638 - lift * 31;
      const paper = gradient(c, x, top, 568, 659, "#fff8e8", "#f4ddbf", "#fff6de");
      c.beginPath();
      c.moveTo(568, 660);
      c.quadraticCurveTo((568 + x) * 0.5 + 17 * lift, 629 - lift * 24, x, top);
      c.lineTo(x + 3, top + 5 + lift * 21);
      c.quadraticCurveTo((568 + x) * 0.5 + 8 * lift, 641 - 18 * lift, 568, 660);
      c.fillStyle = paper;
      c.fill();
      c.lineWidth = 1.65;
      c.strokeStyle = "#a87956";
      c.stroke();
    }
    c.restore();
  }

  // Each grip is anchored to one wrist and moves with its corner of the book.
  for (const side of ["left", "right"] as const) {
    const point = side === "left" ? left : right;
    c.save();
    c.translate(point.x, point.y);
    c.globalAlpha = ease(carry, 0.216, 0.249);
    // The right hand nudges the page, then settles back against the cover.
    const nudge = side === "right" ? Math.sin(Math.PI * ease(pose.page, 0, 0.54)) * w : 0;
    c.rotate(roll + (side === "left" ? 1 : -1) * (1 - ease(carry, 0.21, 0.55)) * 0.53 + 0.14 * nudge);
    c.translate(-nudge, -1.9 * nudge);
    c.scale(0.64, 0.67);
    c.translate(side === "left" ? -482 : -670, -704);
    stamp(c, side === "left" ? art.holdL : art.holdR);
    c.restore();
  }
}

export function patSatchel(c: Ink, art: Artwork, wrist: Point, weight: number): void {
  if (weight <= 0.2) return;
  c.save();
  c.translate(wrist.x, wrist.y);
  c.rotate(-0.18);
  c.globalAlpha *= ease(weight, 0.2, 0.25);
  c.scale(0.64, 0.67);
  c.translate(-670, -704);
  stamp(c, art.holdR);
  c.restore();
}

// The body stays on the fingertip while the wings keep moving.
export function butterfly(c: Ink, t: number, tip: Point): void {
  const opacity = ease(t, 0, 327) * (1 - ease(t, 5440, 5970));
  if (!opacity) return;
  const perched = ease(t, 3500, 3810) - ease(t, 4800, 5110);
  const point = flightAt(t, tip);
  const past = flightAt(t - 35, tip);
  const beat = Math.cos(t / 48 - (Math.min(4800, Math.max(3810, t)) - 3810) / 65);
  const width = 0.62 + 0.37 * beat;
  for (let i = 1; i <= 4; i++) {
    const trail = flightAt(t - 69 * i, tip);
    c.save();
    c.globalAlpha = opacity * (1 - perched) * (5 - i) * 0.17;
    c.translate(trail.x, trail.y + 2 * i + 5 * Math.cos(t / 140 + i));
    const s = 0.45 - 0.055 * i;
    c.scale(s, s);
    shape(c, spark, "#dda450");
    c.restore();
  }
  c.save();
  c.globalAlpha = opacity;
  c.translate(point.x, point.y);
  c.rotate(clamp((point.x - past.x) * 0.031, -0.62, 0.62) + 0.12 * Math.cos(t / 211));
  c.translate(0, -10);
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign * width, 1);
    const fill = gradient(c, 0, 0, 24, -21, "#fdf2b1", "#f8c060", "#ed9249", "#915136");
    shape(c, "M2 2C9 -19 31 -27 30 -18Q29 -4 20 0C32 11 15 22 8 13L2 5Z", fill, "#743d30", 2.1);
    shape(c, "M3 2Q17 -3 25 -16M2 4Q18 1 22 6M9 -8L16 -5", null, "#a8572b", 1.08);
    oval(c, 22, -15, 3.2, 1.9, "#fff4c6");
    oval(c, 15, 9, 2.6, 2.6, "#fff3cc");
    oval(c, 19, -9.6, 1.6, 1.35, "#fff8dc");
    c.restore();
  }
  oval(c, 0, -0.3, 2.6, 10, "#5f4037");
  shape(c, "M0 -8Q-1 -15 -7 -16M0 -8Q1 -15 7 -16", null, "#623f34", 1.5);
  c.restore();
}

// Decorative accents live in character space and never participate in hit tests.
export function accents(c: Ink, action: Action, t: number, pose: Pose): void {
  const end = durations[action];
  const w = ease(t, 90, 520) * (1 - ease(t, end - 660, end - 130));
  if (w <= 0) return;
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  if (action === "pat" || action === "cheer") {
    const isPat = action === "pat";
    const time = isPat ? pose.patTime : t;
    const interval = isPat ? 218 / pose.patRate : 157;
    const count = isPat ? Math.floor((time - t) / interval) + Math.ceil(1200 / interval) : 11;
    for (let i = Math.max(0, count - 11); i < count; i++) {
      const progress = (time - 125 - i * interval) / (isPat ? 1070 : 1230);
      if (progress < 0 || progress >= 1) continue;
      const side = i % 2 ? 1 : -1;
      const phase = Math.sin(progress * Math.PI);
      const x = 381 + side * (124 + (i % 4) * 10 + 52 * progress + 10 * Math.sin(i * 3 + progress * 5));
      const y = 141 + (i % 3) * 38 - progress * (isPat ? 146 : 173);
      c.save();
      c.translate(x, y);
      c.rotate(0.25 * Math.sin(i + progress * 5));
      const size = (1.26 + i % 3 * 0.35) * (0.4 + 0.6 * phase) * Math.min(1, 0.5 + pose.patRate / 2);
      c.scale(size, size);
      c.globalAlpha = w * Math.min(1, 2.5 * phase);
      const pink = isPat && (pose.patRate < 1 || i % 3 !== 1);
      shape(c, pink ? heart : spark, pink ? "#ef8987" : "#efb84f", pink ? "#ffe4dc" : "#fff4ca", 1.45);
      if (pink) oval(c, -5.1, -4.6, 1.7, 1.45, "#fff4e4");
      c.restore();
    }
  } else if (action === "curious") {
    const wonder = hold(t, 275, 611, 1120, 1570);
    c.globalAlpha = wonder;
    c.translate(505 + 6 * wonder, 136 - 19 * wonder);
    c.rotate(0.31 - 0.5 * wonder);
    const question = "M-10 -7C-12 -23 14 -26 10 -8C9 -1 -2 -3 -2 6";
    shape(c, question, null, "#fff6dd", 8);
    shape(c, question, null, "#be803b", 4);
    oval(c, -2, 15, 5, 5, "#fff6dd");
    oval(c, -2, 15, 3, 3, "#be803b");
  } else if (action === "puff") {
    const exhale = ease(t, 1780, 2420);
    c.globalAlpha = Math.sin(Math.PI * exhale);
    c.translate(288 - 62 * exhale, 245 - 20 * exhale);
    c.scale(0.5 + 0.8 * exhale, 0.5 + 0.8 * exhale);
    shape(c, "M15 0C4 -3 8 -13 -3 -12Q-11 -13 -11 -5C-21 -4 -19 8 -11 8Q-7 16 1 10Z", "#fff9ee", "#c5a18e", 1.8);
    shape(c, "M-20 -11l-5 -5M-21 9l-6 3", null, "#d59a74", 2.2);
  } else if (action === "giggle") {
    const lift = pose.laugh * (0.4 + 0.6 * pose.joy);
    for (const side of [-1, 1]) {
      c.save();
      c.globalAlpha = lift;
      c.translate(373 + side * (134 + 16 * lift), 190 - 18 * lift + 12 * side);
      c.scale(side, 1);
      const lines = "M0 -6L11 -20M6 1L23 -5M6 9L19 13";
      shape(c, lines, null, "#fff4de", 6.2);
      shape(c, lines, null, "#d68d49", 3.2);
      c.restore();
    }
  } else if (action === "stargaze") {
    for (const [start, x, y, size] of [[132, 224, 157, 1.9], [351, 253, 120, 0.94],
      [1027, 521, 108, 2.3], [1280, 555, 139, 1.1], [1800, 247, 202, 1.25], [2150, 509, 208, 1.55]]) {
      const u = ease(t, start, start + 1180);
      if (!u || u >= 1) continue;
      const scale = size * Math.sin(u * Math.PI);
      c.save();
      c.translate(x, y - 49 * u);
      c.globalAlpha = Math.min(1, scale * 1.6) * w;
      c.rotate(0.35 * u - 0.18);
      c.scale(scale, scale);
      shape(c, spark, gradient(c, 0, -10, 0, 10, "#ffd983", "#f4bc54", "#e38e4a"), "#fff2ba", 1.1);
      c.restore();
    }
  } else if (action === "shy") {
    const u = ease(t, 1740, 3000);
    c.globalAlpha = Math.sin(Math.PI * u);
    c.translate(501 + 8 * u, 144 - 66 * u);
    c.rotate(0.28 * Math.sin(5 * u));
    shape(c, heart, "#ec8984", "#ffebd9", 1.55);
    oval(c, -5.1, -4.6, 1.8, 1.45, "#fff4e4");
  } else if (action === "hum") {
    // A note from her, a short answer from the rabbit.
    for (let i = 0; i < 4; i++) {
      const u = (t - 416 - i * 704) / 1150;
      if (u <= 0 || u >= 1) continue;
      const reply = i % 2 === 1;
      const color = reply ? "#b27162" : "#c1893b";
      c.save();
      c.globalAlpha = w * Math.sin(Math.PI * u);
      c.translate(reply ? 509 + 50 * u : 249 - 48 * u, (reply ? 379 : 233) - 127 * u);
      c.rotate(0.22 * Math.sin(u * 5 + i));
      c.scale(reply ? 0.93 : 1.3, reply ? 0.93 : 1.3);
      const line = reply ? "M0 0V-21Q12 -16 9 -9" : "M-6 0V-20L10 -25V-5";
      shape(c, line, null, "#fffaeb", 6.2);
      shape(c, line, null, color, 3.3);
      oval(c, reply ? -4 : -10, 0, 6, 4.3, color);
      if (!reply) oval(c, 6, -5, 6, 4.3, color);
      c.restore();
    }
  } else if (action === "blink" || action === "greet") {
    const greeting = action === "greet";
    const k = greeting ? pose.playful : ease(t, 430, 623) * (1 - ease(t, 940, 1330));
    c.translate(greeting ? 502 + 17 * k : 245 - 20 * k, 205 - 5 * k);
    c.scale(1.9 * k, 1.9 * k);
    shape(c, spark, "#f1be53", "#fff0c8", 1.7);
    c.translate(-10, -13);
    c.scale(0.54, 0.54);
    shape(c, spark, "#ed927b", "#fff0c8", 1.7);
  } else if (action === "sneeze") {
    const k = ease(t, 1100, 1640);
    c.globalAlpha = ease(t, 1060, 1150) * (1 - k * k);
    c.translate(317 - 98 * k, 254 + 30 * k);
    c.scale(0.33 + k, 0.33 + k);
    shape(c, "M19 2C32 -5 22 -17 12 -15C7 -26 -11 -25 -13 -13C-31 -17 -37 8 -17 11C-16 26 2 20 6 14Q19 17 19 2Z", "#fffaf0", "#abacbd", 1.85);
    shape(c, "M31 -7l11 3M24 9l10 -1M-32 -19l-8 -9M-30 16l-9 5", null, "#c98b50", 2.8);
  } else if (action === "sleep") {
    for (let i = 0; i < 3; i++) {
      const u = ((t + i * 735) % 2205) / 2205;
      c.save();
      c.globalAlpha = w * Math.sin(Math.PI * u);
      c.translate(494 + 48 * u + 9 * Math.sin(4 * u), 146 - 127 * u);
      c.rotate(0.11 - 0.45 * u);
      c.scale(0.5 + u, 0.5 + u);
      shape(c, "M-9 -10H9L-9 10H9", null, "#fff6e5", 7);
      shape(c, "M-9 -10H9L-9 10H9", null, "#526a87", 4);
      c.restore();
    }
  } else if (action === "bunny" || action === "wave") {
    c.globalAlpha = w * (0.64 + 0.36 * Math.sin(t / 125));
    c.translate(action === "bunny" ? 464 : 186, action === "bunny" ? 359 : 218);
    if (action === "wave") c.scale(-1.4, 1.4);
    shape(c, "M1 -3L8 -15M9 3L23 -3M11 12L25 14", null, "#fff0ce", 6);
    shape(c, "M1 -3L8 -15M9 3L23 -3M11 12L25 14", null, "#da9334", 3.25);
  } else if (action === "worry") {
    c.globalAlpha = w;
    c.translate(501, 116 + 12 * Math.sin(t / 400));
    shape(c, "M0 -12Q-19 13 0 15Q18 12 0 -12Z", "#92c2dc", "#5c788e", 2);
    oval(c, -2.6, 5, 2, 3.5, "#dff6ff");
  } else if (action === "empty") {
    c.globalAlpha = w;
    c.translate(474, 29 + 4 * Math.sin(t / 413));
    shape(c, "M-23 3C-45 4 -47 -19 -29 -20C-27 -34 -10 -39 1 -27C15 -37 31 -28 30 -18C49 -15 45 4 29 4Z", "#8293a7", "#53647c", 2);
    c.translate(0, 6 * Math.sin(t / 147));
    shape(c, "M-14 9L-19 18M3 13L-2 22M20 8L15 16", null, "#7498bf", 3.6);
  } else if (action === "watch") {
    c.globalAlpha = w;
    c.translate(528, 183 + 3 * Math.cos(t / 220));
    shape(c, spark, "#f5c36a", "#fff1ca", 1.65);
  }
  c.restore();
}
