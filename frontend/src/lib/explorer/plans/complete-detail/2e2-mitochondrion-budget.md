# Step 2e2: mitochondrion, triangles under budget by the pixel rule

Part of `../PLAN-complete-detail.md` (sections 5.4 and 6). One subagent turn, about an hour. Needs 0 and 1a.

## Goal
The mitochondrion level draws 3.65 M triangles at the default view (measured 8 December, `scripts/explorer-detail-audit.mjs --only=mitochondrion`). That is over the 3 M laptop budget on its own, and nine times the 400 k software-check budget, because each part has one form only: its high mesh. Give the heavy parts a low form that is chosen by the pixel rule, so full detail stays wherever the camera is near.
- **Measure first:** triangles by mesh or instanced set at the default view and at 3 close poses inside `nav.bounds`. Write them into a comment and into PLAN section 6 under "Measured (step 2e2)".
- For the largest sets, give each a low form and register it with `engine/detail.js`, using `lodFor` and the 1 px error from `kit/lod.js` (instanced sets per instance with `InstancedLod` from `kit/proteins.js`, single meshes as in step 3d). The feature size is the detail the high form adds over the low one (the grid cell or segment length it is built on).
- Small round molecules (ribosomes, if they are spheres) may become impostors from `kit/impostor.js` if that is simpler.
- Never thin anything out or drop it: the count of molecules stays the same.

## Files it may touch
- `levels/mitochondrion/runtime.js`, `levels/mitochondrion/bake.js` (only to store a low form, staying at or under 1 MB), `levels/mitochondrion/mitochondrion.test.js`, `levels/levels.json`.
- Shared kit files only if a low-form builder for an existing shape is missing; say which.

## Acceptance
- **Detail test:** 200 seeded cameras inside `nav.bounds`; nothing within its 1 px switch distance is at low detail.
- **Budget:** default view at or under 800 k triangles (plan section 6 target), and under 3 M at every one of the 200 poses; report the default view's count against 400 k too.
- **Default view unchanged:** step shots at 1100x820, before, after and a control; every step within the control plus 0.3 points.
- **One fly-in shot** close to a crista, at full detail.
- **Label checker:** `--only=mitochondrion` at both sizes, 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
