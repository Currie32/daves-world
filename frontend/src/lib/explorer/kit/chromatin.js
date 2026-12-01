// kit/chromatin.js: a seeded chain of nucleosomes, the "10 nm fibre", in a box of a few hundred nanometres (pure maths, no three.js; units nm).
// Built from the same pieces as the nucleosome and DNA levels: every nucleosome is a rigid body (kit/nucleosome.js: superhelix axis z, dyad +x,
// origin at the middle of the octamer) placed by a pose { R (3 x 3, row-major), t }, and the DNA path runs through it and through the straight
// linker DNA between nucleosomes, pair by pair, with kit/dna.js's rise and twist, so the DNA of this level IS the nucleosome level's DNA at a coarser
// LOD (a 2 nm tube; the nucleosome as an 11 x 5.5 nm disc, nuc.disc()).
//
//   const c = chain({ densityAt, inside, box, plus1, seed })
//   c.nucleosomes   // [{ id, strand, tpl, R, t, nE, nX, ... }] in chain order along each strand; c.pose(id) -> { R, t }
//   c.strands       // [[id, ...]] each one continuous DNA (ids in order, +1's NDR counted as part of the strand)
//   c.links         // [{ from, to, pts }] the DNA between wrapped parts (axis points per base pair, nm), including the NDR and the free ends
//   c.ndr           // { strand, minus1, plus1, bp } the nucleosome-depleted region (150 bp of free DNA) between the -1 and +1 nucleosomes
//   c.rings, c.ctcf, c.polII, c.rna, c.h1   // cohesin rings, CTCF, one RNA polymerase II with its nascent RNA, nucleosomes carrying histone H1
//
// WHERE THE NUMBERS COME FROM
//  * Nucleosome repeat length: about 160 base pairs in cerebral cortex neurons (Thomas & Thompson 1977), so a linker of about 13 base pairs (160 - 147).
//    The scatter of the linker length (a normal spread of 3 base pairs, between 5 and 24) is ILLUSTRATIVE: we know of no source for the width of the spread.
//  * Nucleosome-depleted region: a stretch of free DNA at a gene's promoter between two well-positioned nucleosomes, the -1 and the +1 (Jiang & Pugh 2009;
//    Lai & Pugh 2017). The 150 base pairs drawn is the usual figure for it; the abstracts of those two reviews do not give a number, so it is drawn as an
//    illustration. The gene's body downstream is drawn as an evenly spaced array of nucleosomes (also Jiang & Pugh 2009).
//  * No regular 30 nm fibre: chromatin in cells is a disordered chain 5 to 24 nm wide packed at different concentrations (Ou et al. 2017, ChromEMT); the
//    nucleosomes of a fibre sit in groups ("clutches") of heterogeneous size, with gaps (Ricci et al. 2015). Here the chain wanders at random (the bend
//    and the roll of each nucleosome about its linker are random, the roll also follows the twist of the linker DNA) and the number of nucleosomes per
//    volume follows the nucleus's own packing field (kit/nucleus.js chromatinDensity) multiplied by a noise of about 50 nm that makes clutches.
//    The packing reached is lower than the chromatin volume concentration ChromEMT measured (12 to 52 %): a chain built nucleosome by nucleosome jams
//    at about 20 %, and drawn "dense" here means that; said in the level's text.
//  * Cohesin: a ring made of two rods (SMC proteins) with a 45 nm long coiled coil each, so a ring about 40 to 50 nm across that can hold DNA inside
//    (Haering et al. 2002); at the base of a loop, with CTCF bound next to it (Rao et al. 2014: loop anchors carry CTCF sites). The shape drawn is our own
//    low-detail stand-in: a ring with a few bumps (hinge, two heads).
//  * RNA polymerase II: a protein of about 15 nm (a low-detail stand-in of three lobes; Cramer et al. 2001 give the structure, the size drawn is ours) sitting
//    on a stretch of free DNA of the gene body, with a nascent RNA chain leaving it (a random walk, about 0.6 nm per nucleotide of contour).
//  * Linker histone H1: a blob on the dyad of some nucleosomes, more in the packed regions (Bednar et al. 2017 for where it sits).
import { createRng } from '../rng.js';
import { makeNoise3 } from './noise.js';
import { nucleosome, GEOM } from './nucleosome.js';
import { TWIST, PARAMS } from './dna.js';

export const LINKER_RISE_NM = PARAMS.rise;
export const REPEAT_BP = 160, LINKER_MEAN = REPEAT_BP - GEOM.bp, LINKER_SD = 3, LINKER_MIN = 5, LINKER_MAX = 24;
export const NDR_BP = 150, GENE_ARRAY = 8;               // free DNA at the promoter; nucleosomes of the gene body drawn evenly spaced
export const DISC = { r: GEOM.discDiameter / 2, h: GEOM.discHeight };
export const OCC_R = 28;                                  // nm: the radius within which packing is measured
export const NUC_VOLUME = Math.PI * DISC.r * DISC.r * DISC.h;
export const RING = { radius: 22, tube: 2.1, slab: 7 };   // cohesin: ring radius (centre line) and rod radius, and the thickness of the space it keeps free
export const POL = { radius: 7.5 };                       // RNA polymerase II: about 15 nm across
export const CTCF_R = 3.2;
export const CLEAR = -0.6, CLEAR_NEIGHBOUR = -1.3;                                // nm: two discs may sink into each other by this much (the DNA gyres of neighbours interdigitate; the 11 x 5.5 nm disc is an envelope)

// ---------- small maths ----------
const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
export const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const mm = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
const tr = R => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
const fromCols = (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
// Rodrigues: the rotation about the unit axis u by angle a (radians)
function axisAngle(u, a) {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + u[0] * u[0] * k, u[0] * u[1] * k - u[2] * s, u[0] * u[2] * k + u[1] * s, u[1] * u[0] * k + u[2] * s, c + u[1] * u[1] * k, u[1] * u[2] * k - u[0] * s, u[2] * u[0] * k - u[1] * s, u[2] * u[1] * k + u[0] * s, c + u[2] * u[2] * k];
}
// the rotation that takes the frame (z1, x1) to the frame (z2, x2)
function frameRot(z1, x1, z2, x2) {
  const xa = unit(sub(x1, scl(z1, dot(x1, z1)))), xb = unit(sub(x2, scl(z2, dot(x2, z2))));
  return mm(fromCols(xb, cross(z2, xb), z2), tr(fromCols(xa, cross(z1, xa), z1)));
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a unit vector at right angles to u, turned by `az` about it
function perp(u, az) {
  const a = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = unit(cross(u, a)), e2 = cross(u, e1);
  return add(scl(e1, Math.cos(az)), scl(e2, Math.sin(az)));
}

// ---------- the nucleosome templates ----------
// the model of one nucleosome with nE base pairs of linker before the wrapped part and nX after it, as kit/nucleosome.js makes it (only its frames are
// used here); cached by (nE, nX)
const TPL = new Map();
let SIGN = 0;
export function template(nE, nX) {
  const key = nE + ',' + nX;
  if (TPL.has(key)) return TPL.get(key);
  const nuc = nucleosome({ nEntry: nE, nExit: nX }), f = nuc.dna.frames, n = f.length;
  const o = f.map(q => q.o), z = f.map(q => q.z), x = f.map(q => q.x);
  const t = { nE, nX, n, o, z, x, wrap: [nE, nE + GEOM.bp - 1], model: nuc };
  if (!SIGN && nX >= 4) {   // the sense of the DNA's twist about its path (+1: x turns by +TWIST per pair about z)
    const i = n - 3, ang = Math.atan2(dot(z[i], cross(x[i], x[i + 1])), dot(x[i], x[i + 1]));
    SIGN = ang >= 0 ? 1 : -1;
  }
  TPL.set(key, t);
  return t;
}
const twistSign = () => { if (!SIGN) template(0, 12); return SIGN; };

// the wrapped DNA's axis points in the natural frame (the same for every nucleosome)
export const wrapPoints = () => { const t = template(0, 0); return t.o.slice(t.wrap[0], t.wrap[1] + 1); };


// ---------- disc geometry (the clearance test) ----------
// 63 points filling the disc (3 heights x the middle and 2 rings of 10), in the natural frame
const SAMP = [];
for (const h of [-DISC.h / 2, 0, DISC.h / 2]) { SAMP.push([0, 0, h]); for (const r of [DISC.r * 0.5, DISC.r]) for (let k = 0; k < 10; k++) { const a = (k + (r < DISC.r ? 0.5 : 0)) * Math.PI / 5; SAMP.push([r * Math.cos(a), r * Math.sin(a), h]); } }
const inDisc = (p, c, a, m) => { const w = sub(p, c), h = dot(w, a), r2 = dot(w, w) - h * h, R = DISC.r + m; return Math.abs(h) < DISC.h / 2 + m && r2 < R * R; };

// a hash of items with a position
class Hash {
  constructor(cs) { this.cs = cs; this.m = new Map(); }
  key(i, j, k) { return i + ',' + j + ',' + k; }
  add(it) { const c = this.cs, k = this.key(Math.floor(it.p[0] / c), Math.floor(it.p[1] / c), Math.floor(it.p[2] / c)); (this.m.get(k) || this.m.set(k, []).get(k)).push(it); }
  remove(p, match) { const c = this.cs, l = this.m.get(this.key(Math.floor(p[0] / c), Math.floor(p[1] / c), Math.floor(p[2] / c))); if (l) { const i = l.findIndex(match); if (i >= 0) l.splice(i, 1); } }
  near(p, r, cb) {
    const c = this.cs, a = Math.floor((p[0] - r) / c), b = Math.floor((p[0] + r) / c), d = Math.floor((p[1] - r) / c), e = Math.floor((p[1] + r) / c), f = Math.floor((p[2] - r) / c), g = Math.floor((p[2] + r) / c);
    for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) for (let k = f; k <= g; k++) { const l = this.m.get(this.key(i, j, k)); if (l) for (const it of l) if (cb(it) === true) return true; }
    return false;
  }
}


// ---------- the chain ----------
// opts: densityAt(p nm) -> 0..1 (the packing field, in chain coordinates), inside(p) -> true where chromatin may be (clear of the lamina), box { min, max }
// (nm; whole nucleosomes and their linkers stay inside), plus1 { R, t } (the pose of the +1 nucleosome, fixed: the nucleosome level is anchored on it),
// seed, maxNuc (a limit on the count), packed (volume fraction of nucleosomes where the field is 1: 0.22), open (where it is 0: 0.04),
// rings: [{ near: [x, y, z] }] where the loop bases go (null: chosen by the packing)
export function chain(opts) {
  const { densityAt, inside, box, plus1 } = opts;
  const seed = opts.seed ?? 'chromatin', PACK = opts.packed ?? 0.22, OPEN = opts.open ?? 0.04, maxNuc = opts.maxNuc ?? 6000;
  const rng = createRng(seed), clutch = makeNoise3('chromatin-clutch-' + seed), sgn = twistSign();
  const stats = {};
  const base = opts.base || null;   // an earlier chain to add to: its nucleosomes stay exactly where they are (see "adding to a chain" below)
  const nucs = [], strands = [], H = new Hash(14), PH = new Hash(4), blocks = [];
  const lengthOf = () => Math.max(LINKER_MIN, Math.min(LINKER_MAX, Math.round(rng.gaussian(LINKER_MEAN, LINKER_SD))));
  const inBox = p => p[0] > box.min[0] && p[0] < box.max[0] && p[1] > box.min[1] && p[1] < box.max[1] && p[2] > box.min[2] && p[2] < box.max[2];
  const field = p => {
    const d = densityAt(p), cl = 0.2 + 1.7 * (0.5 + 0.5 * Math.max(-1, Math.min(1, 1.6 * clutch.fbm(p[0] / 55 + 3, p[1] / 55, p[2] / 55 - 2, 2))));
    // target volume fraction: the field's value, with clutches (a noise of about 50 nm) that matter most where chromatin is packed
    return Math.max(0.012, (OPEN + (PACK - OPEN) * d) * (1 + (cl - 1) * (0.25 + 0.75 * d)) * (opts.taper ? opts.taper(p) : 1));
  };
  // the target number of nucleosomes within OCC_R of p. A global scale keeps the whole box's total within `maxNuc`, so that the packing field's shape (not the
  // order in which strands happen to fill the box) decides where the nucleosomes are when the count runs out
  let scale = 1;
  const nTarget = p => scale * field(p) * (4 / 3 * Math.PI * OCC_R ** 3) / NUC_VOLUME;
  if (!base) {
    const srng = createRng(seed + '-total'); let sum = 0, k = 0;
    for (let i = 0; i < 6000; i++) { const p = [srng.range(box.min[0], box.max[0]), srng.range(box.min[1], box.max[1]), srng.range(box.min[2], box.max[2])]; if (!inside(p)) continue; sum += field(p); k++; }
    const vol = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]) * (k / 6000);
    const expected = sum / k * vol / NUC_VOLUME;   // nucleosomes if the field were filled exactly
    scale = Math.min(1, 0.9 * maxNuc / expected);
  }
  const countNear = p => { let n = 0; H.near(p, OCC_R, it => { if (len(sub(it.p, p)) < OCC_R) n++; return false; }); return n; };

  // a nucleosome record (not yet in the chain)
  const make = (tpl, R, t, extra = {}) => {
    const dna = [];   // the DNA points of the linkers (not of the wrapped part), chain coordinates
    for (let i = 0; i < tpl.n; i++) if (i < tpl.wrap[0] || i > tpl.wrap[1]) dna.push(add(mv(R, tpl.o[i]), t));
    return { tpl, R, t, axis: mv(R, [0, 0, 1]), nE: tpl.nE, nX: tpl.nX, dna, samples: SAMP.map(s => add(mv(R, s), t)), ...extra };
  };
  const bad = (c, skip) => {
    if (!inBox(c.t) || !inside(c.t)) return 'box';
    for (const s of [[DISC.r, 0, 0], [-DISC.r, 0, 0], [0, DISC.r, 0], [0, -DISC.r, 0]]) if (!inside(add(mv(c.R, s), c.t))) return 'edge';
    // the other discs (a disc is 11 x 5.5 nm; 0.3 nm of clearance)
    if (H.near(c.t, 12.4, o => {
      if (len(sub(o.t, c.t)) > 12.4) return false;
      const m = skip.has(o.id) ? CLEAR_NEIGHBOUR : CLEAR;
      for (const s of c.samples) if (inDisc(s, o.t, o.axis, m)) return true;
      for (const s of o.samples) if (inDisc(s, c.t, c.axis, m)) return true;
      return false;
    })) return 'disc';
    // the linker DNA against the other discs and the other DNA (2 nm tubes)
    for (const p of c.dna) {
      if (!inBox(p)) return 'dnabox';
      if (H.near(p, 8, o => !skip.has(o.id) && len(sub(o.t, p)) < 8 && inDisc(p, o.t, o.axis, 0.2))) return 'dnaDisc';
      if (PH.near(p, 2.3, q => !skip.has(q.owner) && len(sub(q.p, p)) < 2.1)) return 'dnaDna';
    }
    if (PH.near(c.t, 8, q => !skip.has(q.owner) && inDisc(q.p, c.t, c.axis, 0.2))) return 'discDna';
    for (const b of blocks) {
      if (b.kind === 'sphere') {
        for (const s of c.samples) if (len(sub(s, b.p)) < b.r) return 'block';
        for (const p of c.dna) if (len(sub(p, b.p)) < b.r) return 'block';
      } else if (b.kind === 'column') {   // a clear view from above (the top of the box) down to the feature, so that it is not hidden under nucleosomes
        const q = s => Math.hypot(s[0] - b.c[0], s[1] - b.c[1]) < b.r && s[2] > b.c[2] - 2;
        for (const s of c.samples) if (q(s)) return 'column';
        for (const p of c.dna) if (q(p)) return 'column';
      } else {
        const q = s => { const w = sub(s, b.c), h = dot(w, b.a); return Math.abs(h) < b.h && len(sub(w, scl(b.a, h))) < b.rho; };
        for (const s of c.samples) if (q(s)) return 'slab';
        for (const p of c.dna) if (q(p)) return 'slab';
      }
    }
    return false;
  };
  const insert = (nuc, strand) => {
    nuc.id = nucs.length; nuc.strand = strand;
    nucs.push(nuc); H.add({ p: nuc.t, t: nuc.t, axis: nuc.axis, samples: nuc.samples, id: nuc.id });
    for (const p of nuc.dna) PH.add({ p, owner: nuc.id });
    return nuc;
  };
  const fr = (nuc, i) => ({ o: add(mv(nuc.R, nuc.tpl.o[i]), nuc.t), z: mv(nuc.R, nuc.tpl.z[i]), x: mv(nuc.R, nuc.tpl.x[i]) });

  // The nucleosome after `nuc` (or before it): the DNA goes on from the last (first) base pair in the direction it was going, bent by `bend` (radians,
  // towards a random side), one rise (0.34 nm) on, and turned by the twist of the DNA; `roll` (degrees) is an extra turn about the DNA's axis. nX is
  // the new nucleosome's own linker length after its wrapped part.
  const after = (nuc, tp, bend, az, roll) => {
    const last = fr(nuc, nuc.tpl.n - 1), B = axisAngle(unit(cross(last.z, perp(last.z, az))), bend), d = mv(B, last.z);
    const x1 = mv(axisAngle(d, (sgn * TWIST + roll) * D2R), mv(B, last.x)), R = frameRot(tp.z[0], tp.x[0], d, x1);
    return { tpl: tp, R, t: sub(add(last.o, scl(d, LINKER_RISE_NM)), mv(R, tp.o[0])) };
  };
  const before = (nuc, tp, bend, az, roll) => {
    const first = fr(nuc, 0), B = axisAngle(unit(cross(first.z, perp(first.z, az))), bend), d = mv(B, first.z);
    const x1 = mv(axisAngle(d, (-sgn * TWIST + roll) * D2R), mv(B, first.x)), i = tp.n - 1, R = frameRot(tp.z[i], tp.x[i], d, x1);
    return { tpl: tp, R, t: sub(sub(first.o, scl(d, LINKER_RISE_NM)), mv(R, tp.o[i])) };
  };
  const random3 = () => { const u = rng.unit(); return axisAngle(unit(perp(u, rng.range(0, 6.283))), rng.range(0, 6.283)); };

  // grows a strand by one nucleosome at the chosen end: the best of `tries` random candidates (bend, roll, linker length) by how close the local packing
  // comes to the field's target; returns the nucleosome, or null when no candidate fits (`stuck` says whether a candidate was inside the box)
  const step = (ids, forward, o = {}) => {
    const cur = nucs[forward ? ids[ids.length - 1] : ids[0]];
    let best = null, bestScore = -Infinity;
    let valid = 0;
    for (let k = 0; k < (o.tries ?? 160) && valid < 5; k++) {
      const nX = o.nX ?? lengthOf(), bend = Math.abs(rng.gaussian(0, o.bend ?? 16)) * D2R, az = rng.range(0, 6.283), roll = rng.gaussian(0, o.roll ?? 25);
      const tp = forward ? template(nX, 0) : template(0, nX), c = forward ? after(cur, tp, bend, az, roll) : before(cur, tp, bend, az, roll);
      if (!inBox(c.t)) { stats.out = (stats.out || 0) + 1; continue; }
      if (H.near(c.t, 4.6, q => len(sub(q.t, c.t)) < 4.6)) { stats.close = (stats.close || 0) + 1; continue; }   // (a cheap first look: nothing is nearer than the discs' thickness)
      const cand = make(c.tpl, c.R, c.t);
      if (o.accept && !o.accept(cand)) continue;
      const why = bad(cand, new Set([cur.id])); if (why) { stats[why] = (stats[why] || 0) + 1; continue; }
      const target = nTarget(cand.t), near = countNear(cand.t) + 1;
      if (!o.free && near > target * 1.3 + (opts.slack ?? 1.5)) { stats.crowded = (stats.crowded || 0) + 1; continue; }   // already as many nucleosomes here as the packing asks for
      const score = (o.free ? 0 : -Math.abs(near - target) / (target + 3)) + rng.gaussian(0, 0.12) - (o.straight ? bend * 3 : 0);
      valid++;
      if (score > bestScore) { bestScore = score; best = cand; }
    }
    if (!best) return null;
    const nuc = insert(best, cur.strand);
    if (forward) ids.push(nuc.id); else ids.unshift(nuc.id);
    return nuc;
  };
  const growTo = (ids, forward, max) => { let n = 0; while (n < max && nucs.length < maxNuc && step(ids, forward)) n++; return n; };

  let p1, m1, s0, geneStart, geneEnd, polII = null, rna = null;
  const rings = [], ctcf = [];
  if (base) {
    // ----- adding to a chain: the base chain's nucleosomes, strands and obstacles are taken over untouched (same objects, same ids, same positions) and only
    // new strands are grown among them, so nothing a test or a child level depends on moves -----
    for (const n of base.nucleosomes) { nucs.push(n); H.add({ p: n.t, t: n.t, axis: n.axis, samples: n.samples, id: n.id }); for (const p of n.dna) PH.add({ p, owner: n.id }); }
    for (const st of base.strands) strands.push(st);
    for (const L of base.links) if (L.from === null || L.to === null) for (const p of L.pts) PH.add({ p, owner: L.from === null ? L.to : L.from });   // the free ends are obstacles too
    for (const b of base.blocks) blocks.push(b);
    p1 = nucs[base.ndr.plus1]; m1 = nucs[base.ndr.minus1]; s0 = strands[0]; geneStart = base.gene.from; geneEnd = base.gene.to; polII = base.polII; rna = base.rna;
    rings.push(...base.rings); ctcf.push(...base.ctcf);
    for (const b of opts.blocks || []) blocks.push(b);   // extra clear zones (a clear column above a feature that must stay readable)
  }
  if (!base) {
  // ----- 1. the +1 and -1 nucleosomes and the NDR between them: 150 base pairs of straight, free DNA -----
  p1 = insert(make(template(NDR_BP, 13), plus1.R, plus1.t), 0); p1.role = 'plus1';
  const m1c = before(p1, template(0, 0), 0, 0, 0); m1 = insert(make(m1c.tpl, m1c.R, m1c.t), 0); m1.role = 'minus1';
  s0 = [m1.id, p1.id]; strands.push(s0);
  geneStart = nucs.length;
  // ----- 2. the gene's body: nucleosomes evenly spaced (a small bend, little roll), the +3 one with a long linker where RNA polymerase II sits -----
  for (let j = 2; j <= GENE_ARRAY; j++) {
    const nX = j === 3 ? 90 : 14 + (j % 3) - 1;
    let nuc = null; const reasons = new Set();
    for (let tries = 0; tries < 600 && !nuc; tries++) {
      const cur = nucs[s0[s0.length - 1]], bend = Math.abs(rng.gaussian(0, 12)) * D2R, c = after(cur, template(0, nX), bend, rng.range(0, 6.283), rng.gaussian(0, 40)), cand = make(c.tpl, c.R, c.t);
      if (j === 3) {
        const mid = cand.tpl.wrap[1] + 45, f = { o: add(mv(cand.R, cand.tpl.o[mid]), cand.t), z: mv(cand.R, cand.tpl.z[mid]) }, blk = { kind: 'sphere', p: f.o, r: POL.radius + 1.5 };
        const why = bad(cand, new Set([cur.id])) || (cand.samples.some(q => len(sub(q, blk.p)) < blk.r) || H.near(blk.p, blk.r + 8, o => o.samples.some(q => len(sub(q, blk.p)) < blk.r)) || PH.near(blk.p, blk.r, q => len(sub(q.p, blk.p)) < blk.r) ? 'pol' : false);
        if (why) { reasons.add(why); continue; }
        blocks.push(blk);
        polII = { c: f.o, d: f.z, host: nucs.length, pair: mid };
        nuc = insert(cand, 0);
      } else {
        const why = bad(cand, new Set([cur.id])); if (why) { reasons.add(why); continue; }
        nuc = insert(cand, 0);
      }
    }
    if (!nuc) throw new Error('chromatin: the gene body does not fit at nucleosome +' + j + ' (' + [...reasons].join(',') + ')');
    s0.push(nuc.id);
  }
  geneEnd = nucs.length;
  {
    const host = nucs[polII.host], f = fr(host, polII.pair), up = unit(perp(f.z, 1.1)), side = cross(f.z, up);
    polII.up = up; polII.side = side;
    // three lobes round the DNA's axis (a clamp), open on one side; radii along (d, side, up)
    polII.lobes = [
      { c: add(f.o, scl(side, 4.7)), r: [5.6, 3.6, 5.0] },
      { c: add(add(f.o, scl(side, -4.3)), scl(up, 1.2)), r: [4.6, 3.2, 4.4] },
      { c: add(add(f.o, scl(up, 4.6)), scl(f.z, 1.0)), r: [4.0, 4.0, 3.2] },
    ];
    polII.axes = [f.z, side, up];
    // the RNA: a chain leaving the back of the polymerase, a random walk that keeps clear of discs and DNA
    const rr = createRng(seed + '-rna'), pts = [add(add(f.o, scl(f.z, -4.5)), scl(up, 4.2))];
    let dir = unit(add(scl(f.z, -0.6), scl(up, 0.8)));
    const clear = p => !H.near(p, 8, o => len(sub(o.t, p)) < 8 && inDisc(p, o.t, o.axis, 1.2)) && !PH.near(p, 2.6, q => len(sub(q.p, p)) < 2.6) && len(sub(p, f.o)) > 5.2;
    for (let k = 0; k < 70; k++) {
      let ok = false;
      for (let t = 0; t < 30 && !ok; t++) {
        const d = unit(add(add(scl(dir, 1), scl(rr.unit(), 0.55)), t > 15 ? scl(rr.unit(), 0.8) : [0, 0, 0])), p = add(pts[pts.length - 1], scl(d, 0.8));
        if (clear(p)) { pts.push(p); dir = d; ok = true; }
      }
      if (!ok) break;
    }
    rna = { pts, nt: Math.round(pts.length * 0.8 / 0.6) };
    blocks.push({ kind: 'column', c: f.o, r: 11, zmin: 0 });
    for (let k = 0; k < pts.length; k += 2) blocks.push({ kind: 'sphere', p: pts[k], r: 3.2 }, { kind: 'column', c: pts[k], r: 5.5, zmin: 0 });
  }

  // ----- 3. cohesin rings at the base of loops, each holding two stretches of DNA, with CTCF beside it -----
  const seedLoop = near => {
    for (let tries = 0; tries < 60; tries++) {
      const C = add(near, [rng.range(-25, 25), rng.range(-25, 25), rng.range(-25, 25)]);
      if (!inBox(C) || !inside(C)) continue;
      const a = rng.unit(), e1 = unit(perp(a, rng.range(0, 6.283))), strandsIds = [], placed = [];
      let ok = true;
      for (const sgnS of [1, -1]) {
        const M = add(C, scl(e1, 7 * sgnS)), dd = mv(axisAngle(e1, sgnS * rng.range(0.1, 0.4)), a), tp = template(0, 46), im = tp.wrap[1] + 24;
        const R = mm(axisAngle(dd, rng.range(0, 6.283)), frameRot(tp.z[im], tp.x[im], dd, perp(dd, 0)));
        const A = make(tp, R, sub(M, mv(R, tp.o[im])));
        if (bad(A, new Set())) { ok = false; break; }
        const A2 = insert(A, strands.length); placed.push(A2);
        const c = after(A2, template(lengthOf(), 0), 0.15 * rng.next(), rng.range(0, 6.283), rng.gaussian(0, 20)), B = make(c.tpl, c.R, c.t);
        if (bad(B, new Set([A2.id]))) { ok = false; break; }
        const B2 = insert(B, A2.strand); placed.push(B2);
        strands.push([A2.id, B2.id]); strandsIds.push([A2.id, B2.id]);
      }
      if (!ok) { // take the half-built loop base away again (the last nucleosomes added are exactly these)
        while (placed.length) { const q = placed.pop(); if (nucs[nucs.length - 1] !== q) throw new Error('chromatin: loop base undo out of order'); nucs.pop(); for (const l of H.m.values()) { const i = l.findIndex(z => z.id === q.id); if (i >= 0) l.splice(i, 1); } for (const l of PH.m.values()) for (let i = l.length - 1; i >= 0; i--) if (l[i].owner === q.id) l.splice(i, 1); }
        strands.length = strands.length - strandsIds.length;
        continue;
      }
      blocks.push({ kind: 'slab', c: C, a, h: RING.slab / 2, rho: RING.radius - RING.tube - 1.5 });
      const A0 = nucs[strandsIds[0][0]], im = A0.tpl.wrap[1] + 24, f = fr(A0, im), tp = fr(A0, im + 12);
      ctcf.push({ p: tp.o, r: CTCF_R, strand: strandsIds[0][0] });
      blocks.push({ kind: 'sphere', p: tp.o, r: CTCF_R + 1.4 }, { kind: 'column', c: tp.o, r: 8, zmin: 0 });
      void f;
      rings.push({ c: C, a, e1, radius: RING.radius, tube: RING.tube, strands: strandsIds });
      return true;
    }
    return false;
  };
  const ringNear = opts.rings || [{ near: add(p1.t, [30, 100, -10]) }, { near: add(p1.t, [-60, -90, -20]) }];
  for (const r of ringNear) seedLoop(r.near);

  // ----- 4. the strands grow: the gene's two ends, the loop strands, then new ones where the packing wants more nucleosomes -----
  growTo(s0, false, 40); growTo(s0, true, 40);
  for (let i = 1; i < strands.length; i++) { growTo(strands[i], false, 60); growTo(strands[i], true, 60); }
  }   // (end of the part that only a first chain has)
  const firstNew = base ? nucs.length : 0, firstStrand = base ? strands.length : 0;
  let fails = 0;
  while (fails < (opts.fails ?? 500) && nucs.length < maxNuc) {
    const p = [rng.range(box.min[0], box.max[0]), rng.range(box.min[1], box.max[1]), rng.range(box.min[2], box.max[2])];
    if (!inside(p)) { fails += 0.25; continue; }
    const want = nTarget(p), have = countNear(p), deficit = (want - have) / want;
    if (deficit < 0.2 + 0.5 * rng.next()) { fails += 0.5; continue; }
    const tp = template(0, lengthOf()), seedNuc = make(tp, mm(random3(), [1, 0, 0, 0, 1, 0, 0, 0, 1]), p);
    if (bad(seedNuc, new Set())) { fails++; continue; }
    const first = insert(seedNuc, strands.length), ids = [first.id]; strands.push(ids);
    growTo(ids, true, 90); growTo(ids, false, 90);
    if (opts.minStrand && ids.length < opts.minStrand) {   // a lone nucleosome or a pair is not a chain: take it away again (they are the last ones inserted)
      for (const id of [...ids].sort((a, b) => b - a)) { const q = nucs[id]; if (nucs[nucs.length - 1] !== q) throw new Error('chromatin: strand undo out of order'); H.remove(q.t, o => o.id === q.id); for (const pp of q.dna) PH.remove(pp, o => o.owner === q.id && o.p === pp); nucs.pop(); }
      strands.pop(); fails++; continue;
    }
    fails = 0;
  }

  // ----- 5. the DNA between wrapped parts, and the free ends -----
  const links = base ? [...base.links] : [], ends = base ? { ...base.ends } : { left: 0, stuck: 0 };
  const TAIL = opts.tailPairs ?? 75;   // base pairs of free DNA left at the end of a strand
  const tail = (nuc, forward) => {
    const pts = [], f0 = fr(nuc, forward ? nuc.tpl.n - 1 : 0);
    for (let k = 1; k <= TAIL; k++) {
      const p = add(f0.o, scl(f0.z, (forward ? k : -k) * LINKER_RISE_NM));
      if (!inside(p)) break;
      if (inBox(p) && (H.near(p, 8, o => len(sub(o.t, p)) < 8 && inDisc(p, o.t, o.axis, 1.0)) || PH.near(p, 2.3, q => len(sub(q.p, p)) < 2.1 && q.owner !== nuc.id))) { ends.stuck++; break; }
      pts.push(p);
    }
    if (pts.length === TAIL) ends.left++;
    return forward ? pts : pts.reverse();
  };
  const wrapO = (nuc, i) => add(mv(nuc.R, nuc.tpl.o[nuc.nE + i]), nuc.t);
  strands.forEach((ids, si) => {
    if (si < firstStrand) return;
    const first = nucs[ids[0]], last = nucs[ids[ids.length - 1]];
    links.push({ strand: si, from: null, to: first.id, pts: [...tail(first, false), ...first.tpl.o.slice(0, first.nE).map(o => add(mv(first.R, o), first.t)), wrapO(first, 0)] });
    for (let i = 0; i + 1 < ids.length; i++) {
      const a = nucs[ids[i]], b = nucs[ids[i + 1]], pts = [wrapO(a, GEOM.bp - 1)];
      for (let k = a.nE + GEOM.bp; k < a.tpl.n; k++) pts.push(add(mv(a.R, a.tpl.o[k]), a.t));
      for (let k = 0; k < b.nE; k++) pts.push(add(mv(b.R, b.tpl.o[k]), b.t));
      pts.push(wrapO(b, 0));
      links.push({ strand: si, from: a.id, to: b.id, pts });
    }
    const exit = []; for (let k = last.nE + GEOM.bp; k < last.tpl.n; k++) exit.push(add(mv(last.R, last.tpl.o[k]), last.t));
    links.push({ strand: si, from: last.id, to: null, pts: [wrapO(last, GEOM.bp - 1), ...exit, ...tail(last, true)] });
  });

  // ----- 6. H1, the RNA polymerase II lobes and its RNA -----
  const hrng = createRng(seed + '-h1');
  for (let i = firstNew; i < nucs.length; i++) { const n = nucs[i], d = densityAt(n.t); n.h1 = hrng.next() < 0.05 + 0.6 * smooth(0.45, 0.85, d); n.density = d; }
  p1.h1 = false;
  return { nucleosomes: nucs, strands, links, ndr: { strand: 0, minus1: m1.id, plus1: p1.id, bp: NDR_BP }, rings, ctcf, polII, rna, blocks, ends, stats, scale, gene: { from: geneStart, to: geneEnd }, box, fr, field, nTarget, countNear, inDiscAt: inDisc };
}

// a point of the chain in the chain's coordinates: the axis point of base pair `i` of nucleosome `n` (0 = the first pair of its own DNA, linker included)
export const pairPoint = (n, i) => add(mv(n.R, n.tpl.o[i]), n.t);
export { inDisc, SAMP, axisAngle, mm, tr };
