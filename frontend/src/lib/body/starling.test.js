// The Frank–Starling curves in src/data/body/starling.json come from the
// engine (scripts/starling.mjs); check they still match it and show the
// Frank–Starling relation (OpenStax A&P 2e §19.4).
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine';
import CONDITIONS from './conditions';
import STARLING from '../../data/body/starling.json';
import { point } from '../../../scripts/starling.mjs';

let engine;
beforeAll(async () => {
  engine = await loadEngine(readFileSync(fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url))));
});

describe('Frank–Starling curves', () => {
  it('still match the engine (regenerate with node scripts/starling.mjs if not)', async () => {
    const hf = CONDITIONS.find(c => c.id === 'hfref');
    for (const [key, control, value, i] of [['healthy', null, 0, 3], ['hfref:2', hf.control, hf.levels[2].value, 0]]) {
      const p = await point(engine, control, value, STARLING.volumes_ml[i]);
      expect(p.edv, key).toBeCloseTo(STARLING.curves[key][i].edv, 1);
      expect(p.sv, key).toBeCloseTo(STARLING.curves[key][i].sv, 1);
    }
  }, 30000);

  it('rise: more filling, more stroke volume, on every curve', () => {
    for (const [key, pts] of Object.entries(STARLING.curves)) {
      for (let i = 1; i < pts.length; i++) {
        expect(pts[i].edv, key).toBeGreaterThan(pts[i - 1].edv);
        expect(pts[i].sv, key).toBeGreaterThan(pts[i - 1].sv);
      }
    }
  });

  it('cover every condition severity that changes the heart', () => {
    for (const c of CONDITIONS) {
      if (!c.levels || c.control === 'blood_volume_change') continue;
      c.levels.forEach((_, i) => expect(STARLING.curves, `${c.id}:${i}`).toHaveProperty(`${c.id}:${i}`));
    }
  });
});
