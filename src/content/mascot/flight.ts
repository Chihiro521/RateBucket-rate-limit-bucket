import type { Point } from "./motion";

// Time in milliseconds, position in the source painting, velocity in px/s.
// Matching tangents let the butterfly bank through the turns without stopping.
type Key = [number, number, number, number, number];
const approach: Key[] = [
  [0, 80, 338, 63, -123],
  [638, 143, 178, 145, -48],
  [1180, 226, 214, 72, -84],
  [1650, 221, 96, 104, -224],
  [2220, 368, -4, 345, -8],
  [2870, 572, 113, 276, 221],
  [3140, 633, 140, 98, -70],
  [3430, 626, 117, -148, 13]
];
const departure: Key[] = [
  [4800, 0, 0, 0, 0],
  [5190, 631, 133, 168, 85],
  [5530, 669, 176, 121, -60],
  [5970, 740, 40, 83, -314]
];

function segment(a: Key, b: Key, t: number): Point {
  const dt = b[0] - a[0];
  const u = Math.min(1, Math.max(0, (t - a[0]) / dt));
  const s = u * u * (3 - 2 * u);
  const h = u * (1 - u) * dt / 1000;
  return {
    x: a[1] + (b[1] - a[1]) * s + h * ((1 - u) * a[3] - u * b[3]),
    y: a[2] + (b[2] - a[2]) * s + h * ((1 - u) * a[4] - u * b[4])
  };
}

export function flightAt(t: number, finger: Point = { x: 570, y: 213 }): Point {
  const glide = (time: number): Key => [time, finger.x, finger.y, 0, 0];
  if (t >= 3810 && t <= 4800) return finger;
  const path = t < 3810 ? approach : departure;
  for (let i = 1; i < path.length; i++) {
    if (t <= path[i][0]) {
      return segment(path === departure && i === 1 ? glide(4800) : path[i - 1], path[i], t);
    }
  }
  if (path === approach) return segment(approach[approach.length - 1], glide(3810), t);
  return { x: 740, y: 40 };
}
