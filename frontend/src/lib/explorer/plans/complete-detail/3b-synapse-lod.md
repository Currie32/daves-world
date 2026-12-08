# Step 3b: synapse, detail chosen per protein

Part of `../PLAN-complete-detail.md` (section 5.7, task 3). One subagent turn, about an hour.

## Goal
Today every protein set in the synapse switches between its low and high mesh together. `LodSwitch` in `kit/proteins.js` picks one geometry for the whole `InstancedMesh`, from one distance to the middle of the scene. So when you fly close to one receptor at the edge, it can stay at low detail. Make the choice **per protein instance**, using the pixel rule (`kit/lod.js`) and the detail owner (`engine/detail.js`): every protein near the camera is at full detail.

## Files it may touch
- `places/synapse.js`: only the `lods` / `lodSet` code and the place's `update()` / `view()` hook that drives them.
- `kit/proteins.js`: add a per-instance variant beside `LodSwitch`. Keep `LodSwitch` itself working unchanged; other places still use it.
- `places/synapse.lod.test.js` (new)

## What to build
- A small per-instance LOD helper, for example `InstancedLod` in `kit/proteins.js`. It takes the same `geos.lo` / `geos.hi` and the instance set, and keeps two `InstancedMesh`es, one per geometry, sharing the material. Each frame, from `detail.evaluate` or `lodFor`, it decides which instances are near.
  - Copy each instance's matrix and colour into the near mesh or the far mesh, so each instance is drawn exactly once.
  - Only rewrite when the near set changes.
  - The dither band from `kit/lod.js` may be skipped for now, with a comment; hysteresis is required.
- Register the synapse's protein sets with `engine/detail.js` (`register(group, owner)`):
  - the feature size is the protein's high-detail feature (from `moleculeLods`);
  - the error is 1 px.
- Click-to-identify (`mesh.userData.altGeometries`) and labels must still work. A click on either mesh identifies the same protein.

## Acceptance
- **Unit test:** for 200 seeded camera positions inside the synapse's `nav.bounds`, no instance within `switchDistance(feature, 1px)` is drawn at low detail. Use the pure decision function; no browser.
- **Default view unchanged:** shoot the synapse steps with `scripts/shoot-steps.mjs` at 1100x820, before and after, and diff. Steps 10 and 11 are known to vary from run to run (the glutamate cloud), so diff them against a second "before" run, not just one.
- **One fly-in screenshot:** with the free camera, move close to an edge receptor and show it at full detail.
- **Label checker:** `npm run check:explorer -- --browser <your port> --only=synapse` gives 0 problems.
- eslint and build pass.

## Rules
The standing rules in `../../docs/WORKFLOW.md`, and the hard rules in `../../docs/ADDING-A-LEVEL.md`. One headless Chrome at a time, with software rendering.
