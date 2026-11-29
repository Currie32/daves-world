// Fenestrae and rim tubules of the Golgi plates (pure data, no three.js). Plate-local coordinates: (x, z) in the unit disc of the plate
// (a plate of radius R micrometres has them scaled by R), y in micrometres above the plate's middle. A Golgi cisterna is not a smooth
// bowl: it is a lace of plate and holes, and its rim breaks up into short tubules (Farquhar & Palade 1998).
import { sheetRadius } from './organelles.js';

// Holes through one plate: round, 90 to 180 nm across for a plate about a micrometre wide (radius 0.045 to 0.09 of it), more of them towards the rim,
// none in the middle (u < 0.25) and none touching each other or the rim.
export function golgiHoles(rng, count = 16) {
  const out = [];
  for (let t = 0; t < 400 && out.length < count; t++) {
    const u = 0.25 + 0.55 * Math.sqrt(rng.next()) * (rng.chance(0.55) ? 1 : 0.8), a = rng.range(0, Math.PI * 2), rad = rng.range(0.045, 0.09);
    const x = Math.cos(a) * u, z = Math.sin(a) * u;
    if (u + rad > 0.84) continue;
    if (out.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr + rad + 0.06)) continue;
    out.push([x, z, rad]);
  }
  return out;
}

// Short tubules growing out of the rim of one plate: [[x, y, z], ...] per tubule, 30 to 50 nm wide when drawn, 0.11 to 0.24 µm long.
// They start just inside the rim, leave outwards and a little upwards (the plate is a bowl, so the rim looks up), and bend as they go.
export function golgiRimTubules(rng, { count = 16, bend = 0.3, wob = 0.1, phase = 0 } = {}) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const a = ((k + rng.range(-0.35, 0.35)) / count) * Math.PI * 2, rr = sheetRadius(a, wob, phase), u0 = 0.96 * rr;
    const dir = [Math.cos(a), 0, Math.sin(a)], tan = [-dir[2], 0, dir[0]];
    let p = [dir[0] * u0, bend * 0.92, dir[2] * u0], d = [dir[0] * 0.55, 0.3, dir[2] * 0.55];
    const len = rng.range(0.11, 0.24), steps = 4, step = len / steps, side = (rng.chance(0.5) ? 1 : -1) * rng.range(0.8, 1.6), lift = rng.range(0.0, 0.5);   // they curl along the rim rather than stand out of it
    const pts = [p];
    for (let s = 0; s < steps; s++) {
      d = [d[0] + tan[0] * side * 0.3 + (rng.next() - 0.5) * 0.3, d[1] + (lift - d[1]) * 0.2 + (rng.next() - 0.5) * 0.25, d[2] + tan[2] * side * 0.3 + (rng.next() - 0.5) * 0.3];
      const l = Math.hypot(...d); d = [d[0] / l, d[1] / l, d[2] / l];
      p = [p[0] + d[0] * step, p[1] + d[1] * step, p[2] + d[2] * step]; pts.push(p);
    }
    out.push(pts);
  }
  return out;
}
