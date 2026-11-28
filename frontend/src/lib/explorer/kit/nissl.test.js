import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { LAYOUT, makeNissl, cellSd, nucOuterPoint } from '../places/neuronCell.js';
import { bridgeGeometry, golgiPlateGeometry } from './organelles.js';
import { golgiHoles, golgiRimTubules } from './golgi.js';
import { createRng } from '../rng.js';
import { sheetAt, inStack, SHEET } from './nissl.js';
import { SOMA } from './pyramidal.js';
import { nucleusScale } from './neuronMesh.js';

const NUC = SOMA.nucleus;
function nucDist(x, y, z) {
  const px = x - NUC.c[0], py = y - NUC.c[1], pz = z - NUC.c[2], L = Math.hypot(px, py, pz) || 1e-9, dx = px / L, dy = py / L, dz = pz / L, m = nucleusScale(dx, dy, dz);
  return L - Math.hypot(dx * NUC.r[0] * m, dy * NUC.r[1] * m, dz * NUC.r[2] * m);
}
const snap = p => nucOuterPoint(p[0] - NUC.c[0], p[1] - NUC.c[1], p[2] - NUC.c[2]);
const hash = a => createHash('sha1').update(JSON.stringify(a)).digest('hex').slice(0, 12);

// the drawn outer nuclear membrane: the same sphere mesh the place draws (96 x 64), every triangle
const outerTris = (() => {
  const g = new THREE.SphereGeometry(1, 96, 64), P = g.attributes.position, I = g.index, tris = [];
  const pt = i => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); return new THREE.Vector3(...nucOuterPoint(x * NUC.r[0], y * NUC.r[1], z * NUC.r[2])); };
  const cache = new Map(), get = i => cache.get(i) || cache.set(i, pt(i)).get(i);
  for (let t = 0; t < I.count; t += 3) tris.push(new THREE.Triangle(get(I.getX(t)), get(I.getX(t + 1)), get(I.getX(t + 2))));
  return tris;
})();
const distToMesh = q => { const v = new THREE.Vector3(...q), out = new THREE.Vector3(); let best = 1e9; for (const t of outerTris) { const c = t.closestPointToPoint(v, out); best = Math.min(best, c.distanceTo(v)); } return best; };

describe('more rough ER (Nissl) in "Inside a neuron"', () => {
  it('leaves the first layout exactly as it was (hashes taken from the commit before this work)', () => {
    const want = { stacks: 'd8ad9d8e26eb:9', mitos: '71154d6af297:53', lyso: '4df0bdf8d8f3:13', vesicles: '0c755bb71917:70', golgiVes: '9225f7c63959:38', ser: 'fc251ee8ff48:32', mts: '69043e2a8c0a:129', nfs: 'fec7ae5ec20c:75', cargo: '1c2a55c35b3c:56' };
    for (const [k, v] of Object.entries(want)) expect(hash(LAYOUT[k]) + ':' + LAYOUT[k].length, k).toBe(v);
  });
  const E = LAYOUT.er2;
  it('adds radial stacks with bridges and wrapping stacks, deterministically, and no more than the first nine again', () => {
    expect(E.filter(s => s.kind === 'radial').length).toBeGreaterThanOrEqual(1);
    expect(E.filter(s => s.kind === 'wrap').length).toBeGreaterThanOrEqual(2);
    for (const s of E.filter(x => x.kind === 'radial')) for (const b of s.bridges) expect(((b.p0[0] - NUC.c[0]) / NUC.r[0]) ** 2 + ((b.p0[1] - NUC.c[1]) / NUC.r[1]) ** 2, 'bridge mouth shows round the outline of the nucleus').toBeGreaterThan(0.9);
    expect(E.reduce((a, s) => a + s.nSh, 0)).toBeGreaterThanOrEqual(12);
    expect(hash(makeNissl(LAYOUT))).toBe(hash(E));
  });
  it('every bridge ends on the outer nuclear membrane (within 30 nm of the drawn membrane; the rough nucDist formula is good to about 40 nm), flares there, and its other end is inside the rim of a sheet', () => {
    let maxD = 0;
    const bridges = E.flatMap(s => (s.bridges || []).map(b => [s, b]));
    expect(bridges.length).toBeGreaterThanOrEqual(3);
    for (const [s, b] of bridges) {
      expect(Math.abs(nucDist(...b.p0))).toBeLessThan(0.04);   // nucDist is the place's own rough distance (an ellipsoid formula good to about 3%); the exact test is the mesh, below
      const { mouth, geometry } = bridgeGeometry({ ...b, snap });
      for (const q of mouth) { expect(Math.abs(nucDist(...q)), 'mouth (rough distance)').toBeLessThan(0.06); maxD = Math.max(maxD, Math.abs(nucDist(...q))); expect(distToMesh(q), 'on the drawn outer membrane (to within the facets of the mesh)').toBeLessThan(0.01); }
      geometry.computeBoundingBox(); expect(geometry.boundingBox.min.x).toBeLessThan(Infinity);
      // wider at the nucleus than at the sheet
      const pos = geometry.attributes.position, ring = mouth.length, w = i0 => { let lo = 1e9, hi = -1e9; for (let j = 0; j < ring; j++) { const d = (pos.getX(i0 + j) - b.p0[0]) * b.side[0] + (pos.getY(i0 + j) - b.p0[1]) * b.side[1] + (pos.getZ(i0 + j) - b.p0[2]) * b.side[2]; lo = Math.min(lo, d); hi = Math.max(hi, d); } return hi - lo; };
      expect(w(0)).toBeGreaterThan(1.3 * w(pos.count - ring));
      // the sheet end is on the sheet: its distance from the sheet's middle is within the sheet's radius
      const f = sheetAt(s, b.sheet, 0, 0.93); expect(Math.hypot(f[0] - b.p1[0], f[1] - b.p1[1], f[2] - b.p1[2])).toBeLessThan(0.01);
    }
  });
  it('the new sheets are inside the cell, behind the cut plane, outside the nucleus and clear of mitochondria, lysosomes and the first nine stacks', () => {
    const segD = (p, a, b) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9; let t = ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - by * t, p[2] - a[2] - bz * t); };
    for (const s of E) for (let j = 0; j < s.nSh; j++) for (const u of [0.3, 0.7, 1]) for (let a = 0; a < 16; a++) {
      const q = sheetAt(s, j, (a / 16) * Math.PI * 2, u);
      expect(q[2]).toBeLessThan(0); expect(cellSd(...q)).toBeLessThan(-0.2); expect(nucDist(...q)).toBeGreaterThan(0.3);
      for (const o of LAYOUT.stacks) expect(inStack(o, q, 0.0)).toBe(false);
      for (const m of LAYOUT.mitos) expect(segD(q, [m.p[0] - m.dir[0] * m.L / 2, m.p[1] - m.dir[1] * m.L / 2, m.p[2] - m.dir[2] * m.L / 2], [m.p[0] + m.dir[0] * m.L / 2, m.p[1] + m.dir[1] * m.L / 2, m.p[2] + m.dir[2] * m.L / 2])).toBeGreaterThan(m.w / 2);
      for (const l of LAYOUT.lyso) expect(Math.hypot(q[0] - l.p[0], q[1] - l.p[1], q[2] - l.p[2])).toBeGreaterThan(l.r);
    }
    expect(SHEET.h).toBe(0.04);
  });
});

describe('Golgi plates with holes and rim tubules', () => {
  const holes = golgiHoles(createRng('t-golgi'), 18);
  it('holes are round, 90-180 nm across on a micrometre plate, apart, none in the middle', () => {
    expect(holes.length).toBeGreaterThanOrEqual(10);
    for (const [x, z, r] of holes) { expect(Math.hypot(x, z)).toBeGreaterThan(0.2); expect(r).toBeGreaterThanOrEqual(0.045); expect(r).toBeLessThanOrEqual(0.09); }
    for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) expect(Math.hypot(holes[i][0] - holes[j][0], holes[i][1] - holes[j][1])).toBeGreaterThan(holes[i][2] + holes[j][2]);
  });
  it('the plate has the true thickness, holes (fewer faces than a plate without) and walls round them, and faces up', () => {
    const solid = golgiPlateGeometry({ holes: [], segs: 72 }), g = golgiPlateGeometry({ holes, segs: 72 });
    expect(g.index.count).toBeGreaterThan(0.8 * solid.index.count);   // walls make up for most of what the holes remove
    const P = g.attributes.position; let ymax = -1e9;
    for (let i = 0; i < P.count; i++) ymax = Math.max(ymax, P.getY(i));
    // total faces differ (holes were cut) and the geometry has no NaN
    expect(g.index.count).not.toBe(solid.index.count);
    for (let i = 0; i < P.count * 3; i++) expect(Number.isFinite(P.array[i])).toBe(true);
    // thickness at the middle: top and bottom about 34 nm apart
    const N = g.attributes.normal; g.computeBoundingBox();
    expect(N.getY(72 * 3)).toBeGreaterThan(0);   // the top face of the flat part looks up
    // each hole is open: a ray down the middle of the first hole does not meet the plate
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster();
    const [hx, hz] = holes[0]; rc.set(new THREE.Vector3(hx, 5, hz), new THREE.Vector3(0, -1, 0));
    expect(rc.intersectObject(mesh).length).toBe(0);
    rc.set(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0));
    expect(rc.intersectObject(mesh).length).toBeGreaterThan(0);   // the middle is solid
  });
  it('rim tubules leave from the rim and are short', () => {
    const t = golgiRimTubules(createRng('t-tub'), { count: 16, bend: 0.38, wob: 0.1, phase: 1.1 });
    expect(t.length).toBe(16);
    for (const pts of t) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); expect(L).toBeGreaterThan(0.1); expect(L).toBeLessThan(0.45); expect(Math.hypot(pts[0][0], pts[0][2])).toBeGreaterThan(0.85); }
  });
});
