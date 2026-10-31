import { describe, it, expect } from 'vitest';
import { RBC, rbcHalfThickness, rbcProfile } from './rbc';

describe('red blood cell shape (Evans & Fung 1972)', () => {
  it('has a diameter within OpenStax’s 7–8 µm', () => {
    expect(RBC.D0).toBeGreaterThanOrEqual(7);
    expect(RBC.D0).toBeLessThanOrEqual(8);
  });
  it('is thin in the centre (~0.8 µm) and plump at the rim (~2.6 µm)', () => {
    expect(2 * rbcHalfThickness(0)).toBeCloseTo(0.81, 1);
    let max = 0;
    for (let r = 0; r < RBC.D0 / 2; r += 0.01) max = Math.max(max, 2 * rbcHalfThickness(r));
    expect(max).toBeGreaterThan(2.4);
    expect(max).toBeLessThan(2.7);
  });
  it('is biconcave: thicker away from the centre than at it', () => {
    expect(rbcHalfThickness(2.5)).toBeGreaterThan(rbcHalfThickness(0));
  });
  it('gives a closed profile from rim to rim', () => {
    const p = rbcProfile(10);
    expect(p[0][0]).toBeCloseTo(0, 9);
    expect(p[p.length - 1][0]).toBeCloseTo(0, 9);
  });
});
