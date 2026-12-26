import { gradient, oval, shape, type Ink } from "./artwork";
import { ease, hold, radians } from "./curves";
import type { KaomojiFrame } from "./kaomoji";

const lash = "#412b2a";
const lip = "#8b4139";
const glint = "M0 -12Q1.6 -2.2 10.3 0Q1.8 1.8 0 12Q-1.8 1.8 -10.3 0Q-1.6 -2.2 0 -12Z";

// Coordinates are relative to the painted lid. The outside of either
// eye is positive X, so the same stroke follows both sides of the face.
export function symbolEye(c: Ink, frame: KaomojiFrame, side: number): void {
  const { id, beat, time } = frame;
  switch (id) {
    case "kitty": {
      const shift = 2.5 * Math.sin((time - 1060) / 302) * side;
      const outline = "M-14 1Q-4 -13 14 -6Q10 8 -1 10Q-10 9 -14 1Z";
      shape(c, outline, "#fff6e4", "#95604a", 1.15);
      c.save();
      c.clip(new Path2D(outline));
      c.translate(shift, 0);
      oval(c, 0, 0, 10.7, 11, gradient(c, 0, -8, 0, 9, "#233545", "#598f92", "#c9deae", "#ffca59"));
      const slit = 3.8 + beat * 1.15;
      shape(c, `M0 -9Q${slit} -1 0 9.5Q${-slit} -1 0 -9Z`, "#1d1a24");
      oval(c, -4.3 * side, -3.1, 2.25, 1.98, "#fffdf0");
      oval(c, 4.7 * side, 4.2, 1.34, 1.16, "#fff0c6");
      c.restore();
      shape(c, "M-15 2Q-6 -15 12 -8L17 -10Q15 -4 11 -4.5Q-4 -9 -15 2Z", lash);
      break;
    }
    case "raspberry":
    case "bawl": {
      // Both arms of the squeeze share one soft corner. Keep the space
      // between them clear even at the tightest point of a sob or wink.
      const lift = (id === "bawl" ? 7.7 : 7.2) + 1.9 * beat;
      const point = id === "bawl" ? -11 : -10;
      shape(c, `M13.8 ${-lift - 1.2} Q3 ${-lift - 0.35} ${point} -1.2
        Q${point - 2.6} 0.8 ${point} 2.6 Q3 ${lift} 13.5 ${lift + 1.1}
        Q13.2 ${lift - 1.2} 10.2 ${lift - 2.6} Q3 2.7 -4.3 0.7
        Q3 -2.4 10.7 ${-lift + 2.5} Q13.4 ${-lift + 1.5} 13.8 ${-lift - 1.2}Z`, lash);
      break;
    }
    case "dizzy": {
      oval(c, 0, 0, 13.9, 12.3, gradient(c, 0, -12, 0, 11, "#f6cfaf", "#fff5e4", "#fff2dc"));
      c.rotate(time / 456);
      c.beginPath();
      for (let i = 0; i <= 66; i++) {
        const theta = i * 0.195;
        const r = 0.55 + 0.91 * theta;
        const x = r * Math.cos(theta), y = r * 0.91 * Math.sin(theta);
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.lineWidth = 3.12;
      c.strokeStyle = "#4b3541";
      c.stroke();
      break;
    }
    case "excited": {
      // A bold gold cross takes the place of each iris. This reads
      // differently from the small reflection in the regular star gaze.
      const s = 0.93 + beat * 0.14;
      c.scale(s, s);
      c.rotate(0.085 * Math.sin(time / 107));
      shape(c, glint, "#ffbb36", "#874a24", 3.7);
      shape(c, glint, gradient(c, -3, -10, 3, 10, "#fffad4", "#ffda54", "#ffac37"));
      c.scale(0.61, 0.76);
      shape(c, glint, "#fffce1");
      oval(c, 13.8, -9.3, 2.35, 1.98, "#f5a134");
      break;
    }
    case "seethe":
      shape(c, "M-14.5 5.5C-10 -5.8 1 -12 13.5 1Q15.4 3 14.8 5C3 -4.5 -4 -4.1 -14.5 5.5Z", lash);
      break;
    case "puzzled":
      c.translate(0, side * (1.4 * beat - 0.55));
      shape(c, "M-12 -4L13 -4.2M-12 4.1L13 4", null, lash, 3.54);
      break;
    case "siesta":
      c.translate(0, 1.75 + beat);
      shape(c, "M-13.6 -5.2C-8.1 6.7 7.6 7.8 14.3 -6.8C12 11.8 -10.4 12.2 -13.6 -5.2Z", lash);
      break;
  }
}

// Build mouths at the original lip center rather than scaling the whole
// lower face. The tongue and teeth are separate from the outer contour.
export function symbolMouth(c: Ink, frame: KaomojiFrame): void {
  const { id, mouth, beat, time } = frame;
  if (mouth <= 0.001) return;
  c.save();
  c.translate(369, 236.4);
  c.rotate(-0.13);
  c.globalAlpha = ease(mouth, 0, 0.62);
  oval(c, 0, 0, 9, 4.5, gradient(c, 0, -4, 0, 4, "#fbe6d1", "#fce4cd"));
  c.scale(0.54 + 0.46 * mouth, 0.23 + 0.77 * mouth);
  const inner = gradient(c, 0, -5, 0, 9, "#75312e", "#ad4947", "#ed8677");
  const tongue = gradient(c, 0, 0, 0, 10, "#cd5d5d", "#f99087", "#ffc1aa");
  switch (id) {
    case "kitty":
      c.scale(1 + 0.11 * beat, 1 + 0.3 * beat);
      shape(c, "M-10 -1C-10 4 -4 5 0 -1C4 5 10 4 10 -1", null, lip, 2.25);
      break;
    case "raspberry":
      shape(c, "M-9 -2Q-3 2 9 -3Q5 7 -2 4Q-6 3 -9 -2Z", inner, lip, 1.46);
      if (beat > 0.001) {
        c.save();
        c.translate(2.6, 0.7);
        c.rotate(-0.26 + 0.18 * Math.sin(time / 139));
        c.scale(0.88 + 0.12 * beat, beat);
        shape(c, "M-4.4 0Q0 -1.9 4.4 -0.9C5.3 2.8 5 9 1 9.5C-3.9 10.2 -5.1 5.2 -4.4 0Z", tongue, lip, 1.15);
        shape(c, "M0 0.6Q0.6 2.5 0.4 3.5", null, "#ae504e", 0.94);
        oval(c, 2.1, 6, 1, 0.63, "#ffcfb8");
        c.restore();
      }
      break;
    case "excited":
    case "seethe": {
      const happy = id === "excited";
      const depth = happy ? 9 + 4 * beat : 5.5 + beat;
      const grin = `M-11 -4.5Q0 ${happy ? -1 : -4} 11 -4.5C9 ${depth} -8 ${depth} -11 -4.5Z`;
      shape(c, grin, inner, lip, 1.6);
      c.clip(new Path2D(grin));
      shape(c, happy ? "M-11 -4Q0 1 11 -4V-6H-11Z" : "M-11 -6H11V0Q0 2 -11 -1Z", "#fff5dc");
      if (happy) oval(c, 0.5, depth * 0.7, 7.7, 4.3, "#ffa594");
      break;
    }
    case "puzzled":
      c.rotate(-0.11 * beat);
      shape(c, "M-7 2.6L0 -1.7L7.2 2.6", null, lip, 2.12);
      break;
    case "bawl": {
      const height = 4.2 + 3.1 * beat;
      const cry = `M-10 3.2Q-7 ${-1.8 * height} 0 ${-height}Q7 ${-1.8 * height} 10 3.2Q10 ${height + 2} 0 ${height - 0.6}Q-10 ${height + 2} -10 3.2Z`;
      shape(c, cry, inner, lip, 1.6);
      c.clip(new Path2D(cry));
      oval(c, 1, height + 0.6, 8.2, 4.2, "#ffab94");
      break;
    }
    case "dizzy":
    case "siesta": {
      const size = id === "dizzy" ? 1 : 0.75;
      c.scale(size, size);
      oval(c, 0, 0, 4.65 + beat, 5.5 + 1.15 * beat, inner);
      oval(c, 0.7, 2.4, 2.95, 1.8, "#ffad95");
      break;
    }
  }
  c.restore();
}

function spark(c: Ink, x: number, y: number, scale: number, turn = 0): void {
  if (scale < 0.02) return;
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(scale, scale);
  shape(c, glint, gradient(c, -4, -9, 2, 9, "#fff3a2", "#ffc443", "#e99543"), "#fff7db", 1.8);
  c.restore();
}

function catMarks(c: Ink, t: number): void {
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side < 0 ? 336 : 405, side < 0 ? 230 : 218);
    c.rotate(-0.15);
    c.scale(side, 1);
    shape(c, "M-1 -1Q7 -5 15 -3Q6 -2 -1 0ZM0 2Q9 2 13 7Q6 4 0 3Z", "#8c483dea");
    c.restore();
    const u = ease(t, side < 0 ? 330 : 1210, side < 0 ? 1680 : 2640);
    if (u <= 0 || u >= 1) continue;
    c.save();
    c.translate(378 + side * (146 + 7 * u), 204 - 61 * u - 13 * side);
    c.rotate(side * radians(27 - 12 * u));
    const size = 1.24 * Math.sin(Math.PI * u);
    c.scale(size, size);
    shape(c, "M-10 4Q-5 -5 0 -5Q5 -5 10 4C15 14 6 14 0 11C-6 14 -15 14 -10 4Z", "#e69483", "#fff7e2", 1.8);
    for (const [x, y] of [[-13, -4], [-5, -12], [5, -12], [13, -4]]) {
      oval(c, x, y, 4.65, 5.75, "#fff8ed");
      oval(c, x, y, 3.52, 4.52, "#eeab98");
    }
    c.restore();
  }
}

function tears(c: Ink, t: number, beat: number): void {
  for (const side of [-1, 1]) {
    // Rest the tear on the lower arm of the squeeze, keeping its point clear.
    const x = side < 0 ? 332 : 404, y = (side < 0 ? 220 : 210) + 1.65 * beat;
    c.save();
    c.translate(x, y);
    c.rotate(-0.14);
    c.scale(side, 1 + beat * 0.14);
    shape(c, "M-4 -2.5Q1 -.5 7 .4C11 .8 10 6 5 5Q-1 4.5 -4 -2.5Z", "#bce7fa", "#6888a4", 1.1);
    oval(c, 5.6, 1.95, 2.05, 1.08, "#fffef4");
    c.restore();
    for (const start of [420, 1120, 1820]) {
      const u = (t - start - (side > 0 ? 116 : 0)) / 737;
      if (u <= 0 || u >= 1) continue;
      const slide = ease(u, 0, 0.58);
      const drop = Math.max(0, (u - 0.48) / 0.52);
      c.save();
      c.translate(x + side * (6 - slide * 3 + drop * 11), y + 3 + slide * 14 + drop * drop * 33);
      c.rotate(-0.18 * side);
      const size = Math.sin(Math.PI * u) ** 0.65;
      c.scale(size, size * (1 + 0.4 * drop));
      shape(c, "M0 -9C2 -5 5 0 4.3 3C3 8 -4 8 -4.6 3Q-5 0 0 -9Z",
        gradient(c, 0, -7, 0, 7, "#d0effb", "#80bada", "#f0ffff"), "#6897b5", 1.12);
      oval(c, -1.65, 1, 1.04, 2.35, "#fffefa");
      c.restore();
    }
  }
}

function dream(c: Ink, t: number, beat: number): void {
  const radius = 11.8 * beat * (1 - ease(t, 2175, 2240));
  if (radius > 0.02) {
    const x = 364 + radius * 0.92, y = 225 - radius * 0.44;
    const color = c.createRadialGradient(x - 1, y - 1, 0, x, y, radius);
    color.addColorStop(0, "#e2f6ff18");
    color.addColorStop(0.74, "#c1edff65");
    color.addColorStop(1, "#aed5ebb0");
    oval(c, x, y, radius, radius, color);
    c.strokeStyle = "#7494a6cf";
    c.lineWidth = 1.05;
    c.stroke();
    oval(c, x - 0.38 * radius, y - 0.53 * radius, 0.21 * radius, 0.13 * radius, "#fffef6");
    oval(c, x + 0.57 * radius, y + 0.46 * radius, 0.12 * radius, 0.1 * radius, "#fffef6");
  }
  const pop = ease(t, 2210, 2490);
  if (pop > 0 && pop < 1) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      const r = 11 + 14 * pop;
      oval(c, 375 + r * Math.cos(a), 220 + r * Math.sin(a), 2.5 * (1 - pop), 2.5 * (1 - pop), "#e7f9ff");
    }
  }
  for (const start of [514, 1270]) {
    const u = ease(t, start, start + 1570);
    if (u <= 0 || u >= 1) continue;
    c.save();
    c.translate(517 + 30 * u, 156 - 86 * u);
    c.rotate(-0.38 + 0.65 * u);
    c.globalAlpha *= Math.sin(Math.PI * u);
    const scale = 0.66 + 0.67 * u;
    c.scale(scale, scale);
    shape(c, "M-7 -8H7L-7 8H7", null, "#fffaf0", 6.3);
    shape(c, "M-7 -8H7L-7 8H7", null, "#728fa9", 3.2);
    c.restore();
  }
}

// Small marks are drawn after the face in head space. They travel with
// the cheeks, including when a held expression is released early.
export function symbolAccents(c: Ink, frame: KaomojiFrame): void {
  const { id, time: t, eyes, beat } = frame;
  if (eyes <= 0.01) return;
  c.save();
  c.globalAlpha *= eyes;
  switch (id) {
    case "kitty":
      catMarks(c, t);
      break;
    case "raspberry": {
      const u = hold(t, 490, 832, 1080, 1490);
      c.translate(231, 169 - 28 * ease(t, 450, 1650));
      c.rotate(-0.36);
      c.scale(u * 1.54, u * 1.54);
      shape(c, "M0 11C-25 -4 -8 -15 0 -6C9 -16 23 -4 0 11Z", "#ee8f86", "#fff4df", 1.65);
      oval(c, -5.2, -4.3, 2.1, 1.46, "#fff1df");
      break;
    }
    case "dizzy": {
      c.translate(366, 66);
      c.rotate(-0.12);
      shape(c, "M-115 0C-115 38 115 38 115 0M-125 -3Q-129 9 -112 16M78 26Q98 23 110 13",
        null, "#ffe2a5cd", 2.6);
      for (let i = 0; i < 3; i++) {
        const a = t / 321 + i * Math.PI * 2 / 3;
        spark(c, 115 * Math.cos(a), 28.5 * Math.sin(a), 1.14 + 0.39 * Math.sin(a), a);
      }
      break;
    }
    case "excited":
      for (let i = 0; i < 6; i++) {
        const u = ease(t, 185 + i * 303, 1225 + i * 303);
        const side = i % 2 ? 1 : -1;
        const x = 381 + side * (135 + u * 27);
        const y = 182 + i % 3 * 21 - u * 73;
        spark(c, x, y, 1.78 * Math.sin(Math.PI * u), u * 0.38 - 0.15);
        spark(c, x + 19 * side, y + 11, 0.77 * Math.sin(Math.PI * u));
      }
      break;
    case "seethe": {
      const scale = hold(t, 442, 775, 1820, 2210) * (0.83 + 0.31 * beat);
      c.translate(448, 146);
      c.rotate(0.08 + 0.18 * beat);
      c.scale(scale, scale);
      const mark = "M-16 -4Q-4 -4 -4 -16M4 -16Q4 -4 16 -4M16 4Q4 4 4 16M-4 16Q-4 4 -16 4";
      shape(c, mark, null, "#ffefd6", 7.5);
      shape(c, mark, null, "#c44c3a", 4);
      break;
    }
    case "puzzled": {
      c.translate(511, 136 - 14 * beat);
      c.rotate(0.24 - 0.59 * beat);
      const mark = "M-11 -8C-10 -27 17 -23 10 -8C7 -1 -2 -4 -2 7";
      shape(c, mark, null, "#fff8e7", 8.6);
      shape(c, mark, null, "#9c7444", 4.5);
      oval(c, -2, 17, 5.8, 5.8, "#fff8e7");
      oval(c, -2, 17, 3.5, 3.5, "#9c7444");
      break;
    }
    case "bawl":
      c.globalAlpha *= ease(eyes, 0.72, 0.97);
      tears(c, t, beat);
      break;
    case "siesta":
      dream(c, t, beat);
      break;
  }
  c.restore();
}
