import { describe, it, expect } from 'vitest';
import { pixelSize, switchDistance, sizeInPixels, lodFor, ditherFactor, ditherCoverage, ERROR_PX_ATOMS, DITHER, HYSTERESIS } from './lod.js';

describe('pixel rule', () => {
  it('pixelSize is linear in distance and inverse to the view height', () => {
    expect(pixelSize(20, 35, 900)).toBeCloseTo(2 * pixelSize(10, 35, 900), 12);
    expect(pixelSize(10, 35, 450)).toBeCloseTo(2 * pixelSize(10, 35, 900), 12);
    expect(pixelSize(1, 45, 900)).toBeCloseTo(2 * Math.tan(Math.PI / 8) / 900, 12);   // the figure in the plan (0.00092 at 45 degrees)
  });
  it('switchDistance is the distance where the feature is errorPx pixels', () => {
    for (const [fov, h, e] of [[35, 900, 1], [45, 1800, 1], [35, 900, ERROR_PX_ATOMS]]) {
      const d = switchDistance(0.34, e, fov, h);
      expect(sizeInPixels(0.34, d, fov, h)).toBeCloseTo(e, 9);
      expect(pixelSize(d, fov, h) * e).toBeCloseTo(0.34, 9);
    }
  });
  it('4 px switches 4 times nearer than 1 px; a lower render height moves it nearer', () => {
    expect(switchDistance(1, 1, 35, 900)).toBeCloseTo(4 * switchDistance(1, 4, 35, 900), 9);
    expect(switchDistance(1, 1, 35, 450)).toBeCloseTo(switchDistance(1, 1, 35, 900) / 2, 9);
  });
  it('a 0.34 nm atom is 4 px at about 90 nm for the 45 degree view in the plan (900 px)', () => {
    expect(switchDistance(0.34, 4, 45, 900)).toBeGreaterThan(80);
    expect(switchDistance(0.34, 4, 45, 900)).toBeLessThan(100);
  });
});

describe('lodFor', () => {
  const T = [100, 400];
  it('is always full detail nearer than the first threshold, for every id and any previous level', () => {
    for (let id = 0; id < 500; id++) for (const prev of [0, 1, 2]) {
      expect(lodFor(99.99, T, prev, id)).toBe(0);
      expect(lodFor(1e-6, T, prev, id)).toBe(0);
    }
  });
  it('is always coarsest beyond every threshold plus the dither band and the hysteresis', () => {
    const far = 400 * (1 + DITHER) * (1 + HYSTERESIS) + 1;
    for (let id = 0; id < 500; id++) expect(lodFor(far, T, 0, id)).toBe(2);
  });
  it('a simplified instance returns to full exactly at the threshold; a full one waits (hysteresis)', () => {
    expect(lodFor(100, T, 1, 3)).toBe(1);
    expect(lodFor(99.9, T, 1, 3)).toBe(0);
    expect(lodFor(100, T, 0, 3)).toBe(0);
    expect(lodFor(100 * (1 + DITHER) * (1 + HYSTERESIS) + 0.01, T, 0, 3)).toBe(1);
  });
  it('dither spreads the instances over the band: some are simplified at 110, most at 125, all at 135', () => {
    const n = 2000;
    const frac = d => { let c = 0; for (let id = 0; id < n; id++) if (lodFor(d, [100], 1, id) === 1) c++; return c / n; };
    expect(frac(100)).toBe(1);   // already simplified instances stay simplified at the threshold (coming from far)
    const fresh = d => { let c = 0; for (let id = 0; id < n; id++) if (lodFor(d, [100], 0, id) === 1) c++; return c / n; };
    expect(fresh(112)).toBe(0);
    expect(fresh(120)).toBeGreaterThan(0);
    expect(fresh(120)).toBeLessThan(1);
    expect(fresh(100 * 1.2 * 1.12 + 0.01)).toBe(1);
    expect(fresh(125)).toBeLessThan(fresh(130));
  });
  it('is monotone in distance for a fresh instance', () => {
    let last = 0;
    for (let d = 1; d < 800; d += 0.5) { const l = lodFor(d, T, 0, 7); expect(l).toBeGreaterThanOrEqual(last); last = l; }
  });
  it('ditherFactor is stable, in [0, 1) and spread', () => {
    expect(ditherFactor(42, 1)).toBe(ditherFactor(42, 1));
    expect(ditherFactor(42, 0)).not.toBe(ditherFactor(42, 1));
    let s = 0; const bins = new Array(10).fill(0);
    for (let i = 0; i < 10000; i++) { const f = ditherFactor(i); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(1); s += f; bins[Math.floor(f * 10)]++; }
    expect(s / 10000).toBeGreaterThan(0.48); expect(s / 10000).toBeLessThan(0.52);
    for (const b of bins) expect(b).toBeGreaterThan(800);
  });
  it('ditherCoverage ramps 0 to 1 over the last 20 percent', () => {
    expect(ditherCoverage(100, 100)).toBe(0);
    expect(ditherCoverage(110, 100)).toBeCloseTo(0.5, 9);
    expect(ditherCoverage(120, 100)).toBe(1);
    expect(ditherCoverage(50, 100)).toBe(0);
  });
});
