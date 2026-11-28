// The fast label check: no browser. For every place and every label, the label has a pin (or a fixed point), and at both check
// times of its step (50% and 80%) and at both reference view sizes (labelSizes.json) the target is in view and visible: on the
// part, not hidden behind geometry the engine leaves unfaded. Overlap between text boxes and boxes over the page's controls
// depend on fonts and stay in the browser checker (scripts/check-explorer-labels.mjs). Make pins with `npm run labels:pins`.
import { describe, it, expect } from 'vitest';
import * as registry from './registry.js';
import { loadLevelsForNode } from './levels/node.js';
import { pinFor } from './pins.js';
import * as THREE from 'three';
import { keptMaterials, snapFade, setFade, fadeGoal, FADE_OPACITY } from './labels.js';
import { buildRig, planViews, showView, viewSizes, labelProblem } from './labelRig.js';

await loadLevelsForNode();

// Labels that cannot be pinned yet: 'place/step/index': why. They are listed as todo, so the suite stays green and the list stays visible.
const UNPINNED = {};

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
          if (L.layer === 'alzheimers') return;   // searched at run time in the Alzheimer's layer; the browser checker covers it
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

describe('focus fade: the goal and the snap on arrival', () => {
  const mk = (opacity = 1, transparent = false) => new THREE.MeshStandardMaterial({ opacity, transparent });
  const part = (id, mat, extra = {}) => [id, { id, objects: [new THREE.Mesh(new THREE.BufferGeometry(), mat)], ...extra }];
  const setup = () => {
    const kept = mk(), unkept = mk(), wall = mk(0.8, true), nf = mk();
    const parts = new Map([part('a', kept), part('b', unkept), part('c', wall), part('d', nf, { noFade: true })]);
    return { kept, unkept, wall, nf, parts, step: { highlight: ['a'] } };
  };
  it('goal is 1 for kept and 0.16 for the rest', () => { expect(fadeGoal(true)).toBe(1); expect(fadeGoal(false)).toBe(FADE_OPACITY); expect(FADE_OPACITY).toBe(0.16); });
  it('snapFade sets opacity = original * goal, transparent and depthWrite as the per-frame fade does', () => {
    const { kept, unkept, wall, nf, parts, step } = setup();
    snapFade(parts, step, true);
    expect(kept.opacity).toBe(1); expect(kept.transparent).toBe(false); expect(kept.depthWrite).toBe(true);
    expect(unkept.opacity).toBeCloseTo(0.16); expect(unkept.transparent).toBe(true); expect(unkept.depthWrite).toBe(false);
    expect(wall.opacity).toBeCloseTo(0.8 * 0.16); expect(wall.transparent).toBe(true); expect(wall.depthWrite).toBe(false);
    expect(nf.opacity).toBe(1); expect(nf.userData._f).toBe(1);
    expect(unkept.userData._f).toBe(0.16);
    for (const [m, k] of keptMaterials(parts, step, true)) expect(m.userData._f).toBe(fadeGoal(k));
  });
  it('without focus or a step nothing fades; snapping again is stable', () => {
    const { unkept, parts, step } = setup();
    snapFade(parts, null, true); expect(unkept.opacity).toBe(1);
    snapFade(parts, step, false); expect(unkept.opacity).toBe(1);
    snapFade(parts, step, true); snapFade(parts, step, true); expect(unkept.opacity).toBeCloseTo(0.16);
    snapFade(parts, null, true); expect(unkept.opacity).toBe(1); expect(unkept.transparent).toBe(false); expect(unkept.depthWrite).toBe(true);
    expect(setFade(unkept, 0.5)).toBe(true);
  });
});
