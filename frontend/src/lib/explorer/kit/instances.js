// A thin wrapper around InstancedMesh: set one instance's position, scale and rotation,
// then flush once per frame. Instances scaled to 0 are hidden (and cannot be picked).
import * as THREE from 'three';

const D = new THREE.Object3D();
const C = new THREE.Color();

export class InstSet {
  constructor(geo, mat, count, bounds = 14) {
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // picking uses this sphere; instances move, so make it generous
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), bounds);
    this.count = count;
    for (let i = 0; i < count; i++) this.hide(i);
    this.flush();
  }
  set(i, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    D.position.set(x, y, z);
    D.rotation.set(rx, ry, rz);
    D.scale.set(sx, sy, sz);
    D.updateMatrix();
    this.mesh.setMatrixAt(i, D.matrix);
  }
  // orient the local +y axis along direction (dx, dy, dz)
  setDir(i, x, y, z, dx, dy, dz, sx = 1, sy = sx, sz = sx) {
    D.position.set(x, y, z);
    D.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    D.scale.set(sx, sy, sz);
    D.updateMatrix();
    this.mesh.setMatrixAt(i, D.matrix);
    D.quaternion.identity();
  }
  hide(i) { this.set(i, 0, 0, 0, 0); }
  color(i, hex) { this.mesh.setColorAt(i, C.set(hex)); }
  colorLerp(i, a, b, u) { this.mesh.setColorAt(i, C.set(a).lerp(new THREE.Color(b), u)); }
  flush() {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
