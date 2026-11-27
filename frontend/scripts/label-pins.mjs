// Makes the label pins: npm run labels:pins [placeId...] [--force]
// For every label of the given places (all places when none is named) it finds a point that is in view and visible, at both check
// times of the label's step and at every reference view size (src/lib/explorer/labelSizes.json), and writes it to
// src/lib/explorer/pins/<placeId>.json. A pin that is already there and still good is kept unless --force. Labels with a fixed
// point (`at`) need no pin. See src/lib/explorer/SPEC.md, "Labels".
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as registry from '../src/lib/explorer/registry.js';
import { loadLevelsForNode } from '../src/lib/explorer/levels/node.js';
import * as LB from '../src/lib/explorer/labels.js';
import { buildRig, planViews, showView, viewSizes, labelProblem } from '../src/lib/explorer/labelRig.js';

const args = process.argv.slice(2), force = args.includes('--force');
const wanted = args.filter(a => !a.startsWith('--'));
await loadLevelsForNode();
const dir = fileURLToPath(new URL('../src/lib/explorer/pins/', import.meta.url));
const MAX_CANDIDATES = 24;

const pinKey = p => JSON.stringify([p.part, p.mesh, p.instance ?? -1, p.at]);
const tag = (view, ti) => `t=${view.times[ti].toFixed(2)} (${view.size[0]}x${view.size[1]})`;

function pinPlace(id) {
  const rig = buildRig(id), { ctx } = rig;
  const file = `${dir}${id}.json`;
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).pins : {};
  const sizes = viewSizes(rig.place), plans = sizes.map(s => planViews(rig, s.view));
  const pins = {}, lines = [];
  const nViews = plans[0]?.length || 0;
  for (let vi = 0; vi < nViews; vi++) {
    const views = plans.map(pl => pl[vi]), key = views[0].key;
    const contexts = []; views.forEach((v, si) => v.times.forEach((_, ti) => contexts.push([v, ti])));
    const used = new Set();   // meshes and copies already ringed in this step: two labels of one part never share one
    const todo = [];
    views[0].labels.forEach((L, idx) => {
      const name = `${id}/${key}/${idx} "${(L.text || L.part || '').replace(/\n/g, ' ')}"`;
      if (L.layer === 'alzheimers') { lines.push(`${name}: Alzheimer's layer only, searched at run time (pins are healthy-only)`); return; }
      if (L.at) { lines.push(`${name}: fixed point, no pin needed`); return; }
      if (!L.part) { lines.push(`${name}: FAILED (no part and no fixed point)`); return; }
      const part = rig.parts.get(L.part);
      if (!part) { lines.push(`${name}: FAILED (no part "${L.part}")`); return; }
      todo.push({ idx, L, part, name, k: `${key}/${idx}`, cands: [], keep: !force && old[`${key}/${idx}`] ? old[`${key}/${idx}`] : null });
    });
    // existing pins still good everywhere are kept
    for (const t of todo) if (t.keep) t.keep.fail = null;
    for (const [v, ti] of contexts) {
      showView(rig, v, ti);
      for (const t of todo) if (t.keep && !t.keep.fail) t.keep.fail = labelProblem(rig, t.L, t.keep) && `${labelProblem(rig, t.L, t.keep)} at ${tag(v, ti)}`;
    }
    for (const t of todo) if (t.keep && !t.keep.fail) { const { fail, ...pin } = t.keep; void fail; pins[t.k] = pin; used.add(`${pin.part}|${pin.mesh}|${pin.instance ?? -1}`); t.done = 'kept'; }
    const rest = todo.filter(t => !t.done);
    if (rest.length) {
      // A: candidates from the engine's own search, at every view and time
      for (const [v, ti] of contexts) {
        showView(rig, v, ti);
        for (const t of rest) {
          let n = 0;
          for (const a of LB.anchorCandidates(ctx, t.part, t.L, null)) {
            const pin = LB.anchorToPin(t.part, a);
            if (pin && !t.cands.some(c => pinKey(c) === pinKey(pin))) t.cands.push(pin);
            if (++n >= MAX_CANDIDATES) break;
          }
        }
      }
      // B: which candidates are good at every view and time
      for (const [v, ti] of contexts) {
        showView(rig, v, ti);
        for (const t of rest) for (const c of t.cands) if (!c.fail) { const why = labelProblem(rig, t.L, c); if (why) c.fail = `${why} at ${tag(v, ti)}`; }
      }
      for (const t of rest) {
        const good = t.cands.find(c => !c.fail && !used.has(`${c.part}|${c.mesh}|${c.instance ?? -1}`));
        if (good) { pins[t.k] = good; used.add(`${good.part}|${good.mesh}|${good.instance ?? -1}`); t.done = 'new'; }
        else t.done = `FAILED (${t.cands.length ? t.cands[0].fail || 'every candidate is already ringed by another label of this part' : 'no candidate: the search finds no visible copy of this part in these views'}${t.cands.length ? `; ${t.cands.length} candidate(s) tried` : ''})`;
      }
    }
    for (const t of todo) lines.push(`${t.name}: ${t.done}`);
  }
  // write the file with one pin per line, in step order
  if (Object.keys(pins).length || existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    const body = Object.entries(pins).map(([k, p]) => `    ${JSON.stringify(k)}: ${JSON.stringify(p)}`).join(',\n');
    writeFileSync(file, `{\n  "place": ${JSON.stringify(id)},\n  "pins": {\n${body}\n  }\n}\n`);
  }
  return lines;
}

let failed = 0;
for (const p of registry.all()) {
  if (wanted.length && !wanted.includes(p.id)) continue;
  const t0 = performance.now();
  const lines = pinPlace(p.id);
  for (const l of lines) { console.log(l); if (l.includes('FAILED')) failed++; }
  console.log(`-- ${p.id}: ${lines.length} labels in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
console.log(failed ? `${failed} label(s) FAILED` : 'every label has a pin');
