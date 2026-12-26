import type { Pose } from "./motion";

export const clamp = (n: number, low = 0, high = 1): number => Math.max(low, Math.min(high, n));
export const radians = (degrees: number): number => degrees * Math.PI / 180;

export function ease(t: number, start: number, end: number): number {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}

export function hold(t: number, start: number, up: number, down: number, end: number): number {
  return ease(t, start, up) - ease(t, down, end);
}

export function blink(t: number, start: number, length = 205): number {
  return hold((t - start) / length, 0, 0.33, 0.46, 1);
}

export function spring(t: number, start: number, period: number, decay: number): number {
  const u = Math.max(0, t - start);
  return Math.sin(u * 2 * Math.PI / period) * Math.exp(-u / decay);
}

export function swing(p: Pose, t: number, weight: number): void {
  const a = Math.PI * t / 765;
  const b = Math.sin(a - 0.62);
  // The thigh starts the arc. Each knee rises in turn, then the
  // lower legs and finally the shoes catch up with the change of side.
  p.sway += 5.9 * Math.sin(a + 0.38) * weight;
  p.kneeL += (3.1 + 3.1 * Math.sin(a + 0.45)) * weight;
  p.kneeR += (3.1 - 3.1 * Math.sin(a - 0.09)) * weight;
  p.legL += (4.4 + 5.6 * Math.sin(a)) * weight;
  p.legR -= (4.4 - 5.6 * b) * weight;
  p.toeL += (6 * Math.sin(a - 0.57) - 1.5) * weight;
  p.toeR += (6 * Math.sin(a - 1.15) + 1.5) * weight;
  p.lean -= 0.95 * Math.sin(a - 0.35) * weight;
}

export function shut(p: Pose, amount: number): void {
  p.lidL = p.lidR = Math.max(p.lidL, amount);
}
