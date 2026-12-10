import { createRng } from '../../../rng.js';
import { segmentGrid } from '../../cytoplasm.js';
import { growNissl } from '../../nissl.js';
import { NUC, nucOuterPoint } from '../../nucleus.js';
import { transportKeepOut } from './transportKeepOut.js';

// More rough ER (kit/nissl.js): radial stacks joined to the outer nuclear membrane by flared bridges, and stacks that wrap the nucleus. Its own random
// stream, computed after the first nine stacks (which stay exactly where they are), and clear of every mitochondrion, lysosome, vesicle, the Golgi, the nucleus,
// the filaments (0.05 µm of space; more round the microtubules that carry cargo), the cell wall, and the piece of microtubule and the vesicle the zoom into
// "Transport on a microtubule" continues (0.45 µm round that piece, see `transportKeepOut`).
export function makeNissl(L, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances, SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const { sd: cellSd, nucDist } = cell, { segDist, nearGolgiVol } = helpers;
  const rng = createRng(SN.er2);
  const cargoMt = new Set(L.cargo.map(c => c.mt)), gMt = segmentGrid(0.3), gOther = segmentGrid(0.3);
  L.mts.forEach((m, i) => (cargoMt.has(i) ? gMt : gOther).addPolyline(m.pts, 0.0125));
  for (const f of L.nfs) gOther.addPolyline(f.pts, 0.005);
  for (const t of L.ser) gOther.addPolyline(t, 0.028);
  const caps = L.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], w: o.w / 2, c: o.p, reach: o.L / 2 + o.w / 2 + 0.3 }));
  const balls = [...L.lyso.map(l => [l.p, l.r * 1.12]), ...L.vesicles.map(v => [v.p, v.r]), ...L.golgiVes.map(v => [v.p, v.r])];
  const keep = transportKeepOut(L, spec, helpers.transportAnchor);
  const clear = (q, m) => {
    if (keep && segDist(q, keep.a, keep.b) < keep.d + m) return false;
    if (nearGolgiVol(q, m)) return false;
    for (const [c, r] of balls) if (Math.abs(q[0] - c[0]) < r + m && Math.abs(q[1] - c[1]) < r + m && Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < r + m) return false;
    for (const o of caps) if (Math.abs(q[0] - o.c[0]) < o.reach && Math.abs(q[1] - o.c[1]) < o.reach && segDist(q, o.a, o.b) < o.w + m) return false;
    return gMt.gap(q[0], q[1], q[2], 0) > CL.nissl.cargoMt && gOther.gap(q[0], q[1], q[2], 0) > CL.nissl.other;
  };
  return growNissl({ rng, nuc: { c: NUC.c, point: nucOuterPoint, dist: nucDist }, wall: q => cellSd(q[0], q[1], q[2]), clear, old: L.stacks, showBridge: p => ((p[0] - NUC.c[0]) / NUC.r[0]) ** 2 + ((p[1] - NUC.c[1]) / NUC.r[1]) ** 2 > 0.93 });

}
