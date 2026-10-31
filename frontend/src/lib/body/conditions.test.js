// Every severity step must land, once the model settles, in the category it
// is named after; conditions must reference real controls, readouts,
// lessons and sources.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import CONDITIONS, { TREND_KEYS } from './conditions';
import { CLOSEUPS } from './closeups';
import LESSONS from './lessons';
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

// From a fresh start with the condition applied, run the 75 s warm-up the
// page uses (the model needs ~100 beats to settle).
function settle(key, value) {
  engine.reset();
  engine.setControl(key, value);
  const samples = engine.advance(75);
  return beatNumbers(samples, engine.lastBeat());
}

describe('conditions', () => {
  it('reference real controls, lessons, readouts and sources', () => {
    for (const c of CONDITIONS) {
      expect(controls, c.id).toHaveProperty(c.control);
      expect(LESSONS.map(l => l.id), c.id).toContain(c.lesson);
      for (const k of c.watch) expect(TREND_KEYS, `${c.id}: ${k}`).toHaveProperty(k);
      for (const k of c.closeups) expect(CLOSEUPS, `${c.id}: ${k}`).toHaveProperty(k);
      const text = [...c.mechanism, c.note || ''].join(' ');
      for (const m of text.matchAll(/\[@([^\]]+)\]/g)) expect(SOURCES, c.id).toHaveProperty(m[1]);
      for (const l of c.levels) {
        expect(l.value).toBeGreaterThanOrEqual(controls[c.control].min);
        expect(l.value).toBeLessThanOrEqual(controls[c.control].max);
        if (l.graded) expect(SOURCES, `${c.id} ${l.label}`).toHaveProperty(l.source);
      }
    }
  });

  for (const c of CONDITIONS) {
    for (const l of c.levels) {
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

  it('the healthy model has preserved EF and is below hypertension', () => {
    // its aortic diastolic (~79) makes it "elevated" (≥70) under ESC 2024
    engine.reset();
    const n = beatNumbers(engine.advance(75), engine.lastBeat());
    expect(bpCategoryEsc2024(n.sys, n.dia).key).not.toBe('hypertension');
    expect(efCategoryEsc2021(n.ef).key).toBe('preserved');
  }, 30000);
});
