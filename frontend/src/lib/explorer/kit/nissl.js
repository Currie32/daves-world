// More rough ER, as a neuron has it (pure data, no three.js): Nissl substance is stacks of curved sheets round the nucleus, and the
// stacks nearest the nucleus are not separate objects: the outer nuclear membrane carries on into them. Two kinds of stack are made, both
// AFTER the first nine (so those stay exactly where they were), from their own random stream:
//  - "radial" stacks: sheets standing on end like the pages of a book, inner edge towards the nucleus, each joined to the outer
//    nuclear membrane by a flared bridge (a short funnel: the space between the two nuclear membranes opens into the ER);
//  - "wrapping" stacks: sheets lying round the nucleus, bowed to follow it (concave side towards it).
// A stack is { kind, c, n, x, nSh, gap, R, bend, sheets: [{ asp, k, ph }], bridges? }. Sheet j has the middle c + n * (j - (nSh-1)/2) * gap,
// its local axes are x (in the plane), n (the normal) and z = x cross n; a sheet of radius R * k has local points
// (cos a * r(a) * u * R * k, bend * u^2 +- half thickness, sin a * r(a) * u * R * k * asp) for 0 <= u <= 1, like sheetGeometry.
import { sheetRadius } from './organelles.js';

export const SHEET = { h: 0.04, wob: 0.13, phase: 0.4 };   // the sheet geometry the place uses for these sheets
export const BEND_CLASSES = [-0.08, -0.14, -0.22, -0.32];   // the bends the place makes geometry for (a bend is part of a shared geometry)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), kv = crs(k, v), kd = dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; };

// the frame of sheet j of a stack, and a world point from the sheet's local coordinates
export function sheetFrame(st, j) {
  const sh = st.sheets[j], off = (j - (st.nSh - 1) / 2) * st.gap, x = sh.x || st.x;
  return { c: [st.c[0] + st.n[0] * off, st.c[1] + st.n[1] * off, st.c[2] + st.n[2] * off], x, n: st.n, z: crs(x, st.n), R: st.R * sh.k, asp: sh.asp };
}
export function sheetPoint(st, j, lx, ly, lz) {
  const f = sheetFrame(st, j);
  return [f.c[0] + f.x[0] * lx + f.n[0] * ly + f.z[0] * lz, f.c[1] + f.x[1] * lx + f.n[1] * ly + f.z[1] * lz, f.c[2] + f.x[2] * lx + f.n[2] * ly + f.z[2] * lz];
}
// a point of sheet j at polar angle a and radius fraction u (0..1)
export function sheetAt(st, j, a, u, y = 0) {
  const f = sheetFrame(st, j), r = sheetRadius(a, SHEET.wob, SHEET.phase) * u * f.R;
  return sheetPoint(st, j, Math.cos(a) * r, st.bend * u * u + y, Math.sin(a) * r * f.asp);
}
// is the ball (q, m) in the volume a stack takes up, with its ribosomes (a conservative cylinder)?
export function inStack(st, q, m = 0) {
  const d = sub(q, st.c), h = dot(d, st.n), p = Math.hypot(d[0] - st.n[0] * h, d[1] - st.n[1] * h, d[2] - st.n[2] * h);
  return Math.abs(h) < (st.nSh - 1) * st.gap / 2 + 0.1 + Math.abs(st.bend || 0) + m && p < st.R * 1.14 + m;
}

// The points of a stack's sheets that must be free (the outer sheets and the middle one): a ring at three radii and the middle.
const sampleCache = new WeakMap();
function samples(st) {
  let r = sampleCache.get(st); if (!r) sampleCache.set(st, r = samplesOf(st));
  return r;
}
function samplesOf(st) {
  if (!st.x) {   // one of the first nine stacks (flat discs; their in-plane axes are not stored): a ring on the middle sheet is enough
    const x = nrm(crs([0, 0, 1], st.n)), z = crs(x, st.n), out = [st.c];
    for (const u of [0.5, 1]) for (let a = 0; a < 12; a++) { const t = (a / 12) * Math.PI * 2; out.push([st.c[0] + (x[0] * Math.cos(t) + z[0] * Math.sin(t)) * st.R * u, st.c[1] + (x[1] * Math.cos(t) + z[1] * Math.sin(t)) * st.R * u, st.c[2] + (x[2] * Math.cos(t) + z[2] * Math.sin(t)) * st.R * u]); }
    return out;
  }
  const out = [], js = [...new Set([0, Math.floor((st.nSh - 1) / 2), st.nSh - 1])];
  for (const j of js) {
    out.push(sheetAt(st, j, 0, 0));
    for (const u of [0.5, 0.85, 1]) for (let a = 0; a < 12; a++) out.push(sheetAt(st, j, (a / 12) * Math.PI * 2, u));
  }
  return out;
}

// nuc: { c, point(dx,dy,dz) -> the outer membrane point in that direction from the centre, dist(x,y,z) -> signed distance (negative inside) }
// wall(q): the cell's signed distance (negative inside); clear(q, m): a ball of radius m at q touches no mitochondrion, lysosome, Golgi,
// filament, smooth ER or vesicle; old: the stacks that already exist.
// showBridge(p0): true where a bridge mouth can be seen from the front (the caller knows the view: near the outline of the nucleus, not hidden behind its far half)
export function growNissl({ rng, nuc, wall, clear, old, nRadial = 4, nWrap = 7, showBridge = () => true }) {
  const stacks = [], nC = nuc.c;
  const pool = [...old];   // every stack so far, the first nine included
  const quick = st => {   // the middle sheet's rim only: cheap, rejects most candidates before the full check
    const j = Math.floor((st.nSh - 1) / 2);
    for (let a = 0; a < 8; a++) {
      const q = sheetAt(st, j, (a / 8) * Math.PI * 2, 1);
      if (q[2] > -0.05 || wall(q) > -0.32 || pool.some(o => inStack(o, q, 0.04))) return false;
    }
    return true;
  };
  // the checks that need no ask of the caller's obstacles (cheap); then the ones that do (`clear`)
  const cheap = (st, sm) => {
    if (!quick(st)) return false;
    for (const q of sm) {
      if (q[2] > -0.05) return false;
      if (wall(q) > -0.32) return false;
      if (nuc.dist(q[0], q[1], q[2]) < (st.kind === 'radial' ? 0.4 : 0.5)) return false;
      if (pool.some(o => inStack(o, q, 0.04))) return false;
    }
    return pool.every(o => samples(o).every(q => !inStack(st, q, 0.04)));
  };
  const sampleClear = st => samples(st).every(q => clear(q, 0.12));
  const fits = (st, sm) => cheap(st, sm) && sampleClear(st);
  const rayOut = (dir) => { const pt = nuc.point(dir[0], dir[1], dir[2]); return Math.hypot(pt[0] - nC[0], pt[1] - nC[1], pt[2] - nC[2]); };
  const sheetsOf = (nSh, kLo, kHi) => Array.from({ length: nSh }, () => ({ asp: rng.range(0.74, 1), k: rng.range(kLo, kHi), ph: rng.range(0, 6.28) }));
  // radial stacks, with a bridge from every sheet to the nuclear envelope; the bridge mouths show from the front: round the outline of the nucleus, near its middle level (z)
  for (let tries = 0; tries < 3000 && stacks.filter(s => s.kind === 'radial').length < nRadial; tries++) {
    const th = rng.range(-Math.PI, Math.PI), dir = [Math.cos(th), Math.sin(th), 0], t = [-dir[1], dir[0], 0], phi = rng.range(-0.2, 0.2);
    const n = nrm([t[0] * Math.cos(phi), t[1] * Math.cos(phi), Math.sin(phi)]), x = [-dir[0], -dir[1], 0];
    const nSh = rng.int(3, 4), R = rng.range(0.6, 0.95), gapE = rng.range(0.4, 0.65), zc = -rng.range(R + 0.1, 1.4), bend = BEND_CLASSES[0];
    const sR = rayOut(dir), off = sR + gapE + R * 0.97 * sheetRadius(0, SHEET.wob, SHEET.phase);
    const st = { kind: 'radial', c: [nC[0] + dir[0] * off, nC[1] + dir[1] * off, zc], n, x, nSh, gap: 0.2, R, bend, sheets: sheetsOf(nSh, 0.95, 1.05) };
    if (wall(st.c) > -R * 0.8) continue;   // quick: the sheet reaches R outwards from its middle
    // cheap rejections first (each is also part of the full checks below, so the result is the same, only sooner)
    if (!cheap(st, samples(st))) continue;
    let nearNuc = false;
    for (let j = 0; j < nSh && !nearNuc; j++) { const q = sheetAt(st, j, 0, 0.93); nearNuc = nuc.dist(q[0], q[1], q[2]) < 0.35; }
    if (nearNuc) continue;
    st.bridges = [];
    for (let j = 0; j < nSh; j++) {
      // the sheet end of the bridge is just inside the rim of the sheet, at its local angle 0 (the edge that faces the nucleus)
      const p1 = sheetAt(st, j, 0, 0.93), dn = nrm(sub(p1, nC)), p0 = nuc.point(dn[0], dn[1], dn[2]);
      const f = sheetFrame(st, j), ax = nrm(sub(p1, p0));
      st.bridges.push({ sheet: j, p0, p1, side: nrm(sub(f.z, [ax[0] * dot(f.z, ax), ax[1] * dot(f.z, ax), ax[2] * dot(f.z, ax)])), thick: f.n });
    }
    if (st.bridges.some(b => !showBridge(b.p0) || b.p0[2] > -0.65 || nuc.dist(b.p1[0], b.p1[1], b.p1[2]) < 0.35)) continue;
    // the funnel and the sheets must be in free space (the bridge may touch the nucleus, so only the other obstacles are asked)
    const mid = st.bridges.flatMap(b => [0.3, 0.55, 0.8].map(u => [b.p0[0] + (b.p1[0] - b.p0[0]) * u, b.p0[1] + (b.p1[1] - b.p0[1]) * u, b.p0[2] + (b.p1[2] - b.p0[2]) * u]));
    if (mid.some(q => !clear(q, 0.2))) continue;
    if (stacks.some(o => o.kind === 'radial' && o.bridges.some(b => st.bridges.some(c => Math.hypot(b.p0[0] - c.p0[0], b.p0[1] - c.p0[1], b.p0[2] - c.p0[2]) < 1.3)))) continue;
    if (!sampleClear(st)) continue;
    stacks.push(st); pool.push(st);
  }
  // wrapping stacks, bowed to follow the nucleus
  for (let tries = 0; tries < 1450 && stacks.filter(s => s.kind === 'wrap').length < nWrap; tries++) {
    const th = rng.range(-Math.PI, Math.PI), dir = [Math.cos(th), Math.sin(th), 0];
    const nSh = rng.int(3, 5), gap = 0.2, R = rng.range(0.9, 1.4), sR = rayOut(dir), zc = -rng.range(R * 0.8 + 0.1, 3.8);
    const lean = rng.chance(0.25) ? rng.range(-0.5, 0.5) : 0, n = nrm([dir[0], dir[1], lean]);
    const off = sR + rng.range(0.7, 2.2) + (nSh - 1) * gap / 2, rho = sR + off * 0.5 + 1;   // the radius of curvature to follow
    const want = -R * R / (2 * rho), bend = BEND_CLASSES.slice(1).reduce((b, c) => (Math.abs(c - want) < Math.abs(b - want) ? c : b));
    const x0 = nrm(crs([0, 0, 1], n)), x = rot(x0, n, rng.range(0, 6.28));
    const st = { kind: 'wrap', c: [nC[0] + dir[0] * off, nC[1] + dir[1] * off, zc], n, x, nSh, gap, R, bend, sheets: sheetsOf(nSh, 0.9, 1.08) };
    if (wall(st.c) > -0.4 - 0.3 * R) continue;
    if (!fits(st, samples(st))) continue;
    stacks.push(st); pool.push(st);
  }
  return stacks;
}
