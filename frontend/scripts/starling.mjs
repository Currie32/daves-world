// Frank–Starling curves from the circulation model: stroke volume against
// end-diastolic volume as blood volume is changed, for the healthy model and
// every severity step of every condition. Writes src/data/body/starling.json.
// Run: node scripts/starling.mjs  (re-run after changing the engine;
// src/lib/body/starling.test.js checks the file still matches the engine).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine } from '../src/lib/body/engine.js';
import CONDITIONS from '../src/lib/body/conditions.js';

export const VOLUMES = [-600, -400, -200, 0, 200, 400, 600];
export const SETTLE_S = 60;

export async function point(engine, control, value, dv) {
  engine.reset();
  if (control) engine.setControl(control, value);
  if (dv) engine.setControl('blood_volume_change', dv);
  engine.advance(SETTLE_S);
  const b = engine.lastBeat();
  return { dv, edv: +b.lv_edv_ml.toFixed(2), sv: +b.stroke_volume_ml.toFixed(2) };
}

async function main() {
  const root = new URL('../', import.meta.url);
  const engine = await loadEngine(readFileSync(fileURLToPath(new URL('public/engine/engine.wasm', root))));
  const curves = { healthy: [] };
  for (const dv of VOLUMES) curves.healthy.push(await point(engine, null, 0, dv));
  for (const c of CONDITIONS) {
    if (!c.levels || c.control === 'blood_volume_change') continue;
    for (const [i, l] of c.levels.entries()) {
      const key = `${c.id}:${i}`;
      curves[key] = [];
      for (const dv of VOLUMES) curves[key].push(await point(engine, c.control, l.value, dv));
      console.log(key, curves[key].map(p => `${p.edv}/${p.sv}`).join(' '));
    }
  }
  const doc = {
    generated_by: 'frontend/scripts/starling.mjs',
    method: `Model settled for ${SETTLE_S} s at each total blood volume change (mL); LV end-diastolic volume and stroke volume of the last beat.`,
    heart_rate_bpm: engine.lastBeat().heart_rate_bpm,
    volumes_ml: VOLUMES,
    curves,
  };
  writeFileSync(fileURLToPath(new URL('src/data/body/starling.json', root)), JSON.stringify(doc, null, 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
