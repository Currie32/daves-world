// Inside a neuron: the cell body (soma) of one CA1 pyramidal neuron, cut open, at true size. About 30 µm tall in the
// default view; scene units are micrometres (1 unit = 1 µm) and the cell body is at the origin, exactly as in "A whole neuron".
//
// This is the SAME cell as the whole-neuron place, not a copy of it: the surface, the dendrites, the axon, the spines, the colours and
// the position all come from the same functions (kit/neuronMesh.js, grown by kit/pyramidal.js). What this place adds is the cut and
// what is inside. When you zoom in from "A whole neuron" the cell looks the same; about a quarter of a second after you arrive the
// front half (z > 0) is cut away with a plane that sweeps across the cell, and the inside shows.
//
// What is drawn, and how:
//  - The outside of the cell is the parent's: the soma surface (one smooth marching-cubes mesh), the dendrite and axon tubes, and the
//    spines. The bilayer is 5 nm thick, far less than a pixel, so the cut edge is drawn as a thin dark line (about 60 nm wide).
//    Where the cut opens the cell, the inside face of the membrane shows in a paler tone of the same pink.
//  - Inside, at true size: the nucleus (about 10 µm) with its double envelope, nuclear pores, chromatin and a nucleolus; rough ER as
//    stacked sheets with ribosomes, the nearest ones opening into the nuclear envelope through flared bridges (Nissl substance, kit/nissl.js); smooth ER tubules;
//    a Golgi stack of holed plates with short rim tubules (kit/golgi.js), with vesicles; mitochondria with cristae; lysosomes;
//    microtubules (25 nm) and neurofilaments (10 nm) running into the branches; and cargo vesicles that motors carry along them.
//  - The cytoplasm between them is crowded: free ribosomes, many strung along one mRNA (polysomes, appended after everything else from their
//    own random stream: kit/cytoplasm.js), and a faint grain that stands for the small proteins (too small to see; not molecules).
//  - Not drawn / simplified: the number and exact positions of organelles are a representative sample from a seeded generator, the free
//    ribosomes and those on the ER sheets are a sample of the real thousands (each drawn at true size, but far fewer), organelles are only placed within about 50 µm of the cell body, only a few dozen of the hundreds of
//    microtubules are drawn, and cargo moves back and forth (real cargo goes one way for seconds at a time).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { register, get as getPlace } from '../registry.js';
import { phys, grain, MATRIX_GRAIN, OUTER_GRAIN, CUT_PLANES } from '../kit/materials.js';
import { createRng } from '../rng.js';
import { makeNoise3 } from '../kit/noise.js';
import { InstSet } from '../kit/instances.js';
import { cutSegments, mottle, tubeSd } from '../kit/sdf.js';
import { growPolysomes, grainPoints, segmentGrid, RIBO_R } from '../kit/cytoplasm.js';
import { sheetGeometry, poreGeometry, rodGeometry, lumpGeometry, bridgeGeometry, golgiPlateGeometry } from '../kit/organelles.js';
import { growNissl, sheetFrame, sheetPoint, inStack, SHEET, BEND_CLASSES } from '../kit/nissl.js';
import { golgiHoles, golgiRimTubules } from '../kit/golgi.js';
import { mitoModel, mitoFrame, cutPlaneOf, surfacePoint } from '../kit/mitochondrion.js';
import { mitoMeshes } from '../kit/mitochondrionMesh.js';
import { ca1, DS, SOMA, frames } from '../kit/pyramidal.js';
import {
  makeShared, cellMaterial, somaSd, somaGeometry, stripStemCaps, dendriteGeometries, axonGeometries, nucleusGeometry, nucleusPoint, nucleusScale,
  buildSpines, attachTubePick, spansOf, layerBands, cellView, setLookOn, PAL, LOOKS,
} from '../kit/neuronMesh.js';
import PINS from '../pins/neuronCell.json';
import { VIEWS, anchorFor } from './layout.js';
import { SOMA_ANCHOR } from './neuron.js';
import { transportAnchor, vesicleStartY } from '../levels/transport/anchorMath.js';

const cell = ca1();
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const Z = V3(0, 0, 1);
const SP = 0.5;                                  // spacing of the points along filaments and ER tubes (µm)
const DURATION = 30;
const NEAR = { x: 50, y: 75, z: 30 };            // organelles, the cut line and the inner lining are limited to this box around the cell body (µm)
const inNear = p => Math.abs(p[0]) < NEAR.x && Math.abs(p[1]) < NEAR.y && Math.abs(p[2]) < NEAR.z;

// ---------- the nucleus: the whole neuron's own (slightly lumpy ellipsoid, true size about 10 µm) ----------
const NUC = SOMA.nucleus;
const nucPoint = nucleusPoint;   // the point of the outer nuclear membrane in direction d (unit vector)
// signed distance from the nuclear surface (negative inside); good enough for placing things
function nucDist(x, y, z) {
  const px = x - NUC.c[0], py = y - NUC.c[1], pz = z - NUC.c[2], L = Math.hypot(px, py, pz) || 1e-9;
  const dx = px / L, dy = py / L, dz = pz / L, m = nucleusScale(dx, dy, dz);
  return L - Math.hypot(dx * NUC.r[0] * m, dy * NUC.r[1] * m, dz * NUC.r[2] * m);
}
// the point of the outer nuclear membrane (the drawn envelope, exactly) that lies in direction d (any length) from the centre of the nucleus
export const nucOuterPoint = (dx, dy, dz) => {
  const a = dx / NUC.r[0], b = dy / NUC.r[1], c = dz / NUC.r[2], l = Math.hypot(a, b, c) || 1;
  return nucPoint(a / l, b / l, c / l);
};
const GAP = 0.03;   // the space between the two nuclear membranes (30 nm)

// ---------- the cell body's surface: the whole neuron's own signed distance function (negative inside) ----------
export const cellSd = somaSd(cell);

// ---------- the branches: the cell's own, from kit/pyramidal.js ----------
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// A point, tangent, radius and cross-section frame at distance s (µm) along a branch: linear between the cell's own points (one every
// DS µm), so everything that follows a branch lies on its grown centreline. n is sideways in the picture, w points away from the viewer.
function frameAt(b, s) {
  frames(b);
  const f = Math.min(b.n - 1.0001, Math.max(0, s / DS)), i = Math.floor(f), w = f - i, L = (a, k) => a[i * 3 + k] + (a[i * 3 + 3 + k] - a[i * 3 + k]) * w;
  const p = [L(b.P, 0), L(b.P, 1), L(b.P, 2)], t = nrm([L(b.T, 0), L(b.T, 1), L(b.T, 2)]), r = b.R[i] + (b.R[i + 1] - b.R[i]) * w;
  let n = [t[1], -t[0], 0]; if (Math.hypot(n[0], n[1]) < 0.25) n = [-t[2], 0, t[0]];   // sideways in the picture (along the view direction for a branch running towards the viewer)
  n = nrm(n);
  let back = crs(n, t); if (back[2] > 0) back = back.map(x => -x);
  return { p, t, r, n, w: back };
}
// the part of a branch's first 60 µm that lies in the far half (z <= 2): branches that leave towards the viewer are cut away with the front half
const behind = b => { let s = 0, m = 0; for (let i = 0; i < b.n && i * DS < 60; i++) { s += b.P[i * 3 + 2]; m++; } return s / m <= 2; };
const trunk = cell.trunk, axon = cell.axon;
const obliques = cell.branches.filter(b => b.kind === 'oblique' && b.parent === trunk.id && b.P[1] < 90 && behind(b));
const prims = cell.branches.filter(b => b.kind === 'basal' && b.parent === null && behind(b));
const forks = cell.branches.filter(b => b.kind === 'basal' && prims.some(q => q.id === b.parent) && behind(b) && inNear([b.P[0], b.P[1], b.P[2]]));
// what lives in each branch: [microtubules, neurofilaments], mitochondria, smooth-ER tubes, and where along it (µm) mitochondria may sit
const BR = [
  { key: 'apical', b: trunk, mt: [30, 22], mito: 9, ser: 3, sM: [14, 45] },
  ...obliques.map(b => ({ key: 'oblique', b, mt: [6, 4], mito: 1, ser: 2, sM: [5, 45] })),
  ...prims.map(b => ({ key: 'basal', b, mt: [12, 7], mito: 3, ser: 3, sM: [5, 40] })),
  ...forks.map(b => ({ key: 'fork', b, mt: [5, 3], mito: 0, ser: 0, sM: [3, 20] })),
  { key: 'axon', b: axon, mt: [10, 8], mito: 4, ser: 3, sM: [5, 40] },
];

export const CONTENT_BRANCHES = BR.map(x => x.b);   // the cell's own branches that carry organelles and filaments

// ---------- layout of everything inside (pure, seeded, computed once) ----------
function segDist(p, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9;
  let t = ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / L2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - by * t, p[2] - a[2] - bz * t);
}
// is the ball (q, m) in the volume of the Golgi and its budding vesicles? (a flat cylinder along the stack axis)
const nearGolgiVol = (q, m) => {
  const d = [q[0] - GOLGI.c[0], q[1] - GOLGI.c[1], q[2] - GOLGI.c[2]], h = d[0] * GOLGI.axis[0] + d[1] * GOLGI.axis[1] + d[2] * GOLGI.axis[2];
  return Math.hypot(d[0] - GOLGI.axis[0] * h, d[1] - GOLGI.axis[1] * h, d[2] - GOLGI.axis[2] * h) < 1.9 + m && h > -0.4 - m && h < 1.05 + m;
};
const GOLGI_BEND = 0.38;   // how far the rim of a plate lifts above its middle (µm): a bowl
const GOLGI = { c: [0.6, 7.3, -1.1], axis: nrm([0.15, 1, 0.06]), radii: [1.05, 1.15, 1.1, 1.0, 0.82], step: 0.085 };

function makeLayout() {
  const rng = createRng('neuronCell-layout');
  const L = { stacks: [], mitos: [], lyso: [], vesicles: [], golgiVes: [], ser: [], mts: [], nfs: [], cargo: [] };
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
  for (const sp of BR) {
    for (let j = 0, tries = 0; j < sp.mito && tries < 400; tries++) {
      const hi = Math.min(sp.b.len - 3, sp.sM[1]), s = rng.range(sp.sM[0], Math.max(sp.sM[0] + 1, hi)), f = frameAt(sp.b, s);
      const len = rng.range(1.0, 1.9), w = Math.min(rng.range(0.4, 0.55), 1.5 * f.r), off = rng.range(-0.25, 0.25) * f.r, dz = rng.range(-0.1, 0.1) + 0.05;
      const p = [f.p[0] + f.n[0] * off + f.w[0] * dz, f.p[1] + f.n[1] * off + f.w[1] * dz, f.p[2] + f.n[2] * off + f.w[2] * dz];
      const dir = [f.t[0], f.t[1], f.t[2] + rng.range(-0.05, 0.05)];
      if (!inNear(p) || clash(p, len)) continue;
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
  for (const [b, ss] of [[trunk, [18, 31]], [obliques[0], [10]], [prims[0], [14]]]) for (const s of ss) {
    const f = frameAt(b, s), r = 0.2, o = Math.min(0.45, f.r - r - 0.15);   // behind the axis, and wholly inside a thin branch
    L.lyso.push({ p: [f.p[0] + f.w[0] * o, f.p[1] + f.w[1] * o, f.p[2] + f.w[2] * o], r });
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
  for (const sp of BR) for (let k = 0; k < sp.ser; k++) {
    const pts = [], a0 = rng.range(-0.55, 0.55), c0 = rng.range(0.1, 0.6), s0 = rng.range(0, 3), s1 = sp.b.len - rng.range(0, 5);
    for (let s = s0; s <= s1; s += 1) {
      const f = frameAt(sp.b, s), w = Math.sin(s * 0.22 + k * 2) * 0.1, r = f.r;
      const q = [f.p[0] + f.n[0] * (a0 + w) * r + f.w[0] * c0 * r, f.p[1] + f.n[1] * (a0 + w) * r + f.w[1] * c0 * r, f.p[2] + f.n[2] * (a0 + w) * r + f.w[2] * c0 * r];
      if (!inNear(q)) break;
      pts.push(q);
    }
    if (pts.length > 3 && pts.every(q => q[2] < 0.1)) L.ser.push(pts);
  }
  // -- microtubules and neurofilaments inside each branch (the part inside the cell body fans out from the root)
  const filament = (b, rMax, s0, s1, a0, c0, wob) => {
    const pts = [];
    for (let s = s0; s <= Math.min(b.len, s1); s += SP) {
      const f = frameAt(b, s), r = f.r * rMax, w = wob * Math.sin(s * 0.14 + a0 * 5), o = -c0 * r;
      const q = [f.p[0] + f.n[0] * (a0 * r + w) + f.w[0] * o, f.p[1] + f.n[1] * (a0 * r + w) + f.w[1] * o, f.p[2] + f.n[2] * (a0 * r + w) + f.w[2] * o];
      if (!inNear(q)) break;
      pts.push(q);
    }
    return pts;
  };
  const diskPoint = () => { for (;;) { const a = rng.range(-1, 1), c = rng.range(-0.95, 0.12); if (a * a + c * c < 0.85) return [a, c]; } };
  for (const sp of BR) {
    const [nm, nn] = sp.mt, b = sp.b;
    for (let j = 0; j < nm; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.72, s0, s1, a, c, 0.05); if (pts.length > 4) L.mts.push({ branch: sp.key, pts, c }); }
    for (let j = 0; j < nn; j++) { const [a, c] = diskPoint(), s0 = rng.range(0, 8), s1 = Math.min(b.len, s0 + rng.range(30, 80)); const pts = filament(b, 0.82, s0, s1, a, c, 0.08); if (pts.length > 4) L.nfs.push({ branch: sp.key, pts }); }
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
  const apicalLong = long.filter(([q]) => q.branch === 'apical');
  for (let k = 0; k < 56 && long.length; k++) {
    const [m, i] = k < 30 && apicalLong.length ? apicalLong[rng.int(0, apicalLong.length - 1)] : long[rng.int(0, long.length - 1)];
    const len = (m.pts.length - 1) * SP;
    L.cargo.push({ mt: i, s0: rng.range(4, Math.max(5, len - 5)), amp: rng.range(2.5, 4.5), cycles: rng.pick([1, 1, 2]), ph: rng.range(0, 6.28), psi: rng.range(0, 1.2), side: rng.chance(0.5) ? 1 : -1, r: rng.range(0.032, 0.048) });
  }
  return L;
}
export const LAYOUT = makeLayout();
// Each mitochondrion has its own shape and its own cristae (kit/mitochondrion.js), made from its seed name 'mito-<index>' and its width and
// length. "Inside a mitochondrion" calls the same function with the same names, so the child shows exactly the parent's mitochondrion.
export const mitoModelOf = i => mitoModel('mito-' + i, { w: LAYOUT.mitos[i].w, L: LAYOUT.mitos[i].L }, { cut: cutPlaneOf(LAYOUT.mitos[i]) });
export const MITO_MODELS = LAYOUT.mitos.map((m, i) => mitoModelOf(i));

// ---------- more rough ER and the crowd (appendices to the layout above: their own random streams, computed after it, so nothing above moves) ----------
// Where the zoom into "Transport on a microtubule" lands: no new geometry may come within this of the anchor piece of microtubule (its vesicle hangs
// 60 nm off it), so the child's picture is not crowded by what only the parent adds. Null when the layout has no transport cargo.
function transportKeepOut(L) {
  if (!L.cargo.some(c => c.extra)) return null;
  const A = transportAnchor(L), pts = L.mts[A.mt].pts;
  return { a: pts[A.seg], b: pts[A.seg + 1], d: 0.45 };
}
// More rough ER (kit/nissl.js): radial stacks joined to the outer nuclear membrane by flared bridges, and stacks that wrap the nucleus. Its own random
// stream, computed after the first nine stacks (which stay exactly where they are), and clear of every mitochondrion, lysosome, vesicle, the Golgi, the nucleus,
// the filaments (0.05 µm of space; more round the microtubules that carry cargo), the cell wall, and the piece of microtubule and the vesicle the zoom into
// "Transport on a microtubule" continues (0.45 µm round that piece, see `transportKeepOut`).
export function makeNissl(L) {
  const rng = createRng('neuronCell-er2');
  const cargoMt = new Set(L.cargo.map(c => c.mt)), gMt = segmentGrid(0.3), gOther = segmentGrid(0.3);
  L.mts.forEach((m, i) => (cargoMt.has(i) ? gMt : gOther).addPolyline(m.pts, 0.0125));
  for (const f of L.nfs) gOther.addPolyline(f.pts, 0.005);
  for (const t of L.ser) gOther.addPolyline(t, 0.028);
  const caps = L.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], w: o.w / 2, c: o.p, reach: o.L / 2 + o.w / 2 + 0.3 }));
  const balls = [...L.lyso.map(l => [l.p, l.r * 1.12]), ...L.vesicles.map(v => [v.p, v.r]), ...L.golgiVes.map(v => [v.p, v.r])];
  const keep = transportKeepOut(L);
  const clear = (q, m) => {
    if (keep && segDist(q, keep.a, keep.b) < keep.d + m) return false;
    if (nearGolgiVol(q, m)) return false;
    for (const [c, r] of balls) if (Math.abs(q[0] - c[0]) < r + m && Math.abs(q[1] - c[1]) < r + m && Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < r + m) return false;
    for (const o of caps) if (Math.abs(q[0] - o.c[0]) < o.reach && Math.abs(q[1] - o.c[1]) < o.reach && segDist(q, o.a, o.b) < o.w + m) return false;
    return gMt.gap(q[0], q[1], q[2], 0) > 0.2 && gOther.gap(q[0], q[1], q[2], 0) > 0.12;
  };
  return growNissl({ rng, nuc: { c: NUC.c, point: nucOuterPoint, dist: nucDist }, wall: q => cellSd(q[0], q[1], q[2]), clear, old: L.stacks, showBridge: p => ((p[0] - NUC.c[0]) / NUC.r[0]) ** 2 + ((p[1] - NUC.c[1]) / NUC.r[1]) ** 2 > 0.93 });
}
// The crowd: free ribosomes and polysomes in the cell body and the first stretches of the branches, behind the cut plane. Each is kept clear of
// every mitochondrion (capsule), lysosome, vesicle, the Golgi, the nucleus (and its envelope), every rough ER stack, the filaments
// (0.05 µm of space, 0.17 µm round the microtubules that carry cargo, so a vesicle on its motor never touches one), the smooth ER and the cell wall,
// and the transport anchor (see `transportKeepOut`).
export const CROWD_N = 5000;   // free ribosomes drawn (a sample, fewer than in life; each costs 20 triangles)
export function makeCrowd(L) {
  const rng = createRng('neuronCell-crowd');
  const cargoMt = new Set(L.cargo.map(c => c.mt)), gMt = segmentGrid(0.3), gOther = segmentGrid(0.3);
  L.mts.forEach((m, i) => (cargoMt.has(i) ? gMt : gOther).addPolyline(m.pts, 0.0125));
  for (const f of L.nfs) gOther.addPolyline(f.pts, 0.005);
  for (const t of L.ser) gOther.addPolyline(t, 0.028);
  const stacks = [...L.stacks, ...(L.er2 || [])];
  const balls = [...L.lyso.map(l => [l.p, l.r * 1.12 + 0.05]), ...L.vesicles.map(v => [v.p, v.r + 0.03]), ...L.golgiVes.map(v => [v.p, v.r + 0.03])];
  let cur = null;   // the branch the chain being grown belongs to: { b, i0, i1 } (null in the cell body)
  const bridges = (L.er2 || []).flatMap(st => st.bridges || []);
  const caps = L.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], c: o.p, reach: o.L / 2 + o.w / 2 + 0.2, w: o.w / 2 + 0.06 }));
  const keep = transportKeepOut(L);
  const free = (p, r) => {
    if (!(p[2] < -0.03) || !inNear(p)) return false;
    if (keep && segDist(p, keep.a, keep.b) < keep.d + r) return false;
    const [x, y, z] = p, m = r + 0.06;
    if (nearGolgiVol(p, r)) return false;
    for (const [c, rr] of balls) if (Math.abs(c[0] - x) < rr + r && Math.abs(c[1] - y) < rr + r && Math.hypot(c[0] - x, c[1] - y, c[2] - z) < rr + r) return false;
    for (const o of caps) if (Math.abs(o.c[0] - x) < o.reach && Math.abs(o.c[1] - y) < o.reach && segDist(p, o.a, o.b) < o.w + r) return false;
    for (const st of stacks) if (inStack(st, p, r + 0.08)) return false;
    for (const b of bridges) if (segDist(p, b.p0, b.p1) < 0.5 + r + 0.05) return false;
    if (nucDist(x, y, z) < r + 0.08) return false;
    if (gMt.gap(x, y, z, r) <= 0.17 || gOther.gap(x, y, z, r) <= 0.05) return false;
    return cellSd(x, y, z) < -m || !!(cur && tubeSd(x, y, z, cur.b.P, cur.b.R, cur.i0, cur.i1) < -m);
  };
  // where chains start: three quarters in the cell body (most of them near the cut plane, where they are in plain view), the rest in
  // the first stretches of the branches
  const wBr = BR.map(x => (x.key === 'apical' ? 4 : x.key === 'basal' ? 2 : 1)), wSum = wBr.reduce((a, b) => a + b, 0);
  const seed = () => {
    if (rng.chance(0.74)) { cur = null; return [rng.range(-10, 10), rng.range(-11, 11), -(0.04 + 6 * Math.pow(rng.next(), 1.8))]; }
    let k = rng.next() * wSum, i = 0; while (k > wBr[i] && i < BR.length - 1) { k -= wBr[i]; i++; }
    const b = BR[i].b, s = rng.range(0, Math.min(b.len, 26)), f = frameAt(b, s), a = rng.range(-0.85, 0.85), c = rng.range(0.04, 0.8), k0 = Math.floor(s / DS);
    cur = { b, i0: Math.max(0, k0 - 4), i1: Math.min(b.n - 1, k0 + 5) };
    return [f.p[0] + f.n[0] * a * f.r + f.w[0] * c * f.r, f.p[1] + f.n[1] * a * f.r + f.w[1] * c * f.r, f.p[2] + f.n[2] * a * f.r + f.w[2] * c * f.r];
  };
  const crowd = growPolysomes({ rng, seed, free, total: CROWD_N });
  cur = null;
  return { ...crowd, free };
}
// The cargo the zoom into "Transport on a microtubule" continues: one more vesicle, appended after all the others (their indexes and the
// random draws are unchanged), on the microtubule the child is anchored on, where the child's kinesin carries its vesicle when its
// timeline starts. Same radius, colour and distance off the microtubule as the child's. It hangs along the child's x axis and moves very
// slowly (under 60 nm during the "cytoskeleton" step, t = 24 to 30 s, where the link to the child is), so it is where the child shows it.
export const TRANSPORT_T = 27;
export const TRANSPORT_CARGO = (() => {
  const A = transportAnchor(LAYOUT), pts = LAYOUT.mts[A.mt].pts;
  let s = 0; for (let i = 1; i <= A.seg; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  const seg = Math.hypot(pts[A.seg + 1][0] - pts[A.seg][0], pts[A.seg + 1][1] - pts[A.seg][1], pts[A.seg + 1][2] - pts[A.seg][2]);
  const c = { mt: A.mt, s0: s + seg / 2 + vesicleStartY(A.radius * 1000) / 1000, amp: 0.5, cycles: 1, ph: 0, psi: A.cargoPsi, side: A.cargoSide, r: A.radius, extra: true, up: A.frame[0], T0: TRANSPORT_T };
  LAYOUT.cargo.push(c);
  return { index: LAYOUT.cargo.length - 1, anchor: A };
})();
// After the transport cargo above, so the sheets and the crowd see it and its microtubule as obstacles.
LAYOUT.er2 = makeNissl(LAYOUT);   // before the crowd, which keeps clear of these sheets and bridges
LAYOUT.crowd = makeCrowd(LAYOUT);

// The marked spine: one of the cell's own spines (the instanced ones the whole-neuron place draws), a mushroom spine on a basal dendrite, in
// the far half and facing sideways, so it shows whole beside its dendrite. It stands for the spine whose membrane the Cell membrane place shows.
export const MARKED = (() => {
  const S = cell.spines;
  let best = -1, score = Infinity;
  for (let i = 0; i < S.n; i++) {
    const b = cell.branches[S.branch[i]];
    if (S.kind[i] !== 0 || b.kind !== 'basal' || b.parent !== null || !behind(b)) continue;
    const k = S.scale[i], h = [0, 1, 2].map(a => S.pos[i * 3 + a] + S.dir[i * 3 + a] * 0.98 * k), dz = S.dir[i * 3 + 2];
    if (h[2] > -0.3 || h[2] < -1.5 || dz > -0.3 || dz < -0.75 || Math.abs(S.dir[i * 3]) < 0.5 || Math.hypot(h[0], h[1]) < 20 || Math.abs(h[0]) > 45) continue;
    const sc = Math.abs(h[2] + 0.8) + 0.02 * Math.hypot(h[0], h[1]);
    if (sc < score) { score = sc; best = i; }
  }
  if (best < 0) throw new Error('no spine for the marked spine');
  const k = S.scale[best];
  return { index: best, branch: S.branch[best], at: [0, 1, 2].map(a => Math.round((S.pos[best * 3 + a] + S.dir[best * 3 + a] * 0.98 * k) * 100) / 100) };
})();
// the head of the marked spine, where the "membrane patch you saw" label points
export const SPINE_AT = MARKED.at;
// the middle of the busiest group of mitochondria, framed by step 4
export const MITO_HOT = (() => {
  let best = null, bn = -1;
  for (const m of LAYOUT.mitos) { const n = LAYOUT.mitos.filter(o => Math.hypot(o.p[0] - m.p[0], o.p[1] - m.p[1]) < 3).length; if (n > bn) { bn = n; best = m; } }
  const near = LAYOUT.mitos.filter(o => Math.hypot(o.p[0] - best.p[0], o.p[1] - best.p[1]) < 3);
  return [near.reduce((s, o) => s + o.p[0], 0) / near.length, near.reduce((s, o) => s + o.p[1], 0) / near.length, -0.6];
})();

// a mitochondrion wholly behind the cut plane (drawn whole, as an orange rod) near the busiest group: where step 4's label "mitochondrion" points
const MITO_LABEL = (() => {
  let best = null, bd = Infinity;
  for (const m of LAYOUT.mitos) {
    const zhi = m.p[2] + m.w / 2 + m.L / 2 * Math.abs(m.dir[2]);
    if (zhi > -0.08) continue;
    const d = Math.hypot(m.p[0] - MITO_HOT[0], m.p[1] - MITO_HOT[1]);
    if (d < bd) { bd = d; best = m; }
  }
  return [best.p[0], best.p[1], best.p[2] + best.w / 2 * 0.5].map(x => Math.round(x * 100) / 100);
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
  // the transport cargo (c.extra) rests at s0 at t = T0 and eases away: (1 - cos) / 2 has no speed there
  const s = c.extra ? c.s0 + c.amp * (1 - Math.cos(2 * Math.PI * (t - c.T0) / DURATION)) / 2
    : Math.max(0.5, Math.min(m.len - 0.5, c.s0 + c.amp * Math.sin(2 * Math.PI * c.cycles * t / DURATION + c.ph)));
  let lo = 0, hi = m.cum.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (m.cum[mid] <= s) lo = mid; else hi = mid; }
  const u = (s - m.cum[lo]) / Math.max(1e-9, m.cum[hi] - m.cum[lo]), a = m.pts[lo], b = m.pts[hi];
  _tg.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  _nn.crossVectors(_tg, Z).normalize().multiplyScalar(c.side * Math.cos(c.psi));
  _up.copy(_nn).addScaledVector(Z, -Math.sin(c.psi)).normalize();
  if (c.up) _up.set(c.up[0], c.up[1], c.up[2]);   // the transport cargo hangs along the child's x axis, exactly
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

// points on the cell's own branches, for the labels: on the cut edge of the branch (where the cut plane meets its membrane), not in the
// lumen, where filaments would hide them (rounded to 0.1 µm)
const r1 = p => p.map(x => Math.round(x * 10) / 10);
const edgeOf = (b, s, side = 1) => { const f = frameAt(b, s); return r1([f.p[0] + side * f.n[0] * f.r * 0.9, f.p[1] + side * f.n[1] * f.r * 0.9, 0]); };
const LABEL_AT = { apical: edgeOf(trunk, 14, -1), basal: edgeOf(prims[0], 14, 1), axon: edgeOf(axon, 11, 1) };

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
const PERKINS = { cite: 'Perkins et al., Journal of Structural Biology 1997;119:260-272', note: 'Electron tomography of neuronal mitochondria: three-dimensional structure and organization of cristae and membrane contacts' };
const FREY = { cite: 'Frey & Mannella, Trends in Biochemical Sciences 2000;25:319-324', note: 'The internal structure of mitochondria' };
const COGLIATI = { cite: 'Cogliati et al., Cell 2013;155:160-171', note: 'Mitochondrial cristae shape determines respiratory chain supercomplexes assembly and respiratory efficiency' };
const KAPITEIN = { cite: 'Kapitein & Hoogenraad, Neuron 2015;87:492-506', note: 'Building the neuronal microtubule cytoskeleton' };
const BAAS = { cite: 'Baas et al., PNAS 1988;85:8335-8339', note: 'Polarity orientation of microtubules in hippocampal neurons: uniformity in the axon and nonuniformity in the dendrite' };
const HIROKAWA = { cite: 'Hirokawa, Niwa & Tanaka, Neuron 2010;68:610-638', note: 'Molecular motors in neurons: transport mechanisms and roles in brain function, development, and disease' };
const VALE = { cite: 'Vale, Reese & Sheetz, Cell 1985;42:39-50', note: 'Identification of a novel force-generating protein, kinesin, involved in microtubule-based motility' };
const YUAN = { cite: 'Yuan et al., Cold Spring Harbor Perspectives in Biology 2017;9:a018309', note: 'Neurofilaments and neurofilament proteins in health and disease' };
const FERGUSON = { cite: 'Ferguson, Current Opinion in Neurobiology 2018;51:45-51', note: 'Axonal transport and maturation of lysosomes' };
const BERRIDGE = { cite: 'Berridge, Cell Calcium 2002;32:235-249', note: 'The endoplasmic reticulum: a multifunctional signaling organelle' };
const FULTON = { cite: 'Fulton, Cell 1982;30:345-347', note: 'How crowded is the cytoplasm?' };
const ELLIS = { cite: 'Ellis, Trends in Biochemical Sciences 2001;26:597-604', note: 'Macromolecular crowding: obvious but underappreciated' };
const MILO = { cite: 'Milo, BioEssays 2013;35:1050-1055', note: 'What is the total number of protein molecules per cell volume? A call to rethink some published values' };
const FRIEDMAN = { cite: 'Friedman & Voeltz, Trends in Cell Biology 2011;21:709-717', note: 'The ER in 3D: a multifunctional dynamic membrane network' };
const BOURNE = { cite: 'Bourne & Harris, Annual Review of Neuroscience 2008;31:47-67', note: 'Balancing structure and function at hippocampal dendritic spines' };

const TXT = {
  membrane: ['The plasma membrane (cell membrane) is one continuous surface that wraps the whole cell: the cell body, every dendrite and the axon. It is a lipid bilayer only 5 nm thick, far thinner than a pixel at this scale, so the cut edge is drawn as a dark line (1 to 2 pixels wide, never thinner than the real 5 nm). The paler pink surface is its inner face, seen because the front half of the cell has been cut away.'],
  apical: ['The apical dendrite leaves the top of the cell body and carries on, thinning, for about 300 µm to its tuft, with oblique branches off its sides (the whole cell is drawn, as in "A whole neuron"). It is the same membrane and the same cytoplasm as the cell body, and it carries most of the cell\'s spines.'],
  basal: ['Basal dendrites leave the base of the cell body (this cell has six, each branching several times and reaching well over 100 µm; all are drawn, as in "A whole neuron", and those leaving towards you are cut away with the front half). Like the apical dendrite they are lined with the same membrane and filled with the same cytoplasm.'],
  axon: ['The axon leaves the base of the cell body. The cone where the cell body narrows into it is the axon hillock, and its first stretch, about 1 µm wide, is the axon initial segment, where the cell\'s action potentials start. It is much thinner than the dendrites and runs on beyond the bottom of the view.'],
  spines: ['Dendritic spines are small protrusions of the dendrite membrane, each receiving an excitatory synapse. They are the same spines as in "A whole neuron", drawn at true size (about 1 µm long, heads about 0.5 µm wide), and they start well away from the cell body, as they do in life. The marked one stands for the spine whose membrane you saw in "Cell membrane".'],
  nucleus: ['The nucleus is about 10 µm across, the largest structure in the cell, and holds its DNA. Cut open here, you look into its far half; the DNA is read in the nucleus to make RNA copies, which leave through the pores.'],
  envelope: ['The nuclear envelope is a double membrane: two lipid bilayers about 30 nm apart, drawn as two lines at the cut edge (wider than the real 5 nm bilayers so they show). The outer one is continuous with the endoplasmic reticulum.'],
  pores: ['Nuclear pores are channels through both layers of the envelope, each about 120 nm wide, at about ten per µm² of envelope (a nucleus has thousands). They are the only route for large molecules: messenger RNA leaves through them, and proteins that work on DNA come in.'],
  chromatin: ['Chromatin is DNA wound round proteins. The darker regions (heterochromatin) are tightly packed and mostly switched off; the paler regions (euchromatin) are open and being read. The arrangement drawn is representative, not a map of a real nucleus.'],
  nucleolus: ['The nucleolus is a dense body inside the nucleus, here about 2 µm across, where the RNA and proteins of ribosomes are made and put together. Neurons typically have one large, easily seen nucleolus.'],
  rer: ['Rough endoplasmic reticulum (rough ER) is a stack of flat, membrane-bound cisternae, about 80 nm thick with their membranes, whose outer face is studded with ribosomes. It makes proteins that go into membranes or out of the cell; in neurons its stacks stain dark blue and are called Nissl substance. The outer nuclear membrane is itself part of the ER, so the stacks nearest the nucleus open into the space between the two nuclear membranes through flared necks.'],
  ribosomes: ['Ribosomes are the machines that build proteins, about 25 to 30 nm across, drawn here at true size. Those on the rough ER thread the new protein into the ER as they make it; ribosomes floating free make proteins that stay in the cytoplasm. The ones drawn are a representative sample.'],
  polysomes: ['Free ribosomes float in the cytoplasm, many strung along one messenger RNA like beads on a thread (a polysome: 4 to 12 ribosomes about 35 nm apart), and make the proteins that stay in the cell. Far more are packed in a real cell body: those drawn are a sample, fewer than in life, and the faint grain behind them stands for the crowd of small proteins (3 to 8 nm, far too small to see), not individual molecules at their true positions.'],
  ser: ['Smooth ER is a network of branching tubes, about 50 to 100 nm across, with no ribosomes. It is continuous with the rough ER, makes lipids and stores calcium, and in neurons it runs far out into the dendrites and axon.'],
  golgi: ['The Golgi apparatus is a stack of flat, curved, membrane-bound cisternae beside the ER, each perforated with holes and breaking into short tubules at its rim. Proteins arrive at the face towards the nucleus, are trimmed and tagged with sugars as they pass through, and leave the far face in vesicles sorted by destination. Neurons also have small Golgi "outposts" out in the dendrites.'],
  vesicles: ['Vesicles are small membrane-bound compartments, here 50 to 90 nm across, that carry proteins and lipids from one compartment to the next. Those budding from the ER and the Golgi carry the receptors and channels that will end up in the cell membrane.'],
  mito: ['Mitochondria are about 0.5 µm wide and 1 to 2 µm long, with a smooth outer membrane and a folded inner one. They make most of the cell\'s ATP, the molecule that powers almost everything it does; a neuron spends much of its energy on pumps that restore the electrical charge across its membrane after each signal.'],
  cristae: ['Cristae are the folds of the mitochondrion\'s inner membrane, drawn as thin, gently wavy double-membrane sheets less than 0.1 µm apart (about 85 nm here), each joined to the rest of the inner membrane by a few narrow necks (crista junctions). They hold the proteins that turn the energy of food into ATP, so more folds mean more room for them. Their number, spacing and outlines are a representative sample: the exact figures are drawn without a source.'],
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
  rer: [PALAY, ALBERTS('chapter 12, The endoplasmic reticulum'), FRIEDMAN], ribosomes: [ALBERTS('chapter 6, From RNA to protein')],
  ser: [BERRIDGE, ALBERTS('chapter 12, The endoplasmic reticulum')], golgi: [FARQ, HANUS], vesicles: [ALBERTS('chapter 13, Intracellular membrane traffic'), HANUS],
  mito: [ATTWELL, ALBERTS('chapter 14, Energy conversion: mitochondria'), PALADE52, PERKINS], cristae: [PERKINS, FREY, PALADE52, COGLIATI], lyso: [FERGUSON, ALBERTS('chapter 13')],
  polysomes: [ALBERTS('chapter 6, From RNA to protein'), FULTON, ELLIS, MILO],
  mt: [KAPITEIN, BAAS], nf: [YUAN], cargo: [HIROKAWA, VALE],
};

// ---------- the timeline ----------
const spot = (at, dist) => ({ at, r: dist / 9.2 });   // framing radius for a camera distance (the engine frames about 9.2 radii away)
export const neuronCellTimeline = {
  duration: DURATION,
  title: 'What is inside a neuron',
  steps: [
    { id: 'wrap', t0: 0, t1: 6, title: 'One membrane wraps the whole cell',
      text: 'The cell membrane is a single continuous surface: it wraps the cell body (soma), runs on into the apical and basal dendrites, and narrows into the axon. The cell opens as you arrive: its front half is cut away so you can see in. The bilayer is only 5 nm thick, so it shows here as a thin line. The membrane patch you saw in "Cell membrane" is a patch 25 nm across on a spine far out on a dendrite: invisible at this scale, but it is the same membrane.',
      goTo: 'membrane', goToLabel: 'See the membrane patch up close ›',
      highlight: ['membrane', 'apical', 'basal', 'axon', 'spines'], focusOn: [spot([6, 8, -1], 104)],
      labels: [
        { part: 'membrane', text: 'plasma membrane:\none surface round the whole cell', side: -1, up: 1 },
        { at: LABEL_AT.apical, text: 'apical dendrite', side: -1, up: -1 },
        { at: LABEL_AT.basal, text: 'basal dendrite', side: -1, up: 1 },
        { at: LABEL_AT.axon, text: 'axon', side: 1, up: -1 },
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
      text: 'Ribosomes on the stacked cisternae of rough ER build proteins and thread them into the ER. Vesicles carry them on to the Golgi apparatus, where they are trimmed, tagged and sorted. Receptors and channels meant for the cell membrane leave the Golgi in vesicles bound for the surface, many for the dendrites. The stacked rough ER is the Nissl substance of the light microscope. Between the organelles the cytoplasm is crowded: free ribosomes, many strung together on one messenger RNA, and a faint grain that stands for the small proteins.',
      highlight: ['rer', 'ribosomes', 'polysomes', 'golgi', 'vesicles'], focusOn: [spot([-1.2, 6.4, -1], 12)],
      labels: [
        { part: 'rer', text: 'rough ER: stacked cisternae', side: 1, up: -1 },
        { part: 'ribosomes', text: 'ribosomes (the dots)', side: 1, up: 1 },
        { part: 'golgi', text: 'Golgi apparatus', side: -1, up: 1 },
        { part: 'vesicles', text: 'vesicles carrying proteins', side: -1, up: -1 },
      ],
      sources: [PALAY, FARQ, HANUS] },
    { id: 'mito', t0: 18, t1: 24, title: 'Mitochondria make ATP',
      text: 'Mitochondria are about 0.5 µm wide and 1 to 2 µm long. Their inner membrane is folded into cristae, which hold the machinery that turns food energy into ATP. A neuron spends most of its energy on the pumps that restore the charge across its membrane, so it needs many: about 50 are drawn in the cell body and branches. Where the cut opens one, its membranes and cristae show as dark lines.',
      goTo: 'mitochondrion', goToLabel: 'See inside a mitochondrion ›',
      highlight: ['mito', 'cristae'], focusOn: [spot(MITO_HOT, 10)],
      labels: [
        { part: 'mito', at: MITO_LABEL, text: 'mitochondrion (0.5 x 1.5 µm)', side: 1, up: -1 },
        { part: 'cristae', text: 'cristae: folds of the inner membrane,\nwhere ATP is made', side: -1, up: 1 },
      ],
      sources: [ATTWELL, PALADE52, PERKINS, COGLIATI] },
    { id: 'cytoskeleton', t0: 24, t1: 30, title: 'The cytoskeleton runs into the branches and carries cargo',
      text: 'Microtubules (green) and neurofilaments (lilac) run from the cell body into the dendrites and the axon. Motor proteins walk along the microtubules carrying vesicles at about 1 µm/s (each moves back and forth along its track here). This is how new receptors and channels reach the far branches, including a spine far out on a dendrite.',
      goTo: 'transport', goToLabel: 'See a motor carry cargo ›',
      highlight: ['mt', 'nf', 'cargo'], focusOn: [spot(CARGO_HOT, 7)],
      labels: [
        { part: 'mt', text: 'microtubule (25 nm wide)', side: 1, up: 1 },
        { part: 'nf', text: 'neurofilament (10 nm)', side: -1, up: -1 },
        { part: 'cargo', text: 'cargo vesicle on a motor', side: 1, up: -1 },
      ],
      sources: [KAPITEIN, HIROKAWA, VALE] },
  ],
};


// ---------- build ----------
const mat = (c, o = {}) => phys(c, { r: 0.6, clip: true, ...o });
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const hex = c => '#' + new THREE.Color(c).getHexString();
// the inner face of the membrane: a paler tone of the same pink (of the same palette entry, thin and thick)
const lighter = pal => ({ real: pal.real.map(c => mix(c, 0xffffff, 0.18)), stain: pal.stain });
export const COL = {
  rim: mix(PAL.soma.real[1], 0x000000, 0.5),
  nucOuter: 0x8d94bd, nucLining: 0xd9d3ea, chromatin: 0x56628f, euchromatin: 0x9aa3cc, nucleolus: 0x7b4f7a, envRim: 0x4d4a78,
  rer: 0x73a7b8, ribo: 0x33485a, ser: 0xc6d392, golgi: 0xd6b052, ves: 0xcdb1d9, coated: 0xb8a0d0,
  mitoOut: 0xd48a5a, mitoMatrix: 0xe9bb95, crista: 0xb4633f, cristaLumen: 0xe3a88a, mitoOuterOp: 0.68, mitoRim: 0x8f5238, lyso: 0x8b8444,
  mt: 0x6faf8c, nf: 0xbba9d1, cargo: 0xd98fb5, motor: 0x8f7bb0,
};
const LINING = lighter(PAL.soma);
const GRAIN = 0x7f6a76;   // the cytosol grain (a faint mix of small proteins)

// the cut: a plane that keeps z <= CUT0 (nothing is cut) and then sweeps to z = 0 as the reader arrives
const ER2_RIBO_DENSITY = 40, ER2_RIBO_MAX = 6500;   // ribosomes per µm² of sheet face on the new sheets, and the most that are added
const GRAIN_N = 42000;   // points of cytosol grain
const CUT0 = 30, CUT_DELAY = 0.25, CUT_TIME = 2.2, ORGANELLES_BELOW = 5.5;
const clamp01 = x => Math.min(1, Math.max(0, x));

function build() {
  const root = new THREE.Group();
  const within = new THREE.Group();   // everything that only shows once the cell is cut open: lining, cut lines, organelles
  within.visible = false;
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

  // ---- the cut plane (owned by this place) ----
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

  // ---- the plasma membrane: the whole neuron's own meshes, in the whole neuron's own materials ----
  const shared = makeShared();
  const cellMats = [];   // the membrane materials (they follow the look)
  const cellMat = (pal, o) => { const m = cellMaterial(shared, pal, o); m.clippingPlanes = [cutPlane]; cellMats.push(m); return m; };
  const somaGeo = stripStemCaps(somaGeometry(cell), cell);   // the cell body's vertices, without the domes that would close the branches off
  const somaOuter = new THREE.Mesh(somaGeo, cellMat(PAL.soma, { alpha: 0.82 }));
  somaOuter.renderOrder = 2;
  const somaLining = new THREE.Mesh(somaGeo, cellMat(LINING, { side: THREE.BackSide, rough: 0.85 }));
  root.add(somaOuter); within.add(somaLining);
  const dg = dendriteGeometries(cell, { trim: true }), ag = axonGeometries(cell, { trim: true });
  const outerObjs = { membrane: [somaOuter, somaLining], apical: [], basal: [], axon: [] };
  const tubes = [];   // [geometry]: the branch geometries, for the cut line
  const tube = (geo, id, part, o = {}, picks = null) => {
    const outer = new THREE.Mesh(geo, cellMat(PAL[id], o)), lin = new THREE.Mesh(geo, cellMat(lighter(PAL[id]), { ...o, side: THREE.BackSide, rough: 0.85 }));
    if (picks) attachTubePick(outer, picks, shared, cutPlane);
    lin.raycast = () => {};   // the inner face is not picked separately; the outer mesh answers for the branch
    root.add(outer); within.add(lin); outerObjs[part].push(outer, lin); tubes.push(geo);
    return outer;
  };
  for (const [k, part] of [['apical', 'apical'], ['oblique', 'apical'], ['tuft', 'apical'], ['basal', 'basal']]) tube(dg[k], k, part, {}, spansOf(cell, [k]));
  const ax = axon, a1 = Math.round(cell.AIS.s1 / DS), a0 = Math.max(0, Math.round(11 / DS) - 2);
  tube(ag.ais, 'ais', 'axon', { minK: 1.3 }, [{ b: ax, i0: a0, i1: a1 }]);
  tube(ag.axon, 'axon', 'axon', { minK: 1.3 }, [{ b: ax, i0: a1, i1: ax.n - 1 }, ...spansOf(cell, ['collateral'])]);

  // spines: the whole neuron's own, instanced, with the same levels of detail
  const spineMat = cellMat(PAL.spines, { rough: 0.6, side: THREE.DoubleSide });
  const sp = buildSpines(cell, spineMat);
  root.add(sp.group);
  // the faint nucleus the whole neuron shows through its membrane, until the cut opens and the envelope takes its place
  const nucMat = cellMaterial(shared, PAL.nucleus, { rough: 0.55 }); cellMats.push(nucMat);
  const nucFaint = new THREE.Mesh(nucleusGeometry(), nucMat);
  root.add(nucFaint);
  // the layers of the hippocampus behind the cell (the same backdrop as in the whole neuron)
  const bands = layerBands();
  root.add(bands);

  // the cut line: a dark line wherever a surface meets the cut plane. Its width follows the zoom (about 1.7 pixels, never thinner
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
  const nearSeg = segs => { const out = []; for (let i = 0; i < segs.length; i += 4) { const mx = (segs[i] + segs[i + 2]) / 2, my = (segs[i + 1] + segs[i + 3]) / 2; if (Math.abs(mx) < NEAR.x && Math.abs(my) < NEAR.y) out.push(segs[i], segs[i + 1], segs[i + 2], segs[i + 3]); } return out; };
  const rim = lineSet(nearSeg([...cutSegments(somaGeo), ...tubes.flatMap(g => cutSegments(g))]), COL.rim, 1.7);
  within.add(rim.mesh);
  // `part.anchorPenalty` steers a label's ring to a chosen region of the line
  mk('membrane', 'Plasma membrane', [...outerObjs.membrane, rim.mesh], {
    anchorPenalty: p => 0.07 * Math.hypot(p.x + 7.3, p.y + 3, 0), anchorMinScale: 0,
  });
  mk('apical', 'Apical dendrite', outerObjs.apical);
  mk('basal', 'Basal dendrites', outerObjs.basal);
  mk('axon', 'Axon hillock and initial segment', outerObjs.axon);
  mk('spines', 'Dendritic spines', sp.meshes, { anchorMinScale: 0 });

  // per-view state of the cell materials and the spines: as in the whole neuron, starting in this place's default view
  const defaultCam = (() => { const c = new THREE.PerspectiveCamera(35, 1.6, 1, 1e5); c.position.set(...VIEWS.neuronCell.camera.pos); c.lookAt(...VIEWS.neuronCell.camera.target); c.updateMatrixWorld(); return c; })();
  root.add(within);
  cellView(shared, sp, spineMat, defaultCam);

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
  within.add(nucOuter, nucIn);
  const envRim = lineSet([...cutSegments(envOuter), ...cutSegments(envInner)], COL.envRim, 0.8);
  within.add(envRim.mesh);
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
    set.flush(); within.add(set.mesh);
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
    set.flush(); within.add(set.mesh);
    mk('chromatin', 'Chromatin (DNA and protein)', [set.mesh], { anchorMinScale: 0 });
    const nuGeo = lumpGeometry(NUCLEOLUS.r, noise, { detail: 3, amount: 0.12, freq: 1.1 });
    mottle(nuGeo, 0xffffff, noise, 0.28, 3.2);
    const nu = new THREE.Mesh(nuGeo, mat(COL.nucleolus, { r: 0.85 })); nu.material.vertexColors = true;
    nu.position.set(...NUCLEOLUS.c); within.add(nu);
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
    set.flush(); within.add(set.mesh);
    const rerObjs = [set.mesh];   // more meshes are appended below (never inserted), so the pins keep their mesh index
    mk('rer', 'Rough endoplasmic reticulum (Nissl substance)', rerObjs, { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.rer[0], p.y - REF.rer[1]) });
    // more Nissl substance (layout: LAYOUT.er2): bowed sheets, and flared bridges to the outer nuclear membrane. Appended after the first nine
    // stacks (their instances and ribosomes keep their indexes); its own random stream, so nothing above moves.
    {
      const rng2 = createRng('neuronCell-build2');
      const bx = new THREE.Matrix4(), qq = new THREE.Quaternion(), vx = new THREE.Vector3(), vn = new THREE.Vector3(), vz = new THREE.Vector3(), vc = new THREE.Vector3(), sc = new THREE.Vector3();
      const groups = BEND_CLASSES.map(b => ({ b, items: [] }));
      for (const st of LAYOUT.er2) for (let j = 0; j < st.nSh; j++) groups[BEND_CLASSES.indexOf(st.bend)].items.push([st, j]);
      for (const g of groups) {
        if (!g.items.length) continue;
        const gs = new InstSet(sheetGeometry({ h: SHEET.h, wob: SHEET.wob, segs: 40, phase: SHEET.phase, bend: g.b }), mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }), g.items.length, BIG);
        g.items.forEach(([st, j], i) => {
          const f = sheetFrame(st, j);
          bx.makeBasis(vx.set(...f.x), vn.set(...f.n), vz.set(...f.z)); qq.setFromRotationMatrix(bx);
          bx.compose(vc.set(...f.c), qq, sc.set(f.R, 1, f.R * f.asp)); gs.mesh.setMatrixAt(i, bx);
        });
        gs.flush(); within.add(gs.mesh); rerObjs.push(gs.mesh);
      }
      // ribosomes on both faces of every new sheet (40 per µm² of face, fewer than the first nine so the whole stays light), appended to the same instanced array
      // (when the density would give more than ER2_RIBO_MAX, every sheet gets the same share of its count, so no stack is left bare)
      const want = st => Array.from({ length: st.nSh }, (_, j) => { const f = sheetFrame(st, j); return Math.round(Math.PI * (0.78 * f.R) * (0.78 * f.R) * f.asp * 2 * ER2_RIBO_DENSITY); });
      const share = Math.min(1, ER2_RIBO_MAX / Math.max(1, LAYOUT.er2.reduce((a, st) => a + want(st).reduce((x, y) => x + y, 0), 0)));
      for (const st of LAYOUT.er2) for (let j = 0; j < st.nSh; j++) {
        const f = sheetFrame(st, j), n = Math.round(want(st)[j] * share);
        for (let q = 0; q < n; q++) {
          const rr = Math.sqrt(rng2.next()) * 0.78, a = rng2.range(0, 6.2832), face = q % 2 ? 1 : -1;
          if (st.kind === 'radial' && rr > 0.55 && Math.cos(a) > 0.85) continue;   // keep the neck clear
          const wp = sheetPoint(st, j, Math.cos(a) * rr * f.R, face * 0.054 + st.bend * rr * rr, Math.sin(a) * rr * f.R * f.asp);
          if (wp[2] > 0) continue;
          ribo.push(wp);
        }
      }
      // the bridges: the outer nuclear membrane opens into the sheet (end points on the membrane, flared where they meet it)
      const snap = p => nucOuterPoint(p[0] - NUC.c[0], p[1] - NUC.c[1], p[2] - NUC.c[2]);
      const geos = LAYOUT.er2.flatMap(st => (st.bridges || []).map(b => bridgeGeometry({ ...b, snap }).geometry));
      if (geos.length) {
        const bm = new THREE.Mesh(mergeGeometries(geos), mat(COL.rer, { r: 0.55, side: THREE.DoubleSide }));
        geos.forEach(g => g.dispose());
        within.add(bm); rerObjs.push(bm);
      }
    }
    const rset = new InstSet(new THREE.IcosahedronGeometry(0.014, 0), mat(COL.ribo, { r: 0.6 }), ribo.length, BIG);
    ribo.forEach((p, i) => rset.set(i, p[0], p[1], p[2], 1));
    rset.flush(); within.add(rset.mesh);
    mk('ribosomes', 'Ribosomes', [rset.mesh], { anchorMinScale: 0.5, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ribo[0], p.y - REF.ribo[1], p.z - REF.ribo[2]) });
  }

  // ---- smooth ER ----
  {
    const rods = [];
    for (const path of LAYOUT.ser) for (let i = 0; i < path.length - 1; i++) rods.push([path[i], path[i + 1]]);
    const set = new InstSet(rodGeometry(7), mat(COL.ser, { r: 0.55 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.12; put(set, i, a, d, 0, 0.028, l, 0.028); });
    set.flush(); within.add(set.mesh);
    mk('ser', 'Smooth endoplasmic reticulum', [set.mesh], { anchorMinScale: 0 });
  }

  // ---- Golgi: five bowl-shaped plates, and vesicles ----
  {
    const rngG = createRng('neuronCell-golgi');
    const plateG = golgiPlateGeometry({ h: 0.017, bend: GOLGI_BEND, bulge: 1.3, wob: 0.1, segs: 72, phase: 1.1, holes: golgiHoles(rngG, 18) });
    plateG.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.02, 0), 1.3);   // anchor in the plate itself, not in the hollow of the bowl
    const set = new InstSet(plateG, mat(COL.golgi, { r: 0.55, side: THREE.DoubleSide }), GOLGI.radii.length, BIG);
    GOLGI.radii.forEach((R, i) => {
      const a = GOLGI.axis, h = i * GOLGI.step;
      put(set, i, [GOLGI.c[0] + a[0] * h, GOLGI.c[1] + a[1] * h, GOLGI.c[2] + a[2] * h], a, i * 0.9, R, 1, R * 0.88);
    });
    set.flush(); within.add(set.mesh);
    // short tubules off the rim of every plate (appended as a second mesh of the part: mesh 0 stays the plates)
    const tubs = [];
    GOLGI.radii.forEach((R, i) => {
      const a = GOLGI.axis, origin = [GOLGI.c[0] + a[0] * i * GOLGI.step, GOLGI.c[1] + a[1] * i * GOLGI.step, GOLGI.c[2] + a[2] * i * GOLGI.step];
      qa.setFromUnitVectors(UP, vp.set(a[0], a[1], a[2]).normalize()); qb.setFromAxisAngle(vp, i * 0.9); qa.premultiply(qb);
      for (const t of golgiRimTubules(rngG, { count: 11, bend: GOLGI_BEND, wob: 0.1, phase: 1.1 })) {
        const w = t.map(l => { const v = new THREE.Vector3(l[0] * R, l[1], l[2] * R * 0.88).applyQuaternion(qa); return [origin[0] + v.x, origin[1] + v.y, origin[2] + v.z]; });
        if (w.some(q => q[2] > 0.02)) continue;
        if (LAYOUT.golgiVes.some(v => w.some(q => Math.hypot(q[0] - v.p[0], q[1] - v.p[1], q[2] - v.p[2]) < v.r + 0.0175 + 0.02))) continue;   // never through a vesicle
        tubs.push(w);
      }
    });
    const trods = tubs.flatMap(t => t.slice(0, -1).map((q, k) => [q, t[k + 1]]));
    const tset = new InstSet(rodGeometry(6), mat(COL.golgi, { r: 0.55 }), trods.length, BIG);
    trods.forEach(([p0, p1], k) => { const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(...d) * 1.1; put(tset, k, p0, d, 0, 0.0175, l, 0.0175); });
    tset.flush(); within.add(tset.mesh);
    mk('golgi', 'Golgi apparatus', [set.mesh, tset.mesh], { anchorMinScale: 0 });
    const list = [...LAYOUT.golgiVes, ...LAYOUT.vesicles.map(v => ({ ...v, kind: 'plain' }))];
    const vset = new InstSet(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff, { r: 0.5 }), list.length, BIG);
    const col = new THREE.Color();
    list.forEach((v, i) => { vset.set(i, v.p[0], v.p[1], v.p[2], v.r); vset.mesh.setColorAt(i, col.set(v.kind === 'coated' ? COL.coated : COL.ves).multiplyScalar(rngB.range(0.92, 1.08))); });
    vset.flush(); within.add(vset.mesh);
    mk('vesicles', 'Vesicles', [vset.mesh], { anchorMinScale: 0, anchorPenalty: p => 0.4 * Math.hypot(p.x - REF.ves[0], p.y - REF.ves[1]) });
  }

  let mitoRim = null;
  // ---- mitochondria: each its own shape, merged into one mesh per part (positions are in the cell's frame, as the instances were) ----
  // Only a mitochondrion that the cut plane (z = 0) opens, or is about to open while it sweeps in, shows its inside, so only those get an
  // inner membrane and cristae; the others are closed shells whose insides nothing can see.
  {
    const col = new THREE.Color(), outerG = [], innerG = [], cristaeG = [], cutG = [];
    LAYOUT.mitos.forEach((m, i) => {
      const model = MITO_MODELS[i], frame = mitoFrame(m);
      let zlo = Infinity, zhi = -Infinity;
      for (let a = 1; a < 10; a++) for (let j = 0; j < 12; j++) { const q = frame(surfacePoint(model, 'outer', -1 + a / 5, (j / 12) * Math.PI * 2)); zlo = Math.min(zlo, q[2]); zhi = Math.max(zhi, q[2]); }
      const open = true, g = mitoMeshes(model, 'low', { frame, cristae: open });
      const shade = 0.92 + 0.14 * ((i * 37) % 11) / 11, n = g.outer.attributes.position.count, C = new Float32Array(n * 3);
      col.set(COL.mitoOut).multiplyScalar(shade);
      for (let k = 0; k < n; k++) { C[k * 3] = col.r; C[k * 3 + 1] = col.g; C[k * 3 + 2] = col.b; }
      g.outer.setAttribute('color', new THREE.BufferAttribute(C, 3));
      outerG.push(g.outer);
      if (open) { innerG.push(g.inner); cristaeG.push(g.cristae); if (zlo < 0 && zhi > 0) cutG.push(g.outer, g.inner, g.cristae); } else g.inner.dispose();
    });
    const merged = list => { const out = mergeGeometries(list, false); out.computeBoundingSphere(); return out; };
    // the outer membrane is a little translucent (the folds show faintly through it), the matrix is a finely granular fill (kit/materials.js grain),
    // the cristae are seen from outside in the membrane colour and from inside (where the cut opens them) in the paler lumen colour
    const outerMat = grain(mat(0xffffff, { r: 0.9, op: COL.mitoOuterOp, depthWrite: false, side: THREE.DoubleSide }), OUTER_GRAIN); outerMat.vertexColors = true;
    const outer = new THREE.Mesh(merged(outerG), outerMat), inner = new THREE.Mesh(merged(innerG), grain(mat(COL.mitoMatrix, { r: 0.95, side: THREE.BackSide }), MATRIX_GRAIN));
    const crG = merged(cristaeG), cr = new THREE.Mesh(crG, mat(COL.crista, { r: 0.8, side: THREE.FrontSide })), crIn = new THREE.Mesh(crG, mat(COL.cristaLumen, { r: 0.85, side: THREE.BackSide }));
    outer.renderOrder = 2;
    // where the cut plane crosses the membranes and the cristae: a thin dark line, as in a micrograph (like the cell's own cut edge)
    mitoRim = lineSet(nearSeg(cutG.flatMap(g => cutSegments(g))), COL.mitoRim, 1.4);
    for (const o of [outer, inner, cr, crIn]) within.add(o);
    within.add(mitoRim.mesh);
    mk('mito', 'Mitochondria', [outer, inner]);
    mk('cristae', 'Cristae', [cr, crIn]);
  }

  // ---- lysosomes ----
  {
    const set = new InstSet(lumpGeometry(1, noise, { detail: 2, amount: 0.1, freq: 1.5 }), mat(COL.lyso, { r: 0.75 }), LAYOUT.lyso.length, BIG);
    LAYOUT.lyso.forEach((l, i) => put(set, i, l.p, rngB.unit(), rngB.range(0, 6.28), l.r, l.r, l.r));
    set.flush(); within.add(set.mesh);
    mk('lyso', 'Lysosomes', [set.mesh], { anchorMinScale: 0.1 });
  }

  // ---- microtubules, neurofilaments (instanced rods) and cargo ----
  const rodsOf = (list, sides, radius, color, id, name) => {
    const rods = [];
    for (const f of list) for (let i = 0; i < f.pts.length - 1; i++) rods.push([f.pts[i], f.pts[i + 1]]);
    const set = new InstSet(rodGeometry(sides), mat(color, { r: 0.5 }), rods.length, BIG);
    rods.forEach(([a, b], i) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) * 1.06; put(set, i, a, d, 0, radius, l, radius); });
    set.flush(); within.add(set.mesh);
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
  within.add(cargoSet.mesh, motorSet.mesh);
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

  // ---- the crowd: free ribosomes and polysomes (a part), and the cytosol grain (not a part) ----
  // Appended after every part above, so the pins of the label rig (part, mesh, instance) keep pointing at what they did. A ribosome that
  // would sit within 0.15 µm of a pinned label target is left out, so nothing new hides what a label points at.
  {
    const pinAt = [], m4p = new THREE.Matrix4();
    for (const pin of Object.values(PINS.pins)) {
      const part = parts.find(q => q.id === pin.part); if (!part) continue;
      const meshes = []; for (const o of part.objects) o.traverse(m => { if (m.isMesh) meshes.push(m); });
      const m = meshes[pin.mesh]; if (!m) continue;
      const v = new THREE.Vector3(...pin.at);
      if (pin.instance != null && m.isInstancedMesh) { m.getMatrixAt(pin.instance, m4p); v.applyMatrix4(m4p); }
      m.updateMatrix(); v.applyMatrix4(m.matrix); pinAt.push(v);
    }
    const C = LAYOUT.crowd, keep = [];
    for (let i = 0; i < C.p.length; i += 3) if (!pinAt.some(v => Math.hypot(v.x - C.p[i], v.y - C.p[i + 1], v.z - C.p[i + 2]) < 0.15)) keep.push(i);
    const pset = new InstSet(new THREE.IcosahedronGeometry(RIBO_R, 0), mat(COL.ribo, { r: 0.6 }), keep.length, BIG);
    keep.forEach((i, k) => pset.set(k, C.p[i], C.p[i + 1], C.p[i + 2], 1));
    pset.flush(); within.add(pset.mesh);
    mk('polysomes', 'Free ribosomes and polysomes (cytoplasm)', [pset.mesh], { anchorMinScale: 0.5 });
    // the grain: faint points that fade with distance, in the cell body behind the cut, clear of the nucleus and the mitochondria
    const caps = LAYOUT.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], c: o.p, reach: o.L / 2 + o.w / 2 + 0.1, w: o.w / 2 + 0.03 }));
    const gp = grainPoints({
      rng: createRng('neuronCell-grain'), n: GRAIN_N, box: [-10, 10, -11, 11, -6, -0.02],
      free: p => {
        if (cellSd(p[0], p[1], p[2]) > -0.1 || nucDist(p[0], p[1], p[2]) < 0.04) return false;
        for (const o of caps) if (Math.abs(o.c[0] - p[0]) < o.reach && Math.abs(o.c[1] - p[1]) < o.reach && segDist(p, o.a, o.b) < o.w) return false;
        return true;
      },
    });
    const grainGeo = new THREE.BufferGeometry(); grainGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    const grainMat = new THREE.PointsMaterial({ color: GRAIN, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.34, depthWrite: false, clippingPlanes: [cutPlane] });
    grainMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDepth;').replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDepth;').replace('#include <color_fragment>', '#include <color_fragment>\nif (length(gl_PointCoord - 0.5) > 0.5) discard;\ndiffuseColor.a *= 1.0 - 0.8 * clamp((vDepth - 8.0) / 60.0, 0.0, 1.0);');
    };
    grainMat.customProgramCacheKey = () => 'neuron-cell-grain-1';
    const grain = new THREE.Points(grainGeo, grainMat);
    grain.raycast = () => {};   // not a part: nothing to pick, and it never hides a label's target
    grain.frustumCulled = false; grain.renderOrder = 1;
    within.add(grain);
  }

  // every organelle that the cut-away hides uses this place's own plane (the shared one would cut at z = 0 from the start)
  root.traverse(o => { for (const m of o.material ? [].concat(o.material) : []) if (m.clippingPlanes === CUT_PLANES) m.clippingPlanes = [cutPlane]; });

  // ---- the opening of the cut, and the per-frame work ----
  // The cell is built open (so everything that asks for it sees the finished picture). Zooming in from the whole neuron calls
  // `arrive()` while the transition starts: the plane goes out in front of the cell, nothing is cut and nothing inside is drawn, so
  // the cross-fade shows the whole neuron's own cell; once the place is entered the plane sweeps across and the inside shows.
  const place = getPlace('neuronCell');
  let look = 'realistic';
  let cutC = 0, moving = false, born = -1, wall = 0, lastClock = -1;
  function setCut(c) {
    cutC = c; cutPlane.constant = c;
    const on = c < ORGANELLES_BELOW;
    within.visible = on; nucFaint.visible = !on && look === 'realistic';
  }
  // looks: as in the whole neuron, the membrane surfaces (outer meshes, inner face, spines) take the stain palette; the organelles keep their colours
  function setLook(id) {
    if (!LOOKS[id]) return;
    look = id;
    const L = LOOKS[id];
    for (const m of cellMats) setLookOn(m, id);
    shared.uMot.value = L.mot; shared.uRim.value = L.rim; shared.uRimColor.value.set(L.rimColor); shared.uFogC.value.set(L.fog);
    sp.pmat.color.set(L.points);
    bands.visible = id === 'realistic';
    rim.mesh.material.color.set(id === 'stained' ? L.rimColor : COL.rim);
    nucFaint.visible = !within.visible && id === 'realistic';
    const scene = root.parent;
    if (scene) {
      if (!scene.userData.bg0) scene.userData.bg0 = { bg: scene.background };
      scene.background = L.bg === null ? scene.userData.bg0.bg : new THREE.Color(L.bg);
    }
  }
  setCut(0);
  function arrive() {
    setCut(CUT0); moving = true; born = -1; lastClock = -1;
    cellView(shared, sp, spineMat, defaultCam);
    if (place) place.animated = true;
  }
  const fwd = new THREE.Vector3();
  return {
    root, parts, setLayer() {}, cutPlane, arrive, setLook, getLook: () => look,
    get cut() { return cutC; },
    update(t, dt, state, camera) {
      { const scene = root.parent; if (scene && look !== 'realistic' && !(scene.background && scene.background.isColor)) setLook(look); }
      if (moving) {
        // follows the real clock (not the frame time), so it takes the same time on a slow screen
        const clock = typeof performance !== 'undefined' ? performance.now() / 1000 : wall;
        const d = lastClock < 0 ? 0 : Math.min(0.5, Math.max(0, clock - lastClock));
        lastClock = clock; wall += d;
        if (born < 0) born = wall;
        const p = clamp01((wall - born - CUT_DELAY) / CUT_TIME);
        if (p >= 1) { setCut(0); moving = false; } else setCut(CUT0 * Math.pow(1 - p, 3));
      }
      if (place) place.animated = moving;
      placeCargo(t || 0);
      if (camera && camera.getWorldDirection) {
        cellView(shared, sp, spineMat, camera);
        // the cut lines keep a constant width on screen, and grow in as the plane reaches z = 0
        camera.getWorldDirection(fwd);
        const d = fwd.z < -0.05 ? -camera.position.z / fwd.z : camera.position.length();
        const unitPerPx = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 800, k = clamp01(1 - cutC / 0.5);
        rim.fit(unitPerPx * Math.max(k, 0.01)); envRim.fit(unitPerPx * Math.max(k, 0.01)); mitoRim.fit(unitPerPx * Math.max(k, 0.01));
        rim.mesh.visible = envRim.mesh.visible = mitoRim.mesh.visible = k > 0.02;
      }
    },
  };
}

register({
  id: 'neuronCell', name: 'Inside a neuron', parent: 'neuron',
  text: 'The cell body of the neuron from "A whole neuron", about 30 µm across the view, cut open at the front so you can look in. It is the same cell, with its dendrites, axon and spines. Everything inside is at true size: the nucleus (about 10 µm), mitochondria (0.5 × 1.5 µm), ribosomes (28 nm) and microtubules (25 nm); the small proteins that crowd the cytoplasm are too small to see and show only as a faint grain. Step through the five stages, or click a part.',
  what: 'the cell body of one neuron, cut in half. The outside is the same pink as in "A whole neuron"; the paler pink lining is the cell membrane seen from inside, with the dendrites leaving at the top and bottom and the axon starting at the bottom. The nucleus (violet), enclosed by the nuclear envelope, is in the middle.',
  legend: { title: 'Colours', items: [[hex(mix(PAL.soma.real[1], PAL.soma.real[0], 0.2)), 'cell membrane (outside, as in "A whole neuron")'], [hex(mix(LINING.real[1], LINING.real[0], 0.2)), 'cell membrane (inner face)'], [hex(COL.rim), 'membrane cut edge'], ['#d9d3ea', 'nucleus'], ['#6e6395', 'chromatin'], ['#54447c', 'nucleolus'], ['#73a7b8', 'rough ER'], ['#33485a', 'ribosomes'], ['#c6d392', 'smooth ER'], ['#d6b052', 'Golgi'], ['#d48a5a', 'mitochondria'], ['#8b8444', 'lysosomes'], ['#6faf8c', 'microtubules'], ['#bba9d1', 'neurofilaments'], ['#d98fb5', 'cargo vesicles'], ['#7f6a76', 'faint grain: the crowd of small proteins (not molecules)']] },
  regions: [
    { at: [-12.5, 4, -0.5], text: 'outside the cell', steps: ['wrap'] },
    { at: [-3.5, -6.8, -0.5], text: 'cytoplasm', steps: ['wrap'] },
    { at: [0.5, 1.2, -0.5], text: 'nucleus', steps: ['wrap'] },
    { at: [-8.6, 5.5, -0.5], text: 'outside the cell', steps: ['nucleus', 'proteins'] },
    { at: [7.8, -5.2, -0.5], text: 'cytoplasm', steps: ['nucleus', 'proteins', 'mito'] },
    { at: [0.3, -3.2, -0.5], text: 'nucleus', steps: ['proteins'] },
  ],
  looks: [
    { id: 'realistic', label: 'Realistic' },
    { id: 'stained', label: 'Stained (Golgi)', note: 'The same look as in "A whole neuron". A real Golgi stain (silver chromate) fills a whole cell black; here it colours only the cell membrane, and the organelles are shown as in the realistic look.', sources: [{ cite: 'Pasternak & Woolsey, Journal of Comparative Neurology 1975;160:307-312', note: 'On the "selectivity" of the Golgi-Cox method' }] },
  ],
  span: VIEWS.neuronCell.span,
  camera: { ...VIEWS.neuronCell.camera, minDist: 1.6, maxDist: 135 },
  limits: { minAzimuth: -1.25, maxAzimuth: 1.25, minPolar: 0.55, maxPolar: 2.4 },
  anchor: anchorFor('neuron', 'neuronCell', SOMA_ANCHOR),
  fitWidth: 36,
  build,
  timeline: neuronCellTimeline,
});
