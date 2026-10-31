import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine';
import { lastBeat } from './clinical';
import { beatStats, relativeOpening, jetSpeed, poiseuilleRadiusRatio, widthRatio } from './closeups';

let engine;
beforeAll(async () => {
  engine = await loadEngine(readFileSync(fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url))));
});

function stats(set = {}) {
  engine.reset();
  for (const [k, v] of Object.entries(set)) engine.setControl(k, v);
  const s = engine.advance(75);
  return beatStats(lastBeat(s, 60 / engine.lastBeat().heart_rate_bpm));
}

describe('relations', () => {
  it('Poiseuille: half the radius is 16× the resistance (OpenStax §20.2 example)', () => {
    expect(poiseuilleRadiusRatio(16)).toBeCloseTo(0.5, 12);
    expect(poiseuilleRadiusRatio(1 / 16)).toBeCloseTo(2, 12);
  });
  it('simplified Bernoulli: 64 mmHg ↔ 4 m/s', () => {
    expect(jetSpeed(64)).toBeCloseTo(4, 12);
  });
  it('width scales with the square root of volume', () => {
    expect(widthRatio(400, 100)).toBeCloseTo(2, 12);
  });
});

describe('model close-ups', () => {
  let healthy;
  beforeAll(() => { healthy = stats(); }, 30000);

  it('healthy compared with itself opens 100%', () => {
    expect(relativeOpening(healthy.av, healthy.av)).toBeCloseTo(1, 12);
  });

  it('a narrowed aortic valve opens much less and its jet is faster', () => {
    const as = stats({ aortic_valve_resistance: 12 });
    expect(relativeOpening(as.av, healthy.av)).toBeLessThan(0.5);
    expect(jetSpeed(as.av.peakGrad)).toBeGreaterThan(jetSpeed(healthy.av.peakGrad) * 1.5);
  }, 30000);

  it('a narrowed mitral valve opens less', () => {
    const ms = stats({ mitral_valve_resistance: 5 });
    expect(relativeOpening(ms.mv, healthy.mv)).toBeLessThan(0.7);
  }, 30000);

  it('blood loss leaves the veins narrower', () => {
    const bl = stats({ blood_volume_change: -600 });
    expect(widthRatio(bl.v_vc, healthy.v_vc)).toBeLessThan(1);
  }, 30000);
});
