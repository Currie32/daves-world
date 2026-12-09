# Step k2: the cell spec, and the neuron's own spec

Part of `kit.md` (the cell kit, v1 phase 1). Needs k1, which is merged: the snapshot test `places/neuronCell.snapshot.test.js` and `docs/CELL-INVENTORY.md`. One subagent turn, about an hour. No visible change: **the snapshot must stay byte-equal.**

## Goal
1. **`kit/cell/spec.js`:** the format of a cell spec, as a JSDoc typedef plus `validateCellSpec(spec)`, which returns a list of problems (empty when the spec is fine). Take the sections from the inventory's "What a cell spec needs":
   - `id` and `name`;
   - `shape`: the surface's signed distance function (a function reference), the branches, the cut plane, the work box (`near`) and the body's sampling box;
   - `nucleus`: centre, radii, envelope gap, pores, chromatin clumps, nucleolus;
   - `organelles`: one entry per kind (`roughER`, `mitochondria`, `lysosomes`, `vesicles`, `smoothER`, `filaments`, `cargo`, `crowd`, `golgi`). Each entry has its counts, sizes and ranges, and `sources` (source keys);
   - `clearances`: the exclusion distances;
   - `streams`: the named random streams, in draw order;
   - `look`: colours.
   The validator checks:
   - required fields;
   - number ranges (positive sizes, min ≤ max);
   - every source key exists in `knowledge/sources.json`;
   - stream names are unique.
   A section may be missing for a cell that doesn't have that part (a red blood cell has no nucleus). The validator allows that, but needs `organelles` to name only known kinds.
2. **`kit/cells/ca1Soma.js`:** the neuron's spec. It holds every constant and literal from `places/neuronCell.js` that the inventory lists under "What a cell spec needs":
   - `NEAR`, `GOLGI`, `GOLGI_BEND`, `C4`;
   - the counts and size ranges in `makeLayout`: 6 in the cluster, 26 in the body, lysosomes 9 with radius 0.18 to 0.27, 70 free vesicles, 44 Golgi attempts, 20 smooth ER walks, 14 arcs, 56 cargo;
   - `CROWD_N`, `GRAIN_N`, `ER2_RIBO_MAX`, the clearances, and the stream names.
   Write each with its source key (from the inventory's table) or `source: null` with the code's own "no source" note. Branch data that comes from `ca1()` stays computed, and the spec refers to it (for example `shape.branches: () => BR`), so nothing is copied that could drift.
3. **`places/neuronCell.js` reads the spec.** Replace each moved literal with `SPEC.<path>`, in place, without reordering any code or any random draw. Keep the old names as local aliases where that keeps the diff small (`const NEAR = SPEC.shape.near`).
4. **Tests:** `kit/cell/spec.test.js` checks that the neuron's spec validates, plus one broken spec per check. The snapshot test passes unchanged.

## Files it may touch
- New: `kit/cell/spec.js`, `kit/cell/spec.test.js`, `kit/cells/ca1Soma.js`.
- Edit: `places/neuronCell.js` (literals become spec reads, nothing else), and `docs/CELL-INVENTORY.md` (a column saying where each value now lives).
- Not the fixture: if the snapshot changes, the step has changed behaviour. Find out why and undo it; never update the fixture.

## Acceptance
- `npx vitest run src/lib/explorer/places/neuronCell.snapshot.test.js src/lib/explorer/kit/cell` passes, with the fixture file unchanged (`git diff --stat` shows no change under `__snapshots__`).
- `grep` finds none of the moved numbers left as literals in `makeLayout` (list any that stay, and why).
- One full explorer vitest under the lock; eslint clean.

## Numbers checked (9 December 2026)
- The snapshot covers 55 meshes, 1,606,828 triangles, 49,226 instances, 53 mitochondria, 5,003 ribosomes, `MITO_HOT` (-4.071175, -5.085171, -0.6) and the transport anchor (mt 111, seg 34).
- The streams, in order, are listed in `docs/CELL-INVENTORY.md`: `neuronCell-layout`, `-golgi`, `-er2`, `-crowd`, `-grain`, `-build`, `-build2`, noise `neuronCell-surface`, and `mito-<i>`.
- The place cites sources inline (`SRC`). The inventory maps every one of them to a `sources.json` key.

## Rules
- The brief rules (the explorer-step agent type has them). Heavy jobs through the lock.
- Moving, not rewriting. If a literal is used in two places with different meanings, give it two spec fields.
