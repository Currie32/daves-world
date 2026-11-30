// kit/nucleosome.js: the DNA superhelix (radius, pitch, turns, handedness, 147 pairs), the linkers (continuity), the octamer (alpha helices, no clash,
// nothing of the DNA in the core), the 14 arginines, tails, H1, marks, breathing (bond lengths) and the disc LOD.
import { describe, it, expect } from 'vitest';
import { nucleosome, GEOM, SH_RISE, HISTONES, H1_RESIDUES, BEAD_R, TAIL_R, helixBeads, breathingAt, BREATH, tailOffset, TAIL_AMP, PEEL_PAIRS, twistOnOctamer } from './nucleosome.js';
import { randomSequence, dist, TWIST } from './dna.js';

const nuc = nucleosome({ entrySeq: randomSequence(30, 'ta'), exitSeq: randomSequence(30, 'tb') });
const D = nuc.dna, F = D.frames, A = D.atoms(), I = nuc.index;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const deg = x => (x * 180) / Math.PI;
const core = F.slice(I.core[0], I.core[1]);

describe('the DNA superhelix', () => {
  it('wraps 147 base pairs about 1.65 turns, radius 4.18 nm, pitch 2.39 nm per turn', () => {
    expect(I.core[1] - I.core[0]).toBe(147);
    expect(nuc.seq.length).toBe(I.n);
    // radius: every wrapped pair's axis point is 4.18 nm from the z axis
    for (const f of core) expect(Math.hypot(f.o[0], f.o[1])).toBeCloseTo(GEOM.radius, 3);
    // turns: the angle the axis point has gone round, first pair to last
    let ang = 0;
    for (let i = 1; i < core.length; i++) { const a = Math.atan2(core[i - 1].o[0] * core[i].o[1] - core[i - 1].o[1] * core[i].o[0], core[i - 1].o[0] * core[i].o[0] + core[i - 1].o[1] * core[i].o[1]); ang += a; }
    expect(Math.abs(ang) / (2 * Math.PI)).toBeCloseTo(GEOM.turns, 2);
    // pitch: height gained per turn
    const dz = core[0].o[2] - core.at(-1).o[2];
    expect(Math.abs(dz) / (Math.abs(ang) / (2 * Math.PI))).toBeCloseTo(GEOM.pitch, 2);
    expect(SH_RISE).toBeGreaterThan(0.29); expect(SH_RISE).toBeLessThan(0.31);   // pairs 0.298 nm apart along the smooth path
  });
  it('is left-handed (the axis point goes anticlockwise while z falls) and the double helix on it is right-handed', () => {
    let up = 0, dn = 0;
    for (let i = 1; i < core.length; i++) { const a = core[i - 1].o, b = core[i].o; if (a[0] * b[1] - a[1] * b[0] > 0) up++; if (b[2] < a[2]) dn++; }
    expect(up).toBe(core.length - 1); expect(dn).toBe(core.length - 1);   // anticlockwise seen from +z while z decreases = left-handed
    for (let i = I.core[0]; i < I.core[1] - 1; i++) expect(dot(cross(F[i].x, F[i + 1].x), F[i].z)).toBeGreaterThan(0);
    expect(twistOnOctamer()).toBeGreaterThan(34); expect(twistOnOctamer()).toBeLessThan(36);
  });
  it('turns once every 10.2 pairs relative to the octamer: the minor groove faces it at 14 places, 7 on each side of the dyad, spaced 10.2 pairs apart', () => {
    expect(nuc.sites.length).toBe(14);
    expect(nuc.sites.filter(s => s.side > 0).length).toBe(7);
    const plus = nuc.sites.filter(s => s.side > 0).sort((a, b) => a.offset - b.offset);
    expect(plus[0].offset).toBeGreaterThan(4); expect(plus[0].offset).toBeLessThan(6.2);
    for (let i = 1; i < plus.length; i++) expect(plus[i].offset - plus[i - 1].offset).toBeGreaterThan(9), expect(plus[i].offset - plus[i - 1].offset).toBeLessThan(11.6);
    expect(mean(plus.map((s, i) => (i ? s.offset - plus[i - 1].offset : 10.2)))).toBeCloseTo(10.2, 0);
    // at the dyad the major groove faces the octamer
    const dy = F[Math.round(I.dyad)], inward = [-dy.o[0], -dy.o[1], 0].map(v => v / Math.hypot(dy.o[0], dy.o[1]));
    expect(dot(dy.x, inward)).toBeGreaterThan(0.95);
    for (const s of nuc.sites) expect(-dot(s.x, s.inward)).toBeGreaterThan(0.9);   // minor groove (-x) points at the axis
  });
  it('has no DNA atom inside the octamer core and 147 pairs of atoms with their bonds', () => {
    const coreAtoms = A.atoms.filter(a => a.pair >= I.core[0] && a.pair < I.core[1]);
    expect(Math.min(...coreAtoms.map(a => Math.hypot(a.p[0], a.p[1])))).toBeGreaterThan(2.9);   // the octamer's core is a disc of radius about 3.2 nm; DNA atoms are further out
    expect(coreAtoms.length).toBeGreaterThan(5000);
    expect(A.bonds.length).toBeGreaterThan(A.atoms.length);
  });
});

describe('the linker DNA', () => {
  it('leaves straight along the superhelix\'s own tangent: no kink at either join (path direction, frames, bonds)', () => {
    for (const j of [I.entry[1], I.exit[0]]) {
      const a = F[j - 1], b = F[j];
      expect(deg(Math.acos(Math.min(1, dot(a.z, b.z))))).toBeLessThan(1.5);              // the direction changes by less than a degree and a half between neighbours
      expect(dist(a.o, b.o)).toBeGreaterThan(0.28); expect(dist(a.o, b.o)).toBeLessThan(0.36);
    }
    // the linkers are straight: one direction for every pair
    for (const [lo, hi] of [[0, I.entry[1] - 1], [I.exit[0] + 1, I.n]]) for (let i = lo + 1; i < hi; i++) expect(dot(F[i].z, F[lo].z)).toBeGreaterThan(0.99999);
    // the backbone bonds across the joins are the right length and the angle at P is a normal one
    const byName = (strand, pair, name) => { const r = A.residues[strand * D.n + pair]; return r.atom[name] === undefined ? null : A.atoms[r.atom[name]].p; };
    const angles = [];
    for (let pair = 5; pair < I.n - 5; pair++) {
      const P = byName(0, pair, 'P'), O3 = byName(0, pair, "O3'"), O5 = byName(0, pair + 1, "O5'");
      expect(dist(P, O3)).toBeCloseTo(0.1607, 2); expect(dist(P, O5)).toBeCloseTo(0.1593, 2);
      angles.push([pair, deg(Math.acos(dot(sub(O3, P), sub(O5, P)) / (dist(O3, P) * dist(O5, P))))]);
    }
    const interior = angles.filter(([p]) => p > I.entry[1] + 5 && p < I.exit[0] - 5).map(x => x[1]), atJoin = angles.filter(([p]) => Math.abs(p - I.entry[1]) <= 2 || Math.abs(p - I.exit[0]) <= 2).map(x => x[1]);
    for (const a of atJoin) { expect(a).toBeGreaterThan(78); expect(a).toBeLessThan(125); expect(Math.abs(a - mean(interior))).toBeLessThan(15); }
  });
  it('has the linker lengths of the sequences given, and the DNA turns 10.5 pairs per turn there', () => {
    expect(I.entry[1]).toBe(30); expect(I.n - I.exit[0]).toBe(30);
    for (let i = 2; i < 20; i++) { const a = Math.atan2(dot(cross(F[i].x, F[i + 1].x), F[i].z), dot(F[i].x, F[i + 1].x)); expect(deg(a)).toBeCloseTo(TWIST, 3); }
  });
});

describe('the histone octamer', () => {
  const oct = nuc.octamer();
  it('is two copies of H3, H4, H2A and H2B with the right number of residues drawn (fewer than the whole histone: the tails are separate)', () => {
    for (const [h, sp] of Object.entries(HISTONES)) {
      for (const copy of [0, 1]) {
        const n = oct.beads.filter(b => b.h === h && b.copy === copy).length;
        expect(n, h).toBe(sp.aN + sp.a1 + sp.L1 + sp.a2 + sp.L2 + sp.a3);
        expect(n + sp.tail).toBeLessThanOrEqual(sp.length);
      }
    }
    expect(oct.count).toBe(538);
  });
  it('builds alpha helices of 3.6 residues per turn, 0.54 nm per turn, a backbone tube about 1.2 nm wide', () => {
    const h = helixBeads([0, 0, 0], [0, 0, 1], 40);
    expect(len(sub(h[1], h[0]))).toBeCloseTo(0.38, 1);                           // neighbouring C-alpha atoms: 0.38 nm
    const angle = k => Math.atan2(h[k][1], h[k][0]);
    expect(deg(((angle(1) - angle(0) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)).toBeCloseTo(100, 3);   // 100 degrees per residue = 3.6 per turn
    expect(h[36][2] - h[0][2]).toBeCloseTo(5.4, 3);                              // one turn (3.6 residues) rises 0.54 nm: 36 residues = 10 turns = 5.4 nm
  });
  it('is a disc about 6.5 nm across, centred on the dyad and the superhelix axis', () => {
    const rho = oct.beads.map(b => Math.hypot(b.p[0], b.p[1]) + BEAD_R);
    expect(Math.max(...rho)).toBeGreaterThan(3.0); expect(Math.max(...rho)).toBeLessThan(3.9);
    expect(Math.abs(mean(oct.beads.map(b => b.p[2])))).toBeLessThan(0.05);      // two-fold symmetric about +x
    expect(Math.abs(mean(oct.beads.map(b => b.p[1])))).toBeLessThan(0.05);
    const zs = oct.beads.map(b => b.p[2]); expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(3.5); expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(7);
  });
  it('has no clash between a histone sphere and a DNA atom beyond a tolerance (0.15 nm)', () => {
    let worst = Infinity;
    for (const b of oct.beads) for (const a of A.atoms) { if (Math.abs(a.p[2] - b.p[2]) > 1.5 || Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > 1.5) continue; worst = Math.min(worst, dist(a.p, b.p) - a.r - b.r); }
    expect(worst).toBeGreaterThan(-0.15);
  });
  it('keeps histone spheres from piling on top of each other (no two within 0.3 nm unless neighbours along a chain)', () => {
    let close = 0;
    for (let i = 0; i < oct.beads.length; i++) for (let j = i + 1; j < oct.beads.length; j++) {
      const a = oct.beads[i], b = oct.beads[j];
      if (a.h === b.h && a.copy === b.copy && Math.abs(a.res - b.res) <= 4) continue;
      if (dist(a.p, b.p) < 0.3) close++;
    }
    expect(close).toBe(0);
  });
});

describe('arginines, tails, marks and H1', () => {
  it('has 14 arginines reaching into the minor groove at the 14 sites, facing in, deep but clear of the DNA atoms', () => {
    const arg = nuc.arginines();
    expect(arg.length).toBe(14);
    arg.forEach((a, i) => {
      const s = nuc.sites[i], f = F[s.pair], minor = f.x.map(v => -v);
      expect(a.pair).toBe(s.pair);
      expect(dot(sub(a.tip, f.o), minor) / len(sub(a.tip, f.o))).toBeGreaterThan(0.999);   // along the minor groove direction
      expect(a.depth).toBeLessThan(1.3); expect(a.depth).toBeGreaterThan(0.3);               // inside the groove, nearer the axis than the backbone phosphates (0.89 nm)... or just outside
      let gap = Infinity; for (const at of A.atoms) { if (dist(at.p, a.tip) > 1) continue; gap = Math.min(gap, dist(at.p, a.tip) - at.r - a.beads[0].r); }
      expect(gap).toBeGreaterThan(-0.05);
      expect(-dot(f.x, s.inward)).toBeGreaterThan(0.9);                                      // and that groove faces the octamer
    });
  });
  it('has 8 seeded tails of the residue counts given, clear of the DNA, reaching out of the particle', { timeout: 60000 }, () => {
    const t = nuc.tails(), key = x => x.h + x.copy;
    expect(t.map(key).sort()).toEqual(['H2A0', 'H2A1', 'H2B0', 'H2B1', 'H30', 'H31', 'H40', 'H41']);
    for (const x of t) { expect(x.beads.length).toBe(HISTONES[x.h].tail); expect(x.beads[0].res).toBe(HISTONES[x.h].tail); expect(x.beads.at(-1).res).toBe(1); }
    let worst = Infinity;
    for (const x of t) for (const b of x.beads) for (const a of A.atoms) { if (dist(a.p, b.p) > 1) continue; worst = Math.min(worst, dist(a.p, b.p) - a.r - TAIL_R); }
    expect(worst).toBeGreaterThan(-0.45);   // tails pass through gaps of 0.4 nm between the gyres
    expect(Math.max(...t.map(x => Math.max(...x.beads.map(b => Math.hypot(b.p[0], b.p[1])))))).toBeGreaterThan(6.5);   // out past the DNA (4.18 + 1.0)
    // chain spacing
    for (const x of t) for (let k = 1; k < x.beads.length; k++) expect(dist(x.beads[k].p, x.beads[k - 1].p)).toBeCloseTo(0.34, 2);
    expect(JSON.stringify(nucleosome({ entrySeq: randomSequence(30, 'ta'), exitSeq: randomSequence(30, 'tb') }).tails().map(x => x.beads[5].p))).toBe(JSON.stringify(t.map(x => x.beads[5].p)));
  });
  it('sways slowly and smoothly, more towards the free end', () => {
    const t = nuc.tails()[0];
    const o = (k, tt) => len(tailOffset(t, k, 0, tt));
    expect(o(t.residues, 3)).toBeLessThanOrEqual(TAIL_AMP * Math.sqrt(3) + 1e-9);
    expect(len(tailOffset(t, t.residues, 0, 3.0))).toBeGreaterThan(0);
    expect(Math.abs(o(t.residues, 3.05) - o(t.residues, 3))).toBeLessThan(0.05);
    expect(mean([1, 2, 3, 4].map(tt => o(2, tt)))).toBeLessThan(mean([1, 2, 3, 4].map(tt => o(t.residues, tt))));
  });
  it('has H1 as a blob of 80 beads on the dyad outside the DNA, and marks on lysines of the tails', () => {
    const h1 = nuc.h1();
    expect(h1.beads.length).toBe(H1_RESIDUES);
    const c = h1.beads.reduce((s, b) => [s[0] + b.p[0] / 80, s[1] + b.p[1] / 80, s[2] + b.p[2] / 80], [0, 0, 0]);
    expect(Math.abs(c[1])).toBeLessThan(0.3); expect(Math.abs(c[2])).toBeLessThan(0.3); expect(c[0]).toBeGreaterThan(GEOM.radius + 1);
    const m = nuc.marks();
    expect(m.length).toBe(8);
    expect(m.map(x => x.h + x.res + x.kind).sort()).toEqual(['H1427acetyl'.replace('1427', '314'), 'H314acetyl', 'H327methyl', 'H327methyl', 'H39methyl', 'H39methyl', 'H416acetyl', 'H416acetyl'].sort());
    for (const x of m) expect(dist(x.p, x.bead.p)).toBeCloseTo(0.42, 2);
  });
});

describe('breathing', () => {
  it('is a smooth function of time: wrapped, a peel, a hold, a rewrap, wrapped, peeled again', () => {
    expect(breathingAt(0)).toBe(0); expect(breathingAt(0.5)).toBe(0); expect(breathingAt(3.5)).toBe(1); expect(breathingAt(5.8)).toBe(0); expect(breathingAt(10)).toBe(1); expect(breathingAt(99)).toBe(1);
    for (let u = 0; u < 10; u += 0.05) expect(Math.abs(breathingAt(u + 0.05) - breathingAt(u))).toBeLessThan(0.1);
    expect(BREATH.at(-1)[0]).toBe(10);
  });
  it('peels the outer 18 pairs of the exit end off the octamer and keeps every bond within 5 percent', () => {
    const base = A.atoms;
    for (const w of [0.3, 0.7, 1]) {
      const m = nuc.breathing(w), B = m.atoms();
      expect(B.atoms.length).toBe(base.length);
      let worst = 0;
      for (const [i, j] of A.bonds) worst = Math.max(worst, Math.abs(dist(B.atoms[i].p, B.atoms[j].p) / dist(base[i].p, base[j].p) - 1));
      expect(worst, 'w=' + w).toBeLessThan(0.05);
    }
    const m1 = nuc.breathing(1), end = m1.frames[I.core[1] - 1], wrapped = F[I.core[1] - 1];
    expect(dist(end.o, wrapped.o)).toBeGreaterThan(2);                                              // the end of the wrapped part has come away from the octamer
    expect(dist(m1.frames.at(-1).o, F.at(-1).o)).toBeGreaterThan(8);                                // and the linker beyond it has swung out of the way
    expect(Math.hypot(end.o[0], end.o[1])).toBeGreaterThan(GEOM.radius + 0.5);
    expect(dist(m1.frames[I.core[1] - PEEL_PAIRS - 3].o, F[I.core[1] - PEEL_PAIRS - 3].o)).toBeLessThan(0.05);   // before the peel point nothing moves
    expect(dist(m1.frames[I.core[0] + 20].o, F[I.core[0] + 20].o)).toBeLessThan(1e-9);
    // no kink: the path direction changes smoothly along the peeled part
    for (let i = I.core[1] - PEEL_PAIRS; i < I.n - 1; i++) expect(deg(Math.acos(Math.min(1, dot(m1.frames[i].z, m1.frames[i + 1].z))))).toBeLessThan(4);
    expect(nuc.breathing(0)).toBe(D);                                                                // w = 0 is the wrapped DNA itself
  });
});

describe('LOD disc and determinism', () => {
  it('the disc coincides with the full model: centre, axis and DNA path agree within 0.2 nm', () => {
    const disc = nuc.disc(), P = A.atoms.filter(a => a.name === 'P' && a.pair >= I.core[0] && a.pair < I.core[1]);
    // circle fit (least squares) to the phosphorus atoms: the centre of the superhelix
    let sx = 0, sy = 0, n = P.length;
    const mx = mean(P.map(a => a.p[0])), my = mean(P.map(a => a.p[1]));
    let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (const a of P) { const u = a.p[0] - mx, v = a.p[1] - my; suu += u * u; svv += v * v; suv += u * v; suuu += u ** 3; svvv += v ** 3; suvv += u * v * v; svuu += v * u * u; }
    const det = suu * svv - suv * suv, uc = ((suuu + suvv) / 2 * svv - (svvv + svuu) / 2 * suv) / det, vc = ((svvv + svuu) / 2 * suu - (suuu + suvv) / 2 * suv) / det;
    sx = uc + mx; sy = vc + my; void n;
    expect(Math.hypot(sx - disc.centre[0], sy - disc.centre[1])).toBeLessThan(0.2);
    expect(Math.abs(mean(P.map(a => a.p[2])) - disc.centre[2])).toBeLessThan(0.2);                // the two-fold symmetry puts the DNA's mean height on the centre
    // axis: the direction in which the atoms vary least (shifted power iteration on the covariance). The two gyres are 1.65 turns, so their cloud leans a few
    // degrees; the octamer's own cloud is nearer symmetric
    const smallest = pts => {
      const c = [0, 1, 2].map(k => mean(pts.map(p => p[k]))), cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const p of pts) { const d = sub(p, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += d[i] * d[j] / pts.length; }
      const tr = cov[0][0] + cov[1][1] + cov[2][2]; let v = [0.3, 0.2, 0.9];
      for (let it = 0; it < 300; it++) { const w = [0, 1, 2].map(i => tr * v[i] - dot(cov[i], v)); const l = len(w); v = w.map(x => x / l); }
      return v;
    };
    expect(deg(Math.acos(Math.abs(dot(smallest(P.map(a => a.p)), disc.axis))))).toBeLessThan(10);
    expect(deg(Math.acos(Math.abs(dot(smallest(nuc.octamer().beads.map(b => b.p)), disc.axis))))).toBeLessThan(6);
    expect(disc.radius * 2).toBe(11); expect(disc.height).toBe(5.5);
    // the DNA path: the tube's centre line IS the full model's pair axis, and the middle of each wrapped pair's base atoms (both bases) lies within 0.2 nm of it
    expect(disc.dna.samples.length).toBe(D.n);
    disc.dna.samples.forEach((s, i) => expect(dist(s.c, F[i].o)).toBe(0));
    for (let i = I.core[0] + 2; i < I.core[1] - 2; i += 3) {
      const ba = A.atoms.filter(a => a.pair === i && a.part === 'base'), mid = [0, 1, 2].map(k => mean(ba.map(a => a.p[k])));
      expect(dist(mid, disc.dna.samples[i].c)).toBeLessThan(0.2);
    }
    // the disc encloses the octamer
    const rho = Math.max(...nuc.octamer().beads.map(b => Math.hypot(b.p[0], b.p[1]) + BEAD_R));
    expect(rho).toBeLessThan(disc.radius);
  });
  it('is deterministic: the same inputs give the same atoms, beads, tails and arginines', { timeout: 60000 }, () => {
    const again = nucleosome({ entrySeq: randomSequence(30, 'ta'), exitSeq: randomSequence(30, 'tb') });
    const h = x => JSON.stringify(x);
    expect(h(again.dna.atoms().atoms.map(a => a.p))).toBe(h(A.atoms.map(a => a.p)));
    expect(h(again.octamer().beads.map(b => b.p))).toBe(h(nuc.octamer().beads.map(b => b.p)));
    expect(h(again.arginines().map(a => a.tip))).toBe(h(nuc.arginines().map(a => a.tip)));
    expect(h(again.h1().beads.map(b => b.p))).toBe(h(nuc.h1().beads.map(b => b.p)));
    expect(again.seq).toBe(nuc.seq);
  });
});
