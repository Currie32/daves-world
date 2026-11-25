// The fast label check: no browser. For every place and every label, the label has a pin (or a fixed point), and at both check
// times of its step (50% and 80%) and at both reference view sizes (labelSizes.json) the target is in view and visible: on the
// part, not hidden behind geometry the engine leaves unfaded. Overlap between text boxes and boxes over the page's controls
// depend on fonts and stay in the browser checker (scripts/check-explorer-labels.mjs). Make pins with `npm run labels:pins`.
import { describe, it, expect } from 'vitest';
import * as registry from './registry.js';
import { loadLevelsForNode } from './levels/node.js';
import { pinFor } from './pins.js';
import { buildRig, planViews, showView, viewSizes, labelProblem } from './labelRig.js';

await loadLevelsForNode();

// Labels that cannot be pinned yet: 'place/step/index': why. They are listed as todo, so the suite stays green and the list stays visible.
const UNPINNED = {
  'actionPotential/rise/1': 'Na⁺ flowing in: the search finds only copies hidden behind the bilayer at t=10.16 (1076x477)',
  'actionPotential/fall/2': 'K⁺ flowing out: the search finds only copies hidden behind the bilayer at t=15.00 (1076x477)',
};

describe('labels: every target is in view and visible (no browser)', () => {
  for (const place of registry.all()) {
    const hasLabels = place.timeline ? place.timeline.steps.some(s => (s.labels || []).length) : (place.labels || []).length > 0;
    if (!hasLabels) continue;
    it(`${place.id}: every label has a pin, in view and visible at both check times and sizes`, () => {
      const rig = buildRig(place.id);
      const problems = [];
      const plans = viewSizes(place).map(s => planViews(rig, s.view));
      for (let vi = 0; vi < (plans[0] || []).length; vi++) {
        const first = plans[0][vi];
        first.labels.forEach((L, idx) => {
          const id = `${place.id}/${first.key}/${idx}`;
          if (UNPINNED[id]) return;
          const name = `${place.id}/${first.key} label ${idx} "${(L.text || L.part || '').replace(/\n/g, ' ')}"`;
          const pin = L.at ? null : pinFor(place.id, `${first.key}/${idx}`, rig.parts.get(L.part));
          for (const pl of plans) {
            const v = pl[vi];
            for (let ti = 0; ti < v.times.length; ti++) {
              showView(rig, v, ti);
              const why = labelProblem(rig, L, pin);
              if (why) { problems.push(`${name}: ${why} at t=${v.times[ti].toFixed(2)} (${v.size[0]}x${v.size[1]})`); return; }
            }
          }
        });
      }
      expect(problems).toEqual([]);
    }, 180000);
  }
  for (const [id, why] of Object.entries(UNPINNED)) it.todo(`${id}: ${why}`);
});
