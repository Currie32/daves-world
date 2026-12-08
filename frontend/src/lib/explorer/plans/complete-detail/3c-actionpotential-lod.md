# Step 3c: action potential, detail chosen per protein

Part of `../PLAN-complete-detail.md` (section 5.7, task 3). One subagent turn, about an hour. It is the same change as step 3b (`3b-synapse-lod.md`, merged), applied to a second place.

## Goal
`places/actionPotential.js` switches each protein set between its low and high mesh all at once. It uses `LodSwitch` and one distance (`LOD_NEAR = 10`) to the middle of the patch. Make the choice **per protein instance** with `InstancedLod` from `kit/proteins.js`, which step 3b added. Register it with `engine/detail.js` exactly as `places/synapse.js` now does. Every channel near the camera is then at full detail, wherever you fly along the patch.

## Files it may touch
- `places/actionPotential.js`: only the `lods` / `LodSwitch` / `LOD_NEAR` code, the `update()` / `view()` hook that drives it, and `built.dispose()` / `built.lodGroups`.
- `places/actionPotential.lod.test.js` (new).
- `places.test.js`: only if an existing test drives the old camera-distance switch. Change it to drive `detail.view`, as 3b did for synapse.
- Do not change `kit/proteins.js` unless a real bug blocks you. If one does, fix it in a separate commit and say so.

## What to build
- Copy the synapse wiring:
  - one `InstancedLod` per protein set;
  - `attach(parts)` so pins keep their mesh indices;
  - groups named `actionPotential:<n>:<name>`;
  - feature from `moleculeFeature(name)` times scale;
  - error 1 px;
  - unregister on dispose.
- Remove `LOD_NEAR` and the per-frame distance code from this place.
- Labels, anchors, camera framing and click-to-identify must work as before. A click on either mesh gives the same part.

## Acceptance
- **Unit test:** 200 seeded cameras inside the place's `nav.bounds`. No instance within `switchDistance(feature, 1px)` is drawn at low detail. Each instance is drawn exactly once. Some views mix both levels.
- **Default view unchanged:**
  - Shoot the steps with `scripts/shoot-steps.mjs` at 1100x820, before and after, plus a second "before" run as a control.
  - Every step must be within the control's difference, plus 0.3 percentage points.
- **One fly-in screenshot:** with the free camera, at a channel near the edge of the patch, showing full detail.
- **Label checker:** `npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:<port> --only=actionPotential --sizes=1440x900,1100x820` gives 0 problems. If a problem also appears on the unchanged code, show that with a single-view probe and say so.
- eslint (0 problems), the explorer vitest and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and the hard rules in `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering. Use `SETTLE_MAX=3000` on a slow machine.
