import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

// BodyParts3D models: millimetres, +X = subject's left, −Y = anterior, +Z = up.
// A "frame" maps a region of that space (centre + size in mm) to scene units
// with Y up and the subject facing the camera (+Z).

export function useAnatomy(url) {
  // meshopt-compressed, quantized GLB (see scratch build scripts)
  const { nodes } = useGLTF(url, false, true);
  return useMemo(() => {
    const parts = {};
    for (const n of Object.values(nodes)) {
      if (!n.isMesh) continue;
      n.updateMatrix();
      const box = n.geometry.boundingBox || (n.geometry.computeBoundingBox(), n.geometry.boundingBox);
      parts[n.name] = { node: n, box: box.clone().applyMatrix4(n.matrix) };
    }
    return parts;
  }, [nodes]);
}

export function makeFrame(center, sizeMm, units = 10) {
  const s = units / sizeMm;
  const [cx, cy, cz] = center;
  return {
    scale: s,
    // bp (mm) → scene
    toScene: ([x, y, z]) => [(x - cx) * s, (z - cz) * s, (cy - y) * s],
    groupProps: { scale: s, position: [-cx * s, -cz * s, cy * s] },
  };
}

// Centre (or a chosen face) of a part's bounding box, in BodyParts3D mm.
export function partPoint(part, where = 'center') {
  const c = part.box.getCenter(new THREE.Vector3());
  if (where === 'top') c.z = part.box.max.z;
  if (where === 'bottom') c.z = part.box.min.z;
  if (where === 'front') c.y = part.box.min.y;
  return c.toArray();
}

// A point on the subject's left copy of a bilateral (L+R merged) part.
export function lateral(part, inset = 12) {
  const c = partPoint(part);
  c[0] = part.box.max.x - inset;
  return c;
}
