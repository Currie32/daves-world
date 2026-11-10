// Neuron grower: a soma with branching dendrites and an axon, from a seeded random generator.
// Branches are plain data (points + radii); the caller turns them into merged tube meshes.
import * as THREE from 'three';
import { smoothPoints, tubeGeometry, mergeGeos } from './tube.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A wandering branch. dir is the starting direction, `wander` how much it turns per step,
// `bias` an optional direction it is gently pulled towards.
export function wanderBranch(rng, start, dir, length, r0, r1, { step = 0.3, wander = 0.25, bias = null, biasK = 0.15 } = {}) {
  const pts = [start.clone()];
  const d = dir.clone().normalize();
  const n = Math.max(2, Math.round(length / step));
  for (let i = 1; i <= n; i++) {
    d.add(V(rng.gaussian(0, wander), rng.gaussian(0, wander), rng.gaussian(0, wander) * 0.7));
    if (bias) d.addScaledVector(bias, biasK);
    d.normalize();
    pts.push(pts[i - 1].clone().addScaledVector(d, length / n));
  }
  const radii = pts.map((_, i) => r0 + (r1 - r0) * (i / n));
  return { points: pts, radii, dir: d.clone() };
}

// rotate a direction by angle a around the z axis, then spin it by s around the original direction
export function turned(dir, a, s) {
  const d = dir.clone().normalize();
  const side = V(-d.y, d.x, 0).normalize();
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  const out = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
  out.applyAxisAngle(d, s);
  return out.normalize();
}

// fork a branch into children at its end, recursively
function fork(rng, parent, depth, spec, out) {
  if (depth <= 0) return;
  const n = rng.chance(0.25) ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const a = (k - (n - 1) / 2) * rng.range(0.5, 0.8) + rng.range(-0.15, 0.15);
    const dir = turned(parent.dir, a, rng.range(-0.6, 0.6));
    const r0 = parent.radii[parent.radii.length - 1];
    const b = wanderBranch(rng, parent.points[parent.points.length - 1], dir, rng.range(spec.len[0], spec.len[1]) * Math.pow(0.82, spec.depth - depth), r0, r0 * 0.6, { wander: 0.22, step: 0.28 });
    out.push(b);
    if (rng.chance(depth > 1 ? 0.8 : 0.4)) fork(rng, b, depth - 1, spec, out);
  }
}

// One CA1 pyramidal neuron. Units: 1 unit is about 30 micrometres.
// Returns { soma: Vector3, somaR, apical[], oblique[], basal[], axon[] } (each a list of branches).
export function growPyramidal(rng, at, o = {}) {
  const L = o.apicalLength ?? 8.5;
  const soma = at.clone();
  const apical = [], oblique = [], basal = [], axon = [];
  const tilt = V(rng.range(-0.12, 0.12), 1, rng.range(-0.1, 0.1)).normalize();
  const shaft = wanderBranch(rng, soma.clone().add(V(0, 0.26, 0)), tilt, L, 0.1, 0.045, { wander: 0.05, bias: V(0, 1, 0), biasK: 0.2, step: 0.35 });
  apical.push(shaft);
  // oblique branches off the shaft, alternating sides
  const nObl = o.obliques ?? 7;
  for (let k = 0; k < nObl; k++) {
    const u = 0.1 + 0.62 * (k + rng.range(0.1, 0.9)) / nObl;
    const i = Math.min(shaft.points.length - 1, Math.round(u * (shaft.points.length - 1)));
    const side = k % 2 ? 1 : -1;
    const dir = turned(V(0, 1, 0), side * rng.range(1.0, 1.35), rng.range(-0.8, 0.8));
    const len = rng.range(1.7, 3.1);
    const b = wanderBranch(rng, shaft.points[i].clone(), dir, len, 0.04, 0.02, { wander: 0.2, step: 0.28 });
    b.u = u;
    oblique.push(b);
    if (rng.chance(0.6)) {
      const j = Math.round(b.points.length * rng.range(0.4, 0.7));
      const sub = wanderBranch(rng, b.points[j].clone(), turned(b.dir, side * rng.range(0.5, 0.9), rng.range(-0.5, 0.5)), len * 0.55, 0.022, 0.012, { wander: 0.2, step: 0.25 });
      oblique.push(sub);
    }
  }
  // terminal tuft
  const tip = shaft.points[shaft.points.length - 1];
  const tuft = [];
  const nTuft = rng.int(3, 4);
  for (let k = 0; k < nTuft; k++) {
    const a = (k - (nTuft - 1) / 2) * 0.5 + rng.range(-0.1, 0.1);
    const b = wanderBranch(rng, tip.clone(), turned(shaft.dir, a, rng.range(-0.4, 0.4)), rng.range(1.0, 1.7), 0.04, 0.025, { wander: 0.15, step: 0.26 });
    tuft.push(b);
    fork(rng, b, 1, { len: [0.8, 1.3], depth: 1 }, tuft);
  }
  apical.push(...tuft);
  // basal dendrites
  const nBasal = rng.int(4, 5);
  for (let k = 0; k < nBasal; k++) {
    const a = (k - (nBasal - 1) / 2) * 0.72 + rng.range(-0.15, 0.15);
    const dir = turned(V(0, -1, 0), a, rng.range(-0.5, 0.5));
    const b = wanderBranch(rng, soma.clone().add(dir.clone().multiplyScalar(0.2)), dir, rng.range(1.2, 1.9), 0.06, 0.04, { wander: 0.18, step: 0.28 });
    basal.push(b);
    fork(rng, b, 2, { len: [1.0, 1.6], depth: 2 }, basal);
  }
  // axon: thin, leaves the base of the cell body and runs on downwards
  const ax = wanderBranch(rng, soma.clone().add(V(rng.range(-0.1, 0.1), -0.27, 0)), V(rng.range(-0.35, 0.35), -1, 0), 9, 0.03, 0.022, { wander: 0.08, step: 0.4, bias: V(0, -1, 0), biasK: 0.1 });
  axon.push(ax);
  const j = Math.round(ax.points.length * 0.35);
  axon.push(wanderBranch(rng, ax.points[j].clone(), turned(ax.dir, rng.pick([-1, 1]) * 1.1, 0), 2.4, 0.018, 0.012, { wander: 0.18, step: 0.3 }));
  return { soma, somaR: 0.3, apical, oblique, basal, axon };
}

// A star-shaped astrocyte with branching processes
export function growAstrocyte(rng, at, o = {}) {
  const branches = [];
  const n = o.processes ?? 9;
  const feet = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rng.range(-0.25, 0.25);
    const dir = V(Math.cos(a), Math.sin(a) * rng.range(0.7, 1.2), rng.range(-0.5, 0.5)).normalize();
    const b = wanderBranch(rng, at.clone().addScaledVector(dir, 0.22), dir, rng.range(1.0, 1.7), 0.07, 0.035, { wander: 0.2, step: 0.25 });
    branches.push(b);
    fork(rng, b, 2, { len: [0.7, 1.2], depth: 2 }, branches);
  }
  return { soma: at.clone(), somaR: o.somaR ?? 0.36, branches, feet };
}

// merge a list of branches into one geometry
export function branchesGeometry(list, radial = 7, smoothN = 0) {
  const geos = list.map(b => {
    let pts = b.points, radii = b.radii;
    if (smoothN) { pts = smoothPoints(b.points, Math.max(8, b.points.length * 2)); radii = u => b.radii[0] + (b.radii[b.radii.length - 1] - b.radii[0]) * u; }
    return tubeGeometry(pts, radii, radial, true);
  });
  return mergeGeos(geos);
}

// a triangular, pyramid-like soma: a sphere pulled into a rounded cone
export function somaGeometry(r = 0.3) {
  const g = new THREE.SphereGeometry(r, 28, 20);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = Math.max(0, y / r);                        // 0 at the equator, 1 at the apex
    const k = 1 - 0.55 * t * t;
    p.setXYZ(i, x * k * 1.05, y * (y > 0 ? 1.35 : 1.0), z * k * 1.05);
  }
  g.computeVertexNormals();
  return g;
}
