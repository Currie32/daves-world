import { describe, it, expect } from 'vitest';
import { rampValue } from './ramp';

describe('rampValue', () => {
  it('ends exactly on the target, even where interpolation rounds below it', () => {
    // 1 + 1 × (0.2 − 1) = 0.19999999999999996 in floating point
    expect(1 + 1 * (0.2 - 1)).toBeLessThan(0.2);
    expect(rampValue(1, 0.2, 1, 0.2, 1.5)).toBe(0.2);
  });
  it('never leaves the control’s range part-way', () => {
    for (let k = 0; k <= 1; k += 0.001) {
      const v = rampValue(1, 0.2, k, 0.2, 1.5);
      expect(v).toBeGreaterThanOrEqual(0.2);
      expect(v).toBeLessThanOrEqual(1.5);
    }
  });
  it('starts at the starting value', () => {
    expect(rampValue(1, 0.2, 0, 0.2, 1.5)).toBe(1);
  });
});
