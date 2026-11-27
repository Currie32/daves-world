// three's Matrix4.decompose() reports a zero-scale matrix as scale (1,1,1); "hidden" must be read from the matrix itself.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { InstSet } from './kit/instances.js';
import { instWorld, instHidden, matrixHidden } from './labels.js';

describe('hidden instanced copies', () => {
  it('a hidden InstSet copy is reported hidden, a placed one visible, and instWorld agrees', () => {
    const s = new InstSet(new THREE.SphereGeometry(1, 4, 3), new THREE.MeshBasicMaterial(), 3);
    s.set(1, 2, 3, 4, 0.5); s.flush();
    expect(instHidden(s.mesh, 0)).toBe(true);
    expect(instHidden(s.mesh, 1)).toBe(false);
    const out = new THREE.Vector3();
    expect(instWorld(s.mesh, 0, out)).toBe(false);
    expect(instWorld(s.mesh, 1, out)).toBe(true);
    expect([out.x, out.y, out.z]).toEqual([2, 3, 4]);
  });
  it('documents why decompose cannot be used', () => {
    const m = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    m.decompose(v, q, sc);
    expect(sc.x).toBe(1);   // three r186: the bug this guards against
    expect(matrixHidden(m)).toBe(true);
    expect(matrixHidden(new THREE.Matrix4().makeScale(1e-3, 1e-3, 1e-3))).toBe(false);
  });
});
