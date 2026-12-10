import { createRng } from '../../../rng.js';
import { tubeSd } from '../../sdf.js';
import { growPolysomes, segmentGrid } from '../../cytoplasm.js';
import { inStack } from '../../nissl.js';
import { DS } from '../../pyramidal.js';
import { transportKeepOut } from './transportKeepOut.js';

// The crowd: free ribosomes and polysomes in the cell body and the first stretches of the branches, behind the cut plane. Each is kept clear of
// every mitochondrion (capsule), lysosome, vesicle, the Golgi, the nucleus (and its envelope), every rough ER stack, the filaments
// (0.05 µm of space, 0.17 µm round the microtubules that carry cargo, so a vesicle on its motor never touches one), the smooth ER and the cell wall,
// and the transport anchor (see `transportKeepOut`).

export function makeCrowd(L, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances, SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const CROWD_N = SO.crowd.ribosomes;
  const { sd: cellSd, nucDist, frameAt, BR } = cell, { inNear, segDist, nearGolgiVol } = helpers;
  const rng = createRng(SN.crowd);
  const cargoMt = new Set(L.cargo.map(c => c.mt)), gMt = segmentGrid(0.3), gOther = segmentGrid(0.3);
  L.mts.forEach((m, i) => (cargoMt.has(i) ? gMt : gOther).addPolyline(m.pts, 0.0125));
  for (const f of L.nfs) gOther.addPolyline(f.pts, 0.005);
  for (const t of L.ser) gOther.addPolyline(t, 0.028);
  const stacks = [...L.stacks, ...(L.er2 || [])];
  const balls = [...L.lyso.map(l => [l.p, l.r * 1.12 + 0.05]), ...L.vesicles.map(v => [v.p, v.r + 0.03]), ...L.golgiVes.map(v => [v.p, v.r + 0.03])];
  let cur = null;   // the branch the chain being grown belongs to: { b, i0, i1 } (null in the cell body)
  const bridges = (L.er2 || []).flatMap(st => st.bridges || []);
  const caps = L.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], c: o.p, reach: o.L / 2 + o.w / 2 + 0.2, w: o.w / 2 + 0.06 }));
  const keep = transportKeepOut(L, spec, helpers.transportAnchor);
  const free = (p, r) => {
    if (!(p[2] < -0.03) || !inNear(p)) return false;
    if (keep && segDist(p, keep.a, keep.b) < keep.d + r) return false;
    const [x, y, z] = p, m = r + 0.06;
    if (nearGolgiVol(p, r)) return false;
    for (const [c, rr] of balls) if (Math.abs(c[0] - x) < rr + r && Math.abs(c[1] - y) < rr + r && Math.hypot(c[0] - x, c[1] - y, c[2] - z) < rr + r) return false;
    for (const o of caps) if (Math.abs(o.c[0] - x) < o.reach && Math.abs(o.c[1] - y) < o.reach && segDist(p, o.a, o.b) < o.w + r) return false;
    for (const st of stacks) if (inStack(st, p, r + 0.08)) return false;
    for (const b of bridges) if (segDist(p, b.p0, b.p1) < 0.5 + r + 0.05) return false;
    if (nucDist(x, y, z) < r + 0.08) return false;
    if (gMt.gap(x, y, z, r) <= CL.crowd.cargoMt || gOther.gap(x, y, z, r) <= CL.crowd.other) return false;
    return cellSd(x, y, z) < -m || !!(cur && tubeSd(x, y, z, cur.b.P, cur.b.R, cur.i0, cur.i1) < -m);
  };
  // where chains start: three quarters in the cell body (most of them near the cut plane, where they are in plain view), the rest in
  // the first stretches of the branches
  const wBr = BR.map(x => (x.key === 'apical' ? 4 : x.key === 'basal' ? 2 : 1)), wSum = wBr.reduce((a, b) => a + b, 0);
  const seed = () => {
    if (rng.chance(0.74)) { cur = null; return [rng.range(-10, 10), rng.range(-11, 11), -(0.04 + 6 * Math.pow(rng.next(), 1.8))]; }
    let k = rng.next() * wSum, i = 0; while (k > wBr[i] && i < BR.length - 1) { k -= wBr[i]; i++; }
    const b = BR[i].b, s = rng.range(0, Math.min(b.len, 26)), f = frameAt(b, s), a = rng.range(-0.85, 0.85), c = rng.range(0.04, 0.8), k0 = Math.floor(s / DS);
    cur = { b, i0: Math.max(0, k0 - 4), i1: Math.min(b.n - 1, k0 + 5) };
    return [f.p[0] + f.n[0] * a * f.r + f.w[0] * c * f.r, f.p[1] + f.n[1] * a * f.r + f.w[1] * c * f.r, f.p[2] + f.n[2] * a * f.r + f.w[2] * c * f.r];
  };
  const crowd = growPolysomes({ rng, seed, free, total: CROWD_N });
  cur = null;
  return { ...crowd, free };

}
