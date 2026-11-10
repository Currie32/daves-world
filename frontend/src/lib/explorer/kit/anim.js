// Small animation helpers for timeline-driven scenes. Everything is a pure function of time,
// so pausing and scrubbing are exact.
import { easeInOut, clamp } from '../transition.js';

export const TAU = Math.PI * 2;
export const CYCLE = 12; // seconds, the synapse loop

// eased 0..1 progress of t through [a, b]
export const seg = (t, a, b) => easeInOut(clamp((t - a) / (b - a)));
// linear 0..1
export const lin = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, u) => a + (b - a) * u;
// 1 inside [a, b] with soft ramps of width w, else 0
export const pulse = (t, a, b, w = 0.25) => seg(t, a, a + w) * (1 - seg(t, b - w, b));

// Brownian-looking wobble that repeats exactly every CYCLE seconds (integer frequencies),
// so the loop has no seam. i is the particle index, axis 0..2.
export function wobble(i, t, axis) {
  const w = TAU / CYCLE;
  const k1 = 5 + ((i * 7 + axis * 3) % 11), k2 = 9 + ((i * 5 + axis * 7) % 13);
  const p1 = i * 1.37 + axis * 2.1, p2 = i * 2.71 + axis * 0.9;
  return 0.62 * Math.sin(k1 * w * t + p1) + 0.38 * Math.sin(k2 * w * t + p2);
}
