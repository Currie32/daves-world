// kit/impostor.js without a GPU: the per-instance data, the quad that covers the sphere, the picking, and the triangle count.
// (The look against real spheres is checked in the browser: scripts/check-impostor.mjs.)
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createImpostorSpheres, quadHalfSize, QUAD_MARGIN, TRIANGLES_PER_SPHERE } from './impostor.js';

const pos = new Float32Array([0, 0, 0, 3, 0, 0, 0, 4, -2, -5, -5, -5]);
const radii = new Float32Array([0.5, 1, 0.25, 2]);
const mk = (o = {}) => createImpostorSpheres({ count: 4, positions: pos, radii, colors: [0xff0000, 0x00ff00, 0x0000ff, 0xffffff], ao: new Float32Array([1, 0.5, 0.25, 0]), ...o });

describe('instance data', () => {
  it('lays out position and radius in the instance matrix, colour and ao per instance', () => {
    const s = mk();
    const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      s.mesh.getMatrixAt(i, M); M.decompose(p, q, sc);
      expect([p.x, p.y, p.z]).toEqual([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]);
      expect(sc.x).toBeCloseTo(radii[i], 6); expect(sc.y).toBeCloseTo(radii[i], 6); expect(sc.z).toBeCloseTo(radii[i], 6);
    }
    const c = new THREE.Color();
    s.mesh.getColorAt(1, c); expect(c.getHex()).toBe(0x00ff00);
    s.mesh.getColorAt(2, c); expect(c.getHex()).toBe(0x0000ff);
    expect(Array.from(s.mesh.geometry.getAttribute('aAo').array)).toEqual([1, 0.5, 0.25, 0]);
    expect(s.mesh.count).toBe(4);
  });
  it('accepts one radius, one colour and no ao; update() follows changed positions', () => {
    const s = createImpostorSpheres({ count: 2, positions: new Float32Array(6), radii: 0.3, colors: 0xff8800 });
    expect(Array.from(s.mesh.geometry.getAttribute('aAo').array)).toEqual([1, 1]);
    s.setSphere(1, 1, 2, 3, 0.7); s.update();
    const M = new THREE.Matrix4(), p = new THREE.Vector3(); s.mesh.getMatrixAt(1, M); p.setFromMatrixPosition(M);
    expect(p.toArray()).toEqual([1, 2, 3]);
    expect(M.getMaxScaleOnAxis()).toBeCloseTo(0.7, 6);
  });
});

describe('triangles', () => {
  it('is 2 per sphere: one quad', () => {
    const s = mk();
    expect(TRIANGLES_PER_SPHERE).toBe(2);
    expect(s.triangles).toBe(8);
    expect(s.mesh.geometry.index.count / 3).toBe(2);
  });
});

describe('the quad covers the sphere', () => {
  // build the quad as the vertex shader does and check that every ray of the silhouette passes through it
  it('at a range of distances (and sizes), the quad contains the whole silhouette circle', () => {
    for (const [r, d] of [[1, 1.0001], [1, 1.5], [1, 3], [0.2, 10], [0.002, 40], [3, 1000], [1, 1e5]]) {
      const h = quadHalfSize(r, d);
      // silhouette points on the plane perpendicular to the axis at distance d: radius d tan a, a = asin(r/d)
      const need = d * Math.tan(Math.asin(r / d));
      expect(h).toBeGreaterThanOrEqual(need * 0.9999999);
      expect(h).toBeLessThanOrEqual(need * (QUAD_MARGIN + 1e-9));
    }
  });
  it('far away it is about the sphere radius; inside the sphere it is empty', () => {
    expect(quadHalfSize(1, 1e6) / 1).toBeCloseTo(QUAD_MARGIN, 3);
    expect(quadHalfSize(1, 0.5)).toBe(0);
  });
  it('a point on the sphere seen from a range of angles projects inside the quad', () => {
    const r = 0.8, d = 2.5, h = quadHalfSize(r, d);
    for (let k = 0; k < 360; k += 15) {
      const a = Math.asin(r / d), ang = k * Math.PI / 180;
      // tangent direction at the silhouette, then its intersection with the plane at distance d
      const x = d * Math.tan(a) * Math.cos(ang), y = d * Math.tan(a) * Math.sin(ang);
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(h);
    }
  });
});

describe('picking', () => {
  const ray = (o, d) => { const rc = new THREE.Raycaster(new THREE.Vector3(...o), new THREE.Vector3(...d).normalize()); return rc; };
  it('hits the right instance, nearest first, with a true distance', () => {
    const s = mk();
    let h = ray([3, 0, 10], [0, 0, -1]).intersectObject(s.mesh);
    expect(h.length).toBe(1); expect(h[0].instanceId).toBe(1); expect(h[0].distance).toBeCloseTo(9, 6); expect(h[0].point.z).toBeCloseTo(1, 6);
    h = ray([0, 0, 10], [0, 0, -1]).intersectObject(s.mesh);
    expect(h.map(x => x.instanceId)).toEqual([0]);
    h = ray([-10, 0, 0], [1, 0, 0]).intersectObject(s.mesh);   // through spheres 0 and 1 in order
    expect(h.map(x => x.instanceId)).toEqual([0, 1]);
    expect(h[0].distance).toBeCloseTo(9.5, 6);
  });
  it('misses outside the sphere (not just the quad) and respects the mesh transform', () => {
    const s = mk();
    expect(ray([0.6, 0, 10], [0, 0, -1]).intersectObject(s.mesh).length).toBe(0);   // 0.1 outside sphere 0
    s.mesh.position.set(10, 0, 0); s.mesh.scale.setScalar(2); s.mesh.updateMatrixWorld(true);
    const h = ray([16, 0, 10], [0, 0, -1]).intersectObject(s.mesh);   // sphere 1 is now at x = 16, radius 2
    expect(h.map(x => x.instanceId)).toEqual([1]);
    expect(h[0].distance).toBeCloseTo(8, 6);
  });
  it('a hidden sphere (radius 0) is not picked', () => {
    const s = mk(); s.setSphere(0, 0, 0, 0, 0); s.update();
    expect(ray([0, 0, 10], [0, 0, -1]).intersectObject(s.mesh).length).toBe(0);
  });
});
