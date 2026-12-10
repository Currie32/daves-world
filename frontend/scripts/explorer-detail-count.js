// What the detail audit counts (scripts/explorer-detail-audit.mjs): the number of triangles, draw calls and instances a built place draws
// once its level-of-detail choice has been made, the way the browser does it. Kept apart from the script so a test can run it on a small
// synthetic set. It reuses engine/detail.js; the choice itself is not copied here.
import { matrixHidden } from '../src/lib/explorer/labels.js';
import * as THREE from 'three';

// triangles of one geometry that its draw range would draw (per instance)
export const trisOf = g => {
  if (!g) return 0;
  const n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
  const dr = g.drawRange ? Math.min(g.drawRange.count, n - g.drawRange.start) : n;
  return Math.max(0, dr) / 3;
};

// is any ancestor hidden?
export const shown = o => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };

const _m = new THREE.Matrix4();
// the instances of an instanced mesh that are drawn: the first `count`, minus those with scale 0 (labels.js matrixHidden)
export function liveInstances(m) {
  const a = m.instanceMatrix.array, n = Math.min(m.count, a.length / 16);
  let live = 0;
  for (let i = 0; i < n; i++) { _m.fromArray(a, i * 16); if (!matrixHidden(_m)) live++; }
  return live;
}

// Is this mesh drawn at all (visible chain, a material that shows, something to draw, inside the view)?
export function isDrawn(o, frustum) {
  if (!o.isMesh || !o.geometry || !shown(o)) return false;
  const mats = [].concat(o.material || []);
  if (mats.length && mats.every(m => m.visible === false)) return false;
  if (o.isInstancedMesh && o.count === 0) return false;
  if (o.frustumCulled !== false && frustum && !frustum.intersectsObject(o)) return false;
  return true;
}

// the instances a drawn mesh puts on screen: live = true removes the ones with scale 0 (drawn number), false counts `count` as is (the old number)
export const instancesOf = (o, live) => (o.isInstancedMesh ? (live ? liveInstances(o) : o.count) : 1);

// totals over a whole root: { calls, instances, tris }
export function totals(root, frustum, live) {
  const t = { calls: 0, instances: 0, tris: 0 };
  root.traverse(o => {
    if (!isDrawn(o, frustum)) return;
    const inst = instancesOf(o, live);
    if (o.isInstancedMesh && inst === 0) return;
    t.calls++; if (o.isInstancedMesh) t.instances += inst;
    t.tris += trisOf(o.geometry) * inst;
  });
  return t;
}

// Run the detail choice the way engine.js drawScene does (built.view, then detail.view for the groups owned by this place), repeated until
// the totals stop changing (budget-limited choices such as nearest-first atom copies settle over a few passes). Returns the passes used.
export function settle(detail, built, cam, ctx, { maxPasses = 6, update = true } = {}) {
  let last = null, passes = 0;
  for (; passes < maxPasses; passes++) {
    if (update && built.update) built.update(0, 0, null, cam);
    if (built.view) built.view(cam);
    detail.view(cam, { fov: ctx.fov, viewPx: ctx.viewPx, owner: built });
    const key = JSON.stringify(detail.stats().groups.map(g => g.perLod));
    if (key === last) { passes++; break; }
    last = key;
  }
  return passes;
}
