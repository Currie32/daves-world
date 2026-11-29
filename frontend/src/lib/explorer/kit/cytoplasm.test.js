import { describe, it, expect } from 'vitest';
import { createRng } from '../rng.js';
import { growPolysomes, grainPoints, ballGrid, segmentGrid, RIBO_R, POLY_SPACING } from './cytoplasm.js';
import { LAYOUT, CROWD_N, makeCrowd, cellSd } from '../places/neuronCell.js';
import { SOMA } from './pyramidal.js';

const dist = (a, i, b, j) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]);

describe('cytoplasm kit (pure)', () => {
  it('grows polysomes: curved chains of 30-40 nm spacing, no overlaps, deterministic', () => {
    const run = () => { const rng = createRng('t-poly'), sr = createRng('t-seed'); return growPolysomes({ rng, seed: () => [sr.range(0, 4), sr.range(0, 4), sr.range(0, 4)], free: () => true, total: 300 }); };
    const a = run(), b = run();
    expect(Array.from(a.p)).toEqual(Array.from(b.p));
    expect(a.p.length / 3).toBeGreaterThanOrEqual(300);
    const grid = ballGrid(); for (let i = 0; i < a.p.length; i += 3) { expect(grid.hits(a.p[i], a.p[i + 1], a.p[i + 2], RIBO_R)).toBe(false); grid.add(a.p[i], a.p[i + 1], a.p[i + 2], RIBO_R); }
    for (const [first, n] of a.chains) {
      expect(n).toBeLessThanOrEqual(12);
      for (let k = 1; k < n; k++) { const d = dist(a.p, (first + k) * 3, a.p, (first + k - 1) * 3); expect(d).toBeGreaterThan(0.028); expect(d).toBeCloseTo(POLY_SPACING, 3); }
    }
  });
  it('the segment grid finds the gap to a filament', () => {
    const g = segmentGrid(); g.addPolyline([[0, 0, 0], [3, 0, 0]], 0.0125);
    expect(g.gap(1.5, 0.1, 0, 0.014)).toBeCloseTo(0.1 - 0.0125 - 0.014, 6);
    expect(g.gap(1.5, 5, 0, 0)).toBe(Infinity);
  });
  it('the grain only keeps points that are free', () => {
    const p = grainPoints({ rng: createRng('t-grain'), n: 200, box: [0, 1, 0, 1, 0, 1], free: q => q[0] < 0.5 });
    expect(p.length / 3).toBe(200); for (let i = 0; i < p.length; i += 3) expect(p[i]).toBeLessThan(0.5);
  });
});

describe('the crowd in "Inside a neuron"', () => {
  const C = LAYOUT.crowd, N = C.p.length / 3;
  it('is deterministic, within budget, and starts from its own random stream', () => {
    const again = makeCrowd(LAYOUT);
    expect(Array.from(again.p)).toEqual(Array.from(C.p));
    expect(N).toBeGreaterThan(0.95 * CROWD_N); expect(N).toBeLessThanOrEqual(CROWD_N + 12);
    expect(N * 20).toBeLessThanOrEqual(200000);   // 20 triangles each
  });
  it('has polysome chains of 4 to 12 (some shorter where a chain ran into something) and a few single ribosomes', () => {
    const lens = C.chains.map(c => c[1]);
    expect(Math.max(...lens)).toBeLessThanOrEqual(12);
    expect(lens.filter(n => n >= 4).length).toBeGreaterThan(0.6 * lens.length);
    expect(lens.filter(n => n === 1).length).toBeGreaterThan(20);
  });
  it('no two overlap (28 nm) and every one is behind the cut plane and inside the cell (the soma or a branch)', () => {
    const grid = ballGrid(); let bad = 0, front = 0, out = 0;
    for (let i = 0; i < C.p.length; i += 3) {
      if (grid.hits(C.p[i], C.p[i + 1], C.p[i + 2], RIBO_R)) bad++;
      grid.add(C.p[i], C.p[i + 1], C.p[i + 2], RIBO_R);
      if (C.p[i + 2] > -0.03) front++;
      if (!C.free([C.p[i], C.p[i + 1], C.p[i + 2]], RIBO_R) && cellSd(C.p[i], C.p[i + 1], C.p[i + 2]) > -0.05 && Math.hypot(C.p[i], C.p[i + 1]) < 3) out++;
    }
    expect(bad).toBe(0); expect(front).toBe(0); expect(out).toBe(0);
  });
  it('keeps clear of every mitochondrion, lysosome, vesicle, the nucleus, the rough ER, the filaments and the smooth ER', () => {
    const grid = ballGrid(); for (let i = 0; i < C.p.length; i += 3) grid.add(C.p[i], C.p[i + 1], C.p[i + 2], RIBO_R);
    const segD = (p, a, b) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9; let t = ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - by * t, p[2] - a[2] - bz * t); };
    let bad = [];
    for (let i = 0; i < C.p.length; i += 5 * 3) {
      const p = [C.p[i], C.p[i + 1], C.p[i + 2]];
      for (const m of LAYOUT.mitos) { const a = [m.p[0] - m.dir[0] * m.L / 2, m.p[1] - m.dir[1] * m.L / 2, m.p[2] - m.dir[2] * m.L / 2], b = [m.p[0] + m.dir[0] * m.L / 2, m.p[1] + m.dir[1] * m.L / 2, m.p[2] + m.dir[2] * m.L / 2]; if (segD(p, a, b) < m.w / 2 + RIBO_R) bad.push('mito'); }
      for (const l of LAYOUT.lyso) if (Math.hypot(l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]) < l.r + RIBO_R) bad.push('lyso');
      for (const v of [...LAYOUT.vesicles, ...LAYOUT.golgiVes]) if (Math.hypot(v.p[0] - p[0], v.p[1] - p[1], v.p[2] - p[2]) < v.r + RIBO_R) bad.push('vesicle');
      for (const [list, rad] of [[LAYOUT.mts, 0.0125], [LAYOUT.nfs, 0.005]]) for (const f of list) for (let k = 0; k < f.pts.length - 1; k++) if (Math.abs(f.pts[k][0] - p[0]) < 1 && Math.abs(f.pts[k][1] - p[1]) < 1 && segD(p, f.pts[k], f.pts[k + 1]) < rad + RIBO_R + 0.05 - 1e-9) bad.push('filament');
      for (const t of LAYOUT.ser) for (let k = 0; k < t.length - 1; k++) if (Math.abs(t[k][0] - p[0]) < 1 && Math.abs(t[k][1] - p[1]) < 1 && segD(p, t[k], t[k + 1]) < 0.028 + RIBO_R) bad.push('ser');
      for (const s of LAYOUT.stacks) { const d = [p[0] - s.c[0], p[1] - s.c[1], p[2] - s.c[2]], h = d[0] * s.n[0] + d[1] * s.n[1] + d[2] * s.n[2]; if (Math.abs(h) < (s.nSh - 1) * s.gap / 2 + 0.1 && Math.hypot(d[0] - s.n[0] * h, d[1] - s.n[1] * h, d[2] - s.n[2] * h) < s.R) bad.push('stack'); }
      const c = SOMA.nucleus.c; if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < Math.min(...SOMA.nucleus.r) * 0.7) bad.push('nucleus');
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});
