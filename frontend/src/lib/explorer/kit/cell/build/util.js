// Helpers the cell's build modules share. Moved unchanged from places/neuronCell.js (k4). `makeScratch` is called once per build (no
// module-level state): `put` writes one instance's matrix through the scratch matrix, quaternions and vectors it returns.
import * as THREE from 'three';
import { phys } from '../../materials.js';

export const BIG = 120;
export const mat = (c, o = {}) => phys(c, { r: 0.6, clip: true, ...o });
export function makeScratch() {
  const m4 = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const put = (set, i, p, dir, roll, sx, sy, sz) => {
    qa.setFromUnitVectors(UP, vp.set(dir[0], dir[1], dir[2]).normalize());
    if (roll) { qb.setFromAxisAngle(vp, roll); qa.premultiply(qb); }
    vs.set(sx, sy, sz); m4.compose(vp.set(p[0], p[1], p[2]), qa, vs); set.mesh.setMatrixAt(i, m4);
  };
  return { m4, qa, qb, vp, vs, UP, put };
}
