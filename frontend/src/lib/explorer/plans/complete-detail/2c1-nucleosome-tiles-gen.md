# Step 2c1: nucleosome tiles, the generator (no visible change)

Part of `../PLAN-complete-detail.md` (section S5 and 5.1, task 2). One subagent turn, about an hour. Needs 2b2. Step 2c2 uses what this step builds.

## Goal
Today the nucleosome level bakes the chain's nucleosomes inside a 64 nm sphere (`BOUNDS_RADIUS` in `levels/nucleosome/bake.js`) and draws only those. To let the chain continue wherever you fly (2c2), build the pure pieces that hand out the chain **by tile**:
- `levels/tiles.js` (pure, shared): `tilesAround(pos, radius, size, { velocity, lookAhead })` returns the sorted keys of the tiles needed (a ring round the camera plus a look-ahead along its motion), and `tileBox(key, size)`.
- `levels/nucleosome/tileGen.js`: the generator that `levels/genWorker.js` already loads by glob. For a 40 nm tile it returns, as typed arrays, every chain nucleosome whose centre is inside the tile (pose `rot` 9 floats + `t` 3, chain id, crowding shade) and every piece of chain link inside it (points, with the link id and range), in the nucleosome level's frame (as `bake.js` already converts with `fromChromatin`).

## Where the chain comes from
Do not run the chain generator in the worker (it takes 11 s or more; see the tracker item "speed"). Find what is already stored:
- the chromatin package (`levels/chromatin/bake.js`) holds every nucleosome's pose and the links; check whether it is loadable from the worker or the page with `levels/loader.js`;
- if it is not usable as it is, add the smallest array to the **nucleosome** package instead: all chain poses inside the FIELD (`levels/chromatin/anchor.js`), 13 floats a nucleosome, about 430 KB for 8,291, so the package stays under 1 MB. Say which route you took and why.
Tiles must give exactly what today's bake gives for the nucleosomes inside the 64 nm sphere (same ids, poses and shades): test it.

## Files it may touch
- `levels/tiles.js`, `levels/tiles.test.js` (new).
- `levels/nucleosome/tileGen.js` (new), `levels/nucleosome/bake.js` (only for the array above), `levels/nucleosome/nucleosome.test.js`.
- `levels/levels.json` (after `npm run bake:levels`).
Not `runtime.js`: nothing is drawn differently in this step.

## Acceptance
- `tiles.js` tests: keys are deterministic and sorted nearest first; the ring covers every point within `radius`; the look-ahead adds tiles only ahead of the motion.
- Generator tests: through `handleTileMessage` (as in `levels/instances.test.js`), tiles over the 64 nm sphere together give exactly today's 67 neighbours and their links; no nucleosome is in two tiles; a tile outside the FIELD is empty.
- Time: one tile in Node under 30 ms (plan section 6); write the measured number in a comment and in PLAN section 5.1 under "Measured (step 2c1)".
- Package at or under 1 MB; a second `npm run bake:levels` says up to date.
- eslint, the explorer vitest and the build pass. No browser work in this step.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
