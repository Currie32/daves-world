// The audit counts what is drawn after the detail pass: one form of a two-form set, not both (plans/v1/w6-audit-drawn-form.md).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createDetail } from '../src/lib/explorer/engine/detail.js';
import { InstancedLod } from '../src/lib/explorer/kit/instancedLod.js';
import { totals, settle, trisOf } from './explorer-detail-count.js';

function build(n) {
  const lo = new THREE.BoxGeometry(1, 1, 1);                 // 12 triangles
  const hi = new THREE.SphereGeometry(1, 16, 12);            // 352 triangles
  hi.computeBoundingSphere();
  const mesh = new THREE.InstancedMesh(lo, new THREE.MeshBasicMaterial(), n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m.makeTranslation(i * 5000, 0, 0));
  const root = new THREE.Group(); root.add(mesh);
  const lod = new InstancedLod({ mesh, flush() {} }, { lo, hi }, 1);
  lod.attach([]);
  const built = { root, update() {}, view() {} };
  const detail = createDetail();
  detail.register(lod.group('test'), built);
  return { built, detail, lo, hi, lod };
}

describe('detail audit counts the drawn form', () => {
  it('counts one form per instance after the pass, both before it', () => {
    const n = 10, { built, detail, lo, hi } = build(n);
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1e6);
    cam.position.set(0, 0, 4); cam.updateMatrixWorld();   // the first copy is close (high form), the others are far (low form)
    const ctx = { fov: 50, viewPx: 900 };
    const before = totals(built.root, null, false);
    // before the pass every instance sits in the high mesh, and the far mesh still carries its construction count: both forms are counted
    expect(before.tris).toBeGreaterThanOrEqual(n * trisOf(hi));
    settle(detail, built, cam, ctx);
    const after = totals(built.root, null, true);
    const g = detail.stats().groups[0].perLod;
    expect(g[0] + g[1]).toBe(n);
    expect(g[0]).toBeGreaterThan(0); expect(g[1]).toBeGreaterThan(0);
    expect(after.instances).toBe(n);                                   // each instance counted once, not twice
    expect(after.tris).toBe(g[0] * trisOf(hi) + g[1] * trisOf(lo));    // one form each
  });
  it('does not count instances with scale 0', () => {
    const { built, lod } = build(4);
    const far = lod.far, m = new THREE.Matrix4().makeScale(0, 0, 0);
    far.setMatrixAt(2, m); lod.apply(new Uint8Array(4).fill(1));
    expect(totals(built.root, null, true).instances).toBe(3);
  });
});
