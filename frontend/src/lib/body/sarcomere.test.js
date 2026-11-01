import { describe, it, expect } from 'vitest';
import { fibreStretch, sarcomereLength, overlap, SARCOMERE } from './sarcomere';

describe('sarcomere length from LV volume (Arts 1991 one-fibre model)', () => {
  it('is the reference length at the reference volume', () => {
    expect(fibreStretch(118, 118)).toBe(1);
    expect(sarcomereLength(118, 118)).toBeCloseTo(SARCOMERE.SL_REF_UM, 12);
  });
  it('shortens by roughly a fifth over a healthy beat (EDV 118 → ESV 42 mL)', () => {
    const s = 1 - sarcomereLength(42, 118) / sarcomereLength(118, 118);
    expect(s).toBeGreaterThan(0.12);
    expect(s).toBeLessThan(0.25);
  });
  it('a dilated, weak ventricle shortens much less (EDV 141 → ESV 103 mL)', () => {
    const healthy = 1 - sarcomereLength(42, 118) / sarcomereLength(118, 118);
    const weak = 1 - sarcomereLength(103, 118) / sarcomereLength(141, 118);
    expect(weak).toBeLessThan(healthy / 2);
  });
  it('has thin and thick filaments overlapping at normal lengths', () => {
    expect(overlap(2.2)).toBeGreaterThan(0);
    expect(overlap(4.0)).toBe(0);
  });
});
