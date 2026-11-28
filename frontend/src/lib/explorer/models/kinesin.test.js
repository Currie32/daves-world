// Tests for the kinesin and dynein walking models (models/kinesin.js). The tolerances were fixed before the results were looked at.
import { describe, it, expect } from 'vitest';
import { kinesinAt, kinesinSteps, kinesinSiteAt, dyneinAt, dyneinMoves, dyneinSummary, siteY, SLOW, STEP_NM, HEAD_STEP_NM, KIN, DYN } from './kinesin.js';

describe('kinesin walks hand over hand', () => {
  const w = kinesinSteps({ steps: 400 });
  it('every step is 8 nm for the centre of the molecule and 16 nm for the head that moves (svoboda-1993, yildiz-2004)', () => {
    expect(STEP_NM).toBe(8); expect(HEAD_STEP_NM).toBe(16);
    for (const c of w.recs.slice(0, 100)) {
      const before = kinesinAt(c.tSwing0 - 1e-6), after = kinesinAt(c.tSwing1 + 1e-6);
      expect(after.centre - before.centre).toBeCloseTo(8, 6);
      const moved = after.heads[c.head].y - before.heads[c.head].y, other = after.heads[1 - c.head].y - before.heads[1 - c.head].y;
      expect(moved).toBeCloseTo(16, 6); expect(other).toBeCloseTo(0, 6);
    }
  });
  it('the two heads alternate, and the heads are always one site (8 nm) apart when both are down', () => {
    w.recs.slice(0, 100).forEach((c, i) => expect(c.head).toBe(i % 2));
    for (let t = 0; t < 0.4; t += 0.0007) {
      const s = kinesinAt(t);
      if (s.swinging < 0) expect(Math.abs(s.heads[0].y - s.heads[1].y)).toBeCloseTo(8, 6);
    }
  });
  it('exactly one ATP binds per step', () => {
    const T = 0.4, done = kinesinAt(T).steps;
    const bound = w.recs.filter(c => c.tBind <= T).length;
    expect(done).toBeGreaterThan(20);
    expect(bound).toBe(done);   // steps completed = ATP bound before them
    // each step has one record, one binding time before its swing
    for (const c of w.recs) { expect(c.tBind).toBeLessThan(c.tSwing0); expect(c.tApproach).toBeLessThanOrEqual(c.tBind); }
    // the molecule drawn at an instant has at most one ATP approaching or bound on the front head plus one leaving
    for (let t = 0; t < 0.3; t += 0.0011) { const a = kinesinAt(t).atps; expect(a.length).toBeLessThanOrEqual(2); expect(a.filter(x => x.phase === 'approach' || x.phase === 'bound').length).toBeLessThanOrEqual(1); }
  });
  it('the mean real speed is a fraction of a micrometre a second, at most about 0.8 (howard-1989)', () => {
    const s0 = kinesinAt(0), T = 1.5, s1 = kinesinAt(T);
    const speed = (s1.centre - s0.centre) / T * 1e-3;   // um/s
    expect(speed).toBeGreaterThan(0.4); expect(speed).toBeLessThan(0.8);
  });
  it('in the picture (100x slowed) the walker makes about one step a second', () => {
    expect(SLOW).toBe(100);
    const n = kinesinAt(30 / SLOW).steps;   // one 30 s loop
    expect(n).toBeGreaterThan(18); expect(n).toBeLessThan(28);
  });
  it('is deterministic: the same time gives the same state, in any order, and a different seed gives a different walk', () => {
    const a = kinesinAt(0.123), b = kinesinAt(0.05), c = kinesinAt(0.123);
    expect(c).toEqual(a); expect(b.steps).toBeLessThan(a.steps);
    expect(kinesinSteps({ seed: 'other' }).recs[3].tStart).not.toBe(w.recs[3].tStart);
  });
  it('stalls in the Alzheimer layer: slower, with long pauses', () => {
    const healthy = kinesinAt(1).steps, ad = kinesinAt(1, { stall: true }).steps;
    expect(ad).toBeLessThan(healthy * 0.8);
    const longest = Math.max(...kinesinSteps({ stall: true, steps: 200 }).recs.map(c => c.tBind - c.tStart));
    expect(longest).toBeGreaterThanOrEqual(KIN.stallMin);
  });
  it('at a tau patch the walker waits, then lets go; afterwards it takes no more steps', () => {
    const o = { letGoSite: 12 };
    const w2 = kinesinSteps(o);
    expect(w2.release).toBeTruthy();
    const before = kinesinAt(w2.release.t - 1e-4, o), after = kinesinAt(w2.release.t + KIN.drift, o), late = kinesinAt(w2.release.t + 1, o);
    expect(Math.max(before.heads[0].site, before.heads[1].site)).toBe(12);
    expect(before.detached).toBe(null); expect(after.detached.u).toBeCloseTo(1, 6);
    expect(late.steps).toBe(before.steps); expect(late.heads.every(h => !h.bound)).toBe(true);
    expect(kinesinSiteAt(25, { })).toBeGreaterThan(5);
  });
  it('sites are 8 nm apart', () => { expect(siteY(1) - siteY(0)).toBe(8); });
});

describe('dynein walks towards the minus end, unevenly', () => {
  it('the mean direction is towards the minus end, with some back and side steps, and most forward steps are 8 nm (reck-peterson-2006)', () => {
    const s = dyneinSummary({}, 800);
    expect(s.net).toBeGreaterThan(0);                    // towards the minus end
    expect(s.back).toBeGreaterThan(20); expect(s.side).toBeGreaterThan(20);
    expect(s.back).toBeLessThan(s.fwd);
    expect(s.eight / s.fwd).toBeGreaterThan(0.5);
  });
  it('the heads keep 16 to 32 nm apart (the 13 nm rings never overlap) and never swap places', () => {
    const { recs } = dyneinMoves({ moves: 500 });
    for (const c of recs) { const [a, b] = c.heads, gap = Math.abs(a.n - b.n); expect(gap).toBeGreaterThanOrEqual(DYN.minGap); expect(gap).toBeLessThanOrEqual(DYN.maxGap); }
    let order = null;
    for (const c of recs) { const o = Math.sign(c.heads[0].n - c.heads[1].n); if (order !== null) expect(o).toBe(order); order = o; }
  });
  it('is deterministic and a pure function of time', () => {
    const a = dyneinAt(0.2), b = dyneinAt(0.05), c = dyneinAt(0.2);
    expect(c).toEqual(a); expect(b.t).toBe(0.05);
  });
  it('stalls in the Alzheimer layer', () => {
    const net = (o, T) => dyneinAt(T, o).centre - dyneinAt(0, o).centre;
    expect(Math.abs(net({ stall: true }, 1))).toBeLessThan(Math.abs(net({}, 1)) * 0.8 + 1);
  });
});
