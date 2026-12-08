// Level 7 (beside the cell membrane): one AMPA receptor, about 25 nm across, at true scale.
// Scene units: 1 unit is 2 nm (K = 0.5 units per nm); the receptor sits in a world group scaled by K, so
// everything below is written in nanometres. The membrane of the dendritic spine is cut open at z = 0 (the front half is
// removed, as in the other close-ups), so the bilayer shows edge-on; the front two subunits of the
// receptor are drawn transparent ("ghosted") instead of removed, so the whole tetramer and the pore read.
//
// What is drawn, and how:
//  - The receptor is a tetramer of four GluA subunits built from organic blobs (kit/ampaParts.js), about
//    16 nm tall: amino-terminal domains (ATD) on top, ligand-binding domains (LBD, each a clamshell of
//    lobes D1 and D2) in the middle, and the transmembrane domain (helices M1, M3, M4 and the M2 loop)
//    in the bilayer, with short C-terminal tails inside the cell. Beside it: one TARP (stargazin-like).
//  - The cycle (models/ampa.js) is a pure function of timeline time, 24 s per loop: rest, glutamate
//    binds, the clamshells close, the linkers pull the M3 gate open, Na+ (and a little K+) flows,
//    then the dimer interface separates, the gate shuts with glutamate still bound, and it resets.
//  - Everything is true size, and the movements have their real amplitudes (the clamshell closes by about
//    20 degrees, the gate helices move about half a nanometre); glutamate is about 0.7 nm long and a
//    hydrated ion about 0.4 nm across. The motion is scripted from the published order of events, not simulated.
//  - Lipids are the same molecule shapes as the membrane place (kit/lipids.js), on a lattice.
import * as THREE from 'three';
import { register } from '../registry.js';
import { std, setEmissive } from '../kit/materials.js';
import { InstSet } from '../kit/instances.js';
import { detail } from '../engine/detail.js';
import { switchDistance, ERROR_PX } from '../kit/lod.js';
import { pastelMaterial } from '../kit/blobs.js';
import { ampaPartLods, ampaPartFeature, glutamateGeometry, HINGE, LINKER_FROM, M3_TOP, M3_BOTTOM, M3_TOP_OPEN, SITE, CLAM_PIVOT, TARP_AT, COL as PCOL } from '../kit/ampaParts.js';
import { tailGeometry, cholesterolGeometry } from '../kit/lipids.js';
import { seg, wobble, TAU } from '../kit/anim.js';
import { ampaState, openCurve, AMPA_T, EV } from '../models/ampa.js';
import { VIEWS, anchorFor } from './layout.js';
import { AMPA_ANCHOR } from './synapse.js';

const K = 0.5;                       // scene units per nanometre
const T = AMPA_T;                    // seconds in one loop
const W = TAU / T;                   // lipid motion uses whole numbers of cycles per loop
let built_n = 0;                     // makes each built scene's detail group name unique
const THETA = 0.35;                  // how far the lower lobe swings (rad): about 20 degrees, the closure reported for the GluA2 ligand-binding core
const BETA = 0.06;                   // how far a clamshell leans when its dimer interface lets go (a few degrees)
const GLU_SCALE = 1;                 // glutamate at true size (about 0.7 nm long)
const ION_R = 0.2;                   // hydrated ion radius (nm): a hydrated Na+ or K+ is about 0.4 nm across
const HEAD_Y = 2.05, HEAD_R = 0.42, SP = 0.84;   // the lipid bilayer, as in the membrane place (5.0 nm edge to edge)

// ---------- text ----------
const SOBOLEVSKY = { cite: 'Sobolevsky, Rosconi & Gouaux, Nature 2009;462:745-756', note: 'X-ray structure, symmetry and mechanism of an AMPA-subtype glutamate receptor' };
const ARMSTRONG = { cite: 'Armstrong & Gouaux, Neuron 2000;28:165-181', note: 'Mechanisms for activation and antagonism of an AMPA-sensitive glutamate receptor: crystal structures of the GluR2 ligand binding core' };
const TRAYNELIS = { cite: 'Traynelis et al., Pharmacological Reviews 2010;62:405-496', note: 'Glutamate receptor ion channels: structure, regulation, and function' };
const SUN = { cite: 'Sun et al., Nature 2002;417:245-253', note: 'Mechanism of glutamate receptor desensitization' };
const DURR = { cite: 'Durr et al., Cell 2014;158:778-792', note: 'Structure and dynamics of AMPA receptor GluA2 in resting, pre-open, and desensitized states' };
const CHEN = { cite: 'Chen et al., Nature 2000;408:936-943', note: 'Stargazin regulates synaptic targeting of AMPA receptors by two distinct mechanisms' };
const TWOMEY = { cite: 'Twomey et al., Science 2016;353:83-86', note: 'Elucidation of AMPA receptor-stargazin complexes by cryo-electron microscopy' };
const ALBERTS = { cite: 'Alberts et al., Molecular Biology of the Cell, 6th ed., Garland Science, 2014', note: 'chapter 10, Membrane structure' };

const TXT = {
  atd: ['The amino-terminal domains (ATDs) are the top layer: four lobes arranged as two pairs (dimers), about 4 nm thick. They help the four subunits find each other and assemble; glutamate does not bind here.'],
  lbd: ['The ligand-binding domains (LBDs) are the middle layer. Each is a clamshell of two lobes, D1 (upper) and D2 (lower), with the glutamate site between them. The D1 lobes of two neighbouring subunits touch each other (the dimer interface).'],
  site: ['The glutamate binding site is a pocket between the two lobes of each clamshell. Each of the four subunits has one, so up to four glutamate molecules can bind; the more sites are filled, the more the channel tends to open.'],
  linker: ['Short flexible linkers join the lower lobe of each clamshell to the M3 helix of the gate. When a clamshell closes, its lower lobes move apart and pull the linkers taut, like a cord pulling a door open. They hang slack when the receptor is shut.'],
  m3: ['The M3 helices (one per subunit) form the gate at the top of the pore: bundled together when shut, so nothing passes. When the linkers pull, the helices splay apart and the gate opens. The movement is about half a nanometre at the top of each helix, drawn at its true size: zoom in to see it.'],
  m2: ['The M2 loop is a short helix that dips back into the membrane from the inside and lines the lower half of the pore. Its tip (dark pink) is the narrowest part, the selectivity filter, which lets small positive ions such as Na⁺ and K⁺ through. In receptors with the GluA2 subunit an edited arginine here also keeps most Ca²⁺ out.'],
  tmd: ['The transmembrane domain (TMD) sits in the lipid bilayer, about 5 nm thick. Each subunit contributes helices M1, M3 and M4 that cross it, plus the M2 loop that dips in from inside. M1 and M4 (blue) form the outside; M3 and M2 line the pore.'],
  ctail: ['Each subunit ends in a short C-terminal tail inside the cell. The tails are flexible and bind scaffold proteins in the postsynaptic density; changes to them help decide how many receptors sit at a synapse. They are drawn as short stubs.'],
  tarp: ['Auxiliary TARP proteins such as stargazin (γ-2) sit around the transmembrane domain, up to four per receptor. They make the receptor open more easily, stay open longer and desensitise more slowly, and help hold it at the synapse. One is drawn, in simplified form.'],
  glu: ['Glutamate is the neurotransmitter that opens the receptor. It is about 0.7 nm long, drawn at life size (carbon green, oxygen red, nitrogen blue). It drifts in by random thermal motion and stays bound for about a millisecond or less.'],
  na: ['Sodium ions (Na⁺, grey-blue) flow in through the open pore, one at a time, because there is far more Na⁺ outside the cell and the inside is negative. Each is drawn at life size as a hydrated ion (the ion with its shell of water), about 0.4 nm across, and only a few are shown.'],
  k: ['Potassium ions (K⁺, purple) flow out through the same pore, a little at a time: AMPA receptors let both Na⁺ and K⁺ pass, so they are non-selective cation channels. Inside the dendritic spine K⁺ is concentrated, but near rest more Na⁺ comes in than K⁺ goes out. Drawn at life size as a hydrated ion, about 0.4 nm across.'],
  bilayer: ['The lipid bilayer is the cell membrane itself: about 5 nm thick, here cut open so you see the receptor crossing it edge-on. The bracket marks the thickness. The receptor is a protein island floating in this fluid layer.'],
};
const SRC = {
  atd: [SOBOLEVSKY], lbd: [SOBOLEVSKY, ARMSTRONG], site: [ARMSTRONG, TRAYNELIS], linker: [SOBOLEVSKY, DURR], m3: [SOBOLEVSKY, DURR], m2: [SOBOLEVSKY, TRAYNELIS],
  tmd: [SOBOLEVSKY], ctail: [TRAYNELIS], tarp: [CHEN, TWOMEY], glu: [ARMSTRONG], na: [TRAYNELIS], k: [TRAYNELIS], bilayer: [ALBERTS],
};

const SP_OVERVIEW = { at: [0, 4.3 * K, -0.3 * K], r: 2.2 };
export const ampaTimeline = {
  duration: T,
  title: 'How the receptor opens',
  steps: [
    { id: 'rest', t0: 0, t1: 3.5, title: 'Resting: the gate is shut',
      text: 'With no glutamate around, the receptor is shut: the four M3 helices are bundled tightly at the top of the pore, so no ions can pass. It is drawn at true size (about 16 nm tall); the two front subunits are transparent so you can see inside.',
      highlight: ['atd', 'lbd', 'm3', 'tmd', 'm2'], focusOn: [SP_OVERVIEW],
      labels: [{ part: 'atd', text: 'amino-terminal domains (top layer)', up: -1 }, { part: 'lbd', text: 'ligand-binding domains\n(where glutamate will bind)', side: 1, up: -1 }, { part: 'm3', text: 'M3 gate: shut, bundled\n(orange)', side: -1, up: 1 }, { part: 'tmd', text: 'helices crossing the membrane', side: 1, up: 1 }],
      sources: [SOBOLEVSKY, DURR] },
    { id: 'bind', t0: 3.5, t1: 8, title: 'Glutamate binds',
      text: 'A pulse of glutamate crosses the cleft above. Each molecule wanders by random thermal motion until it finds a pocket between the two lobes of a clamshell. Drawn at life size.',
      highlight: ['glu', 'site', 'lbd'], focusOn: [{ at: [0, 6.6 * K, -0.3 * K], r: 1.9 }],
      labels: [{ part: 'glu', text: 'glutamate drifting in', up: -1, side: 1 }, { part: 'site', text: 'binding pocket (glowing)', side: -1, up: 1 }],
      sources: [ARMSTRONG, TRAYNELIS] },
    { id: 'close', t0: 8, t1: 11, title: 'The clamshells close',
      text: 'Glutamate acts like a bridge between the two lobes. As the lower lobes swing up, the lower lobes of a pair move apart from each other. The two lobes close by about 20 degrees, drawn at their true size.',
      highlight: ['lbd', 'site', 'glu'], focusOn: [{ at: [1.4 * K, 6.0 * K, -2.3 * K], r: 1.1 }],
      labels: [{ part: 'lbd', text: 'clamshell closing\naround the glutamate', up: -1, side: 1 }, { part: 'site', text: 'glutamate held in the pocket\n(glowing)', up: 1, side: 1 }],
      sources: [ARMSTRONG, SOBOLEVSKY] },
    { id: 'open', t0: 11, t1: 14, title: 'The gate opens',
      text: 'The lower lobes pull on the linkers, which pull the four M3 helices apart: the bundle splays open like an iris. Watch the cord go from slack to taut.',
      highlight: ['linker', 'm3', 'lbd'], focusOn: [{ at: [0.4 * K, 2.6 * K, -0.4 * K], r: 1.7 }],
      labels: [{ part: 'linker', text: 'linker (cord) pulled taut', up: -1, side: 1 }, { part: 'm3', text: 'M3 gate splaying open', up: 1, side: -1 }],
      sources: [SOBOLEVSKY, DURR] },
    { id: 'flow', t0: 14, t1: 19, title: 'Ions flow',
      text: 'With the gate open, Na⁺ flows in one ion at a time, down between the pairs and past the gate. A little K⁺ flows out the other way: the pore passes both, and more Na⁺ comes in than K⁺ goes out. Ions are drawn at life size (hydrated ions, about 0.4 nm across).',
      highlight: ['na', 'k', 'm2', 'm3'], focusOn: [{ at: [0, 2.2 * K, -0.3 * K], r: 2.0 }],
      labels: [{ part: 'na', text: 'Na⁺ (blue) flowing in ↓', up: -1, side: 1 }, { part: 'm2', text: 'narrowest part of the pore\n(selectivity filter)', up: 1, side: -1 }, { part: 'k', text: 'K⁺ (purple) flowing out ↑', up: 1, side: 1 }],
      sources: [TRAYNELIS, SOBOLEVSKY] },
    { id: 'desens', t0: 19, t1: 24, title: 'Desensitisation: shut again, then reset',
      text: 'If glutamate stays, the receptor shuts again on its own: the linkers go slack, so the gate closes even though glutamate is still bound. When the glutamate leaves, the clamshells reopen and the receptor resets, ready for another pulse.',
      highlight: ['lbd', 'm3', 'linker', 'glu'], focusOn: [{ at: [0, 5.0 * K, -0.3 * K], r: 2.0 }],
      labels: [{ part: 'lbd', text: 'two lobes letting go of each other\n(dimer interface separating)', up: -1, side: 1 }, { part: 'm3', text: 'gate shut again (glutamate still bound)', up: 1, side: -1 }],
      sources: [SUN, DURR, TRAYNELIS] },
  ],
};

// ---------- small helpers ----------
const hash01 = n => { n = Math.imul((n ^ 61) ^ (n >>> 16), 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };
const wrap = t => ((t % T) + T) % T;
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const rotAbout = (out, p, axis, ang) => {              // out = T(p) * R(axis, ang) * T(-p)
  _m.makeTranslation(p[0], p[1], p[2]);
  _m2.makeRotationAxis(axis, ang); _m.multiply(_m2);
  _m2.makeTranslation(-p[0], -p[1], -p[2]); out.copy(_m.multiply(_m2));
  return out;
};
const AX_Z = new THREE.Vector3(0, 0, 1);
const flipX = (p, f) => [f * p[0], p[1], p[2]];

// A tube that changes shape every frame: n tubes of `rings` rings, `radial` sides each, radius r.
class TubeSet {
  constructor(n, r, rings = 18, radial = 8) {
    this.n = n; this.r = r; this.rings = rings; this.radial = radial;
    const per = rings * (radial + 1);
    this.pos = new Float32Array(n * per * 3); this.nor = new Float32Array(n * per * 3);
    const idx = [];
    for (let k = 0; k < n; k++) for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) {
      const a = k * per + i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    this.geo.setIndex(idx);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 12);
  }
  // pts: array of `rings` Vector3
  set(k, pts) {
    const { rings, radial, r, pos, nor } = this, per = rings * (radial + 1);
    const t = new THREE.Vector3(), nm = new THREE.Vector3(0, 0, 1), bn = new THREE.Vector3();
    for (let i = 0; i < rings; i++) {
      t.subVectors(pts[Math.min(i + 1, rings - 1)], pts[Math.max(i - 1, 0)]).normalize();
      if (i === 0 && Math.abs(t.dot(nm)) > 0.9) nm.set(1, 0, 0);
      nm.addScaledVector(t, -nm.dot(t)).normalize(); bn.crossVectors(t, nm);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU, c = Math.cos(a), s = Math.sin(a), o = (k * per + i * (radial + 1) + j) * 3;
        const x = nm.x * c + bn.x * s, y = nm.y * c + bn.y * s, z = nm.z * c + bn.z * s;
        const rr = r;
        pos[o] = pts[i].x + x * rr; pos[o + 1] = pts[i].y + y * rr; pos[o + 2] = pts[i].z + z * rr;
        nor[o] = x; nor[o + 1] = y; nor[o + 2] = z;
      }
    }
  }
  flush() { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; }
}

// the paths the ions take (nm): in through the cleft between the two dimers, down the pore, out into the cell
const NA_PATH = sgn => [[sgn * 6.4, 7.4, 0.15], [sgn * 3.6, 6.7, 0.1], [sgn * 1.2, 5.4, 0], [0, 4.0, 0], [0, 2.6, 0], [0, 1.0, 0], [0, -1.05, 0], [0, -3.0, 0], [sgn * 0.4, -5.0, 0.2], [sgn * 0.9, -7.2, 0.4]];
function pathSampler(pts) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.4);
  // fraction of the path (by length) at which it passes height y (descending)
  let uGate = 0.5;
  for (let i = 0; i <= 400; i++) { const p = c.getPointAt(i / 400); if (p.y <= 2.6) { uGate = i / 400; break; } }
  return { curve: c, uGate };
}

function build(ctx) {
  const { rng } = ctx;
  const root = new THREE.Group();
  const world = new THREE.Group(); world.scale.setScalar(K); root.add(world);
  const front = new THREE.Group(), back = new THREE.Group(); back.rotation.y = Math.PI;
  world.add(front, back);
  const parts = [];
  const mk = (id, name, objects, body) => parts.push({ id, name, body, text: TXT[id][0], objects, sources: SRC[id] || [] });
  const solid = () => pastelMaterial(0xffffff, { vertexColors: true });
  const ghost = () => pastelMaterial(0xffffff, { vertexColors: true, op: 0.2, rim: 0.8 });
  const lods = [];

  // ---- the receptor: static parts (one mesh per dimer) and moving parts (one per subunit) ----
  const geoOf = {};
  const lodOf = name => (geoOf[name] ||= ampaPartLods(name));
  const place = (g, name, mat) => { const m = new THREE.Mesh(lodOf(name).lo, mat); g.add(m); m.userData.altGeometries = [lodOf(name).lo, lodOf(name).hi]; m.geometry = lodOf(name).hi; lods.push(m); return m; };
  const R = {};   // R[part] = { back: [...], front: [...] }
  const mat = {}; // one material per part and side
  for (const id of ['atd', 'lbd', 'm3', 'm2', 'tmd', 'ctail']) mat[id] = { back: solid(), front: ghost() };
  const meshesFor = (id, names) => {
    R[id] = { back: [], front: [] };
    for (const n of names) {
      R[id].back.push(place(back, n, mat[id].back));
      R[id].front.push(place(front, n, mat[id].front));
    }
  };
  meshesFor('atd', ['atd']);
  meshesFor('tmd', ['tmd']);
  meshesFor('m2', ['m2']);
  meshesFor('ctail', ['ctail']);
  // the moving parts: D1 and D2 lobes of the clamshells (the LBD) and M3 helices (the gate), subunits A and B
  const mov = { d1: { back: [], front: [] }, d2: { back: [], front: [] }, m3: { back: [], front: [] } };
  const lbdMat = { back: [solid(), solid()], front: [ghost(), ghost()] };   // [D1, D2]
  for (const sub of ['A', 'B']) {
    for (const [side, grp] of [['back', back], ['front', front]]) {
      const d1 = place(grp, `d1${sub}`, lbdMat[side][0]), d2 = place(grp, `d2${sub}`, lbdMat[side][1]), m3 = place(grp, `m3${sub}`, mat.m3[side]);
      for (const m of [d1, d2, m3]) m.matrixAutoUpdate = false;
      mov.d1[side].push(d1); mov.d2[side].push(d2); mov.m3[side].push(m3);
    }
  }
  // the linkers (S2-M3 strands): the lower lobe's nub to the top of M3, redrawn every frame
  const linkMat = { back: pastelMaterial(PCOL.linker, { r: 0.6 }), front: pastelMaterial(PCOL.linker, { r: 0.6, op: 0.25, rim: 0.8 }) };
  const links = { back: new TubeSet(2, 0.24), front: new TubeSet(2, 0.24) };
  const linkMesh = {};
  for (const [side, grp] of [['back', back], ['front', front]]) {
    const m = new THREE.Mesh(links[side].geo, linkMat[side]); m.frustumCulled = false; grp.add(m); linkMesh[side] = m;
  }
  // the TARP, beside the receptor on the right, behind the cut
  const tarpMat = solid();
  const tarp = place(world, 'tarp', tarpMat);

  // ---- the glutamate pockets (four glowing marks) and the glutamate itself ----
  const siteSet = new InstSet(new THREE.SphereGeometry(0.85, 14, 10), std(0xffe9a8, { op: 0.32, em: 0xffd36b, ei: 0.55, r: 0.4 }), 4, 16);
  const gluSet = new InstSet(glutamateGeometry(), pastelMaterial(0xffffff, { vertexColors: true, r: 0.45, em: 0x6fcf7f, ei: 0.0 }), 4, 16);
  const ionMat = (c, e) => std(c, { r: 0.3, em: e, ei: 0.6 });
  const N_NA = 4, N_K = 2, P_NA = 2.0, P_K = 2.4;
  const naSet = new InstSet(new THREE.SphereGeometry(ION_R, 12, 8), ionMat(0x8fb2e0, 0x6f98d0), N_NA, 16);
  const kSet = new InstSet(new THREE.SphereGeometry(ION_R, 12, 8), ionMat(0x9b59d0, 0x8a3fc8), N_K, 16);
  world.add(siteSet.mesh, gluSet.mesh, naSet.mesh, kSet.mesh);
  const naP = [pathSampler(NA_PATH(1)), pathSampler(NA_PATH(-1))];
  const kP = [pathSampler(NA_PATH(-1).slice().reverse()), pathSampler(NA_PATH(1).slice().reverse())];

  // ---- the lipid bilayer: heads, tails, cholesterol on two hexagonal lattices (the front half is cut away) ----
  const TARP_XZ = TARP_AT, R_TM = 4.25, R_TARP = 2.0;
  const dProt = (x, z) => Math.min(Math.hypot(x, z) - R_TM, Math.hypot(x - TARP_XZ[0], z - TARP_XZ[1]) - R_TARP);
  const sites = [];
  for (const leaf of [1, -1]) {
    for (let row = 0; row < 11; row++) {
      const z = -0.55 - row * SP * 0.866, off = (row % 2) * SP / 2 + (leaf < 0 ? SP / 4 : 0);
      for (let x = -12.9 + off; x <= 12.9; x += SP) {
        const px = x + rng.range(-0.1, 0.1), pz = z + rng.range(-0.08, 0.08);
        if (dProt(px, pz) < 0) continue;
        sites.push({ x: px, z: pz, leaf });
      }
    }
  }
  const LCOL = { PC: 0xf6bf9c, SM: 0xee9bb4, PS: 0xc7a0e6, PE: 0xa4d8c8 };
  for (const s of sites) {
    if (rng.next() < (s.leaf > 0 ? 0.3 : 0.26)) { s.type = 'CH'; continue; }
    const q = rng.next();
    s.type = s.leaf > 0 ? (q < 0.66 ? 'PC' : 'SM') : (q < 0.34 ? 'PS' : q < 0.8 ? 'PE' : 'PC');
  }
  const phos = sites.filter(s => s.type !== 'CH'), chol = sites.filter(s => s.type === 'CH');
  sites.forEach((s, k) => { s.k = k; s.psi = rng.range(0, 6.283); s.ph = [rng.range(0, 6.283), rng.range(0, 6.283), rng.range(0, 6.283), rng.range(0, 6.283)]; s.kj = rng.int(16, 44); s.kt = rng.int(9, 26); s.calm = Math.min(1, Math.max(0, dProt(s.x, s.z) / 1.3)); });
  const lipidBounds = 20;
  const heads = new InstSet(new THREE.SphereGeometry(HEAD_R, 10, 7), pastelMaterial(0xffffff, { r: 0.5 }), phos.length, lipidBounds);
  const tint = new THREE.Color();
  phos.forEach((s, i) => { tint.set(LCOL[s.type]).multiplyScalar(0.94 + 0.1 * hash01(s.k * 7 + 1)); heads.mesh.setColorAt(i, tint); });
  const nSat = phos.reduce((n, s) => n + (s.type === 'SM' ? 2 : 1), 0), nUn = phos.filter(s => s.type !== 'SM').length;
  const tailSat = new InstSet(tailGeometry('sat'), pastelMaterial(0xffffff, { vertexColors: true, r: 0.6 }), nSat, lipidBounds);
  const tailUn = new InstSet(tailGeometry('unsat'), pastelMaterial(0xffffff, { vertexColors: true, r: 0.6 }), nUn, lipidBounds);
  let isat = 0, iun = 0;
  for (const s of phos) { s.tA = isat++; if (s.type === 'SM') { s.tB = isat++; s.tBsat = true; } else s.tB = iun++; }
  const cholG = cholesterolGeometry(); cholG.scale(0.85, 0.85, 0.85);
  const cholSet = new InstSet(cholG, pastelMaterial(0xffffff, { vertexColors: true, r: 0.5 }), chol.length, lipidBounds);
  world.add(heads.mesh, tailSat.mesh, tailUn.mesh, cholSet.mesh);
  // a bracket beside the patch marking the bilayer's thickness (5 nm)
  const rod = (x0, y0, x1, y1, r = 0.07) => { const g = new THREE.CylinderGeometry(r, r, Math.hypot(x1 - x0, y1 - y0), 6); g.rotateZ(Math.atan2(-(x1 - x0), y1 - y0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); return g; };
  const bx = -11.6, hy = 2.52;
  const bracketGeos = [rod(bx, -hy, bx, hy), rod(bx - 0.5, hy, bx + 0.5, hy), rod(bx - 0.5, -hy, bx + 0.5, -hy)].map(g => g.toNonIndexed());
  const bracketG = new THREE.BufferGeometry();
  { const pos = [], nor = []; for (const g of bracketGeos) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
    bracketG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bracketG.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); }
  const bracket = new THREE.Mesh(bracketG, pastelMaterial(0x6b5f55, { r: 0.6 }));
  bracket.position.set(0, 0, 0.25);
  world.add(bracket);

  // ---- parts: objects are listed back (solid) first, so a label hangs on the visible one ----
  const both = (...lists) => lists.flatMap(l => l.back.concat(l.front));
  mk('atd', 'Amino-terminal domains (ATD)', both(R.atd));
  mk('lbd', 'Ligand-binding domains (LBD, clamshells)', both(mov.d1, mov.d2));
  mk('site', 'Glutamate binding site', [siteSet.mesh]);
  mk('linker', 'Linkers (LBD to gate)', [linkMesh.back, linkMesh.front]);
  mk('m3', 'M3 helices (the gate)', both(mov.m3));
  mk('m2', 'M2 pore loop (selectivity filter)', both(R.m2));
  mk('tmd', 'Transmembrane domain (M1, M4)', both(R.tmd));
  mk('ctail', 'C-terminal tails', both(R.ctail));
  mk('tarp', 'TARP (stargazin-like) auxiliary protein', [tarp]);
  mk('glu', 'Glutamate', [gluSet.mesh]);
  // "drifting in" rings a molecule that is still outside the pocket's glow
  parts.find(x => x.id === 'glu').anchorOk = (i, L) => /drift|cross/.test(L?.text || '') ? gluAt[i] > 0.9 : true;
  mk('na', 'Sodium ions (Na⁺)', [naSet.mesh]);
  mk('k', 'Potassium ions (K⁺)', [kSet.mesh]);
  // ion labels hang on an ion that is in or just at the pore (world units: 1 unit = 2 nm)
  { const inPore = v => 0.6 * Math.abs(v.y - 0.9); parts.find(x => x.id === 'na').anchorPenalty = inPore; parts.find(x => x.id === 'k').anchorPenalty = inPore; }
  mk('bilayer', 'Lipid bilayer (the cell membrane)', [heads.mesh, tailSat.mesh, tailUn.mesh, cholSet.mesh, bracket]);

  // ---------- per-frame update: a pure function of the loop time ----------
  const subs = [{ f: 1, sub: 0 }, { f: -1, sub: 1 }];   // A at +x, B its mirror image
  const SITEP = [[], []];                                 // site positions this frame, per side, [back, front]
  const tmpTop = new THREE.Vector3(), q1 = new THREE.Quaternion();
  const pts = Array.from({ length: 18 }, () => new THREE.Vector3());
  const siteWorld = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  function moving(s) {
    // returns nothing: writes matrices and records where each pocket and linker end is (dimer frame), then sets the meshes
    for (const { f, sub } of subs) {
      const piv = flipX(CLAM_PIVOT, f), hing = flipX(HINGE, f);
      const gAng = -f * BETA * (1 - s.intact), hAng = -f * THETA * (1 - s.closed);
      const Mg = rotAbout(new THREE.Matrix4(), piv, AX_Z, gAng);
      const Mh = rotAbout(new THREE.Matrix4(), hing, AX_Z, hAng);
      const Md2 = new THREE.Matrix4().multiplyMatrices(Mg, Mh);
      // M3: tilts about its lower end so the top moves out as the gate opens
      const bot = flipX(M3_BOTTOM, f), top0 = flipX(M3_TOP, f), top1 = flipX(M3_TOP_OPEN, f);
      _a.set(top0[0] - bot[0], top0[1] - bot[1], top0[2] - bot[2]).normalize();
      _b.set(lerp(top0[0], top1[0], s.gate) - bot[0], lerp(top0[1], top1[1], s.gate) - bot[1], lerp(top0[2], top1[2], s.gate) - bot[2]).normalize();
      q1.setFromUnitVectors(_a, _b);
      const Mm = _m.makeTranslation(bot[0], bot[1], bot[2]).multiply(_m2.makeRotationFromQuaternion(q1)).multiply(new THREE.Matrix4().makeTranslation(-bot[0], -bot[1], -bot[2])).clone();
      // the end of the linker on the lower lobe, and its end on the top of M3, in the dimer frame
      const from = new THREE.Vector3(...flipX(LINKER_FROM, f)).applyMatrix4(Md2);
      const to = tmpTop.set(...top0).applyMatrix4(Mm).clone();
      const sag = 0.55 * (1 - s.gate) + 0.06;
      const ctrl = from.clone().lerp(to, 0.5).add(new THREE.Vector3(f * 0.9 * sag, -0.5 * sag, 0.9 * sag));
      for (let i = 0; i < pts.length; i++) {
        const u = i / (pts.length - 1), a = 1 - u;
        pts[i].set(a * a * from.x + 2 * a * u * ctrl.x + u * u * to.x, a * a * from.y + 2 * a * u * ctrl.y + u * u * to.y, a * a * from.z + 2 * a * u * ctrl.z + u * u * to.z);
      }
      for (const side of ['back', 'front']) {
        mov.d1[side][sub].matrix.copy(Mg); mov.d2[side][sub].matrix.copy(Md2); mov.m3[side][sub].matrix.copy(Mm);
        mov.d1[side][sub].matrixWorldNeedsUpdate = true; mov.d2[side][sub].matrixWorldNeedsUpdate = true; mov.m3[side][sub].matrixWorldNeedsUpdate = true;
        links[side].set(sub, pts);
      }
      // the pocket rides on D1
      const sp = new THREE.Vector3(...flipX(SITE, f)).applyMatrix4(Mg);
      siteWorld[sub] = [sp.x, sp.y, sp.z];          // front dimer (z > 0)
      siteWorld[2 + sub] = [-sp.x, sp.y, -sp.z];    // back dimer, turned 180 degrees about y
    }
    links.back.flush(); links.front.flush();
  }

  const gluAt = [9, 9, 9, 9];   // how far each glutamate is from its pocket this frame (nm)
  const GLU_FROM = [[4.2, 6.2, 3.0], [-3.8, 5.4, 3.6], [-4.4, 6.8, -2.8], [3.9, 5.8, -3.4]];
  const naGate = naP.map(p => p.uGate), kGate = kP.map(p => p.uGate);
  const pv = new THREE.Vector3();
  function update(tt) {
    const t = wrap(tt), s = ampaState(t);
    moving(s);
    // glutamate pockets and the glutamate itself
    for (let k = 0; k < 4; k++) {
      const sw = siteWorld[k];
      siteSet.set(k, sw[0], sw[1], sw[2], 1, 1, 1);
      const tA = EV.arrive[0] + 0.15 * k, tB = 7.6 + 0.1 * k;
      const a = Math.min(1, Math.max(0, (t - tA) / (tB - tA))), b = seg(t, 21.9 + 0.15 * k, 23.6);
      const g0 = GLU_FROM[k], amp = 0.5 * (1 - a) + 0.5 * b + 0.03;
      const sc = GLU_SCALE * smooth(tA - 0.1, tA + 0.5, t) * (1 - smooth(23.0 + 0.1 * k, 23.85, t));
      const x = sw[0] + (1 - a) * g0[0] + b * g0[0] * 0.9 + amp * wobble(k, t, 0);
      const y = sw[1] + (1 - a) * g0[1] + b * g0[1] * 0.9 + amp * wobble(k, t, 1);
      const z = sw[2] + (1 - a) * g0[2] + b * g0[2] * 0.9 + amp * wobble(k, t, 2);
      gluAt[k] = Math.hypot(x - sw[0], y - sw[1], z - sw[2]);
      gluSet.set(k, x, y, z, sc, sc, sc, 0.9 * Math.sin(W * 3 * t + k), 1.3 * Math.sin(W * 2 * t + 2 * k) + k, 0.7 * Math.cos(W * 3 * t + k));
    }
    siteSet.flush(); gluSet.flush();
    // ions: only ions that reach the gate while it is open appear, so nothing passes a shut gate
    const flow = (set, N, period, paths, gates, dir, rad) => {
      for (let i = 0; i < N; i++) {
        const ph = t / period + i / N, n = Math.floor(ph), u = ph - n, tb = t - u * period;
        const gt = tb + gates[i % 2] * period, w = smooth(0.72, 0.98, ampaState(gt).gate);
        if (w < 0.01) { set.hide(i); continue; }
        paths[i % 2].curve.getPointAt(Math.min(0.9999, u), pv);
        const e = Math.sin(Math.PI * u) ** 0.5 * w, jit = 0.07 * (1 - Math.min(1, Math.abs(pv.y - 0.5) / 5));
        set.set(i, pv.x + rad * dir + jit * wobble(i + 3, t, 0), pv.y + jit * wobble(i + 3, t, 1), pv.z + jit * wobble(i + 3, t, 2), e, e, e);
      }
      set.flush();
    };
    flow(naSet, N_NA, P_NA, naP, naGate, 1, 0.12);
    flow(kSet, N_K, P_K, kP, kGate, -1, 0.1);
    // lipids
    writeLipids(t);
    // glow on the gate and the filter while open
    setEmissive(mat.m3.back, 0xf2a65a, 0.12 * s.gate); setEmissive(mat.m3.front, 0xf2a65a, 0.05 * s.gate);
  }
  setEmissive(mat.m3.back, 0xf2a65a, 0);

  phos.forEach((s, i) => { s.hi = i; });
  function writeLipids(t) {
    const drift = (s) => {
      const f = s.calm, ph = s.leaf > 0 ? 0 : 1.7;
      return [f * 0.5 * Math.sin(W * 2 * t + 0.45 * s.z + ph), f * 0.38 * Math.sin(W * 3 * t + 0.38 * s.x + 0.6 + ph)];
    };
    for (const s of phos) {
      const [ddx, ddz] = drift(s), j = W * s.kj * t;
      const x = s.x + ddx + 0.08 * Math.sin(j + s.ph[0]), z = s.z + ddz + 0.07 * Math.sin(j * 0.87 + s.ph[1]), y = s.leaf * HEAD_Y + 0.07 * Math.sin(j * 1.13 + s.ph[2]);
      heads.set(s.hi, x, y, z, 1);
      const c = Math.cos(s.psi), sn = Math.sin(s.psi), w = W * s.kt * t, fl = s.leaf < 0 ? Math.PI : 0;
      for (const [which, ox] of [[0, -0.2], [1, 0.2]]) {
        const ax = 0.2 * Math.sin(w + s.ph[which ? 3 : 0]) + 0.05, az = 0.2 * Math.sin(w * 1.21 + s.ph[which ? 1 : 2]) - 0.03;
        const px = x + ox * c, pz = z + ox * sn, py = y - s.leaf * 0.38;
        const set = which === 0 || s.tBsat ? tailSat : tailUn, idx = which === 0 ? s.tA : s.tB;
        set.set(idx, px, py, pz, 1, 1, 1, ax, s.psi, az + fl);
      }
    }
    chol.forEach((s, i) => {
      const [ddx, ddz] = drift(s), j = W * s.kj * t;
      cholSet.set(i, s.x + ddx + 0.06 * Math.sin(j + s.ph[0]), s.leaf * 1.62 + 0.05 * Math.sin(j * 1.1 + s.ph[1]), s.z + ddz + 0.05 * Math.sin(j * 0.9 + s.ph[2]),
        1, 1, 1, 0.05 * Math.sin(W * s.kt * t + s.ph[3]), s.psi, 0.06 * Math.sin(W * s.kt * t * 1.2 + s.ph[0]) + (s.leaf < 0 ? Math.PI : 0));
    });
    for (const set of [heads, tailSat, tailUn, cholSet]) set.flush();
  }
  update(0);

  const cv = openCurve(240), tEnd = T;
  const panel = [{
    kind: 'trace', id: 'open', title: 'Open probability over one cycle', xLabel: 'time in the loop (s, slowed)', yLabel: 'fraction',
    xRange: [0, tEnd], yRange: [0, 1.05], xTicks: [0, 6, 12, 18, 24], yTicks: [0, 0.5, 1], height: 126,
    series: [{ label: 'gate open', color: '#c0622f', x: cv.x, y: cv.gate }, { label: 'clamshell closed', color: '#6a7fd0', x: cv.x, y: cv.closed }, { label: 'dimer interface intact', color: '#8a8a8a', x: cv.x, y: cv.intact }],
    note: 'Illustrative: the same scripted numbers that drive the picture, not measured data. In life the whole sequence takes milliseconds.',
    cursorAt: tl => wrap(tl),
  }];
  // Detail is chosen per protein by the pixel rule (engine/detail.js): every receptor mesh is one instance of one detail group; the
  // engine calls detail.view each frame with the real camera, and `apply` gives each mesh its high or low geometry. They start at high.
  const built = { root, parts, update, setLayer() {}, panel, lodGroups: [], lodMeshes: lods, dispose() { detail.unregister(groupName); } };
  const groupName = `ampa:${++built_n}`;
  const centre = new THREE.Vector3(), nLods = lods.length;
  const trisOf = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const radii = Float32Array.from(lods, m => { const g = m.userData.altGeometries[1]; g.computeBoundingSphere(); return g.boundingSphere.radius * K; });
  const sumTris = k => lods.reduce((n, m) => n + trisOf(m.userData.altGeometries[k]), 0) / nLods;
  const group = {
    name: groupName, count: nLods, radius: radii, featureSize: ampaPartFeature() * K, triangles: [sumTris(1), sumTris(0)],
    // the mesh's true place: the middle of its high geometry through the mesh's own matrix (the moving parts change it each frame)
    position(i, out) {
      const m = lods[i], g = m.userData.altGeometries[1];
      m.updateWorldMatrix(true, false);
      if (!g.boundingSphere) g.computeBoundingSphere();
      centre.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld);
      out.x = centre.x; out.y = centre.y; out.z = centre.z;
    },
    thresholds: (fov, viewPx) => [switchDistance(ampaPartFeature() * K, ERROR_PX, fov, viewPx)],
    apply(lv) { for (let i = 0; i < nLods; i++) { const m = lods[i]; m.geometry = m.userData.altGeometries[lv[i] ? 0 : 1]; } },
  };
  built.lodGroups.push(group); detail.register(group, built);
  return built;
}

register({
  id: 'ampa', name: 'AMPA receptor', parent: 'synapse',
  text: 'One AMPA receptor, 25 nm across, at true size and cut open: four subunits, each with an amino-terminal domain, a clamshell that binds glutamate, and helices in the membrane around a central pore. Press play, or step through the six stages: glutamate binds, the clamshells close, the gate opens, ions flow, and the receptor desensitises. The two front subunits are drawn transparent; movements, glutamate and ions are enlarged so they show.',
  what: 'one AMPA receptor cut open through the middle. The cell membrane runs across the middle: the outside of the cell (the cleft, where glutamate arrives) is above and the inside of the dendritic spine below. The two front subunits are drawn transparent so the whole receptor and its pore show.',
  legend: { title: 'Colours', items: [['#b9cdf6', 'amino-terminal domains'], ['#c9bff2', 'clamshell, upper lobe'], ['#e3b9ee', 'clamshell, lower lobe'], ['#f0a95a', 'M3 gate helices'], ['#e77d93', 'M2 pore loop'], ['#8fb9ea', 'M1 and M4 helices'], ['#d9c9a2', 'linkers'], ['#b5dba9', 'TARP'], ['#8fb2e0', 'Na⁺'], ['#9b59d0', 'K⁺']] },
  regions: [
    { at: [-6, 5.2, 0], text: 'outside the cell (the cleft)', steps: ['rest', 'bind', 'open', 'flow', 'desens'] },
    { at: [-6, -3.4, 0], text: 'inside the dendritic spine', steps: ['rest', 'open', 'flow', 'desens'] },
    { at: [-3, 4.6, 0], text: 'outside the cell', steps: ['close'] },
  ],
  span: VIEWS.ampa.span,
  anchor: anchorFor('synapse', 'ampa', AMPA_ANCHOR),
  camera: { ...VIEWS.ampa.camera, minDist: 1.0, maxDist: 40 },
  nav: {
    // built extent from lipid lattice (-12.9..12.9 nm, 11 rows) and AMPA receptor (~13.6 x 8.9 x 6.9 units = 27.2 x 17.8 x 13.7 nm), +x/+z extended to 1.7x zoom-out
    bounds: { min: [-8.0, -2.6, -5.2], max: [14.5, 8.0, 34.0] },
  },
  limits: { minAzimuth: -1.15, maxAzimuth: 1.15, minPolar: 0.95, maxPolar: 1.95 },
  fitWidth: 12,
  build,
  timeline: ampaTimeline,
});
