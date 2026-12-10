// Rough ER sheets (nine stacks, then the later bowed sheets and bridges) and the ribosomes on them. Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { InstSet } from '../../instances.js';
import { createRng } from '../../../rng.js';
import { sheetGeometry, bridgeGeometry } from '../../organelles.js';
import { sheetFrame, sheetPoint, SHEET, BEND_CLASSES } from '../../nissl.js';
import { NUC, nucOuterPoint } from '../../nucleus.js';
export function buildRoughER(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { rngB } = out, { mat, COL, REF, BIG } = ctx;
  const SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const { put, qa, qb, vp, UP } = out.u;
  const ER2_RIBO_DENSITY = spec.organelles.roughER.later.ribosomeDensity, ER2_RIBO_MAX = spec.organelles.roughER.later.ribosomeMax;
  // ---- rough ER: stacks of sheets, and the ribosomes on them ----
  {
    const sheetG = sheetGeometry({ h: 0.04, wob: 0.13, segs: 36, phase: 0.4 });
    let nSheets = 0; for (const s of layout.stacks) nSheets += s.nSh;
    const set = new InstSet(sheetG, mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }), nSheets, BIG);
    const ribo = [];
    let k = 0;
    for (const st of layout.stacks) {
      for (let j = 0; j < st.nSh; j++, k++) {
        const sh = st.sheets[j], off = (j - (st.nSh - 1) / 2) * st.gap, R = st.R * sh.k;
        const c = [st.c[0] + st.n[0] * off, st.c[1] + st.n[1] * off, st.c[2] + st.n[2] * off];
        put(set, k, c, st.n, sh.roll, R, 1, R * sh.asp);
        // ribosomes on both faces of the sheet (a local frame: y along the normal)
        qa.setFromUnitVectors(UP, vp.set(st.n[0], st.n[1], st.n[2]).normalize()); qb.setFromAxisAngle(vp, sh.roll); qa.premultiply(qb);
        const area = Math.PI * (R * 0.78) * (R * 0.78) * sh.asp, n = Math.round(area * 2 * 55);
        for (let q = 0; q < n; q++) {
          const rr = Math.sqrt(rngB.next()) * 0.78, a = rngB.range(0, 6.2832), face = q % 2 ? 1 : -1;
          const lp = new THREE.Vector3(Math.cos(a) * rr * R, face * 0.054, Math.sin(a) * rr * R * sh.asp).applyQuaternion(qa);
          const wp = [c[0] + lp.x, c[1] + lp.y, c[2] + lp.z];
          if (wp[2] > 0.12) continue;
          ribo.push(wp);
        }
      }
    }
    set.flush(); within.add(set.mesh);
    const rerObjs = [set.mesh];   // more meshes are appended below (never inserted), so the pins keep their mesh index
    mk('rer', 'Rough endoplasmic reticulum (Nissl substance)', rerObjs, { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.rer[0], p.y - REF.rer[1]) });
    // more Nissl substance (layout: layout.er2): bowed sheets, and flared bridges to the outer nuclear membrane. Appended after the first nine
    // stacks (their instances and ribosomes keep their indexes); its own random stream, so nothing above moves.
    {
      const rng2 = createRng(SN.build2);
      const bx = new THREE.Matrix4(), qq = new THREE.Quaternion(), vx = new THREE.Vector3(), vn = new THREE.Vector3(), vz = new THREE.Vector3(), vc = new THREE.Vector3(), sc = new THREE.Vector3();
      const groups = BEND_CLASSES.map(b => ({ b, items: [] }));
      for (const st of layout.er2) for (let j = 0; j < st.nSh; j++) groups[BEND_CLASSES.indexOf(st.bend)].items.push([st, j]);
      for (const g of groups) {
        if (!g.items.length) continue;
        const gs = new InstSet(sheetGeometry({ h: SHEET.h, wob: SHEET.wob, segs: 40, phase: SHEET.phase, bend: g.b }), mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }), g.items.length, BIG);
        g.items.forEach(([st, j], i) => {
          const f = sheetFrame(st, j);
          bx.makeBasis(vx.set(...f.x), vn.set(...f.n), vz.set(...f.z)); qq.setFromRotationMatrix(bx);
          bx.compose(vc.set(...f.c), qq, sc.set(f.R, 1, f.R * f.asp)); gs.mesh.setMatrixAt(i, bx);
        });
        gs.flush(); within.add(gs.mesh); rerObjs.push(gs.mesh);
      }
      // ribosomes on both faces of every new sheet (40 per µm² of face, fewer than the first nine so the whole stays light), appended to the same instanced array
      // (when the density would give more than ER2_RIBO_MAX, every sheet gets the same share of its count, so no stack is left bare)
      const want = st => Array.from({ length: st.nSh }, (_, j) => { const f = sheetFrame(st, j); return Math.round(Math.PI * (0.78 * f.R) * (0.78 * f.R) * f.asp * 2 * ER2_RIBO_DENSITY); });
      const share = Math.min(1, ER2_RIBO_MAX / Math.max(1, layout.er2.reduce((a, st) => a + want(st).reduce((x, y) => x + y, 0), 0)));
      for (const st of layout.er2) for (let j = 0; j < st.nSh; j++) {
        const f = sheetFrame(st, j), n = Math.round(want(st)[j] * share);
        for (let q = 0; q < n; q++) {
          const rr = Math.sqrt(rng2.next()) * 0.78, a = rng2.range(0, 6.2832), face = q % 2 ? 1 : -1;
          if (st.kind === 'radial' && rr > 0.55 && Math.cos(a) > 0.85) continue;   // keep the neck clear
          const wp = sheetPoint(st, j, Math.cos(a) * rr * f.R, face * 0.054 + st.bend * rr * rr, Math.sin(a) * rr * f.R * f.asp);
          if (wp[2] > 0) continue;
          ribo.push(wp);
        }
      }
      // the bridges: the outer nuclear membrane opens into the sheet (end points on the membrane, flared where they meet it)
      const snap = p => nucOuterPoint(p[0] - NUC.c[0], p[1] - NUC.c[1], p[2] - NUC.c[2]);
      const geos = layout.er2.flatMap(st => (st.bridges || []).map(b => bridgeGeometry({ ...b, snap }).geometry));
      if (geos.length) {
        const bm = new THREE.Mesh(mergeGeometries(geos), mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }));
        geos.forEach(g => g.dispose());
        within.add(bm); rerObjs.push(bm);
      }
    }
    const rset = new InstSet(new THREE.IcosahedronGeometry(0.014, 0), mat(COL.ribo, { r: 0.6 }), ribo.length, BIG);
    ribo.forEach((p, i) => rset.set(i, p[0], p[1], p[2], 1));
    rset.flush(); within.add(rset.mesh);
    mk('ribosomes', 'Ribosomes', [rset.mesh], { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ribo[0], p.y - REF.ribo[1], p.z - REF.ribo[2]) });
  }
}
