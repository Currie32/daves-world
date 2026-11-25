// A place, a camera and a clock in Node: shows what the browser label checker sees, without a browser. Used by
// scripts/label-pins.mjs (which makes the pins) and labels.test.js (the fast label check). Not imported by the page.
//
// The views are the ones scripts/check-explorer-labels.mjs looks at: for each reference view size, the camera starts at the place's default
// pose and visits the steps in order; at each step the guide frames the step (stepPose, which keeps the viewing direction unless the step
// has viewDir), the orbit limits apply, and the labels are looked at 50% and 80% of the way through the step with unfaded
// geometry as the engine would show it in focus mode.
import * as THREE from 'three';
import * as registry from './registry.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { stateAt } from './timeline.js';
import * as TR from './transition.js';
import * as LB from './labels.js';
import SIZES from './labelSizes.json';

export const CHECK_AT = [0.5, 0.8];   // how far through a step its labels are checked (as in the browser checker)

// the engine's view sizes [w, h] for a place, one per reference window (see labelSizes.json)
export const viewSizes = place => SIZES.sizes.map(r => ({ window: r.window, view: (place.timeline ? r.timeline : r.noTimeline).view }));

export function buildRig(id) {
  const place = registry.get(id);
  if (typeof place.build !== 'function') throw new Error(`place ${id} is a level package that is not loaded (await loadLevelsForNode() first)`);
  const built = place.build({ THREE, rng: createRng(place.id), kit, layer: null });   // the healthy scene
  const parts = new Map(), partOf = new Map(), pickables = [];
  for (const p of built.parts) { parts.set(p.id, p); for (const o of p.objects) o.traverse(m => { if (m.isMesh) { partOf.set(m, p.id); pickables.push(m); } }); }
  built.root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000), target = new THREE.Vector3();
  const ctx = { camera, target, pickables, parts, partOf, place, aspect: 1, side: false, isFaded: () => false };
  return { id, place, built, parts, ctx };
}

function setCamera(rig, pose, [w, h]) {
  const { camera, target } = rig.ctx, d = pose.pos.distanceTo(pose.target);
  camera.position.copy(pose.pos); target.copy(pose.target); camera.lookAt(target);
  camera.aspect = w / h; camera.near = Math.max(d * 0.02, 1e-5); camera.far = d * 120 + 60;
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  rig.ctx.aspect = w / h; rig.size = [w, h];
}
// Some places ease towards their state with the real clock (the hippocampus turns and stains over a couple of seconds). The browser
// checker waits until they have settled, so here the clock is replaced for a moment and the place is updated a dozen times at 0.4 s
// steps: 4.8 s of settling at the same timeline time.
const SETTLE_STEPS = 12, SETTLE_DT = 0.4;
function withClock(fn) {
  const real = performance.now;
  let now = 1e6;
  performance.now = () => now;
  try { for (let k = 0; k < SETTLE_STEPS; k++) { now += SETTLE_DT * 1000; fn(); } } finally { performance.now = real; }
}
// bring the scene to time t as the engine's frame does
function setTime(rig, t, step) {
  const { place, built, ctx } = rig;
  withClock(() => {
    built.update(t, 0, place.timeline ? stateAt(place.timeline, t) : null, ctx.camera);
    if (built.view) built.view(ctx.camera);
    built.root.updateMatrixWorld(true);
  });
  ctx.isFaded = step ? LB.fadedIn(LB.fadeFor(place, step, built)) : LB.fadedIn(new Set());
}

// -> [{ key, stepIndex, step, labels, pose, times, size }] for one view size [w, h]
export function planViews(rig, size) {
  const { place, ctx } = rig;
  let pose = LB.clampPose(place, LB.defaultPose(place, size[0] / size[1], size[0] / size[1]), size[0] / size[1], false);
  setCamera(rig, pose, size);
  if (!place.timeline) return place.labels ? [{ key: 'place', stepIndex: null, step: null, labels: place.labels, pose, times: [0], size }] : [];
  const out = [];
  let tPrev = place.timeline.steps[0].t0;   // the scene the guide measures the next step on is the one drawn just before it
  place.timeline.steps.forEach((step, stepIndex) => {
    setTime(rig, tPrev, step);
    const p = LB.stepPose(ctx, step);
    if (p) { pose = LB.clampPose(place, p, size[0] / size[1], false); setCamera(rig, pose, size); }
    const times = CHECK_AT.map(u => step.t0 + u * (step.t1 - step.t0));
    out.push({ key: step.id, stepIndex, step, labels: step.labels || [], pose, times, size });
    tPrev = times[times.length - 1];
  });
  return out;
}
// put the rig in a view at its ti-th check time
export function showView(rig, view, ti) {
  setCamera(rig, view.pose, view.size);
  setTime(rig, view.times[ti], view.step);
}

// -> null when the label's target is good in the view as it is shown now, else a short reason.
// `pin` is the label's pin ({ part, mesh, instance?, at }), or null for a label with a fixed point (L.at).
export function labelProblem(rig, L, pin) {
  const { ctx, parts } = rig;
  const part = L.part ? parts.get(L.part) : null;
  if (L.part && !part) return `there is no part "${L.part}"`;
  if (L.at) {
    // a fixed point is snapped onto whatever surface is drawn there
    const p = new THREE.Vector3(...L.at), r = LB.firstHit(ctx, p);
    if (!r) return 'nothing is drawn at its point';
    if (part && !part.objects.some(q => { let x = r.h.object; while (x) { if (x === q) return true; x = x.parent; } return false; })) return `hidden behind ${ctx.partOf.get(r.h.object) ?? 'another object'}`;
    // the ring must be on screen with the engine's 4 px margin
    const n = r.h.point.clone().project(ctx.camera), x = (n.x * 0.5 + 0.5) * rig.size[0], y = (-n.y * 0.5 + 0.5) * rig.size[1];
    if (n.z > 1 || x <= 4 || x >= rig.size[0] - 4 || y <= 4 || y >= rig.size[1] - 4) return 'out of view';
    return null;
  }
  if (!pin) return 'no pin';
  const a = LB.pinAnchor(part, pin);
  if (!a) return 'its pin names a mesh or instance that does not exist';
  return LB.anchorProblem(ctx, { a, part, L });
}
