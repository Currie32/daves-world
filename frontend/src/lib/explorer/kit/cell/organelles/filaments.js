// Microtubules and neurofilaments in each branch, and the arcs round the nucleus. Moved unchanged from places/neuronCell.js (k3).
import { NUC } from '../../nucleus.js';
import { SP } from '../geom.js';
export function placeFilaments(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { sd: cellSd, nucDist, nucPoint, frameAt, BR } = cell;
  const { inNear, GOLGI } = helpers;
  // -- microtubules and neurofilaments inside each branch (the part inside the cell body fans out from the root)
  const filament = (b, rMax, s0, s1, a0, c0, wob) => {
    const pts = [];
    for (let s = s0; s <= Math.min(b.len, s1); s += SP) {
      const f = frameAt(b, s), r = f.r * rMax, w = wob * Math.sin(s * 0.14 + a0 * 5), o = -c0 * r;
      const q = [f.p[0] + f.n[0] * (a0 * r + w) + f.w[0] * o, f.p[1] + f.n[1] * (a0 * r + w) + f.w[1] * o, f.p[2] + f.n[2] * (a0 * r + w) + f.w[2] * o];
      if (!inNear(q)) break;
      pts.push(q);
    }
    return pts;
  };
  const diskPoint = () => { for (;;) { const a = rng.range(-1, 1), c = rng.range(-0.95, 0.12); if (a * a + c * c < 0.85) return [a, c]; } };
  for (const sp of BR) {
    const [nm, nn] = sp.mt, b = sp.b;
    for (let j = 0; j < nm; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.72, s0, s1, a, c, 0.05); if (pts.length > 4) L.mts.push({ branch: sp.key, pts, c }); }
    for (let j = 0; j < nn; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.82, s0, s1, a, c, 0.08); if (pts.length > 4) L.nfs.push({ branch: sp.key, pts }); }
  }
  // microtubule arcs round the nucleus, through the cell body
  for (let k = 0; k < SO.filaments.arcs; k++) {
    const a0 = rng.range(-Math.PI, Math.PI), span = rng.range(1.3, 3.3) * (rng.chance(0.5) ? 1 : -1), rho = rng.range(1.0, 1.9), zc = -rng.range(0.15, 3.0), pts = [];
    for (let s = 0; s <= 1.0001; s += 0.02) {
      const a = a0 + span * s, dx = Math.cos(a), dy = Math.sin(a), sp = nucPoint(dx, dy, 0), R = Math.hypot(sp[0] - NUC.c[0], sp[1] - NUC.c[1]) + rho;
      const q = [NUC.c[0] + dx * R, NUC.c[1] + dy * R, zc + 0.12 * Math.sin(a * 3 + k)];
      if (cellSd(q[0], q[1], q[2]) > -0.35 || nucDist(q[0], q[1], q[2]) < 0.5) { if (pts.length > 6) break; pts.length = 0; continue; }
      pts.push(q);
    }
    if (pts.length > 6) L.mts.push({ branch: 'soma', pts });
  }
}
