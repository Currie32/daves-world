// Materials shared by the builders. Nothing here touches the DOM.
import * as THREE from 'three';

// The cut-away plane: everything with z > 0 is removed from membranes, so the inside shows.
// (Clipping planes are in world space; place roots are never moved, so local == world.)
export const CUT_PLANES = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];

// Physical material with a soft sheen. o: r (roughness), cc (clearcoat), sh (sheen), op (opacity),
// side, clip (use the cut-away), em / ei (emissive colour / intensity), metal.
// Clearcoat and sheen each add a whole extra lighting pass per pixel, so they are only switched on
// when asked for strongly (cc / sh >= 0.45); the faint defaults were invisible at normal zoom.
export function phys(color, o = {}) {
  const op = o.op ?? 1;
  const cc = (o.cc ?? 0) >= 0.45 ? o.cc : 0, sh = (o.sh ?? 0) >= 0.45 ? o.sh : 0;
  if (!cc && !sh) return new THREE.MeshStandardMaterial({
    color, roughness: o.r ?? 0.5, metalness: o.metal ?? 0,
    transparent: op < 1, opacity: op, depthWrite: o.depthWrite ?? op >= 1, side: o.side ?? THREE.FrontSide,
    clippingPlanes: o.clip ? CUT_PLANES : null, emissive: o.em ?? 0x000000, emissiveIntensity: o.ei ?? 0,
  });
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: o.r ?? 0.5,
    metalness: o.metal ?? 0,
    clearcoat: cc,
    clearcoatRoughness: 0.4,
    sheen: sh,
    sheenColor: new THREE.Color(0xffffff),
    transparent: op < 1,
    opacity: op,
    depthWrite: o.depthWrite ?? op >= 1,
    side: o.side ?? THREE.FrontSide,
    clippingPlanes: o.clip ? CUT_PLANES : null,
    emissive: o.em ?? 0x000000,
    emissiveIntensity: o.ei ?? 0,
  });
}

// Cheaper standard material for many small things (ions, dots)
export function std(color, o = {}) {
  const op = o.op ?? 1;
  return new THREE.MeshStandardMaterial({
    color,
    roughness: o.r ?? 0.35,
    metalness: o.metal ?? 0,
    transparent: op < 1,
    opacity: op,
    depthWrite: op >= 1,
    side: o.side ?? THREE.FrontSide,
    clippingPlanes: o.clip ? CUT_PLANES : null,
    emissive: o.em ?? 0x000000,
    emissiveIntensity: o.ei ?? 0,
  });
}

// Emissive glow is "base + tint": places set the BASE with setEmissive (so it can animate),
// and the engine mixes hover/selection/step tints on top of it every frame.
export function setEmissive(mat, hex, intensity) {
  mat.userData._bk = { em: new THREE.Color(hex), ei: intensity };
}
export function baseEmissive(mat) {
  if (!mat.userData._bk) mat.userData._bk = { em: mat.emissive ? mat.emissive.clone() : new THREE.Color(0), ei: mat.emissiveIntensity ?? 0 };
  return mat.userData._bk;
}
