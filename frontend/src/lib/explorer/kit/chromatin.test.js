// kit/chromatin.js on a small synthetic field (the real chain, with the nucleus' own density, is tested in levels/chromatin/chromatin.test.js): the same input
// gives the same chain, the nucleosome repeat is about 160 base pairs, nothing overlaps, and the DNA runs on without a gap.
import { describe, it, expect } from 'vitest';
import { chain, template, mv, inDisc, SAMP, CLEAR, DISC, NDR_BP, REPEAT_BP, LINKER_RISE_NM } from './chromatin.js';
import { GEOM } from './nucleosome.js';

const R = [0.36, -0.8, 0.48, 0.48, 0.6, 0.64, -0.8, 0, 0.6];   // some rotation (orthonormal rows)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const opts = { densityAt: p => 0.9 * (1 - sm(-80, 60, p[0])) + 0.1, inside: p => p[0] > -100, box: { min: [-110, -90, -90], max: [110, 90, -8] }, plus1: { R, t: [30, 0, -40] }, seed: 'small', maxNuc: 260, fails: 60 };
const c = chain(opts);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('kit/chromatin.js', () => {
  it('is deterministic: the same options give the same chain', () => {
    const d = chain(opts);
    expect(d.nucleosomes.length).toBe(c.nucleosomes.length);
    c.nucleosomes.forEach((n, i) => { expect(d.nucleosomes[i].t).toEqual(n.t); expect(d.nucleosomes[i].R).toEqual(n.R); });
    expect(d.rna.pts).toEqual(c.rna.pts);
  });
  it('keeps the +1 nucleosome exactly where it was put', () => {
    const p1 = c.nucleosomes[c.ndr.plus1];
    expect(p1.t).toEqual([30, 0, -40]); expect(p1.R).toEqual(R);
  });
  it('has a nucleosome repeat of about 160 base pairs (a 13 base pair linker, Thomas & Thompson 1977)', () => {
    const reps = [];
    for (const ids of c.strands) for (let i = 0; i + 1 < ids.length; i++) { const a = c.nucleosomes[ids[i]], b = c.nucleosomes[ids[i + 1]], link = a.nX + b.nE; if (link <= 24 && link >= 5) reps.push(GEOM.bp + link); }
    expect(reps.length).toBeGreaterThan(100);
    const mean = reps.reduce((x, y) => x + y, 0) / reps.length;
    expect(mean).toBeGreaterThan(REPEAT_BP - 2); expect(mean).toBeLessThan(REPEAT_BP + 2);
    expect(Math.min(...reps)).toBeGreaterThanOrEqual(GEOM.bp + 5); expect(Math.max(...reps)).toBeLessThanOrEqual(GEOM.bp + 24);
  });
  it('has no overlapping nucleosomes (the 11 x 5.5 nm discs sink into each other by 0.6 nm at most; none nearer than 4.5 nm)', () => {
    const N = c.nucleosomes; let overlaps = 0, nearest = Infinity;
    const neighbours = new Set(); for (const ids of c.strands) for (let k = 0; k + 1 < ids.length; k++) neighbours.add(Math.min(ids[k], ids[k + 1]) + ',' + Math.max(ids[k], ids[k + 1]));
    const world = N.map(n => SAMP.map(s => { const q = mv(n.R, s); return [q[0] + n.t[0], q[1] + n.t[1], q[2] + n.t[2]]; }));
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const d = dist(N[i].t, N[j].t); nearest = Math.min(nearest, d);
      if (d > 2 * Math.hypot(DISC.r, DISC.h / 2)) continue;
      // adjacent along a strand may sink a little more (CLEAR_NEIGHBOUR), so allow -1.3 for them; the rest -0.6
      const adj = neighbours.has(i + ',' + j) ? -1.3 : CLEAR;
      if (world[i].some(s => inDisc(s, N[j].t, N[j].axis ?? mv(N[j].R, [0, 0, 1]), adj + 1e-6)) || world[j].some(s => inDisc(s, N[i].t, N[i].axis ?? mv(N[i].R, [0, 0, 1]), adj + 1e-6))) overlaps++;
    }
    expect(overlaps).toBe(0); expect(nearest).toBeGreaterThan(4.5);
  });
  it('runs the DNA on without a gap: every link starts at the wrapped end of its nucleosome, ends at the wrapped start of the next, and its base pairs are one rise apart', () => {
    const N = c.nucleosomes;
    for (const L of c.links) {
      for (let i = 1; i < L.pts.length; i++) { const d = dist(L.pts[i - 1], L.pts[i]); expect(d).toBeGreaterThan(0.25); expect(d).toBeLessThan(LINKER_RISE_NM + 0.2); }
      if (L.from !== null && L.to !== null) {
        const a = N[L.from], b = N[L.to], endA = mv(a.R, a.tpl.o[a.nE + GEOM.bp - 1]).map((v, k) => v + a.t[k]), startB = mv(b.R, b.tpl.o[b.nE]).map((v, k) => v + b.t[k]);
        expect(dist(L.pts[0], endA)).toBeLessThan(1e-9); expect(dist(L.pts.at(-1), startB)).toBeLessThan(1e-9);
      }
    }
  });
  it('has one nucleosome-depleted region: 150 base pairs of straight, free DNA between the -1 and the +1 nucleosome', () => {
    const L = c.links.find(l => l.from === c.ndr.minus1 && l.to === c.ndr.plus1);
    expect(c.ndr.bp).toBe(NDR_BP);
    expect(L.pts.length).toBe(NDR_BP + 2);                       // the wrapped end of -1, 150 free pairs, the wrapped start of +1
    const ends = dist(L.pts[1], L.pts.at(-2)), path = (NDR_BP - 1) * 0.34;
    expect(ends / path).toBeGreaterThan(0.97);                    // straight (the last pairs near the nucleosome change their rise smoothly)
    expect(path).toBeGreaterThan(48); expect(path).toBeLessThan(54);
    expect(c.links.filter(l => l.pts.length > 100).length).toBe(1);
  });
  it('template(0, 13) is the nucleosome level\'s own geometry: 147 wrapped pairs and 13 of linker', () => {
    const t = template(0, 13);
    expect(t.n).toBe(147 + 13); expect(t.wrap).toEqual([0, 146]);
  });

  it('adds to a chain without moving it: the base chain\'s nucleosomes, strands and links are kept as they are, the new strands are long enough and lie clear of everything', () => {
    const wide = { min: [-110, -140, -90], max: [150, 140, -8] };
    const e = chain({ ...opts, base: c, box: wide, seed: 'small-more', maxNuc: c.nucleosomes.length + 160, packed: 0.4, open: 0.1, slack: 0.3, minStrand: 4, tailPairs: 12 });
    c.nucleosomes.forEach((n, i) => expect(e.nucleosomes[i]).toBe(n));
    expect(e.nucleosomes.length).toBeGreaterThan(c.nucleosomes.length + 20);
    expect(e.strands.slice(0, c.strands.length)).toEqual(c.strands);
    expect(e.links.slice(0, c.links.length)).toEqual(c.links);
    for (const st of e.strands.slice(c.strands.length)) { expect(st.length).toBeGreaterThanOrEqual(4); expect(st.every(i => i >= c.nucleosomes.length)).toBe(true); }
    expect(e.ndr).toEqual(c.ndr); expect(e.rings.length).toBe(c.rings.length); expect(e.polII).toBe(c.polII);
    // nothing overlaps (a disc is 11 x 5.5 nm), new with old or new with new
    const N = e.nucleosomes, adj = new Set(); for (const ids of e.strands) for (let k = 0; k + 1 < ids.length; k++) adj.add(Math.min(ids[k], ids[k + 1]) + ',' + Math.max(ids[k], ids[k + 1]));
    let overlaps = 0;
    for (let i = c.nucleosomes.length; i < N.length; i++) for (let j = 0; j < i; j++) {
      if (dist(N[i].t, N[j].t) > 12.5) continue;
      const m = (adj.has(j + ',' + i) ? -1.3 : CLEAR) + 1e-6;
      if (N[i].samples.some(q => inDisc(q, N[j].t, N[j].axis, m)) || N[j].samples.some(q => inDisc(q, N[i].t, N[i].axis, m))) overlaps++;
    }
    expect(overlaps).toBe(0);
    // the new strands have short free ends
    const fresh = e.links.slice(c.links.length).filter(l => l.from === null || l.to === null);
    for (const l of fresh) expect(l.pts.length).toBeLessThanOrEqual(12 + 24 + 2);
    // and the same call again gives the same chain
    const f = chain({ ...opts, base: c, box: wide, seed: 'small-more', maxNuc: c.nucleosomes.length + 160, packed: 0.4, open: 0.1, slack: 0.3, minStrand: 4, tailPairs: 12 });
    expect(f.nucleosomes.length).toBe(N.length); f.nucleosomes.forEach((n, i) => expect(n.t).toEqual(N[i].t));
  });
});
