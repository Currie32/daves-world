// Meshes for the whole-neuron place, built from the grown cell (kit/pyramidal.js): one smooth soma surface,
// merged tubes for the dendrites and the axon, and ~25,000 instanced spines with levels of detail.
//
// Material: a MeshStandardMaterial patched with three small things (so the engine's tints and fades still
// work): (1) the colour comes from the radius (thin branches paler, like thin glass; the soma deeper), from two
// palettes that switch between the "realistic" and the "stained" look; (2) a soft rim (a Fresnel term) that
// makes the membrane look translucent; (3) a minimum width on screen: a branch thinner than a screen pixel is
// drawn about one pixel wide (like the blur of a real microscope image) and a fade by dithering for the cut end of the axon.
import * as THREE from 'three';
import { sdfGeometry, tubeSd, smin } from './sdf.js';
import { smooth } from './membrane.js';
import { makeNoise3 } from './noise.js';
import { frames, DS, SOMA } from './pyramidal.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ---------- material ----------
export function makeShared() {
  return { uMinR: { value: 0 }, uRim: { value: 0.4 }, uRimColor: { value: new THREE.Color(0xfff0f8) }, uFogC: { value: new THREE.Color(0xe4ded4) }, uFogN: { value: 1e9 }, uFogR: { value: 1 }, uFogK: { value: 0.5 }, uMot: { value: 0.2 } };
}
// pal: { real: [thin, thick], stain: [thin, thick] } as hex numbers
export function cellMaterial(shared, pal, o = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: o.rough ?? 0.62, metalness: 0,
    transparent: (o.opacity ?? 1) < 1 || (o.alpha ?? 1) < 1, opacity: o.opacity ?? 1, depthWrite: true, side: o.side ?? THREE.FrontSide,
  });
  mat.userData.pal = pal; mat.userData.rough = o.rough ?? 0.62;
  mat.userData.uAlpha = { value: o.alpha ?? 1 }; mat.userData.alpha = o.alpha ?? 1; mat.userData.uMinK = { value: o.minK ?? 1 };
  mat.userData.uThin = { value: new THREE.Color(pal.real[0]) };
  mat.userData.uThick = { value: new THREE.Color(pal.real[1]) };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uMinR = shared.uMinR; sh.uniforms.uRim = shared.uRim; sh.uniforms.uRimColor = shared.uRimColor;
    sh.uniforms.uFogC = shared.uFogC; sh.uniforms.uFogN = shared.uFogN; sh.uniforms.uFogR = shared.uFogR; sh.uniforms.uFogK = shared.uFogK; sh.uniforms.uMot = shared.uMot; sh.uniforms.uMinK = mat.userData.uMinK;
    sh.uniforms.uThin = mat.userData.uThin; sh.uniforms.uThick = mat.userData.uThick; sh.uniforms.uAlpha = mat.userData.uAlpha;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aR;\nattribute float aShade;\nattribute float aFade;\nuniform float uMinR;\nuniform float uMinK;\nvarying float vShade;\nvarying float vFade;\nvarying float vAF;\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * max(0.0, uMinR * uMinK - aR); vObj = position;\nvShade = aShade; vFade = aFade; vAF = aR > 99.5 ? aR - 100.0 : 1.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }\nuniform vec3 uThin;\nuniform vec3 uThick;\nuniform float uAlpha;\nuniform float uRim;\nuniform vec3 uRimColor;\nuniform vec3 uFogC;\nuniform float uFogN;\nuniform float uFogR;\nuniform float uFogK;\nuniform float uMot;\nvarying vec3 vObj;\nvarying float vAF;\nvarying float vShade;\nvarying float vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(uThin, uThick, vShade) * (1.0 + uMot * (vnoise(vObj * 1.3) - 0.5) + uMot * 0.5 * (vnoise(vObj * 5.0 + 7.0) - 0.5));\ndiffuseColor.a *= 1.0 - (1.0 - uAlpha) * vAF;\nif (vFade < 0.999 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;')
      .replace('#include <opaque_fragment>', 'outgoingLight += uRimColor * (pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4) * uRim);\noutgoingLight = mix(outgoingLight, uFogC, clamp((length(vViewPosition) - uFogN) / uFogR, 0.0, 1.0) * uFogK);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'neuron-cell-1';
  return mat;
}
export function setLookOn(mat, look) {
  const p = mat.userData.pal; if (!p) return;
  const [a, b] = look === 'stained' ? p.stain : p.real;
  mat.userData.uThin.value.set(a); mat.userData.uThick.value.set(b);
  mat.roughness = look === 'stained' ? 0.9 : (mat.userData.rough ?? 0.62);
  mat.userData.uAlpha.value = look === 'stained' ? 1 : mat.userData.alpha;
}

// ---------- looks ----------
// The colours of every part of the neuron, shared by "A whole neuron" and "Inside a neuron" so the two cannot drift apart.
// { real: [thin, thick], stain: [thin, thick] } as hex numbers; the colour runs from the first to the second with thickness.
export const PAL = {
  soma: { real: [0xd98ab8, 0xa94f80], stain: [0x3b2614, 0x16100b] },
  apical: { real: [0xd890b9, 0xb05f8c], stain: [0x3b2614, 0x1b130d] },
  oblique: { real: [0xdf9cc3, 0xc274a1], stain: [0x4a2f18, 0x24180f] },
  tuft: { real: [0xdf9cc3, 0xc274a1], stain: [0x4a2f18, 0x24180f] },
  basal: { real: [0xdb94bc, 0xb86a97], stain: [0x45291a, 0x20150d] },
  spines: { real: [0xe3a3cb, 0xcb82ae], stain: [0x4a2f18, 0x2a1b10] },
  ais: { real: [0x8f6ce0, 0x6240c0], stain: [0x3b2614, 0x1b130d] },
  axon: { real: [0x8f78dc, 0x6c52c0], stain: [0x4a2f18, 0x24180f] },
  nucleus: { real: [0x8c80c0, 0x7468a8], stain: [0x3b2614, 0x16100b] },
};
export const LOOKS = {
  realistic: { bg: null, mot: 0.22, rim: 0.34, rimColor: 0xffe6f3, points: 0xe39ac5, fog: 0xe4ded4 },
  stained: { bg: 0xeee2c0, mot: 0.12, rim: 0.3, rimColor: 0xcf9d5a, points: 0x2a1a10, fog: 0xeee2c0 },
};

// ---------- tubes ----------
class Acc {
  constructor() { this.pos = []; this.nor = []; this.r = []; this.sh = []; this.fa = []; this.idx = []; }
  vert(x, y, z, nx, ny, nz, r, sh, fa) { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.r.push(r); this.sh.push(sh); this.fa.push(fa); return this.pos.length / 3 - 1; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aR', new THREE.Float32BufferAttribute(this.r, 1));
    g.setAttribute('aShade', new THREE.Float32BufferAttribute(this.sh, 1));
    g.setAttribute('aFade', new THREE.Float32BufferAttribute(this.fa, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
const shadeOf = r => Math.pow(clamp((r - 0.2) / 1.8), 0.65);
const radialFor = r => (r > 1.2 ? 14 : r > 0.55 ? 10 : 8);

// rings i0..i1 of branch b into the accumulator. o: { sdfEnd (rings before it are drawn slightly narrower, hidden inside the
// soma surface), cap (close the far end), fade: (i) -> 0..1, radialMin }
function addTube(acc, b, i0, i1, o = {}) {
  frames(b);
  const radial = Math.max(o.radialMin ?? 0, radialFor(b.R[Math.min(b.n - 1, Math.max(i0, 0))]));
  const ring = radial + 1, base = acc.pos.length / 3;
  const rings = [];
  for (let i = i0; i <= i1; i++) rings.push(i);
  let tip = null;
  if (o.cap) { tip = { i: i1, extra: 0.35 }; }
  const emit = (P, T, N, B, r, rr, fade) => {
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = N[0] * c + B[0] * s, ny = N[1] * c + B[1] * s, nz = N[2] * c + B[2] * s;
      acc.vert(P[0] + nx * r, P[1] + ny * r, P[2] + nz * r, nx, ny, nz, rr, shadeOf(rr), fade);
    }
  };
  for (const i of rings) {
    const P = [b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]], N = [b.N[i * 3], b.N[i * 3 + 1], b.N[i * 3 + 2]], B = [b.B[i * 3], b.B[i * 3 + 1], b.B[i * 3 + 2]];
    let r = b.R[i];
    if (o.sdfEnd !== undefined && i < o.sdfEnd) r *= 0.8;
    emit(P, null, N, B, r, r, o.fade ? o.fade(i) : 1);
  }
  let n = rings.length;
  if (tip) {   // a short tapering end so a thin branch is closed
    const i = tip.i, T = [b.T[i * 3], b.T[i * 3 + 1], b.T[i * 3 + 2]], r = b.R[i];
    for (const [f, k] of [[0.25, 0.7], [0.5, 0.0]]) {
      const P = [b.P[i * 3] + T[0] * r * f * 2, b.P[i * 3 + 1] + T[1] * r * f * 2, b.P[i * 3 + 2] + T[2] * r * f * 2], rr = Math.max(0.001, r * k);
      emit(P, T, [b.N[i * 3], b.N[i * 3 + 1], b.N[i * 3 + 2]], [b.B[i * 3], b.B[i * 3 + 1], b.B[i * 3 + 2]], rr, r, 1);
      n++;
    }
  }
  for (let k = 0; k < n - 1; k++) for (let j = 0; j < radial; j++) {
    const a = base + k * ring + j, c = a + ring;
    acc.idx.push(a, a + 1, c, c, a + 1, c + 1);
  }
}
function addSphere(acc, c, r, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, base = acc.pos.length / 3;
  for (let i = 0; i < p.count; i++) acc.vert(c[0] + p.getX(i) * r, c[1] + p.getY(i) * r, c[2] + p.getZ(i) * r, p.getX(i), p.getY(i), p.getZ(i), r, shadeOf(r), 1);
  for (let i = 0; i < p.count; i += 3) acc.idx.push(base + i, base + i + 1, base + i + 2);
  g.dispose();
}

// Which ring of a stem is where the soma surface (a marching-cubes mesh, see somaGeometry) ends. Rings before it are hidden inside it.
export const SOMA_BOX = { min: [-17, -24, -13], max: [17, 24, 13] };
export function stemEnd(b, cap = Infinity) {
  for (let i = 0; i < b.n; i++) {
    const x = b.P[i * 3], y = b.P[i * 3 + 1], z = b.P[i * 3 + 2];
    if (Math.abs(x) > 8.5 || Math.abs(y) > 12.5 || Math.abs(z) > 6.5 || i * DS >= cap) return i;
  }
  return b.n - 1;
}
export const isStem = b => b.parent === null && ['apical', 'basal', 'axon'].includes(b.kind);
const AXON_SOMA_S = 11;   // the hillock is drawn as part of the soma surface

// the ring ranges of each branch kind that are drawn as tubes (used for the meshes and for picking)
export function spansOf(cell, kinds) {
  return cell.branches.filter(b => kinds.includes(b.kind)).map(b => {
    const stem = isStem(b), end = stem ? (b.kind === 'axon' ? Math.round(AXON_SOMA_S / DS) : stemEnd(b)) : 0;
    return { b, i0: stem ? Math.max(0, end - 2) : 0, i1: b.n - 1 };
  });
}

// Dendrite tubes (apical trunk, oblique, tuft, basal): returns one geometry and the geometry of the trunk-and-obliques,
// tuft and basal parts separately, so each can be tinted on its own.
export function dendriteGeometries(cell) {
  const by = { apical: new Acc(), oblique: new Acc(), tuft: new Acc(), basal: new Acc() };
  const key = k => (k === 'apical' ? 'apical' : k);
  for (const b of cell.branches) {
    if (!by[key(b.kind)]) continue;
    const acc = by[key(b.kind)];
    const stem = isStem(b), end = stem ? stemEnd(b) : 0, i0 = stem ? Math.max(0, end - 2) : 0;
    addTube(acc, b, i0, b.n - 1, { sdfEnd: stem ? end : undefined, cap: !b.forked });
    if (b.forked) addSphere(acc, [b.P[(b.n - 1) * 3], b.P[(b.n - 1) * 3 + 1], b.P[(b.n - 1) * 3 + 2]], b.R[b.n - 1] * 1.02, b.R[b.n - 1] > 0.5 ? 2 : 1);
  }
  return Object.fromEntries(Object.entries(by).map(([k, a]) => [k, a.geometry()]));
}
// The axon: the initial segment (a part of its own), the axon proper with its collaterals and swellings, fading out at the cut end.
export function axonGeometries(cell) {
  const ais = new Acc(), rest = new Acc();
  const ax = cell.axon, a0 = Math.max(0, Math.round(AXON_SOMA_S / DS) - 2), a1 = Math.round(cell.AIS.s1 / DS);
  addTube(ais, ax, a0, a1, { sdfEnd: Math.round(AXON_SOMA_S / DS), radialMin: 12 });
  const fadeFrom = ax.n - 80;
  addTube(rest, ax, a1, ax.n - 1, { radialMin: 8, fade: i => (i < fadeFrom ? 1 : clamp(1 - (i - fadeFrom) / 70)), cap: false });
  for (const b of cell.branches) if (b.kind === 'collateral') {
    addTube(rest, b, 0, b.n - 1, { radialMin: 8, cap: true });
  }
  return { ais: ais.geometry(), axon: rest.geometry() };
}

// ---------- the soma: one smooth surface, from a signed distance function ----------
const ellSd = (x, y, z) => { const { c, r } = SOMA.ell; return (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * Math.min(...r); };
const CONE = { P: new Float32Array([...SOMA.cone.a, ...SOMA.cone.b]), R: new Float32Array([SOMA.cone.ra, SOMA.cone.rb]) };
export function somaSd(cell) {
  const noise = makeNoise3('neuron-soma');
  const stems = cell.branches.filter(isStem).map(b => ({ P: b.P, R: b.R, end: b.kind === 'axon' ? Math.round(AXON_SOMA_S / DS) : stemEnd(b) }));
  return (x, y, z) => {
    const e = ellSd(x, y, z);
    let d = smin(e, tubeSd(x, y, z, CONE.P, CONE.R, 0, 1), 3);
    for (const s of stems) d = smin(d, tubeSd(x, y, z, s.P, s.R, 0, s.end), 1.5);
    const w = clamp((3 - e) / 3);
    return d + (w > 0 ? w * (0.32 * noise(x * 0.17, y * 0.17, z * 0.17) + 0.07 * noise(x * 0.6 + 4, y * 0.6, z * 0.6)) : 0);
  };
}
export function somaGeometry(cell, cellSize = 0.45) {
  const g = sdfGeometry(somaSd(cell), SOMA_BOX.min, SOMA_BOX.max, cellSize);
  const P = g.attributes.position, n = P.count, noise = makeNoise3('neuron-soma-shade');
  const R = new Float32Array(n).fill(100), S = new Float32Array(n), F = new Float32Array(n).fill(1);
  const sm = t => t * t * (3 - 2 * t);
  for (let i = 0; i < n; i++) R[i] = 100 + 1 - sm(clamp((Math.hypot(P.getX(i), P.getY(i) + 2, P.getZ(i)) - 7.5) / 3.5));   // the cell body is the translucent part; the stems fade to solid
  for (let i = 0; i < n; i++) S[i] = clamp(0.86 + 0.16 * noise(P.getX(i) * 0.22, P.getY(i) * 0.22, P.getZ(i) * 0.22) + 0.06 * noise(P.getX(i) * 0.9, P.getY(i) * 0.9, P.getZ(i) * 0.9));
  g.setAttribute('aR', new THREE.BufferAttribute(R, 1)); g.setAttribute('aShade', new THREE.BufferAttribute(S, 1)); g.setAttribute('aFade', new THREE.BufferAttribute(F, 1));
  return g;
}
// The nucleus: a slightly lumpy ellipsoid (about 10 µm). nucleusPoint maps a direction on the unit sphere to the point of the
// nuclear surface in that direction, so the faint nucleus of the whole-neuron place and the envelope of "Inside a neuron" coincide.
const nucNoise = makeNoise3('neuron-nucleus');
export const nucleusScale = (x, y, z) => 1 + 0.045 * nucNoise(x * 1.8 + 5, y * 1.8, z * 1.8) + 0.02 * nucNoise(x * 4 + 9, y * 4, z * 4 - 3);
export function nucleusPoint(x, y, z) {
  const k = nucleusScale(x, y, z), { c, r } = SOMA.nucleus;
  return [c[0] + x * r[0] * k, c[1] + y * r[1] * k, c[2] + z * r[2] * k];
}
export function nucleusGeometry() {
  const g = new THREE.SphereGeometry(1, 40, 28), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const q = nucleusPoint(P.getX(i), P.getY(i), P.getZ(i));
    P.setXYZ(i, q[0], q[1], q[2]);
  }
  g.computeVertexNormals();
  const n = P.count;
  g.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(n).fill(99), 1)); g.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(n).fill(0.5), 1)); g.setAttribute('aFade', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  return g;
}

// ---------- spines ----------
// Profiles (radius, height) in µm along the spine axis; the base is sunk a little into the shaft. 0 mushroom, 1 thin, 2 stubby.
const PROFILE = {
  0: [[0.0, -0.1], [0.17, -0.1], [0.11, 0.1], [0.085, 0.4], [0.09, 0.7], [0.2, 0.78], [0.27, 0.9], [0.26, 1.08], [0.15, 1.19], [0.0, 1.2]],
  1: [[0.0, -0.1], [0.14, -0.1], [0.08, 0.15], [0.055, 0.6], [0.05, 1.0], [0.1, 1.1], [0.15, 1.2], [0.14, 1.32], [0.07, 1.4], [0.0, 1.4]],
  2: [[0.0, -0.1], [0.3, -0.1], [0.24, 0.1], [0.2, 0.3], [0.19, 0.46], [0.12, 0.57], [0.0, 0.6]],
};
const MID = {
  0: [[0, -0.1], [0.17, -0.1], [0.09, 0.4], [0.1, 0.72], [0.27, 0.95], [0.18, 1.14], [0, 1.2]],
  1: [[0, -0.1], [0.14, -0.1], [0.06, 0.5], [0.05, 1.0], [0.15, 1.2], [0.08, 1.38], [0, 1.4]],
  2: [[0, -0.1], [0.3, -0.1], [0.2, 0.3], [0.17, 0.52], [0, 0.6]],
};
const LOW = { 0: 1.2, 1: 1.4, 2: 0.55 };   // heights of the one low-detail spine
function lathe(prof, radial, n) {
  const pts = n ? smooth(prof, n) : prof;
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), radial);
  const c = g.attributes.position.count;
  g.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(c).fill(99), 1));
  g.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(c).fill(0.35), 1));
  g.setAttribute('aFade', new THREE.BufferAttribute(new Float32Array(c).fill(1), 1));
  g.deleteAttribute('uv');
  return g;
}
export function spineGeometries() {
  const high = {}, mid = {};
  for (const k of [0, 1, 2]) { high[k] = lathe(PROFILE[k], 9, 9); mid[k] = lathe(MID[k], 5, 0); }
  const low = lathe([[0, -0.1], [0.14, -0.1], [0.2, 0.9], [0, 1.2]], 3, 0);
  return { high, mid, low };
}

// Spines are drawn from nine dynamic instanced meshes (three kinds at high and at middle detail, plus one low-detail spine for all),
// refilled whenever the camera moves: only the spines inside the view are kept, each at the level of detail its distance deserves
// (the nearest ones get the full shape, and a cap on the counts keeps the triangle budget fixed).
export const SPINE_LOD = { high: 38, mid: 125, low: 330, capHigh: 1500, capMid: 6000, points: [110, 260] };
export function buildSpines(cell, material) {
  const S = cell.spines, n = S.n, geos = spineGeometries();
  const mHi = new Float32Array(n * 16), mLo = new Float32Array(n * 16);
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), v = new THREE.Vector3(), d = new THREE.Vector3(), sc = new THREE.Vector3(), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]); d.set(S.dir[i * 3], S.dir[i * 3 + 1], S.dir[i * 3 + 2]); q.setFromUnitVectors(up, d);
    const s = S.scale[i], k = S.kind[i], w = k === 2 ? 1.3 : 1, h = LOW[k] / 1.2 * s;
    m.compose(v, q, sc.set(s, s, s)); m.toArray(mHi, i * 16);
    m.compose(v, q, sc.set(s * w, h, s * w)); m.toArray(mLo, i * 16);
  }
  const group = new THREE.Group(), big = new THREE.Sphere(new THREE.Vector3(10, 150, 0), 1500);
  const mk = (geo, cap) => {
    const mesh = new THREE.InstancedMesh(geo, material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false; mesh.boundingSphere = big.clone(); mesh.matrixAutoUpdate = false;
    group.add(mesh); return mesh;
  };
  const hi = [0, 1, 2].map(k => mk(geos.high[k], SPINE_LOD.capHigh)), mid = [0, 1, 2].map(k => mk(geos.mid[k], SPINE_LOD.capMid)), low = mk(geos.low, n);
  const meshes = [...hi, ...mid, low];
  // the far view: one point per spine
  const pp = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const h = 0.55 * S.scale[i]; for (let a = 0; a < 3; a++) pp[i * 3 + a] = S.pos[i * 3 + a] + S.dir[i * 3 + a] * h; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.computeBoundingSphere();
  const pmat = new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, color: 0xe9a9cd, transparent: true, opacity: 0.0, depthWrite: false });
  const points = new THREE.Points(pg, pmat); points.raycast = () => {}; points.visible = false; points.frustumCulled = false;
  group.add(points);
  return { group, meshes, hi, mid, low, points, pmat, mHi, mLo, n, S, dist: new Float32Array(n), last: new Float32Array(8).fill(NaN), bins: new Int32Array(200), frus: new THREE.Frustum(), pm: new THREE.Matrix4() };
}

// per frame: keep the spines inside the view, at the detail that suits their distance; returns what is drawn
export function updateSpineLod(sp, camera, zoomDist, fade = 1) {
  const { S, n, dist, bins } = sp, L = SPINE_LOD, cp = camera.position, qa = camera.quaternion;
  const [a, b] = L.points, o = clamp((zoomDist - a) / (b - a));
  sp.points.visible = o * fade > 0.01; sp.pmat.opacity = 0.85 * o * fade;
  const sig = [cp.x, cp.y, cp.z, qa.x, qa.y, qa.z, qa.w, camera.projectionMatrix.elements[5]];
  if (sig.every((x, i) => x === sp.last[i])) return sp.counts || { hi: 0, mid: 0, low: 0 };
  sig.forEach((x, i) => { sp.last[i] = x; });
  camera.updateMatrixWorld();
  sp.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
  sp.frus.setFromProjectionMatrix(sp.pm);
  const pl = sp.frus.planes;
  bins.fill(0);
  const BW = 1;   // histogram bin width (µm) up to L.mid
  for (let i = 0; i < n; i++) {
    const x = S.pos[i * 3], y = S.pos[i * 3 + 1], z = S.pos[i * 3 + 2], dx = x - cp.x, dy = y - cp.y, dz = z - cp.z, dd = dx * dx + dy * dy + dz * dz;
    if (dd > L.low * L.low) { dist[i] = -1; continue; }
    let out = false;
    for (let k = 0; k < 6; k++) if (pl[k].normal.x * x + pl[k].normal.y * y + pl[k].normal.z * z + pl[k].constant < -1.6) { out = true; break; }
    if (out) { dist[i] = -1; continue; }
    const dm = Math.sqrt(dd); dist[i] = dm;
    if (dm < L.mid) bins[Math.floor(dm / BW)]++;
  }
  // the radii at which the caps are reached
  let hiR = L.high, midR = L.mid, cum = 0;
  for (let r = 0; r < L.mid; r++) { cum += bins[r]; if (cum > L.capHigh && r < hiR) { hiR = r; break; } }
  cum = 0;
  for (let r = 0; r < L.mid; r++) { cum += bins[r]; if (cum > L.capHigh + L.capMid) { midR = r; break; } }
  midR = Math.max(midR, hiR);
  const cnt = { hi: [0, 0, 0], mid: [0, 0, 0], low: 0 };
  const lowA = sp.low.instanceMatrix.array;
  for (let i = 0; i < n; i++) {
    const dm = dist[i]; if (dm < 0) continue;
    const k = S.kind[i];
    if (dm < hiR) { const c = cnt.hi[k]++; if (c < L.capHigh) sp.hi[k].instanceMatrix.array.set(sp.mHi.subarray(i * 16, i * 16 + 16), c * 16); else cnt.hi[k]--; }
    else if (dm < midR) { const c = cnt.mid[k]++; if (c < L.capMid) sp.mid[k].instanceMatrix.array.set(sp.mHi.subarray(i * 16, i * 16 + 16), c * 16); else cnt.mid[k]--; }
    else { lowA.set(sp.mLo.subarray(i * 16, i * 16 + 16), cnt.low * 16); cnt.low++; }
  }
  for (let k = 0; k < 3; k++) {
    sp.hi[k].count = cnt.hi[k]; sp.hi[k].instanceMatrix.needsUpdate = true;
    sp.mid[k].count = cnt.mid[k]; sp.mid[k].instanceMatrix.needsUpdate = true;
  }
  sp.low.count = cnt.low; sp.low.instanceMatrix.needsUpdate = true;
  sp.counts = { hi: cnt.hi[0] + cnt.hi[1] + cnt.hi[2], mid: cnt.mid[0] + cnt.mid[1] + cnt.mid[2], low: cnt.low };
  return sp.counts;
}

// ---------- picking ----------
// Branches can be thinner than a screen pixel and are drawn at least about one pixel wide (see the material), so the
// mesh's own triangles are the wrong thing to hit-test. This replaces mesh.raycast with a test against the branch
// centre lines, with the same minimum width, so hovering, clicking and label rings behave like the picture.
// list: [{ b, i0, i1 }]
export function attachTubePick(mesh, list, shared) {
  const A = [], Bv = [], Rv = [];
  for (const { b, i0, i1 } of list) {
    for (let i = i0; i < i1; i++) {
      A.push(b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]); Bv.push(b.P[i * 3 + 3], b.P[i * 3 + 4], b.P[i * 3 + 5]); Rv.push(b.R[i], b.R[i + 1]);
    }
  }
  const m = Rv.length / 2;
  mesh.raycast = function (rc, hits) {
    if (!this.visible) return;
    const o = rc.ray.origin, d = rc.ray.direction, minR = shared.uMinR.value;
    let best = null;
    for (let k = 0; k < m; k++) {
      const ax = A[k * 3], ay = A[k * 3 + 1], az = A[k * 3 + 2], ex = Bv[k * 3] - ax, ey = Bv[k * 3 + 1] - ay, ez = Bv[k * 3 + 2] - az;
      const wx = o.x - ax, wy = o.y - ay, wz = o.z - az;
      const Bd = d.x * ex + d.y * ey + d.z * ez, C = ex * ex + ey * ey + ez * ez || 1e-12, D = d.x * wx + d.y * wy + d.z * wz, E = ex * wx + ey * wy + ez * wz;
      const den = C - Bd * Bd;
      let u = den > 1e-9 ? (E - D * Bd) / den : E / C;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const t = u * Bd - D;
      if (t < rc.near || t > rc.far || (best && t >= best.t)) continue;
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      const qx = ax + ex * u, qy = ay + ey * u, qz = az + ez * u;
      const dist = Math.hypot(px - qx, py - qy, pz - qz), r = Math.max(Rv[k * 2] + (Rv[k * 2 + 1] - Rv[k * 2]) * u, minR);
      if (dist <= r) best = { t, p: [px, py, pz] };
    }
    if (best) hits.push({ distance: best.t, point: new THREE.Vector3(...best.p), object: this, face: null, faceIndex: 0 });
  };
}
