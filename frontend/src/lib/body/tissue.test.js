// Wall stress must move the way the physics says, and every remodelling
// profile must cite real sources and say which of its numbers are measured.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine';
import { lastBeat } from './clinical';
import SOURCES from './sources';
import { fibreStress, wallStress, MMHG_TO_KPA, TISSUE, tissueFor } from './tissue';

let engine;
beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url));
  engine = await loadEngine(readFileSync(wasm));
});

// settle from a fresh start (as the page does), then take one beat's stress
function stressWith(key, value) {
  engine.reset();
  if (key) engine.setControl(key, value);
  const s = engine.advance(100);
  return wallStress(lastBeat(s, 60 / engine.lastBeat().heart_rate_bpm));
}

describe('fibre stress', () => {
  it('is p × (1 + 3V/Vw)', () => {
    expect(fibreStress(100, 103, 103)).toBe(400);
  });
  it('wallStress converts mmHg to kPa', () => {
    const beat = [{ p_lv: 100, v_lv: 103 }, { p_lv: 10, v_lv: 120 }];
    const w = wallStress(beat);
    expect(w.systolic).toBeCloseTo(fibreStress(100, 103) * MMHG_TO_KPA, 9);
    expect(w.diastolic).toBeCloseTo(fibreStress(10, 120) * MMHG_TO_KPA, 9);
  });
});

describe('wall stress in the model', () => {
  it('rises with pressure overload and with a big weak ventricle', { timeout: 60000 }, () => {
    const h = stressWith();
    const hyp = stressWith('systemic_resistance', 2.2);
    const as = stressWith('aortic_valve_resistance', 12);
    const weak = stressWith('lv_contractility', 0.2);
    expect(hyp.systolic).toBeGreaterThan(h.systolic * 1.3);
    expect(as.systolic).toBeGreaterThan(h.systolic * 1.5);
    expect(weak.diastolic).toBeGreaterThan(h.diastolic);
  });
});

describe('tissue profiles', () => {
  it('cite real sources, and drawn values are flagged', () => {
    for (const [id, t] of Object.entries(TISSUE)) {
      for (const f of t.facts) if (f.source) expect(SOURCES, id).toHaveProperty(f.source);
      if (t.facts.some(f => !f.measured)) expect(t.facts.some(f => f.measured), id).toBe(true);
    }
  });
  it('healthy cells are 141 µm long, 7.5× longer than wide; dilated cells are 197 µm, same width', () => {
    const h = TISSUE.healthy;
    expect(h.cellLengthUm).toBe(141);
    expect(Math.abs(h.cellLengthUm / h.cellWidthUm - 7.5)).toBeLessThan(0.1);
    expect(TISSUE.hfref.cellLengthUm).toBe(197);
    expect(TISSUE.hfref.cellWidthUm).toBe(h.cellWidthUm);
  });
  it('falls back to healthy', () => {
    expect(tissueFor('nope')).toBe(TISSUE.healthy);
    expect(tissueFor('hfref')).toBe(TISSUE.hfref);
  });
});
