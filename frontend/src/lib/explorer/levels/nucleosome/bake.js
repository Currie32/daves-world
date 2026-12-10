// Level "The nucleosome" (one histone octamer with 147 base pairs of DNA wound round it, at true size) as a level package: this file runs the
// generators once, in Node, and returns the scene as buffers (levels/bake.js encodes them). The browser never runs this code;
// levels/nucleosome/runtime.js builds the three.js objects and animates them.
//
// 1 unit = 0.1 nm (as the DNA level). Everything is kit/nucleosome.js's (our own geometry, see its header for where every number comes from and
// what is approximate), turned into the scene by levels/nucleosome/anchor.js. What is drawn, and what is a stand-in (said in the part cards):
//  - the DNA: every heavy atom of 147 wrapped pairs and 48 pairs of linker on each side, the DNA level's atoms (kit/dna.js), same colours;
//  - the histone octamer: every amino acid of the folded parts as a sphere on its C-alpha trace (alpha helices of 3.6 residues per turn), placed
//    approximately by us (the published structure was not used or copied);
//  - the tails: one possible shape of disordered chains, moving slowly (slowed, said in the text);
//  - the arginines: three small beads each, as deep in the minor groove as the DNA atoms allow (stand-ins);
//  - H1: a blob of 80 beads on the dyad (stand-in: its real shape and exact place are not drawn);
//  - the marks: a methyl or acetyl group as one small sphere next to a lysine (stand-in);
//  - breathing: the end of the exit side unwraps and rewraps; the poses are baked (the same dnaAlong with a blended path) and interpolated.
import * as THREE from 'three';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { sourceRefs } from '../refs.js';
import { DNA_COLORS, HISTONE_COLORS, occlusion, shade } from '../../kit/atomStyle.js';
import { GEOM, BEAD_R, TAIL_R, PEEL_PAIRS, SH_RISE, BREATH, breathingAt, TAIL_AMP, HISTONES, MARKS, H1_RESIDUES } from '../../kit/nucleosome.js';
import { NUC, AT, toScene, rotate, ROTATION, DISC_AXIS, DYAD_AXIS, REPEAT_BP, LINKER_BP, N_ENTRY, N_EXIT, A0, UNITS_PER_NM, fromChromatin } from './anchor.js';
import { getBaseChain as getChain, getChain as getFieldChain, PLUS1_AT } from '../chromatin/anchor.js';
import { MeshBuilder, wrapMesh, OWN_DNA } from '../chromatin/bake.js';
import { makeTemplate, variation, copyPose, crowding } from '../../kit/template.js';
import { N_PAIRS } from '../dna/piece.js';

const U = UNITS_PER_NM;
const DURATION = 44;
const STEPS = { octamer: [0, 11], wrap: [11, 23], tails: [23, 34], breath: [34, 44] };
const BOUNDS_RADIUS = 640;             // units: nav.bounds (a sphere round the +1 nucleosome); every chain nucleosome inside it is drawn
const CROWD_SPACING = 25;              // nm: kit/template.js crowding: the chain here is open (the 8 nearest copies are about 25 to 40 nm away), so the shade spans 0.78 to 1
const NB_OCC = 0.35, LINK_SHADE = 0.92;  // ambient occlusion assumed for a neighbour's beads (the +1's are computed); shade of the linker tubes
const PLUS1_AT_NM = PLUS1_AT;
const POSES = 9;                       // baked breathing poses (0 = wrapped, 8 = peeled)
const hex = c => '#' + c.toString(16).padStart(6, '0');
const r6 = x => Math.round(x * 1e6) / 1e6;

// ---------- colours: the DNA's, and muted natural ones for the histones ----------
export const COLORS = {
  ...DNA_COLORS,
  ...HISTONE_COLORS,
  arginine: 0xb3262e, methyl: 0x2f3d8f, acetyl: 0xeab23c,
};
const HNAMES = ['H3', 'H4', 'H2A', 'H2B'];
const lighten = (c, w) => { const b = [(c >> 16 & 255), (c >> 8 & 255), (c & 255)].map(v => Math.round(v + (255 - v) * w)); return b[0] << 16 | b[1] << 8 | b[2]; };

// ---------- small helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = a => scl(a, 1 / (Math.hypot(...a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const regionOf = a => (a.pair < NUC.index.entry[1] ? 0 : a.pair < NUC.index.core[1] ? 1 : 2);   // 0 entry linker, 1 wrapped DNA, 2 exit linker
const groupOf = a => (a.part === 'base' ? 2 + 'ATGC'.indexOf(a.base) : a.strand);


// ---------- the whole chain as tables, for the tile generator (levels/nucleosome/tileGen.js reads them back) ----------
// chain:pose   13 floats a nucleosome, row = the chain's nucleosome id: rot (9: the pose relative to the +1 nucleosome's, as nb:rot), t (3: this level's units), crowding shade
// chain:link   4 floats a link, row = its index in the chain's links: from + 1, to + 1 (0 = a free end), number of path points, number of corners (the corners follow in link order; no
//              running offset is stored: the package keeps 16 bits of a float, exact only up to 65535)
// chain:corner 4 floats: the point's index in its link, then x, y, z (this level's units). A link's path is straight pieces (the DNA between two wrapped parts) and a few bends, so
//              only the points where a piece ends are kept (the greedy cut below); the tile generator puts the other points back on the straight line, evenly by index.
const LINK_TOL = 0.01;                 // units (0.001 nm): how far a put-back point may lie from its true place
export function chainTable(chain, marks) {
  const N = chain.nucleosomes, n = N.length, poses = new Float32Array(n * 12);
  N.forEach((q, i) => { if (q.id !== i) throw new Error('chain ids are not their positions'); poses.set(copyPose([...q.R, ...q.t], variation('nucleosome', q.id, marks).seed), i * 12); });
  const shade = crowding(poses, { spacing: CROWD_SPACING });
  const RT = i => ROTATION[(i % 3) * 3 + Math.floor(i / 3)];                // ROTATION transposed, row-major
  const pose = new Float32Array(n * 13);
  for (let k = 0; k < n; k++) {
    const Rk = poses.subarray(k * 12, k * 12 + 9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) pose[k * 13 + r * 3 + c] = Rk[r * 3] * RT(c) + Rk[r * 3 + 1] * RT(3 + c) + Rk[r * 3 + 2] * RT(6 + c);
    pose.set(fromChromatin([poses[k * 12 + 9], poses[k * 12 + 10], poses[k * 12 + 11]]), k * 13 + 9);
    pose[k * 13 + 12] = shade[k];
  }
  const link = new Float32Array(chain.links.length * 4), corner = [];
  chain.links.forEach((L, li) => {
    const P = L.pts.map(fromChromatin), idx = P.length ? [0] : [];
    for (let i = 0; i < P.length - 1;) {
      let j = i + 1;
      for (; j + 1 < P.length; j++) {
        let ok = true;
        for (let k = i + 1; k <= j && ok; k++) {
          const t = (k - i) / (j + 1 - i);
          for (let c = 0; c < 3; c++) if (Math.abs(P[i][c] + (P[j + 1][c] - P[i][c]) * t - P[k][c]) > LINK_TOL) { ok = false; break; }
        }
        if (!ok) break;
      }
      idx.push(j); i = j;
    }
    link.set([L.from === null ? 0 : L.from + 1, L.to === null ? 0 : L.to + 1, P.length, idx.length], li * 4);
    for (const i of idx) corner.push(i, ...P[i]);
  });
  return { pose, link, corner: Float32Array.from(corner) };
}

// ---------- the scene ----------
export function build() {
  const D = NUC.dna.atoms(), atoms = D.atoms, oct = NUC.octamer(), tails = NUC.tails(), arg = NUC.arginines(), marks = NUC.marks(), h1 = NUC.h1();
  // all spheres, in scene units, for the ambient occlusion
  const P = [], R = [], base = [], el = [], tag = [];
  const put = (p, r, c, e, t) => { P.push(p); R.push(r); base.push(c); el.push(e); tag.push(t); return P.length - 1; };
  const dnaIdx = atoms.map(a => {
    const g = groupOf(a), c = g < 2 ? (a.part === 'phosphate' ? COLORS['phosphate' + (g + 1)] : COLORS['sugar' + (g + 1)]) : COLORS['ATGC'[g - 2]];
    return put(toScene(a.p), a.r * U, c, a.el, 'dna');
  });
  const beadIdx = oct.beads.map(b => put(toScene(b.p), BEAD_R * U, COLORS[b.h], 'C', 'bead'));
  const tailBeads = [];
  for (const t of tails) for (const b of t.beads) { b.global = tailBeads.length; tailBeads.push({ t, b, i: put(toScene(b.p), TAIL_R * U, lighten(COLORS[t.h], 0.28), 'C', 'tail') }); }
  const argIdx = [];
  for (const a of arg) for (const b of a.beads) argIdx.push(put(toScene(b.p), b.r * U, COLORS.arginine, 'N', 'arg'));
  const h1Idx = h1.beads.map(b => put(toScene(b.p), b.r * U, COLORS.H1, 'C', 'h1'));
  const markIdx = marks.map(m => put(toScene(m.p), m.r * U, COLORS[m.kind], 'C', 'mark'));
  const occ = occlusion(P, R, { reach: 10 });
  const colOf = i => shade(base[i], el[i], occ[i]);

  // the DNA: three meshes (entry linker, wrapped part, exit linker) in the atoms' own order
  const regs = [[], [], []];
  atoms.forEach((a, i) => regs[regionOf(a)].push(i));
  const dnaArrays = [];
  const slot = new Map();      // atom index -> [region, index in its mesh]
  regs.forEach((list, r) => {
    const pos = new Float32Array(list.length * 3), rad = new Float32Array(list.length), col = new Float32Array(list.length * 3);
    list.forEach((ai, k) => { slot.set(ai, [r, k]); pos.set(P[dnaIdx[ai]], k * 3); rad[k] = R[dnaIdx[ai]]; col.set(colOf(dnaIdx[ai]), k * 3); });
    const nm = ['entry', 'core', 'exit'][r];
    dnaArrays.push({ name: `dna:${nm}:pos`, data: pos, itemSize: 3 }, { name: `dna:${nm}:r`, data: rad, itemSize: 1 }, { name: `dna:${nm}:col`, data: col, itemSize: 3 });
  });
  // breathing poses of the atoms that move
  const poses = Array.from({ length: POSES }, (_, k) => NUC.breathing(k / (POSES - 1)).atoms().atoms);
  const moving = [];
  atoms.forEach((a, i) => { let m = 0; for (let k = 1; k < POSES; k++) m = Math.max(m, Math.hypot(...sub(poses[k][i].p, a.p))); if (m > 1e-4) moving.push(i); });
  const bref = new Float32Array(moving.length * 2), bpos = new Float32Array(POSES * moving.length * 3);
  moving.forEach((ai, j) => { bref.set(slot.get(ai), j * 2); for (let k = 0; k < POSES; k++) bpos.set(toScene(poses[k][ai].p), (k * moving.length + j) * 3); });

  // the histones' folded beads, one mesh per histone
  const hist = HNAMES.map(h => oct.beads.map((b, i) => [b, i]).filter(([b]) => b.h === h));
  const histArrays = [];
  hist.forEach((list, hi) => {
    const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3);
    list.forEach(([, bi], k) => { pos.set(P[beadIdx[bi]], k * 3); col.set(colOf(beadIdx[bi]), k * 3); });
    histArrays.push({ name: `hist:${HNAMES[hi]}:pos`, data: pos, itemSize: 3 }, { name: `hist:${HNAMES[hi]}:col`, data: col, itemSize: 3 });
  });
  // tails
  const tpos = new Float32Array(tailBeads.length * 3), tcol = new Float32Array(tailBeads.length * 3), tf = new Float32Array(tailBeads.length), tph = new Float32Array(tailBeads.length);
  tailBeads.forEach(({ t, b, i }, k) => {
    tpos.set(P[i], k * 3); tcol.set(colOf(i), k * 3);
    tf[k] = Math.pow(b.k / t.residues, 1.3) * TAIL_AMP * U;
    tph[k] = (t.copy * 3 + (t.h.charCodeAt(1) % 7)) * 1.3 + k * 0.37 + b.k * 0.21;
  });
  // marks follow their tail bead
  const mref = new Float32Array(marks.length), moff = new Float32Array(marks.length * 3), mrad = new Float32Array(marks.length), mcol = new Float32Array(marks.length * 3);
  marks.forEach((m, k) => { mref[k] = m.bead.global; moff.set(sub(P[markIdx[k]], tpos.subarray(m.bead.global * 3, m.bead.global * 3 + 3)), k * 3); mrad[k] = R[markIdx[k]]; mcol.set(colOf(markIdx[k]), k * 3); });
  const apos = new Float32Array(argIdx.length * 3), arad = new Float32Array(argIdx.length), acol = new Float32Array(argIdx.length * 3);
  argIdx.forEach((i, k) => { apos.set(P[i], k * 3); arad[k] = R[i]; acol.set(colOf(i), k * 3); });
  const hpos = new Float32Array(h1Idx.length * 3), hcol = new Float32Array(h1Idx.length * 3);
  h1Idx.forEach((i, k) => { hpos.set(P[i], k * 3); hcol.set(colOf(i), k * 3); });

  const arrays = [
    ...dnaArrays, ...histArrays,
    { name: 'tails:pos', data: tpos, itemSize: 3 }, { name: 'tails:col', data: tcol, itemSize: 3 }, { name: 'tails:f', data: tf, itemSize: 1 }, { name: 'tails:ph', data: tph, itemSize: 1 },
    { name: 'marks:ref', data: mref, itemSize: 1 }, { name: 'marks:off', data: moff, itemSize: 3 }, { name: 'marks:r', data: mrad, itemSize: 1 }, { name: 'marks:col', data: mcol, itemSize: 3 },
    { name: 'arg:pos', data: apos, itemSize: 3 }, { name: 'arg:r', data: arad, itemSize: 1 }, { name: 'arg:col', data: acol, itemSize: 3 },
    { name: 'h1:pos', data: hpos, itemSize: 3 }, { name: 'h1:col', data: hcol, itemSize: 3 },
    { name: 'breath:ref', data: bref, itemSize: 2 }, { name: 'breath:pos', data: bpos, itemSize: 3 },
  ];
  // ----- the parent's chain round this nucleosome (step 2a): every nucleosome of the first chain inside nav.bounds is a real copy of this nucleosome's octamer, in a
  // coarse form (one sphere per amino acid of the folded parts, plus the wrapped DNA as a 2 nm tube at the true superhelix, kit/chromatin.js wrapPoints); the DNA between
  // them is the chain's own linker path. Only poses and shades are stored (9 + 3 + 1 floats a copy): the beads of a copy are the +1 nucleosome's own beads
  // (hist:*), turned by the copy's pose relative to the +1 nucleosome's. Step 2b2 (atom detail near the camera, runtime.js): `extra.chain.ids` names each copy (the
  // chain's nucleosome id, also the instance id of its variation), `nb:rot` / `nb:t` are its pose, and the template is the +1 nucleosome's own atoms. -----
  const chain = getChain(), plus1 = chain.nucleosomes[chain.ndr.plus1];
  const strand = chain.strands.find(st => st.includes(plus1.id)), nextNuc = chain.nucleosomes[strand[strand.indexOf(plus1.id) + 1]];
  const copies = chain.nucleosomes.filter(q => q.id !== plus1.id && Math.hypot(...fromChromatin(q.t)) <= BOUNDS_RADIUS);
  // the template: the octamer's beads in the nucleosome's natural frame (nm), in the order the runtime lays them out (hist:H3, H4, H2A, H2B)
  const tparts = hist.flatMap(list => list.map(([b]) => ({ p: b.p, r: BEAD_R, color: shade(COLORS[b.h], 'C', NB_OCC) })));
  const tmpl = makeTemplate({ id: 'nucleosome', parts: tparts, tails: 8, marks: MARKS.length });
  // the poses and crowding shades of the WHOLE chain (all of FIELD, the chromatin level's chain: tiles, step 2c1), one row each; the copies below are rows of it, so a nucleosome has one
  // shade whether it is drawn from the bake or from a tile (the crowding counts the +1 nucleosome and every nucleosome of FIELD, not only the 67 inside the bounds)
  const table = chainTable(getFieldChain(), MARKS.length);
  const nbRot = new Float32Array(copies.length * 9), nbT = new Float32Array(copies.length * 3), nbShade = new Float32Array(copies.length);
  copies.forEach((q, k) => { nbRot.set(table.pose.subarray(q.id * 13, q.id * 13 + 9), k * 9); nbT.set(table.pose.subarray(q.id * 13 + 9, q.id * 13 + 12), k * 3); nbShade[k] = table.pose[q.id * 13 + 12]; });
  arrays.push({ name: 'nb:col', data: Float32Array.from(tmpl.colors), itemSize: 3 }, { name: 'nb:rot', data: nbRot, itemSize: 9 }, { name: 'nb:t', data: nbT, itemSize: 3 }, { name: 'nb:shade', data: nbShade, itemSize: 1 },
    { name: 'chain:pose', data: table.pose, itemSize: 13 }, { name: 'chain:link', data: table.link, itemSize: 4 }, { name: 'chain:corner', data: table.corner, itemSize: 4 });
  // the wrapped DNA of one nucleosome as a tube in this scene's axes and units (the instances need no scaling)
  const w = wrapMesh(3, 10), wp = new Float32Array(w.position.length), wn = new Float32Array(w.normal.length);
  for (let i = 0; i < w.position.length; i += 3) { wp.set(toScene([w.position[i], w.position[i + 1], w.position[i + 2]]), i); wn.set(rotate([w.normal[i], w.normal[i + 1], w.normal[i + 2]]), i); }
  // the linkers: every stretch of the chain's links inside the bounds (not the +1 nucleosome's own, which are atoms), as 2 nm tubes of the DNA's mean colour
  // (step 2b2: a link between two copies also keeps its path points (nbl:pts, scene units) and where its tube sits in the index buffer, so that the runtime can
  // hide the tube and draw the link's atoms when both copies are in atom form)
  const nbLinks = new MeshBuilder(), dnaCol = OWN_DNA.map(v => v * LINK_SHADE);
  const copyAt = new Map(copies.map((q, k) => [q.id, k])), linkInfo = [], linkPts = [];
  for (const L of chain.links) {
    if (L.from === plus1.id || L.to === plus1.id) continue;
    const i0 = nbLinks.I.length;
    let run = [];
    const flush = () => { if (run.length > 1) nbLinks.tube(run, 10, 8, dnaCol, { caps: true }); run = []; };
    L.pts.forEach((p, i) => { const q = fromChromatin(p); if (Math.hypot(...q) > BOUNDS_RADIUS) flush(); else if (i % 3 === 0 || i === L.pts.length - 1) run.push(q); });
    flush();
    const a = copyAt.get(L.from), b = copyAt.get(L.to);
    if (a !== undefined && b !== undefined && L.pts.length > 4) {
      linkInfo.push({ a, b, off: linkPts.length / 3, n: L.pts.length, i0, i1: nbLinks.I.length });
      for (const p of L.pts) linkPts.push(...fromChromatin(p));
    }
  }
  arrays.push({ name: 'nbl:pts', data: Float32Array.from(linkPts), itemSize: 3 });
  const nextAt = fromChromatin(nextNuc.t);
  const nbMeshes = [{ name: 'nbwrap', position: wp, normal: wn, index: w.index }, nbLinks.mesh('nblinkers')];
  const sites = NUC.sites.map(s => ({ pair: s.pair, shl: s.shl, side: s.side, at: toScene(s.o).map(r6) }));
  const frame = k => NUC.dna.frames[k];
  const extra = {
    colors: { ...COLORS }, histones: HNAMES, scale: U, duration: DURATION, steps: STEPS, poses: POSES, breath: BREATH, tailAmp: TAIL_AMP * U, tailRadius: TAIL_R * U, beadRadius: BEAD_R * U,
    counts: {
      atoms: atoms.length, entry: regs[0].length, core: regs[1].length, exit: regs[2].length, moving: moving.length, beads: oct.beads.length, byHistone: oct.byHistone,
      tailBeads: tailBeads.length, tails: tails.length, marks: marks.length, arginines: arg.length, h1: h1.beads.length,
    },
    geom: { ...GEOM, shRise: r6(SH_RISE), twistOnOctamer: r6(NUC.twist), peelPairs: PEEL_PAIRS, entryPairs: N_ENTRY, exitPairs: N_EXIT, repeat: REPEAT_BP, linkerBp: LINKER_BP, a0: A0, dnaPairs: N_PAIRS },
    index: NUC.index, sites,
    anchor: { at: AT.map(r6), dyad: DYAD_AXIS.map(r6), disc: DISC_AXIS.map(r6) },
    marks: marks.map(m => ({ h: m.h, res: m.res, kind: m.kind, copy: m.copy })),
    h1Residues: H1_RESIDUES,
  };
  const spot = p => toScene(p).map(r6);
  const spots = {
    centre: [0, 0, 0],
    dyad: spot([GEOM.radius + 1.5, 0, 0]),
    entry: toScene(frame(Math.round(N_ENTRY / 2)).o).map(r6),
    exit: toScene(frame(NUC.index.exit[0] + Math.round(N_EXIT / 2)).o).map(r6),
    entryEnd: toScene(frame(Math.round(N_ENTRY * 0.15)).o).map(r6),
    next: nextAt.map(r6),
    exitEnd: toScene(frame(NUC.index.core[1] - 8).o).map(r6),
    wrapped: [0, 0, 0],
  };
  extra.chain = { neighbours: copies.length, reach: BOUNDS_RADIUS, plus1At: PLUS1_AT_NM, nextId: nextNuc.id, templateParts: tmpl.count, dnaTint: OWN_DNA.map(r6), ids: copies.map(q => q.id), links: linkInfo, base: { nucleosomes: chain.nucleosomes.length, links: chain.links.length }, field: { nucleosomes: table.pose.length / 13, links: table.link.length / 4, corners: table.corner.length / 4, plus1: plus1.id, tol: LINK_TOL } };
  return { atoms, arrays, extra, spots, sites, tails, marks, arg, nbMeshes };
}

// viewing directions (from the target to the camera) of the steps, in the particle's own axes: a (the disc's axis, towards the viewer), d (the dyad), e = a x d
const viewDirs = () => {
  const a = DISC_AXIS, d = DYAD_AXIS, e = cross(a, d), mixv = (x, y, z) => unit(add(add(scl(a, x), scl(d, y)), scl(e, z)));
  const dflt = unit(sub(VIEWS.nucleosome.camera.pos, VIEWS.nucleosome.camera.target));
  return { octamer: mixv(1, 0.35, 0.25).map(r6), wrap: mixv(0.5, 0.15, 0.85).map(r6), tails: mixv(0.75, 0.55, 0.3).map(r6), breath: dflt.map(r6) };
};

// ---------- the place descriptor ----------
function placeDescriptor(g) {
  const sp = g.spots, V = viewDirs(), S = STEPS;
  const spot = (at, r) => ({ at, r });
  const timeline = {
    duration: DURATION,
    title: 'The nucleosome',
    steps: attachKnowledge('nucleosome', [
      { id: 'octamer', t0: S.octamer[0], t1: S.octamer[1], title: 'Eight histones: the octamer',
        text: 'DNA is not left loose in the nucleus: it is wound round a core of eight histone proteins, the histone octamer, two each of H3, H4, H2A and H2B. H3 and H4 pair up and two such pairs make a tetramer in the middle; an H2A-H2B pair sits on each face (Arents 1991). Every histone has the same fold, three alpha-helices (the rods you see) joined by loops, and each partner clasps the other in a "handshake" (Arents & Moudrianakis 1995). The octamer is a disc about 6.5 nm across. Each amino acid is drawn as one sphere; the placement is our own and approximate (we did not copy the published structure), and the DNA is faded here.',
        highlight: ['h3', 'h4', 'h2a', 'h2b'], focusOn: [spot(sp.centre, 27)], viewDir: V.octamer,
        labels: [
          { part: 'h3', text: 'H3 (two copies)', side: -1, up: 1 },
          { part: 'h4', text: 'H4 (two copies)', side: 1, up: 1 },
          { part: 'h2a', text: 'H2A (two copies)', side: -1, up: -1 },
          { part: 'h2b', text: 'H2B (two copies)', side: 1, up: -1 },
        ] },
      { id: 'wrap', t0: S.wrap[0], t1: S.wrap[1], title: 'The DNA wraps 1.65 turns',
        text: 'Here 147 base pairs of DNA, 50 nm if it were straight, wind about 1.65 times round the octamer in a left-handed spiral 4.18 nm in radius, 2.39 nm per turn (Luger 1997). The double helix turns once every 10.2 base pairs on the octamer, so its minor groove faces the histones at 14 places, and at each one an arginine reaches into the groove (small stand-ins, drawn as deep as the atoms allow; Luger 1997, Davey 2002). The DNA leaves at both ends as straight "linker" DNA. This is the +1 nucleosome of a gene from the chromatin level: on one side lies the 150 base pairs of bare DNA of the nucleosome-depleted region (51 nm; the nucleosome at its far end is the -1), on the other, in neurons of the cerebral cortex where the repeat is only about 160 base pairs (Thomas & Thompson 1977), a linker of about 13 base pairs, 4 nm, to the next nucleosome, and round it lie the other nucleosomes of the chain, drawn in a coarser form. The sequence is made up.',
        highlight: ['dna', 'arg', 'linker'], focusOn: [spot(sp.centre, 30)], viewDir: V.wrap,
        labels: [
          { part: 'dna', text: '147 base pairs of DNA, wound\nabout 1.65 turns round the octamer', side: -1, up: 1 },
          { part: 'arg', text: 'an arginine reaching into the minor\ngroove (small stand-in), 14 in all', side: 1, up: -1 },
          { part: 'linker', text: 'linker DNA: straight DNA\nleaving the nucleosome', side: -1, up: -1 },
        ] },
      { id: 'tails', t0: S.tails[0], t1: S.tails[1], title: 'Tails, marks and the linker histone',
        text: 'Each histone has a flexible tail that is not folded: the tails of H3 and H2B slip out between the two turns of DNA, the others leave the faces. A tail has no fixed shape, so this is one possible shape, and it sways slowly (far slower than a real tail, which moves in a flash: the sway is only a hint). Chemical marks on tail lysines, small methyl and acetyl groups (drawn as single stand-in spheres), help decide how tightly the DNA is held (Allis & Jenuwein 2016). The linker histone H1 sits on the dyad, the line through the middle of the DNA, between the two linkers, and draws them together (Bednar 2017); its real shape is not drawn, only a blob of 80 amino acids in about the right place.',
        highlight: ['tails', 'marks', 'h1', 'linker'], focusOn: [spot(sp.dyad, 38)], viewDir: V.tails,
        labels: [
          { part: 'tails', text: 'a histone tail (flexible, no fixed shape;\nthis is one possible shape)', side: -1, up: 1 },
          { part: 'marks', text: 'a chemical mark on a lysine\n(methyl or acetyl, stand-in)', side: 1, up: 1 },
          { part: 'h1', text: 'linker histone H1 on the dyad\n(approximate blob)', side: 1, up: -1 },
        ] },
      { id: 'breathing', t0: S.breath[0], t1: S.breath[1], title: 'Breathing: the DNA end unwraps',
        text: 'The DNA does not stay wrapped: from one end a stretch unpeels from the octamer and then rewraps (Li 2005), which is how proteins reach DNA that would otherwise be buried. In the experiment the DNA stays fully wrapped for about 250 milliseconds, unwrapped DNA rewraps within 10 to 50 milliseconds, and how much comes off varies: here the outer 18 base pairs come off, drawn as an illustration, and the picture is slowed down by roughly 20 to 80 times (the rewrap takes 0.8 s here, 10 to 50 ms in the experiment). The unwrapped DNA is straight DNA again, a double helix like the next level down.',
        highlight: ['dna', 'linker', 'h3', 'h4', 'h2a', 'h2b'], focusOn: [spot(sp.exitEnd, 55)], viewDir: V.breath,
        goTo: 'dna', goToLabel: 'See the DNA double helix ›',
        labels: [
          { part: 'linker', text: 'this end of the DNA peels off the\noctamer and then rewraps', side: -1, up: 1 },
          { part: 'dna', text: 'the rest stays wrapped', side: 1, up: -1 },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  return {
    id: 'nucleosome', name: 'The nucleosome',
    // the child of the chromatin level, anchored on its +1 nucleosome (levels/nucleosome/anchor.js)
    parent: 'chromatin', anchor: anchorFor('chromatin', 'nucleosome', PLUS1_AT),
    text: 'One nucleosome at true size: a core of eight histone proteins with 147 base pairs of DNA wound about 1.65 times round it, linker DNA leaving on both sides, the flexible histone tails with a few chemical marks, and the linker histone H1 on the dyad. Our own geometry, approximately placed; the tails, the arginines, H1 and the marks are stand-ins.',
    what: 'a flat disc seen at an angle: a core of purple, teal, olive and coral spheres (the histone octamer) with a double helix of DNA winding twice round its rim, two straight lengths of DNA leaving on one side, and thin strings of paler spheres (the histone tails) escaping between the two turns.',
    legend: { title: 'Colours', items: [[hex(COLORS.H3), 'histone H3'], [hex(COLORS.H4), 'histone H4'], [hex(COLORS.H2A), 'histone H2A'], [hex(COLORS.H2B), 'histone H2B'], [hex(COLORS.H1), 'linker histone H1 (approximate)'], [hex(COLORS.phosphate1), 'DNA backbone (strand 1; strand 2 is a little redder)'], [hex(COLORS.A), 'DNA bases: adenine'], [hex(COLORS.T), 'thymine'], [hex(COLORS.G), 'guanine'], [hex(COLORS.C), 'cytosine'], [hex(COLORS.arginine), 'arginine in the minor groove (stand-in)'], [hex(COLORS.methyl), 'methyl mark (stand-in)'], [hex(COLORS.acetyl), 'acetyl mark (stand-in)']] },
    span: VIEWS.nucleosome.span,
    camera: { ...VIEWS.nucleosome.camera, minDist: 40, maxDist: 900 },
    nav: {
      // built extent from NUC (147 bp + 150 bp entry + 13 bp exit linker) and neighbours (~550 units = 55 nm from target), sphere with ~15% margin (64 nm)
      bounds: { radius: BOUNDS_RADIUS },
    },
    fitWidth: 250,
    timeline,
  };
}

export function generate() {
  const g = build();
  const place = placeDescriptor(g);
  const parts = [
    { id: 'dna', objects: ['dna:core'] },
    { id: 'linker', objects: ['dna:entry', 'dna:exit'] },
    { id: 'h3', objects: ['hist:H3'] },
    { id: 'h4', objects: ['hist:H4'] },
    { id: 'h2a', objects: ['hist:H2A'] },
    { id: 'h2b', objects: ['hist:H2B'] },
    { id: 'tails', objects: ['tails'] },
    { id: 'arg', objects: ['arg'] },
    { id: 'marks', objects: ['marks'] },
    { id: 'h1', objects: ['h1'] },
    { id: 'chain', objects: ['nbbeads', 'nbwrap', 'nblinkers', 'nbatoms', 'nbtails', 'nblatoms'], noFade: true },
  ];
  return { place, meshes: g.nbMeshes, textures: [], arrays: g.arrays, parts, extra: g.extra };
}

export { U, TAIL_R, HISTONES, MARKS, breathingAt, rotate, anchorFor };
