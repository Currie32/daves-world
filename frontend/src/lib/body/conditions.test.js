// Every severity step must land, once the model settles, in the category it
// is named after; conditions must reference real controls, readouts,
// views and sources; tours must use real readouts.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import CONDITIONS, { TREND_KEYS, VIEWS } from './conditions';
import { FIGURES } from './figures';
import SOURCES from './sources';
import { loadEngine } from './engine';
import { beatNumbers } from './measures';
import { bpCategoryEsc2024, efCategoryEsc2021 } from './clinical';

let engine;
let controls;
beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url));
  engine = await loadEngine(readFileSync(wasm));
  controls = Object.fromEntries(engine.metadata.controls.map(c => [c.key, c]));
});

// From a fresh start with the condition applied, run the 100 s warm-up the
// page uses (the model needs ~100 beats to settle).
function settle(key, value) {
  engine.reset();
  engine.setControl(key, value);
  const samples = engine.advance(100);
  return beatNumbers(samples, engine.lastBeat());
}

describe('conditions', () => {
  it('reference real controls, views, readouts and sources', () => {
    const cite = text => { for (const m of (text || '').matchAll(/\[@([^\]]+)\]/g)) expect(SOURCES, text.slice(0, 40)).toHaveProperty(m[1]); };
    for (const c of CONDITIONS) {
      for (const k of c.watch) expect(TREND_KEYS, `${c.id}: ${k}`).toHaveProperty(k);
      cite(c.note);
      expect(c.tour.length, c.id).toBeGreaterThan(1);
      for (const st of c.tour) {
        expect(VIEWS, `${c.id}: ${st.title}`).toHaveProperty(st.view);
        if (st.do) expect(['healthy', 'disease']).toContain(st.do);
        if (st.figure) expect(FIGURES, `${c.id}: ${st.title}`).toHaveProperty(st.figure);
        if (st.do === 'disease') expect(c.levels, c.id).toBeDefined();
        for (const k of st.key || []) expect(TREND_KEYS, `${c.id}: ${k}`).toHaveProperty(k);
        cite(st.text);
      }
      if (!c.levels) continue;
      expect(controls, c.id).toHaveProperty(c.control);
      for (const l of c.levels) {
        expect(l.value).toBeGreaterThanOrEqual(controls[c.control].min);
        expect(l.value).toBeLessThanOrEqual(controls[c.control].max);
        if (l.graded) expect(SOURCES, `${c.id} ${l.label}`).toHaveProperty(l.source);
      }
    }
  });

  it('every condition tour visits the condition', () => {
    for (const c of CONDITIONS) if (c.levels) expect(c.tour.some(st => st.do === 'disease'), c.id).toBe(true);
  });

  for (const c of CONDITIONS) {
    for (const l of c.levels || []) {
      it(`${c.name}, ${l.label}: lands in its category`, () => {
        const n = settle(c.control, l.value);
        const { bp, ef, key, min, max } = l.check;
        if (bp) expect(bpCategoryEsc2024(n.sys, n.dia).key).toBe(bp);
        if (ef) expect(efCategoryEsc2021(n.ef).key).toBe(ef);
        if (key && min != null) expect(n[key]).toBeGreaterThanOrEqual(min);
        if (key && max != null) expect(n[key]).toBeLessThan(max);
      }, 30000);
    }
  }

  it('the healthy model (60/min) has non-elevated blood pressure and preserved EF', () => {
    engine.reset();
    const n = beatNumbers(engine.advance(100), engine.lastBeat());
    expect(bpCategoryEsc2024(n.sys, n.dia).key).toBe('non_elevated');
    expect(efCategoryEsc2021(n.ef).key).toBe('preserved');
  }, 30000);
});
