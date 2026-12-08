// Protein shapes, described in words and generated as organic blobs (see blobs.js).
//
// Every shape is written in nanometres in the protein's own frame: the origin is the middle of the
// lipid bilayer, +y points out of the membrane (towards the extracellular side), the pore runs
// along y. Sizes follow the published structures in rough outline (AMPA receptor about 16 nm tall
// and 11 nm wide); the lumps are our own. Each shape has a low and a high detail level built from
// the same residues, generated once and cached; `moleculeGeometry` hands out scaled copies.
import * as THREE from 'three';
import { blobGeometry, generateResidues, ellipsoid, cylinderY } from './blobs.js';
import { switchDistance, ERROR_PX } from './lod.js';

const QUAD = [[1, 1], [1, -1], [-1, -1], [-1, 1]];

// ---- the four-fold receptors ----
// subunits A..D in a ring; tints alternate between the two subunit types
function receptor(o) {
  const doms = [];
  QUAD.forEach(([sx, sz], k) => {
    const tint = k % 2 ? o.tintB : o.tintA;
    doms.push({ env: ellipsoid([sx * o.tm[0], 0, sz * o.tm[0]], [o.tm[1], o.tm[2], o.tm[1]]), r: [0.45, 0.65], color: tint });
    doms.push({ env: ellipsoid([sx * o.lbd[0], o.lbd[1], sz * o.lbd[2]], o.lbd.slice(3)), r: [0.55, 0.82], color: tint });
    doms.push({ env: ellipsoid([sx * o.atd[0], o.atd[1], sz * o.atd[2]], o.atd.slice(3)), r: [0.6, 0.88], color: tint });
    // the short linkers between the transmembrane bundle and the ligand-binding domain
    doms.push({ path: [[sx * 1.4, o.tm[2] - 0.5, sz * 1.4], [sx * 1.8, o.tm[2] + 0.4, sz * 1.5], [sx * 2.1, o.lbd[1] - 2.2, sz * 1.6]], r: 0.6, spacing: 0.4, jitter: 0.03, color: tint });
  });
  return { seed: o.seed, sigma: 0.5, ao: 0.36, domains: doms, hole: cylinderY([0, 0], 0.85, -4, o.lbd[1] + 2.4), holeSoft: 0.6 };
}

// AMPA receptor (GluA2-like): a tetramer. Each subunit has a transmembrane bundle, a ligand-binding
// domain and an amino-terminal domain; the four bundles surround the pore. 16.7 nm tall, 10.6 wide.
const ampaSpec = () => receptor({ seed: 11, tintA: 0xe6efff, tintB: 0xefe6ff, tm: [1.5, 1.35, 2.8], lbd: [2.3, 5.6, 1.6, 2.1, 2.2, 1.8], atd: [2.7, 10.4, 1.7, 2.3, 3.0, 1.9] });
// NMDA receptor: also a tetramer (two GluN1 + two GluN2) with a bigger amino-terminal layer; about 18 nm tall.
const nmdaSpec = () => receptor({ seed: 12, tintA: 0xf0e6ff, tintB: 0xffe6f4, tm: [1.6, 1.45, 2.9], lbd: [2.5, 6.0, 1.7, 2.2, 2.4, 1.9], atd: [3.0, 11.6, 1.9, 2.5, 3.4, 2.1] });

// Voltage-gated calcium channel: four repeats around the pore, an extracellular cap, the big
// alpha-2-delta subunit on one side and a beta subunit hanging inside. Faces +y (the cleft side).
const vgccSpec = () => ({
  seed: 13, sigma: 0.5, ao: 0.36,
  domains: [
    ...QUAD.map(([sx, sz], k) => ({ env: ellipsoid([sx * 1.5, 0, sz * 1.5], [1.3, 2.7, 1.3]), r: [0.5, 0.75], color: k % 2 ? 0xfff0dc : 0xffe9cf })),
    { env: ellipsoid([0, 3.7, 0], [2.6, 1.1, 2.6]), r: [0.6, 0.85], color: 0xfff0dc },
    { env: ellipsoid([4.3, 4.2, 0.6], [2.0, 3.0, 2.3]), r: [0.7, 0.95], color: 0xe8f0ff },
    { env: ellipsoid([3.6, 6.8, 0.3], [1.4, 1.5, 1.5]), r: [0.6, 0.8], color: 0xe8f0ff },
    { env: ellipsoid([1.0, -5.2, 2.2], [2.4, 1.8, 1.8]), r: [0.7, 0.95], color: 0xe6ffee },
    { path: [[1.2, -2.5, 1.2], [1.2, -3.4, 1.8], [1.0, -4.0, 2.0]], r: 0.45, color: 0xe6ffee },
  ],
  hole: cylinderY([0, 0], 0.8, -3.2, 5.6), holeSoft: 0.6,
});

// EAAT glutamate transporter: a trimer, each protomer a tall column; the three together form a bowl open to the cleft.
const eaatSpec = () => ({
  seed: 14, sigma: 0.5, ao: 0.36,
  domains: [0, 1, 2].map(k => {
    const a = Math.PI / 2 + k * Math.PI * 2 / 3;
    return { env: ellipsoid([Math.cos(a) * 2.1, 0.3, Math.sin(a) * 2.1], [1.7, 3.0, 1.7]), r: [0.6, 0.85], color: [0xeaffe8, 0xe0f7ee, 0xf0ffe0][k] };
  }),
  hole: cylinderY([0, 0], 1.0, -0.4, 6), holeSoft: 0.6,
});

// Voltage-gated Na+ channel: four domains around the pore, voltage sensors on the outside, a
// cap of extracellular loops, and short stubs inside where the gate and the inactivation ball act.
const navSpec = () => ({
  seed: 15, sigma: 0.5, ao: 0.36,
  domains: [
    ...QUAD.map(([sx, sz], k) => ({ env: ellipsoid([sx * 1.7, 0, sz * 1.7], [1.35, 2.7, 1.35]), r: [0.5, 0.78], color: k % 2 ? 0xe8f4ff : 0xdceeff })),
    ...QUAD.map(([sx, sz]) => ({ env: ellipsoid([sx * 3.1, 0.3, sz * 3.1], [1.0, 2.2, 1.0]), r: [0.5, 0.7], color: 0xf2e8ff })),
    { env: ellipsoid([0, 3.9, 0], [2.6, 1.3, 2.6]), r: [0.6, 0.85], color: 0xe8f4ff },
    ...QUAD.map(([sx, sz]) => ({ env: ellipsoid([sx * 2.0, -4.1, sz * 2.0], [1.1, 1.0, 1.1]), r: [0.5, 0.7], color: 0xdceeff })),
    ...QUAD.map(([sx, sz]) => ({ path: [[sx * 1.7, -2.3, sz * 1.7], [sx * 1.9, -3.2, sz * 1.9], [sx * 2.0, -3.9, sz * 2.0]], r: 0.55, spacing: 0.35, jitter: 0.02, color: 0xdceeff })),
    ...QUAD.map(([sx, sz]) => ({ path: [[sx * 2.4, 0.2, sz * 2.4], [sx * 2.0, 0.2, sz * 2.0]], r: 0.5, spacing: 0.35, jitter: 0.02, color: 0xf2e8ff })),
  ],
  hole: cylinderY([0, 0], 0.75, -6, 6.5), holeSoft: 0.6,
});

// Voltage-gated K+ channel (Shaker/Kv-like): four pore domains, four paddle-like voltage sensors,
// and a tetramerisation (T1) ring hanging inside.
const kvSpec = () => ({
  seed: 16, sigma: 0.5, ao: 0.36,
  domains: [
    ...QUAD.map(([sx, sz], k) => ({ env: ellipsoid([sx * 1.4, 0, sz * 1.4], [1.1, 2.7, 1.1]), r: [0.5, 0.72], color: k % 2 ? 0xf2e8ff : 0xeadcff })),
    ...QUAD.map(([sx, sz]) => ({ env: ellipsoid([sx * 3.0, 0.4, sz * 3.0], [1.0, 2.3, 1.0]), r: [0.5, 0.7], color: 0xffe8f4 })),
    { env: ellipsoid([0, 3.5, 0], [1.9, 0.8, 1.9]), r: [0.5, 0.75], color: 0xf2e8ff },
    ...QUAD.map(([sx, sz]) => ({ env: ellipsoid([sx * 1.7, -5.3, sz * 1.7], [1.5, 1.4, 1.5]), r: [0.55, 0.8], color: 0xeadcff })),
    ...QUAD.map(([sx, sz]) => ({ path: [[sx * 1.4, -2.4, sz * 1.4], [sx * 1.6, -3.5, sz * 1.6], [sx * 1.7, -4.4, sz * 1.7]], r: 0.5, spacing: 0.35, jitter: 0.02, color: 0xeadcff })),
    ...QUAD.map(([sx, sz]) => ({ path: [[sx * 1.4, 2.4, sz * 1.4], [sx * 1.1, 3.2, sz * 1.1]], r: 0.5, spacing: 0.35, jitter: 0.02, color: 0xf2e8ff })),
    ...QUAD.map(([sx, sz]) => ({ path: [[sx * 2.2, 0.4, sz * 2.2], [sx * 1.8, 0.4, sz * 1.8]], r: 0.45, spacing: 0.35, jitter: 0.02, color: 0xffe8f4 })),
  ],
  hole: cylinderY([0, 0], 0.62, -8, 6), holeSoft: 0.6,
});

// Na+/K+ pump (Na+/K+-ATPase): ten helices across the membrane, three cytoplasmic domains
// (the actuator, nucleotide-binding and phosphorylation domains) and a beta subunit outside.
const pumpSpec = () => ({
  seed: 17, sigma: 0.5, ao: 0.36,
  domains: [
    { env: ellipsoid([0, 0, 0], [3.4, 2.7, 2.6]), r: [0.6, 0.9], color: 0xe9fbe6 },
    { env: ellipsoid([0, -4.4, 0.2], [2.2, 1.8, 2.0]), r: [0.7, 0.95], color: 0xdff6dc },
    { env: ellipsoid([2.3, -6.8, 0.3], [2.2, 1.6, 2.0]), r: [0.7, 0.95], color: 0xeaf8d8 },
    { env: ellipsoid([-2.4, -6.2, -0.4], [2.0, 1.5, 1.8]), r: [0.7, 0.95], color: 0xd6f2e6 },
    { env: ellipsoid([-0.5, 3.6, 0], [2.2, 1.1, 2.0]), r: [0.6, 0.85], color: 0xe9fbe6 },
    { env: ellipsoid([3.6, 3.8, 0.2], [1.5, 2.0, 1.6]), r: [0.6, 0.85], color: 0xfff3dc },
  ],
});

// K+ leak channel (K2P): a dimer with a helical cap over the pore, wide in x, thin in z.
const k2pSpec = () => ({
  seed: 18, sigma: 0.5, ao: 0.36,
  domains: [
    { env: ellipsoid([-1.9, 0, 0], [1.9, 2.7, 1.8]), r: [0.55, 0.8], color: 0xfff0f0 },
    { env: ellipsoid([1.9, 0, 0], [1.9, 2.7, 1.8]), r: [0.55, 0.8], color: 0xf6e6ff },
    { env: ellipsoid([-1.1, 4.0, 0], [1.6, 1.4, 1.5]), r: [0.55, 0.8], color: 0xfff0f0 },
    { env: ellipsoid([1.1, 4.0, 0], [1.6, 1.4, 1.5]), r: [0.55, 0.8], color: 0xf6e6ff },
  ],
  hole: cylinderY([0, 0], 0.7, -3.4, 5.6), holeSoft: 0.6,
});

// A peripheral membrane protein on the inner face (scaffold-like, PDZ-style lumps) held by two
// lipid anchors that sit in the inner leaflet.
const peripheralSpec = () => ({
  seed: 19, sigma: 0.5, ao: 0.36,
  domains: [
    { env: ellipsoid([-1.3, -5.2, 0], [1.9, 1.6, 1.7]), r: [0.65, 0.9], color: 0xe8fffa },
    { env: ellipsoid([1.4, -5.6, 0.3], [1.7, 1.8, 1.6]), r: [0.65, 0.9], color: 0xe0f8f4 },
    { env: ellipsoid([0.1, -8.0, 0], [1.6, 1.4, 1.5]), r: [0.6, 0.85], color: 0xe8fffa },
    { path: [[-1.4, -3.9, 0.2], [-1.45, -3.0, 0.2], [-1.4, -1.6, 0.2]], r: 0.34, spacing: 0.3, color: 0xfff6d8 },
    { path: [[0.5, -4.2, -0.3], [0.45, -3.0, -0.3], [0.5, -1.4, -0.3]], r: 0.34, spacing: 0.3, color: 0xfff6d8 },
  ],
});

// ---- moving sub-parts: small blobs of their own ----
// the gate (a lens that swings out of the pore); its hinge is the edge at z = 0
const gateSpec = (w = 1.5) => ({
  seed: 21, sigma: 0.5, ao: 0.2, domains: [{ env: ellipsoid([0, 0, w], [w, 0.5, w]), r: [0.42, 0.52], n: 8, color: 0xffffff, margin: 0 }],
});
// the inactivation "ball"
const ballSpec = () => ({ seed: 22, sigma: 0.5, ao: 0.2, domains: [{ env: ellipsoid([0, 0, 0], [0.9, 0.9, 0.9]), r: [0.45, 0.55], n: 6, color: 0xffffff, margin: 0 }] });
// one CaMKII kinase domain (two lobes), long axis along +y
const kinaseSpec = () => ({
  seed: 23, sigma: 0.5, ao: 0.34,
  domains: [
    { env: ellipsoid([0.2, 0.9, 0], [1.5, 1.2, 1.4]), r: [0.6, 0.8], color: 0xffffff },
    { env: ellipsoid([-0.1, -0.8, 0.1], [1.7, 1.3, 1.5]), r: [0.6, 0.8], color: 0xf0fff4 },
  ],
});
// the CaMKII hub: two stacked rings of six
const hubSpec = () => ({
  seed: 24, sigma: 0.5, ao: 0.36,
  domains: [-1, 1].flatMap((ring, r) => Array.from({ length: 6 }, (_, k) => {
    const a = k * Math.PI / 3 + r * Math.PI / 6;
    return { env: ellipsoid([Math.cos(a) * 3.3, ring * 1.5, Math.sin(a) * 3.3], [1.5, 1.5, 1.5]), r: [0.6, 0.85], color: k % 2 ? 0xeaffee : 0xdff7e8 };
  })),
  hole: cylinderY([0, 0], 1.1, -4, 4), holeSoft: 0.6,
});
// SNARE bundle: four twisted helices, base at y = 0, 9 nm long
const snareSpec = () => ({
  seed: 25, sigma: 0.5, ao: 0.4, lift: 1.15,
  domains: [0xfff0c8, 0xffe2c0, 0xfff6d0, 0xffe8b8].map((color, k) => ({
    path: Array.from({ length: 10 }, (_, i) => { const u = i / 9, a = k * Math.PI / 2 + u * Math.PI * 2 * 1.1; return [Math.cos(a) * 0.85, u * 9, Math.sin(a) * 0.85]; }),
    r: 0.6, spacing: 0.4, jitter: 0.02, color,
  })),
});

const SPECS = {
  ampa: ampaSpec, nmda: nmdaSpec, vgcc: vgccSpec, eaat: eaatSpec, nav: navSpec, kv: kvSpec, pump: pumpSpec,
  k2p: k2pSpec, peripheral: peripheralSpec, gate: () => gateSpec(1.5), gateSmall: () => gateSpec(1.2), ball: ballSpec,
  kinase: kinaseSpec, hub: hubSpec, snare: snareSpec,
};
// grid cell (nm) for [low, high] detail
const CELLS = {
  ampa: [1.1, 0.42], nmda: [1.1, 0.42], vgcc: [1.1, 0.45], eaat: [0.95, 0.42], nav: [2.0, 1.2], kv: [1.9, 1.15], pump: [1.7, 1.05],
  k2p: [1.0, 0.42], peripheral: [1.0, 0.45], gate: [1.1, 0.5], gateSmall: [1.1, 0.5], ball: [1.0, 0.5], kinase: [0.9, 0.42], hub: [1.0, 0.45], snare: [0.7, 0.32],
};
export const MOLECULES = Object.keys(SPECS);

const resCache = new Map(), geoCache = new Map();
function base(name, lod) {
  const key = `${name}:${lod}`;
  if (geoCache.has(key)) return geoCache.get(key);
  if (!SPECS[name]) throw new Error(`unknown molecule ${name}`);
  if (!resCache.has(name)) resCache.set(name, { spec: SPECS[name](), res: null });
  const e = resCache.get(name);
  if (!e.res) e.res = generateResidues(e.spec);
  const g = blobGeometry(e.spec, CELLS[name][lod === 'hi' ? 1 : 0], e.res);
  geoCache.set(key, g);
  return g;
}

// A scaled copy of a molecule's geometry (lod: 'lo' or 'hi'). scale = scene units per nm;
// dy shifts the frame (nm, before scaling). The cached original is never changed or disposed.
export function moleculeGeometry(name, lod = 'hi', { scale = 1, dy = 0 } = {}) {
  const g = base(name, lod).clone();
  if (dy) g.translate(0, dy, 0);
  g.scale(scale, scale, scale);
  g.computeBoundingSphere();
  return g;
}
// both levels of detail, for a distance switch
export const moleculeLods = (name, o) => ({ lo: moleculeGeometry(name, 'lo', o), hi: moleculeGeometry(name, 'hi', o) });
// raw nanometre geometry (cached; do not modify): for measuring and picking attachment points
export const moleculeNm = (name, lod = 'hi') => base(name, lod);
// the size (nm) of the detail the high level adds over the low one: the grid cell its surface is built on (what the pixel rule switches on)
export const moleculeFeature = name => CELLS[name][1];

// bounds (nm) of everything a molecule is described with: its envelopes, paths and spheres (for tests)
export const moleculeEnvelope = name => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const grow = (p, r = 0) => p.forEach((v, k) => { lo[k] = Math.min(lo[k], v - r); hi[k] = Math.max(hi[k], v + r); });
  for (const d of SPECS[name]().domains) {
    if (d.env) { grow(d.env.min); grow(d.env.max); }
    else if (d.path) { const r = Array.isArray(d.r) ? Math.max(...d.r) : d.r; d.path.forEach(p => grow(p, r)); }
    else if (d.spheres) d.spheres.forEach(([x, y, z, r]) => grow([x, y, z], r));
  }
  return { min: lo, max: hi };
};

// A straight unit-length rod along +y (base at the origin), for stalks and linkers
export function rodGeometry(radius = 0.4, segs = 6) {
  const g = new THREE.CylinderGeometry(radius, radius, 1, segs, 1, false);
  g.translate(0, 0.5, 0);
  return g;
}

// Switch a mesh between two geometries by distance (hysteresis avoids flicker at the threshold).
export class LodSwitch {
  constructor(mesh, geos, near) {
    this.mesh = mesh; this.geos = geos; this.near = near; this.hi = null;
    mesh.userData.altGeometries = [geos.lo, geos.hi];
    this.set(false);
  }
  set(hi) { if (hi === this.hi) return; this.hi = hi; this.mesh.geometry = hi ? this.geos.hi : this.geos.lo; }
  update(dist) { this.set(this.hi ? dist < this.near * 1.12 : dist < this.near); }
}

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

// positions (in the holoenzyme's own frame, nm) of the 12 kinase domains of CaMKII: two stacked
// rings of six. Returns [x, y, z, dx, dy, dz] (position when compact, and the outward direction).
export function camkiiLayout(radius = 6.4) {
  const out = [];
  for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3 + r * Math.PI / 6, s = r ? 1 : -1;
    const d = new THREE.Vector3(Math.cos(a), s * 0.4, Math.sin(a)).normalize();
    out.push({ dir: [d.x, d.y, d.z], pos: [d.x * radius, d.y * radius, d.z * radius] });
  }
  return out;
}
