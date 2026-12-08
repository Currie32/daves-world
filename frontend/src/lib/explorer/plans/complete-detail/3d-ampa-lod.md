# Step 3d: AMPA receptor place, detail chosen per protein, and the bounds tests on

Part of `../PLAN-complete-detail.md` (section 5.7, task 3). One subagent turn, about an hour.

## Goal
`places/ampa.js` gives each protein a plain `THREE.Mesh` with a `LodSwitch`, and switches them all at one distance (`LOD_NEAR = 30`) to the middle of the scene. Make each protein choose its own detail with the pixel rule:
- register it with `engine/detail.js`;
- use `lodFor` from `kit/lod.js`, with its hysteresis;
- use the feature from `moleculeFeature(name)` times the mesh's scale;
- set the error to 1 px.

These are single meshes, not instanced sets. So the simplest correct form is one detail group per mesh (or one group for the place whose `apply` swaps each mesh's geometry). `InstancedLod` is not needed. Also turn on the two `it.todo` bounds tests in `engine/detail.test.js`, now that every place has `nav.bounds` (step 3a).

## Files it may touch
- `places/ampa.js`: the `place()` helper, `lods`, `LOD_NEAR`, `update()` / `view()`, and `built.dispose()` / `built.lodGroups`.
- `places/ampa.lod.test.js` (new).
- `engine/detail.test.js`: replace the two `it.todo` lines with real tests:
  1. every place in `registry.js` declares `nav.bounds`;
  2. each place's bounds lie inside its built extent plus a tile margin.

  Measure the built extent from the built scene's bounding box in Node, as `scripts/explorer-detail-audit.mjs` does. Allow a margin of 25% of the bounds size. If a place fails test 2, do not loosen the test. List the place and its numbers in your report, and mark only that place as a known exception with a comment that names step 11 or the step that will fix it.
- `places.test.js`: only if an existing test drives the old distance switch.

## Acceptance
- **Unit test:** 200 seeded cameras inside the place's `nav.bounds`. No protein within `switchDistance(feature, 1px)` is at low detail. Some views mix both levels.
- The two bounds tests pass. Any exceptions are listed, as above.
- **Default view unchanged:** steps at 1100x820, before, after and a control. Every step must be within the control's difference, plus 0.3 points.
- **One fly-in screenshot:** at a receptor away from the centre, at full detail.
- **Label checker:** `--only=ampa` at both sizes gives 0 problems, with the same note about problems that predate this step as in 3c.
- eslint, the explorer vitest and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
