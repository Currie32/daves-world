// Each medicine, alone, must lower the model's settled systolic pressure by
// about the trial average (Law 2003: 9.1 mmHg); combinations should add up.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TREATMENTS, TRIAL_AVERAGE, treatmentTargets } from './treatments';
import CONDITIONS, { VIEWS } from './conditions';
import { LEVELS } from './ladder';
import SOURCES from './sources';
import { loadEngine } from './engine';
import { beatNumbers } from './measures';

let engine;
let controls;
beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url));
  engine = await loadEngine(readFileSync(wasm));
  controls = engine.metadata.controls;
});

const htn = CONDITIONS.find(c => c.id === 'hypertension');
const base = () => ({ ...Object.fromEntries(controls.map(c => [c.key, c.default])), [htn.control]: htn.levels[1].value });
function settle(targets) {
  engine.reset();
  for (const [k, v] of Object.entries(targets)) engine.setControl(k, v);
  return beatNumbers(engine.advance(100), engine.lastBeat());
}

describe('treatments (static)', () => {
  it('reference real levers, views, ladder levels and sources', () => {
    const levelIds = LEVELS.map(l => l.id);
    expect(TREATMENTS.map(t => t.id)).toEqual(['thiazide', 'ace-inhibitor', 'arb', 'ccb', 'beta-blocker']);
    for (const t of TREATMENTS) {
      expect(controls.map(c => c.key), t.id).toContain(t.lever.control);
      expect(VIEWS, t.id).toHaveProperty(t.view);
      for (const l of t.levels) expect(levelIds, t.id).toContain(l);
      for (const m of t.mechanism.matchAll(/\[@([^\]]+)\]/g)) expect(SOURCES, t.id).toHaveProperty(m[1]);
    }
    expect(SOURCES).toHaveProperty(TRIAL_AVERAGE.source);
  });

  it('treatmentTargets applies and clamps levers', () => {
    const b = { systemic_resistance: 1.8, heart_rate: 60, blood_volume_change: 0 };
    expect(treatmentTargets(b, [], controls)).toEqual(b);
    const t = treatmentTargets(b, ['ace-inhibitor', 'thiazide', 'beta-blocker'], controls);
    expect(t.systemic_resistance).toBeCloseTo(1.8 * 0.899, 6);
    expect(t.blood_volume_change).toBe(-386);
    expect(t.heart_rate).toBe(52.7);
    expect(treatmentTargets({ heart_rate: 60 }, ['beta-blocker'], [{ key: 'heart_rate', min: 55, max: 80 }]).heart_rate).toBe(55);
  });
});

describe('treatments (engine)', () => {
  it.each(TREATMENTS.map(t => [t.id]))('%s alone lowers systolic pressure by about 9.1 mmHg', id => {
    const b = settle(base());
    const n = settle(treatmentTargets(base(), [id], controls));
    const drop = b.sys - n.sys;
    console.log(`${id}: systolic -${drop.toFixed(2)}, diastolic -${(b.dia - n.dia).toFixed(2)}`);
    expect(drop).toBeGreaterThanOrEqual(8.6);
    expect(drop).toBeLessThanOrEqual(9.6);
  }, { timeout: 60000 });

  it.each([[['ace-inhibitor', 'thiazide']], [['ccb', 'beta-blocker']]])('%j: effects add up (>= 0.8 of the sum)', ids => {
    const b = settle(base());
    const single = ids.map(id => b.sys - settle(treatmentTargets(base(), [id], controls)).sys);
    const both = b.sys - settle(treatmentTargets(base(), ids, controls)).sys;
    const sum = single[0] + single[1];
    console.log(`${ids.join(' + ')}: combined -${both.toFixed(2)} vs sum ${sum.toFixed(2)} (ratio ${(both / sum).toFixed(3)})`);
    expect(both).toBeGreaterThanOrEqual(0.8 * sum);
  }, { timeout: 120000 });
});
