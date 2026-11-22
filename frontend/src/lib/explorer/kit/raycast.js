// Fast ray tests. Picking and the label checks (a label's ring must sit on geometry that is drawn and visible) cast many
// rays per frame; three.js tests every triangle of every mesh, which froze the page for seconds on big places. Here a
// mesh with many triangles is tested through a bounding-volume tree (three-mesh-bvh, MIT), built the first time a ray
// reaches it and refitted when its vertices move (e.g. the AMPA receptor's moving parts). Results are the same hits.
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

const MIN_TRIS = 256;   // below this a plain triangle loop is as fast as the tree
const plainRaycast = THREE.Mesh.prototype.raycast;
const _sphere = new THREE.Sphere();
let installed = false;

export function installFastRaycast() {
  if (installed) return;
  installed = true;
  THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
  THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
  THREE.Mesh.prototype.raycast = function (raycaster, hits) {
    const g = this.geometry, pos = g && g.attributes.position;
    if (!pos || this.isSkinnedMesh || this.morphTargetInfluences || pos.isInterleavedBufferAttribute) return plainRaycast.call(this, raycaster, hits);
    if ((g.index ? g.index.count : pos.count) / 3 < MIN_TRIS) return plainRaycast.call(this, raycaster, hits);
    // the tree skips three's bounding-sphere test, which is what makes instanced copies cheap to miss
    if (g.boundingSphere === null) g.computeBoundingSphere();
    _sphere.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(_sphere)) return;
    if (!g.boundsTree) { g.computeBoundsTree({ indirect: true }); g.userData.bvhVersion = pos.version; }   // indirect: leaves the geometry's index untouched
    else if (g.userData.bvhVersion !== pos.version) { g.boundsTree.refit(); g.userData.bvhVersion = pos.version; }
    acceleratedRaycast.call(this, raycaster, hits);
  };
}
