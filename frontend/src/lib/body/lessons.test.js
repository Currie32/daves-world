// Lesson content is data; check it is internally consistent and only uses
// sources, controls and readouts that exist.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import LESSONS from './lessons';
import SOURCES from './sources';
import { loadEngine } from './engine';
import { MEASURES } from './measures';

let controls;
beforeAll(async () => {
  const wasm = fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url));
  controls = Object.fromEntries((await loadEngine(readFileSync(wasm))).metadata.controls.map(c => [c.key, c]));
});

describe('lessons', () => {
  it('have unique ids and at least one step', () => {
    const ids = LESSONS.map(l => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of LESSONS) expect(l.steps.length).toBeGreaterThan(0);
  });

  it('cite only sources that exist', () => {
    for (const l of LESSONS) {
      for (const s of l.steps) {
        for (const m of s.text.matchAll(/\[@([^\]]+)\]/g)) {
          for (const key of m[1].split(',')) expect(SOURCES, `${l.id}: ${key}`).toHaveProperty(key.trim());
        }
      }
    }
  });

  it('set only real controls, within their allowed range', () => {
    for (const l of LESSONS) {
      if (l.control) expect(controls, l.id).toHaveProperty(l.control);
      for (const s of l.steps) {
        for (const a of s.actions || []) {
          for (const [key, value] of Object.entries(a.set || {})) {
            const c = controls[key];
            expect(c, `${l.id}: ${key}`).toBeDefined();
            expect(value).toBeGreaterThanOrEqual(c.min);
            expect(value).toBeLessThanOrEqual(c.max);
          }
        }
      }
    }
  });

  it('highlight only readouts the page computes', () => {
    for (const l of LESSONS) {
      for (const s of l.steps) {
        for (const m of s.measures || []) expect(MEASURES, `${l.id}: ${m}`).toHaveProperty(m);
      }
    }
  });
});
