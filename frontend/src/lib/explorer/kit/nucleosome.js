// kit/nucleosome.js: one nucleosome made by our own code (pure maths, no three.js; units nm). Built on kit/dna.js: the DNA is ONE dnaAlong chain
// (entry linker, 147 base pairs wrapped on the octamer, exit linker), so its atoms, frames and groove directions are the DNA level's own and a
// straight stretch of the linker IS the DNA level's helix.
//
//   const nuc = nucleosome({ entrySeq, exitSeq });   // sequences (5' to 3' along the DNA) set the linker lengths; the core's 147 pairs are seeded
//   nuc.dna            // the dnaAlong model of the whole chain (frames, atoms(), cartoon(), tube())
//   nuc.index          // { entry: [0, n), core: [a, b), dyad, exit: [b, n) } pair indices of the chain
//   nuc.sites          // the 14 places where the minor groove faces the octamer: { pair, side, shl, o, x, inward }
//   nuc.octamer()      // residue beads of H3 H4 H2A H2B (two of each): { beads, helices, ... }; nuc.arginines(); nuc.tails(); nuc.marks(); nuc.h1()
//   nuc.breathing(w)   // the same DNA with the outer end of the exit side peeled off the octamer by w (0 to 1) of its 18 pairs
//   nuc.disc()         // LOD "disc": an 11 x 5.5 nm disc and the 2 nm DNA tube, for the chromatin level
//
// Natural frame: the superhelix axis is z, the dyad axis (the two-fold axis of the particle) is +x through the origin; the pair at the dyad
// is the middle (74th) of the 147. The level turns the whole thing into its scene (levels/nucleosome/anchor.js).
//
// WHERE THE NUMBERS COME FROM
//  * DNA superhelix: 147 base pairs in 1.65 left-handed turns, radius 4.18 nm, pitch 2.39 nm per turn, 10.2 base pairs per turn of the double helix
//    (Luger et al. 1997, Nature 389:251: the figures are as quoted by Vertchik et al. 2025, Nucleic Acids Res, who fit them to that structure; we could
//    not open Luger's own text, only its abstract, which says 146 base pairs; Davey et al. 2002 and Richmond & Davey 2003 have 147). The path
//    of those 1.65 turns is 43.5 nm long, so on our smooth path the 147 pairs sit 0.298 nm apart (straight DNA: 0.34): the real DNA path is
//    not a smooth helix (kinks and shifts, Richmond & Davey 2003) and so is longer than the smooth fit.
//  * The twist of the double helix on the octamer is chosen so that the minor groove faces the octamer once every 10.2 base pairs, at the 14
//    places Luger described (SHL +-0.5 ... +-6.5); the major groove faces it at the dyad.
//  * The octamer: a central (H3-H4)2 tetramer flanked by two H2A-H2B dimers, a left-handed protein superhelix of about 2.8 nm pitch, 6.5 nm across
//    (Arents et al. 1991, PNAS 88:10148). Each histone has the histone fold: three alpha helices (a short alpha1, a long alpha2, a short alpha3)
//    joined by two loops, and partners pair in the "handshake" (Arents et al. 1991; Arents & Moudrianakis 1995, PNAS 92:11170). Lengths in
//    residues: the whole histones are those of the human proteins (UniProt P68431 H3 135, P62805 H4 102, P0C0S8 H2A 129, P62807 H2B 125, after the
//    start methionine); the lengths of the helices and loops are typical figures entered by us from memory and NOT checked against the paper.
//  * APPROXIMATE PLACEMENT, NOT COPIED: no coordinates of the published structure were used or opened. Each dimer is a rigid body placed on one
//    DNA gyre by us: its alpha1 helices meet the DNA at the middle of the three contacts, its loops touch the other two, alpha2 helices lie
//    side by side under them; the beads are then pushed apart so that nothing overlaps. Real helices may differ by a few tenths of a nanometre
//    and a few residues. Residues are drawn as spheres 0.42 nm in radius on the C-alpha trace (a helix is 0.54 nm per turn, 3.6 residues per
//    turn, about 1.2 nm wide as a tube; Pauling's alpha helix).
//  * Tails: flexible, disordered chains leaving between the DNA gyres (Luger et al. 1997: "histone amino-terminal tails pass over and between
//    the gyres"). Their lengths are the residues before the first folded residue (typical figures: H3 44 with its alphaN helix, H4 29, H2A 25,
//    H2B 36; entered from memory). Their shape is a seeded random walk that keeps clear of the DNA: one possible shape of a chain that really
//    changes all the time.
//  * Arginines: one arginine side chain reaches into the minor groove at each of the 14 places (Luger 1997; Davey 2002: water in the minor groove
//    helps the insertion). A stand-in: three small beads, as deep as the DNA atoms allow.
//  * Linker histone H1: a globular domain (about 80 residues) on the dyad between the entry and exit linkers, touching the dyad DNA and both
//    linkers (Bednar et al. 2017, Mol Cell 66:384: "the H1 globular domain contacts the nucleosome dyad and both linkers"). A blob of 80 beads; its
//    real shape and exact position are NOT drawn (approximate).
//  * Marks: a methyl group on H3 lysine 9 and 27 and an acetyl group on H4 lysine 16 and H3 lysine 9 as tiny stand-ins (Allis & Jenuwein 2016,
//    Nat Rev Genet 17:487 for what these marks are; not checked against the paper's text).
//  * Breathing: the DNA end unwraps from the octamer and rewraps (Li et al. 2005, Nat Struct Mol Biol 12:46: fully wrapped for about 250 ms,
//    unwrapped DNA rewraps in 10 to 50 ms). How many pairs peel at a time varies; 18 is drawn as an illustration (the abstract does not give a figure).
import { dnaAlong, randomSequence, TWIST, PARAMS, NM, VDW, dist } from './dna.js';
import { createRng } from '../rng.js';

// ---------- the numbers ----------
export const GEOM = { radius: 4.18, pitch: 2.39, turns: 1.65, bp: 147, bpPerTurn: 10.2, discDiameter: 11, discHeight: 5.5 };
export const LINKER_RISE = PARAMS.rise, LINKER_TWIST = TWIST;
const C = GEOM.pitch / (2 * Math.PI), ELL = Math.hypot(GEOM.radius, C), AMAX = GEOM.turns * 2 * Math.PI, SH_LEN = AMAX * ELL;
export const SH_RISE = SH_LEN / (GEOM.bp - 1);                 // nm between neighbouring pairs on the smooth superhelix
export const RAMP = 6;                                          // linker pairs over which the rise and twist change from the wrapped pairs' to straight DNA's (a sudden change would stretch the phosphate bond)
export const BEAD_R = 0.42, TAIL_R = 0.19, HELIX_R = 0.23, HELIX_RISE = 0.15, HELIX_TURN = 100;   // nm, nm, nm, nm per residue, degrees per residue
export const PEEL_PAIRS = 18;                                   // pairs that peel off at the most (breathing)
export const HISTONES = {
  H3: { length: 135, tail: 44, aN: 12, a1: 15, L1: 7, a2: 30, L2: 5, a3: 12 },
  H4: { length: 102, tail: 29, aN: 0, a1: 12, L1: 7, a2: 28, L2: 6, a3: 11 },
  H2A: { length: 129, tail: 25, aN: 0, a1: 12, L1: 8, a2: 28, L2: 6, a3: 8 },
  H2B: { length: 125, tail: 36, aN: 0, a1: 13, L1: 7, a2: 28, L2: 6, a3: 8 },
};
export const H1_RESIDUES = 80;

const D2R = Math.PI / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => add(scl(a, 1 - t), scl(b, t));
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

// ---------- the DNA path ----------
// entry straight (length nEntry * 0.34), the left-handed superhelix (arc length exact: angle = s / ELL), exit straight; `peel` (0 to 1) lifts the
// last PEEL_PAIRS pairs of the superhelix off the octamer: from the peel point the tangent turns smoothly into the straight line the DNA would
// leave along, so the path stays C1 (no kink) and keeps its length.
const helixP = a => [GEOM.radius * Math.cos(a), GEOM.radius * Math.sin(a), -C * a];
const helixT = a => unit([-GEOM.radius * Math.sin(a), GEOM.radius * Math.cos(a), -C]);
export function makePath(nEntry, nExit, peel = 0, Le = nEntry * LINKER_RISE) {
  const a0 = -AMAX / 2, P0 = helixP(a0), T0 = helixT(a0), P1 = helixP(-a0), T1 = helixT(-a0);
  const sEnd = Le + SH_LEN, total = sEnd + (nExit + 2) * LINKER_RISE;   // (the first linker pair of the exit side is JOIN_RISE on)
  const stat = s => {
    if (s <= Le) return { p: sub(P0, scl(T0, Le - s)), t: T0 };
    if (s >= sEnd) return { p: add(P1, scl(T1, s - sEnd)), t: T1 };
    const a = a0 + (s - Le) / ELL; return { p: helixP(a), t: helixT(a) };
  };
  if (!(peel > 0)) return { length: total, at: stat };
  const sp = sEnd - peel * PEEL_PAIRS * SH_RISE, LB = 3.5, DS = 0.01, N = Math.ceil((total + 1 - sp) / DS);
  const base = stat(sp), Tp = base.t, ps = [base.p], ts = [Tp];
  for (let i = 1; i <= N; i++) {
    const s = sp + i * DS, b = smooth((s - sp) / LB), t = unit(add(scl(stat(s).t, 1 - b), scl(Tp, b)));
    ts.push(t); ps.push(add(ps[i - 1], scl(add(ts[i - 1], t), DS / 2)));
  }
  return {
    length: total,
    at(s) {
      if (s <= sp) return stat(s);
      const x = (s - sp) / DS, i = Math.min(N - 1, Math.floor(x)), f = x - i;
      return { p: lerp(ps[i], ps[i + 1], f), t: unit(lerp(ts[i], ts[i + 1], f)) };
    },
  };
}

// the step list of the chain: straight DNA's steps (0.34 nm, 10.5 bp per turn), the 146 steps of the wrapped part, and over RAMP pairs next to each end of
// the wrapped part a smooth change from one to the other
function rampStep(j, twistOnOctamer) {   // j = 0 for the step next to the wrapped part
  if (j >= RAMP) return { rise: LINKER_RISE, twist: LINKER_TWIST };
  const t = (j + 1) / (RAMP + 1);
  return { rise: SH_RISE + (LINKER_RISE - SH_RISE) * t, twist: twistOnOctamer + (LINKER_TWIST - twistOnOctamer) * t };
}
function stepsFor(nEntry, nExit, twistOnOctamer) {
  const n = nEntry + GEOM.bp + nExit, steps = [];
  for (let i = 0; i < n - 1; i++) {
    if (i >= nEntry && i < nEntry + GEOM.bp - 1) steps.push({ rise: SH_RISE, twist: twistOnOctamer });
    else if (i < nEntry) steps.push(rampStep(nEntry - 1 - i, twistOnOctamer));
    else steps.push(rampStep(i - (nEntry + GEOM.bp - 1), twistOnOctamer));
  }
  return steps;
}
const inwardOf = o => unit([-o[0], -o[1], 0]);
// the turn of the double helix on the octamer: found once. With the frame carried along the path (no twist), the direction to the superhelix axis
// rotates by `m` degrees per pair; a double helix that turns 360 / 10.2 + m degrees per pair about the carried frame faces the same way every 10.2 pairs.
let MEMO = null;
function onOctamer() {
  if (MEMO) return MEMO;
  const d = dnaAlong(makePath(0, 0), { n: GEOM.bp, rise: SH_RISE, twist: 0, phase: 0, up: [0, 0, 1] });
  const psi = [];
  d.frames.forEach((f, i) => {
    const w = inwardOf(f.o);
    let a = Math.atan2(dot(f.z, cross(f.nrm, w)), dot(f.nrm, w)) / D2R;
    if (i) { while (a - psi[i - 1] > 180) a -= 360; while (a - psi[i - 1] < -180) a += 360; }
    psi.push(a);
  });
  const m = (psi[GEOM.bp - 1] - psi[0]) / (GEOM.bp - 1), mid = (GEOM.bp - 1) / 2;
  MEMO = { twist: 360 / GEOM.bpPerTurn + m, m, psiMid: psi[mid] };
  return MEMO;
}
export const twistOnOctamer = () => onOctamer().twist;

// ---------- the model ----------
// opts: entrySeq, exitSeq (the linkers, 5' to 3' along the DNA), coreSeq (147, default seeded), seed
export function nucleosome(opts = {}) {
  const entrySeq = opts.entrySeq ?? randomSequence(opts.nEntry ?? 20, 'nucleosome-entry'), exitSeq = opts.exitSeq ?? randomSequence(opts.nExit ?? 20, 'nucleosome-exit');
  const coreSeq = opts.coreSeq ?? randomSequence(GEOM.bp, 'nucleosome-core', 0.5), nE = entrySeq.length, nX = exitSeq.length, n = nE + GEOM.bp + nX;
  const seq = entrySeq + coreSeq + exitSeq, OO = onOctamer(), dyad = nE + (GEOM.bp - 1) / 2;
  const tw = OO.twist, steps = stepsFor(nE, nX, tw);
  // the first frame's turn: the major groove faces the octamer at the dyad
  const phase = OO.psiMid - (GEOM.bp - 1) / 2 * tw - steps.slice(0, nE).reduce((x, st) => x + st.twist, 0);
  const Le = steps.slice(0, nE).reduce((x, st) => x + st.rise, 0);   // arc length of the first wrapped pair
  // every pair uses the template of straight B-DNA (10.5 per turn, 0.34 nm), so that the DNA level's atoms ARE the linker's. On the wrapped part, whose pairs are 0.298
  // nm apart, the sugar-phosphate backbone is squeezed (bonds keep their lengths; the angle at phosphorus closes to 83-95 degrees, straight DNA 104-108): the compression
  // of DNA on the inside of a tight bend. (A template solved for the wrapped part's twist and rise would change abruptly at the joins and stretch the bonds there.)
  const templates = Array.from({ length: n }, () => ({ rise: LINKER_RISE, twist: LINKER_TWIST }));
  const build = (peel = 0) => dnaAlong(makePath(nE, nX, peel, Le), { seq, steps, templates, phase, up: [0, 0, 1], s0: 0 });
  const dna = build(0);
  const index = { entry: [0, nE], core: [nE, nE + GEOM.bp], dyad, exit: [nE + GEOM.bp, n], n };
  // the 14 minor-groove sites: where the groove points at the superhelix axis (local maxima of -x . inward over the wrapped part)
  const score = i => -dot(dna.frames[i].x, inwardOf(dna.frames[i].o));
  const sites = [];
  for (let i = index.core[0] + 1; i < index.core[1] - 1; i++) {
    if (score(i) > 0.9 && score(i) >= score(i - 1) && score(i) > score(i + 1)) {
      const f = dna.frames[i], off = i - dyad, side = off > 0 ? 1 : -1;
      sites.push({ pair: i, offset: off, side, shl: Math.round(Math.abs(off) / 10.2 * 10) / 10 * side, o: f.o, x: f.x, inward: inwardOf(f.o), score: score(i) });
    }
  }
  const model = { geom: GEOM, dna, index, sites, seq, steps, twist: tw, phase, entrySeq, exitSeq, coreSeq, nEntry: nE, nExit: nX, build };
  let obstacles = null, octMemo = null, tailMemo = null, argMemo = null, h1Memo = null, markMemo = null;
  const dnaObstacles = () => obstacles ||= grid(dna.atoms().atoms.map(a => ({ p: a.p, r: a.r })));
  model.octamer = () => octMemo ||= buildOctamer(model, dnaObstacles());
  model.arginines = () => argMemo ||= buildArginines(model, dnaObstacles());
  model.tails = () => tailMemo ||= buildTails(model, dnaObstacles());
  model.h1 = () => h1Memo ||= buildH1(model, dnaObstacles());
  model.marks = () => markMemo ||= buildMarks(model);
  model.breathing = w => w > 0 ? build(Math.min(1, w)) : dna;
  model.disc = () => buildDisc(model);
  return model;
}

// the unwrapping in time, as key times (seconds since the start of the episode) and how much of the peeling end is off (0 wrapped, 1 off): wrapped for a
// while, a slow unpeel, a hold, a quick rewrap, wrapped, and unpeeled again (the real events take tenths of a second and the picture is slowed, said in
// the text). Smooth between the keys. -> 0 to 1
export const BREATH = [[0, 0], [1, 0], [2.6, 1], [4.4, 1], [5.2, 0], [6.4, 0], [8, 1], [10, 1]];
export function breathingAt(u) {
  if (u <= BREATH[0][0]) return BREATH[0][1];
  for (let k = 1; k < BREATH.length; k++) {
    const [t1, w1] = BREATH[k], [t0, w0] = BREATH[k - 1];
    if (u <= t1) return w0 + (w1 - w0) * smooth((u - t0) / (t1 - t0));
  }
  return BREATH[BREATH.length - 1][1];
}

// ---------- obstacles: a grid of spheres ----------
function grid(items, CS = 1.0) {
  const cell = new Map(), key = (x, y, z) => x + ',' + y + ',' + z;
  const g = {
    items,
    insert(it) { const k = key(Math.floor(it.p[0] / CS), Math.floor(it.p[1] / CS), Math.floor(it.p[2] / CS)); (cell.get(k) || cell.set(k, []).get(k)).push(it); },
    near(p, reach = 1.6) {
      const out = [], k = Math.ceil(reach / CS), cx = Math.floor(p[0] / CS), cy = Math.floor(p[1] / CS), cz = Math.floor(p[2] / CS);
      for (let dx = -k; dx <= k; dx++) for (let dy = -k; dy <= k; dy++) for (let dz = -k; dz <= k; dz++) for (const it of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) out.push(it);
      return out;
    },
    // the smallest gap (distance minus both radii) from a sphere to any item within `reach`
    gap(p, r, skip = null, reach = 1.6) {
      let m = Infinity;
      const k = Math.ceil(reach / CS), cx = Math.floor(p[0] / CS), cy = Math.floor(p[1] / CS), cz = Math.floor(p[2] / CS);
      for (let dx = -k; dx <= k; dx++) for (let dy = -k; dy <= k; dy++) for (let dz = -k; dz <= k; dz++) for (const it of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) {
        if (skip && skip(it)) continue;
        const d = dist(p, it.p) - r - it.r; if (d < m) m = d;
      }
      return m;
    },
  };
  for (const it of items) g.insert(it);
  return g;
}

// ---------- helices and loops ----------
// beads of a right-handed alpha helix from `start` along `dir` (unit): n residues, 0.15 nm per residue, 100 degrees per residue, C-alpha radius 0.23 nm
export function helixBeads(start, dir, n, phase0 = 0) {
  const a = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = unit(cross(dir, a)), e2 = cross(dir, e1), out = [];
  for (let k = 0; k < n; k++) {
    const th = (phase0 + k * HELIX_TURN) * D2R;
    out.push(add(add(start, scl(dir, k * HELIX_RISE)), scl(add(scl(e1, Math.cos(th)), scl(e2, Math.sin(th))), HELIX_R)));
  }
  return out;
}
// n beads on a loop from a to b (excluded), bulging by what the extra contour length needs, towards `bulge`
function loopBeads(a, b, n, bulge) {
  const ch = sub(b, a), c = len(ch), contour = 0.38 * (n + 1), h = Math.sqrt(Math.max(0, (contour / 2) ** 2 - (c / 2) ** 2)) * 0.8;
  const side = unit(sub(bulge, scl(unit(ch), dot(bulge, unit(ch)))));
  const out = [];
  for (let i = 1; i <= n; i++) { const t = i / (n + 1); out.push(add(add(a, scl(ch, t)), scl(side, h * Math.sin(Math.PI * t)))); }
  return out;
}

// ---------- the octamer ----------
// the frame of a site: o (DNA axis point), U (along the DNA), V (along the superhelix axis, towards the next gyre), W (towards the superhelix axis)
function siteFrame(model, pair) {
  const f = model.dna.frames[pair], W = inwardOf(f.o), U = unit(sub(f.z, scl(W, dot(f.z, W)))), V = cross(U, W);
  return { o: f.o, U, V, W, at: (u, v, w) => add(add(add(f.o, scl(U, u)), scl(V, v)), scl(W, w)) };
}
const C2 = p => [p[0], -p[1], -p[2]];   // the two-fold rotation about the dyad axis (+x)

// one histone's fold in a dimer's frame: A is the first histone of the pair (v > 0), B its two-fold partner (u, v -> -u, -v). Returns
// { beads: [{ p, res, kind, helix }], endsOf } (the first and last bead of each element), in natural coordinates
function foldOf(F, H, mirror) {
  const sp = HISTONES[H], sg = mirror ? -1 : 1, P = (u, v, w) => F.at(sg * u, sg * v, w);
  const beads = [], push = (arr, kind, helix, res0) => arr.forEach((p, k) => beads.push({ p, res: res0 + k, kind, helix }));
  // residue numbers follow the sequence: tail 1..tail (grown separately), alphaN, alpha1, L1, alpha2, L2, alpha3
  const a1s = P(0.15, 0.55, 1.62), a1d = unit(sub(P(1.7, 0.55, 1.95), a1s));
  const r1 = sp.tail + sp.aN + (H === 'H3' ? 6 : 0) + 1;   // H3: residues 57 to 62 are not drawn (they join alphaN to alpha1 across the particle)
  const a1 = helixBeads(a1s, a1d, sp.a1, 0), a1e = add(a1s, scl(a1d, sp.a1 * HELIX_RISE));
  const a2s = P(2.75, 0.52, 2.75), a2d = unit(sub(P(-1.2, 0.52, 2.9), a2s)), a2 = helixBeads(a2s, a2d, sp.a2, 40), a2e = add(a2s, scl(a2d, sp.a2 * HELIX_RISE));
  const a3s = P(-2.8, 0.45, 2.2), a3d = unit(sub(P(-2.3, 0.45, 3.3), a3s)), a3 = helixBeads(a3s, a3d, sp.a3, 80);
  const deeper = F.W;   // loops bulge towards the middle of the particle
  const L1 = loopBeads(a1e, a2s, sp.L1, deeper), L2 = loopBeads(a2e, a3s, sp.L2, deeper);
  let r = r1;
  push(a1, 'helix', 'a1', r); r += sp.a1; push(L1, 'loop', 'L1', r); r += sp.L1; push(a2, 'helix', 'a2', r); r += sp.a2; push(L2, 'loop', 'L2', r); r += sp.L2; push(a3, 'helix', 'a3', r);
  return { beads, a1s, a1First: a1[0] };
}

function buildOctamer(model, obst) {
  const sites = model.sites, plus = sites.filter(s => s.side > 0).sort((a, b) => a.offset - b.offset);   // SHL 0.5 ... 6.5 on the exit side
  if (plus.length !== 7) throw new Error(`nucleosome: expected 7 minor-groove sites per side, found ${plus.length}`);
  const beads = [];
  const add1 = (b, h, copy) => beads.push({ ...b, h, copy, r: BEAD_R, home: b.p.slice() });
  // exit-side beads (copy 0): H3-H4 centred on the second site (SHL 1.5), H2A-H2B on the fifth (SHL 4.5), alphaN of H3 on the seventh (SHL 6.5)
  const dimers = [[plus[1], 'H3', 'H4'], [plus[4], 'H2A', 'H2B']];
  const side0 = [];
  for (const [site, ha, hb] of dimers) {
    const F = siteFrame(model, site.pair);
    for (const [h, mirror] of [[ha, false], [hb, true]]) { const f = foldOf(F, h, mirror); f.beads.forEach(b => side0.push({ ...b, h })); }
  }
  // alphaN of H3 (12 residues, 45 to 56) on the last site, along the DNA, its first residue towards the DNA end
  {
    const F = siteFrame(model, plus[6].pair), d = scl(F.U, 1), s = F.at(-0.9, -0.55, 1.62);
    helixBeads(s, d, HISTONES.H3.aN, 0).forEach((p, k) => side0.push({ p, res: 45 + k, kind: 'helix', helix: 'aN', h: 'H3' }));
  }
  side0.forEach(b => add1(b, b.h, 0));
  side0.forEach(b => add1({ ...b, p: C2(b.p) }, b.h, 1));
  relax(beads, obst, model);
  beads.forEach((b, i) => { b.i = i; });
  return { beads, count: beads.length, byHistone: Object.fromEntries(Object.keys(HISTONES).map(h => [h, beads.filter(b => b.h === h).length])), beadRadius: BEAD_R };
}

// push overlapping beads apart (and out of the DNA), with a weak spring to where each bead was put, a few dozen times
function relax(beads, obst, model, iters = 60) {
  void model;
  const CS = 1.0;
  for (let it = 0; it < iters; it++) {
    const cell = new Map(), key = (x, y, z) => x + ',' + y + ',' + z;
    beads.forEach((b, i) => { const k = key(Math.floor(b.p[0] / CS), Math.floor(b.p[1] / CS), Math.floor(b.p[2] / CS)); (cell.get(k) || cell.set(k, []).get(k)).push(i); });
    const disp = beads.map(() => [0, 0, 0]);
    beads.forEach((b, i) => {
      const cx = Math.floor(b.p[0] / CS), cy = Math.floor(b.p[1] / CS), cz = Math.floor(b.p[2] / CS);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const j of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) {
        if (j <= i) continue;
        const o = beads[j];
        if (o.h === b.h && o.copy === b.copy && (o.helix === b.helix || Math.abs(o.res - b.res) <= 4)) continue;   // the same helix, or close along the chain
        const v = sub(b.p, o.p), d = len(v), want = 0.6 * (b.r + o.r);
        if (d < want && d > 1e-9) { const push = scl(v, (want - d) / d * 0.5); disp[i] = add(disp[i], push); disp[j] = sub(disp[j], push); }
      }
      // out of the DNA
      const g = obst.gap(b.p, b.r, null, 0.9);
      if (g < -0.1) {
        // away from the nearest DNA atom: the gradient by the atoms within reach
        let push = [0, 0, 0];
        for (const a of obst.near(b.p, 1.2)) { const dd = dist(b.p, a.p); if (dd < b.r + a.r - 0.1 && dd > 1e-9) push = add(push, scl(sub(b.p, a.p), (b.r + a.r - 0.1 - dd) / dd)); }
        disp[i] = add(disp[i], scl(push, 0.5));
      }
      disp[i] = add(disp[i], scl(sub(b.home, b.p), 0.06));
    });
    beads.forEach((b, i) => { b.p = add(b.p, disp[i]); });
  }
}

// ---------- arginines in the minor groove ----------
function buildArginines(model, obst) {
  return model.sites.map(s => {
    // along the minor groove direction (-x of the pair frame) from far to near: as deep as the DNA atoms let a 0.17 nm bead go
    const minor = scl(s.x, -1), at = d => add(s.o, scl(minor, d));
    let depth = 1.6;
    for (let d = 1.6; d >= 0.25; d -= 0.02) { if (obst.gap(at(d), 0.17, null, 0.9) < -0.02) break; depth = d; }
    const beads = [{ p: at(depth), r: 0.2, name: 'guanidinium' }, { p: at(depth + 0.32), r: 0.17, name: 'side chain' }, { p: at(depth + 0.64), r: 0.17, name: 'side chain' }];
    return { pair: s.pair, side: s.side, shl: s.shl, depth, beads, tip: beads[0].p };
  });
}

// ---------- tails ----------
function buildTails(model, obst) {
  const oct = model.octamer(), arg = model.arginines(), rng = createRng('nucleosome-tails');
  const all = grid([]);
  for (const b of oct.beads) all.insert({ p: b.p, r: b.r * 0.85, bead: true });
  for (const a of arg) for (const b of a.beads) all.insert({ p: b.p, r: b.r });
  const gap = (p, r) => Math.min(obst.gap(p, r, null, 0.9), all.gap(p, r, null, 0.9));
  const plus = model.sites.filter(s => s.side > 0).sort((a, b) => a.offset - b.offset);
  const tails = [];
  // where each tail begins: the first residue of the fold that follows it (alpha1 of H4, H2A, H2B; alphaN of H3), on both copies
  const starts = [];
  for (const copy of [0, 1]) for (const h of ['H3', 'H4', 'H2A', 'H2B']) {
    const first = oct.beads.find(b => b.h === h && b.copy === copy && b.helix === (h === 'H3' ? 'aN' : 'a1') && b.res === (h === 'H3' ? 45 : HISTONES[h].tail + 1));
    if (first) starts.push({ h, copy, first });
  }
  for (const st of starts) {
    const n = HISTONES[st.h].tail, F = siteFrame(model, plus[st.h === 'H3' ? 6 : st.h === 'H4' ? 1 : 4].pair);
    // the gap level between the gyres, on the side of the first residue (the C2 copy has its v and w mirrored with the frame)
    const Fv = st.copy === 0 ? F.V : C2(F.V), Fo = st.copy === 0 ? F.o : C2(F.o);
    const p0 = st.first.p, vSign = Math.sign(dot(sub(p0, Fo), Fv)) || 1;
    const pts = [p0];
    let prev = p0, dir = scl(Fv, vSign);
    for (let k = 1; k <= n; k++) {
      const vNow = dot(sub(prev, Fo), Fv) * vSign, rho = Math.hypot(prev[0], prev[1]);
      let bias;
      if (vNow < 1.15 && rho < GEOM.radius + 0.2) bias = scl(Fv, vSign);                     // out through the gap between the gyres
      else if (rho < GEOM.radius + 1.8) bias = unit([prev[0], prev[1], 0]);                    // then straight out
      else bias = add(unit([prev[0], prev[1], 0]), scl(unit(sub(prev, [0, 0, 0])), 0.4));       // free: a loose coil that drifts outwards
      let best = null, bestScore = -Infinity;
      for (const tol of [-0.06, -0.12, -0.22, -0.4]) {
        for (let tries = 0; tries < 48; tries++) {
          const rnd = rng.unit(), wob = k < 6 ? 0.25 : 0.95, d = unit(add(add(scl(dir, 0.9), scl(bias, 0.6)), scl(rnd, wob))), p = add(prev, scl(d, 0.34));
          const g = gap(p, TAIL_R * 0.95);
          if (g < tol) continue;
          const score = dot(d, bias) * 0.6 + rng.next() * 0.5;
          if (score > bestScore) { bestScore = score; best = { p, d }; }
        }
        if (best) break;
      }
      if (!best) { const d = unit(add(dir, bias)); best = { p: add(prev, scl(d, 0.34)), d }; }
      pts.push(best.p); prev = best.p; dir = best.d;
      all.insert({ p: best.p, r: TAIL_R, tail: true });
    }
    // residue numbers: the bead next to the fold is residue `n`, the free end is residue 1 (pts[0] is the fold's first residue, n + 1)
    tails.push({ h: st.h, copy: st.copy, residues: n, beads: pts.slice(1).map((p, k) => ({ p, res: n - k, k: k + 1 })), root: p0 });
  }
  return tails;
}

// the slow motion of a tail bead: a smooth sway that grows towards the free end. Pure in time; amplitude in nm.
export const TAIL_AMP = 0.5;
export function tailOffset(tail, k, i, t) {
  const f = Math.pow(k / tail.residues, 1.3) * TAIL_AMP, ph = (tail.copy * 3 + (tail.h.charCodeAt(1) % 7)) * 1.3 + i * 0.37 + k * 0.21;
  return [f * Math.sin(0.9 * t + ph), f * Math.sin(0.7 * t + ph * 1.7 + 1), f * Math.sin(0.8 * t + ph * 0.6 + 2)];
}

// ---------- histone marks ----------
// [histone, residue, kind]: methyl on H3 K9 and K27, acetyl on H3 K9? no: one mark per lysine: H3K9 methyl, H3K27 methyl, H4K16 acetyl, H3K4 acetyl
export const MARKS = [['H3', 9, 'methyl'], ['H3', 27, 'methyl'], ['H4', 16, 'acetyl'], ['H3', 14, 'acetyl']];
function buildMarks(model) {
  const tails = model.tails(), rng = createRng('nucleosome-marks'), out = [];
  for (const [h, res, kind] of MARKS) for (const copy of [0, 1]) {
    const t = tails.find(x => x.h === h && x.copy === copy), bead = t && t.beads.find(b => b.res === res);
    if (!bead) continue;
    const prevB = t.beads.find(b => b.res === res + 1)?.p ?? t.root, nextB = t.beads.find(b => b.res === res - 1)?.p ?? bead.p;
    const along = unit(sub(nextB, prevB)), a = Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = unit(cross(along, a)), e2 = cross(along, e1), th = rng.range(0, Math.PI * 2);
    const off = add(scl(e1, Math.cos(th)), scl(e2, Math.sin(th)));
    out.push({ h, res, kind, copy, tail: t, bead, p: add(bead.p, scl(off, 0.42)), r: kind === 'methyl' ? 0.2 : 0.23, side: off });
  }
  return out;
}

// ---------- linker histone H1 ----------
function buildH1(model, obst) {
  const rng = createRng('nucleosome-h1'), centre = [GEOM.radius + 2.5, 0, 0], ax = [1.7, 1.45, 1.4], pts = [];
  for (let tries = 0; tries < 20000 && pts.length < H1_RESIDUES; tries++) {
    const q = rng.unit(), r = Math.cbrt(rng.next()), p = [centre[0] + q[0] * r * ax[0], centre[1] + q[1] * r * ax[1], centre[2] + q[2] * r * ax[2]];
    if (pts.some(o => dist(o, p) < 0.5)) continue;
    if (obst.gap(p, BEAD_R, null, 0.9) < -0.1) continue;
    pts.push(p);
  }
  return { beads: pts.map((p, i) => ({ p, r: BEAD_R, res: i + 1 })), centre };
}

// ---------- LOD disc ----------
// the nucleosome for the chromatin level: a disc 11 nm across and 5.5 nm thick (axis z, centre at the origin) and the DNA as a 2 nm tube along the same path
function buildDisc(model) {
  const tube = model.dna.tube();
  return { centre: [0, 0, 0], axis: [0, 0, 1], dyad: [1, 0, 0], radius: GEOM.discDiameter / 2, height: GEOM.discHeight, dna: tube, entry: model.dna.frames[model.index.core[0]].o, exit: model.dna.frames[model.index.core[1] - 1].o };
}

// ---------- measurements (tests and the level) ----------
export { VDW, NM };
