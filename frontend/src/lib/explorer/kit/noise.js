// Seeded 3D gradient noise (classic Perlin), plus ridged and fractal helpers.
import { createRng } from '../rng.js';

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;

export function makeNoise3(seed = 1) {
  const rng = createRng(seed);
  const p = new Uint8Array(512);
  const perm = rng.shuffle([...Array(256).keys()]);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y, z) => {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  };
  function noise(x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    return lerp(
      lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u), lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u), lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
      w);
  }
  // fractal sum, about -1..1
  noise.fbm = (x, y, z, oct = 4) => {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
  // ridged: 1 on ridges, 0 in valleys (good for gyri and sulci)
  noise.ridged = (x, y, z, oct = 3) => {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(noise(x * f, y * f, z * f)) * 1.6); n += a; a *= 0.5; f *= 2.1; }
    return Math.max(0, Math.min(1, s / n));
  };
  return noise;
}
