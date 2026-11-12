// Inside a neuron: the cell body (soma) of one CA1 pyramidal neuron, cut open, at true size. About 30 µm tall in the
// default view; scene units are micrometres (1 unit = 1 µm). The cell is cut at the plane z = 0 (the front half, z > 0, is removed),
// so you look into the far half.
//
// What is drawn, and how:
//  - One plasma membrane: the soma, the apical dendrite (with one oblique branch), three basal dendrites and the axon, as a
//    single surface. Near the soma the surface is one marching-cubes mesh of a smooth union of shapes (so the dendrites flow out of
//    the cell body with no seam); farther out each branch continues as a tube that starts inside that mesh. The bilayer is 5 nm thick,
//    far less than a pixel, so the cut edge is drawn as a thin dark line (about 60 nm wide).
//  - Inside, at true size: the nucleus (about 10 µm) with its double envelope, nuclear pores, chromatin and a nucleolus; rough ER as
//    stacked sheets with ribosomes; smooth ER tubules; a Golgi stack with vesicles; mitochondria with cristae; lysosomes;
//    microtubules (25 nm) and neurofilaments (10 nm) running into the branches; and cargo vesicles that motors carry along them.
//  - Not drawn / simplified: the number and exact positions of organelles are a representative sample from a seeded generator, ribosomes
//    are fewer than in life, the dendrites and axon are shortened, only a few dozen of the hundreds of microtubules are drawn, and cargo
//    moves back and forth (real cargo goes one way for seconds at a time).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { createRng } from '../rng.js';
import { makeNoise3 } from '../kit/noise.js';
import { InstSet } from '../kit/instances.js';
import { tubeGeometry } from '../kit/tube.js';
import { sdfGeometry, tubeSd, smin, cutSegments, mottle } from '../kit/sdf.js';
import { sheetGeometry, poreGeometry, mitoGeometries, rodGeometry, spineGeometry, lumpGeometry } from '../kit/organelles.js';
import { VIEWS, anchorFor } from './layout.js';
import { SOMA_ANCHOR } from './neurons.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const Z = V3(0, 0, 1);
const SP = 0.5;                                  // spacing of the points along each branch (µm)
const DOM = { min: [-15, -19, -9], max: [15, 19, 0.35] };   // where the soma surface is meshed
const DURATION = 30;

// ---------- the nucleus: a slightly lumpy ellipsoid (true size about 10 µm) ----------
const NUC = { c: [0, 0.5, -0.4], r: [5.0, 5.35, 4.85] };
const noiseS = makeNoise3('neuronCell-shape');
const nucScale = (dx, dy, dz) => 1 + 0.05 * noiseS(dx * 1.8 + 5, dy * 1.8, dz * 1.8) + 0.025 * noiseS(dx * 4.2 + 9, dy * 4.2, dz * 4.2 - 3);
// the point of the outer nuclear membrane in direction d (unit vector)
const nucPoint = (dx, dy, dz) => { const m = nucScale(dx, dy, dz); return [NUC.c[0] + dx * NUC.r[0] * m, NUC.c[1] + dy * NUC.r[1] * m, NUC.c[2] + dz * NUC.r[2] * m]; };
// signed distance from the nuclear surface (negative inside); good enough for placing things
function nucDist(x, y, z) {
  const px = x - NUC.c[0], py = y - NUC.c[1], pz = z - NUC.c[2], L = Math.hypot(px, py, pz) || 1e-9;
  const dx = px / L, dy = py / L, dz = pz / L, m = nucScale(dx, dy, dz);
  return L - Math.hypot(dx * NUC.r[0] * m, dy * NUC.r[1] * m, dz * NUC.r[2] * m);
}
const GAP = 0.03;   // the space between the two nuclear membranes (30 nm)

// ---------- the branches ----------
function sampleBranch(def) {
  const curve = new THREE.CatmullRomCurve3(def.pts.map(p => V3(...p)), false, 'centripetal');
  const len = curve.getLength(), n = Math.max(2, Math.round(len / SP));
  const P = new Float32Array((n + 1) * 3), R = new Float32Array(n + 1), T = [];
  const m = def.rad.length;
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPointAt(u), t = curve.getUtoTmapping(u), f = t * (m - 1), k = Math.min(m - 2, Math.floor(f)), w = f - k;
    P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
    R[i] = def.rad[k] + (def.rad[k + 1] - def.rad[k]) * w;
    T.push(curve.getTangentAt(u));
  }
  const b = { ...def, P, R, T, n, len };
  // where the soma mesh ends and the tube begins (the tube starts 2 µm inside the mesh, a little wider, so no gap shows)
  const out = (i, mx, my) => Math.abs(P[i * 3]) > mx || Math.abs(P[i * 3 + 1]) > my;
  let e = -1, s = -1;
  for (let i = 0; i <= n; i++) { if (s < 0 && out(i, DOM.max[0] - 2, DOM.max[1] - 2)) s = i; if (e < 0 && out(i, DOM.max[0], DOM.max[1])) { e = i; break; } }
  b.sdfEnd = e < 0 ? n : e; b.tubeStart = s < 0 ? null : s;
  return b;
}
const BRANCH_DEFS = {
  apical: { part: 'apical', pts: [[0.1, 6.9, -0.3], [0.2, 10, 0], [0.9, 20, -0.3], [0.2, 32, 0.3], [-1.2, 46, -0.2], [-0.5, 62, 0.2], [0.8, 78, 0]], rad: [2.2, 2.05, 1.65, 1.25, 1.0, 0.85, 0.75] },
  oblique: { part: 'apical', pts: [[0.8, 11.5, 0], [5, 13.5, 0.2], [10.5, 17.5, -0.2], [17, 23, 0.3], [25, 28.5, 0], [33, 33, -0.2]], rad: [1.0, 0.95, 0.85, 0.72, 0.62, 0.55] },
  basal1: { part: 'basal', pts: [[-5, -4.5, 0], [-9, -7, 0.2], [-16, -11, -0.3], [-24, -15.5, 0.3], [-32, -20, 0], [-40, -25, -0.2]], rad: [1.7, 1.45, 1.1, 0.85, 0.7, 0.6] },
  basal2: { part: 'basal', pts: [[5, -4.8, 0], [9.5, -8, 0.1], [16, -13, -0.2], [22, -20, 0.2], [27, -29, 0], [31, -38, 0.1]], rad: [1.7, 1.45, 1.1, 0.85, 0.7, 0.6] },
  basal3: { part: 'basal', pts: [[-2.8, -7, 0], [-4.2, -11, -0.2], [-8, -17, 0.3], [-10, -26, 0], [-13, -35, -0.2], [-14, -44, 0]], rad: [1.5, 1.3, 1.0, 0.8, 0.65, 0.55] },
  axon: { part: 'axon', pts: [[1, -6, 0], [1.6, -10, 0], [1.9, -16, 0.1], [2, -28, 0.2], [2.4, -45, 0], [2.6, -62, 0]], rad: [2.4, 1.6, 0.62, 0.52, 0.5, 0.48] },
};
const BR = Object.fromEntries(Object.entries(BRANCH_DEFS).map(([k, d]) => [k, sampleBranch(d)]));
const BRANCHES = Object.values(BR);

// the soma, plus the start of every branch, as one signed distance function (negative inside)
const ellipsoidSd = (x, y, z, c, r) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * Math.min(r[0], r[1], r[2]);
const CONE = { P: new Float32Array([0, -1.5, 0, 0, 9, 0]), R: new Float32Array([7, 2.7]) };
function cellSd(x, y, z) {
  let d = smin(ellipsoidSd(x, y, z, [0, -2, 0], [7.8, 7, 6.8]), tubeSd(x, y, z, CONE.P, CONE.R, 0, 1), 3);
  for (const b of BRANCHES) d = smin(d, tubeSd(x, y, z, b.P, b.R, 0, b.sdfEnd), 1.5);
  return d;
}
export { cellSd };

// ---------- layout of everything inside (pure, seeded, computed once) ----------
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function segDist(p, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9;
  let t = ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / L2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - by * t, p[2] - a[2] - bz * t);
}
const GOLGI = { c: [0.6, 7.3, -1.1], axis: nrm([0.15, 1, 0.06]), radii: [1.05, 1.15, 1.1, 1.0, 0.82], step: 0.085 };

function makeLayout() {
  const rng = createRng('neuronCell-layout');
  const L = { stacks: [], mitos: [], lyso: [], vesicles: [], golgiVes: [], ser: [], spines: [], mts: [], nfs: [], cargo: [] };
  // -- rough ER stacks (Nissl substance) around the nucleus
  const nC = NUC.c;
  for (let tries = 0; tries < 700 && L.stacks.length < 9; tries++) {
    const th = rng.range(-Math.PI, Math.PI), dir = [Math.cos(th), Math.sin(th), 0];
    const nSh = rng.int(3, 5), gap = 0.2;
    const pt = nucPoint(dir[0], dir[1], 0), sR = Math.hypot(pt[0] - nC[0], pt[1] - nC[1]);
    const off = sR + 0.55 + (nSh - 1) * gap / 2, zc = -rng.range(0.1, 2.4);
    const c = [nC[0] + dir[0] * off, nC[1] + dir[1] * off, zc];
    let R = rng.range(0.95, 1.35), ok = false;
    const tan = [-dir[1], dir[0], 0];
    for (let k = 0; k < 4 && !ok; k++, R *= 0.88) {
      const pts = [c, [c[0] + tan[0] * R, c[1] + tan[1] * R, c[2]], [c[0] - tan[0] * R, c[1] - tan[1] * R, c[2]], [c[0], c[1], c[2] + R * 0.8], [c[0], c[1], c[2] - R]];
      ok = pts.every(q => cellSd(q[0], q[1], q[2]) < -0.55 && nucDist(q[0], q[1], q[2]) > 0.4);
    }
    if (!ok || L.stacks.some(s => Math.hypot(s.c[0] - c[0], s.c[1] - c[1], s.c[2] - c[2]) < 2.6)) continue;
    if (Math.hypot(c[0] - GOLGI.c[0], c[1] - GOLGI.c[1]) < 3.2) continue;
    let n = nrm([dir[0], dir[1], 0]);
    if (rng.chance(0.3)) n = nrm([dir[0], dir[1], rng.range(-1, 1) * 0.8]);   // a few sheets lean out of the plane
    const rot = rng.range(-0.3, 0.3); n = [n[0] * Math.cos(rot) - n[1] * Math.sin(rot), n[0] * Math.sin(rot) + n[1] * Math.cos(rot), n[2]];
    L.stacks.push({ c, n: nrm(n), nSh, gap, R, sheets: Array.from({ length: nSh }, () => ({ asp: rng.range(0.72, 1), roll: rng.range(0, 6.28), ph: rng.range(0, 6.28), k: rng.range(0.9, 1.08) })) });
  }
  const nearStack = (p, r) => L.stacks.some(s => Math.hypot(s.c[0] - p[0], s.c[1] - p[1], s.c[2] - p[2]) < s.R + r);
  const nearGolgi = (p, r) => Math.hypot(GOLGI.c[0] - p[0], GOLGI.c[1] - p[1], GOLGI.c[2] - p[2]) < 1.5 + r;
  // -- mitochondria: a cluster near the lower left (used by step 4), then others in the cytoplasm, then some in the branches
  const addMito = (p, dir, w, len, roll) => L.mitos.push({ p, dir: nrm(dir), w, L: len, roll });
  const endsOk = (p, dir, len, m) => [-1, 0, 1].every(s => { const q = [p[0] + dir[0] * len / 2 * s, p[1] + dir[1] * len / 2 * s, p[2] + dir[2] * len / 2 * s]; return cellSd(q[0], q[1], q[2]) < -m && nucDist(q[0], q[1], q[2]) > 0.55; });
  const clash = (p, len) => L.mitos.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < (o.L + len) / 2 * 0.72 + 0.4);
  const C4 = [-3.8, -5.4, -0.8];
  for (let tries = 0; tries < 3000 && L.mitos.length < 6; tries++) {
    const len = rng.range(1.0, 2.0), w = rng.range(0.4, 0.6), a = rng.range(0, Math.PI), dir = [Math.cos(a), Math.sin(a), rng.range(-0.18, 0.18)];
    const p = [C4[0] + rng.range(-1.9, 1.9), C4[1] + rng.range(-1.3, 1.3), C4[2] + rng.range(-0.7, 0.6)];
    if (L.mitos.length < 3) p[2] = rng.range(-0.1, 0.1);   // the first few lie across the cut plane, so their insides show
    if (!endsOk(p, nrm(dir), len, 0.5) || clash(p, len) || nearStack(p, 0.5)) continue;
    addMito(p, dir, w, len, rng.range(0, 6.28));
  }
  for (let tries = 0; tries < 9000 && L.mitos.length < 26; tries++) {
    const len = rng.range(1.0, 2.0), w = rng.range(0.4, 0.6), a = rng.range(0, Math.PI), dir = [Math.cos(a), Math.sin(a), rng.range(-0.25, 0.25)];
    const p = [rng.range(-7.5, 7.5), rng.range(-8.5, 9), rng.chance(0.65) ? rng.range(-2.6, 0.2) : rng.range(-5, -2.6)];
    if (!endsOk(p, nrm(dir), len, 0.5) || clash(p, len) || nearStack(p, 0.5) || nearGolgi(p, len / 2)) continue;
    addMito(p, dir, w, len, rng.range(0, 6.28));
  }
  const inBranch = { apical: 9, oblique: 4, basal1: 3, basal2: 3, basal3: 3, axon: 4 };
  for (const [k, cnt] of Object.entries(inBranch)) {
    const b = BR[k];
    for (let j = 0, tries = 0; j < cnt && tries < 400; tries++) {
      const s = rng.range(k === 'apical' ? 14 : 5, Math.min(b.len - 3, k === 'axon' ? 40 : 45)), i = Math.round(s / SP), T = b.T[i];
      const len = rng.range(1.0, 1.9), w = Math.min(rng.range(0.4, 0.55), 1.5 * b.R[i]);
      const N = V3().crossVectors(T, Z).normalize(), off = rng.range(-0.25, 0.25) * b.R[i];
      const p = [b.P[i * 3] + N.x * off, b.P[i * 3 + 1] + N.y * off, b.P[i * 3 + 2] + rng.range(-0.1, 0.1) - 0.05];
      const dir = [T.x, T.y, T.z + rng.range(-0.05, 0.05)];
      if (clash(p, len)) continue;
      addMito(p, dir, w, len, rng.range(0, 6.28)); j++;
    }
  }
  // -- lysosomes: in the cell body and a few along the apical dendrite (all behind the cut plane, so they show whole)
  for (let tries = 0; tries < 3000 && L.lyso.length < 9; tries++) {
    const r = rng.range(0.18, 0.27), p = [rng.range(-7, 7), rng.range(-8, 8.5), -rng.range(r + 0.15, 4)];
    if (cellSd(p[0], p[1], p[2]) > -(r + 0.5) || nucDist(p[0], p[1], p[2]) < r + 0.5 || nearStack(p, r + 0.4) || nearGolgi(p, r + 0.3)) continue;
    if (L.mitos.some(m => Math.hypot(m.p[0] - p[0], m.p[1] - p[1], m.p[2] - p[2]) < m.L / 2 + r + 0.3)) continue;
    if (L.lyso.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < 1.8)) continue;
    L.lyso.push({ p, r });
  }
  for (const [k, ss] of [['apical', [18, 31]], ['oblique', [10]], ['basal1', [14]]]) for (const s of ss) {
    const b = BR[k], i = Math.round(s / SP), r = 0.2;
    L.lyso.push({ p: [b.P[i * 3], b.P[i * 3 + 1], -0.45], r });
  }
  // -- vesicles in the Golgi region (budding off the rims and the far face) and a few free ones
  const gp = (i, th, rr, dy) => {
    const a = GOLGI.axis, u = nrm([a[1], -a[0], 0]), w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    const R = GOLGI.radii[i] * rr, h = i * GOLGI.step + dy;
    return [GOLGI.c[0] + a[0] * h + (u[0] * Math.cos(th) + w[0] * Math.sin(th)) * R, GOLGI.c[1] + a[1] * h + (u[1] * Math.cos(th) + w[1] * Math.sin(th)) * R, GOLGI.c[2] + a[2] * h + (u[2] * Math.cos(th) + w[2] * Math.sin(th)) * R];
  };
  for (let k = 0; k < 44; k++) {
    const i = rng.int(0, 4), p = gp(i, rng.range(0, 6.28), rng.range(0.98, 1.3) * (k % 4 === 0 ? 0.6 : 1), rng.range(-0.05, 0.3) + (k % 4 === 0 ? 0.18 : 0));
    if (p[2] > -0.1 || cellSd(p[0], p[1], p[2]) > -0.35 || nucDist(p[0], p[1], p[2]) < 0.3) continue;
    L.golgiVes.push({ p, r: rng.range(0.028, 0.045), kind: k % 7 === 0 ? 'coated' : 'plain' });
  }
  for (let tries = 0; tries < 4000 && L.vesicles.length < 70; tries++) {
    const p = [rng.range(-7.5, 7.5), rng.range(-8.5, 9), -rng.range(0.1, 4.5)], r = rng.range(0.025, 0.045);
    if (cellSd(p[0], p[1], p[2]) > -0.5 || nucDist(p[0], p[1], p[2]) < 0.4 || nearGolgi(p, 0)) continue;
    if (L.mitos.some(m => { const a = [m.p[0] - m.dir[0] * m.L / 2, m.p[1] - m.dir[1] * m.L / 2, m.p[2] - m.dir[2] * m.L / 2], b = [m.p[0] + m.dir[0] * m.L / 2, m.p[1] + m.dir[1] * m.L / 2, m.p[2] + m.dir[2] * m.L / 2]; return segDist(p, a, b) < m.w / 2 + 0.1; })) continue;
    if (L.lyso.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < o.r + 0.1)) continue;
    L.vesicles.push({ p, r });
  }
  // -- smooth ER: branching tubules through the cell body, and long ones running down every branch
  const free = (q) => cellSd(q[0], q[1], q[2]) < -0.4 && nucDist(q[0], q[1], q[2]) > 0.25 && !nearGolgi(q, -0.5) && q[2] < 0.1 &&
    !L.stacks.some(s => Math.hypot(s.c[0] - q[0], s.c[1] - q[1], s.c[2] - q[2]) < s.R * 0.7);
  const walk = (start, dir, steps, step = 0.4) => {
    const pts = [start]; let d = nrm(dir), p = start;
    for (let s = 0; s < steps; s++) {
      let moved = false;
      for (let t = 0; t < 8 && !moved; t++) {
        const u = rng.unit(), nd = nrm([d[0] * 1.5 + u[0] * 0.8, d[1] * 1.5 + u[1] * 0.8, d[2] * 1.5 + u[2] * 0.5]);
        const q = [p[0] + nd[0] * step, p[1] + nd[1] * step, p[2] + nd[2] * step];
        if (free(q)) { p = q; d = nd; pts.push(q); moved = true; }
      }
      if (!moved) break;
    }
    return pts;
  };
  for (let tries = 0; tries < 400 && L.ser.length < 20; tries++) {
    const st = L.stacks[rng.int(0, L.stacks.length - 1)];
    const q = [st.c[0] + rng.range(-1, 1) * st.R, st.c[1] + rng.range(-1, 1) * st.R, st.c[2] + rng.range(-0.5, 0.5)];
    if (!free([q[0], q[1], q[2]])) continue;
    const p = walk(q, rng.unit(), rng.int(8, 18)); if (p.length > 5) L.ser.push(p);
  }
  for (const b of BRANCHES) for (let k = 0; k < 3; k++) {
    const pts = [], a0 = rng.range(-0.55, 0.55), c0 = -rng.range(0.1, 0.6), i0 = rng.int(0, 6), i1 = Math.min(b.n, b.n - rng.int(0, 10));
    for (let i = i0; i <= i1; i += 2) {
      const T = b.T[i], N = V3().crossVectors(T, Z).normalize(), r = b.R[i], w = Math.sin(i * 0.11 + k * 2) * 0.1;
      pts.push([b.P[i * 3] + N.x * (a0 + w) * r, b.P[i * 3 + 1] + N.y * (a0 + w) * r, b.P[i * 3 + 2] + c0 * r]);
    }
    if (pts.length > 3 && pts.every(q => q[2] < 0.1)) L.ser.push(pts);
  }
  // -- spines: only on the far parts of the branches (the first stretch near the cell body has none), pointing out to the side
  const SPINE0 = { apical: 25, oblique: 3, basal1: 11, basal2: 11, basal3: 11 };
  for (const [k, s0] of Object.entries(SPINE0)) {
    const b = BR[k];
    for (let s = s0; s < b.len - 1; s += rng.range(0.45, 1.3)) {
      const i = Math.round(s / SP), N = V3().crossVectors(b.T[i], Z).normalize(), side = rng.chance(0.5) ? 1 : -1, g = rng.range(0, 0.6);
      if (k === 'oblique' && Math.abs(s - 17) < 1.1) continue;   // room for the marked spine
      const dir = V3(N.x * side * Math.cos(g), N.y * side * Math.cos(g), -Math.sin(g)).normalize(), r = b.R[i] - 0.1;
      L.spines.push({ kind: rng.pick(['mushroom', 'thin', 'thin', 'stubby', 'mushroom', 'thin']), p: [b.P[i * 3] + N.x * side * r, b.P[i * 3 + 1] + N.y * side * r, b.P[i * 3 + 2]], dir: [dir.x, dir.y, dir.z], s: rng.range(0.85, 1.15), mark: false });
    }
  }
  {   // the marked spine: a mushroom spine on the oblique branch, pointing down and out
    const b = BR.oblique, i = Math.round(17 / SP), N = V3().crossVectors(b.T[i], Z).normalize(), dir = V3(N.x * Math.cos(0.45), N.y * Math.cos(0.45), -Math.sin(0.45)).normalize(), r = b.R[i] - 0.1;
    L.spines.push({ kind: 'mushroom', p: [b.P[i * 3] + N.x * r, b.P[i * 3 + 1] + N.y * r, b.P[i * 3 + 2]], dir: [dir.x, dir.y, dir.z], s: 1, mark: true });
  }
  // -- microtubules and neurofilaments inside each branch (the part inside the cell body fans out from the root)
  const filament = (b, rMax, s0, s1, a0, c0, wob) => {
    const pts = [];
    for (let i = Math.round(s0 / SP); i <= Math.min(b.n, Math.round(s1 / SP)); i++) {
      const T = b.T[i], N = V3().crossVectors(T, Z).normalize(), r = b.R[i] * rMax, w = wob * Math.sin(i * 0.07 + a0 * 5) ;
      pts.push([b.P[i * 3] + N.x * (a0 * r + w), b.P[i * 3 + 1] + N.y * (a0 * r + w), b.P[i * 3 + 2] + c0 * r]);
    }
    return pts;
  };
  const diskPoint = () => { for (;;) { const a = rng.range(-1, 1), c = rng.range(-0.95, 0.12); if (a * a + c * c < 0.85) return [a, c]; } };
  const COUNTS = { apical: [30, 22], oblique: [8, 5], basal1: [12, 7], basal2: [12, 7], basal3: [12, 7], axon: [10, 8] };
  for (const [k, [nm, nn]] of Object.entries(COUNTS)) {
    const b = BR[k];
    for (let j = 0; j < nm; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.72, s0, s1, a, c, 0.05); if (pts.length > 4) L.mts.push({ branch: k, pts, c }); }
    for (let j = 0; j < nn; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.82, s0, s1, a, c, 0.08); if (pts.length > 4) L.nfs.push({ branch: k, pts }); }
  }
  // microtubule arcs round the nucleus, through the cell body
  for (let k = 0; k < 14; k++) {
    const a0 = rng.range(-Math.PI, Math.PI), span = rng.range(1.3, 3.3) * (rng.chance(0.5) ? 1 : -1), rho = rng.range(1.0, 1.9), zc = -rng.range(0.15, 3.0), pts = [];
    for (let s = 0; s <= 1.0001; s += 0.02) {
      const a = a0 + span * s, dx = Math.cos(a), dy = Math.sin(a), sp = nucPoint(dx, dy, 0), R = Math.hypot(sp[0] - NUC.c[0], sp[1] - NUC.c[1]) + rho;
      const q = [NUC.c[0] + dx * R, NUC.c[1] + dy * R, zc + 0.12 * Math.sin(a * 3 + k)];
      if (cellSd(q[0], q[1], q[2]) > -0.35 || nucDist(q[0], q[1], q[2]) < 0.5) { if (pts.length > 6) break; pts.length = 0; continue; }
      pts.push(q);
    }
    if (pts.length > 6) L.mts.push({ branch: 'soma', pts });
  }
  // cargo: vesicles carried along some of the microtubules (position at time t: start + amplitude * sin)
  const long = L.mts.map((m, i) => [m, i]).filter(([m]) => m.branch !== 'soma' && m.pts.length > 40 && m.c > -0.4);   // cargo rides microtubules on the near side of the branch, so other filaments do not hide it
  for (let k = 0; k < 56 && long.length; k++) {
    const [m, i] = k < 30 ? long.filter(([q]) => q.branch === 'apical')[rng.int(0, long.filter(([q]) => q.branch === 'apical').length - 1)] : long[rng.int(0, long.length - 1)];
    const len = (m.pts.length - 1) * SP;
    L.cargo.push({ mt: i, s0: rng.range(4, Math.max(5, len - 5)), amp: rng.range(2.5, 4.5), cycles: rng.pick([1, 1, 2]), ph: rng.range(0, 6.28), psi: rng.range(0, 1.2), side: rng.chance(0.5) ? 1 : -1, r: rng.range(0.032, 0.048) });
  }
  return L;
}
export const LAYOUT = makeLayout();

// the head of the marked spine, where the "membrane patch you saw" label points
const MARKED = LAYOUT.spines.find(s => s.mark);
export const SPINE_AT = [MARKED.p[0] + MARKED.dir[0] * 0.98, MARKED.p[1] + MARKED.dir[1] * 0.98, MARKED.p[2] + MARKED.dir[2] * 0.98];
// the middle of the busiest group of mitochondria, framed by step 4
const MITO_HOT = (() => {
  let best = null, bn = -1;
  for (const m of LAYOUT.mitos) { const n = LAYOUT.mitos.filter(o => Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1]) < 3).length; if (n > bn) { bn = n; best = m; } }
  const near = LAYOUT.mitos.filter(o => Math.hypot(o.p[0] - best.p[0], o.p[1] - best.p[1]) < 3);
  return [near.reduce((s, o) => s + o.p[0], 0) / near.length, near.reduce((s, o) => s + o.p[1], 0) / near.length, -0.6];
})();

// cargo: where vesicle i is at time t (a pure function of t): it rides its microtubule back and forth, sitting on the side of it
const CARGO_PATH = LAYOUT.cargo.map(c => {
  const pts = LAYOUT.mts[c.mt].pts, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  return { pts, cum, len: cum[cum.length - 1] };
});
const _tg = V3(0, 0, 0), _nn = V3(0, 0, 0), _up = V3(0, 0, 0);
function cargoPose(i, t) {
  const c = LAYOUT.cargo[i], m = CARGO_PATH[i];
  const s = Math.max(0.5, Math.min(m.len - 0.5, c.s0 + c.amp * Math.sin(2 * Math.PI * c.cycles * t / DURATION + c.ph)));
  let lo = 0, hi = m.cum.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (m.cum[mid] <= s) lo = mid; else hi = mid; }
  const u = (s - m.cum[lo]) / Math.max(1e-9, m.cum[hi] - m.cum[lo]), a = m.pts[lo], b = m.pts[hi];
  _tg.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  _nn.crossVectors(_tg, Z).normalize().multiplyScalar(c.side * Math.cos(c.psi));
  _up.copy(_nn).addScaledVector(Z, -Math.sin(c.psi)).normalize();
  return { at: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], up: [_up.x, _up.y, _up.z] };
}
// the middle of the busiest few micrometres of the apical dendrite, halfway through step 5 (t = 27 s)
const CARGO_HOT = (() => {
  const P = LAYOUT.cargo.map((c, i) => cargoPose(i, 27).at).filter(p => Math.abs(p[0]) < 4 && p[1] > 8 && p[1] < 40);
  let best = [0.3, 14, -0.8], bn = -1;
  for (const p of P) { const near = P.filter(q => Math.abs(q[1] - p[1]) < 3.2); if (near.length > bn) { bn = near.length; best = [near.reduce((s, q) => s + q[0], 0) / near.length, near.reduce((s, q) => s + q[1], 0) / near.length, -0.7]; } }
  return best;
})();

// where each step's labels should ring (the label ring prefers copies of a part near these points)
const REF = { rer: [-2.55, 6.1], ribo: [-3.65, 5.3, -0.9], ves: [0.6, 8.0], mito: MITO_HOT, crista: MITO_HOT };

// ---------- text ----------
const ALBERTS = (chapter) => ({ cite: 'Alberts et al., Molecular Biology of the Cell, 6th ed., Garland Science, 2014', note: chapter });
const SPRUSTON = { cite: 'Spruston, Nature Reviews Neuroscience 2008;9:206-221', note: 'Pyramidal neurons: dendritic structure and synaptic integration' };
const ISHIZUKA = { cite: 'Ishizuka, Cowan & Amaral, Journal of Comparative Neurology 1995;362:17-45', note: 'A quantitative analysis of the dendritic organization of pyramidal cells in the rat hippocampus' };
const PALAY = { cite: 'Palay & Palade, Journal of Biophysical and Biochemical Cytology 1955;1:69-88', note: 'The fine structure of neurons' };
const KOLE = { cite: 'Kole & Stuart, Neuron 2012;73:235-247', note: 'Signal processing in the axon initial segment' };
const BECK = { cite: 'Beck & Hurt, Nature Reviews Molecular Cell Biology 2017;18:73-89', note: 'The nuclear pore complex: understanding its function through structural insight' };
const HANUS = { cite: 'Hanus & Ehlers, Traffic 2008;9:1437-1445', note: 'Secretory outposts for the local processing of membrane cargo in neuronal dendrites' };
const FARQ = { cite: 'Farquhar & Palade, Trends in Cell Biology 1998;8:2-10', note: 'The Golgi apparatus: 100 years of progress and controversy' };
const ATTWELL = { cite: 'Attwell & Laughlin, Journal of Cerebral Blood Flow and Metabolism 2001;21:1133-1145', note: 'An energy budget for signaling in the grey matter of the brain' };
const PALADE52 = { cite: 'Palade, Anatomical Record 1952;114:427-451', note: 'The fine structure of mitochondria' };
const COGLIATI = { cite: 'Cogliati et al., Cell 2013;155:160-171', note: 'Mitochondrial cristae shape determines respiratory chain supercomplexes assembly and respiratory efficiency' };
const KAPITEIN = { cite: 'Kapitein & Hoogenraad, Neuron 2015;87:492-506', note: 'Building the neuronal microtubule cytoskeleton' };
const BAAS = { cite: 'Baas et al., PNAS 1988;85:8335-8339', note: 'Polarity orientation of microtubules in hippocampal neurons: uniformity in the axon and nonuniformity in the dendrite' };
const HIROKAWA = { cite: 'Hirokawa, Niwa & Tanaka, Neuron 2010;68:610-638', note: 'Molecular motors in neurons: transport mechanisms and roles in brain function, development, and disease' };
const VALE = { cite: 'Vale, Reese & Sheetz, Cell 1985;42:39-50', note: 'Identification of a novel force-generating protein, kinesin, involved in microtubule-based motility' };
const YUAN = { cite: 'Yuan et al., Cold Spring Harbor Perspectives in Biology 2017;9:a018309', note: 'Neurofilaments and neurofilament proteins in health and disease' };
const FERGUSON = { cite: 'Ferguson, Current Opinion in Neurobiology 2018;51:45-51', note: 'Axonal transport and maturation of lysosomes' };
const BERRIDGE = { cite: 'Berridge, Cell Calcium 2002;32:235-249', note: 'The endoplasmic reticulum: a multifunctional signaling organelle' };
const BOURNE = { cite: 'Bourne & Harris, Annual Review of Neuroscience 2008;31:47-67', note: 'Balancing structure and function at hippocampal dendritic spines' };

const TXT = {
  membrane: ['The plasma membrane (cell membrane) is one continuous surface that wraps the whole cell: the cell body, every dendrite and the axon. It is a lipid bilayer only 5 nm thick, far thinner than a pixel at this scale, so the cut edge is drawn as a dark line (1 to 2 pixels wide, never thinner than the real 5 nm). The pale surface is its inner face, seen because the front half of the cell has been cut away.'],
  apical: ['The apical dendrite leaves the top of the cell body and carries on, thinning, for hundreds of micrometres; only the first 80 µm are drawn, with one oblique branch. It is the same membrane and the same cytoplasm as the cell body, and it carries most of the cell\'s spines.'],
  basal: ['Basal dendrites leave the base of the cell body (a CA1 cell has several, each branching several times and reaching well over 100 µm; three unbranched ones are drawn, shortened). Like the apical dendrite they are lined with the same membrane and filled with the same cytoplasm.'],
  axon: ['The axon leaves the base of the cell body. The cone where the cell body narrows into it is the axon hillock, and its first stretch, about 1 µm wide, is the axon initial segment, where the cell\'s action potentials start. It is much thinner than the dendrites and is cut off at the bottom of the view.'],
  spines: ['Dendritic spines are small protrusions of the dendrite membrane, each receiving an excitatory synapse. They are drawn at true size (about 1 µm long, heads about 0.5 µm wide) and start well away from the cell body, as they do in life. The marked one stands for the spine whose membrane you saw in "Cell membrane".'],
  nucleus: ['The nucleus is about 10 µm across, the largest structure in the cell, and holds its DNA. Cut open here, you look into its far half; the DNA is read in the nucleus to make RNA copies, which leave through the pores.'],
  envelope: ['The nuclear envelope is a double membrane: two lipid bilayers about 30 nm apart, drawn as two lines at the cut edge (wider than the real 5 nm bilayers so they show). The outer one is continuous with the endoplasmic reticulum.'],
  pores: ['Nuclear pores are channels through both layers of the envelope, each about 120 nm wide, at about ten per µm² of envelope (a nucleus has thousands). They are the only route for large molecules: messenger RNA leaves through them, and proteins that work on DNA come in.'],
  chromatin: ['Chromatin is DNA wound round proteins. The darker regions (heterochromatin) are tightly packed and mostly switched off; the paler regions (euchromatin) are open and being read. The arrangement drawn is representative, not a map of a real nucleus.'],
  nucleolus: ['The nucleolus is a dense body inside the nucleus, here about 2 µm across, where the RNA and proteins of ribosomes are made and put together. Neurons typically have one large, easily seen nucleolus.'],
  rer: ['Rough endoplasmic reticulum (rough ER) is a stack of flat, membrane-bound cisternae, about 80 nm thick with their membranes, whose outer face is studded with ribosomes. It makes proteins that go into membranes or out of the cell. In neurons its stacks stain dark blue and are called Nissl substance.'],
  ribosomes: ['Ribosomes are the machines that build proteins, about 25 to 30 nm across, drawn at true size but fewer than in life so that each one can be seen. Those on the rough ER thread the new protein into the ER as they make it; ribosomes floating free make proteins that stay in the cytoplasm.'],
  ser: ['Smooth ER is a network of branching tubes, about 50 to 100 nm across, with no ribosomes. It is continuous with the rough ER, makes lipids and stores calcium, and in neurons it runs far out into the dendrites and axon.'],
  golgi: ['The Golgi apparatus is a stack of flat, curved, membrane-bound cisternae beside the ER. Proteins arrive at the face towards the nucleus, are trimmed and tagged with sugars as they pass through, and leave the far face in vesicles sorted by destination. Neurons also have small Golgi "outposts" out in the dendrites.'],
  vesicles: ['Vesicles are small membrane-bound compartments, here 50 to 90 nm across, that carry proteins and lipids from one compartment to the next. Those budding from the ER and the Golgi carry the receptors and channels that will end up in the cell membrane.'],
  mito: ['Mitochondria are about 0.5 µm wide and 1 to 2 µm long, with a smooth outer membrane and a folded inner one. They make most of the cell\'s ATP, the molecule that powers almost everything it does; a neuron spends much of its energy on pumps that restore the electrical charge across its membrane after each signal.'],
  cristae: ['Cristae are the folds of the mitochondrion\'s inner membrane. They hold the proteins that turn the energy of food into ATP, so more folds mean more room for them. Drawn as plates reaching in from alternate sides; real cristae are flat or tubular folds.'],
  lyso: ['Lysosomes are membrane-bound compartments of acid and digestive enzymes, about 0.1 to 1 µm across, that break down worn-out proteins and organelles. Their enzymes work only in acid, so a leak into the neutral cytoplasm does little harm. Neurons also send them along dendrites and the axon.'],
  mt: ['Microtubules are hollow tubes of the protein tubulin, 25 nm wide. They run along the dendrites and the axon like roads and are the tracks for molecular motors; in the axon they all point one way, in dendrites both ways. A few dozen are drawn; a real branch holds many more.'],
  nf: ['Neurofilaments are protein filaments, about 10 nm wide, that give the branches strength and help set their width. They are especially numerous in large axons. A representative few are drawn.'],
  cargo: ['A vesicle on the move: a motor protein (kinesin, drawn as a thin stalk with two feet) walks along a microtubule carrying it at about 1 µm/s. Here each one moves back and forth along its track; real cargo goes one way for seconds at a time, and dynein motors carry other cargo the other way.'],
};
const SRC = {
  membrane: [ALBERTS('chapter 10, Membrane structure'), SPRUSTON],
  apical: [SPRUSTON, ISHIZUKA], basal: [SPRUSTON, ISHIZUKA], axon: [KOLE], spines: [BOURNE],
  nucleus: [ALBERTS('chapter 4, DNA, chromosomes and genomes; chapter 12'), PALAY], envelope: [ALBERTS('chapter 12, the nuclear envelope')], pores: [BECK, ALBERTS('chapter 12, Transport into and out of the nucleus')],
  chromatin: [ALBERTS('chapter 4, Chromosomal DNA and its packaging')], nucleolus: [ALBERTS('chapter 6, The nucleolus')],
  rer: [PALAY, ALBERTS('chapter 12, The endoplasmic reticulum')], ribosomes: [ALBERTS('chapter 6, From RNA to protein')],
  ser: [BERRIDGE, ALBERTS('chapter 12, The endoplasmic reticulum')], golgi: [FARQ, HANUS], vesicles: [ALBERTS('chapter 13, Intracellular membrane traffic'), HANUS],
  mito: [ATTWELL, ALBERTS('chapter 14, Energy conversion: mitochondria'), PALADE52], cristae: [PALADE52, COGLIATI], lyso: [FERGUSON, ALBERTS('chapter 13')],
  mt: [KAPITEIN, BAAS], nf: [YUAN], cargo: [HIROKAWA, VALE],
};

// ---------- the timeline ----------
const spot = (at, dist) => ({ at, r: dist / 9.2 });   // framing radius for a camera distance (the engine frames about 9.2 radii away)
export const neuronCellTimeline = {
  duration: DURATION,
  title: 'What is inside a neuron',
  steps: [
    { id: 'wrap', t0: 0, t1: 6, title: 'One membrane wraps the whole cell',
      text: 'The cell membrane is a single continuous surface: it wraps the cell body (soma), runs on into the apical and basal dendrites, and narrows into the axon. The cell is cut open so you can see in. The bilayer is only 5 nm thick, so it shows here as a thin line. The membrane patch you saw in "Cell membrane" is a patch 25 nm across on a spine far out on a dendrite: invisible at this scale, but it is the same membrane.',
      goTo: 'membrane', goToLabel: 'See the membrane patch up close ›',
      highlight: ['membrane', 'apical', 'basal', 'axon', 'spines'], focusOn: [spot([6, 8, -1], 104)],
      labels: [
        { part: 'membrane', text: 'plasma membrane:\none surface round the whole cell', side: -1, up: 1 },
        { at: [1.2, 22, 0], text: 'apical dendrite', side: -1, up: -1 },
        { at: [-14, -9.5, 0], text: 'basal dendrite', side: -1, up: 1 },
        { at: [2.0, -24, 0], text: 'axon', side: 1, up: -1 },
        { part: 'spines', at: SPINE_AT, text: 'the membrane patch you saw\nis out here, on a spine', side: 1, up: 1 },
      ],
      sources: [ALBERTS('chapter 10'), SPRUSTON] },
    { id: 'nucleus', t0: 6, t1: 12, title: 'The nucleus holds the DNA',
      text: 'The nucleus is about 10 µm across, the largest thing in the cell. It is wrapped in a double membrane, the nuclear envelope, with thousands of nuclear pores. Inside, the DNA is wound with proteins into chromatin: the darker regions are tightly packed (heterochromatin), and the dense body is the nucleolus, where the parts of ribosomes are made.',
      highlight: ['nucleus', 'envelope', 'pores', 'chromatin', 'nucleolus'], focusOn: [spot([NUC.c[0], NUC.c[1], NUC.c[2]], 20)],
      labels: [
        { part: 'chromatin', text: 'DNA, wound into chromatin\n(darker = packed tight)', side: -1, up: 1 },
        { part: 'nucleolus', text: 'nucleolus', side: 1, up: -1 },
        { part: 'pores', text: 'nuclear pores', side: 1, up: 1 },
        { part: 'envelope', text: 'nuclear envelope:\na double membrane', side: -1, up: -1 },
      ],
      sources: [ALBERTS('chapter 4 and chapter 12'), BECK] },
    { id: 'proteins', t0: 12, t1: 18, title: 'Rough ER and Golgi make and pack proteins',
      text: 'Ribosomes on the stacked cisternae of rough ER build proteins and thread them into the ER. Vesicles carry them on to the Golgi apparatus, where they are trimmed, tagged and sorted. Receptors and channels meant for the cell membrane leave the Golgi in vesicles bound for the surface, many for the dendrites. The stacked rough ER is the Nissl substance of the light microscope.',
      highlight: ['rer', 'ribosomes', 'golgi', 'vesicles'], focusOn: [spot([-1.2, 6.4, -1], 12)],
      labels: [
        { part: 'rer', text: 'rough ER: stacked cisternae', side: 1, up: -1 },
        { part: 'ribosomes', text: 'ribosomes (the dots)', side: 1, up: 1 },
        { part: 'golgi', text: 'Golgi apparatus', side: -1, up: 1 },
        { part: 'vesicles', text: 'vesicles carrying proteins', side: -1, up: -1 },
      ],
      sources: [PALAY, FARQ, HANUS] },
    { id: 'mito', t0: 18, t1: 24, title: 'Mitochondria make ATP',
      text: 'Mitochondria are about 0.5 µm wide and 1 to 2 µm long. Their inner membrane is folded into cristae, which hold the machinery that turns food energy into ATP. A neuron spends most of its energy on the pumps that restore the charge across its membrane, so it needs many: about 50 are drawn in the cell body and branches.',
      highlight: ['mito', 'cristae'], focusOn: [spot(MITO_HOT, 10)],
      labels: [
        { part: 'mito', text: 'mitochondrion (0.5 x 1.5 µm)', side: 1, up: -1 },
        { part: 'cristae', text: 'cristae: folds of the inner membrane,\nwhere ATP is made', side: -1, up: 1 },
      ],
      sources: [ATTWELL, PALADE52, COGLIATI] },
    { id: 'cytoskeleton', t0: 24, t1: 30, title: 'The cytoskeleton runs into the branches and carries cargo',
      text: 'Microtubules (green) and neurofilaments (lilac) run from the cell body into the dendrites and the axon. Motor proteins walk along the microtubules carrying vesicles at about 1 µm/s (each moves back and forth along its track here). This is how new receptors and channels reach the far branches, including a spine far out on a dendrite.',
      highlight: ['mt', 'nf', 'cargo'], focusOn: [spot(CARGO_HOT, 7)],
      labels: [
        { part: 'mt', text: 'microtubule (25 nm wide)', side: 1, up: 1 },
        { part: 'nf', text: 'neurofilament (10 nm)', side: -1, up: -1 },
        { part: 'cargo', text: 'cargo vesicle on a motor', side: 1, up: -1 },
      ],
      sources: [KAPITEIN, HIROKAWA, VALE] },
  ],
};

// tubeGeometry closes both ends; the end that meets the soma mesh must stay open so the lumen is continuous
function dropStartCap(g, nPts, radial) {
  const I = g.index.array, a = (nPts - 1) * radial * 6, len = radial * 3, out = new I.constructor(I.length - len);
  out.set(I.subarray(0, a), 0); out.set(I.subarray(a + len), a);
  for (let i = 0; i < out.length; i += 3) { const t = out[i + 1]; out[i + 1] = out[i + 2]; out[i + 2] = t; }   // tubeGeometry winds inwards: turn the faces so the outside is the front
  g.setIndex(new THREE.BufferAttribute(out, 1));
}

// ---------- build ----------
const mat = (c, o = {}) => phys(c, { r: 0.6, clip: true, ...o });
const COL = {
  outer: 0xd9b4a8, lining: 0xeacfbf, rim: 0x7d4a56,
  nucOuter: 0x8d94bd, nucLining: 0xd9d3ea, chromatin: 0x56628f, euchromatin: 0x9aa3cc, nucleolus: 0x7b4f7a, envRim: 0x4d4a78,
  rer: 0x73a7b8, ribo: 0x33485a, ser: 0xc6d392, golgi: 0xd6b052, ves: 0xcdb1d9, coated: 0xb8a0d0,
  mitoOut: 0xd48a5a, mitoMatrix: 0xeec6a2, crista: 0xbc6a44, lyso: 0x8b8444,
  mt: 0x6faf8c, nf: 0xbba9d1, cargo: 0xd98fb5, motor: 0x8f7bb0, spine: 0xdcb5aa,
};

function build() {
  const root = new THREE.Group();
  const parts = [];
  const noise = makeNoise3('neuronCell-surface');
  const rngB = createRng('neuronCell-build');
  const mk = (id, name, objects, extra = {}) => { parts.push({ id, name, text: TXT[id][0], objects, sources: SRC[id] || [], ...extra }); };
  const m4 = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const put = (set, i, p, dir, roll, sx, sy, sz) => {
    qa.setFromUnitVectors(UP, vp.set(dir[0], dir[1], dir[2]).normalize());
    if (roll) { qb.setFromAxisAngle(vp, roll); qa.premultiply(qb); }
    vs.set(sx, sy, sz); m4.compose(vp.set(p[0], p[1], p[2]), qa, vs); set.mesh.setMatrixAt(i, m4);
  };
  const BIG = 120;

  // ---- the plasma membrane: the soma mesh and the tubes that continue each branch ----
  const somaGeo = sdfGeometry(cellSd, DOM.min, DOM.max, 0.35);
  mottle(somaGeo, 0xffffff, noise, 0.06, 0.45);
  const shell = (geo, list) => {
    const o = new THREE.Mesh(geo, mat(COL.outer, { r: 0.55, side: THREE.FrontSide })); o.material.vertexColors = true;
    const i = new THREE.Mesh(geo, mat(COL.lining, { r: 0.9, side: THREE.BackSide })); i.material.vertexColors = true;
    root.add(o, i); list.push(o, i);
  };
  const outerObjs = { membrane: [], apical: [], basal: [], axon: [] };
  shell(somaGeo, outerObjs.membrane);
  const tubeGeos = [];
  for (const b of BRANCHES) {
    if (b.tubeStart === null) continue;
    const pts = [], rad = [];
    for (let i = b.tubeStart; i <= b.n; i++) { pts.push(V3(b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2])); rad.push(b.R[i] * 1.012); }
    const g = tubeGeometry(pts, rad, 20, true);
    dropStartCap(g, pts.length, 20);
    mottle(g, 0xffffff, noise, 0.06, 0.4);
    shell(g, outerObjs[b.part]);
    tubeGeos.push(g);
  }
  // the cut rim: a dark line wherever a surface meets the cut plane. Its width follows the zoom (about 1.7 pixels, never thinner
  // than the real 5 nm bilayer), because the true bilayer is far less than a pixel at most zooms.
  const lineSet = (segList, color, px) => {
    const n = segList.length / 4, set = new InstSet(new THREE.BoxGeometry(1, 1, 1), mat(color, { r: 0.6, clip: false }), n, BIG), ang = new Float32Array(n), len = new Float32Array(n);
    for (let i = 0; i < n; i++) { const dx = segList[i * 4 + 2] - segList[i * 4], dy = segList[i * 4 + 3] - segList[i * 4 + 1]; ang[i] = Math.atan2(dy, dx); len[i] = Math.hypot(dx, dy); }
    const write = w => {
      for (let i = 0; i < n; i++) set.set(i, (segList[i * 4] + segList[i * 4 + 2]) / 2, (segList[i * 4 + 1] + segList[i * 4 + 3]) / 2, 0, len[i] * 1.2 + w * 0.6, w, w, 0, 0, ang[i]);
      set.flush(); set.width = w;
    };
    write(px * 0.0376);
    set.fit = (unitPerPx) => { const w = Math.max(0.005, px * unitPerPx); if (Math.abs(w / set.width - 1) > 0.05) write(w); };
    return set;
  };
  const rim = lineSet([...cutSegments(somaGeo), ...tubeGeos.flatMap(g => cutSegments(g))], COL.rim, 1.7);
  root.add(rim.mesh);
  // `part.anchorPenalty` steers a label's ring to a chosen region of the line
  mk('membrane', 'Plasma membrane', [...outerObjs.membrane, rim.mesh], {
    anchorPenalty: p => 0.07 * Math.hypot(p.x + 7.3, p.y + 3, 0), anchorMinScale: 0,
  });
  mk('apical', 'Apical dendrite', outerObjs.apical);
  mk('basal', 'Basal dendrites', outerObjs.basal);
  mk('axon', 'Axon hillock and initial segment', outerObjs.axon);

  // ---- spines ----
  const kinds = ['mushroom', 'thin', 'stubby'], sets = {};
  for (const k of kinds) {
    const list = LAYOUT.spines.filter(s => s.kind === k);
    const set = new InstSet(spineGeometry(k), mat(COL.spine, { r: 0.6, side: THREE.DoubleSide }), list.length, BIG);
    list.forEach((s, i) => { put(set, i, s.p, s.dir, 0, s.s, s.s, s.s); });
    set.flush(); root.add(set.mesh); sets[k] = set;
  }
  mk('spines', 'Dendritic spines', kinds.map(k => sets[k].mesh), { anchorMinScale: 0 });

  // ---- the nucleus: envelope (two shells), nucleoplasm lining, pores, chromatin, nucleolus ----
  const shellGeo = (inset) => {
    const g = new THREE.SphereGeometry(1, 96, 64);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    const m = mergeVertices(g, 1e-5); g.dispose();
    const P = m.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), pt = nucPoint(x, y, z);
      let nx = x / NUC.r[0], ny = y / NUC.r[1], nz = z / NUC.r[2]; const l = Math.hypot(nx, ny, nz) || 1;
      P.setXYZ(i, pt[0] - nx / l * inset, pt[1] - ny / l * inset, pt[2] - nz / l * inset);
    }
    m.computeVertexNormals(); m.computeBoundingSphere();
    return m;
  };
  const envOuter = shellGeo(0), envInner = shellGeo(GAP);
  const nucOuter = new THREE.Mesh(envOuter, mat(COL.nucOuter, { r: 0.5, side: THREE.FrontSide }));
  const nucIn = new THREE.Mesh(envInner, mat(COL.nucLining, { r: 0.9, side: THREE.BackSide }));
  mottle(envInner, 0xffffff, noise, 0.08, 0.7); nucIn.material.vertexColors = true;
  root.add(nucOuter, nucIn);
  const envRim = lineSet([...cutSegments(envOuter), ...cutSegments(envInner)], COL.envRim, 0.8);
  root.add(envRim.mesh);
  mk('nucleus', 'Nucleus', [nucIn], { anchorMinScale: 0 });
  mk('envelope', 'Nuclear envelope (double membrane)', [nucOuter, envRim.mesh], { anchorMinScale: 0, anchorPenalty: p => 0.05 * Math.hypot(p.x + 4.9, p.y - 1.2, 0) });

  // nuclear pores: dart throwing on the outer membrane, only on the half we can see
  {
    const P = envOuter.attributes.position, I = envOuter.index, tris = [];
    let total = 0;
    for (let t = 0; t < I.count / 3; t++) {
      const a = I.getX(t * 3), b = I.getX(t * 3 + 1), c = I.getX(t * 3 + 2);
      const cz = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3; if (cz > 0.05) continue;
      const ax = P.getX(b) - P.getX(a), ay = P.getY(b) - P.getY(a), az = P.getZ(b) - P.getZ(a), bx = P.getX(c) - P.getX(a), by = P.getY(c) - P.getY(a), bz = P.getZ(c) - P.getZ(a);
      const area = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); total += area; tris.push([a, b, c, total]);
    }
    const bary = (A, i, j, k, w, u, v) => [A.getX, A.getY, A.getZ].map(f => w * f.call(A, i) + u * f.call(A, j) + v * f.call(A, k));
    const pores = [], cell = 0.18, hash = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    const N = envOuter.attributes.normal, want = Math.round(total * 9);
    for (let tries = 0; tries < want * 4 && pores.length < want; tries++) {
      const r = rngB.next() * total; let lo = 0, hi = tris.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][3] < r) lo = mid + 1; else hi = mid; }
      const [a, b, c] = tris[lo]; let u = rngB.next(), v = rngB.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v, pos = bary(P, a, b, c, w, u, v);
      if (pos[2] > 0.05) continue;
      const nn = nrm(bary(N, a, b, c, w, u, v));
      const kx = Math.floor(pos[0] / cell), ky = Math.floor(pos[1] / cell), kz = Math.floor(pos[2] / cell);
      let clashes = false;
      for (let i = -1; i <= 1 && !clashes; i++) for (let j = -1; j <= 1 && !clashes; j++) for (let k = -1; k <= 1 && !clashes; k++) {
        const l = hash.get(`${kx + i},${ky + j},${kz + k}`); if (l) for (const q of l) if (Math.hypot(q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]) < 0.17) { clashes = true; break; }
      }
      if (clashes) continue;
      pores.push({ p: [pos[0] - nn[0] * GAP / 2, pos[1] - nn[1] * GAP / 2, pos[2] - nn[2] * GAP / 2], n: nn });
      const kk = key(...pos); (hash.get(kk) || hash.set(kk, []).get(kk)).push(pos);
    }
    const set = new InstSet(poreGeometry(8), mat(0x6f77a6, { r: 0.55, side: THREE.DoubleSide }), pores.length, BIG);
    pores.forEach((q, i) => put(set, i, q.p, q.n, rngB.range(0, 6.28), 1, 1, 1));
    set.flush(); root.add(set.mesh);
    mk('pores', 'Nuclear pores', [set.mesh], { anchorMinScale: 0 });
  }

  // chromatin: dark clumps lining the envelope and scattered through the nucleus
  {
    const NUCLEOLUS = { c: [-0.9, 0.9, -2.3], r: 1.3 };
    const clumpG = lumpGeometry(1, noise, { detail: 1, amount: 0.3, freq: 1.2 });
    const list = [];
    for (let tries = 0; tries < 3000 && list.length < 230; tries++) {
      const d = rngB.unit(), f = 1 - Math.pow(rngB.next(), 1.6) * 0.62, pt = nucPoint(d[0], d[1], d[2]);
      const p = [NUC.c[0] + (pt[0] - NUC.c[0]) * f, NUC.c[1] + (pt[1] - NUC.c[1]) * f, NUC.c[2] + (pt[2] - NUC.c[2]) * f];
      const size = rngB.range(0.1, 0.3) * (f > 0.82 ? 1.2 : 0.85);
      if (p[2] + size > 0.05) continue;
      if (Math.hypot(p[0] - NUCLEOLUS.c[0], p[1] - NUCLEOLUS.c[1], p[2] - NUCLEOLUS.c[2]) < NUCLEOLUS.r + size + 0.1) continue;
      if (nucDist(p[0], p[1], p[2]) > -(size * 0.5 + GAP + 0.04)) continue;
      list.push({ p, size, edge: f > 0.82, d });
    }
    const set = new InstSet(clumpG, mat(0xffffff, { r: 0.9 }), list.length, BIG);
    const col = new THREE.Color();
    list.forEach((c, i) => {
      if (c.edge) put(set, i, c.p, c.d, rngB.range(0, 6.28), c.size * 1.5, c.size * 0.5, c.size * 1.4); else put(set, i, c.p, rngB.unit(), rngB.range(0, 6.28), c.size, c.size * rngB.range(0.6, 1), c.size * rngB.range(0.8, 1.2));
      set.mesh.setColorAt(i, col.set(c.edge ? COL.chromatin : COL.euchromatin).multiplyScalar(rngB.range(0.85, 1.12)));
    });
    set.flush(); root.add(set.mesh);
    mk('chromatin', 'Chromatin (DNA and protein)', [set.mesh], { anchorMinScale: 0 });
    const nuGeo = lumpGeometry(NUCLEOLUS.r, noise, { detail: 3, amount: 0.12, freq: 1.1 });
    mottle(nuGeo, 0xffffff, noise, 0.28, 3.2);
    const nu = new THREE.Mesh(nuGeo, mat(COL.nucleolus, { r: 0.85 })); nu.material.vertexColors = true;
    nu.position.set(...NUCLEOLUS.c); root.add(nu);
    mk('nucleolus', 'Nucleolus', [nu]);
  }

  // ---- rough ER: stacks of sheets, and the ribosomes on them ----
  {
    const sheetG = sheetGeometry({ h: 0.04, wob: 0.13, segs: 36, phase: 0.4 });
    let nSheets = 0; for (const s of LAYOUT.stacks) nSheets += s.nSh;
    const set = new InstSet(sheetG, mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }), nSheets, BIG);
    const ribo = [];
    let k = 0;
    for (const st of LAYOUT.stacks) {
      for (let j = 0; j < st.nSh; j++, k++) {
        const sh = st.sheets[j], off = (j - (st.nSh - 1) / 2) * st.gap, R = st.R * sh.k;
        const c = [st.c[0] + st.n[0] * off, st.c[1] + st.n[1] * off, st.c[2] + st.n[2] * off];
        put(set, k, c, st.n, sh.roll, R, 1, R * sh.asp);
        // ribosomes on both faces of the sheet (a local frame: y along the normal)
        qa.setFromUnitVectors(UP, vp.set(st.n[0], st.n[1], st.n[2]).normalize()); qb.setFromAxisAngle(vp, sh.roll); qa.premultiply(qb);
        const area = Math.PI * (R * 0.78) * (R * 0.78) * sh.asp, n = Math.round(area * 2 * 55);
        for (let q = 0; q < n; q++) {
          const rr = Math.sqrt(rngB.next()) * 0.78, a = rngB.range(0, 6.2832), face = q % 2 ? 1 : -1;
          const lp = new THREE.Vector3(Math.cos(a) * rr * R, face * 0.054, Math.sin(a) * rr * R * sh.asp).applyQuaternion(qa);
          const wp = [c[0] + lp.x, c[1] + lp.y, c[2] + lp.z];
          if (wp[2] > 0.12) continue;
          ribo.push(wp);
        }
      }
    }
    set.flush(); root.add(set.mesh);
    mk('rer', 'Rough endoplasmic reticulum (Nissl substance)', [set.mesh], { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.rer[0], p.y - REF.rer[1]) });
    const rset = new InstSet(new THREE.IcosahedronGeometry(0.014, 0), mat(COL.ribo, { r: 0.6 }), ribo.length, BIG);
    ribo.forEach((p, i) => rset.set(i, p[0], p[1], p[2], 1));
    rset.flush(); root.add(rset.mesh);
    mk('ribosomes', 'Ribosomes', [rset.mesh], { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ribo[0], p.y - REF.ribo[1], p.z - REF.ribo[2]) });
  }

  // ---- smooth ER ----
  {
    const rods = [];
    for (const path of LAYOUT.ser) for (let i = 0; i < path.length - 1; i++) rods.push([path[i], path[i + 1]]);
    const set = new InstSet(rodGeometry(7), mat(COL.ser, { r: 0.55 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.12; put(set, i, a, d, 0, 0.028, l, 0.028); });
    set.flush(); root.add(set.mesh);
    mk('ser', 'Smooth endoplasmic reticulum', [set.mesh], { anchorMinScale: 0 });
  }

  // ---- Golgi: five bowl-shaped plates, and vesicles ----
  {
    const plateG = sheetGeometry({ h: 0.017, bend: 0.3, bulge: 1.3, wob: 0.1, segs: 36, phase: 1.1 });
    plateG.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.02, 0), 1.3);   // anchor in the plate itself, not in the hollow of the bowl
    const set = new InstSet(plateG, mat(COL.golgi, { r: 0.55, side: THREE.DoubleSide }), GOLGI.radii.length, BIG);
    GOLGI.radii.forEach((R, i) => {
      const a = GOLGI.axis, h = i * GOLGI.step;
      put(set, i, [GOLGI.c[0] + a[0] * h, GOLGI.c[1] + a[1] * h, GOLGI.c[2] + a[2] * h], a, i * 0.9, R, 1, R * 0.88);
    });
    set.flush(); root.add(set.mesh);
    mk('golgi', 'Golgi apparatus', [set.mesh], { anchorMinScale: 0 });
    const list = [...LAYOUT.golgiVes, ...LAYOUT.vesicles.map(v => ({ ...v, kind: 'plain' }))];
    const vset = new InstSet(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff, { r: 0.5 }), list.length, BIG);
    const col = new THREE.Color();
    list.forEach((v, i) => { vset.set(i, v.p[0], v.p[1], v.p[2], v.r); vset.mesh.setColorAt(i, col.set(v.kind === 'coated' ? COL.coated : COL.ves).multiplyScalar(rngB.range(0.92, 1.08))); });
    vset.flush(); root.add(vset.mesh);
    mk('vesicles', 'Vesicles', [vset.mesh], { anchorMinScale: 0, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ves[0], p.y - REF.ves[1]) });
  }

  // ---- mitochondria ----
  {
    const g = mitoGeometries(9);
    const n = LAYOUT.mitos.length;
    const outer = new InstSet(g.outer, mat(0xffffff, { r: 0.5, side: THREE.FrontSide }), n, BIG);
    const inner = new InstSet(g.inner, mat(COL.mitoMatrix, { r: 0.85, side: THREE.BackSide }), n, BIG);
    const cr = new InstSet(g.cristae, mat(COL.crista, { r: 0.6, side: THREE.DoubleSide }), n, BIG);
    const col = new THREE.Color();
    LAYOUT.mitos.forEach((m, i) => {
      for (const s of [outer, inner, cr]) put(s, i, m.p, m.dir, m.roll, m.w / 2, m.L / 2, m.w / 2);
      outer.mesh.setColorAt(i, col.set(COL.mitoOut).multiplyScalar(0.92 + 0.14 * ((i * 37) % 11) / 11));
    });
    for (const s of [outer, inner, cr]) { s.flush(); root.add(s.mesh); }
    mk('mito', 'Mitochondria', [outer.mesh, inner.mesh], { anchorMinScale: 0.1, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.mito[0], p.y - REF.mito[1]) });
    mk('cristae', 'Cristae', [cr.mesh], { anchorMinScale: 0.1, anchorOk: i => LAYOUT.mitos[i].p[2] > -0.22 && LAYOUT.mitos[i].p[2] < 0.2, /* only a mitochondrion that the cut plane has opened shows its cristae */ anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.crista[0], p.y - REF.crista[1]) });
  }

  // ---- lysosomes ----
  {
    const set = new InstSet(lumpGeometry(1, noise, { detail: 2, amount: 0.1, freq: 1.5 }), mat(COL.lyso, { r: 0.75 }), LAYOUT.lyso.length, BIG);
    LAYOUT.lyso.forEach((l, i) => put(set, i, l.p, rngB.unit(), rngB.range(0, 6.28), l.r, l.r, l.r));
    set.flush(); root.add(set.mesh);
    mk('lyso', 'Lysosomes', [set.mesh], { anchorMinScale: 0.1 });
  }

  // ---- microtubules, neurofilaments (instanced rods) and cargo ----
  const rodsOf = (list, sides, radius, color, id, name) => {
    const rods = [];
    for (const f of list) for (let i = 0; i < f.pts.length - 1; i++) rods.push([f.pts[i], f.pts[i + 1]]);
    const set = new InstSet(rodGeometry(sides), mat(color, { r: 0.5 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.06; put(set, i, a, d, 0, radius, l, radius); });
    set.flush(); root.add(set.mesh);
    mk(id, name, [set.mesh], { anchorMinScale: 0 });
  };
  rodsOf(LAYOUT.mts, 5, 0.0125, COL.mt, 'mt', 'Microtubules');
  rodsOf(LAYOUT.nfs, 3, 0.005, COL.nf, 'nf', 'Neurofilaments');

  // cargo: a vesicle (80 nm) on a kinesin (stalk and two feet), riding a microtubule
  const motorG = (() => {
    const stalk = new THREE.CylinderGeometry(0.0045, 0.0045, 0.06, 5); stalk.translate(0, 0.03, 0);
    const feet = [-1, 1].map(s => { const f = new THREE.SphereGeometry(0.008, 6, 4); f.translate(s * 0.007, -0.002, 0); return f; });
    const a = [stalk, ...feet].map(x => { const y = x.toNonIndexed(); y.deleteAttribute('uv'); return y; });
    return a.reduce((acc, x) => (acc ? mergeGeo(acc, x) : x), null);
  })();
  function mergeGeo(a, b) {
    const pa = a.attributes.position.array, pb = b.attributes.position.array, na = a.attributes.normal.array, nb = b.attributes.normal.array;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([...pa, ...pb]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from([...na, ...nb]), 3));
    return g;
  }
  const cargoSet = new InstSet(new THREE.IcosahedronGeometry(1, 1), mat(COL.cargo, { r: 0.45 }), LAYOUT.cargo.length, BIG);
  const motorSet = new InstSet(motorG, mat(COL.motor, { r: 0.5 }), LAYOUT.cargo.length, BIG);
  root.add(cargoSet.mesh, motorSet.mesh);
  function placeCargo(t) {
    LAYOUT.cargo.forEach((c, i) => {
      const { at, up } = cargoPose(i, t), r0 = 0.0125;
      put(motorSet, i, [at[0] + up[0] * r0, at[1] + up[1] * r0, at[2] + up[2] * r0], up, 0, 1, 1, 1);
      const d = r0 + 0.06 + c.r;
      cargoSet.set(i, at[0] + up[0] * d, at[1] + up[1] * d, at[2] + up[2] * d, c.r);
    });
    cargoSet.flush(); motorSet.flush();
  }
  placeCargo(0);
  mk('cargo', 'Cargo vesicle on a motor', [cargoSet.mesh, motorSet.mesh], { anchorMinScale: 0 });

  const fwd = new THREE.Vector3();
  return {
    root, parts, setLayer() {},
    update(t, dt, state, camera) {
      placeCargo(t || 0);
      if (camera && camera.getWorldDirection) {   // the cut lines keep a constant width on screen
        camera.getWorldDirection(fwd);
        const d = fwd.z < -0.05 ? -camera.position.z / fwd.z : camera.position.length();
        const unitPerPx = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 800;
        rim.fit(unitPerPx); envRim.fit(unitPerPx);
      }
    },
  };
}

register({
  id: 'neuronCell', name: 'Inside a neuron', parent: 'neurons',
  text: 'The cell body of one CA1 pyramidal neuron, about 30 µm across the view, cut open at the front so you can look in, with the first stretch of its dendrites and axon. Everything is at true size: the nucleus (about 10 µm), mitochondria (0.5 × 1.5 µm), ribosomes (28 nm) and microtubules (25 nm). Step through the five stages, or click a part.',
  what: 'the cell body of one neuron, cut in half. The pale lining is the cell membrane seen from inside, with the dendrites leaving at the top and bottom and the axon starting at the bottom. The nucleus (violet), enclosed by the nuclear envelope, is in the middle.',
  legend: { title: 'Colours', items: [['#eacfbf', 'cell membrane (inner face)'], ['#7d4a56', 'membrane cut edge'], ['#d9d3ea', 'nucleus'], ['#6e6395', 'chromatin'], ['#54447c', 'nucleolus'], ['#73a7b8', 'rough ER'], ['#33485a', 'ribosomes'], ['#c6d392', 'smooth ER'], ['#d6b052', 'Golgi'], ['#d48a5a', 'mitochondria'], ['#8b8444', 'lysosomes'], ['#6faf8c', 'microtubules'], ['#bba9d1', 'neurofilaments'], ['#d98fb5', 'cargo vesicles']] },
  regions: [
    { at: [-12.5, 4, -0.5], text: 'outside the cell', steps: ['wrap'] },
    { at: [-3.5, -6.8, -0.5], text: 'cytoplasm', steps: ['wrap'] },
    { at: [0.5, 1.2, -0.5], text: 'nucleus', steps: ['wrap'] },
    { at: [-8.6, 5.5, -0.5], text: 'outside the cell', steps: ['nucleus', 'proteins'] },
    { at: [7.8, -5.2, -0.5], text: 'cytoplasm', steps: ['nucleus', 'proteins', 'mito'] },
    { at: [0.3, -3.2, -0.5], text: 'nucleus', steps: ['proteins'] },
  ],
  span: VIEWS.neuronCell.span,
  camera: { ...VIEWS.neuronCell.camera, minDist: 1.6, maxDist: 135 },
  limits: { minAzimuth: -1.25, maxAzimuth: 1.25, minPolar: 0.55, maxPolar: 2.4 },
  anchor: anchorFor('neurons', 'neuronCell', SOMA_ANCHOR),
  fitWidth: 36,
  build,
  timeline: neuronCellTimeline,
});
