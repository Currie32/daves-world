// Per-instance level of detail for sets of instanced meshes (moved out of proteins.js in step 2e2 so that a level runtime can use it without
// importing the blob generator that proteins.js needs for its shapes; proteins.js still exports it).
import * as THREE from 'three';
import { switchDistance, ERROR_PX } from './lod.js';

// Per-instance level of detail for one InstSet (plans/complete-detail/3b-synapse-lod.md). The set's own mesh becomes the far mesh (low
// geometry) and `near` (high geometry, same material) is a second mesh the caller attaches beside it (`attach(parts)`: next to the far mesh
// in the scene and last in each part that holds it, so mesh indices that pins use do not move), so a click on either gives the same part
// and the same instance id. The caller keeps writing through the InstSet exactly as before (set/setDir/color/flush): each write goes to a shadow copy
// and to whichever mesh currently owns that instance; the other mesh gets a hidden (zero) matrix, so every instance is drawn once.
// `group(name)` is a detail.js group: the pixel rule (`switchDistance`) with the high form's feature size decides, instance by instance,
// from the real camera; `apply` moves only the instances that changed (hysteresis comes from lodFor). The dither band is skipped here:
// at 1 px the switch is invisible, and the two forms are the same shape.
const HIDDEN = new Float32Array(16); HIDDEN[15] = 1;
export class InstancedLod {
  // set: an InstSet built on geos.lo; geos: { lo, hi }; feature: scene units (high-detail feature size, nm times scale)
  constructor(set, geos, feature) {
    const far = set.mesh, n = far.count;
    this.far = far; this.geos = geos; this.feature = feature; this.n = n;
    const near = new THREE.InstancedMesh(geos.hi, far.material, n);
    near.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    near.frustumCulled = false; near.boundingSphere = far.boundingSphere;
    this.near = near;
    this.mat = Float32Array.from(far.instanceMatrix.array);   // the true matrices, whichever mesh draws them
    this.lods = new Uint8Array(n);                            // 0 = drawn by the near (high) mesh, 1 = by the far (low) mesh
    for (let i = 0; i < n; i++) this._route(i);
    const setColor = far.setColorAt.bind(far);
    far.setMatrixAt = (i, m) => { m.toArray(this.mat, i * 16); this._route(i); };
    far.setColorAt = (i, c) => { setColor(i, c); near.setColorAt(i, c); };
    // Everything that asks "where is instance i?" (labels, camera framing, anchors) gets its true matrix from either mesh, so those
    // keep working as if there were one mesh. Only a ray test (picking) reads the matrices as drawn, so a click hits the form
    // that is on screen; both meshes belong to the same part, so either hit names the same protein.
    for (const m of [far, near]) {
      const drawnAt = m.getMatrixAt.bind(m), rc = THREE.InstancedMesh.prototype.raycast;
      let picking = false;
      m.getMatrixAt = (i, out) => (picking ? drawnAt(i, out) : out.fromArray(this.mat, i * 16));
      m.raycast = function (r, h) { picking = true; try { rc.call(this, r, h); } finally { picking = false; } };
    }
    const flush = () => {
      far.instanceMatrix.needsUpdate = near.instanceMatrix.needsUpdate = true;
      if (far.instanceColor) far.instanceColor.needsUpdate = true;
      if (near.instanceColor) near.instanceColor.needsUpdate = true;
    };
    set.flush = flush; flush();
    far.userData.altGeometries = [geos.lo, geos.hi];
    this.radius = geos.hi.boundingSphere.radius;
    this.tris = [Math.round((geos.hi.index ? geos.hi.index.count : geos.hi.attributes.position.count) / 3), Math.round((geos.lo.index ? geos.lo.index.count : geos.lo.attributes.position.count) / 3)];
  }
  // put the near mesh in the scene beside the far one and into every part that lists the far mesh (appended: existing mesh indices stay)
  attach(parts) {
    const { far, near } = this;
    near.position.copy(far.position); near.quaternion.copy(far.quaternion); near.scale.copy(far.scale);
    far.parent.add(near);
    for (const p of parts) if (p.objects.includes(far)) p.objects.push(near);
  }
  _route(i) {
    const own = this.lods[i] === 0 ? this.near : this.far, other = own === this.near ? this.far : this.near;
    own.instanceMatrix.array.set(this.mat.subarray(i * 16, i * 16 + 16), i * 16);
    other.instanceMatrix.array.set(HIDDEN, i * 16);
  }
  // move the instances whose level changed to the other mesh
  apply(lods) {
    let changed = false;
    for (let i = 0; i < this.n; i++) if (lods[i] !== this.lods[i]) { this.lods[i] = lods[i] ? 1 : 0; this._route(i); changed = true; }
    if (changed) this.far.instanceMatrix.needsUpdate = this.near.instanceMatrix.needsUpdate = true;
  }
  // the detail.js group (register it with the place's built object as owner)
  group(name) {
    return {
      name, count: this.n, radius: this.radius, featureSize: this.feature, triangles: this.tris,
      position: (i, out) => { out.x = this.mat[i * 16 + 12]; out.y = this.mat[i * 16 + 13]; out.z = this.mat[i * 16 + 14]; },
      thresholds: (fov, viewPx) => [switchDistance(this.feature, ERROR_PX, fov, viewPx)],
      apply: lods => this.apply(lods),
    };
  }
}
