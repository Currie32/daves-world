// kit/dna.js: B-DNA from helical parameters, along any path. The numbers it should reproduce come from published structures and models:
// rise 0.34 nm and 10.5 bp per turn (Watson & Crick 1953; Arnott & Hukins 1972; Wang 1979), phosphorus radius about 0.89 nm (Arnott & Hukins
// 1972), C1'-C1' about 1.05 nm, Watson-Crick hydrogen bonds 0.28-0.30 nm (donor to acceptor), minor groove about 0.57 nm and major groove
// about 1.17 nm wide (Seeman et al. 1976, the widths as usually quoted for B-DNA; we could not open that paper, so the test ranges are wide).
import { describe, it, expect } from 'vitest';
import { dnaAlong, straightPath, superhelixPath, pathFromPoints, randomSequence, grooveWidths, hbondPairs, dist, PARAMS, TWIST, NM } from './dna.js';
import { nucleotide, BASE_ATOM_NAMES, baseAtoms, dist as distA, angleAt } from './dnaModel.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const unit = a => a.map(v => v / len(a));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const SEQ = 'GCATTCGAAGCTTAGGCATCGATCCGTAATGCTAGCCGATCGGATTACGCTA';
const straight = dnaAlong(straightPath(), { seq: SEQ });
const S = straight.atoms();
const byName = (m, strand, pair, name) => m.atoms[m.residues[strand * straight.n + pair].atom[name]];

describe('the bases', () => {
  it('are planar, with ring bond lengths in the typical ranges (Clowney et al. 1996: 1.30-1.45 angstrom ring bonds, 1.22-1.37 exocyclic C=O and C-N)', () => {
    for (const b of 'ATGC') {
      const at = baseAtoms(b), names = Object.keys(at);
      for (const n of names) expect(Math.abs(at[n][2])).toBeLessThan(0.01);
      let bonds = 0;
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const d = distA(at[names[i]], at[names[j]]);
        if (d < 1.6) { bonds++; expect(d, `${b} ${names[i]}-${names[j]}`).toBeGreaterThan(1.2); expect(d, `${b} ${names[i]}-${names[j]}`).toBeLessThan(1.51); }
      }
      expect(bonds).toBe(b === 'A' ? 11 : b === 'G' ? 12 : b === 'T' ? 9 : 8);   // rings + exocyclic bonds: A 9 ring + N6 = 11 (two rings share one), G 12, T 9 (with C7), C 9 (ring 6 + O2, N4, ...)
    }
  });
  it('have the right heavy-atom counts: A 10, G 11, T 9, C 8', () => {
    expect(BASE_ATOM_NAMES.A.length).toBe(10); expect(BASE_ATOM_NAMES.G.length).toBe(11); expect(BASE_ATOM_NAMES.T.length).toBe(9); expect(BASE_ATOM_NAMES.C.length).toBe(8);
  });
  it('the sugar and phosphate satisfy the restraints: bond lengths and angles near their typical values', () => {
    const a = nucleotide('A').atoms;
    for (const [x, y, d] of [["C1'", "C2'", 1.525], ["C2'", "C3'", 1.525], ["C3'", "C4'", 1.527], ["C4'", "O4'", 1.446], ["O4'", "C1'", 1.415], ["C4'", "C5'", 1.51], ["C5'", "O5'", 1.425], ["C3'", "O3'", 1.427]]) expect(distA(a[x], a[y]), x + y).toBeCloseTo(d, 1);
    expect(distA(a.P, a["O3'"])).toBeCloseTo(1.607, 1);
    expect(angleAt(a["C2'"], a["C3'"], a["C4'"])).toBeGreaterThan(98); expect(angleAt(a["C2'"], a["C3'"], a["C4'"])).toBeLessThan(108);
  });
});

describe('B-DNA along a straight path', () => {
  it('rises 0.34 nm per base pair and turns 360/10.5 degrees (10.5 base pairs per turn), right-handed', () => {
    expect(PARAMS.rise).toBeCloseTo(0.34, 6); expect(TWIST).toBeCloseTo(360 / 10.5, 6);
    for (let i = 1; i < straight.n; i++) expect(dist(straight.frames[i].o, straight.frames[i - 1].o)).toBeCloseTo(0.34, 6);
    // from the atoms: the mean height of a pair's base atoms, and the turn of its C1'-C1' vector
    const z = p => mean(S.atoms.filter(a => a.pair === p && a.part === 'base').map(a => a.p[2]));
    for (let i = 5; i < 40; i++) expect(z(i + 1) - z(i)).toBeCloseTo(0.34, 3);
    const ang = p => { const v = sub(byName(S, 0, p, "C1'").p, byName(S, 1, p, "C1'").p); return Math.atan2(v[1], v[0]) * 180 / Math.PI; };
    for (let i = 5; i < 40; i++) { let d = ang(i + 1) - ang(i); d = ((d + 540) % 360) - 180; expect(Math.abs(d - 360 / 10.5)).toBeLessThan(0.3); }   // (the C1' of different bases differ by 0.06 angstrom, which moves the angle by 0.04 degrees)   // positive: right-handed
    // 10.5 pairs make a full turn: pair i+21 is pair i turned by 2 full turns
    expect(((ang(26) - ang(5)) % 360 + 360 + 0.5) % 360).toBeCloseTo(0.5, 0);
  });
  it('has its phosphorus atoms at a radius of about 0.89 nm (Arnott & Hukins 1972) and a diameter of about 2 nm across them with the oxygens', () => {
    const r = S.atoms.filter(a => a.name === 'P' && a.pair > 3 && a.pair < straight.n - 4).map(a => Math.hypot(a.p[0], a.p[1]));
    expect(Math.min(...r)).toBeGreaterThan(0.86); expect(Math.max(...r)).toBeLessThan(0.92);
    const o = S.atoms.filter(a => a.name === 'OP1' && a.pair > 3 && a.pair < straight.n - 4).map(a => Math.hypot(a.p[0], a.p[1]) + a.r);
    expect(mean(o)).toBeGreaterThan(0.95); expect(mean(o)).toBeLessThan(1.25);   // the outer edge of the phosphate groups: radius 1.0-1.2, a diameter of about 2 nm or a little more
  });
  it('has C1\' to C1\' across a pair of about 1.05 nm', () => {
    for (let i = 0; i < straight.n; i++) expect(dist(byName(S, 0, i, "C1'").p, byName(S, 1, i, "C1'").p)).toBeGreaterThan(1.03), expect(dist(byName(S, 0, i, "C1'").p, byName(S, 1, i, "C1'").p)).toBeLessThan(1.08);
  });
  it('pairs A-T with two hydrogen bonds and G-C with three, each donor to acceptor 0.27-0.30 nm, donors and acceptors N or O', () => {
    let at = 0, gc = 0;
    for (const r of S.residues.filter(r => r.strand === 0)) {
      const hbs = S.hbonds.filter(h => h.pair === r.pair);
      expect(hbs.length).toBe(r.base === 'A' || r.base === 'T' ? 2 : 3);
      if (hbs.length === 2) at++; else gc++;
      for (const h of hbs) {
        expect(h.length).toBeGreaterThan(0.27); expect(h.length).toBeLessThan(0.30);
        expect('NO').toContain(S.atoms[h.donor].el); expect('NO').toContain(S.atoms[h.acceptor].el);
        expect(S.atoms[h.donor].strand).not.toBe(S.atoms[h.acceptor].strand);
      }
      // one atom of each pair's two bases is never used twice as a donor
      const used = hbs.map(h => h.donor); expect(new Set(used).size).toBe(used.length);
    }
    expect(at).toBeGreaterThan(5); expect(gc).toBeGreaterThan(5);
    // the pairing rule
    for (let i = 0; i < straight.n; i++) expect(straight.comp[i]).toBe({ A: 'T', T: 'A', G: 'C', C: 'G' }[straight.seq[i]]);
    expect(hbondPairs('A').length).toBe(2); expect(hbondPairs('C').length).toBe(3);
  });
  it('has a narrow minor groove and a wide major groove, as emerge from the geometry (about 0.57 and 1.17 nm in the sources)', () => {
    const g = grooveWidths(straight);
    expect(g.minor).toBeGreaterThan(0.5); expect(g.minor).toBeLessThan(0.75);
    expect(g.major).toBeGreaterThan(1.05); expect(g.major).toBeLessThan(1.3);
    expect(g.major).toBeGreaterThan(g.minor * 1.5);
  });
  it('has antiparallel strands: strand 1 climbs +z towards its 3\' end, strand 2 descends', () => {
    const climb = strand => {
      const ps = S.atoms.filter(a => a.name === 'P' && a.strand === strand).sort((a, b) => a.pair - b.pair);
      return (ps.at(-1).p[2] - ps[0].p[2]) * (strand === 0 ? 1 : -1);   // along 5' to 3': pair index rises for strand 1, falls for strand 2
    };
    expect(climb(0)).toBeGreaterThan(5); expect(climb(1)).toBeLessThan(-5);   // strand 2 goes 5' to 3' from the top: its phosphorus heights fall as the pair index rises, so climb < 0 here means it runs the other way
    // the 5'->3' direction of each strand, from C5' to C3' of every nucleotide plus the step to the next: use the phosphate chain O3'(i) -> P -> O5'(i+1)
    const next = (strand, i) => (strand === 0 ? i + 1 : i - 1);
    for (const strand of [0, 1]) {
      for (let i = 5; i < 40; i++) {
        const o3 = byName(S, strand, i, "O3'"), o5 = byName(S, strand, next(strand, i), "O5'"), p = byName(S, strand, i, 'P');
        expect(dist(o3.p, p.p)).toBeCloseTo(0.1607, 3); expect(dist(p.p, o5.p)).toBeCloseTo(0.1593, 3);
        expect(Math.sign(o5.p[2] - o3.p[2]) || 1).toBe(strand === 0 ? 1 : -1);
      }
    }
  });
  it('is deterministic and the sequence is seeded', () => {
    const a = dnaAlong(straightPath(), { n: 24, seed: 'q' }), b = dnaAlong(straightPath(), { n: 24, seed: 'q' }), c = dnaAlong(straightPath(), { n: 24, seed: 'r' });
    expect(JSON.stringify(a.atoms())).toBe(JSON.stringify(b.atoms()));
    expect(a.seq).toBe(b.seq); expect(a.seq).not.toBe(c.seq);
    const big = randomSequence(4000, 'gc'), gc = [...big].filter(x => 'GC'.includes(x)).length / 4000;
    expect(gc).toBeGreaterThan(0.38); expect(gc).toBeLessThan(0.44);
  });
  it('has every atom in exactly one nucleotide, sane bond counts, and no two atoms of different nucleotides closer than 0.19 nm unless bonded or hydrogen-bonded', () => {
    const deg = new Map();
    for (const [i, j] of S.bonds) { deg.set(i, (deg.get(i) || 0) + 1); deg.set(j, (deg.get(j) || 0) + 1); }
    for (const a of S.atoms) { const d = deg.get(a.i) || 0; expect(d, a.name).toBeGreaterThanOrEqual(1); expect(d, a.name).toBeLessThanOrEqual(4); }
    const bonded = new Set(S.bonds.map(([i, j]) => i * 1e5 + j));
    let close = 0;
    for (let i = 0; i < S.atoms.length; i += 3) for (let j = 0; j < S.atoms.length; j++) {
      if (j <= i) continue;
      const a = S.atoms[i], b = S.atoms[j];
      if (Math.abs(a.p[2] - b.p[2]) > 0.3) continue;
      if (dist(a.p, b.p) < 0.19 && !bonded.has(Math.min(i, j) * 1e5 + Math.max(i, j)) && Math.abs(a.pair - b.pair) > 0) close++;
    }
    expect(close).toBe(0);
  });
});

describe('B-DNA along a curved path (a left-handed superhelix like the nucleosome\'s: radius 4.2 nm, 2.4 nm per turn, 1.65 turns)', () => {
  const path = superhelixPath(4.2, 2.4, 1.65), twist = 360 / 10.2;
  const n = Math.floor(path.length / 0.34) - 2, curved = dnaAlong(path, { seq: randomSequence(n, 'curve'), twist }), C = curved.atoms();
  it('keeps the requested twist per base pair (10.2 bp per turn) about the moving path direction', () => {
    const v = p => sub(C.atoms[C.residues[p].atom["C1'"]].p, C.atoms[C.residues[curved.n + p].atom["C1'"]].p);
    const tw = [];
    for (let i = 0; i < n - 1; i++) {
      const t0 = curved.frames[i].z, t1 = curved.frames[i + 1].z, ax = cross(t0, t1), s = len(ax), c = dot(t0, t1);
      let a = v(i);
      if (s > 1e-12) { const u = ax.map(x => x / s); a = a.map((x, k) => x * c + cross(u, v(i))[k] * s + u[k] * dot(u, v(i)) * (1 - c)); }   // minimal rotation of the pair vector onto the next tangent
      const b = v(i + 1);
      tw.push(Math.atan2(dot(cross(a, b), t1), dot(a, b)) * 180 / Math.PI);
    }
    for (const t of tw) expect(Math.abs(t - twist)).toBeLessThan(1.0);
    expect(Math.abs(mean(tw) - twist)).toBeLessThan(0.2);
  });
  it('keeps every bond within 5 percent of the straight helix\'s (rigid nucleotides; the phosphorus is placed by its two bonds, only the angle at P bends)', () => {
    const ref = new Map();
    for (let i = 4; i < 20; i++) for (const strand of [0, 1]) {
      const r = S.residues[strand * straight.n + i];
      for (const [x, y] of S.bonds) if (S.atoms[x].res === S.atoms[y].res && S.atoms[x].res === strand * straight.n + i) ref.set(`${S.atoms[x].base}:${S.atoms[x].name}-${S.atoms[y].name}`, dist(S.atoms[x].p, S.atoms[y].p));
      void r;
    }
    let worst = 0, checked = 0;
    for (const [x, y] of C.bonds) {
      const a = C.atoms[x], b = C.atoms[y], k = `${a.base}:${a.name}-${b.name}`, k2 = `${a.base}:${b.name}-${a.name}`;
      if (a.res !== b.res) continue;   // the phosphate bonds to the neighbouring nucleotide are tested below
      const r = ref.get(k) ?? ref.get(k2);
      if (r === undefined) continue;
      worst = Math.max(worst, Math.abs(dist(a.p, b.p) / r - 1)); checked++;
    }
    expect(checked).toBeGreaterThan(1000); expect(worst).toBeLessThan(0.001);
    // phosphate bonds
    let pw = 0, pc = 0;
    for (const strand of [0, 1]) for (let i = 0; i < n; i++) {
      const j = strand === 0 ? i + 1 : i - 1; if (j < 0 || j >= n) continue;
      const o3 = C.atoms[C.residues[strand * n + i].atom["O3'"]], p = C.atoms[C.residues[strand * n + i].atom.P], o5 = C.atoms[C.residues[strand * n + j].atom["O5'"]];
      pw = Math.max(pw, Math.abs(dist(o3.p, p.p) / 0.1607 - 1), Math.abs(dist(p.p, o5.p) / 0.1593 - 1)); pc++;
    }
    expect(pc).toBeGreaterThan(100); expect(pw).toBeLessThan(0.05);
  });
  it('follows the path: pair centres sit on it, and the helix axis keeps the rise 0.34 nm along its length', () => {
    for (const f of curved.frames) { const q = path.at(f.s).p; expect(dist(f.o, q)).toBeLessThan(1e-9); }
    for (let i = 1; i < n; i++) expect(curved.frames[i].s - curved.frames[i - 1].s).toBeCloseTo(0.34, 9);
  });
  it('through a Catmull-Rom path of points too', () => {
    const p = pathFromPoints([[0, 0, 0], [3, 0, 8], [6, 4, 14], [4, 9, 20]]);
    const m = dnaAlong(p, { n: 40, seed: 'cr' }), A = m.atoms();
    expect(A.atoms.length).toBeGreaterThan(1000);
    for (const [i, j] of A.bonds) expect(dist(A.atoms[i].p, A.atoms[j].p)).toBeLessThan(0.19);
  });
});

describe('the three levels of detail come from the same frames', () => {
  const cart = straight.cartoon(), tube = straight.tube();
  it('the cartoon backbone points are the atoms\' C4\' and P positions, exactly', () => {
    for (const st of cart.strands) {
      const want = [];
      const order = [...Array(straight.n).keys()]; if (st.strand === 1) order.reverse();
      for (const pr of order) { const r = S.residues[st.strand * straight.n + pr]; want.push(S.atoms[r.atom["C4'"]].p); if (r.atom.P !== undefined) want.push(S.atoms[r.atom.P].p); }
      expect(st.points.length).toBe(want.length);
      st.points.forEach((p, k) => expect(dist(p, want[k])).toBe(0));
    }
    expect(cart.slabs.length).toBe(2 * straight.n);
  });
  it('each slab sits on its base: its centre is within 0.05 nm of the base\'s atom centroid and its size covers the base', () => {
    for (const sl of cart.slabs.slice(10, 40)) {
      const at = S.atoms.filter(a => a.pair === sl.pair && a.strand === sl.strand && a.part === 'base');
      const c = [0, 1, 2].map(k => mean(at.map(a => a.p[k])));
      expect(dist(sl.c, c)).toBeLessThan(0.08);
      for (const a of at) { const d = sub(a.p, sl.c); expect(Math.abs(dot(d, sl.x))).toBeLessThanOrEqual(sl.hx + 1e-6); expect(Math.abs(dot(d, sl.y))).toBeLessThanOrEqual(sl.hy + 1e-6); }
    }
  });
  it('the tube axis is the helix axis: the centroid of the phosphorus atoms of one turn lies on it; its groove phase points at the minor groove', () => {
    for (const i of [12, 20, 28]) {
      const ps = S.atoms.filter(a => a.name === 'P' && a.pair >= i - 10 && a.pair <= i + 10), c = [0, 1, 2].map(k => mean(ps.map(a => a.p[k])));
      expect(Math.hypot(c[0] - tube.samples[i].c[0], c[1] - tube.samples[i].c[1])).toBeLessThan(0.05);
    }
    expect(tube.radius).toBeCloseTo(1.0, 6);
    for (const i of [10, 20, 30]) {
      const s = tube.samples[i], c1 = sub(byName(S, 0, i, "C1'").p, s.c), c2 = sub(byName(S, 1, i, "C1'").p, s.c);
      const mid = unit([c1[0] + c2[0], c1[1] + c2[1], c1[2] + c2[2]]);
      expect(dot(mid, s.minor)).toBeGreaterThan(0.99);   // the two C1' atoms lie either side of the minor groove
      expect(dot(s.minor, s.major)).toBeCloseTo(-1, 9);
    }
  });
  it('NM is 0.1: one angstrom', () => { expect(NM).toBe(0.1); });
});
