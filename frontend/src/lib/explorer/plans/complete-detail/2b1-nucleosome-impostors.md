# Step 2b1: nucleosome level, the featured nucleosome's atoms as impostors

Part of `../PLAN-complete-detail.md` (section 5.1, task 2). One subagent turn, about an hour. It is the first half of step 2b. Step 2b2 then puts atoms on the neighbours near the camera.

## Goal
The +1 nucleosome's atoms are drawn as real sphere meshes in `levels/nucleosome/runtime.js`:
- `instanced(sphereLo…)` for the DNA;
- `sphereHi` for the histones, tails, marks, arginines and H1.

That is about 1.75M triangles at the default view, far over the 400k software budget, and it leaves no room for atoms on the neighbours. Draw them instead with `createImpostorSpheres` from `kit/impostor.js` (step 1a, 2 triangles a sphere, exact depth and ray-cast picking). It should look the same.

## Files it may touch
- `levels/nucleosome/runtime.js`: the DNA (`entry`, `core`, `exit`), the histones, `tails`, `marks`, `arg` and `h1` meshes.
- `levels/nucleosome/nucleosome.test.js`: add tests.
- `kit/impostor.js`: only if it lacks something you need, such as per-instance updates for the swaying tails, or setting the colour and opacity used by the step fades. Keep its API backward compatible and add a test for anything new.

## What to build
- Replace each `InstancedMesh` of spheres with an impostor set built from the same positions, radii and colours.
- Keep the mesh names (`reg(name, …)`) so parts, pins, labels and the step tints still find them.
- The tails sway in `update(t)`, and the marks ride on them. Update their impostor centres each frame through the impostor kit's update path, not by rebuilding.
- The step fades (`applyTints`, opacity) must still work on these meshes. Check how `engine` tints parts (material colour and opacity) and make sure the impostor material honours both.
- Click-to-identify must give the same part and atom as before.

## Acceptance
- **Triangles:** `window.__explorer.info()` at the default view drops from about 1.75M to under 150k triangles. Report the before and after numbers and the draw calls.
- **Look:**
  - Shoot the nucleosome steps with `scripts/shoot-steps.mjs` at 1100x820, before and after, plus a second "before" run as a control.
  - Accept up to 1.5% pixel difference at each step (the plan's limit; the shading may change a little).
  - Put one before/after close-up side by side and look at it: the spheres must overlap correctly and must not look flat.
- **Unit tests:**
  - every atom of the old meshes is an impostor with the same centre, radius and colour (count and spot values);
  - the tails' impostor centres move with `update(t)`.
- **Label checker:** `--only=nucleosome` at both sizes gives 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` (the package must not change) and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
