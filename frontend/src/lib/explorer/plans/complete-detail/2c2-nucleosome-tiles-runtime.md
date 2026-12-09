# Step 2c2: nucleosome tiles, the chain continues as you fly

Part of `../PLAN-complete-detail.md` (section S5 and 5.1, task 2). One subagent turn, about an hour. Needs 2c1.

## Goal
Use 2c1's tiles so the chain of nucleosomes continues wherever the camera goes inside the chromatin FIELD, at the same detail as today's neighbours (atom form within the 4 px switch, coarse beyond, from step 2b2), and the camera never reaches space whose tiles are not built.

## What to build
- In `levels/nucleosome/runtime.js`, each frame (in `view`): ask `tilesAround` for the tiles within the atom-detail radius plus one ring, request missing ones from the worker (`levels/instances.js` / `genWorker.js` plumbing), and keep an LRU of finished tiles (a few dozen at most).
- Copies from tiles join the existing neighbour sets (coarse beads, wrap tube, atom impostors, links) through the same code paths 2b2 uses; each copy keeps its chain id, so a copy that is in two requests is drawn once.
- **Bounds follow readiness** (plan S5): `nav.bounds` grows with the finished tiles minus one tile ring, never past the FIELD box minus one tile. While tiles are coming, the spring holds the camera at the edge. If the plumbing has no hook for changing bounds at run time, add the smallest one in `engine/freecam.js` and say so.
- The default view and arrival stay as they are: the tiles round the default pose are built before the first frame (or the baked 64 nm set is kept as the first tiles).
- Budget: nearest first under `detail.getBudget()`, `overBudget` set when capped, as in 2b2.

## Files it may touch
- `levels/nucleosome/runtime.js`, `levels/nucleosome/nucleosome.test.js`.
- `levels/instances.js` only if a small fix is needed; `engine/freecam.js` only for the bounds hook.

## Acceptance
- **Tiles test** (Node): a scripted flight of 50 poses across the FIELD. At every pose, every chain nucleosome within the atom switch of the camera is drawn in atom form (or the cap is hit and `overBudget` is set); no copy is drawn twice; the bounds never contain a point of an unfinished tile.
- **Default view unchanged:** step shots at 1440x900, before, after and a control; each step within the control plus 0.3 points.
- **Fly screenshots:** 3 poses at least 150 nm from the +1 nucleosome, in different directions, showing the chain continuing at full detail. Look at them and do a realism pass.
- **Label checker:** `--only=nucleosome` at both sizes, 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
