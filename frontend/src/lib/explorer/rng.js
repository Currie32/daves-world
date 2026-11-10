// Seeded random numbers (mulberry32). The same seed always gives the same sequence,
// so every place looks the same every time it is built.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A string (such as a place id) to a 32-bit seed.
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed = 1) {
  const next = mulberry32(typeof seed === 'string' ? hashSeed(seed) : seed);
  const rng = {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => Math.floor(a + (b - a + 1) * next()), // inclusive both ends
    chance: p => next() < p,
    pick: arr => arr[Math.floor(next() * arr.length)],
    // standard normal by Box-Muller
    gaussian(mean = 0, sd = 1) {
      const u = Math.max(next(), 1e-12), v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    // random point on a unit sphere, as [x, y, z]
    unit() {
      const z = 2 * next() - 1, a = 2 * Math.PI * next(), r = Math.sqrt(1 - z * z);
      return [r * Math.cos(a), r * Math.sin(a), z];
    },
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    fork: label => createRng(hashSeed(String(label)) ^ Math.floor(next() * 4294967296)),
  };
  return rng;
}
