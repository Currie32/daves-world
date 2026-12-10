// Per-instance level of detail for sets of instanced meshes (moved out of proteins.js in step 2e2 so that a level runtime can use it without
// importing the blob generator that proteins.js needs for its shapes; proteins.js still exports it).
import * as THREE from 'three';
import { switchDistance, ERROR_PX } from './lod.js';

// Per-instance level of detail for one InstSet (plans/complete-detail/3b-synapse-lod.md). The set's own mesh becomes the far mesh (low
// geometry) and `near` (high geometry, same material) is a second mesh the caller attaches beside it (`attach(parts)`: next to the far mesh
// in the scene and last in each part that holds it, so mesh indices that pins use do not move), so a click on either gives the same part
// and the same instance id. The caller keeps writing through the InstSet exactly as before (set/setDir/color/flush): each write goes to a shadow copy
// and to whichever mesh currently owns that instance (each mesh holds only its own instances, packed, with `count` set to that number), so every instance is drawn once and counted once.
// `group(name)` is a detail.js group: the pixel rule (`switchDistance`) with the high form's feature size decides, instance by instance,
// from the real camera; `apply` moves only the instances that changed (hysteresis comes from lodFor). The dither band is skipped here:
// at 1 px the switch is invisible, and the two forms are the same shape.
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
    // Packed: each mesh keeps the instances it draws at the front of its buffers and sets `count` to how many, so a mesh neither runs
    // its vertex shader for nor counts the instances it does not show. ids[k][s] = the instance in slot s of mesh k (0 = near, 1 = far),
    // slot[i] = the slot of instance i in its owning mesh.
    this.meshes = [near, far];
    this.ids = [new Int32Array(n), new Int32Array(n)]; this.slot = new Int32Array(n);
    this.owned = [0, 0];
    this.col = far.instanceColor ? Float32Array.from(far.instanceColor.array) : null;   // shadow colours (3 per instance)
    for (const m of this.meshes) {
      if (this.col && !m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      if (m.instanceColor) m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    for (let i = 0; i < n; i++) this._add(i);
    far.count = this.owned[1];                                // the far mesh starts empty (every instance is on the near form), not drawing all n a second time
    near.userData.lodIds = this.ids[0]; far.userData.lodIds = this.ids[1];   // slot -> instance id (first `count` entries)
    far.userData.lodCount = near.userData.lodCount = n;       // the instance count, for code that loops over instances (mesh.count is the drawn number)
    far.setMatrixAt = (i, m) => { m.toArray(this.mat, i * 16); this._write(i); };
    far.setColorAt = (i, c) => {
      if (!this.col) { this.col = new Float32Array(n * 3); this.col.fill(1); }
      for (const mm of this.meshes) if (!mm.instanceColor) { mm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); mm.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      c.toArray(this.col, i * 3); this._writeColor(i);
    };
    // Everything that asks "where is instance i?" (labels, camera framing, anchors) gets its true matrix by instance id from either mesh,
    // so those keep working as if there were one mesh. A ray test (picking) reads the matrices as drawn (slots), then each hit's
    // instanceId is turned back into the true id; both meshes belong to the same part, so either hit names the same protein.
    this.meshes.forEach((m, k) => {
      const drawnAt = m.getMatrixAt.bind(m), rc = THREE.InstancedMesh.prototype.raycast, self = this;
      let picking = false;
      m.getMatrixAt = (i, out) => (picking ? drawnAt(i, out) : out.fromArray(this.mat, i * 16));
      m.raycast = function (r, h) {
        const from = h.length; picking = true;
        try { rc.call(this, r, h); } finally { picking = false; }
        for (let j = from; j < h.length; j++) if (h[j].instanceId !== undefined) h[j].instanceId = self.ids[k][h[j].instanceId];
      };
    });
    const flush = () => {
      this._dirty();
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
  // instance i joins the mesh its level names (the last slot there)
  _add(i) {
    const k = this.lods[i] === 0 ? 0 : 1, m = this.meshes[k], s = this.owned[k]++;
    this.ids[k][s] = i; this.slot[i] = s; m.count = this.owned[k];
    this._write(i);
    if (this.col) this._writeColor(i);
  }
  // instance i leaves mesh k: the last owned instance moves into its slot
  _remove(i, k) {
    const m = this.meshes[k], s = this.slot[i], last = --this.owned[k], j = this.ids[k][last];
    if (j !== i) {
      this.ids[k][s] = j; this.slot[j] = s;
      m.instanceMatrix.array.copyWithin(s * 16, last * 16, last * 16 + 16);
      if (this.col) m.instanceColor.array.copyWithin(s * 3, last * 3, last * 3 + 3);
    }
    m.count = last;
  }
  _write(i) { this.meshes[this.lods[i] === 0 ? 0 : 1].instanceMatrix.array.set(this.mat.subarray(i * 16, i * 16 + 16), this.slot[i] * 16); this._dirty(); }
  _writeColor(i) { this.meshes[this.lods[i] === 0 ? 0 : 1].instanceColor.array.set(this.col.subarray(i * 3, i * 3 + 3), this.slot[i] * 3); this._dirty(); }
  _dirty() { this.far.instanceMatrix.needsUpdate = this.near.instanceMatrix.needsUpdate = true; for (const m of this.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  // move the instances whose level changed to the other mesh
  apply(lods) {
    let changed = false;
    for (let i = 0; i < this.n; i++) {
      const l = lods[i] ? 1 : 0;
      if (l !== this.lods[i]) { this._remove(i, this.lods[i] === 0 ? 0 : 1); this.lods[i] = l; this._add(i); changed = true; }
    }
    if (changed) this._dirty();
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
