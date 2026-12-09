// Level "Inside a mitochondrion" (one mitochondrion of "Inside a neuron", cut open, at true size) as a level package: this file runs the
// generators once, in Node, and returns the scene as buffers (levels/bake.js encodes them). The browser never runs this code;
// levels/mitochondrion/runtime.js builds the three.js objects from the decoded package and animates them.
//
// 1 unit = 10 nm. The scene is built in the PARENT's own axes (no rotation), with its origin at the middle of the mitochondrion
// that anchor.js takes from the parent: a point p (µm) of the parent is at (p - at) * 100 here. The parent's cut plane z = 0 is the plane
// z = clip here, and the camera looks along the parent's default viewing direction, so the zoom continues the parent's picture.
//
// The mitochondrion is the parent's: kit/mitochondrion.js makes it from the seed name 'mito-<index>' and its width and length, and
// the parent meshes it at low detail (kit/mitochondrionMesh.js) while this level meshes the same model at high detail: the same outline,
// the same cristae in the same places, the same crista junctions, the same colours (the parent's COL values).
//
// Facts and sizes, with sources (knowledge/parts/mitochondrion.json and sources.json): the two membranes are each about 7 nm thick and
// together about 22 nm, and the inner membrane folds into cristae only through narrow tubular crista junctions (Perkins 1997; Frey &
// Mannella 2000: 28 nm across); cristae are lamellar or tubular; ATP synthase dimers (a V with an angle of 86 degrees between the
// monomers in yeast, at least 70 degrees in other species) lie in rows along the tightly curved edges of the cristae, while the
// respiratory chain complexes lie on the flat membranes (Davies 2011, 2012; Strauss 2008: a local curvature with a 17 nm outer
// radius, which is the radius of the rim of the crista sheets drawn here); the F1 head (three alpha and three beta subunits) is about
// 10 nm wide with a rotor of radius about 1 nm (Noji 1997); the supercomplex I+III2+IV is an L-shaped complex I with III2 and IV bound
// to it (Gu 2016); nucleoids are about 100 nm and mostly hold one copy of the DNA (Kukat 2011); the mitoribosome has 80 proteins and
// three RNA molecules (Amunts 2015).
// Drawn without a source for the exact figure (said so in the text): the number and spacing of the cristae, the lumen width (20 nm), the
// density of the porins, of the supercomplexes and of the ATP synthase dimers along the rims (one every 16 nm), the shapes of the blobs
// (a seeded sketch, not a structure), the sizes of the mitoribosome and the supercomplex, the number of nucleoids and ribosomes, and
// the speed of the rotor (one turn in six seconds of picture time).
import * as THREE from 'three';
import { blobGeometry, ellipsoid } from '../../kit/blobs.js';
import { createRng } from '../../rng.js';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { COL as PARENT, LAYOUT } from '../../places/neuronCell.js';
import { mitoModel, mitoFrame, cutPlaneOf, surfacePoint, axisX, radiusAt, cristaPoint, inCrista, insideInner, MEMB, LUMEN, SHEET } from '../../kit/mitochondrion.js';
import { mitoMeshes } from '../../kit/mitochondrionMesh.js';
import { cutSegments } from '../../kit/sdf.js';
import { sourceRefs } from '../refs.js';
import { MITO_ANCHOR, MITO_MODEL } from './anchor.js';

const U = 0.1;                        // scene units per nm
const UM = 100;                       // scene units per µm
const DURATION = 30;
const ROT = (2 * Math.PI) / 6;        // the rotor turns once in six seconds of picture time
const FACE_TILT = 1.3;                // how far the camera of the second step is turned towards the end of the mitochondrion, to see the faces of the cristae
const DIMER_PITCH = 0.016;            // µm between ATP synthase dimers along a rim
const DIMER_ANGLE = 86;               // degrees between the two monomers (Davies 2012)
const H = SHEET / 2;                  // half the thickness of a crista, which is also the radius of its rim (Strauss 2008: 17 nm)

// ---------- colours: the parent's, and the new ones ----------
const COLORS = {
  out: PARENT.mitoOut, matrix: PARENT.mitoMatrix, crista: PARENT.crista, lumen: PARENT.cristaLumen, rim: PARENT.mitoRim, ribo: PARENT.ribo,
  porin: 0x8a4f2a, synthase: 0x5b86c7, rotor: 0x2f5a8f, complex: 0x4fa39a, nucleoid: 0x9a63b8, atp: 0xf2c14e, proton: 0xe8467c,
};
const hex = c => '#' + new THREE.Color(c).getHexString();

// ---------- the anchor and the frame ----------
const AT = MITO_ANCHOR.at, MI = MITO_ANCHOR.index, M = MITO_ANCHOR.mito;
const FRAME = mitoFrame(M);
const CLIP = -AT[2] * UM;             // where the parent's cut plane z = 0 is in this scene
const T = p => { const q = FRAME(p); return [(q[0] - AT[0]) * UM, (q[1] - AT[1]) * UM, (q[2] - AT[2]) * UM]; };   // the model's own frame (µm) -> this scene (units)
const R = v => FRAME.rotate(v);                                                                                   // a direction of the model -> this scene
const shade = 0.92 + 0.14 * ((MI * 37) % 11) / 11;                                                                // the parent's shade of this mitochondrion's outer membrane

// the same mitochondrion in the Alzheimer's layer: the same outline, fewer and disorganised cristae
// The Alzheimer's variant keeps, and draws exactly as the healthy model does, the cristae that the healthy camera frames in steps 2 to 4 (the end
// crista, and the crista nearest to each of the spots the steps look at): in the side-by-side view both halves share one camera, so both have a
// crista edge, a face and matrix at that spot. Its ATP synthase rows there are broken (see monomers) and it has fewer complexes.
let healthyMemo = null, forcedMemo = null;
const forcedSlots = () => forcedMemo ||= (() => {
  healthyMemo ||= layerData('healthy');
  const sp = focusSpots(healthyMemo.info), m = MITO_MODEL, spots = [sp.synthase, sp.face, sp.nucleoid];
  const gap = (cr, s) => Math.min(...cr.outline.map(([a, b]) => { const p = T(cristaPoint(cr, a, b, 0)); return Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]); }));
  const nearest = spots.map(s => m.cristae.slice().sort((p, q) => gap(p, s) - gap(q, s))[0]);
  return [...new Set([...nearest.map(c => c.slot), ...sp.cristaIndex.map(i => m.cristae[i].slot)])].sort((p, q) => p - q);
})();
const modelOf = layer => (layer === 'ad' ? mitoModel('mito-' + MI, { w: M.w, L: M.L }, { cristae: 0.4, disorder: 0.8, cut: cutPlaneOf(M), keepSlots: forcedSlots() }) : MITO_MODEL);

// ---------- small vector helpers ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scl(a, 1 / (Math.hypot(...a) || 1));
const r6 = x => Math.round(x * 1e6) / 1e6;

// ---------- geometry helpers ----------
function meshOf(name, geo) {
  const a = geo.attributes, m = { name, position: a.position.array, normal: a.normal.array };
  if (a.color) m.color = a.color.array;
  if (geo.index) m.index = geo.index.array;
  return m;
}
// drop the triangles that the parent's cut plane removes for good (every vertex above it, with a margin), and the vertices only they used
function cullAbove(geo, z0) {
  const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index.array, keep = [], map = new Map();
  for (let t = 0; t < I.length; t += 3) {
    if (P.getZ(I[t]) > z0 + 2 && P.getZ(I[t + 1]) > z0 + 2 && P.getZ(I[t + 2]) > z0 + 2) continue;
    keep.push(I[t], I[t + 1], I[t + 2]);
  }
  const pos = [], nor = [], idx = [];
  for (const v of keep) {
    let k = map.get(v);
    if (k === undefined) { k = pos.length / 3; map.set(v, k); pos.push(P.getX(v), P.getY(v), P.getZ(v)); nor.push(N.getX(v), N.getY(v), N.getZ(v)); }
    idx.push(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
  return g;
}
// a blob drawn in nanometres, as it is (origin where the blob's own frame has it), scaled to scene units
const blobUnits = (spec, cell) => { const g = blobGeometry(spec, cell); g.scale(U, U, U); return g; };
const WHITE = 0xffffff, LUMP = { sigma: 0.6, ao: 0.3 };
const lobe = (c, r) => ({ env: ellipsoid(c, r), r: [0.7, 0.9], color: WHITE });

// ---------- the molecules, each in its own frame (nm; y out of the membrane into the matrix, origin on the membrane's outer face) ----------
// ATP synthase, one monomer. F1: three alpha and three beta subunits round a ring, about 10 nm wide and 9 nm tall (Noji 1997: a barrel of radius
// about 5 nm); the peripheral stalk runs from the top of the head down the side to the a subunit in the membrane, and a central stalk (the
// rotor, radius about 1 nm) runs up the middle of the head from a ring of eight c subunits in the membrane. Heights are drawn without a source.
const HEAD_Y = 11.5;
function synStatic(cell = 0.7) {
  const doms = [];
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; doms.push(lobe([Math.cos(a) * 2.9, HEAD_Y + (k % 2 ? 0.7 : -0.7), Math.sin(a) * 2.9], [2.4, 3.6, 2.4])); }
  doms.push(lobe([0, HEAD_Y + 3.9, 0], [2.4, 1.2, 2.4]));   // the crown of the head
  doms.push({ path: [[4.9, HEAD_Y + 2.2, 0.4], [6.2, 9.5, 0.2], [5.7, 5.5, 0], [4.6, 1.5, 0]], r: 0.95, spacing: 0.5, jitter: 0.04, color: WHITE });   // the peripheral stalk
  doms.push(lobe([4.5, -0.5, 0], [2.0, 3.6, 2.6]));          // the a subunit
  return blobUnits({ seed: 71, ...LUMP, domains: doms }, cell);
}
function synRotor(cell = 0.5) {
  const doms = [];
  doms.push({ path: [[0, 1.5, 0], [0.1, 5.5, 0.1], [0, HEAD_Y + 1.5, 0]], r: 1.0, spacing: 0.4, jitter: 0.03, color: WHITE });   // the central stalk
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; doms.push(lobe([Math.cos(a) * 2.5, -0.3, Math.sin(a) * 2.5], k === 0 ? [1.5, 3.2, 1.5] : [1.15, 2.9, 1.15])); }   // the ring of c subunits; one is bigger, so a turn can be seen
  return blobUnits({ seed: 72, ...LUMP, domains: doms }, cell);
}
// The supercomplex I + III2 + IV (a respirasome, Gu 2016): complex I is L-shaped, a long arm in the membrane with a second arm up into the
// matrix; the dimer of complex III and complex IV bind to the same side of the membrane arm. About 30 nm long (drawn without a source).
function supercomplex(cell = 0.8) {
  const doms = [
    lobe([-4, -3.2, 0], [11, 2.6, 4.4]),   // complex I, membrane arm
    lobe([-12, 4.2, 0], [3.2, 6.6, 3.8]),  // complex I, matrix arm
    lobe([9, -2.2, 0.2], [5.6, 4.6, 6.0]), // complex III dimer
    lobe([15, -2.4, 0], [3.2, 3.8, 4.4]),  // complex IV
  ];
  return blobUnits({ seed: 81, ...LUMP, domains: doms }, cell);
}
// mtDNA with its proteins: a nucleoid about 100 nm across, a random coil of coated strand
function nucleoid(seed = 91, cell = 1.8) {
  const rng = createRng(seed), spheres = [];
  for (let s = 0; s < 5; s++) {
    let p = rng.unit().map(x => x * 20), dir = rng.unit();
    for (let i = 0; i < 90; i++) {
      const u = rng.unit(); dir = unit(add(dir, scl(u, 0.7)));
      let q = add(p, scl(dir, 2.6));
      const l = Math.hypot(...q); if (l > 41) { q = scl(q, 41 / l); dir = scl(dir, -1); }
      spheres.push([...q, 3.4]); p = q;
    }
  }
  return blobUnits({ seed, sigma: 0.6, ao: 0.15, domains: [{ spheres, color: WHITE }] }, cell);
}
// the mitoribosome: a large and a small subunit, about 28 nm across (drawn without a source for the size)
function mitoribosome(cell = 1.4) {
  const doms = [lobe([0, 0, 0], [13, 11, 10]), lobe([-2, 12.5, 1], [10.5, 5.5, 8])];
  return blobUnits({ seed: 95, ...LUMP, domains: doms }, cell);
}
// a porin (VDAC) channel: about 3 to 4 nm wide, a short barrel in the outer membrane; a stand-in drawn a little taller than the membrane
function porinGeo() { const g = new THREE.CylinderGeometry(1.8 * U, 1.8 * U, 9 * U, 7, 1, false); g.deleteAttribute('uv'); return g; }
function sphereGeo(w = 12, h = 8) { const g = new THREE.SphereGeometry(1, w, h); g.deleteAttribute('uv'); return g; }

// ---------- low forms (step 2e2) ----------
// The big molecule sets (ATP synthase heads and rotors, the supercomplexes) have a second, coarser form: the same residues (same seed, same
// colours) meshed on a larger grid cell. The pixel rule (kit/lod.js, engine/detail.js) lets the coarse form replace the full one only where the
// largest difference between them is under 1 pixel, so the size that decides is that difference, MEASURED here for each set, not the grid cell:
// the largest distance from a vertex of one form to the surface of the other (both ways), in nm, rounded up to 0.01 nm. It goes in
// the manifest (extra.lod), and the runtime and the tests read it from there.
const CELL_HI = { 'syn:static': 0.7, 'syn:rotor': 0.5, sc: 0.8 };
const CELL_LO = { 'syn:static': 1.6, 'syn:rotor': 1.4, sc: 2.0 };
function distToTriangle(px, py, pz, a, b, c) {
  // closest point on triangle abc (Ericson, Real-Time Collision Detection 5.1.5), distance to (px, py, pz)
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  const hit = (x, y, z) => { qx = x; qy = y; qz = z; };
  const bpx = px - b[0], bpy = py - b[1], bpz = pz - b[2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  const cpx = px - c[0], cpy = py - c[1], cpz = pz - c[2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
  if (d1 <= 0 && d2 <= 0) hit(a[0], a[1], a[2]);
  else if (d3 >= 0 && d4 <= d3) hit(b[0], b[1], b[2]);
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); hit(a[0] + abx * v, a[1] + aby * v, a[2] + abz * v); }
  else if (d6 >= 0 && d5 <= d6) hit(c[0], c[1], c[2]);
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); hit(a[0] + acx * w, a[1] + acy * w, a[2] + acz * w); }
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); hit(b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w); }
  else { const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; hit(a[0] + abx * v + acx * w, a[1] + aby * v + acy * w, a[2] + abz * v + acz * w); }
  return Math.hypot(px - qx, py - qy, pz - qz);
}
function farthestFrom(ga, gb) {
  const A = ga.attributes.position, B = gb.attributes.position, I = gb.index.array, tris = [];
  for (let t = 0; t < I.length; t += 3) tris.push([0, 1, 2].map(k => [B.getX(I[t + k]), B.getY(I[t + k]), B.getZ(I[t + k])]));
  let worst = 0;
  for (let i = 0; i < A.count; i++) {
    let best = Infinity;
    for (const [a, b, c] of tris) { const d = distToTriangle(A.getX(i), A.getY(i), A.getZ(i), a, b, c); if (d < best) best = d; }
    if (best > worst) worst = best;
  }
  return worst;
}
// the largest difference between two meshes of the same molecule, in nm (geometries are in scene units, 0.1 per nm)
export const meshDeviation = (lo, hi) => Math.max(farthestFrom(lo, hi), farthestFrom(hi, lo));   // in the geometries' own units
export const formDeviationNm = (lo, hi) => Math.ceil(meshDeviation(lo, hi) / U * 100) / 100;

// ---------- placing the molecules on one model ----------
// The cristae of a model as seen from the child: every rim point, with the frame the ATP synthase dimers use there. A rim is a half-torus of radius
// H round the edge of the sheet (kit/mitochondrionMesh.js builds the same rim), the dimers sit at its apex (Strauss 2008), the two monomers on
// either side of it, DIMER_ANGLE apart.
function rimFrames(cr) {
  const N = cr.outline.length, c0a = cr.ca, info = cr.outline.map(([a, b]) => { const va = a - c0a, vb = b, r = Math.hypot(va, vb) || 1e-9; return { a, b, da: va / r, db: vb / r, rho: r }; });
  const tips = info.map(q => cristaPoint(cr, q.a, q.b, 0));
  const cum = [0];
  for (let j = 1; j <= N; j++) cum.push(cum[j - 1] + Math.hypot(...sub(tips[j % N], tips[j - 1])));
  const out = [], total = cum[N];
  for (let s = DIMER_PITCH / 2; s < total; s += DIMER_PITCH) {
    let j = 0; while (cum[j + 1] < s) j++;
    const u = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]), A = info[j], B = info[(j + 1) % N];
    const da = A.da + (B.da - A.da) * u, db = A.db + (B.db - A.db) * u, l = Math.hypot(da, db) || 1, rho = A.rho + (B.rho - A.rho) * u;
    const cap = cristaPoint(cr, cr.ca + (da / l) * (rho - H), (db / l) * (rho - H), 0);                        // the centre of the rim's circle
    const rhat = unit(add(scl(cr.ea, da / l), scl(cr.eb, db / l)));
    out.push({ s, cap, rhat, n: cr.n, tip: add(cap, scl(rhat, H)) });
  }
  return out;
}
function monomers(model, rng, keepRun, forced = null) {
  // forced: { slots, run }: on those cristae the rows are kept with this probability instead (broken stretches, but present)
  const out = [], half = (DIMER_ANGLE / 2) * Math.PI / 180;
  let on = true, left = 0;
  for (const cr of model.cristae) {
    const keepHere = forced && forced.slots.has(cr.slot) ? forced.run : keepRun;
    for (const f of rimFrames(cr)) {
      if (cr.junctions.some(j => Math.hypot(...sub(f.tip, j.rim)) < 0.05)) continue;   // not in a crista junction
      if (keepHere < 1) { if (left <= 0) { on = rng.chance(keepHere); left = rng.int(2, 5); } left--; if (!on) continue; }
      for (const k of [1, -1]) {
        const a = k * half, y = unit(add(scl(f.rhat, Math.cos(a)), scl(f.n, Math.sin(a))));
        const o = add(f.cap, scl(y, H));
        // x towards the other monomer: the tangent of the rim's circle that points to the apex
        const x = unit(add(scl(f.rhat, Math.sin(a) * 1), scl(f.n, -Math.cos(a) * k * (k > 0 ? 1 : -1))));
        const xo = unit(sub(x, scl(y, dot(x, y)))), z = cross(xo, y);
        out.push({ o, x: xo, y, z });
      }
    }
  }
  return out;
}
function complexes(model, rng, perFace, minDist = 0.045) {
  const out = [];
  for (const cr of model.cristae) {
    for (const side of [1, -1]) {
      const pts = [], rg = createRng('mito-sc-' + (cr.slot ?? cr.index) + '-' + side);   // its own stream: a crista has the same complexes whatever else the model holds, and the first 7 of 14 are the Alzheimer's 7
      for (let tries = 0; tries < 400 && pts.length < perFace; tries++) {
        const th = rg.range(0, Math.PI * 2), rr = Math.sqrt(rg.range(0, 1)) * 0.68, q = cr.outline[Math.round(th / (Math.PI * 2) * cr.outline.length) % cr.outline.length];
        const a = cr.ca + (q[0] - cr.ca) * rr, b = q[1] * rr, p = cristaPoint(cr, a, b, side * H);
        if (pts.some(o => Math.hypot(...sub(o, p)) < minDist)) continue;
        if (cr.junctions.some(j => Math.hypot(...sub(p, j.rim)) < 0.06)) continue;
        pts.push(p);
        const y = scl(cr.n, side), ang = rg.range(0, Math.PI * 2), x0 = add(scl(cr.ea, Math.cos(ang)), scl(cr.eb, Math.sin(ang))), x = unit(sub(x0, scl(y, dot(x0, y))));
        out.push({ o: p, x, y, z: cross(x, y), crista: cr.index });
      }
    }
  }
  return out;
}
// the matrix contents: nucleoids where the matrix is open, ribosomes against the inner membrane
function matrixThings(model, rng) {
  const nuc = [], ribo = [];
  for (const pad of [0.075, 0.065, 0.055, 0.045, 0.04]) {
    for (let tries = 0; tries < 4000 && nuc.length < 4; tries++) {
      const p = model.pocket ? [rng.range(-0.1, 0.1), rng.range(model.pocket.y0, model.pocket.y1), rng.range(-0.1, 0.1)] : [rng.range(-0.3, 0.3), rng.range(-model.L / 2, model.L / 2), rng.range(-0.3, 0.3)];
      if (!insideInner(model, p, 0.075) || inCrista(model, p, pad) || nuc.some(o => Math.hypot(...sub(o, p)) < 0.16)) continue;
      const depth = CLIP - T(p)[2];
      if (depth < 2 || depth > 14) continue;   // 20 to 140 nm below the cut: seen through its opening
      nuc.push(p);
    }
    if (nuc.length >= 2) break;
  }
  for (let tries = 0; tries < 6000 && ribo.length < 14; tries++) {
    const u = rng.range(-0.85, 0.85), phi = rng.range(0, Math.PI * 2), s = surfacePoint(model, 'inner', u, phi), c = [axisX(model, u), s[1], 0];
    const inward = unit([c[0] - s[0], 0, (c[2] - s[2])]), p = add(s, scl(inward, 0.032));
    if (!insideInner(model, p, 0.02) || inCrista(model, p, 0.022) || nuc.some(o => Math.hypot(...sub(o, p)) < 0.075 + 0.02) || ribo.some(o => Math.hypot(...sub(o, p)) < 0.045)) continue;
    ribo.push(p);
  }
  return { nuc, ribo };
}
function porins(model, rng, n) {
  const out = [];
  for (let tries = 0; tries < n * 6 && out.length < n; tries++) {
    const u = rng.range(-0.97, 0.97), phi = rng.range(0, Math.PI * 2), p = surfacePoint(model, 'outer', u, phi);
    if (rng.next() > radiusAt(model, 'outer', u) / model.outer.R) continue;
    const c = [axisX(model, u), p[1], 0], y = unit([p[0] - c[0], 0, p[2] - c[2]]);
    out.push({ o: p, y });
  }
  return out;
}

// pack placed things into the buffers the runtime reads: positions in scene units, an orientation (quaternion of the basis), culled above the cut
const Q = new THREE.Quaternion(), BM = new THREE.Matrix4();
function pack(list, keepZ = CLIP + 1) {
  const L = list.map(m => ({ m, p: T(m.o) })).filter(({ p }) => p[2] <= keepZ);
  const pos = new Float32Array(L.length * 3), quat = new Float32Array(L.length * 4);
  L.forEach(({ m, p }, i) => {
    const x = R(m.x ?? [1, 0, 0]), y = R(m.y), z = R(m.z ?? cross(m.x ?? [1, 0, 0], m.y));
    BM.makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)); Q.setFromRotationMatrix(BM);
    pos.set(p, i * 3); quat.set([Q.x, Q.y, Q.z, Q.w], i * 4);
  });
  return { pos, quat, n: L.length, list: L.map(l => l.m) };
}

// the matrix looks the same in the Alzheimer's variant (the text says so): the healthy nucleoids and mitoribosomes, but those that now lie in or
// against one of its (different) cristae
function healthyMatrix(model) {
  const r = createRng('mito-child-healthy'); r.fork('syn'); r.fork('sc');
  const hm = matrixThings(MITO_MODEL, r.fork('mx'));
  return { nuc: hm.nuc.filter(p => !inCrista(model, p, 0.05)), ribo: hm.ribo.filter(p => !inCrista(model, p, 0.025)) };
}

// ---------- one layer (healthy, or the Alzheimer's variant) ----------
function layerData(layer) {
  const model = modelOf(layer), ad = layer === 'ad', sfx = ad ? ':ad' : '';
  const rng = createRng('mito-child-' + layer);
  const g = mitoMeshes(model, 'high', { frame: T, split: true });
  const meshes = [], arrays = [];
  const raw = { cristae: g.cristae, necks: g.necks, lumen: g.lumen, lumenNecks: g.lumenNecks };
  // the cut: where the plane meets the membranes and the cristae (a thin dark line in the parent too, kit/sdf.js cutSegments)
  const segs = [...cutSegments(g.outer, CLIP), ...cutSegments(g.inner, CLIP), ...cutSegments(g.mid, CLIP), ...cutSegments(g.midNecks, CLIP)];   // the cristae's and necks' lines run along the middle of each membrane (13.5 nm from the sheet's middle), with the lumen between
  arrays.push({ name: 'cut' + sfx, data: Float32Array.from(segs), itemSize: 4 });
  if (!ad) { meshes.push(meshOf('outer', cullAbove(g.outer, CLIP)), meshOf('inner', cullAbove(g.inner, CLIP))); }
  meshes.push(meshOf('cristae' + sfx, cullAbove(raw.cristae, CLIP)), meshOf('necks' + sfx, cullAbove(raw.necks, CLIP)), meshOf('lumen' + sfx, cullAbove(raw.lumen, CLIP)), meshOf('lumenNecks' + sfx, cullAbove(raw.lumenNecks, CLIP)));
  // ATP synthase dimers on the rims, respiratory chain complexes on the flat faces, nucleoids and ribosomes in the matrix
  const syn = pack(monomers(model, rng.fork('syn'), ad ? 0.3 : 1, ad ? { slots: new Set(forcedSlots()), run: 0.8 } : null));
  const sc = pack(complexes(model, rng.fork('sc'), ad ? 7 : 14));
  const mx = ad ? healthyMatrix(model) : matrixThings(model, rng.fork('mx'));
  const nucF = pack(mx.nuc.map((o, i) => { const y = unit(createRng('nuc-y' + i).unit()), x0 = createRng('nuc-x' + i).unit(); return { o, y, x: unit(sub(x0, scl(y, dot(x0, y)))) }; }));
  const riboF = pack(mx.ribo.map((o, i) => { const y = unit(createRng('rib-y' + i).unit()), x0 = createRng('rib-x' + i).unit(); return { o, y, x: unit(sub(x0, scl(y, dot(x0, y)))) }; }));
  arrays.push({ name: 'syn:pos' + sfx, data: syn.pos, itemSize: 3 }, { name: 'syn:quat' + sfx, data: syn.quat, itemSize: 4 });
  arrays.push({ name: 'sc:pos' + sfx, data: sc.pos, itemSize: 3 }, { name: 'sc:quat' + sfx, data: sc.quat, itemSize: 4 });
  arrays.push({ name: 'nuc:pos' + sfx, data: nucF.pos, itemSize: 3 }, { name: 'nuc:quat' + sfx, data: nucF.quat, itemSize: 4 });
  arrays.push({ name: 'rib:pos' + sfx, data: riboF.pos, itemSize: 3 }, { name: 'rib:quat' + sfx, data: riboF.quat, itemSize: 4 });
  const info = { model, syn, sc, nuc: nucF, ribo: riboF, geo: g };
  return { model, meshes, arrays, info, segs: segs.length / 4 };
}

// ---------- the whole build ----------
function build() {
  const healthy = layerData('healthy'), ad = layerData('ad');   // (the Alzheimer's variant needs the healthy spots: forcedSlots)
  const meshes = [...healthy.meshes, ...ad.meshes], arrays = [...healthy.arrays, ...ad.arrays];
  const prng = createRng('mito-child-porins');
  const por = pack(porins(MITO_MODEL, prng, 2600).map(p => ({ o: p.o, y: p.y, x: unit(cross(p.y, [0, 1, 0])) })));
  arrays.push({ name: 'porin:pos', data: por.pos, itemSize: 3 }, { name: 'porin:quat', data: por.quat, itemSize: 4 });
  // the molecules (nm in their own frames, scaled to units)
  meshes.push(meshOf('syn:static', synStatic()), meshOf('syn:rotor', synRotor()), meshOf('sc', supercomplex()), meshOf('nucleoid', nucleoid()), meshOf('mitoribosome', mitoribosome()),
    meshOf('porin', porinGeo()), meshOf('atp', sphereGeo(12, 8)));
  // the coarse forms of the three biggest sets, and how far each is from its full form
  const FORMS = { 'syn:static': synStatic, 'syn:rotor': synRotor, sc: supercomplex };
  const lod = {};
  for (const [name, make] of Object.entries(FORMS)) {
    const hi = make(CELL_HI[name]), lo = make(CELL_LO[name]);
    meshes.push(meshOf(name + ':lo', lo));
    lod[name] = { cellHiNm: CELL_HI[name], cellLoNm: CELL_LO[name], triangles: [hi.index.count / 3, lo.index.count / 3], featureNm: formDeviationNm(lo, hi) };
  }
  // the synthases that make ATP in the picture: the ones nearest the spot the third step frames; each gets three ATP slots
  const H0 = healthy.info, spots = focusSpots(H0);
  const near = (pos, n, at) => Array.from({ length: pos.length / 3 }, (_, i) => [i, Math.hypot(pos[i * 3] - at[0], pos[i * 3 + 1] - at[1], pos[i * 3 + 2] - at[2])]).sort((a, b) => a[1] - b[1]).slice(0, n).map(a => a[0]);
  const active = near(H0.syn.pos, 14, spots.synthase);
  const adSpots = spots;   // the Alzheimer's variant keeps the cristae at those spots, so the same spots serve both layers (and the side-by-side camera)
  const activeAd = near(ad.info.syn.pos, 8, adSpots.synthase);
  const arng = createRng('mito-child-atp');
  const dirs = x => Float32Array.from(x.flatMap(() => { const u = arng.unit(); return [u[0], Math.abs(u[1]) * 0.4 + 0.2, u[2]]; }));
  arrays.push({ name: 'atp:active', data: Float32Array.from(active), itemSize: 1 }, { name: 'atp:dir', data: dirs(active), itemSize: 3 });
  arrays.push({ name: 'atp:active:ad', data: Float32Array.from(activeAd), itemSize: 1 }, { name: 'atp:dir:ad', data: dirs(activeAd), itemSize: 3 });
  const phase = n => { const r = createRng('mito-child-phase'); return Float32Array.from({ length: n }, () => r.range(0, Math.PI * 2)); };
  arrays.push({ name: 'syn:phase', data: phase(H0.syn.n), itemSize: 1 }, { name: 'syn:phase:ad', data: phase(ad.info.syn.n), itemSize: 1 });

  const parts = [
    { id: 'outer', objects: ['outer', 'ims'] },   // (seen from inside, the outer membrane is the wall of the intermembrane space)
    { id: 'porin', objects: ['porin'] },
    { id: 'ims', objects: ['ims'] },
    { id: 'inner', objects: ['inner'] },
    { id: 'cristae', objects: ['cristae', 'necks'] },
    { id: 'junction', objects: ['necks', 'lumenNecks'] },
    { id: 'lumen', objects: ['lumen'] },
    { id: 'synthase', objects: ['syn:static', 'syn:rotor'] },
    { id: 'rotor', objects: ['syn:rotor'] },
    { id: 'atp', objects: ['atp'] },
    { id: 'supercomplex', objects: ['sc'] },
    { id: 'nucleoid', objects: ['nucleoid'] },
    { id: 'mitoribosome', objects: ['mitoribosome'] },
  ];
  // the first object of a part that names another's goes after it (a click picks the later, more specific one): cristae before junction, synthase before rotor
  const r = (v) => v.map(r6);
  const extra = {
    colors: COLORS, outerOp: PARENT.mitoOuterOp, shade, clip: r6(CLIP), duration: DURATION, rot: ROT,
    anchor: { index: MI, at: AT.map(r6), w: M.w, L: M.L },
    sizes: { head: 10, rotorRadius: 1, supercomplex: 30, nucleoid: 100, ribosome: 28, porin: 3.6, membrane: 7, lumen: LUMEN * 1000, junction: [20, 40], dimerAngle: DIMER_ANGLE, rim: H * 1000 },
    counts: { healthy: { cristae: H0.model.cristae.length, junctions: H0.model.junctions.length, synthase: H0.syn.n, supercomplex: H0.sc.n, nucleoid: H0.nuc.n, ribosome: H0.ribo.n, cut: healthy.segs }, ad: { cristae: ad.model.cristae.length, synthase: ad.info.syn.n, supercomplex: ad.info.sc.n, nucleoid: ad.info.nuc.n, ribosome: ad.info.ribo.n }, porin: por.n },
    atp: { slots: 3 },
    lod,
    spots: { healthy: Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, Array.isArray(v) ? r(v) : v])), ad: Object.fromEntries(Object.entries(adSpots).map(([k, v]) => [k, Array.isArray(v) ? r(v) : v])) },
    view: viewDirs(H0),
    tint: { start: 7.4, lead: 0.6, base: 0.5, from: 8, full: 11, ad: 0.5 },
  };
  return { meshes, arrays, parts, extra, spots, adSpots, H0, ad };
}

// the end crista the later steps look at: the cristae nearest an end of the mitochondrion have open matrix on their outer side; of those, one that
// the cut leaves in view (at least 60 percent of its outline below the plane, and in places at least 6 units below it)
function endCrista(m, sideWanted = 0) {
  const below = cr => { let n = 0, deep = 0; for (const [a, b] of cr.outline) { const d = CLIP - T(cristaPoint(cr, a, b, 0))[2]; if (d > 0) n++; deep = Math.max(deep, d); } return { share: n / cr.outline.length, deep }; };
  const onSide = sideWanted ? m.cristae.filter(cr => Math.sign(cr.y) === sideWanted) : m.cristae;   // one view serves both layers: the Alzheimer's variant looks at the same end
  const ok = (onSide.length ? onSide : m.cristae).filter(cr => { const b = below(cr); return b.share >= 0.6 && b.deep >= 6; });
  return (ok.length ? ok : onSide.length ? onSide : m.cristae).slice().sort((a, b) => Math.abs(b.y) - Math.abs(a.y))[0];
}

// where the steps look (scene units): the end crista of the mitochondrion has open matrix on its outer side, so, seen from that side through the
// opening of the cut, its face (with the respiratory complexes), its rim (with the ATP synthase dimers) and the matrix beside it show
function focusSpots(info, sideWanted = 0, forceSlot) {
  const m = info.model, cr = forceSlot === undefined ? endCrista(m, sideWanted) : m.cristae.find(c => c.slot === forceSlot), side = Math.sign(cr.y) || 1, ax = unit(R([0, side, 0]));
  const view = endView(ax);   // the direction the camera looks from in steps 2 to 4
  // a supercomplex on a crista face that the camera of the second step sees (any crista, nearest the middle among the ones a little below the cut)
  const faceView = endView(ax, FACE_TILT);
  let pick = null;
  (info.sc.list || []).forEach((q, i) => {
    if (dot(R(q.y), faceView) < 0.45) return;
    const pos = Array.from(info.sc.pos.slice(i * 3, i * 3 + 3)), depth = CLIP - pos[2];
    if (depth < 3 || depth > 12) return;
    const cost = Math.abs(depth - 6) + 0.12 * Math.hypot(pos[0], pos[1], pos[2]);
    if (!pick || cost < pick.cost) pick = { pos, depth, cost };
  });
  const faceAt = pick ? pick.pos : T(cristaPoint(cr, cr.ca, 0, side * H));
  // an ATP synthase monomer on the rim that faces that camera, a little below the cut, nearest to the end crista
  const centre = T(cr.c);
  let syn = null;
  (info.syn.list || []).forEach((q, i) => {
    if (dot(R(q.y), view) < 0.2) return;
    const pos = Array.from(info.syn.pos.slice(i * 3, i * 3 + 3)), depth = CLIP - pos[2];
    if (depth < 2.5 || depth > 13) return;
    const cost = Math.abs(depth - 7) + 0.25 * Math.hypot(pos[0] - centre[0], pos[1] - centre[1], pos[2] - centre[2]);
    if (!syn || cost < syn.cost) syn = { pos, cost };
  });
  const synthaseAt = syn ? syn.pos : faceAt;
  // the matrix beside it: between the end crista and the end of the mitochondrion
  const yEnd = side * (m.L / 2 - 0.09 - (m.L / 2 - Math.abs(cr.y) - 0.09) * 0.45);
  const matrixAt = T([axisX(m, yEnd / m.inner.Lh), yEnd, -0.0]);
  // a crista junction that the cut plane runs along (its neck is cut open: the label points into it)
  let jn = null;
  for (const j of m.junctions) {
    if (j.tube !== undefined) continue;
    const mid = T(scl(add(j.rim, j.on), 0.5)), depth = CLIP - mid[2];
    if (j.cut) mid[2] = CLIP - 0.4;   // a junction on the cut: its neck is opened along its length, the label points into the lower half (4 nm below the plane)
    else if (depth < 0.5 || depth > 4) continue;
    const score = Math.hypot(mid[0], mid[1]) + (j.cut ? 0 : 60);   // the ones on the cut first
    if (!jn || score < jn.score) jn = { mid, score };
  }
  let nucAt = info.nuc && info.nuc.n ? Array.from(info.nuc.pos.slice(0, 3)) : matrixAt;
  // the step shows a nucleoid and a mitoribosome together: look half way between the nucleoid and the nearest mitoribosome that the cut leaves in view
  if (info.ribo && info.ribo.n) {
    let best = null;
    for (let i = 0; i < info.ribo.n; i++) {
      const p = Array.from(info.ribo.pos.slice(i * 3, i * 3 + 3)), depth = CLIP - p[2], d = Math.hypot(p[0] - nucAt[0], p[1] - nucAt[1], p[2] - nucAt[2]);
      if (depth < 2 || depth > 14 || d > 40) continue;
      if (!best || d < best.d) best = { p, d };
    }
    if (best) nucAt = nucAt.map((v, k) => (v + best.p[k]) / 2);
  }
  return { cristaIndex: [cr.index], face: faceAt, synthase: synthaseAt, matrix: matrixAt, nucleoid: nucAt, junction: jn ? jn.mid : faceAt, end: side, centre: T([0, 0, 0]) };
}
// the direction the camera looks from in steps 2 to 4: the parent's own, turned towards the end the end crista is nearest
function endView(axis, k = 0.8) { return unit(add(unit(VIEWS.mitochondrion.camera.pos), scl(axis, k))); }
// the viewing directions of the steps (unit vectors from the target to the camera): the parent's own for the first, and for the others the
// same turned towards the end the end crista is nearest
function viewDirs(info) {
  const cr = endCrista(info.model), side = Math.sign(cr.y) || 1;
  const axis = unit(R([0, side, 0]));
  const p = VIEWS.mitochondrion.camera.pos, d0 = unit(p);
  const tilt = k => endView(axis, k);
  return { default: d0.map(r6), end: tilt(0.8).map(r6), faceOn: tilt(FACE_TILT).map(r6), axis: axis.map(r6) };
}

// ---------- the place descriptor ----------
function placeDescriptor(g) {
  const sp = g.spots, ap = g.adSpots, V = g.extra.view;
  const spot = (at, dist) => ({ at, r: dist / 9.2 });
  const c = sp.centre, L = M.L * UM;
  const timeline = {
    duration: DURATION,
    title: 'Inside a mitochondrion',
    steps: attachKnowledge('mitochondrion', [
      { id: 'membranes', t0: 0, t1: 8, title: 'Two membranes, and folds that reach in',
        text: 'The mitochondrion is wrapped in two membranes, each about 7 nm thick, that lie only about 8 nm apart over most of its surface (the thin gap is the intermembrane space). The inner one folds in to make the cristae, thin wavy double-membrane sheets less than 0.1 µm apart (about 85 nm here). Each crista is joined to the rest of the inner membrane only by a few narrow necks, the crista junctions, about 28 nm across. The sheets are the same ones as in "Inside a neuron", cut by the same plane.',
        ad: 'In Alzheimer\'s brain the cristae of neuronal mitochondria are altered (Baloyannis 2006) and the number of mitochondria is lower (Hirai 2001). This layer draws fewer cristae, leaning every way, some only stubs; how often a single mitochondrion looks like this is uncertain. It keeps the same size, although Baloyannis also reports smaller mitochondria.',
        highlight: ['outer', 'inner', 'cristae', 'junction'], focusOn: [spot(sp.centre, 230)], viewDir: V.default,
        labels: [
          { part: 'outer', text: 'outer membrane (7 nm)', side: 1, up: 1 },
          { part: 'inner', text: 'inner membrane', side: -1, up: 1 },
          { part: 'cristae', text: 'cristae: folds of the inner membrane', side: -1, up: -1 },
          { part: 'junction', at: sp.junction, text: 'crista junction: a narrow neck (about 28 nm)', side: 1, up: -1, layer: 'healthy' },
          { part: 'cristae', text: 'fewer cristae, leaning every way\n(uncertain how often)', side: 1, up: -1, layer: 'alzheimers' },
        ] },
      { id: 'chain', t0: 8, t1: 16, title: 'The respiratory chain pumps protons into the cristae',
        text: 'Teal clusters on the flat faces of the cristae are respiratory supercomplexes: complex I with a dimer of complex III and complex IV, roughly 30 nm long, the machines that take electrons from food and use their energy to pump protons (H⁺) across the inner membrane. Protons are about a thousand times too small to see, so the pink tint of the crista lumen stands for them: the more protons, the pinker. Drawn without a source for the exact density: real membranes are far more crowded.',
        ad: 'Fewer supercomplexes are drawn and the tint is weaker, because a weaker gradient is expected where the cristae are disrupted; how much this changes in neurons is uncertain.',
        highlight: ['supercomplex', 'lumen'], focusOn: [spot(sp.face, 42)], focusOnAd: [spot(ap.face, 42)], viewDir: V.faceOn,
        labels: [
          { part: 'supercomplex', text: 'respiratory supercomplex (about 30 nm):\ncomplexes I, III and IV', side: 1, up: -1 },
          { part: 'lumen', text: 'inside the crista: more protons (H⁺) here,\nshown as a pink tint', side: -1, up: 1 },
        ] },
      { id: 'synthase', t0: 16, t1: 24, title: 'ATP synthase turns and makes ATP',
        text: 'Along the tightly curved edge of each crista, ATP synthase molecules stand in rows, in pairs that make a V (86° between the two in yeast). Protons flow back through the membrane part, the ring of c subunits, and turn the rotor; each turn lets the F1 head, 10 nm wide, make three ATP (yellow), released into the matrix. The picture is slowed several hundred times: one turn takes six seconds. Heads and rotor shapes are a sketch.',
        ad: 'Fewer rows of ATP synthase are drawn, in broken stretches (uncertain: the sources show changed cristae, not counted rows).',
        highlight: ['synthase', 'atp', 'rotor'], focusOn: [spot(sp.synthase, 24)], focusOnAd: [spot(ap.synthase, 24)], viewDir: V.end,
        labels: [
          { part: 'synthase', text: 'ATP synthase: pairs in a row along the crista edge', side: -1, up: -1 },
          { part: 'rotor', text: 'rotor: turns as protons flow through', side: 1, up: 1 },
          { part: 'synthase', text: 'F1 head: makes three ATP per turn,\nreleased as the yellow dots', side: 1, up: -1, layer: 'healthy' },
          { part: 'synthase', text: 'fewer rows, in broken stretches\n(uncertain)', side: 1, up: -1, layer: 'alzheimers' },
        ] },
      { id: 'matrix', t0: 24, t1: 30, title: 'The matrix: its own DNA and ribosomes',
        text: 'The matrix, the space inside the inner membrane, holds the mitochondrion\'s own DNA, packed with proteins into nucleoids about 100 nm across (violet), usually with one copy of the DNA each. Mitoribosomes (dark slate, about 28 nm) read the genes and make 13 of the proteins of the respiratory chain; the other proteins come in from the cell. A few of each are drawn.',
        ad: 'The matrix looks the same here. In Alzheimer\'s brain mitochondria are redistributed away from axons and fragmented (Wang 2009); what happens to their DNA is not drawn.',
        highlight: ['nucleoid', 'mitoribosome'], focusOn: [spot(sp.nucleoid, 62)], focusOnAd: [spot(ap.nucleoid, 62)], viewDir: V.end,
        labels: [
          { part: 'nucleoid', text: 'nucleoid: mitochondrial DNA with its proteins (about 100 nm)', side: -1, up: 1 },
          { part: 'mitoribosome', text: 'mitoribosome (about 28 nm)', side: 1, up: -1, layer: 'healthy' },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  void c; void L;
  return {
    id: 'mitochondrion', name: 'Inside a mitochondrion', body: 'mitochondrion', parent: 'neuronCell', layers: true,
    text: 'One mitochondrion from "Inside a neuron", about ' + (M.L).toFixed(1) + ' µm long, cut by the same plane and at true size: the membranes are 7 nm thick, the ATP synthase heads 10 nm wide. It is the same mitochondrion, with the same cristae, now in detail: the crista junctions, rows of ATP synthase on the cristae edges, the respiratory chain complexes on their faces, and the DNA and ribosomes in the matrix. Protons are too small to show, so a pink tint stands for them.',
    what: 'one mitochondrion cut open along its length: an orange outer membrane, a paler peach matrix inside, and brown cristae (folded sheets of the inner membrane) that stand across it. Small blue molecules (ATP synthase) line the edges of the cristae, teal clusters (respiratory chain) sit on their faces, and violet coils and dark slate dots (DNA and ribosomes) float in the matrix.',
    legend: { title: 'Colours', items: [[hex(COLORS.out), 'outer membrane (the parent\'s orange)'], [hex(COLORS.crista), 'cristae and crista junctions (the parent\'s brown)'], [hex(COLORS.matrix), 'matrix (the parent\'s peach)'], [hex(COLORS.rim), 'membrane cut edge'], [hex(COLORS.synthase), 'ATP synthase'], [hex(COLORS.rotor), 'its rotor'], [hex(COLORS.atp), 'ATP'], [hex(COLORS.complex), 'respiratory supercomplex'], [hex(COLORS.proton), 'pink tint: more protons (H⁺)'], [hex(COLORS.nucleoid), 'nucleoid (mitochondrial DNA)'], [hex(COLORS.ribo), 'mitoribosome'], [hex(COLORS.porin), 'porin channels (outer membrane)']] },
    regions: [
      { at: sp.matrix.map((v, i) => v + (i === 2 ? 0 : 0)), text: 'matrix', steps: ['matrix'] },
    ],
    span: VIEWS.mitochondrion.span,
    camera: { ...VIEWS.mitochondrion.camera, minDist: 6, maxDist: 520 },
    nav: {
      // built extent from MITO_MODEL (w ~ 0.5 µm, L ~ 1.5 µm -> ~54 x 148 x 27 units), sphere expanded to 395 units (3.95 µm) for 1.7x zoom-out
      bounds: { radius: 395 },
    },
    limits: { minAzimuth: -2.6, maxAzimuth: 2.6, minPolar: 0.3, maxPolar: 2.7 },
    anchor: anchorFor('neuronCell', 'mitochondrion', MITO_ANCHOR.at),
    fitWidth: 150,
    timeline,
    link: { id: 'neuronCell', label: 'See the whole cell ›' },
  };
}

export function generate() {
  const g = build();
  const place = placeDescriptor({ spots: g.spots, adSpots: g.adSpots, extra: g.extra });
  return { place, meshes: g.meshes, textures: [], arrays: g.arrays, parts: g.parts, extra: g.extra };
}

// (for the tests)
export { CELL_HI, CELL_LO, synStatic, synRotor, supercomplex, nucleoid, mitoribosome, monomers, rimFrames, complexes, matrixThings, porins, pack, layerData, focusSpots, modelOf, T, FRAME, CLIP, AT };
