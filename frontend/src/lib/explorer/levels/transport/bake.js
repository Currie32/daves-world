// Level "Transport on a microtubule" (a stretch of one axon microtubule, motors and tau, at true size) as a level package: this file
// runs the generators once, in Node, and returns the scene as buffers (levels/bake.js encodes them). The browser never runs this
// code; levels/transport/runtime.js builds the three.js objects from the decoded package and animates them.
//
// 1 unit = 10 nm. The scene is built in a frame (x, y, z) that anchor.js takes from the parent ("Inside a neuron"): y along the
// microtubule towards its plus end, x the way the parent hangs the cargo vesicle off it, z along the viewing axis. The runtime puts
// that frame into the scene with one matrix; here everything is in frame coordinates (nanometres while generating, units in the buffers).
//
// What is the same as in the parent ("Inside a neuron", places/neuronCell.js): the microtubule (25 nm wide, the parent's green),
// a cargo vesicle (the radius of the parent's axon cargo, the parent's pink, hung the parent's distance off the microtubule:
// 12.5 nm + 60 nm + its radius), the kinesin (the parent's purple), the neurofilaments (the parent's own filaments that pass through
// this box, the parent's lilac), the anchor point on the parent's microtubule, the orientation and the viewing direction.
// New here (own colours, named in the legend): dynein, dynactin, tau, phosphate groups, tau filaments, ATP.
//
// Facts and sizes, with their sources, are in src/knowledge/parts/transport.json and sources.json: tubulin monomers about 4 nm and
// dimers 8 nm (Nogales 1998); 13 protofilaments, 25 nm outer and 15 nm inner diameter, B-lattice with a seam, beta-tubulin at the
// plus end (Desai & Mitchison 1997); kinesin a rod about 80 nm long with two heads and a fan-like tail (Hirokawa 1989); dynein heads
// are rings of six AAA+ modules about 13 nm wide with a stalk to the microtubule (Carter 2011); dynactin a filament about 37 nm long
// (Urnavicius 2015); tau lies along the outer ridge of the protofilaments across tubulin interfaces (Kellogg 2018); a paired helical
// filament is two C-shaped protofilaments of tau, twisting, with a crossover about every 65 to 80 nm (Fitzpatrick 2017).
// Drawn without a source for the exact figure (said so in the text): the lengths of tau's free part and of the dynein stalk and
// tail, the shape of the kinesin tail fan, the positions of the tau molecules (a seeded sample).
//
// Names, texts, sources and standard ids of the parts are in src/knowledge/parts/transport.json; this file only says which objects
// each part is (the bake joins the two).
import * as THREE from 'three';
import { blobGeometry, ellipsoid } from '../../kit/blobs.js';
import { createRng } from '../../rng.js';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { COL as PARENT, LAYOUT } from '../../places/neuronCell.js';
import { ca1, DS } from '../../kit/pyramidal.js';
import { PAL } from '../../kit/neuronMesh.js';
import { kinesinAt, kinesinSiteAt, dyneinAt, siteY, SLOW } from '../../models/kinesin.js';
import { sourceRefs } from '../refs.js';
import { TRANSPORT_ANCHOR } from './anchor.js';
import { vesicleLean, clearOfMotors } from './anchorMath.js';

const U = 0.1;                       // scene units per nm
const DURATION = 30;
const NPF = 13, RISE = 12 / 13;      // protofilaments; the shift (nm) between neighbours: three monomers over thirteen protofilaments (the helix that makes the seam)
const MT_R = 12.5;                   // nm, outer radius: the parent draws 0.0125 um
const HALF = 300;                    // nm: the microtubule runs 300 nm each way from the anchor
const R_GAP = 60;                    // nm from the microtubule surface to the vesicle surface: the parent's 0.06 um
const R_VES = TRANSPORT_ANCHOR.radius * 1000;   // nm: the parent's axon cargo
const R_VES_D = 40;                  // nm: the dynein cargo (the parent's cargo radii run 32 to 48 nm)
const D_VES = MT_R + R_GAP + R_VES;  // nm from the axis to the centre of the kinesin vesicle
const D_VES_D = MT_R + R_GAP + R_VES_D;
const PF_K = 0, PF_D = 7;            // the protofilament the kinesin walks on (facing its vesicle, +x) and dynein's (the opposite face, turned one protofilament so that no parent neurofilament runs through its vesicle)
const phiOf = k => (2 * Math.PI * k) / NPF;
const pfShift = k => RISE * k;

// ---------- the same colours as the parent, and the new ones ----------
const scale = (hex, f) => { const c = new THREE.Color(hex); return new THREE.Color(Math.min(1, c.r * f), Math.min(1, c.g * f), Math.min(1, c.b * f)).getHex(); };
const COLORS = {
  mt: PARENT.mt, alpha: scale(PARENT.mt, 1.08), beta: scale(PARENT.mt, 0.92),   // alpha a little lighter, beta a little darker: their mean is the parent's green
  cargo: PARENT.cargo, motor: PARENT.motor, nf: PARENT.nf,
  dynein: 0xd89a52, dynactin: 0xe0c27a, tau: 0x6f93c9, phos: 0xc94b4b, phf: 0x4a6aa8, atp: 0xf2c14e, adp: 0xb08a3a,
};
const hex = c => '#' + new THREE.Color(c).getHexString();

// ---------- geometry helpers ----------
function meshOf(name, geo) {
  const a = geo.attributes, m = { name, position: a.position.array, normal: a.normal.array };
  if (a.color) m.color = a.color.array;
  if (geo.index) m.index = geo.index.array;
  return m;
}
// a blob in nanometres -> scene units, with its bounding box centred (or its base at the origin: `base`)
function blobUnits(spec, cell, { base = false } = {}) {
  const g = blobGeometry(spec, cell);
  g.computeBoundingBox();
  const b = g.boundingBox, c = b.getCenter(new THREE.Vector3());
  g.translate(-c.x, base ? -b.min.y : -c.y, -c.z);
  g.scale(U, U, U);
  g.computeBoundingBox();
  return g;
}
const WHITE = 0xffffff;
const LUMP = { sigma: 0.6, ao: 0.3 };

// one tubulin monomer: x across the protofilament, y out from the axis, z along it (towards the plus end); about 4.6 x 4.7 x 4.4 nm
const tubulin = seed => blobUnits({ seed, ...LUMP, domains: [{ env: ellipsoid([0, 0, 0], [1.95, 2.2, 1.65]), r: [0.8, 1.0], color: WHITE }] }, 0.8);
// a kinesin motor domain (head): x across, y out (away from the microtubule), z along it. About 4.4 x 4 x 6.6 nm, with a small nub where the neck linker leaves
const kinHead = () => blobUnits({ seed: 31, ...LUMP, domains: [{ env: ellipsoid([0, 0, 0], [1.7, 1.5, 2.7]), r: [0.7, 0.9], color: WHITE }, { env: ellipsoid([0.2, 1.9, 1.5], [0.7, 0.7, 0.7]), r: [0.5, 0.6], n: 5, margin: 0, color: WHITE }] }, 0.45);
// one unit of a coiled coil (two helices wound round each other), 5 nm long along +y from the origin, about 2.4 nm across
function coiledCoil(seed, len = 5) {
  const spheres = [];
  const n = Math.round(len / 0.35);
  for (let s = 0; s < 2; s++) for (let i = 0; i <= n; i++) { const u = i / n, a = s * Math.PI + u * len / 3.2 * Math.PI * 2; spheres.push([Math.cos(a) * 0.6, u * len, Math.sin(a) * 0.6, 0.5]); }
  const g = blobGeometry({ seed, sigma: 0.6, ao: 0.15, domains: [{ spheres, color: WHITE }] }, 0.3);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y, 0);
  g.scale(U, U, U);
  return g;
}
// the fan-like tail of kinesin: an apex at the origin with three fingers opening towards +y, 8 nm long
function kinTail() {
  const spheres = [], fingers = [[-0.55, 0.15], [0, 0], [0.55, -0.15]];
  fingers.forEach(([ang, tw], k) => { for (let i = 0; i <= 12; i++) { const u = i / 12, y = 0.6 + u * 7.4, w = Math.sin(ang) * u * 3.4; spheres.push([w, y, Math.sin(tw * 4 + k) * 0.5 * u, 0.55 - 0.1 * u]); } });
  spheres.push([0, 0.5, 0, 0.9]);
  return blobUnits({ seed: 33, ...LUMP, domains: [{ spheres, color: WHITE }, { env: ellipsoid([0, 7.4, 0], [1.2, 0.8, 1.2]), r: [0.5, 0.6], n: 6, margin: 0, color: WHITE }] }, 0.4, { base: true });
}
// the motor ring of dynein: six AAA+ modules round a ring, about 13 nm across and 5 nm thick; the ring's axis is z
const dynRing = () => blobUnits({ seed: 41, sigma: 0.6, ao: 0.3, domains: Array.from({ length: 6 }, (_, k) => { const a = k * Math.PI / 3; return { env: ellipsoid([Math.cos(a) * 4.0, Math.sin(a) * 4.0, 0], [1.7, 1.7, 1.55]), r: [0.7, 0.9], color: WHITE }; }) }, 0.5);
// the microtubule-binding domain at the end of the stalk: a small lump about 3 nm
const dynMtbd = () => blobUnits({ seed: 42, ...LUMP, domains: [{ env: ellipsoid([0, 0, 0], [0.8, 0.8, 0.9]), r: [0.55, 0.7], n: 8, margin: 0, color: WHITE }] }, 0.4);
// dynactin's core: a filament of nine subunits (twisting a little) about 37 nm long along y, with a bulkier end
function dynactin() {
  const doms = [];
  for (let i = 0; i < 9; i++) { const y = -16 + i * 4.0, a = i * 1.1; doms.push({ env: ellipsoid([Math.cos(a) * 0.9, y, Math.sin(a) * 0.9], [1.9, 1.9, 1.9]), r: [0.7, 0.9], color: WHITE }); }
  doms.push({ env: ellipsoid([0, 18.5, 0], [2.4, 2.2, 2.4]), r: [0.8, 1.0], color: WHITE });
  return blobUnits({ seed: 43, ...LUMP, domains: doms }, 0.55);
}
// tau's bound part: a thin strand 25 nm long along y
function tauBound() {
  const spheres = [];
  for (let i = 0; i <= 50; i++) spheres.push([0, -12.5 + i * 0.5, 0, 0.52]);
  return blobUnits({ seed: 51, sigma: 0.6, ao: 0.1, domains: [{ spheres, color: WHITE }] }, 0.3);
}
// a paired helical filament about 100 nm long along y: two C-shaped strands (back to back, openings outwards) that twist; a crossover (the narrowest
// view) every 70 nm, so the twist is 180 degrees per 70 nm
function phfGeometry() {
  const spheres = [], len = 100, crossover = 70, d = 3.3, a = 2.7;
  for (let y = -len / 2; y <= len / 2 + 1e-9; y += 0.6) {
    const th = Math.PI * y / crossover;
    for (let s = 0; s < 2; s++) {
      const open = th + s * Math.PI, cx = Math.cos(open) * d, cz = Math.sin(open) * d;
      for (let k = 0; k <= 13; k++) { const ang = open + (50 + (260 * k) / 13) * Math.PI / 180; spheres.push([cx + Math.cos(ang) * a, y, cz + Math.sin(ang) * a, 0.5]); }
    }
  }
  return blobUnits({ seed: 61, sigma: 0.6, ao: 0.2, domains: [{ spheres, color: WHITE }] }, 0.5);
}
function sphereGeo(w = 14, h = 10) { const g = new THREE.SphereGeometry(1, w, h); g.deleteAttribute('uv'); return g; }
function rodGeo() { const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false); g.translate(0, 0.5, 0); g.deleteAttribute('uv'); return g; }

// ---------- the microtubule: 13 protofilaments of alpha and beta tubulin, B lattice with a seam ----------
function lattice(rho, rng) {
  const A = [], B = [];
  for (let k = 0; k < NPF; k++) {
    const phi = phiOf(k);
    for (let j = -90; j <= 90; j++) {
      const y = 4 * j + pfShift(k);
      if (Math.abs(y) > HALF) continue;
      const list = j % 2 === 0 ? A : B;   // alpha at even j, beta at odd j: beta is the plus-end side of each dimer
      list.push(rho * Math.cos(phi) * U, y * U, rho * Math.sin(phi) * U, phi, 1 + rng.range(-0.05, 0.05));
    }
  }
  return [Float32Array.from(A), Float32Array.from(B)];
}

// ---------- tau: bound strands on the ridges and their waving free parts ----------
const NB = 20, BEAD_STEP = 1.3;     // beads in a free part; nm between beads
function tauMolecules(rng, patchY, kinLaneClear) {
  const list = [];
  const ridge = k => phiOf(k) + Math.PI / NPF;   // the ridge between protofilament k and k + 1
  const add = (k, y0, patch) => {
    const phi = ridge(k), r0 = MT_R + 0.6, yEnd = y0 + 12.5;
    const rhat = [Math.cos(phi), 0, Math.sin(phi)];
    const that = [-Math.sin(phi), 0, Math.cos(phi)];
    const beads = []; let p = [rhat[0] * r0, yEnd, rhat[2] * r0], dir = [rhat[0], 0.25, rhat[2]];
    for (let b = 0; b < NB; b++) {
      const u = rng.unit();
      dir = dir.map((x, i) => x + 0.65 * u[i] + (i === 1 ? 0 : 0.18 * rhat[i]));
      const l = Math.hypot(...dir); dir = dir.map(x => x / l);
      p = p.map((x, i) => x + dir[i] * BEAD_STEP);
      beads.push({ p: p.slice(), phase: rng.range(0, 6.28), amp: 0.12 + 0.55 * (b / NB) });
    }
    void that;
    list.push({ k, phi, y0, centre: [rhat[0] * r0, y0 + 12.5, rhat[2] * r0], beads, patch });
  };
  // the patch: crowded round the kinesin's protofilament, at and beyond the point the walker has reached
  const patchK = [NPF - 1, 0, 1, NPF - 1, 0, 1, 2];
  patchK.forEach((k, i) => add(k, patchY - 8 + i * 6 + rng.range(-2, 2), true));
  // elsewhere: single molecules on the ridges the motors do not use
  const free = [2, 3, 4, 9, 10, 11];
  const taken = new Map();
  for (let i = 0; i < 10; i++) {
    for (let tries = 0; tries < 40; tries++) {
      const k = rng.pick(free), y0 = rng.range(-HALF + 40, HALF - 40);
      if (Math.abs(y0 - patchY) < 70) continue;
      if ((taken.get(k) || []).some(y => Math.abs(y - y0) < 45)) continue;
      taken.set(k, [...(taken.get(k) || []), y0]);
      add(k, y0, false);
      break;
    }
  }
  void kinLaneClear;
  return list;
}


// The axon's wall behind the microtubule, as "Inside a neuron" shows it after its cut (everything in front of z = 0 is gone): the inside
// face of the far half of the membrane. A straight open tube along the parent's own axon centre line at the anchor, with the parent's
// radius there, 900 nm of it; the cut edge (a 5 nm line) lies beyond the default view. Frame coordinates in the buffer, units.
function axonWall() {
  const { at, frame } = TRANSPORT_ANCHOR, ax = ca1().axon;
  let best = null;
  for (let i = 0; i < ax.n - 1; i++) {
    const a = [0, 1, 2].map(k => ax.P[i * 3 + k]), b = [0, 1, 2].map(k => ax.P[i * 3 + 3 + k]), d = [0, 1, 2].map(k => b[k] - a[k]), L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const t = Math.min(1, Math.max(0, ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1] + (at[2] - a[2]) * d[2]) / L2));
    const c = [0, 1, 2].map(k => a[k] + d[k] * t), dist = Math.hypot(c[0] - at[0], c[1] - at[1], c[2] - at[2]);
    if (!best || dist < best.dist) best = { dist, c, dir: d, r: ax.R[i] + (ax.R[i + 1] - ax.R[i]) * t };
  }
  const toF = v => frame.map(f => v[0] * f[0] + v[1] * f[1] + v[2] * f[2]);
  const centre = toF([best.c[0] - at[0], best.c[1] - at[1], best.c[2] - at[2]]).map(x => x * 1000);   // nm
  const dirF = toF(best.dir), dl = Math.hypot(...dirF), axis = new THREE.Vector3(...dirF.map(x => x / dl));
  if (axis.y < 0) axis.negate();
  const R = best.r * 1000;   // nm
  const g = new THREE.CylinderGeometry(R, R, 900, 72, 1, true);
  g.deleteAttribute('uv');
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis));
  g.translate(centre[0], centre[1], centre[2]);
  g.scale(U, U, U);
  void DS;
  return { geo: g, radius: R, centre };
}

// ---------- the timeline ----------
function build() {
  const rng = createRng('transport');
  const { frame } = TRANSPORT_ANCHOR;
  const W = (x, y, z) => [0, 1, 2].map(i => frame[0][i] * x + frame[1][i] * y + frame[2][i] * z);   // frame (units) -> scene
  const meshes = [], arrays = [];
  const mesh = (name, geo) => { meshes.push(meshOf(name, geo)); geo.dispose(); };

  // ----- the axon's wall -----
  const wall = axonWall();
  mesh('axon:wall', wall.geo);

  // ----- the microtubule -----
  const ga = tubulin(3), gb = tubulin(4);
  for (const g of [ga, gb]) g.computeBoundingBox();
  const ext = g => g.boundingBox;
  const radialHalf = (Math.abs(ext(ga).max.y) + Math.abs(ext(gb).max.y)) / 2 / U;   // nm
  const rho = MT_R - radialHalf;                  // the protofilament centre radius that makes the outer radius 12.5 nm
  const axialA = (ext(ga).max.z - ext(ga).min.z) / U, axialB = (ext(gb).max.z - ext(gb).min.z) / U;
  mesh('tub:a', ga); mesh('tub:b', gb);
  const [la, lb] = lattice(rho, createRng('transport-lattice'));
  arrays.push({ name: 'tub:a', data: la, itemSize: 5 }, { name: 'tub:b', data: lb, itemSize: 5 });

  // ----- kinesin -----
  mesh('kin:head', kinHead());
  mesh('kin:cc', coiledCoil(35));
  mesh('kin:tail', kinTail());
  // the molecule's shape. It stands 11 nm above the microtubule surface to the junction of its two necks, then a straight stalk to the
  // tail, which holds the vesicle. The vesicle hangs the parent's 60 nm off the surface, so a stalk that makes the molecule 80 nm long
  // (Hirokawa 1989) must lean back by `lean` nm: the vesicle trails behind the heads.
  const JR = MT_R + 11, TAIL = 8, LEN = 80, HEADS = 11;
  const stalk = LEN - HEADS - TAIL;
  const lean = vesicleLean(R_VES);   // |junction to vesicle centre| = stalk + tail + vesicle radius (anchorMath.js: the parent draws the vesicle there too)
  const kin = { pf: PF_K, headRadial: MT_R + 2.0, junctionRadial: JR, lean, stalk, tail: TAIL, length: LEN, headsHeight: HEADS, vesicleRadius: R_VES, vesicleCentre: D_VES };

  // ----- vesicles -----
  mesh('vesicle', sphereGeo(56, 36));
  // ----- ATP -----
  mesh('atp', sphereGeo(14, 10));
  // ----- dynein -----
  mesh('dyn:ring', dynRing()); mesh('dyn:mtbd', dynMtbd()); mesh('dynactin', dynactin());
  const dyn = { pf: PF_D, mtbdRadial: MT_R + 2, stalkLen: 15, stalkTilt: 25, ringRadius: 6.5, ringRadial: 0, dynactinRadial: D_VES_D - R_VES_D - 5, vesicleRadius: R_VES_D, vesicleCentre: D_VES_D, tailFrom: 6.5 };

  // ----- tau -----
  mesh('tau:bound', tauBound());
  mesh('sph', sphereGeo(10, 8));
  const letGo = kinesinSiteAt(24.5, {});   // the front head's site when the picture time is 24.5 s: the tau patch is there
  const patchY = siteY(letGo);
  const taus = tauMolecules(rng, patchY, true);
  const tauCentres = new Float32Array(taus.length * 4), tauBeads = new Float32Array(taus.length * NB * 5);
  taus.forEach((m, i) => {
    tauCentres.set([m.centre[0] * U, m.centre[1] * U, m.centre[2] * U, m.phi], i * 4);
    m.beads.forEach((b, j) => tauBeads.set([b.p[0] * U, b.p[1] * U, b.p[2] * U, b.phase, b.amp * U], (i * NB + j) * 5));
  });
  arrays.push({ name: 'tau:bound', data: tauCentres, itemSize: 4 }, { name: 'tau:beads', data: tauBeads, itemSize: 5 });
  // the Alzheimer's layer keeps three bound molecules, far from the patch: the first three single molecules
  const tauAd = taus.map((m, i) => [m, i]).filter(([m]) => !m.patch).slice(0, 3).map(([, i]) => i);

  // ----- phosphorylated tau: free chains round the microtubule near the tangle, with phosphate groups on some beads -----
  const NP = 6, PB = 22;
  const pBeads = new Float32Array(NP * PB * 5), pDots = [];
  const prng = createRng('transport-ptau');
  for (let m = 0; m < NP; m++) {
    const ang = prng.range(0, 6.28), rad = prng.range(26, 60), y0 = patchY + prng.range(-70, 60);
    let p = [Math.cos(ang) * rad, y0, Math.sin(ang) * rad], dir = prng.unit();
    for (let b = 0; b < PB; b++) {
      const u = prng.unit();
      dir = dir.map((x, i) => x + 0.6 * u[i]); const l = Math.hypot(...dir); dir = dir.map(x => x / l);
      p = p.map((x, i) => x + dir[i] * BEAD_STEP);
      pBeads.set([p[0] * U, p[1] * U, p[2] * U, prng.range(0, 6.28), (0.18 + 0.45 * (b / PB)) * U * 3], (m * PB + b) * 5);
      if (b % 3 === 1) { const o = prng.unit(); pDots.push(m * PB + b, o[0] * 0.9 * U, o[1] * 0.9 * U, o[2] * 0.9 * U); }
    }
  }
  arrays.push({ name: 'ptau:beads', data: pBeads, itemSize: 5 }, { name: 'ptau:phos', data: Float32Array.from(pDots), itemSize: 4 });
  // the filament lies beside the microtubule, behind it and to the dynein side, along the microtubule (y)
  mesh('phf', phfGeometry());
  const phfAt = [Math.cos(235 * Math.PI / 180) * 40 * U, (patchY + 5) * U, Math.sin(235 * Math.PI / 180) * 40 * U];

  // ----- neurofilaments: the parent's own filaments that pass through this box, as the parent draws them (10 nm rods) -----
  mesh('nf:rod', rodGeo());
  const nf = parentFilaments();
  arrays.push({ name: 'nf:rods', data: nf.data, itemSize: 6 });

  // ----- parts: which objects each is (a part that names another part's objects comes first: a click picks the later, more specific one) -----
  const parts = [
    { id: 'membrane', objects: ['axon:wall'] },
    { id: 'microtubule', objects: ['tub:a', 'tub:b'] },
    { id: 'alpha', objects: ['tub:a'] },
    { id: 'beta', objects: ['tub:b'] },
    { id: 'kinesin', objects: ['kin:head', 'kin:neck', 'kin:stalk', 'kin:tail'] },
    { id: 'atp', objects: ['atp'] },
    { id: 'vesicle', objects: ['vesicle'] },
    { id: 'dynein', objects: ['dyn:ring', 'dyn:mtbd', 'dyn:stalk', 'dyn:tail'] },
    { id: 'dynactin', objects: ['dynactin'] },
    { id: 'vesicle-dynein', objects: ['vesicleD'] },
    { id: 'tau', objects: ['tau:bound', 'tau:beads'] },
    { id: 'ptau', objects: ['ptau:beads', 'ptau:phos'] },
    { id: 'phf', objects: ['phf'] },
    { id: 'nf', objects: ['nf'] },
  ];

  const r6 = x => Math.round(x * 1e6) / 1e6;
  const extra = {
    frame: frame.map(v => v.map(r6)),
    colors: COLORS, slow: SLOW, kinStart: -9, dynStart: 8, letGo,
    mt: { radius: MT_R, rho, half: HALF, protofilaments: NPF, axialA, axialB, rise: RISE, lumen: 15 },
    kin, dyn, tau: { count: taus.length, beads: NB, ad: tauAd, step: BEAD_STEP }, ptau: { chains: NP, beads: PB },
    phf: { at: phfAt, length: 100, crossover: 70 },
    nf: { rods: nf.count, radius: 5 },
    adOnly: ['ptau', 'phf'],
    wall: { radius: wall.radius, centre: wall.centre, color: new THREE.Color(PAL.axon.real[0]).lerp(new THREE.Color(PAL.axon.real[1]), 0.1).getHex(), clip: -TRANSPORT_ANCHOR.at[2] * 100 },   // clip: where the parent's cut (z = 0) is in this scene, in units
    patchY,
    flip: TRANSPORT_ANCHOR.dir[1] < 0,   // true: the plus end points down the screen
    anchor: { mt: TRANSPORT_ANCHOR.mt, seg: TRANSPORT_ANCHOR.seg, cargo: TRANSPORT_ANCHOR.cargo, vesicleRadius: R_VES, vesicleRadiusD: R_VES_D, gap: R_GAP },
    kinOpts: { startSite: -9, letGoSite: letGo }, dynOpts: { startSite: 8 },
  };
  return { meshes, arrays, parts, extra, W, patchY, taus };
}

// The parent's neurofilaments (LAYOUT.nfs) that pass through this box, kept where the parent's cut leaves them in view (z <= 0) and
// where they clear the drawn motors and vesicles. Segments in frame coordinates, units.
function parentFilaments() {
  const { at, frame } = TRANSPORT_ANCHOR;
  const toFrame = p => { const d = [p[0] - at[0], p[1] - at[1], p[2] - at[2]]; return frame.map(f => (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) * 1000); };   // nm
  const box = { x: 320, y: HALF, z: 260 };
  const segs = [];
  const clear = p => clearOfMotors(p, R_VES, R_VES_D, PF_D);   // nm: away from both vesicles and their motors
  LAYOUT.nfs.forEach(f => {
    if (f.branch !== 'axon') return;
    for (let i = 0; i < f.pts.length - 1; i++) {
      const a = f.pts[i], b = f.pts[i + 1];
      if (a[2] > 0 && b[2] > 0) continue;               // cut away in the parent
      const A = toFrame(a), B = toFrame(b);
      if ((Math.abs(A[1]) > HALF * 2 && Math.abs(B[1]) > HALF * 2)) continue;
      // clip to the box in y
      let t0 = 0, t1 = 1;
      const dy = B[1] - A[1];
      if (Math.abs(dy) > 1e-9) { const ta = (-HALF - A[1]) / dy, tb = (HALF - A[1]) / dy; t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb)); }
      if (t1 <= t0) continue;
      const P = t => [0, 1, 2].map(k => A[k] + (B[k] - A[k]) * t);
      const p0 = P(t0), p1 = P(t1);
      if (Math.abs(p0[0]) > box.x && Math.abs(p1[0]) > box.x) continue;
      if (Math.abs(p0[2]) > box.z && Math.abs(p1[2]) > box.z) continue;
      // keep the part of the segment that is clear, tested at a few points (a few nm each)
      const N = 12;
      for (let s = 0; s < N; s++) {
        const q0 = [0, 1, 2].map(k => p0[k] + (p1[k] - p0[k]) * s / N), q1 = [0, 1, 2].map(k => p0[k] + (p1[k] - p0[k]) * (s + 1) / N);
        const m = q0.map((v, k) => (v + q1[k]) / 2);
        if (!clear(m)) continue;
        // and in front of the cut plane the parent applies: z (scene) must stay <= 0
        const world = [0, 1, 2].map(k => at[k] * 1 + (frame[0][k] * m[0] + frame[1][k] * m[1] + frame[2][k] * m[2]) / 1000);
        if (world[2] > 0) continue;
        segs.push(q0[0] * U, q0[1] * U, q0[2] * U, q1[0] * U, q1[1] * U, q1[2] * U);
      }
    }
  });
  return { data: Float32Array.from(segs), count: segs.length / 6 };
}

// ---------- the place descriptor: what the registry and the engine need before the package is loaded ----------
function placeDescriptor(g) {
  const { W, patchY } = g;
  const spot = (at, dist) => ({ at, r: dist / 9.2 });
  const down = g.extra.flip;   // the plus end points down the screen
  const kinHealthy = g.extra.kinOpts, dynOpts = g.extra.dynOpts;
  // the Alzheimer layer's kinesin waits further back along the lattice (it stalls), so its vesicle sits higher: frame step 2 on it there
  const yKad = kinesinAt(10.5 / SLOW, { stall: true, startSite: kinHealthy.startSite }).centre;
  const yK = kinesinAt(10.5 / SLOW, kinHealthy).centre, yD = dyneinAt(19 / SLOW, dynOpts).centre + pfShift(PF_D);
  const timeline = {
    duration: DURATION,
    title: 'Transport on a microtubule',
    steps: attachKnowledge('transport', [
      { id: 'track', t0: 0, t1: 6, title: 'The track: a microtubule',
        text: 'A microtubule is the track the motors walk on: a tube of 13 strands (protofilaments), each a chain of α-tubulin and β-tubulin (two shades of green), 25 nm wide. All the β ends point the same way, so the track has a direction, with a plus end and a minus end. In an axon every plus end points away from the cell body. All sizes are true; the motion in the next steps is slowed about 100 times.',
        ad: 'The track is drawn the same. In Alzheimer\'s, tau that has lost its grip is thought to make microtubules less stable, but how far that happens inside neurons is uncertain.',
        highlight: ['microtubule', 'alpha', 'beta', 'kinesin', 'vesicle'], focusOn: [spot(W(0.4, 0, 0), 20)],
        labels: [
          { part: 'microtubule', text: 'microtubule: a tube 25 nm wide', side: -1, up: 1 },
          { part: 'alpha', text: 'α-tubulin (4 nm)', side: 1, up: -1 },
          { part: 'beta', text: 'β-tubulin: faces the plus end', side: 1, up: 1 },
        ] },
      { id: 'kinesin', t0: 6, t1: 15, title: 'Kinesin walks to the plus end',
        text: 'Kinesin-1 walks hand over hand: the two heads take turns, the rear head letting go and swinging 16 nm forward, so the motor moves 8 nm per step. Each step uses one ATP (yellow), which binds the front head just before the step. Its tail holds the pink cargo vesicle. In life it makes up to about 100 steps a second; time here is slowed about 100 times (the swing is stretched a little more so you can see it).',
        ad: 'Axonal transport fails early in Alzheimer\'s. Here kinesin pauses for long stretches and the dynein cargo barely moves; what stalls them is uncertain.',
        highlight: ['kinesin', 'atp', 'vesicle'], focusOn: [spot(W(4.0, yK * U - 3.4, 0), 21.5)], focusOnAd: [spot(W(4.0, (yKad - 54) * U, 0), 22.5)],
        labels: [
          { part: 'kinesin', text: 'kinesin-1: two heads, an 80 nm rod, a fan-like tail', side: -1, up: -1, layer: 'healthy' },
          { part: 'atp', text: 'one ATP\nper 8 nm step', side: 1, up: 1, layer: 'healthy' },
          { part: 'vesicle', text: 'cargo vesicle (77 nm)', side: -1, up: 1 },
          // Alzheimer's layer: the motor pauses for long stretches, so no ATP is bound at most moments (a label on it would have nothing to ring)
          { part: 'kinesin', text: 'kinesin-1: pauses for long\nstretches here (cause uncertain)', side: -1, up: -1, layer: 'alzheimers' },
        ] },
      { id: 'dynein', t0: 15, t1: 23, title: 'Dynein carries cargo back',
        text: 'Dynein carries cargo the other way, towards the minus end: in an axon, back to the cell body. Each of its two heads is a ring of six modules about 13 nm wide on a thin stalk. Dynactin (gold), a short filament about 37 nm long, links the heads to the second vesicle. Its steps are mostly 8 nm but uneven, with some sideways and backward steps (slowed about 100 times).',
        ad: 'In this layer the dynein cargo is carried back far less (uncertain).',
        highlight: ['dynein', 'dynactin', 'vesicle-dynein'], focusOn: [spot(W(-6.2, yD * U, 0), 23.8)],
        labels: [
          { part: 'dynein', text: 'dynein: two ring-shaped heads (13 nm)', side: 1, up: -1, layer: 'healthy' },
          { part: 'dynactin', text: 'dynactin: a filament 37 nm long', side: 1, up: 1 },
          { part: 'vesicle-dynein', text: 'second cargo vesicle', side: -1, up: 1 },
          { part: 'dynein', text: 'dynein: two ring-shaped heads (13 nm),\nbarely moving here (uncertain)', side: 1, up: -1, layer: 'alzheimers' },
        ] },
      { id: 'tau', t0: 23, t1: 30, title: 'Tau holds the track',
        text: 'Tau lies along the outer ridge of the protofilaments, across the joins between tubulins; its free part waves in the cytoplasm. Where tau is crowded, kinesin lets go of the track: watch the walker wait at the patch and release. Dynein tends to turn round instead. Time is slowed about 100 times.',
        ad: 'In Alzheimer\'s tau carries too many phosphate groups (red; 0.6 nm, too small to see at this zoom), lets go of the microtubule and twists into paired helical filaments that build tangles. Whether losing tau makes microtubules fall apart in neurons is uncertain.',
        highlight: ['tau', 'kinesin', 'ptau', 'phf'], focusOn: [spot(W(2, patchY * U, 0), 21)],
        labels: [
          { part: 'tau', text: 'tau, lying along the protofilaments', side: 1, up: 1, layer: 'healthy' },
          { part: 'kinesin', text: 'kinesin lets go at the tau patch', side: -1, up: -1, layer: 'healthy' },
          { part: 'microtubule', text: 'microtubule', side: 1, up: -1 },
          // Alzheimer's layer: what differs is drawn here (pins are healthy-only, these labels search at run time)
          { part: 'phf', text: 'paired helical filament:\ntwo twisted strands of tau', side: -1, up: -1, layer: 'alzheimers' },
          { part: 'ptau', text: 'tau with too many phosphate groups\n(0.6 nm each: too small to see here),\nlet go of the microtubule', side: 1, up: 1, layer: 'alzheimers' },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  const arrowPlus = down ? '↓' : '↑', arrowMinus = down ? '↑' : '↓';
  return {
    id: 'transport', name: 'Transport on a microtubule', body: 'microtubule', parent: 'neuronCell', layers: true,
    text: 'A stretch of one microtubule from the axon in "Inside a neuron", about 0.36 µm tall in the view. Everything is at true size: the microtubule is 25 nm wide and each tubulin about 4 nm. Motor proteins carry two cargo vesicles along it, one each way, and tau lies along its ridges. Time is slowed about 100 times so that the steps can be seen. Step through the four stages, or click a part.',
    what: 'a short piece of one microtubule (green), seen from the side, with the plus end pointing ' + (down ? 'down' : 'up') + ' (away from the cell body). Kinesin (purple) walks towards the plus end carrying a pink vesicle; dynein (orange) carries a second vesicle the other way; thin threads of tau (blue) lie along the microtubule. Time is slowed about 100 times; sizes are true.',
    legend: { title: 'Colours', items: [[hex(g.extra.wall.color), 'axon membrane (inside of the far wall)'], [hex(COLORS.alpha), 'α-tubulin (lighter green)'], [hex(COLORS.beta), 'β-tubulin (darker green)'], [hex(COLORS.motor), 'kinesin-1'], [hex(COLORS.cargo), 'cargo vesicles'], [hex(COLORS.dynein), 'dynein'], [hex(COLORS.dynactin), 'dynactin'], [hex(COLORS.atp), 'ATP (darker once used: ADP)'], [hex(COLORS.tau), 'tau'], [hex(COLORS.phos), 'phosphate groups on tau (Alzheimer\'s layer)'], [hex(COLORS.phf), 'tau filament (Alzheimer\'s layer)'], [hex(COLORS.nf), 'neurofilaments']] },
    regions: [
      { at: W(3.4, down ? 4.6 : -4.6, 0), text: `plus end ${arrowPlus}\n(away from the cell body)`, steps: ['track'] },
      { at: W(3.4, down ? -4.6 : 4.6, 0), text: `${arrowMinus} minus end\n(towards the cell body)`, steps: ['track'] },
    ],
    span: VIEWS.transport.span,
    camera: { ...VIEWS.transport.camera, minDist: 1.1, maxDist: 85 },
    nav: {
      // built extent from HALF (300 nm), neurofilament box (320 x 300 x 260 nm) and axonWall (900 nm), +z extended to 1.7x zoom-out
      bounds: { min: [-48, -53, -44], max: [48, 53, 100] },
    },
    limits: { minAzimuth: -2.6, maxAzimuth: 2.6, minPolar: 0.45, maxPolar: 2.7 },
    anchor: anchorFor('neuronCell', 'transport', TRANSPORT_ANCHOR.at),
    fitWidth: 34,
    timeline,
    link: { id: 'neuronCell', label: 'See the whole cell ›' },
  };
}

export function generate() {
  const g = build();
  return { place: placeDescriptor(g), meshes: g.meshes, textures: [], arrays: g.arrays, parts: g.parts, extra: g.extra };
}
