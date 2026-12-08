// Level "DNA" (B-DNA atom by atom, at true size) as a level package: this file runs the generators once, in Node, and returns the scene as
// buffers (levels/bake.js encodes them). The browser never runs this code; levels/dna/runtime.js builds the three.js objects and animates them.
//
// 1 unit = 0.1 nm (one angstrom): atom positions are the kit's (kit/dna.js, in nm) times 10, and nothing else makes geometry: the spheres
// are the atoms of kit/dna.js at their van der Waals radii, the sticks its covalent bonds, the dashes its Watson-Crick hydrogen bonds.
// (0.1 nm per unit is fine enough: a hydrogen bond is 2.9 units long, the thinnest stick 0.7.)
//
// What is drawn, and what is a stand-in (said in the part cards):
//  - the atoms of 44 base pairs: heavy atoms only (no hydrogens), at van der Waals radii (Bondi 1964), coloured by part (backbone of each strand,
//    and each of the four bases), shaded within a part by element and by ambient occlusion baked here (a sky of 40 rays per atom, against the
//    neighbouring atoms);
//  - the sequence is made up (seeded) except the middle 12 base pairs, which spell the first B-DNA crystal structure's (Drew et al. 1981);
//  - hydrogen bonds as thin dashes between donor and acceptor: a stand-in, the real bond is a shared pull of a hydrogen, not a rod;
//  - a faint shell of water molecules (oxygen atoms only) and sodium ions at random places that do not overlap the DNA: a stand-in, not a
//    simulation (the real hydration is ordered in the grooves and the real ions are mobile);
//  - the slow motion is a smooth wobble of a few tenths of an angstrom, a stand-in for thermal motion, slowed about ten billion times.
import { dnaAlong, straightPath, randomSequence, grooveWidths, VDW, NM, TWIST, PARAMS, BASE_NAMES, dist } from '../../kit/dna.js';
import { createRng } from '../../rng.js';
import { DNA_COLORS, occlusion, shade } from '../../kit/atomStyle.js';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { AT as NUC_AT } from '../nucleosome/anchor.js';
import { sourceRefs } from '../refs.js';
import { DNA_ANCHOR, UNITS_PER_NM } from './anchor.js';
import { N_PAIRS, CENTRE_PAIR, DODECAMER, sequence } from './piece.js';

const U = UNITS_PER_NM;
const DURATION = 38;
const STEPS = { helix: [0, 10], pairs: [10, 21], grooves: [21, 30], length: [30, 38] };
const BALL = 0.3;                      // atom radius scale in the ball-and-stick step (of the van der Waals radius)
const DASHES = 5;                      // dashes per hydrogen bond
const AMP = 0.25;                      // units: the thermal wobble
const WAVE = 50;                       // units: its wavelength (5 nm)
export const EXT_PAIRS = 36;               // base pairs of faded continuation drawn beyond each end (step 4: the DNA goes on)

// ---------- colours: muted, by part ----------
// groups: 0 and 1 the backbone (sugar + phosphate) of strand 1 and strand 2, one family of terracotta; 2..5 the four bases
export const GROUPS = ['strand1', 'strand2', 'adenine', 'thymine', 'guanine', 'cytosine'];
const hex = c => '#' + c.toString(16).padStart(6, '0');
export const COLORS = DNA_COLORS;   // shared with the nucleosome level (kit/atomStyle.js)
// element shading within a part (a factor on the part's colour)

// ---------- small vector helpers ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
const r6 = x => Math.round(x * 1e6) / 1e6;

// ---------- the DNA ----------
export function model() {
  const A = DNA_ANCHOR, rise = PARAMS.rise;
  // a straight path through the anchor: pair CENTRE_PAIR sits at the origin, and its helix is turned `phase` degrees
  const start = sub(A.origin, scl(A.axis, CENTRE_PAIR * rise));
  const path = straightPath(1e3, start, A.axis);
  return dnaAlong(path, { seq: sequence(), phase: A.phase - CENTRE_PAIR * TWIST, up: A.up });
}
// the straight helix of the core and EXT_PAIRS more on each side: the same path, frames and phase, so the core's atoms are the core's own; the extra
// pairs' sequence is made up ('level-dna-ext')
function longModel() {
  const A = DNA_ANCHOR, rise = PARAMS.rise, E = EXT_PAIRS;
  const start = sub(A.origin, scl(A.axis, (CENTRE_PAIR + E) * rise));
  const path = straightPath(1e3, start, A.axis);
  const seq = randomSequence(E, 'level-dna-ext-a') + sequence() + randomSequence(E, 'level-dna-ext-b');
  return dnaAlong(path, { seq, phase: A.phase - (CENTRE_PAIR + E) * TWIST, up: A.up });
}
const groupOf = a => (a.part === 'base' ? 2 + 'ATGC'.indexOf(a.base) : a.strand);

// ---------- water and ions: stand-ins that keep clear of the DNA ----------
function shell(atoms, axis, origin, dna) {
  const rng = createRng('dna-water'), A = atoms.map(a => scl(a.p, U)), R = atoms.map(a => a.r * U);
  const CS = 20, key = (x, y, z) => x + ',' + y + ',' + z, cell = new Map();
  A.forEach((p, i) => { const k = key(Math.floor(p[0] / CS), Math.floor(p[1] / CS), Math.floor(p[2] / CS)); (cell.get(k) || cell.set(k, []).get(k)).push(i); });
  const clear = (p, rad) => {
    const cx = Math.floor(p[0] / CS), cy = Math.floor(p[1] / CS), cz = Math.floor(p[2] / CS);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const j of cell.get(key(cx + dx, cy + dy, cz + dz)) || []) if (dist(p, A[j]) < R[j] + rad + 0.2) return false;
    return true;
  };
  // helix frame: u along the axis, two perpendicular unit vectors
  const e1 = unit(sub(DNA_ANCHOR.up, scl(axis, dot(DNA_ANCHOR.up, axis)))), e2 = [axis[1] * e1[2] - axis[2] * e1[1], axis[2] * e1[0] - axis[0] * e1[2], axis[0] * e1[1] - axis[1] * e1[0]];
  const half = (dna.n * dna.rise * U) / 2 - 8;
  const water = [], ions = [];
  for (let tries = 0; tries < 30000 && water.length < 420; tries++) {
    const u = rng.range(-half, half), r = Math.sqrt(rng.range(4 * 4, 21 * 21)), a = rng.range(0, Math.PI * 2);
    const p = add(add(origin, scl(axis, u)), add(scl(e1, r * Math.cos(a)), scl(e2, r * Math.sin(a))));
    if (!clear(p, 1.4) || water.some(w => dist(w, p) < 2.9)) continue;
    water.push(p);
  }
  // sodium next to the phosphates (a stand-in: the real ions move about and are not each tied to a phosphate)
  const ps = atoms.filter(a => a.name === 'P' && a.pair > 3 && a.pair < dna.n - 4);
  for (let tries = 0; tries < 2000 && ions.length < 40; tries++) {
    const a = rng.pick(ps), p0 = scl(a.p, U), rad = sub(p0, add(origin, scl(axis, dot(sub(p0, origin), axis))));
    const p = add(p0, add(scl(unit(rad), rng.range(3.2, 5.2)), scl(rng.unit(), 1.2)));
    if (!clear(p, 1.0) || ions.some(w => dist(w, p) < 4.5) || water.some(w => dist(w, p) < 2.6)) continue;
    ions.push(p);
  }
  // water that sits where an ion is would overlap it: dropped above (2.6 units); the shell stays faint, so no more is done
  return { water, ions };
}

// the continuation: the long model's atoms outside the core, plus the six phosphate atoms at the two seams that the core model does not have; coloured by
// the same rules, then faded towards the background with distance from the core
const FADE_TO = [0.9, 0.87, 0.82];
function extension() {
  const lm = longModel(), LD = lm.atoms(), E = EXT_PAIRS, lo = E, hi = E + N_PAIRS;
  const keep = LD.atoms.filter(a => a.pair < lo || a.pair >= hi || (a.part === 'phosphate' && ((a.pair === lo && a.strand === 1) || (a.pair === hi - 1 && a.strand === 0))));
  const pos = LD.atoms.map(a => scl(a.p, U)), rad = LD.atoms.map(a => a.r * U), occ = occlusion(pos, rad);
  const idx = new Map(keep.map((a, k) => [a.i, k]));
  const col = new Float32Array(keep.length * 3);
  keep.forEach((a, k) => {
    const g = groupOf(a), base = g < 2 ? (a.part === 'phosphate' ? COLORS['phosphate' + (g + 1)] : COLORS['sugar' + (g + 1)]) : COLORS['ATGC'[g - 2]];
    const d = a.pair < lo ? lo - a.pair : a.pair - hi + 1, f = Math.min(1, Math.max(0, (d - 2) / (E - 4))), w = 0.1 + 0.8 * f * f * (3 - 2 * f);
    const c = shade(base, a.el, occ[a.i]).map((v, j) => v * (1 - w) + FADE_TO[j] * w);
    col.set(c, k * 3);
  });
  const pairs = LD.bonds.filter(([i, j]) => idx.has(i) && idx.has(j)).map(([i, j]) => [idx.get(i), idx.get(j)]);
  return { pos: Float32Array.from(keep.flatMap(a => scl(a.p, U))), rad: Float32Array.from(keep.map(a => a.r * U)), col, ij: Float32Array.from(pairs.flat()), n: keep.length, nb: pairs.length, rise: lm.rise, pairsPer: E };
}

// ---------- the scene ----------
export function build() {
  const dna = model(), D = dna.atoms(), atoms = D.atoms;
  const pos = atoms.map(a => scl(a.p, U)), rad = atoms.map(a => a.r * U), occ = occlusion(pos, rad);
  const grp = atoms.map(groupOf);
  const colOf = (a, g) => {
    const base = g < 2 ? (a.part === 'phosphate' ? COLORS['phosphate' + (g + 1)] : COLORS['sugar' + (g + 1)]) : COLORS['ATGC'[g - 2]];
    return shade(base, a.el, occ[a.i]);
  };
  const apos = new Float32Array(atoms.length * 3), arad = new Float32Array(atoms.length), acol = new Float32Array(atoms.length * 3), agrp = new Float32Array(atoms.length);
  atoms.forEach((a, i) => { apos.set(pos[i], i * 3); arad[i] = rad[i]; acol.set(colOf(a, grp[i]), i * 3); agrp[i] = grp[i]; });
  // bonds: a bond between a base atom and a backbone atom (the glycosidic bond) belongs to the backbone
  const bonds = D.bonds.map(([i, j]) => {
    const gi = grp[i], gj = grp[j];
    return [i, j, gi === gj ? gi : Math.min(gi, gj)];
  });
  const bij = new Float32Array(bonds.length * 3);
  bonds.forEach((b, k) => bij.set(b, k * 3));
  // bond colour: the mean of the two atoms' colours
  const bcol = new Float32Array(bonds.length * 3);
  bonds.forEach(([i, j], k) => { for (let c = 0; c < 3; c++) bcol[k * 3 + c] = (acol[i * 3 + c] + acol[j * 3 + c]) / 2 * 0.92; });
  const hb = new Float32Array(D.hbonds.length * 2);
  D.hbonds.forEach((h, k) => { hb[k * 2] = h.donor; hb[k * 2 + 1] = h.acceptor; });
  const ext = extension();
  const { water, ions } = shell(atoms, DNA_ANCHOR.axis, DNA_ANCHOR.origin, dna);
  const flat = l => Float32Array.from(l.flat());
  const arrays = [
    { name: 'atoms:pos', data: apos, itemSize: 3 }, { name: 'atoms:r', data: arad, itemSize: 1 }, { name: 'atoms:col', data: acol, itemSize: 3 }, { name: 'atoms:grp', data: agrp, itemSize: 1 },
    { name: 'bonds:ijg', data: bij, itemSize: 3 }, { name: 'bonds:col', data: bcol, itemSize: 3 }, { name: 'hbonds:da', data: hb, itemSize: 2 },
    { name: 'ext:pos', data: ext.pos, itemSize: 3 }, { name: 'ext:r', data: ext.rad, itemSize: 1 }, { name: 'ext:col', data: ext.col, itemSize: 3 }, { name: 'ext:ij', data: ext.ij, itemSize: 2 },
    { name: 'water:pos', data: flat(water), itemSize: 3 }, { name: 'ions:pos', data: flat(ions), itemSize: 3 },
  ];
  // measurements of what is drawn (tests and the text read them)
  const P = atoms.filter(a => a.name === 'P' && a.pair > 4 && a.pair < dna.n - 5);
  const axisDist = p => { const q = sub(p, DNA_ANCHOR.origin); return len(sub(q, scl(DNA_ANCHOR.axis, dot(q, DNA_ANCHOR.axis)))); };
  const gw = grooveWidths(dna);
  const mid = k => scl(dna.frames[k].o, U);
  const frame = k => dna.frames[k];
  const extra = {
    colors: Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, v])), groups: GROUPS, ball: BALL, dashes: DASHES, amp: AMP, wave: WAVE, duration: DURATION,
    steps: STEPS,
    n: dna.n, seq: dna.seq, rise: dna.rise, twist: dna.twist, bpPerTurn: PARAMS.bpPerTurn,
    counts: { atoms: atoms.length, bonds: bonds.length, hbonds: D.hbonds.length, water: water.length, ions: ions.length, at: dna.seq.split('').filter(b => 'AT'.includes(b)).length, gc: dna.seq.split('').filter(b => 'GC'.includes(b)).length },
    sizes: { pRadius: r6(P.reduce((s, a) => s + axisDist(scl(a.p, U)), 0) / P.length / U), groove: { minor: r6(gw.minor), major: r6(gw.major) }, lengthNm: r6(dna.n * dna.rise), turnNm: r6(PARAMS.bpPerTurn * dna.rise), diameterNm: 2.0 },
    anchor: { origin: DNA_ANCHOR.origin, axis: DNA_ANCHOR.axis.map(r6), phase: DNA_ANCHOR.phase, centre: CENTRE_PAIR, dodecamer: DODECAMER, unitsPerNm: U },
    ext: { atoms: ext.n, bonds: ext.nb, pairs: EXT_PAIRS },
    atomsPerGroup: GROUPS.map((_, g) => grp.filter(x => x === g).length),
  };
  // the groove floors: the base atom that lies furthest into the major groove (largest x in its pair frame) at the pair whose major groove opens most
  // towards the camera, and the one furthest into the minor groove (smallest x) where the minor groove opens most towards it
  const cam = viewDirs().grooves;
  const edge = (sign) => {
    let best = null;
    for (let i = CENTRE_PAIR - 5; i <= CENTRE_PAIR + 5; i++) {
      const f = frame(i), open = sign * dot(f.x, cam);
      for (const a of atoms) {
        if (a.pair !== i || a.part !== 'base') continue;
        const d = sign * dot(sub(a.p, f.o), f.x), score = open * 2 + d;
        if (!best || score > best.score) best = { score, a, pair: i };
      }
    }
    return { at: scl(best.a.p, U).map(r6), part: { A: 'adenine', T: 'thymine', G: 'guanine', C: 'cytosine' }[best.a.base], atom: best.a.name, pair: best.pair };
  };
  const majorEdge = edge(1), minorEdge = edge(-1);
  const spots = {
    major: majorEdge, minor: minorEdge,
    centre: mid(CENTRE_PAIR).map(r6),
    pairs: add(scl(add(mid(19), mid(20)), 0.5), [0, 0, 0]).map(r6),
    grooves: add(mid(CENTRE_PAIR - 3), scl(frame(CENTRE_PAIR - 3).x, 4)).map(r6),
    whole: mid(CENTRE_PAIR).map(r6),
  };
  extra.grooveAtoms = { major: { atom: majorEdge.atom, pair: majorEdge.pair, part: majorEdge.part }, minor: { atom: minorEdge.atom, pair: minorEdge.pair, part: minorEdge.part } };
  return { dna, atoms, arrays, extra, spots, hbonds: D.hbonds, water, ions, frames: dna.frames };
}

// viewing directions (from the target to the camera) of the steps
const viewDirs = () => {
  const a = DNA_ANCHOR.axis;
  const side = unit([0, 0.1, 1]);
  const along = unit(add(scl(a, 0.62), [0, 0.1, 0.78]));   // looking mostly down the axis: the base pairs open like the stairs of a spiral
  return { side: side.map(r6), along: along.map(r6), grooves: unit([0.05, -0.28, 1]).map(r6) };
};

// ---------- the place descriptor ----------
function placeDescriptor(g) {
  const sp = g.spots, V = viewDirs(), S = STEPS;
  const spot = (at, r) => ({ at, r });
  const timeline = {
    duration: DURATION,
    title: 'DNA',
    steps: attachKnowledge('dna', [
      { id: 'helix', t0: S.helix[0], t1: S.helix[1], title: 'The double helix',
        text: 'DNA is two long strands wound round each other into a right-handed spiral, the double helix (Watson & Crick 1953). Each strand has a backbone of sugar (deoxyribose) and phosphate groups, drawn in two shades of terracotta, with a base (a flat ring) hanging off every sugar. The two strands run in opposite directions (antiparallel): one is read from its 5\' end to its 3\' end from left to right, the other from right to left. The helix is about 2 nm across and turns once every 10.5 base pairs, 3.6 nm. Atoms are drawn at their true size (hydrogens are left out).',
        highlight: ['strand1', 'strand2', 'adenine', 'thymine', 'guanine', 'cytosine'], focusOn: [spot(sp.centre, 13)], viewDir: V.side,
        labels: [
          { part: 'strand1', text: 'strand 1: sugar-phosphate backbone,\nread 5\' to 3\' towards the right', side: -1, up: 1 },
          { part: 'strand2', text: 'strand 2 runs the other way\n(antiparallel)', side: 1, up: -1 },
          { part: 'thymine', text: 'a base (here thymine): the flat ring\nthat carries the code', side: 1, up: 1 },
        ] },
      { id: 'pairs', t0: S.pairs[0], t1: S.pairs[1], title: 'Base pairs: A with T, G with C',
        text: 'The rungs of the ladder are pairs of bases, one from each strand. Adenine (A, blue) always pairs with thymine (T, gold) through two hydrogen bonds, and guanine (G, green) with cytosine (C, rose) through three, so each strand carries the same information as the other. Here the backbones are hidden and the atoms shrunk (ball and stick) to show the bonds, and the dashes are stand-ins for the hydrogen bonds (a shared pull of a hydrogen between a nitrogen or oxygen on each base, about 0.29 nm long, not a rod). The middle 12 pairs spell the first B-DNA crystal structure (Drew 1981); the rest of the sequence is made up.',
        highlight: ['adenine', 'thymine', 'guanine', 'cytosine', 'hbond'], focusOn: [spot(sp.pairs, 3.6)], viewDir: V.along,
        labels: [
          { part: 'hbond', text: 'hydrogen bonds (drawn as dashes):\ntwo in A-T, three in G-C', side: -1, up: 1 },
          { part: 'adenine', text: 'adenine', side: 1, up: 1 },
          { part: 'guanine', text: 'guanine', side: -1, up: -1 },
        ] },
      { id: 'grooves', t0: S.grooves[0], t1: S.grooves[1], title: 'Major and minor grooves',
        text: 'Because the two strands are not exactly opposite each other, the helix has two grooves winding round it: a wide major groove (about 1.2 nm) and a narrow minor groove (about 0.6 nm). The edges of the bases show on the floor of the grooves, and proteins read the DNA by feeling those edges without unwinding it; the major groove tells the four pairs apart best. The faint haze of water is left out here so that the groove floors show.',
        highlight: ['strand1', 'strand2', 'adenine', 'thymine', 'guanine', 'cytosine'], focusOn: [spot(sp.grooves, 7)], viewDir: V.grooves,
        labels: [
          { part: sp.major.part, at: sp.major.at, text: 'major groove: wide (about 1.2 nm),\nbase edges easy to tell apart', side: -1, up: 1 },
          { part: sp.minor.part, at: sp.minor.at, text: 'minor groove: narrow (about 0.6 nm)', side: 1, up: -1 },
        ] },
      { id: 'length', t0: S.length[0], t1: S.length[1], title: 'How much DNA',
        text: 'This piece is 44 base pairs, 15 nm long, and the DNA goes on in both directions (the faded continuation is a stand-in, drawn as more of the same straight helix with a made-up sequence). One set of human chromosomes holds about 3.05 billion base pairs (Nurk 2022), and a cell has two sets: about 6.3 billion pairs, some 2 m of DNA (Piovesan 2019), in a nucleus about 10 µm across. That is 130 million times longer than this piece, and it fits only because the helix is folded again and again: wound round histone proteins (nucleosomes), strung into chromatin and packed into chromosomes, in the levels above this one, in the cell nucleus of "Inside a neuron".',
        highlight: ['strand1', 'strand2', 'adenine', 'thymine', 'guanine', 'cytosine', 'continuation'], focusOn: [spot(sp.whole, 110)], viewDir: V.side,
        labels: [
          { part: 'strand1', text: 'these 44 base pairs: 15 nm', side: -1, up: 1 },
          { part: 'continuation', text: 'the DNA goes on in both directions\n(a short piece of a very long molecule;\nfaded: a stand-in)', side: 1, up: -1 },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  return {
    id: 'dna', name: 'DNA',
    // the child of the nucleosome level: anchored on its entry linker, whose 44 base pairs this level draws atom by atom (levels/dna/anchor.js: dnaAnchor(parentFrame))
    parent: 'nucleosome', anchor: anchorFor('nucleosome', 'dna', NUC_AT),
    text: 'B-DNA atom by atom at true size: 44 base pairs, 15 nm of double helix. Two antiparallel strands, a turn every 10.5 base pairs, adenine paired with thymine and guanine with cytosine, and the major and minor grooves where proteins read the bases. Hydrogens are left out, and the water and ions round it are only stand-ins.',
    what: 'a double helix lying across the view, built from space-filling atoms. Two terracotta backbones (sugar and phosphate) wind round each other; between them, the flat rings of the bases (blue adenine, gold thymine, green guanine, rose cytosine) are stacked like coins. A faint haze of pale blue dots (water) and violet dots (sodium ions) surrounds it.',
    legend: { title: 'Colours', items: [[hex(COLORS.phosphate1), 'strand 1 backbone (phosphate deeper, sugar paler)'], [hex(COLORS.phosphate2), 'strand 2 backbone'], [hex(COLORS.A), 'adenine (A)'], [hex(COLORS.T), 'thymine (T)'], [hex(COLORS.G), 'guanine (G)'], [hex(COLORS.C), 'cytosine (C)'], [hex(COLORS.hbond), 'hydrogen bonds (dashes, a stand-in)'], [hex(COLORS.water), 'water (oxygen only, a stand-in)'], [hex(COLORS.ion), 'sodium ions (a stand-in)']] },
    span: VIEWS.dna.span,
    camera: { ...VIEWS.dna.camera, minDist: 7, maxDist: 600 },
    nav: {
      // built extent from N_PAIRS (44) + 2*EXT_PAIRS (72) = 116 bp (~394 x 58 x 45 units = 39.4 x 5.8 x 4.5 nm) + water shell, z extended to 1.7x zoom-out
      bounds: { min: [-240, -58, -205], max: [240, 58, 205] },
    },
    fitWidth: 118,
    timeline,
  };
}

export function generate() {
  const g = build();
  const place = placeDescriptor({ spots: g.spots });
  const parts = [
    { id: 'strand1', objects: ['atoms:0', 'bonds:0'] },
    { id: 'strand2', objects: ['atoms:1', 'bonds:1'] },
    { id: 'adenine', objects: ['atoms:2', 'bonds:2'] },
    { id: 'thymine', objects: ['atoms:3', 'bonds:3'] },
    { id: 'guanine', objects: ['atoms:4', 'bonds:4'] },
    { id: 'cytosine', objects: ['atoms:5', 'bonds:5'] },
    { id: 'hbond', objects: ['hbond'] },
    { id: 'continuation', objects: ['ext:atoms', 'ext:bonds'] },
    { id: 'water', objects: ['water'] },
    { id: 'ions', objects: ['ions'] },
  ];
  return { place, meshes: [], textures: [], arrays: g.arrays, parts, extra: g.extra };
}

// (for the tests)
export { U, BALL, BASE_NAMES, NM, VDW, DODECAMER, sequence };
