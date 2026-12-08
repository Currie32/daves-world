// Sphere impostors: many spheres (atoms, beads) drawn as ONE camera-facing quad each (2 triangles), with a fragment shader that
// ray-casts the exact sphere and writes its true depth. A sphere drawn this way is exact at any size, so it counts as full detail
// (plans/PLAN-complete-detail.md, S3), at 1/54 of the triangles of the low-detail SphereGeometry and 1/126 of the high one.
//
// How it matches a real sphere with `std` (kit/materials.js): the material IS a MeshStandardMaterial (same roughness 0.35, same
// lights, environment, tone mapping, colour space and fog code); only three things are replaced in its shader:
//   vertex:   the quad is placed facing the camera, sized to cover the sphere's silhouette exactly (see quadHalfSize);
//   fragment: the sphere is ray-cast; a miss is discarded; the normal and the view position used by the lights are those of the hit;
//             gl_FragDepth is the depth of the hit point (logarithmic-depth form too, if a renderer ever turns that on);
//             fog uses the depth of the hit point.
// Per sphere: position, radius (InstancedMesh matrix), colour (instanceColor), ambient occlusion (attribute aAo, 1 = open, 0 = dark).
// Limits: perspective cameras only; no clipping planes (the cut-away); a camera inside a sphere sees nothing of it.
import * as THREE from 'three';

export const TRIANGLES_PER_SPHERE = 2;

// Half the side of the quad (in the sphere's own length unit) that covers a sphere of radius r seen from distance d (camera to centre).
// The quad stands perpendicular to the line to the centre, through the centre. Every ray that hits the sphere lies inside the cone
// whose half angle a has sin a = r / d, and the cone cuts that plane in a circle of radius d tan a = r d / sqrt(d^2 - r^2): the quad
// is that circle's bounding square. MARGIN adds a little, so rasterisation rounding never clips the edge. Inside the sphere: 0.
export const QUAD_MARGIN = 1.01;
export function quadHalfSize(r, d) {
  if (!(d > r)) return 0;
  return QUAD_MARGIN * r * d / Math.sqrt(d * d - r * r);
}

function makeGeometry(count) {
  // one quad: 4 corners (-1..1), 2 triangles; the instance matrix and attributes do the rest
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aAo', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1));
  return g;
}

const VERT_PARS = `
varying vec3 vImpP; varying vec3 vImpC; varying float vImpR;
attribute float aAo; varying float vAo;
`;
// replaces <project_vertex>: places the quad and sets gl_Position / mvPosition
const VERT_PROJECT = `
vec3 impC = (modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
float impR = length(instanceMatrix[0].xyz) * length(modelViewMatrix[0].xyz);
float impD = length(impC);
float impH = impD > impR ? ${QUAD_MARGIN.toFixed(4)} * impR * impD / sqrt(impD * impD - impR * impR) : 0.0;
vec3 impF = impC / impD;
vec3 impUp = abs(impF.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
vec3 impRt = normalize(cross(impF, impUp));
vec3 impUv = cross(impRt, impF);
vec3 impCorner = impC + (impRt * position.x + impUv * position.y) * impH;
vec4 mvPosition = vec4(impCorner, 1.0);
gl_Position = projectionMatrix * mvPosition;
vImpP = impCorner; vImpC = impC; vImpR = impR; vAo = aAo;
`;
const FRAG_PARS = `
varying vec3 vImpP; varying vec3 vImpC; varying float vImpR; varying float vAo;
uniform mat4 projectionMatrix;
vec3 impVP; float impFD;
#define vViewPosition impVP
`;
// first thing in main(): the ray-sphere hit (the ray starts at the camera, the origin of view space)
const FRAG_MAIN = `
vec3 impDir = normalize(vImpP);
float impB = dot(impDir, vImpC);
float impDisc = impB * impB - (dot(vImpC, vImpC) - vImpR * vImpR);
if (impDisc < 0.0) discard;
float impT = impB - sqrt(impDisc);
if (impT <= 0.0) discard;
vec3 impHit = impDir * impT;
vec3 impN = normalize(impHit - vImpC);
impVP = -impHit;
impFD = impT * impDir.z * -1.0;
vec4 impClip = projectionMatrix * vec4(impHit, 1.0);
`;
const FRAG_NORMAL = `
float faceDirection = 1.0;
vec3 normal = impN;
vec3 nonPerturbedNormal = normal;
`;
const FRAG_DEPTH = `
#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
gl_FragDepth = log2(1.0 + impClip.w) * logDepthBufFC * 0.5;
#else
gl_FragDepth = (impClip.z / impClip.w) * 0.5 + 0.5;
#endif
`;
// the ambient occlusion darkens the light that comes from everywhere (indirect), and half as much the direct light
const FRAG_AO = `
reflectedLight.indirectDiffuse *= vAo;
reflectedLight.indirectSpecular *= vAo;
reflectedLight.directDiffuse *= mix(1.0, vAo, 0.5);
`;
const FRAG_FOG = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * impFD * impFD );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, impFD );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;

// o: r (roughness, as std), metal, em / ei (emissive), op not supported (opaque only: the depth write needs it)
export function impostorMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: o.r ?? 0.35, metalness: o.metal ?? 0, side: THREE.DoubleSide,
    emissive: o.em ?? 0x000000, emissiveIntensity: o.ei ?? 0,
  });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', VERT_PARS + 'void main() {').replace('#include <project_vertex>', VERT_PROJECT);
    sh.fragmentShader = sh.fragmentShader
      .replace('varying vec3 vViewPosition;', FRAG_PARS)
      .replace('void main() {', 'void main() {' + FRAG_MAIN)
      .replace('#include <logdepthbuf_fragment>', FRAG_DEPTH)
      .replace('#include <normal_fragment_begin>', FRAG_NORMAL)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>' + FRAG_AO)
      .replace('#include <fog_fragment>', FRAG_FOG);
  };
  m.customProgramCacheKey = () => 'impostor-sphere';
  return m;
}

// positions: Float32Array (x, y, z per sphere); radii: Float32Array or one number; colors: array of hex / THREE.Color, or one hex
// (read like std(color): sRGB hex); ao: Float32Array or one number (1 = open, 0 = fully occluded), optional.
// Returns { mesh, material, count, triangles, positions, radii, setSphere, setColor, update, dispose }. Change positions / radii in
// place (or with setSphere), then call update() once.
export function createImpostorSpheres({ count, positions, radii, colors, ao, material, roughness, metal } = {}) {
  const geometry = makeGeometry(count);
  const mat = material || impostorMaterial({ r: roughness, metal });
  const mesh = new THREE.InstancedMesh(geometry, mat, Math.max(1, count));
  mesh.count = count;
  mesh.frustumCulled = false;   // the quad is placed in the shader; its own bounds mean nothing
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pos = positions instanceof Float32Array ? positions : new Float32Array(positions || count * 3);
  const rad = new Float32Array(count);
  for (let i = 0; i < count; i++) rad[i] = typeof radii === 'number' ? radii : radii[i];
  const C = new THREE.Color(), M = new THREE.Matrix4();
  const out = {
    mesh, material: mat, count, triangles: count * TRIANGLES_PER_SPHERE, positions: pos, radii: rad,
    setSphere(i, x, y, z, r) { pos[3 * i] = x; pos[3 * i + 1] = y; pos[3 * i + 2] = z; if (r !== undefined) rad[i] = r; },
    setColor(i, c) { mesh.setColorAt(i, C.set(c)); if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; },
    update() {
      for (let i = 0; i < count; i++) {
        const r = rad[i];
        M.makeScale(r, r, r).setPosition(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
        mesh.setMatrixAt(i, M);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geometry.dispose(); if (!material) mat.dispose(); mesh.dispose?.(); },
  };
  for (let i = 0; i < count; i++) {
    const c = Array.isArray(colors) ? colors[i] : (colors ?? 0xffffff);
    mesh.setColorAt(i, C.set(c));
  }
  if (!mesh.instanceColor) mesh.setColorAt(0, C.set(0xffffff));
  const aoAttr = geometry.getAttribute('aAo');
  for (let i = 0; i < count; i++) aoAttr.array[i] = typeof ao === 'number' ? ao : (ao ? ao[i] : 1);
  out.update();

  // picking: the engine casts rays at mesh.raycast. The default tests the quad at the origin; this tests the real spheres
  // (exact ray-sphere, the same test the shader makes). The hit carries instanceId, as InstancedMesh hits do.
  const inv = new THREE.Matrix4(), ray = new THREE.Ray(), P = new THREE.Vector3(), L = new THREE.Vector3();
  mesh.raycast = function (raycaster, hits) {
    this.updateWorldMatrix(true, false);
    inv.copy(this.matrixWorld).invert();
    ray.copy(raycaster.ray).applyMatrix4(inv);   // direction stays unit length
    const s = this.matrixWorld.getMaxScaleOnAxis();
    for (let i = 0; i < count; i++) {
      const r = rad[i];
      if (r <= 0) continue;
      L.set(pos[3 * i] - ray.origin.x, pos[3 * i + 1] - ray.origin.y, pos[3 * i + 2] - ray.origin.z);
      const b = L.dot(ray.direction), disc = b * b - (L.lengthSq() - r * r);
      if (disc < 0) continue;
      let t = b - Math.sqrt(disc);
      if (t < 0) t = b + Math.sqrt(disc);   // the ray starts inside this sphere: the far side
      if (t < 0) continue;
      const dist = t * s;
      if (dist < raycaster.near || dist > raycaster.far) continue;
      P.copy(ray.direction).multiplyScalar(t).add(ray.origin).applyMatrix4(this.matrixWorld);
      hits.push({ distance: dist, point: P.clone(), object: this, instanceId: i, face: null });
    }
    hits.sort((a, b2) => a.distance - b2.distance);
  };
  return out;
}
