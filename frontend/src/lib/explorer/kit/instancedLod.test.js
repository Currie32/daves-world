import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { InstSet } from './instances.js';
import { InstancedLod } from './instancedLod.js';

const N = 40;
function build() {
  const lo = new THREE.BoxGeometry(1, 1, 1), hi = new THREE.SphereGeometry(0.5, 12, 8);
  lo.computeBoundingSphere(); hi.computeBoundingSphere();
  const set = new InstSet(lo, new THREE.MeshBasicMaterial(), N, 100);
  for (let i = 0; i < N; i++) { set.set(i, i * 3, 0, 0, 1); set.color(i, new THREE.Color(i / N, 0.5, 0.25).getHex()); }
  set.flush();
  const il = new InstancedLod(set, { lo, hi }, 0.3);
  return { il, set };
}
const rng = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(7);

// what mesh k shows, by instance id: { id: [matrix elements, colour] }
function shown(il, m) {
  const out = new Map(), mat = m.instanceMatrix.array, col = m.instanceColor.array, ids = il.ids[m === il.near ? 0 : 1];
  for (let s = 0; s < m.count; s++) out.set(ids[s], [Array.from(mat.subarray(s * 16, s * 16 + 16)), Array.from(col.subarray(s * 3, s * 3 + 3))]);
  return out;
}

describe('InstancedLod packing', () => {
  it('a fresh set draws every instance once: near holds all n, far none, and a ray returns only near hits with true ids', () => {
    const { il } = build();
    expect(il.near.count).toBe(N); expect(il.far.count).toBe(0); expect(il.near.count + il.far.count).toBe(N);
    for (const i of [0, 5, 30]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(i * 3, 0, 10), new THREE.Vector3(0, 0, -1));
      const a = [], b = []; il.near.raycast(ray, a); il.far.raycast(ray, b);
      expect(b.length).toBe(0); expect(a.length).toBeGreaterThan(0); expect(a[0].instanceId).toBe(i);
    }
  });
  it('near.count + far.count === n and every instance is in exactly one mesh with its true matrix and colour', () => {
    const { il } = build();
    for (let round = 0; round < 30; round++) {
      const lods = new Uint8Array(N); for (let i = 0; i < N; i++) lods[i] = rng() < 0.4 ? 1 : 0;
      il.apply(lods);
      expect(il.near.count + il.far.count).toBe(N);
      const a = shown(il, il.near), b = shown(il, il.far), seen = new Set();
      for (let i = 0; i < N; i++) {
        const owner = lods[i] ? b : a, other = lods[i] ? a : b;
        expect(owner.has(i)).toBe(true); expect(other.has(i)).toBe(false); seen.add(i);
        expect(owner.get(i)[0]).toEqual(Array.from(il.mat.subarray(i * 16, i * 16 + 16)));
        const c = new THREE.Color(new THREE.Color(i / N, 0.5, 0.25).getHex()).toArray();
        owner.get(i)[1].forEach((v, k) => expect(v).toBeCloseTo(c[k], 5));
      }
      expect(seen.size).toBe(N);
    }
  });
  it('getMatrixAt gives true matrices, and setMatrixAt/setColorAt write to the owner slot', () => {
    const { il, set } = build();
    const lods = new Uint8Array(N); for (let i = 0; i < N; i += 2) lods[i] = 1;
    il.apply(lods);
    const m = new THREE.Matrix4();
    for (const i of [0, 1, 7, 38]) { il.far.getMatrixAt(i, m); expect(m.elements[12]).toBeCloseTo(i * 3, 5); il.near.getMatrixAt(i, m); expect(m.elements[12]).toBeCloseTo(i * 3, 5); }
    set.set(5, 99, 1, 2, 1); set.set(6, -5, 0, 0, 1); set.color(6, 0x00ff00);
    il.apply(new Uint8Array(N));   // all near
    il.near.getMatrixAt(5, m); expect(m.elements[12]).toBe(99);
    const a = shown(il, il.near); expect(a.get(5)[0][12]).toBe(99); expect(a.get(6)[0][12]).toBe(-5); expect(a.get(6)[1][1]).toBeCloseTo(1, 5);
  });
  it('a ray hit returns the true instance id', () => {
    const { il } = build();
    const lods = new Uint8Array(N); for (let i = 0; i < N; i++) lods[i] = i % 3 === 0 ? 1 : 0;
    il.apply(lods);
    for (const i of [1, 3, 14, 30]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(i * 3, 0, 10), new THREE.Vector3(0, 0, -1));
      const hits = []; (lods[i] ? il.far : il.near).raycast(ray, hits);
      expect(hits.length).toBeGreaterThan(0); expect(hits[0].instanceId).toBe(i);
      const miss = []; (lods[i] ? il.near : il.far).raycast(ray, miss); expect(miss.length).toBe(0);
    }
  });
  it('apply touches only the changed instances', () => {
    const { il } = build();
    il.apply(new Uint8Array(N));
    const before = il.near.instanceMatrix.array.slice(), lods = new Uint8Array(N); lods[N - 1] = 1;
    il.apply(lods);
    const after = il.near.instanceMatrix.array;
    let diff = 0; for (let k = 0; k < after.length; k++) if (after[k] !== before[k]) diff++;
    expect(diff).toBeLessThanOrEqual(16);   // the last slot only (the removed one is last: nothing moves)
    expect(il.near.count).toBe(N - 1); expect(il.far.count).toBe(1);
    const mid = il.near.instanceMatrix.array.slice(); lods[3] = 1; il.apply(lods);
    let d2 = 0; for (let k = 0; k < mid.length; k++) if (il.near.instanceMatrix.array[k] !== mid[k]) d2++;
    expect(d2).toBeLessThanOrEqual(16);     // one swap-remove: one slot rewritten
  });
  it('colours read back from each mesh\'s own instanceColor array at the packed slot, for instances that moved near to far and back, and for colours set after the moves', () => {
    const { il, set } = build();
    for (let round = 0; round < 20; round++) {
      const lods = new Uint8Array(N); for (let i = 0; i < N; i++) lods[i] = rng() < 0.5 ? 1 : 0;
      il.apply(lods);
      if (round % 4 === 3) for (let i = 0; i < N; i += 3) set.color(i, new THREE.Color(rng(), rng(), rng()).getHex());   // recoloured while split between the meshes
      for (const [k, m] of [[0, il.near], [1, il.far]]) {
        expect(m.instanceColor).toBeTruthy();
        for (let s = 0; s < m.count; s++) {
          const id = il.ids[k][s];
          for (let c = 0; c < 3; c++) expect(m.instanceColor.array[s * 3 + c]).toBeCloseTo(il.col[id * 3 + c], 6);
        }
      }
    }
    // a set that had no colours at all when it was wrapped: the first setColorAt makes both colour buffers
    const lo = new THREE.BoxGeometry(1, 1, 1), hi = new THREE.SphereGeometry(0.5, 8, 6); lo.computeBoundingSphere(); hi.computeBoundingSphere();
    const plain = new InstSet(lo, new THREE.MeshBasicMaterial(), 6, 100); for (let i = 0; i < 6; i++) plain.set(i, i, 0, 0, 1);
    const p = new InstancedLod(plain, { lo, hi }, 0.3); p.apply(new Uint8Array([1, 0, 1, 0, 1, 0]));
    plain.color(2, 0xff0000); plain.color(3, 0x0000ff);
    expect(p.far.instanceColor.array[p.slot[2] * 3]).toBe(1); expect(p.near.instanceColor.array[p.slot[3] * 3 + 2]).toBe(1);
  });
});
