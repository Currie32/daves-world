# Step k4: the building code moves into the kit

Part of `kit.md` (the cell kit, v1 phase 1). Needs k3 (merged: `kit/cell/layout.js` and `kit/cell/organelles/`) and w3 (the baseline shots; until w3 is merged, take a "before" set on 5203 instead). One subagent turn, about an hour and a half. No visible change.

## First: make the referee strict enough (its own commit, before any move)
Today's snapshot records, for the build, only each mesh's name, instance count and triangle count, and the parts list. The build also draws random numbers (`rngB` from `neuronCell-build` is used in several sections: lines around 457, 469, 470, 496, 594 and 635 today; `-build2` and `-golgi` and `-grain` in theirs), and a moved draw would change instance matrices or vertex positions without changing any count.
- Extend `places/neuronCell.snapshot.test.js` so each mesh row also records:
  - a hash of its geometry's position attribute, rounded to 1e-6;
  - for instanced meshes, a hash of the instance matrices, rounded to 1e-6, and of `instanceColor` if present;
  - its material's colour (hex), opacity and `transparent` flag.
- Regenerate the fixture **once, with today's code, before moving anything**, and commit that alone ("k4: snapshot also records geometry, instance and material hashes"). Run it twice to show it is stable. From then on the fixture is frozen for the step.

## Goal
1. **`kit/cell/build.js`** exports `buildCell(spec, layout, cell, ctx)` that builds the cell's inside: everything `build()` makes today from the plasma-membrane lining inward:
   - nucleus (envelope, lining, pores, chromatin, nucleolus), rough ER sheets and their ribosomes, smooth ER, Golgi plates and vesicles, mitochondria, lysosomes, microtubules, neurofilaments, cargo, crowd and grain.
   - One module per kind under `kit/cell/build/` (`nucleus.js`, `roughER.js`, ...), each `build<Kind>(out, layout, spec, cell, ctx)`. The shared helpers (`put`, `m4`, the quaternions) go in `kit/cell/build/util.js`, made per call.
   - **Streams:** `buildCell` creates `rngB` from the spec's `build` stream once and passes the same object through the modules in today's section order; `-build2`, `-golgi` and `-grain` stay created inside their own sections, at the same point. Every draw stays where it is (same rules as k3: verbatim expressions, short-circuit draws untouched).
   - It returns `{ within, parts }`: the group of inside objects, and a parts list of `{ id, name, objects, extra }` **without text**. The place adds `text` and `sources` from its own `TXT` and `SRC` (they stay in the place, which owns the words), so the parts list it registers is identical to today's.
2. **`places/neuronCell.js` keeps:** the parent's outer surface (the plasma membrane meshes and the spines, which come from `kit/neuronMesh.js`), the cut plane and the opening of the cut, the per-frame work, the timeline, `TXT`, `SRC`, `COL` and the label anchors. Its `build()` calls `buildCell` and wires the result in the same order into the scene graph, so mesh order in the snapshot is unchanged.
3. **Detail levels:** move whatever level-of-detail handling each part has today (the inventory's last column) with its code. Adding new detail levels is **not** this step: if one is wanted, list it in the report for a later step.
4. **Docs:** `docs/CELL-INVENTORY.md`'s generator column names the build module for each part; `kit.md`'s k4 row is marked done by the merge.

## Files it may touch
- New: `kit/cell/build.js`, `kit/cell/build/*.js`, `kit/cell/build.test.js`.
- Edit: `places/neuronCell.snapshot.test.js` and its fixture (**only** in the first commit, from today's code), `places/neuronCell.js`, `docs/CELL-INVENTORY.md`.

## Acceptance
- The strict snapshot (first commit) passes on today's code twice in a row, and still passes, unchanged, after the move. `git diff <first commit>..HEAD -- places/__snapshots__` is empty.
- `kit/cell/build.test.js`: `buildCell` twice gives equal mesh rows (names, counts, hashes); no module-level state.
- `places/neuronCell.js` is mostly the outer surface, cut, timeline and text; report its new line count (it is 822 lines after k3).
- **Browser (one Chrome, under the lock):** step shots of "Inside a neuron" against the w3 baseline (or a 5203 "before"), at 1100x820, each within its control plus 0.3 points; label checker on `neuronCell` at both sizes with no problems beyond the 2 known ones (tour step 1 "One membrane wraps the whole cell", target covered by "ui", at t = 3.0 and 4.8, which happen on the unchanged code too).
- One full explorer vitest under the lock; eslint clean.

## Numbers checked (9 December 2026)
- `build()` starts at line 357 of `places/neuronCell.js` (822 lines after k3). Sections in order: cut plane, plasma membrane, nucleus, rough ER (with `-build2`), smooth ER, Golgi (`-golgi`), mitochondria, lysosomes, microtubules / neurofilaments / cargo, crowd and grain (`-grain`), then the cut opening and per-frame work from line 726; `register` at line 794.
- Snapshot: 55 meshes, 1,606,828 triangles, 49,226 instances.

## Rules
- The brief rules (the explorer-step agent type has them). Heavy jobs through the lock.
- Moving, not rewriting. If the strict snapshot changes after the move, find the draw or expression that moved and put it back; never regenerate the fixture after the first commit.
