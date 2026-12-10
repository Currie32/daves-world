// Microtubules and neurofilaments (instanced rods). Moved unchanged from places/neuronCell.js (k4).
import { InstSet } from '../../instances.js';
import { rodGeometry } from '../../organelles.js';
export function buildFilaments(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { mat, COL, BIG } = ctx;
  const { put } = out.u;
  // ---- microtubules, neurofilaments (instanced rods) and cargo ----
  const rodsOf = (list, sides, radius, color, id, name) => {
    const rods = [];
    for (const f of list) for (let i = 0; i < f.pts.length - 1; i++) rods.push([f.pts[i], f.pts[i + 1]]);
    const set = new InstSet(rodGeometry(sides), mat(color, { r: 0.5 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.06; put(set, i, a, d, 0, radius, l, radius); });
    set.flush(); within.add(set.mesh);
    mk(id, name, [set.mesh], { anchorMinScale: 0 });
  };
  rodsOf(layout.mts, 5, 0.0125, COL.mt, 'mt', 'Microtubules');
  rodsOf(layout.nfs, 3, 0.005, COL.nf, 'nf', 'Neurofilaments');
}
