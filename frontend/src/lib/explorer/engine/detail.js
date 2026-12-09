// The per-frame owner of level of detail and of the detail budget (plans/PLAN-complete-detail.md, S2).
// A level registers groups of instances (molecules, nucleosomes, spines: anything drawn many times); every frame, `view(camera, ctx)` (called
// by engine.js drawScene next to built.view) gives each instance its level of detail from its distance to the real camera, by the pixel rule
// in kit/lod.js, never from one centre point. Nothing here draws: a group's `apply(lods, counts)` callback moves the instances to the
// right meshes (only when something changed).
//
// Budget: the triangles the registered groups will draw are totalled. If the total is over the budget, `overBudget` is set (the test hook and
// the quality tuner read it) and nothing is dropped: an instance near the camera is never simplified or hidden to save triangles
// (the owner's rule: build around the camera, lower the pixel ratio, which moves every pixel threshold nearer). Groups are visited nearest
// first (by their nearest instance in the previous frame), so a cap added later takes the far groups last.
//
// No level registers yet (Task 0): with no groups `view` does nothing and every place draws exactly as before.
// API (a group is `{ name, count, position(i, out), thresholds, triangles, ... }`; all lengths in the level's own units):
//   register(group, owner?)      add or replace a group by name; owner (the `built` object of a place) limits it to that place's drawScene
//   unregister(name)
//   view(camera, { fov, viewPx, owner })   per frame: camera has position {x, y, z}; fov in degrees; viewPx = canvas height x pixel ratio
//   evaluate(group, cameraPosition, { fov, viewPx }, prevLods?)   pure: one group, no state, for tests and the audit
//   setBudget({ triangles, drawCalls })  defaults LAPTOP_BUDGET 3,000,000 / 300; ?detail=low (budgetFromUrl, applied at creation) gives SOFTWARE_BUDGET 400,000 / 100
//   onOverBudget(fn)             called when overBudget turns on (once per change)
//   addProbe(name, fn)           extra numbers for stats(), e.g. tiles ready and pending
//   stats()                      what window.__explorer.detail() returns
// Group fields:
//   count                        number of instances
//   position(i, out)             writes the instance centre into out {x, y, z} (or `positions`: a Float32Array of xyz triples)
//   radius                       number or Float32Array (default 0): distance is taken to the surface (centre distance minus radius, never below 0)
//   thresholds                   ascending switch distances, or (fov, viewPx) => array (use kit/lod.js switchDistance); level k + 1 is allowed beyond thresholds[k]
//   triangles                    triangles per instance for each level of detail, [full, simplified, ...]
//   featureSize                  size that decides the first threshold, to report how many pixels the nearest simplified instance spans (optional)
//   apply(lods, counts, changed) called after a frame in which any instance changed level
import { lodFor, sizeInPixels } from '../kit/lod.js';

// The two budgets of plans/PLAN-complete-detail.md section 6: a laptop GPU, and the software renderer (SwiftShader) of the checks.
export const LAPTOP_BUDGET = { triangles: 3e6, drawCalls: 300 };
export const SOFTWARE_BUDGET = { triangles: 4e5, drawCalls: 100 };
const DEFAULT_BUDGET = LAPTOP_BUDGET;

// The one reader of ?detail=low (for the software check only, not offered to users; scripts/explorer-url.mjs adds it). Levels never parse the URL:
// they read detail.getBudget(). Only exactly "low" counts ("lowish" does not).
export function budgetFromUrl(search) {
  return /[?&]detail=low(?:&|#|$)/.test(search || '') ? { ...SOFTWARE_BUDGET } : null;
}
const _p = { x: 0, y: 0, z: 0 };

function thresholdsOf(g, fov, viewPx) {
  if (typeof g.thresholds === 'function') {
    const key = `${fov}|${viewPx}`;
    if (g._tKey !== key) { g._tKey = key; g._t = g.thresholds(fov, viewPx); }
    return g._t;
  }
  return g.thresholds;
}

// One group at one camera position. `prev` (a Uint8Array of the last levels) gives the hysteresis; returns the new levels and the totals.
export function evaluate(g, cam, ctx, prev = null) {
  const n = g.count, th = thresholdsOf(g, ctx.fov, ctx.viewPx), nl = th.length + 1;
  const lods = new Uint8Array(n), counts = new Array(nl).fill(0);
  let nearest = Infinity, nearestIndex = -1, changed = false;
  for (let i = 0; i < n; i++) {
    let x, y, z;
    if (g.positions) { x = g.positions[i * 3]; y = g.positions[i * 3 + 1]; z = g.positions[i * 3 + 2]; } else { g.position(i, _p); x = _p.x; y = _p.y; z = _p.z; }
    const r = typeof g.radius === 'number' ? g.radius : g.radius ? g.radius[i] : 0;
    const dist = Math.max(0, Math.hypot(x - cam.x, y - cam.y, z - cam.z) - r);
    const was = prev ? prev[i] : 0;
    const lod = lodFor(dist, th, was, i);
    lods[i] = lod; counts[lod]++;
    if (lod !== was) changed = true;
    if (lod > 0 && dist < nearest) { nearest = dist; nearestIndex = i; }
  }
  const tri = g.triangles || [];
  let triangles = 0;
  for (let k = 0; k < nl; k++) triangles += counts[k] * (tri[k] || 0);
  // the nearest instance that is not at full detail, and how many pixels the group's feature spans there
  const px = nearestIndex >= 0 && g.featureSize ? sizeInPixels(g.featureSize, Math.max(nearest, 1e-12), ctx.fov, ctx.viewPx) : null;
  return { lods, counts, triangles, nearestSimplified: nearestIndex >= 0 ? nearest : null, nearestSimplifiedIndex: nearestIndex, nearestSimplifiedPx: px, changed };
}

export function createDetail() {
  const groups = new Map();       // name -> { g, owner, lods, last }
  const probes = new Map();
  let budget = { ...DEFAULT_BUDGET };
  if (typeof location !== 'undefined') { const b = budgetFromUrl(location.search); if (b) budget = b; }
  let overBudget = false, overCb = null, total = 0, frame = 0, lastCtx = null;

  const api = {
    register(g, owner = null) {
      if (!g || !g.name) throw new Error('detail group needs a name');
      if (!(g.count >= 0)) throw new Error(`detail group ${g.name}: count`);
      if (!g.position && !g.positions) throw new Error(`detail group ${g.name}: position or positions`);
      if (!g.thresholds) throw new Error(`detail group ${g.name}: thresholds`);
      groups.set(g.name, { g, owner, lods: null, last: null, near: Infinity });
      return g;
    },
    unregister(name) { groups.delete(name); },
    clear() { groups.clear(); probes.clear(); overBudget = false; total = 0; },
    setBudget(b) { budget = { ...budget, ...b }; },
    getBudget: () => ({ ...budget }),
    onOverBudget(fn) { overCb = fn; },
    addProbe(name, fn) { probes.set(name, fn); },
    get overBudget() { return overBudget; },
    evaluate,
    // per frame, for the scene about to be drawn
    view(camera, ctx) {
      if (!groups.size) return;
      const c = { fov: ctx.fov, viewPx: ctx.viewPx };
      lastCtx = c; frame++;
      const list = [...groups.values()].filter(e => e.owner === null || e.owner === ctx.owner).sort((a, b) => a.near - b.near);
      let tri = 0;
      for (const e of list) {
        const r = evaluate(e.g, camera.position, c, e.lods);
        e.lods = r.lods; e.last = r; e.near = r.nearestSimplified === null ? Infinity : r.nearestSimplified;
        tri += r.triangles;
        if (r.changed && e.g.apply) e.g.apply(r.lods, r.counts, true);
      }
      total = tri;
      const over = tri > budget.triangles;
      if (over && !overBudget && overCb) overCb({ triangles: tri, budget: budget.triangles });
      overBudget = over;
    },
    // what window.__explorer.detail() shows
    stats() {
      const out = { frame, groups: [], triangles: total, budget: { ...budget }, overBudget, view: lastCtx, probes: {} };
      for (const { g, last } of groups.values()) {
        out.groups.push({ name: g.name, count: g.count, perLod: last ? last.counts : null, triangles: last ? last.triangles : 0, nearestSimplified: last ? last.nearestSimplified : null, nearestSimplifiedPx: last ? last.nearestSimplifiedPx : null });
      }
      for (const [k, fn] of probes) { try { out.probes[k] = fn(); } catch (e) { out.probes[k] = { error: String(e.message || e) }; } }
      return out;
    },
  };
  return api;
}

// the one the engine and the levels share
export const detail = createDetail();
