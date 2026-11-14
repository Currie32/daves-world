// A whole CA1 pyramidal neuron, grown by our own seeded grower. Pure maths, no three.js (so it can be tested
// and reused from any language). Units are micrometres; the origin is the middle of the cell body, +y points
// towards the apical tuft.
//
// The proportions come from published reconstructions of rat CA1 pyramidal cells (Ishizuka, Cowan & Amaral 1995;
// Bannister & Larkman 1995; Spruston 2008; Megias et al. 2001), not from their files: a thick apical trunk
// about 300 µm long that thins from about 4 µm to about 1 µm across, 20-odd oblique branches off it, a branching
// tuft at its end, 5-6 basal dendrites that branch into a skirt about 200 µm across, a total dendritic length
// near 12 mm, an axon that leaves the base through the axon hillock and a 35 µm initial segment, and some
// 25,000 dendritic spines. Every number below is a parameter of the grower, and the same seed always gives the
// same cell.
//
// A branch is a dense polyline (a point every DS µm) with a radius at every point:
//   { id, kind, parent, at, P (x,y,z flat), R, n, len, sub? }
// kind: 'apical' (the trunk), 'oblique', 'tuft', 'basal', 'axon' (the main axon) or 'collateral'.
import { createRng } from '../rng.js';

export const DS = 2;   // µm between points along a branch

const len3 = a => Math.hypot(a[0], a[1], a[2]);
const norm3 = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;

// uniform Catmull-Rom through control points, `per` samples per segment
function catmull(ctrl, per = 8) {
  const n = ctrl.length, out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(a => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push(ctrl[n - 1]);
  return out;
}
// equal arc-length points along a polyline
function resample(poly, ds) {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1], poly[i][2] - poly[i - 1][2]));
  const total = cum[cum.length - 1], n = Math.max(2, Math.round(total / ds) + 1);
  const P = new Float32Array(n * 3);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (i / (n - 1)) * total;
    while (j < poly.length - 2 && cum[j + 1] < s) j++;
    const u = (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    for (let a = 0; a < 3; a++) P[i * 3 + a] = lerp(poly[j][a], poly[j + 1][a], u);
  }
  return { P, n, len: total };
}
// a wandering control polyline: a step every `step` µm, the heading turned a little each time
function walk(rng, start, dir, length, { step = 10, wander = 0.15, bias = null, biasK = 0.1, yMin = -1e9, yMax = 1e9 } = {}) {
  const ctrl = [start.slice()];
  let d = norm3(dir), p = start.slice(), done = 0;
  while (done < length - 1e-6) {
    const st = Math.min(step, length - done);
    d = norm3([d[0] + rng.gaussian(0, wander), d[1] + rng.gaussian(0, wander), d[2] + rng.gaussian(0, wander)]);
    if (bias) {
      const b = typeof bias === 'function' ? bias(p) : bias;
      d = norm3([d[0] + b[0] * biasK, d[1] + b[1] * biasK, d[2] + b[2] * biasK]);
    }
    if (p[1] + d[1] * st < yMin) d = norm3([d[0], Math.abs(d[1]) * 0.2, d[2]]);
    if (p[1] + d[1] * st > yMax) d = norm3([d[0], -Math.abs(d[1]) * 0.2, d[2]]);
    p = [p[0] + d[0] * st, p[1] + d[1] * st, p[2] + d[2] * st];
    ctrl.push(p);
    done += st;
  }
  return ctrl;
}
// piecewise-linear radius from [[s, r], ...]
function radiusAt(rc, s) {
  if (s <= rc[0][0]) return rc[0][1];
  for (let i = 1; i < rc.length; i++) if (s <= rc[i][0]) return lerp(rc[i - 1][1], rc[i][1], (s - rc[i - 1][0]) / (rc[i][0] - rc[i - 1][0]));
  return rc[rc.length - 1][1];
}
// smooth 1D value noise, about -1..1
function makeN1(rng) {
  const v = Array.from({ length: 256 }, () => rng.range(-1, 1));
  return x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(v[i & 255], v[(i + 1) & 255], u); };
}

// the frame of every point (tangent, normal, binormal), by parallel transport, so a ring of points around a branch
// and the base of a spine on it agree exactly
export function frames(b) {
  if (b.T) return b;
  const n = b.n, T = new Float32Array(n * 3), N = new Float32Array(n * 3), B = new Float32Array(n * 3);
  let nx = 0, ny = 0, nz = 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), c = Math.min(n - 1, i + 1);
    let tx = b.P[c * 3] - b.P[a * 3], ty = b.P[c * 3 + 1] - b.P[a * 3 + 1], tz = b.P[c * 3 + 2] - b.P[a * 3 + 2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    if (i === 0 && Math.abs(tz) > 0.9) { nx = 1; ny = 0; nz = 0; }
    const d = nx * tx + ny * ty + nz * tz;
    nx -= d * tx; ny -= d * ty; nz -= d * tz;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    T.set([tx, ty, tz], i * 3); N.set([nx, ny, nz], i * 3);
    B.set([ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx], i * 3);
  }
  b.T = T; b.N = N; b.B = B;
  return b;
}

// ---------- the soma (the same shape the "Inside a neuron" place uses) ----------
export const SOMA = {
  ell: { c: [0, -2, 0], r: [7.8, 7, 6.8] },                 // the cell body proper
  cone: { a: [0, -1.5, 0], b: [0, 9, 0], ra: 7, rb: 2.7 },    // narrows towards the apical dendrite
  nucleus: { c: [0, 0.5, -0.4], r: [5.0, 5.35, 4.85] },       // about 10 µm across
};
export const SOMA_DIMS = {
  width: 2 * SOMA.ell.r[0],                                  // 15.6 µm across the base
  height: (SOMA.cone.b[1] - (SOMA.ell.c[1] - SOMA.ell.r[1])),  // 18 µm from the bottom to where it becomes the dendrite
};

// ---------- the grower ----------
export function growCA1(seed = 'ca1-pyramidal') {
  const rng = createRng(seed);
  const n1 = makeN1(rng);
  const branches = [];
  let guard = 0;

  function addBranch(kind, ctrl, rc, o = {}) {
    const poly = catmull(ctrl, 8), { P, n, len } = resample(poly, o.ds ?? DS);
    const R = new Float32Array(n), id = branches.length, ph = rng.range(0, 200);
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * len;
      let r = radiusAt(rc, s) * (o.smooth ? 1 : 1 + 0.07 * n1(ph + s * 0.18) + 0.035 * n1(ph * 3 + s * 0.7));
      if (o.flare) r *= 1 + o.flare * Math.max(0, 1 - s / 3.5);
      R[i] = Math.max(o.minR ?? 0.2, r);
    }
    const par = o.parent != null ? branches[o.parent] : null;
    const b = { id, kind, parent: o.parent ?? null, at: o.at ?? 0, P, R, n, len, sub: o.sub || null, path0: par ? par.path0 + ((o.at ?? 0) / (par.n - 1)) * par.len : 0 };
    branches.push(b);
    return b;
  }
  const pt = (b, i) => [b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]];
  const endDir = b => { const i = b.n - 1; return norm3([b.P[i * 3] - b.P[(i - 2) * 3], b.P[i * 3 + 1] - b.P[(i - 2) * 3 + 1], b.P[i * 3 + 2] - b.P[(i - 2) * 3 + 2]]); };
  const rEnd = b => b.R[b.n - 1];
  const dirAt = (b, i) => { const a = Math.max(0, i - 1), c = Math.min(b.n - 1, i + 1); return norm3([b.P[c * 3] - b.P[a * 3], b.P[c * 3 + 1] - b.P[a * 3 + 1], b.P[c * 3 + 2] - b.P[a * 3 + 2]]); };
  const perp = d => { const r = rng.unit(), c = cross3(d, r); return norm3(len3(c) < 1e-3 ? cross3(d, [1, 0, 0]) : c); };
  const rot = (d, u, a) => norm3([d[0] * Math.cos(a) + u[0] * Math.sin(a), d[1] * Math.cos(a) + u[1] * Math.sin(a), d[2] * Math.cos(a) + u[2] * Math.sin(a)]);

  // true bifurcations: the parent ends and two (rarely three) thinner branches carry on
  function bifurcate(parent, kind, o, level) {
    parent.forked = true;
    const start = pt(parent, parent.n - 1), d0 = endDir(parent), rp = rEnd(parent);
    const k = rng.chance(o.tri ?? 0.08) ? 3 : 2, u = perp(d0), spread = rng.range(o.angle[0], o.angle[1]);
    for (let c = 0; c < k; c++) {
      const a = (c - (k - 1) / 2) * spread * (k === 2 ? 2 : 1.2) + rng.range(-0.15, 0.15);
      const dir = rot(d0, u, a);
      const L = rng.range(o.len[0], o.len[1]) * Math.pow(o.decay ?? 0.92, level);
      const r0 = Math.max(0.24, rp * (o.rf ?? 0.72)), r1 = Math.max(0.2, r0 * (o.taper ?? 0.8));
      const ctrl = walk(rng, start, dir, L, { step: 9, wander: o.wander ?? 0.14, bias: o.bias, biasK: o.biasK ?? 0.1, yMin: o.yMin, yMax: o.yMax });
      const ch = addBranch(kind, ctrl, [[0, r0], [L, r1]], { parent: parent.id, at: parent.n - 1 });
      if (level + 1 < o.levels && rng.chance(o.forkP[level + 1] ?? 0.5) && guard++ < 4000) bifurcate(ch, kind, o, level + 1);
    }
  }

  // ---- the apical trunk ----
  const trunkTop = 312;
  const aCtrl = [[0.1, 6.9, -0.3], [0.2, 10, 0], [0.9, 20, -0.3], [0.2, 32, 0.3], [-1.2, 46, -0.2], [-0.5, 62, 0.2], [0.8, 78, 0]];
  aCtrl.push(...walk(rng, [0.8, 78, 0], [0.02, 1, 0], trunkTop - 78, { step: 12, wander: 0.06, bias: p => [-p[0] * 0.03, 0.4, -p[2] * 0.03], biasK: 0.25 }).slice(1));
  const trunk = addBranch('apical', aCtrl, [[0, 2.2], [14, 1.9], [20, 1.65], [32, 1.25], [46, 1.0], [62, 0.85], [78, 0.75], [150, 0.68], [330, 0.52]], { minR: 0.4 });

  // ---- oblique branches: off the trunk through the middle layer, round it in 3D ----
  const NOBL = 24, OBL_DESIGNATED = 8;
  let anchorObl = null;
  for (let k = 0; k < NOBL; k++) {
    const s = 38 + (k + rng.range(-0.25, 0.25)) * ((trunk.len - 62) / NOBL);
    const i = Math.min(trunk.n - 1, Math.round(s / (trunk.len / (trunk.n - 1))));
    const phi = k === OBL_DESIGNATED ? 0 : k * 2.39996 + rng.range(-0.5, 0.5);        // golden angle round the trunk
    const th = k === OBL_DESIGNATED ? 1.5 : rng.range(1.15, 1.65);                     // angle from the trunk direction
    const dir0 = norm3([Math.sin(th) * Math.cos(phi), Math.cos(th) + 0.04, 0.6 * Math.sin(th) * Math.sin(phi)]);
    const L = rng.range(88, 152) * (s > 250 ? 0.85 : 1);
    const start = pt(trunk, i);
    const ctrl = k === OBL_DESIGNATED
      ? [start, [start[0] + 12, start[1] + 0.8, start[2]], [start[0] + 24, start[1] + 1.2, start[2] + 0.2], [start[0] + 36, start[1] + 1.4, start[2]], ...walk(rng, [start[0] + 36, start[1] + 1.4, start[2]], [1, 0.05, 0], L - 36, { step: 10, wander: 0.14, bias: [0, 0, 0] }).slice(1)]
      : walk(rng, start, dir0, L, { step: 9, wander: 0.15, bias: [0, 0.12, 0], biasK: 0.1 });
    const ob = addBranch('oblique', ctrl, [[0, 0.6], [L, 0.27]], { parent: trunk.id, at: i, flare: 0.45, minR: 0.22 });
    if (k === OBL_DESIGNATED) { const j = Math.round(30 / DS); anchorObl = { branch: ob.id, index: j, at: pt(ob, j) }; }
    // side branches
    const nSide = rng.chance(0.9) ? rng.int(1, 2) : 0;
    for (let q = 0; q < nSide; q++) {
      const j = Math.round(ob.n * rng.range(0.25 + q * 0.2, 0.45 + q * 0.2));
      const sd = dirAt(ob, j), side = rng.chance(0.5) ? 1 : -1, u = perp(sd);
      const sd1 = rot(sd, u, side * rng.range(0.5, 0.95));
      const L2 = rng.range(40, 85);
      const r0 = Math.max(0.24, ob.R[j] * 0.8);
      const sc = walk(rng, pt(ob, j), sd1, L2, { step: 8, wander: 0.17, bias: [0, 0.08, 0], biasK: 0.1 });
      const sb = addBranch('oblique', sc, [[0, r0], [L2, Math.max(0.2, r0 * 0.75)]], { parent: ob.id, at: j, flare: 0.4, sub: 1 });
      if (rng.chance(0.55)) {
        const j2 = Math.round(sb.n * rng.range(0.4, 0.7)), sd2 = rot(dirAt(sb, j2), perp(dirAt(sb, j2)), rng.range(-0.9, 0.9)), L3 = rng.range(30, 60);
        addBranch('oblique', walk(rng, pt(sb, j2), sd2, L3, { step: 8, wander: 0.18 }), [[0, Math.max(0.22, sb.R[j2] * 0.85)], [L3, 0.2]], { parent: sb.id, at: j2, flare: 0.3, sub: 2 });
      }
    }
  }

  // ---- the apical tuft: the trunk forks, and the branches spread flat in the outermost layer ----
  const top = pt(trunk, trunk.n - 1);
  const tuft = { angle: [0.35, 0.6], len: [58, 92], decay: 0.88, rf: 0.78, taper: 0.78, wander: 0.15, levels: 4, forkP: [1, 0.95, 0.9, 0.7], tri: 0.2,
    bias: p => { const dx = p[0] - top[0], dz = p[2] - top[2], l = Math.hypot(dx, dz) || 1, k = l > 130 ? -0.4 : 0.5; return [dx / l * k, 0.12, dz / l * k * 0.7]; }, biasK: 0.2, yMax: trunkTop + 114 };
  bifurcate(trunk, 'tuft', tuft, 0);

  // ---- basal dendrites: from the base and sides of the cell body, spreading down and out ----
  const prim = [
    { pts: [[-5, -4.5, 0], [-9, -7, 0.2], [-16, -11, -0.3], [-24, -15.5, 0.3]], r: 1.7 },
    { pts: [[5, -4.8, 0], [9.5, -8, 0.1], [16, -13, -0.2], [22, -20, 0.2]], r: 1.7 },
    { pts: [[-2.8, -7, 0], [-4.2, -11, -0.2], [-8, -17, 0.3], [-10, -26, 0]], r: 1.5 },
    { pts: [[-2.5, -5.5, 5.2], [-4.5, -8.5, 9], [-7, -13, 15], [-9, -19, 22]], r: 1.5 },
    { pts: [[3, -5.5, -5], [5.5, -9, -9], [9, -13.5, -15], [12, -19, -22]], r: 1.5 },
    { pts: [[3.2, -7.2, 3.6], [6, -12, 5.5], [10, -19, 8], [12, -27, 11]], r: 1.4 },
  ];
  const basalO = { angle: [0.35, 0.65], len: [24, 38], decay: 0.95, rf: 0.72, taper: 0.8, wander: 0.2, levels: 4, forkP: [1, 0.95, 0.9, 0.65], tri: 0.05, yMin: -128, yMax: 60,
    bias: p => { const l = Math.hypot(p[0], p[2]) || 1; const k = l < 70 ? 0.12 : l > 98 ? -0.6 : 0; return [p[0] / l * k, p[1] < -85 ? 0.35 : -0.2, p[2] / l * k]; }, biasK: 0.15 };
  for (const pr of prim) {
    const last = pr.pts[pr.pts.length - 1], d = norm3([last[0] - pr.pts[0][0], last[1] - pr.pts[0][1], last[2] - pr.pts[0][2]]);
    const L = rng.range(14, 28);
    const ctrl = [...pr.pts, ...walk(rng, last, d, L, { step: 10, wander: 0.13, bias: basalO.bias, biasK: 0.12, yMin: basalO.yMin }).slice(1)];
    const pb = addBranch('basal', ctrl, [[0, pr.r], [30, 1.15], [60, 0.85], [120, 0.7]], { minR: 0.5 });
    bifurcate(pb, 'basal', basalO, 0);
  }

  // ---- the axon: hillock, initial segment, then down through stratum oriens and out towards the subiculum ----
  const xCtrl = [[1, -6, 0], [1.6, -10, 0], [1.9, -16, 0.1], [2, -28, 0.2], [2.4, -45, 0], [2.6, -62, 0], [4, -85, 3], [8, -110, 6], [16, -135, 8], [32, -155, 6], [60, -168, 4], [100, -174, 0], [150, -172, -6], [210, -164, -10]];
  xCtrl.push(...walk(rng, [210, -164, -10], [1, 0.03, -0.04], 760, { step: 16, wander: 0.07, bias: p => [1, p[1] < -200 ? 0.4 : p[1] > -120 ? -0.3 : 0, 0], biasK: 0.15, yMin: -215, yMax: -110 }).slice(1));
  const axon = addBranch('axon', xCtrl, [[0, 2.4], [4, 1.6], [11, 0.62], [20, 0.52], [35, 0.5], [60, 0.46], [200, 0.4], [2000, 0.36]], { smooth: true, minR: 0.3, ds: DS });
  // the axon initial segment: about 35 µm, starting where the hillock has narrowed to the width of the axon
  const AIS = { s0: 11, s1: 46 };
  // collaterals within CA1 (thin, with swellings called boutons, drawn into the radius)
  const coll = [
    { s: 150, dir: [-0.55, 0.78, 0.3], L: 260, name: 'recurrent collateral' },
    { s: 300, dir: [0.35, 0.9, -0.25], L: 230, name: 'collateral' },
    { s: 470, dir: [0.2, 0.55, 0.8], L: 190, name: 'collateral' },
  ];
  const boutonsAt = [];   // {branch, s}
  for (const c of coll) {
    const i = Math.min(axon.n - 1, Math.round(c.s / DS));
    const cb = addBranch('collateral', walk(rng, pt(axon, i), c.dir, c.L, { step: 12, wander: 0.18, bias: [0, 0.05, 0], biasK: 0.1, yMax: 120 }), [[0, 0.3], [c.L, 0.2]], { parent: axon.id, at: i, smooth: true, minR: 0.15, ds: DS });
    cb.name = c.name;
    for (let s = rng.range(8, 14); s < cb.len - 6; s += rng.range(4, 9)) boutonsAt.push({ branch: cb.id, s });
    if (c.L > 200) {
      const j = Math.round(cb.n * 0.55), sb = addBranch('collateral', walk(rng, pt(cb, j), rot(dirAt(cb, j), perp(dirAt(cb, j)), 0.8), 90, { step: 10, wander: 0.2 }), [[0, 0.2], [90, 0.16]], { parent: cb.id, at: j, smooth: true, minR: 0.14, ds: DS });
      for (let s = rng.range(8, 14); s < sb.len - 6; s += rng.range(4, 9)) boutonsAt.push({ branch: sb.id, s });
    }
  }
  // swellings: a smooth bump in the radius at every bouton
  for (const bt of boutonsAt) {
    const b = branches[bt.branch], c = bt.s / (b.len / (b.n - 1)), w = 1.6, rr = rng.range(0.42, 0.55);
    for (let i = Math.max(0, Math.floor(c - 3)); i <= Math.min(b.n - 1, Math.ceil(c + 3)); i++) b.R[i] = Math.max(b.R[i], b.R[i] + (rr - b.R[i]) * Math.exp(-((i - c) * (i - c)) / (w * w)));
  }

  // ---- dendritic spines ----
  // density (per µm) as a function of branch kind and distance along it
  const dens = (b, s) => {
    if (b.kind === 'apical') return s < 80 ? 0 : 0.35;
    if (b.kind === 'oblique') return s < 6 ? 0 : (b.sub ? 2.7 : 2.5);
    if (b.kind === 'tuft') return 1.7;
    if (b.kind === 'basal') { const q = b.path0 + s; return q < 18 ? 0 : q < 42 ? 0.8 : 2.6; }
    return 0;
  };
  const sp = [];
  for (const b of branches) {
    if (!['apical', 'oblique', 'tuft', 'basal'].includes(b.kind)) continue;
    frames(b);
    let s = 0;
    const step = b.len / (b.n - 1);
    while (s < b.len - 2) {
      const d = dens(b, s);
      if (d <= 0) { s += 2; continue; }
      s += Math.max(0.12, -Math.log(Math.max(1e-6, rng.next())) / d * 0.6 + 0.4 / d);      // spacing: jittered, never closer than 0.12 µm
      if (s >= b.len - 1.5) break;
      const f = s / step, i = Math.min(b.n - 2, Math.floor(f)), w = f - i, phi = rng.range(0, Math.PI * 2);
      const c = Math.cos(phi), sn = Math.sin(phi);
      const nx = lerp(b.N[i * 3], b.N[i * 3 + 3], w) * c + lerp(b.B[i * 3], b.B[i * 3 + 3], w) * sn;
      const ny = lerp(b.N[i * 3 + 1], b.N[i * 3 + 4], w) * c + lerp(b.B[i * 3 + 1], b.B[i * 3 + 4], w) * sn;
      const nz = lerp(b.N[i * 3 + 2], b.N[i * 3 + 5], w) * c + lerp(b.B[i * 3 + 2], b.B[i * 3 + 5], w) * sn;
      const R = lerp(b.R[i], b.R[i + 1], w);
      const base = [lerp(b.P[i * 3], b.P[i * 3 + 3], w) + nx * (R - 0.04), lerp(b.P[i * 3 + 1], b.P[i * 3 + 4], w) + ny * (R - 0.04), lerp(b.P[i * 3 + 2], b.P[i * 3 + 5], w) + nz * (R - 0.04)];
      const tg = [lerp(b.T[i * 3], b.T[i * 3 + 3], w), lerp(b.T[i * 3 + 1], b.T[i * 3 + 4], w), lerp(b.T[i * 3 + 2], b.T[i * 3 + 5], w)];
      const lean = rng.gaussian(0, 0.25), dr = norm3([nx + tg[0] * lean + rng.gaussian(0, 0.12), ny + tg[1] * lean + rng.gaussian(0, 0.12), nz + tg[2] * lean + rng.gaussian(0, 0.12)]);
      const u = rng.next(), kind = u < 0.58 ? 1 : u < 0.8 ? 0 : 2;   // 0 mushroom, 1 thin, 2 stubby
      sp.push({ base, dir: dr, kind, scale: rng.range(0.8, 1.25), branch: b.id });
    }
  }
  const spines = {
    n: sp.length, pos: new Float32Array(sp.length * 3), dir: new Float32Array(sp.length * 3), kind: new Uint8Array(sp.length), scale: new Float32Array(sp.length), branch: new Uint16Array(sp.length),
  };
  sp.forEach((q, i) => { spines.pos.set(q.base, i * 3); spines.dir.set(q.dir, i * 3); spines.kind[i] = q.kind; spines.scale[i] = q.scale; spines.branch[i] = q.branch; });

  // ---- numbers a reader (and the tests) can check ----
  const lengthBy = {};
  for (const b of branches) lengthBy[b.kind] = (lengthBy[b.kind] || 0) + b.len;
  const dendr = branches.filter(b => ['apical', 'oblique', 'tuft', 'basal'].includes(b.kind));
  const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (const b of dendr) for (let i = 0; i < b.n; i++) for (let a = 0; a < 3; a++) { box.min[a] = Math.min(box.min[a], b.P[i * 3 + a]); box.max[a] = Math.max(box.max[a], b.P[i * 3 + a]); }
  const basalBox = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (const b of branches.filter(q => q.kind === 'basal')) for (let i = 0; i < b.n; i++) for (let a = 0; a < 3; a++) { basalBox.min[a] = Math.min(basalBox.min[a], b.P[i * 3 + a]); basalBox.max[a] = Math.max(basalBox.max[a], b.P[i * 3 + a]); }
  const stats = {
    dendriteLength: dendr.reduce((a, b) => a + b.len, 0), lengthBy,
    height: box.max[1] - box.min[1] + 1, top: box.max[1], bottom: box.min[1], box, basalBox,
    trunkLength: trunk.len, primaryBasal: prim.length, obliques: branches.filter(b => b.kind === 'oblique' && !b.sub && b.parent === trunk.id).length,
    spines: spines.n, boutons: boutonsAt.length, axonLength: axon.len,
  };
  return { seed, branches, trunk, axon, AIS, spines, stats, anchors: { oblique: anchorObl, designated: anchorObl && anchorObl.at }, boutonsAt };
}

let cached = null;
export const ca1 = () => cached || (cached = growCA1());
