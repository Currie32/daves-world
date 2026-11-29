// kit/dna.js: B-DNA along any smooth path, from helical parameters. Pure maths (no three.js); units nm. This is the base of the molecular kit:
// the DNA level draws its atoms, and the nucleosome and chromatin levels (to come) draw the same helix as backbone tubes with base-pair
// slabs, and as a 2 nm tube, all made from the same frames, so the three pictures coincide.
//
//   const dna = dnaAlong(straightPath(), { n: 32, seed: 'x' });   // or dnaAlong(pathFromPoints(points), { n, twist: 360 / 10.2 })
//   dna.frames            // one per base pair: { o (axis point), x (towards the major groove), y (towards strand 1's sugar), z (the path direction), s, twist }
//   dna.seq               // strand 1, 5' to 3' along +z; strand 2 is its Watson-Crick complement, running the other way
//   dna.atoms()           // LOD "atoms": every heavy atom (no hydrogens), with bonds and hydrogen bonds
//   dna.cartoon()         // LOD "cartoon": backbone trace points per strand + one slab per base
//   dna.tube()            // LOD "tube": a 2 nm tube with the groove phase
//
// Numbers and where they come from (full account in kit/dnaModel.js):
//  rise 0.34 nm per base pair (Watson & Crick 1953; Arnott & Hukins 1972); 10.5 base pairs per turn in solution (Wang 1979; Rhodes & Klug 1980),
//  a parameter (`twist`, degrees per base pair), because the nucleosome needs about 10.2; right-handed. The diameter, the phosphorus radius
//  (about 0.89 nm, Arnott & Hukins 1972; a soft fit target), the groove widths and the C1'-C1' distance come out of the geometry and are
//  tested. Bases: ideal planar models in the standard reference frame of Olson et al. 2001 (their table could not be opened here: our
//  coordinates are checked by tests, not copied). Sugar and phosphate: solved from typical bond lengths, angles and torsions (dnaModel.js).
//  Hydrogens are not built.
//
// On a curved path every nucleotide (base, sugar, C5', O5', O3') is a rigid body in its pair frame; the phosphorus of each step is then
// placed by the two bonds to its neighbours (O3'-P 0.1607 nm, P-O5' 0.1593 nm), so no bond is ever stretched and only the angle at P bends.
import { createRng } from '../rng.js';
import { nucleotide, RISE, TWIST, BP_PER_TURN, COMPLEMENT, BASE_NAMES, flipX, dist as distA } from './dnaModel.js';

export { RISE, TWIST, BP_PER_TURN, COMPLEMENT, BASE_NAMES };
export const NM = 0.1;                      // nm per angstrom
export const PARAMS = { rise: RISE * NM, bpPerTurn: BP_PER_TURN, twist: TWIST, diameter: 2.0, handedness: 'right' };
export const GC_CONTENT = 0.41;             // the human genome is about 41 percent G+C (Piovesan et al. 2019)
export const TUBE_RADIUS = 1.0;             // nm: the B-DNA diameter, about 2 nm

// van der Waals radii (nm; Bondi 1964: C 0.17, N 0.155, O 0.152, P 0.18)
export const VDW = { C: 0.17, N: 0.155, O: 0.152, P: 0.18 };
const COV = { C: 0.76, N: 0.71, O: 0.66, P: 1.07 };   // covalent radii (angstrom) for the bond search

const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
export const dist = (a, b) => len(sub(a, b));

// ---------- paths ----------
// A path is { length, at(s) -> { p: [x, y, z], t: [x, y, z] } } with s the arc length in nm (the helix axis; rise is measured along it).
export function straightPath(length = 1e4, origin = [0, 0, 0], dir = [0, 0, 1]) {
  const t = unit(dir);
  return { length, at: s => ({ p: add(origin, scl(t, s)), t }) };
}
// a path from a function u -> [x, y, z] (u in 0..1) by arc length: the curve is sampled finely and its length tabulated
export function parametricPath(fn, { samples = 4000 } = {}) {
  const pts = [], cum = [0];
  for (let i = 0; i <= samples; i++) { pts.push(fn(i / samples)); if (i) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1])); }
  const length = cum[samples];
  const find = s => { let lo = 0, hi = samples; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } return lo; };
  return {
    length,
    at(s) {
      const k = find(Math.max(0, Math.min(length, s))), f = (s - cum[k]) / ((cum[k + 1] - cum[k]) || 1);
      const u = (k + f) / samples, h = 0.5 / samples;
      const a = fn(Math.max(0, u - h)), b = fn(Math.min(1, u + h));
      return { p: fn(u), t: unit(sub(b, a)) };
    },
  };
}
// a smooth (Catmull-Rom) path through points
export function pathFromPoints(points) {
  const n = points.length, P = i => points[Math.max(0, Math.min(n - 1, i))];
  return parametricPath(u => {
    const x = u * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    return [0, 1, 2].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * f * f * f));
  });
}
// a superhelix: radius r, pitch per turn, `turns` turns; hand -1 (the default) is left-handed, as the nucleosome's (z falls as the angle grows), +1 right-handed
export function superhelixPath(radius, pitch, turns, hand = -1) {
  return parametricPath(u => { const a = u * turns * 2 * Math.PI; return [radius * Math.cos(a), radius * Math.sin(a), hand * pitch * u * turns]; });
}

// ---------- sequence ----------
// Seeded and illustrative: it is NOT a real gene. Complementary strand by Watson-Crick pairing (A-T, G-C).
export function randomSequence(n, seed = 'dna', gc = GC_CONTENT) {
  const rng = createRng('dna-seq-' + seed);
  let s = '';
  for (let i = 0; i < n; i++) s += rng.next() < gc ? (rng.next() < 0.5 ? 'G' : 'C') : (rng.next() < 0.5 ? 'A' : 'T');
  return s;
}

// ---------- the Watson-Crick hydrogen bonds ----------
// purine atom, pyrimidine atom, which one carries the H (the donor). Two bonds for A-T, three for G-C.
const WC = {
  AT: [['N6', 'O4', 'pur'], ['N1', 'N3', 'pyr']],
  GC: [['N1', 'N3', 'pur'], ['N2', 'O2', 'pur'], ['O6', 'N4', 'pyr']],
};
const isPur = b => b === 'A' || b === 'G';
// -> [{ a: atom name in strand 1's base, b: atom name in strand 2's base, donor: 1 | 2 }]
export function hbondPairs(base1) {
  const key = (base1 === 'A' || base1 === 'T') ? 'AT' : 'GC', p1 = isPur(base1);
  return WC[key].map(([pu, py, don]) => ({ a: p1 ? pu : py, b: p1 ? py : pu, donor: (don === 'pur') === p1 ? 1 : 2 }));
}

// ---------- frames along the path ----------
// parallel transport of a normal along the path (small sub-steps), so that the twist added on top is the true twist, even on a curve
function transportFrames(path, n, rise, s0, twistDeg, phaseDeg, up, steps) {
  // arc length and turn of every pair: constants, or accumulated from per-step { rise, twist } (the nucleosome's DNA changes both where it leaves the octamer)
  const S = [s0], TH = [phaseDeg];
  for (let i = 1; i < n; i++) { const st = steps ? steps[i - 1] : null; S.push(S[i - 1] + (st ? st.rise : rise)); TH.push(TH[i - 1] + (st ? st.twist : twistDeg)); }
  const frames = [];
  let prev = path.at(S[0]), nrm = up ? unit(sub(up, scl(prev.t, dot(up, prev.t)))) : null;
  if (!nrm || len(nrm) < 1e-6) { const a = Math.abs(prev.t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; nrm = unit(cross(prev.t, a)); }
  for (let i = 0; i < n; i++) {
    const s = S[i], cur = path.at(s);
    if (i) {   // move the normal from the previous tangent to this one in a few small rotations
      const SUB = 6;
      let t0 = prev.t;
      for (let k = 1; k <= SUB; k++) {
        const tk = path.at(S[i - 1] + ((s - S[i - 1]) * k) / SUB).t;
        const ax = cross(t0, tk), sinA = len(ax);
        if (sinA > 1e-12) {
          const u = scl(ax, 1 / sinA), c = dot(t0, tk), sn = sinA;
          // Rodrigues rotation of nrm about u by the angle between t0 and tk
          nrm = add(add(scl(nrm, c), scl(cross(u, nrm), sn)), scl(u, dot(u, nrm) * (1 - c)));
        }
        t0 = tk;
      }
      nrm = unit(sub(nrm, scl(cur.t, dot(nrm, cur.t))));
    }
    const t = cur.t, b = cross(t, nrm), th = TH[i] * D2R;
    const x = add(scl(nrm, Math.cos(th)), scl(b, Math.sin(th)));
    frames.push({ o: cur.p, x, y: cross(t, x), z: t, s, twist: TH[i], nrm });
    prev = cur;
  }
  return frames;
}

const at = (f, p) => add(add(add(f.o, scl(f.x, p[0] * NM)), scl(f.y, p[1] * NM)), scl(f.z, p[2] * NM));   // a pair-frame point (angstrom) -> world (nm)
const elOf = name => (name.startsWith('OP') ? 'O' : name[0]);
const SUGAR = new Set(["C1'", "C2'", "C3'", "C4'", "C5'", "O4'", "O5'", "O3'"]);
const PHOS = new Set(['P', 'OP1', 'OP2']);

// the phosphorus (and its two oxygens) between O3' of one nucleotide and O5' of the next: the point at the bond lengths from both,
// as near as possible to where the rigid template has it
function phosphate(o3, o5, ref, nucA, nucB) {
  const rA = 1.607 * NM, rB = 1.593 * NM;
  let d = dist(o3, o5), u = scl(sub(o5, o3), 1 / d);
  const a = (rA * rA - rB * rB + d * d) / (2 * d), h2 = rA * rA - a * a, h = h2 > 0 ? Math.sqrt(h2) : 0;
  const c = add(o3, scl(u, a)), w0 = sub(ref, c), w = unit(sub(w0, scl(u, dot(w0, u))));
  const P = add(c, scl(w, h));
  const u3 = unit(sub(o3, P)), u5 = unit(sub(o5, P)), bis = unit(scl(add(u3, u5), -1)), nrm = unit(cross(u3, u5));
  const c60 = Math.cos(60 * D2R), s60 = Math.sin(60 * D2R), r = 1.48 * NM;
  void nucA; void nucB;
  return { P, OP1: add(P, scl(add(scl(bis, c60), scl(nrm, s60)), r)), OP2: add(P, scl(add(scl(bis, c60), scl(nrm, -s60)), r)) };
}

// ---------- the model ----------
// opts: n (base pairs), seq (strand 1, 5' to 3'; default seeded random), seed, s0 (arc length of the first pair, nm), twist (degrees per base pair,
// default 360 / 10.5), rise (nm, default 0.34), phase (degrees: the turn of the first pair), up (a vector that fixes the first frame's normal)
export function dnaAlong(path, opts = {}) {
  const rise = opts.rise ?? PARAMS.rise, twist = opts.twist ?? TWIST, phase = opts.phase ?? 0, s0 = opts.s0 ?? 0;
  const seq = opts.seq ?? randomSequence(opts.n ?? 20, opts.seed ?? 'dna');
  const n = seq.length;
  const steps = opts.steps || null;   // (opts.templates: optional, per pair { rise, twist } of the nucleotide template, default the step that leaves the pair)
     // optional: per-step { rise (nm), twist (degrees) }, n - 1 of them (default: the same rise and twist everywhere)
  if (steps && steps.length !== n - 1) throw new Error('dnaAlong: steps needs n - 1 entries');
  const frames = transportFrames(path, n, rise, s0, twist, phase, opts.up, steps);
  const model = { n, seq, comp: [...seq].map(b => COMPLEMENT[b]).join(''), frames, rise, twist, steps, path, params: { rise, twist, bpPerTurn: 360 / twist } };
  // the nucleotide template of a pair: the step that leaves it (the last pair takes the one before)
  model.template = (base, pair) => { const st = opts.templates ? opts.templates[pair] : steps ? steps[Math.min(pair, n - 2)] : null; return nucleotide(base, st ? st.twist : twist, (st ? st.rise : rise) / NM); };
  let atomsMemo = null, cartoonMemo = null, tubeMemo = null;
  model.atoms = () => atomsMemo ||= buildAtoms(model);
  model.cartoon = () => cartoonMemo ||= buildCartoon(model);
  model.tube = () => tubeMemo ||= buildTube(model);
  return model;
}

// ---------- LOD atoms ----------
// atoms: [{ i, el, name, res, strand (0 | 1), pair, base, part ('base' | 'sugar' | 'phosphate'), p: [x, y, z] nm, r (van der Waals nm) }]
// residues: [{ id, strand, pair, base, atom: { name -> atom index } }]; strand 0 runs 5' to 3' along +z (pair 0 up), strand 1 the other way (pair n-1 down to 0).
// bonds: [[i, j]] covalent, from the geometry; hbonds: [{ pair, a, b, donor: atom index, acceptor: atom index, length }]
function buildAtoms(m) {
  const atoms = [], residues = [], bonds = [], hbonds = [];
  const resOf = (strand, pair) => residues[strand * m.n + pair];
  const world = new Map();   // `${strand}:${pair}` -> { name -> [x,y,z] } before the phosphates are fixed
  for (let strand = 0; strand < 2; strand++) {
    for (let pair = 0; pair < m.n; pair++) {
      const base = strand === 0 ? m.seq[pair] : m.comp[pair], nuc = m.template(base, pair), f = m.frames[pair], pos = {};
      for (const [name, p] of Object.entries(nuc.atoms)) {
        if (PHOS.has(name)) continue;
        pos[name] = at(f, strand === 0 ? p : flipX(p));
      }
      world.set(`${strand}:${pair}`, pos);
      residues.push({ id: `${strand ? 'B' : 'A'}${pair + 1}${base}`, strand, pair, base, atom: {} });
    }
  }
  // phosphates: strand 0 links nucleotide i (its O3') to i+1 (its O5'); strand 1 links nucleotide i to i-1
  const phos = new Map();
  for (let strand = 0; strand < 2; strand++) {
    for (let pair = 0; pair < m.n; pair++) {
      const nb = strand === 0 ? pair + 1 : pair - 1;
      if (nb < 0 || nb >= m.n) continue;
      const base = strand === 0 ? m.seq[pair] : m.comp[pair], nuc = m.template(base, pair), f = m.frames[pair];
      const refP = at(f, strand === 0 ? nuc.atoms.P : flipX(nuc.atoms.P));
      phos.set(`${strand}:${pair}`, phosphate(world.get(`${strand}:${pair}`)["O3'"], world.get(`${strand}:${nb}`)["O5'"], refP));
    }
  }
  const push = (strand, pair, name, p) => {
    const res = resOf(strand, pair), el = elOf(name), part = PHOS.has(name) ? 'phosphate' : SUGAR.has(name) ? 'sugar' : 'base';
    const a = { i: atoms.length, el, name, res: strand * m.n + pair, strand, pair, base: res.base, part, p, r: VDW[el] };
    atoms.push(a); res.atom[name] = a.i;
    return a;
  };
  for (let strand = 0; strand < 2; strand++) for (let pair = 0; pair < m.n; pair++) {
    const pos = world.get(`${strand}:${pair}`);
    for (const [name, p] of Object.entries(pos)) push(strand, pair, name, p);
    const ph = phos.get(`${strand}:${pair}`);
    if (ph) for (const name of ['P', 'OP1', 'OP2']) push(strand, pair, name, ph[name]);
  }
  // covalent bonds by distance (within one nucleotide, and the two bonds of each phosphate), not across a hydrogen bond or a stack
  const cell = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, CS = 0.2;
  for (const a of atoms) { const k = key(Math.floor(a.p[0] / CS), Math.floor(a.p[1] / CS), Math.floor(a.p[2] / CS)); (cell.get(k) || cell.set(k, []).get(k)).push(a); }
  for (const a of atoms) {
    const cx = Math.floor(a.p[0] / CS), cy = Math.floor(a.p[1] / CS), cz = Math.floor(a.p[2] / CS);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const b of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) {
      if (b.i <= a.i) continue;
      const cut = (COV[a.el] + COV[b.el]) * 1.18 * NM;
      if (dist(a.p, b.p) > cut) continue;
      const sameRes = a.res === b.res, phosLink = (a.part === 'phosphate') !== (b.part === 'phosphate') && (a.name === 'P' || b.name === 'P');
      if (sameRes || phosLink) bonds.push([a.i, b.i]);
    }
  }
  // Watson-Crick hydrogen bonds
  for (let pair = 0; pair < m.n; pair++) {
    const r1 = resOf(0, pair), r2 = resOf(1, pair);
    for (const hb of hbondPairs(r1.base)) {
      const i1 = r1.atom[hb.a], i2 = r2.atom[hb.b];
      hbonds.push({ pair, a: i1, b: i2, donor: hb.donor === 1 ? i1 : i2, acceptor: hb.donor === 1 ? i2 : i1, length: dist(atoms[i1].p, atoms[i2].p) });
    }
  }
  return { atoms, residues, bonds, hbonds };
}

// ---------- LOD cartoon ----------
// strands: per strand the backbone trace, alternating C4' and P (P only where the phosphate exists), in 5' to 3' order;
// slabs: one per base (two per pair), a box in the pair frame: centre c, axes x y z, half sizes hx hy hz (nm), base letter, strand
function buildCartoon(m) {
  const { atoms, residues } = m.atoms();
  const strands = [0, 1].map(strand => {
    const pts = [], order = [...Array(m.n).keys()];
    if (strand === 1) order.reverse();   // strand 1 runs 5' to 3' from the top pair down
    for (const pair of order) {
      const r = residues[strand * m.n + pair];
      pts.push(atoms[r.atom["C4'"]].p);
      if (r.atom.P !== undefined) pts.push(atoms[r.atom.P].p);
    }
    return { strand, points: pts };
  });
  const slabs = [];
  for (let pair = 0; pair < m.n; pair++) for (let strand = 0; strand < 2; strand++) {
    const base = strand === 0 ? m.seq[pair] : m.comp[pair], nuc = m.template(base, pair), f = m.frames[pair];
    let lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (const [name, p] of Object.entries(nuc.atoms)) {
      if (PHOS.has(name) || SUGAR.has(name)) continue;
      lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
    }
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, sg = strand === 0 ? 1 : -1;
    const c = at(f, [cx, sg * cy, 0]);
    slabs.push({ pair, strand, base, c, x: f.x, y: strand === 0 ? f.y : scl(f.y, -1), z: strand === 0 ? f.z : scl(f.z, -1), hx: ((hi[0] - lo[0]) / 2) * NM, hy: ((hi[1] - lo[1]) / 2) * NM, hz: 0.17 });
  }
  return { strands, slabs };
}

// ---------- LOD tube ----------
// one sample per base pair: the axis point c, the path direction t, and the groove phase: `minor` and `major` are unit vectors from the axis to the
// centre of the minor and the major groove at that pair (in the pair frame the minor groove lies along -x, the major along +x, by the pair's two-fold symmetry)
function buildTube(m) {
  return { radius: TUBE_RADIUS, samples: m.frames.map((f, i) => ({ i, c: f.o, t: f.z, minor: scl(f.x, -1), major: f.x, s: f.s })) };
}

// ---------- measurements (used by the tests and the level) ----------
// the minor and the major groove width in nm (El Hassan & Calladine style: the shortest phosphorus-phosphorus distance across the groove minus 0.58 nm,
// the van der Waals diameter of two phosphate groups), averaged over the middle of the helix
export function grooveWidths(m) {
  const { atoms, residues } = m.atoms(), P = (s, i) => { const r = residues[s * m.n + i]; return r.atom.P === undefined ? null : atoms[r.atom.P].p; };
  const minor = [], major = [];
  for (let i = 8; i < m.n - 12; i++) {
    const p = P(0, i); if (!p) continue;
    let mn = 1e9, mj = 1e9;
    for (let k = -4; k <= 9; k++) { const q = P(1, i + k); if (!q) continue; const d = dist(p, q); if (k >= -3 && k <= 0) mn = Math.min(mn, d); if (k >= 3 && k <= 8) mj = Math.min(mj, d); }
    minor.push(mn - 0.58); major.push(mj - 0.58);
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  return { minor: mean(minor), major: mean(major) };
}
export { distA as distAngstrom };
