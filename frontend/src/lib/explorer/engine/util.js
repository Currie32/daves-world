// Small helpers shared by the engine modules.
import * as THREE from 'three';

export const V3 = a => new THREE.Vector3(a[0], a[1], a[2]);
export const arr = v => [v.x, v.y, v.z];
