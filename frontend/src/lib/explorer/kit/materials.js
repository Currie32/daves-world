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

// A fine grain in the colour of a surface (value noise of the surface's own position, so it stays put as the camera moves): the matrix of a
// mitochondrion is dense with enzymes and reads as a finely granular fill, not a flat colour. `freq` is grains per unit of the geometry's own
// coordinates, `amount` the brightness swing (0.07 = 7 %). Parent and child pass the same physical size (the child's unit is 100 times smaller).
export function grain(material, { freq = 50, amount = 0.07, offset = [0, 0, 0] } = {}) {
  // offset: added to the position before the noise is read, in the geometry's own units (the child puts the parent's origin back, so that its grain is the parent's grain)
  material.onBeforeCompile = sh => {
    sh.uniforms.uGrain = { value: new THREE.Vector2(freq, amount) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp = position + vec3(' + offset.map(v => v.toFixed(4)).join(',') + ');');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGp; uniform vec2 uGrain;
float gh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + uGrain.y * 2.0 * (gn(vGp * uGrain.x) + 0.5 * gn(vGp * uGrain.x * 2.3) - 0.75);');
  };
  material.customProgramCacheKey = () => 'grain-' + freq + '-' + amount + '-' + offset.join(',');
  return material;
}
// the matrix of a mitochondrion: a grain about 30 nm across (the geometry's unit is the µm in the parent; the child's unit is 100 times smaller), a 7 % swing
export const MATRIX_GRAIN = { freq: 1 / 0.03, amount: 0.07 };
// the outer membrane of a mitochondrion: a soft mottling about 0.2 µm across and a slow ripple, a 5 % swing, so it is not a plastic capsule (translucent, as before)
export const OUTER_GRAIN = { freq: 1 / 0.2, amount: 0.05 };
