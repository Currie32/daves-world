# Step w7: faster baseline shots

Part of `../PLAN-v1.md` phase 0. Follows w3 (merged: `scripts/baseline.mjs`, `scripts/baseline-lib.mjs`, `shoot-steps.mjs` with `STILL` and `STEPS`). Owner asked for it, 9 December 2026: a full refresh took 1 to 3 hours. One subagent turn, about an hour and a half. **Software rendering only (SwiftShader), never the real GPU** (owner's decision).

## Why it is slow today (from the w3 report)
- Each place takes the heavy-job lock separately, so other jobs interleave; most wall time was queueing.
- Each place starts a fresh headless Chrome, waits fixed sleeps (2.5 s after load, 0.6 s plus `settle` per step, more for layers and looks), and each step flies the camera there.
- Staleness is coarse: any change under `kit/`, `engine/`, `engine.js`, the page or `components/explorer/` marks all 16 places stale (`baseline-lib.mjs` `classify`), even when only 4 places import the changed file.

## Goal
1. **Staleness from the import graph.** For each place, the set of source files it imports (the place file, its level package's runtime, and everything they import, transitively, under `src/`). A place is stale only when a changed file is in its set (plus the existing reasons: package hash, size, detail, shoot version, unknown commit).
   - Build the graph with a small static import scanner over `src/` (follow relative `import ... from '...'` and dynamic `import('...')` with literal paths; resolve `.js`/`.jsx`/`index.js`), or with vite's module graph in vite-node if that is simpler. No new dependency.
   - Page and panel code (`components/explorer/`, `pages/BodyExplorer.jsx`, `index.css`) no longer stale anything, because of goal 2.
   - Keep a safety net: a change to `package.json`, `vite.config.js` or `scripts/shoot-steps.mjs` stales everything.
2. **Shoot the 3D view only.** Baseline and step shots hide the page's overlays (labels, panels, buttons, breadcrumb) before each shot, so a UI change does not move pixels. Do it from the page side with one test hook if needed (for example `__explorer.setOverlays(false)`), or with injected CSS that hides the overlay root. The label checker keeps covering the UI.
3. **One Chrome, one lock hold, for the whole run.** `baseline.mjs update` (and `compare`'s shoot path) take the lock once and reuse one Chrome and one tab for every place, navigating by hash. Keep `shoot-steps.mjs shoot` working for single runs (factor the shooting into a function both call).
4. **No fixed sleeps, no flights.** Replace the fixed sleeps with an "image is still" check: grab two frames ~200 ms apart (`Page.captureScreenshot` at low quality, or a canvas readback) and shoot when they match; cap the wait (say 8 s) and report places that hit the cap. With `?still` (clock frozen), jump each step's camera pose directly (the step's pose without the fly-in, via an existing hook or a small one such as `goToStep(i, { instant: true })`), and say which hook you used.
5. **Bump the shoot-script version** so the old store reads stale once (shots now have no overlays), then refresh the whole store.

## Files it may touch
- `scripts/baseline.mjs`, `scripts/baseline-lib.mjs`, `scripts/baseline.test.js`, `scripts/shoot-steps.mjs`, a new `scripts/import-graph.mjs` (+ test).
- If needed, one small test hook in `engine.js` / `engine/camera.js` / the overlay (no visible change for users), and `docs/CHECKS.md` section 8.

## Acceptance
- Tests: the import-graph staleness marks only the importing places stale (a change to `kit/instancedLod.js` stales exactly synapse, actionPotential, ampa, mitochondrion; a `components/explorer/` change stales nothing; `scripts/shoot-steps.mjs` stales everything). Existing baseline tests still pass, updated where the rule changed.
- Timing, measured and reported: one place before and after (same place, same machine state, under the lock), and the full 16-place refresh with the new code (wall time from lock taken to done). Target: full refresh under 40 minutes; report it either way.
- Stability: re-shoot three places (nucleosome, hippocampus, synapse) right after the refresh; each within 0.3 points of the new baseline.
- The refreshed store is complete (`baseline.mjs status`: nothing stale on this worktree's commit).
- eslint clean; the explorer vitest once under the lock.

## Rules
- The brief rules (the explorer-step agent type has them). One headless Chrome at a time, under the lock. Never the real GPU.
