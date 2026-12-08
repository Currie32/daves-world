# Step 1a: atom spheres that look exact at any size (sphere impostors)

Part of `../PLAN-complete-detail.md` (section 4, S3). One subagent turn, about an hour.

## Goal
A shared kit that draws many spheres (atoms, beads) as **ray-cast impostors**: one quad (2 triangles) per sphere, with a shader that ray-casts the exact sphere and writes true depth. It looks like a real sphere at any size, so it counts as full detail. No level uses it yet.

## Files it may touch
- `kit/impostor.js` (new)
- `kit/impostor.test.js` (new)
- `scripts/check-impostor.mjs` (new; browser comparison)
- `docs/DECISIONS.md` (one short entry)

## What to build
- `createImpostorSpheres({ count, positions, radii, colors, ao? })` returns an object holding a `THREE.InstancedMesh` (or `InstancedBufferGeometry`), and an `update()`.
  - Lighting and fog match `kit/materials.js` `std` as closely as possible.
  - Per-sphere colour and an optional ambient-occlusion value come from instance attributes.
- **Vertex shader:** billboard the quad to the camera, sized to cover the sphere's projected silhouette.
- **Fragment shader:** ray–sphere intersection, discard on a miss, normal and lighting at the hit, and `gl_FragDepth` from the hit point.
  - The renderer uses a logarithmic depth buffer if `engine.js` enables it. If so, write log depth consistently; check how other materials do it.
- **Picking:** `raycast` support compatible with the engine's click-to-identify, as `InstancedMesh` raycasting against bounding spheres.

## Acceptance
- Unit tests:
  - per-instance attributes are laid out correctly;
  - the quad size covers the sphere at a range of distances;
  - raycast hits the right instance.
- `scripts/check-impostor.mjs` opens a minimal page (vite dev on your own port) showing 1,000 impostors next to 1,000 real `SphereGeometry` spheres at the same positions. It takes screenshots at 3 distances; the screenshots show matching shading and correct overlaps (depth).
  - Save them to `.claude/worktrees/checks/shots/step-1a/` and look at them.
- Triangle count is 2 per sphere.
- eslint is clean, the build is OK, and vitest for the new tests passes.

## Rules
The standing rules in `../../docs/WORKFLOW.md`, and the hard rules in `../../docs/ADDING-A-LEVEL.md`.
