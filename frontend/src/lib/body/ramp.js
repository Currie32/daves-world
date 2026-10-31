// A control's value part-way (k ∈ [0, 1]) through a gradual change: exactly
// `to` at the end, and never outside [min, max] (floating-point interpolation
// can otherwise land a hair outside the range, which the engine rejects).
export function rampValue(from, to, k, min, max) {
  const v = k >= 1 ? to : from + k * (to - from);
  return Math.min(max, Math.max(min, v));
}
