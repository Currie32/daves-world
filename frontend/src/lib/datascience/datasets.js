// Small seeded generators for the demo presets. Every 2-D plot spans 0..SIZE.
export const SIZE = 10;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(r) {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

const clamp = v => Math.min(SIZE - 0.2, Math.max(0.2, v));
const pt = (x, y, c = 0) => ({ x: clamp(x), y: clamp(y), c });

export function blobs(centers, n, spread, seed = 1) {
  const r = rng(seed);
  return centers.flatMap(([cx, cy], c) =>
    Array.from({ length: n }, () => pt(cx + gauss(r) * spread, cy + gauss(r) * spread, c)));
}

export function moons(n = 40, noise = 0.35, seed = 2) {
  const r = rng(seed);
  return Array.from({ length: n * 2 }, (_, i) => {
    const c = i % 2, t = r() * Math.PI;
    const x = c ? 5 + 2.2 * (1 - Math.cos(t)) - 2.2 : 3.4 + 2.6 * Math.cos(t);
    const y = c ? 4.2 - 2.4 * Math.sin(t) + 0.6 : 4.2 + 2.6 * Math.sin(t) - 0.6;
    return pt(x + gauss(r) * noise, y + gauss(r) * noise, c);
  });
}

export function rings(n = 40, noise = 0.25, seed = 3) {
  const r = rng(seed);
  return Array.from({ length: n * 2 }, (_, i) => {
    const c = i % 2, t = r() * 2 * Math.PI, rad = c ? 1.3 : 3.4;
    return pt(5 + rad * Math.cos(t) + gauss(r) * noise, 5 + rad * Math.sin(t) + gauss(r) * noise, c);
  });
}

export function xor(n = 25, spread = 0.7, seed = 4) {
  return blobs([[2.7, 2.7], [7.3, 7.3], [2.7, 7.3], [7.3, 2.7]], n, spread, seed)
    .map((p, i) => ({ ...p, c: i < n * 2 ? 0 : 1 }));
}

// y = f(x) + noise, c = 0
export function curve(f, n = 14, noise = 0.5, seed = 5) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const x = 0.8 + (8.4 * i) / (n - 1);
    return pt(x, f(x) + gauss(r) * noise);
  });
}
