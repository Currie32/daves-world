// The Golgi plates, their rim tubules, and the vesicles. Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import * as THREE from 'three';
import { InstSet } from '../../instances.js';
import { createRng } from '../../../rng.js';
import { rodGeometry, golgiPlateGeometry } from '../../organelles.js';
import { golgiHoles, golgiRimTubules } from '../../golgi.js';
export function buildGolgi(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { rngB } = out, { mat, COL, REF, BIG } = ctx;
  const SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const { put, qa, qb, vp, UP } = out.u;
  const GOLGI = spec.organelles.golgi, GOLGI_BEND = GOLGI.bend;
  // ---- Golgi: five bowl-shaped plates, and vesicles ----
  {
    const rngG = createRng(SN.golgi);
    const plateG = golgiPlateGeometry({ h: 0.017, bend: GOLGI_BEND, bulge: 1.3, wob: 0.1, segs: 72, phase: 1.1, holes: golgiHoles(rngG, 18) });
    plateG.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.02, 0), 1.3);   // anchor in the plate itself, not in the hollow of the bowl
    const set = new InstSet(plateG, mat(COL.golgi, { r: 0.55, side: THREE.DoubleSide }), GOLGI.radii.length, BIG);
    GOLGI.radii.forEach((R, i) => {
      const a = GOLGI.axis, h = i * GOLGI.step;
      put(set, i, [GOLGI.c[0] + a[0] * h, GOLGI.c[1] + a[1] * h, GOLGI.c[2] + a[2] * h], a, i * 0.9, R, 1, R * 0.88);
    });
    set.flush(); within.add(set.mesh);
    // short tubules off the rim of every plate (appended as a second mesh of the part: mesh 0 stays the plates)
    const tubs = [];
    GOLGI.radii.forEach((R, i) => {
      const a = GOLGI.axis, origin = [GOLGI.c[0] + a[0] * i * GOLGI.step, GOLGI.c[1] + a[1] * i * GOLGI.step, GOLGI.c[2] + a[2] * i * GOLGI.step];
      qa.setFromUnitVectors(UP, vp.set(a[0], a[1], a[2]).normalize()); qb.setFromAxisAngle(vp, i * 0.9); qa.premultiply(qb);
      for (const t of golgiRimTubules(rngG, { count: 11, bend: GOLGI_BEND, wob: 0.1, phase: 1.1 })) {
        const w = t.map(l => { const v = new THREE.Vector3(l[0] * R, l[1], l[2] * R * 0.88).applyQuaternion(qa); return [origin[0] + v.x, origin[1] + v.y, origin[2] + v.z]; });
        if (w.some(q => q[2] > 0.02)) continue;
        if (layout.golgiVes.some(v => w.some(q => Math.hypot(q[0] - v.p[0], q[1] - v.p[1], q[2] - v.p[2]) < v.r + 0.0175 + 0.02))) continue;   // never through a vesicle
        tubs.push(w);
      }
    });
    const trods = tubs.flatMap(t => t.slice(0, -1).map((q, k) => [q, t[k + 1]]));
    const tset = new InstSet(rodGeometry(6), mat(COL.golgi, { r: 0.55 }), trods.length, BIG);
    trods.forEach(([p0, p1], k) => { const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(...d) * 1.1; put(tset, k, p0, d, 0, 0.0175, l, 0.0175); });
    tset.flush(); within.add(tset.mesh);
    mk('golgi', 'Golgi apparatus', [set.mesh, tset.mesh], { anchorMinScale: 0 });
    const list = [...layout.golgiVes, ...layout.vesicles.map(v => ({ ...v, kind: 'plain' }))];
    const vset = new InstSet(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff, { r: 0.5 }), list.length, BIG);
    const col = new THREE.Color();
    list.forEach((v, i) => { vset.set(i, v.p[0], v.p[1], v.p[2], v.r); vset.mesh.setColorAt(i, col.set(v.kind === 'coated' ? COL.coated : COL.ves).multiplyScalar(rngB.range(0.92, 1.08))); });
    vset.flush(); within.add(vset.mesh);
    mk('vesicles', 'Vesicles', [vset.mesh], { anchorMinScale: 0, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ves[0], p.y - REF.ves[1]) });
  }

}
