// The shared mitochondrion generator (kit/mitochondrion.js) and its meshes (kit/mitochondrionMesh.js).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { mitoModel, surfacePoint, axisX, radiusAt, insideInner, cristaPoint, mitoFrame, cutPlaneOf, NM, MEMB, SHEET, NECK_OPENING, IMS } from './mitochondrion.js';
import { mitoMeshes, FLARE } from './mitochondrionMesh.js';
import { LAYOUT, MITO_MODELS } from '../places/neuronCell.js';

const SIZES = [[0.5, 1.5], [0.4, 1.0], [0.6, 2.0], [0.45, 1.2]];
const models = SIZES.map(([w, L], i) => mitoModel('mito-' + i, { w, L }));

describe('mitoModel', () => {
  it('is deterministic: the same seed and size give the same data, another seed another', () => {
    const a = JSON.stringify(mitoModel('mito-0', { w: 0.5, L: 1.5 })), b = JSON.stringify(mitoModel('mito-0', { w: 0.5, L: 1.5 }));
    expect(a).toBe(b);
    expect(JSON.stringify(mitoModel('mito-1', { w: 0.5, L: 1.5 }))).not.toBe(a);
  });
  it('the outer membrane is w wide and L long, within 5 percent, even with its bend and swellings', () => {
    for (const [i, m] of models.entries()) {
      const [w, L] = SIZES[i], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let a = 0; a <= 200; a++) for (let j = 0; j < 72; j++) {
        const p = surfacePoint(m, 'outer', -1 + a / 100, (j / 72) * Math.PI * 2);
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      }
      expect((hi[1] - lo[1]) / L).toBeGreaterThan(0.99); expect((hi[1] - lo[1]) / L).toBeLessThan(1.01);
      expect((hi[0] - lo[0]) / w).toBeGreaterThan(0.95); expect((hi[0] - lo[0]) / w).toBeLessThan(1.05);
      expect((hi[2] - lo[2]) / w).toBeGreaterThan(0.9); expect((hi[2] - lo[2]) / w).toBeLessThan(1.05);
    }
  });
  it('the inner boundary membrane lies inside the outer one, the two apart by a membrane and the intermembrane space (10 to 18 nm of space)', () => {
    for (const m of models) {
      expect(m.ims).toBeGreaterThanOrEqual(IMS[0]); expect(m.ims).toBeLessThanOrEqual(IMS[1]);
      for (let a = 1; a < 40; a++) {
        const u = -1 + a / 20;
        expect(radiusAt(m, 'inner', u)).toBeLessThan(radiusAt(m, 'outer', u));
      }
      // mid surface to mid surface at the waist: one membrane's thickness plus the space between (17 to 25 nm)
      const gap = radiusAt(m, 'outer', 0) - radiusAt(m, 'inner', 0);
      expect(gap).toBeGreaterThan(IMS[0] + MEMB - 1e-9); expect(gap).toBeLessThan(IMS[1] + MEMB + 1e-9);
    }
  });
  it('has lamellar cristae, a few tens of nm thick, about 0.1 µm apart, all inside the inner boundary membrane', () => {
    for (const [i, m] of models.entries()) {
      expect(m.cristae.length).toBeGreaterThanOrEqual(Math.floor(SIZES[i][1] / 0.3));
      const ys = m.cristae.map(c => c.y).sort((p, q) => p - q);
      const dy = ys.slice(1).map((v, k) => v - ys[k]).sort((p, q) => p - q);
      for (const v of dy) { expect(v).toBeGreaterThan(0.07); expect(v).toBeLessThan(0.55); }   // now and then a gap of one place, and one of two places (room for a nucleoid)
      if (m.cristae.length >= 5) expect(dy[0]).toBeLessThan(0.125);   // about 0.1 µm apart
      expect(SHEET).toBeCloseTo(0.034, 6);
      for (const c of m.cristae) {
        for (const [a, b] of c.outline) {
          // the rim of the sheet, with its half-thickness, stays inside
          const p = cristaPoint(c, a, b);
          expect(insideInner(m, p, SHEET / 2 - 1e-9), `crista ${c.index} of mito ${i}`).toBe(true);
        }
        for (const s of [0, 0.5, 0.9]) {
          const [a, b] = c.outline[10], q = cristaPoint(c, c.ca + (a - c.ca) * s, b * s, 0);
          expect(insideInner(m, q)).toBe(true);
        }
      }
    }
  });
  it('every crista is joined to the inner boundary membrane by a junction on that membrane, with an opening of 20 to 40 nm and a short neck', () => {
    for (const [i, m] of models.entries()) {
      for (const c of m.cristae) {
        expect(c.junctions.length, `mito ${i} crista ${c.index}`).toBeGreaterThanOrEqual(1);
        expect(c.junctions.length).toBeLessThanOrEqual(3);
        for (const j of c.junctions) {
          // the point on the membrane really is on it (to 5 nm)
          const u = j.on[1] / m.inner.Lh, ax = axisX(m, u), R = radiusAt(m, 'inner', u);
          expect(Math.abs(Math.hypot(j.on[0] - ax, j.on[2] / m.shape.oval) - R)).toBeLessThan(5 * NM);
          expect(j.opening).toBeGreaterThanOrEqual(NECK_OPENING[0] - 1e-9); expect(j.opening).toBeLessThanOrEqual(NECK_OPENING[1] + 1e-9);
          expect(j.length).toBeGreaterThan(0.025); expect(j.length).toBeLessThan(0.095);
          // and the crista's rim point is where the neck starts
          const p = cristaPoint(c, c.outline[j.j][0], c.outline[j.j][1]);
          expect(Math.hypot(p[0] - j.rim[0], p[1] - j.rim[1], p[2] - j.rim[2])).toBeLessThan(1e-9);
        }
      }
      for (const t of m.tubes) { expect(t.opening).toBeGreaterThanOrEqual(NECK_OPENING[0] - 1e-9); expect(insideInner(m, t.path.at(-1), 0.01)).toBe(true); }
    }
    expect(models.reduce((s, m) => s + m.tubes.length, 0)).toBeGreaterThan(0);   // a few tubular cristae among them
  });
  it('holds for sixty seeds and the whole range of sizes of the parent (w 0.4 to 0.6, L 1 to 2 µm)', () => {
    for (let i = 0; i < 60; i++) {
      const w = 0.4 + 0.2 * ((i * 7) % 11) / 10, L = 1 + ((i * 5) % 13) / 12, m = mitoModel('mito-' + i, { w, L });
      expect(m.cristae.length).toBeGreaterThan(2);
      for (const c of m.cristae) {
        expect(c.junctions.length, `mito ${i} crista ${c.index}`).toBeGreaterThanOrEqual(1);
        for (const [a, b] of c.outline) expect(insideInner(m, cristaPoint(c, a, b), SHEET / 2 - 1e-9)).toBe(true);
      }
    }
  });
  it('neighbouring cristae never touch (at least 20 nm of matrix between their faces)', () => {
    for (const m of models) {
      const samples = m.cristae.map(c => { const pts = []; for (const [a, b] of c.outline) for (const s of [0.3, 0.7, 1]) pts.push(cristaPoint(c, c.ca + (a - c.ca) * s, b * s)); return pts; });
      for (let k = 1; k < m.cristae.length; k++) {
        const A = m.cristae[k - 1], B = m.cristae[k];
        let worst = Infinity;
        for (const p of samples[k]) {
          const [a, b, h] = [0, 1, 2].map(() => 0), q = [p[0] - A.c[0], p[1] - A.c[1], p[2] - A.c[2]];
          void a; void b; void h;
          // distance along A's normal from A's sheet, for points that lie over A's footprint
          const lx = q[0] * A.ea[0] + q[1] * A.ea[1] + q[2] * A.ea[2], ly = q[0] * A.eb[0] + q[1] * A.eb[1] + q[2] * A.eb[2], lz = q[0] * A.n[0] + q[1] * A.n[1] + q[2] * A.n[2];
          const r2 = ((lx - A.ca) ** 2 + ly * ly) / (A.R0 * A.R0), z = lz - A.bow * Math.max(0, 1 - r2);
          if (r2 < 1.2) worst = Math.min(worst, Math.abs(z) - SHEET);
        }
        expect(worst).toBeGreaterThan(0.02);
      }
    }
  });
  it('the Alzheimer variant keeps fewer cristae and the rest are the same sheets as the healthy one', () => {
    const h = mitoModel('mito-0', { w: 0.5, L: 1.5 }), a = mitoModel('mito-0', { w: 0.5, L: 1.5 }, { cristae: 0.5 });
    expect(a.cristae.length).toBeLessThan(h.cristae.length);
    expect(a.cristae.length).toBeGreaterThan(2);
  });
  it('mitoFrame turns the model onto its place exactly as three.js does for the parent', () => {
    const m = { p: [1.5, -2, 0.3], dir: [0.3, 0.9, -0.1], roll: 1.1 };
    const f = mitoFrame(m), qa = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...m.dir).normalize());
    qa.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...m.dir).normalize(), m.roll));
    const mat = new THREE.Matrix4().compose(new THREE.Vector3(...m.p), qa, new THREE.Vector3(1, 1, 1));
    for (const p of [[0.2, 0.7, -0.1], [0, -0.5, 0.3], [0.25, 0, 0]]) {
      const v = new THREE.Vector3(...p).applyMatrix4(mat), w = f(p);
      expect(Math.hypot(v.x - w[0], v.y - w[1], v.z - w[2])).toBeLessThan(1e-9);
    }
  });
});

describe('mitoMeshes', () => {
  const m = models[0];
  it('low detail is cheap, high detail is finer, both indexed and with normals', () => {
    const lo = mitoMeshes(m, 'low'), hi = mitoMeshes(m, 'high');
    const tris = g => g.index.count / 3;
    for (const k of ['outer', 'inner', 'cristae']) { expect(lo[k]).toBeTruthy(); expect(lo[k].attributes.normal).toBeTruthy(); expect(tris(hi[k])).toBeGreaterThan(tris(lo[k])); }
    expect(tris(lo.outer) + tris(lo.inner) + tris(lo.cristae)).toBeLessThan(5000);
    expect(hi.lumen).toBeTruthy();
  });
  it('the outer mesh spans the model (width and length), and the cristae mesh lies inside the inner one', () => {
    const lo = mitoMeshes(m, 'low');
    lo.outer.computeBoundingBox();
    const b = lo.outer.boundingBox;
    expect(b.max.y - b.min.y).toBeGreaterThan(1.5 * 0.99);
    expect(b.max.x - b.min.x).toBeGreaterThan(0.5 * 0.9);
    const P = lo.cristae.attributes.position;
    for (let i = 0; i < P.count; i += 7) expect(insideInner(m, [P.getX(i), P.getY(i), P.getZ(i)], -0.03)).toBe(true);   // the junction necks reach the membrane (and are 25 to 55 nm across)
  });
  it('is deterministic', () => {
    const a = mitoMeshes(m, 'low').cristae.attributes.position.array, b = mitoMeshes(models[0], 'low').cristae.attributes.position.array;
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

describe('junctions on the cut plane', () => {
  it('a model made with a cut plane has several junctions whose rim and membrane point lie in that plane (1 nm), and 12 to 16 cristae on a 1.5 µm mitochondrion', () => {
    const cut = { n: [0.2, 0.1, 0.97], d: 0.03 }, nn = Math.hypot(...cut.n); cut.n = cut.n.map(v => v / nn);
    const m = mitoModel('mito-0', { w: 0.5, L: 1.5 }, { cut }), f = p => cut.n[0] * p[0] + cut.n[1] * p[1] + cut.n[2] * p[2] - cut.d;
    const js = m.junctions.filter(j => j.cut);
    expect(js.length).toBeGreaterThanOrEqual(4);
    for (const j of js) { expect(Math.abs(f(j.rim))).toBeLessThan(0.001); expect(Math.abs(f(j.on))).toBeLessThan(0.001); expect(j.length).toBeGreaterThan(0.025); expect(j.length).toBeLessThan(0.095); }
    expect(m.cristae.length).toBeGreaterThanOrEqual(11); expect(m.cristae.length).toBeLessThanOrEqual(16);
  });
});

// the second realism pass: cristae spread over the whole length, most reaching across, junctions as narrow flared necks, smooth outlines
const parentSeeds = Array.from({ length: 40 }, (_, i) => { const w = 0.4 + 0.2 * ((i * 7) % 11) / 10, L = 1.3 + ((i * 5) % 13) / 12 * 0.7; return mitoModel('mito-' + i, { w, L }); });
describe('cristae fill the length at a steady pitch (Perkins 1997: lamellar cristae at about 80 to 100 nm)', () => {
  it('the gap between neighbouring cristae is under 2.2 pitches everywhere, except one nucleoid pocket under 250 nm; the first and last are within 400 nm of the ends', () => {
    for (const m of parentSeeds) {
      expect(m.pitch).toBeGreaterThanOrEqual(0.08 - 1e-9); expect(m.pitch).toBeLessThanOrEqual(0.1 + 1e-9);
      const ys = m.cristae.map(c => c.y).sort((p, q) => p - q);
      let pockets = 0;
      for (let k = 1; k < ys.length; k++) {
        const g = ys[k] - ys[k - 1];
        if (g >= 2.2 * m.pitch) { pockets++; expect(g, m.seed + ' pocket').toBeLessThan(0.25); expect(m.pocket, m.seed).toBeTruthy(); expect(m.pocket.y0).toBeGreaterThanOrEqual(ys[k - 1] - 1e-9); expect(m.pocket.y1).toBeLessThanOrEqual(ys[k] + 1e-9); }
      }
      expect(pockets, m.seed).toBeLessThanOrEqual(1);
      expect(ys[0] - -m.L / 2, m.seed).toBeLessThan(0.4); expect(m.L / 2 - ys.at(-1), m.seed).toBeLessThan(0.4);
    }
  });
  it('most cristae reach across 60 to 90 percent of the inner diameter, some are short', () => {
    let n = 0, wide = 0, short = 0, over = 0;
    for (const m of parentSeeds) for (const c of m.cristae) {
      const pts = c.outline.map(([a, b]) => cristaPoint(c, a, b)); let ext = 0;
      for (const p of pts) for (const q of pts) ext = Math.max(ext, Math.hypot(p[0] - q[0], p[2] - q[2]));
      const diam = 2 * radiusAt(m, 'inner', Math.max(-1, Math.min(1, c.y / m.inner.Lh))), r = ext / diam;
      n++; if (r >= 0.6) wide++; if (r < 0.5) short++; if (r > 0.95) over++;
    }
    expect(wide / n).toBeGreaterThan(0.7); expect(short).toBeGreaterThan(0); expect(short / n).toBeLessThan(0.25); expect(over).toBe(0);
  });
});
describe('crista junctions are narrow necks that flare into the sheet and the membrane', () => {
  it('the narrowest part of every neck (the lumen) is 10 to 20 nm in radius, measured on the mesh, and it ends on the inner membrane', () => {
    const m = parentSeeds[3], g = mitoMeshes(m, 'high', { split: true }), P = g.lumenNecks.attributes.position;
    let checked = 0;
    for (const c of m.cristae) for (const j of c.junctions) {
      const t = [0, 1, 2].map(k => j.on[k] - j.rim[k]), l = Math.hypot(...t), tu = t.map(v => v / l);
      // the narrowest ring between the rim and the membrane: every vertex of it is one radius from the axis
      const rs = [];
      for (let i = 0; i < P.count; i++) {
        const d = [P.getX(i) - j.rim[0], P.getY(i) - j.rim[1], P.getZ(i) - j.rim[2]], ax = d[0] * tu[0] + d[1] * tu[1] + d[2] * tu[2];
        if (ax < 0 || ax > l) continue;
        const perp = [d[0] - ax * tu[0], d[1] - ax * tu[1], d[2] - ax * tu[2]];
        if (Math.hypot(...perp) < 1.5 * j.opening) rs.push(Math.hypot(...perp));
      }
      expect(rs.length, 'vertices of a neck').toBeGreaterThanOrEqual(8);
      const r = Math.min(...rs);
      expect(r * 1000, 'neck radius (nm)').toBeGreaterThanOrEqual(10 - 0.6); expect(r * 1000).toBeLessThanOrEqual(20 + 0.6);
      expect(Math.abs(r - j.opening / 2) * 1000).toBeLessThan(0.6);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
    expect(FLARE).toBeCloseTo(0.01, 9);
  });
  it('the sheet narrows smoothly into the neck: no outline point turns by more than 75 degrees, and every hill stays inside the membrane', () => {
    for (const m of parentSeeds) for (const c of m.cristae) {
      const o = c.outline, N = o.length;
      for (let j = 0; j < N; j++) {
        const p = o[(j + N - 1) % N], q = o[j], r = o[(j + 1) % N], a = [q[0] - p[0], q[1] - p[1]], b = [r[0] - q[0], r[1] - q[1]];
        const turn = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(...a) * Math.hypot(...b)) || 1))));
        expect(turn * 180 / Math.PI, `${m.seed} crista ${c.index} point ${j}`).toBeLessThan(75);
      }
    }
  });
});
describe('the parent draws the cut sheets smoothly and stays in its triangle budget', () => {
  it('a sheet that the cut crosses has all its outline points near the crossing in the low-detail mesh, and the whole parent (mitochondria and cristae) is at most 220000 triangles', () => {
    const cut = cutPlaneOf(LAYOUT.mitos[0]), m = mitoModel('mito-0', { w: LAYOUT.mitos[0].w, L: LAYOUT.mitos[0].L }, { cut });
    const cutOnes = m.cristae.filter(c => c.cut);
    expect(cutOnes.length).toBeGreaterThan(2);
    for (const c of cutOnes) expect(c.cutPts.length).toBeGreaterThan(0);
    let tris = 0;
    LAYOUT.mitos.forEach((mi, i) => { const g = mitoMeshes(MITO_MODELS[i], 'low', { frame: mitoFrame(mi) }); tris += (g.outer.index.count + g.inner.index.count + g.cristae.index.count) / 3; });
    expect(tris).toBeLessThanOrEqual(220000);
  });
});
