// Smooth ER tubules. Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import { InstSet } from '../../instances.js';
import { rodGeometry } from '../../organelles.js';
export function buildSmoothER(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { mat, COL, BIG } = ctx;
  const { put } = out.u;
  // ---- smooth ER ----
  {
    const rods = [];
    for (const path of layout.ser) for (let i = 0; i < path.length - 1; i++) rods.push([path[i], path[i + 1]]);
    const set = new InstSet(rodGeometry(7), mat(COL.ser, { r: 0.55 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.12; put(set, i, a, d, 0, 0.028, l, 0.028); });
    set.flush(); within.add(set.mesh);
    mk('ser', 'Smooth endoplasmic reticulum', [set.mesh], { anchorMinScale: 0 });
  }
}
