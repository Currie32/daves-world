import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { generateResidues, blobGeometry, ellipsoid, cylinderY, subtract, union, triangleCount } from './kit/blobs.js';
import { moleculeGeometry, moleculeNm, moleculeEnvelope, MOLECULES, camkiiLayout } from './kit/proteins.js';
import { tailGeometry, cholesterolGeometry, waterGeometry, nGlycanGeometry, gangliosideGeometry } from './kit/lipids.js';

const box = g => { g.computeBoundingBox(); return g.boundingBox; };
const size = g => box(g).getSize(new THREE.Vector3());

const spec = (seed = 3) => ({
  seed, sigma: 0.5,
  domains: [
    { env: ellipsoid([0, 0, 0], [3, 4, 2]), r: [0.6, 0.85], color: 0xffffff },
    { path: [[0, -4, 0], [0, 0, 1], [0, 4, 0]], r: 0.4, color: 0xff8080 },
  ],
});

describe('blob generator', () => {
  it('is deterministic: the same spec gives the same residues and the same surface', () => {
    const a = generateResidues(spec()), b = generateResidues(spec());
    expect(a.x).toEqual(b.x); expect(a.y).toEqual(b.y); expect(a.r).toEqual(b.r);
    const ga = blobGeometry(spec(), 0.5), gb = blobGeometry(spec(), 0.5);
    expect(Array.from(ga.attributes.position.array)).toEqual(Array.from(gb.attributes.position.array));
    expect(Array.from(ga.index.array)).toEqual(Array.from(gb.index.array));
  });
  it('a different seed gives a different shape', () => {
    const a = generateResidues(spec(3)), b = generateResidues(spec(4));
    expect(a.x).not.toEqual(b.x);
  });
  it('fills its envelope: the surface stays close to it and covers most of it', () => {
    const e = ellipsoid([0, 0, 0], [3, 4, 2]);
    const g = blobGeometry({ seed: 5, sigma: 0.5, domains: [{ env: e, r: [0.6, 0.85] }] }, 0.4);
    const s = size(g);
    // within the envelope plus about one residue radius, and at least 75 percent of each extent
    expect(s.x).toBeLessThan(6 + 1.2); expect(s.y).toBeLessThan(8 + 1.2); expect(s.z).toBeLessThan(4 + 1.2);
    expect(s.x).toBeGreaterThan(6 * 0.75); expect(s.y).toBeGreaterThan(8 * 0.75); expect(s.z).toBeGreaterThan(4 * 0.75);
    for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
  });
  it('has a closed, indexed surface with unit normals and colours', () => {
    const g = blobGeometry(spec(), 0.5);
    expect(triangleCount(g)).toBeGreaterThan(200);
    const N = g.attributes.normal.array, C = g.attributes.color.array;
    for (let i = 0; i < N.length; i += 3) expect(Math.hypot(N[i], N[i + 1], N[i + 2])).toBeCloseTo(1, 3);
    expect(C.length).toBe(g.attributes.position.array.length);
    for (const i of g.index.array) expect(i).toBeLessThan(g.attributes.position.count);
    // every edge belongs to two triangles: no holes (marching cubes on a field that is zero at the border)
    const edges = new Map();
    const I = g.index.array;
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], key = a < b ? `${a}_${b}` : `${b}_${a}`; edges.set(key, (edges.get(key) || 0) + 1); }
    for (const n of edges.values()) expect(n).toBe(2);
  });
  it('a finer grid gives more triangles; a hole carves a pore', () => {
    const lo = blobGeometry(spec(), 1.0), hi = blobGeometry(spec(), 0.4);
    expect(triangleCount(hi)).toBeGreaterThan(triangleCount(lo) * 2);
    const e = ellipsoid([0, 0, 0], [3, 3, 3]);
    const solid = blobGeometry({ seed: 1, domains: [{ env: e, r: [0.6, 0.8] }] }, 0.4);
    const holed = blobGeometry({ seed: 1, domains: [{ env: e, r: [0.6, 0.8] }], hole: cylinderY([0, 0], 0.9, -4, 4), holeSoft: 0.5 }, 0.4);
    const inPore = g => { let n = 0; const P = g.attributes.position; for (let i = 0; i < P.count; i++) if (Math.hypot(P.getX(i), P.getZ(i)) < 0.6) n++; return n; };
    expect(inPore(holed)).toBe(0);
    expect(triangleCount(holed)).toBeGreaterThan(triangleCount(solid) * 0.8);
  });
  it('envelope helpers: union and subtract', () => {
    const a = ellipsoid([0, 0, 0], [1, 1, 1]), b = ellipsoid([3, 0, 0], [1, 1, 1]);
    expect(union(a, b).sd(3, 0, 0)).toBeLessThan(0);
    expect(subtract(a, b).sd(0, 0, 0)).toBeLessThan(0);
    expect(subtract(a, ellipsoid([0, 0, 0], [0.5, 0.5, 0.5])).sd(0, 0, 0)).toBeGreaterThan(0);
  });
});

describe('protein shapes', () => {
  it('every molecule builds at both levels of detail, high detail has more triangles', () => {
    for (const name of MOLECULES) {
      const lo = moleculeNm(name, 'lo'), hi = moleculeNm(name, 'hi');
      expect(triangleCount(lo)).toBeGreaterThanOrEqual(8);
      expect(triangleCount(hi)).toBeGreaterThan(triangleCount(lo));
      expect(triangleCount(hi)).toBeLessThan(30000);
    }
  });
  it('is generated once and cached; scaled copies leave the original alone', () => {
    expect(moleculeNm('ampa', 'hi')).toBe(moleculeNm('ampa', 'hi'));
    const before = size(moleculeNm('ampa', 'hi')).y;
    const g = moleculeGeometry('ampa', 'hi', { scale: 0.01, dy: 1 });
    expect(g).not.toBe(moleculeNm('ampa', 'hi'));
    expect(size(g).y).toBeCloseTo(before * 0.01, 6);
    expect(size(moleculeNm('ampa', 'hi')).y).toBeCloseTo(before, 9);
  });
  it('keeps true dimensions: AMPA receptor 15 to 17.5 nm tall and 10 to 12 nm wide; NMDA taller', () => {
    const a = size(moleculeNm('ampa', 'hi')), n = size(moleculeNm('nmda', 'hi'));
    expect(a.y).toBeGreaterThan(15); expect(a.y).toBeLessThan(17.5);
    expect(Math.max(a.x, a.z)).toBeGreaterThan(10); expect(Math.max(a.x, a.z)).toBeLessThan(12);
    expect(n.y).toBeGreaterThan(a.y);
  });
  it('stays inside its described envelope (plus about a residue radius)', () => {
    for (const name of MOLECULES) {
      const env = moleculeEnvelope(name), b = box(moleculeNm(name, 'hi'));
      const tol = 1.3;
      expect(b.min.x).toBeGreaterThan(env.min[0] - tol); expect(b.max.x).toBeLessThan(env.max[0] + tol);
      expect(b.min.y).toBeGreaterThan(env.min[1] - tol); expect(b.max.y).toBeLessThan(env.max[1] + tol);
      expect(b.min.z).toBeGreaterThan(env.min[2] - tol); expect(b.max.z).toBeLessThan(env.max[2] + tol);
    }
  });
  it('channels have a pore: the receptor surface is hollow along its axis', () => {
    for (const name of ['ampa', 'nmda', 'nav', 'kv', 'k2p']) {
      const P = moleculeNm(name, 'hi').attributes.position;
      let near = 0;
      for (let i = 0; i < P.count; i++) if (Math.abs(P.getY(i)) < 1.5 && Math.hypot(P.getX(i), P.getZ(i)) < 0.35) near++;
      expect(near).toBe(0);
    }
  });
  it('the CaMKII layout has twelve kinase domains in two rings of six', () => {
    const l = camkiiLayout();
    expect(l.length).toBe(12);
    expect(l.filter(k => k.dir[1] > 0).length).toBe(6);
  });
});

describe('membrane molecules', () => {
  it('lipid pieces build with colours and sensible sizes', () => {
    const tail = tailGeometry('sat'), kink = tailGeometry('unsat');
    expect(size(tail).y).toBeGreaterThan(1.4); expect(size(tail).y).toBeLessThan(1.9);
    expect(size(kink).x).toBeGreaterThan(size(tail).x);   // the kink bends the chain sideways
    expect(size(cholesterolGeometry()).y).toBeGreaterThan(1.6);
    expect(size(waterGeometry()).y).toBeLessThan(1);
    expect(size(nGlycanGeometry()).y).toBeGreaterThan(3.5);
    expect(size(gangliosideGeometry()).y).toBeGreaterThan(2);
    for (const g of [tail, cholesterolGeometry(), waterGeometry(), nGlycanGeometry(), gangliosideGeometry()]) expect(g.attributes.color.count).toBe(g.attributes.position.count);
  });
});
