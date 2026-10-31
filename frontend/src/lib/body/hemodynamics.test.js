import { describe, it, expect } from 'vitest';
import { jetSpeed, poiseuilleRadiusRatio, valveAreaRatio } from './hemodynamics';

describe('hemodynamic relations', () => {
  it('Poiseuille: half the radius is 16× the resistance (OpenStax §20.2 example)', () => {
    expect(poiseuilleRadiusRatio(16)).toBeCloseTo(0.5, 12);
    expect(poiseuilleRadiusRatio(1 / 16)).toBeCloseTo(2, 12);
  });
  it('simplified Bernoulli: 64 mmHg ↔ 4 m/s', () => {
    expect(jetSpeed(64)).toBeCloseTo(4, 12);
  });
  it('Gorlin at equal flow: 4× the valve resistance halves the opening area', () => {
    expect(valveAreaRatio(4)).toBeCloseTo(0.5, 12);
    expect(valveAreaRatio(1)).toBe(1);
  });
});
