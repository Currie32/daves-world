# Step k3: the placing code moves into the kit

Part of `kit.md` (the cell kit, v1 phase 1). Needs k2, which is merged: `kit/cell/spec.js`, `kit/cells/ca1Soma.js`, and `places/neuronCell.js` reading `SPEC`. One subagent turn, about an hour. No visible change: **the snapshot must stay byte-equal.**

## Goal
1. **`kit/cell/layout.js`** exports `layoutCell(spec, cell)`, which returns the same object `makeLayout()` returns today (`{ stacks, mitos, lyso, vesicles, golgiVes, ser, mts, nfs, cargo }`).
   - `cell` holds what is the neuron's own geometry and stays computed in the place: `sd` (`cellSd`), `nucPoint`, `nucDist`, `frameAt`, the branch list `BR` (with its `key`, `b`, `mt`, `mito`, `ser`, `sM`), and the named branches the layout uses (`trunk`, `obliques`, `prims`, `axon`).
   - It makes **one** `createRng(spec streams' layout name)` and passes the same `rng` object to each organelle module in today's order. The draw order inside each module is today's, line for line.
2. **One module per organelle kind** under `kit/cell/organelles/`, each exporting `place<Kind>(L, rng, spec, cell, helpers)` that pushes into `L` exactly what that section of `makeLayout` pushes today:
   - `roughER.js` (the stacks), `mitochondria.js` (cluster, body, branches), `lysosomes.js`, `vesicles.js` (Golgi and free), `smoothER.js`, `filaments.js` (microtubules, neurofilaments, and the cargo, if it sits in that section today; otherwise `cargo.js`).
   - Shared helpers that several sections use (`segDist`, `nearGolgiVol`, `nearStack`, `nearGolgi`, `clash`, `endsOk`, `addMito`) go in `kit/cell/geom.js`, or stay local to the one module that uses them. They close over `L`, so pass `L` in; don't turn them into globals.
3. **The add-ons move too**, each keeping its own stream: `makeNissl(L)` (`-er2`) becomes `kit/cell/organelles/nissl.js` and `makeCrowd(L)` (`-crowd`) becomes `kit/cell/organelles/crowd.js`, with `transportKeepOut` alongside. `neuronCell.js` keeps exporting `makeNissl`, `makeCrowd` and `CROWD_N` under the same names (thin wrappers that pass the spec and cell), so nothing that imports them changes.
4. **`places/neuronCell.js`** keeps the branch setup (`frameAt`, `behind`, `trunk`, `obliques`, `prims`, `forks`, `BR`, `CONTENT_BRANCHES`) and calls `export const LAYOUT = layoutCell(SPEC, { sd: cellSd, nucPoint, nucDist, frameAt, BR, trunk, obliques, prims, axon })`. Everything after `LAYOUT` (models, anchors, `REF`, text, timeline, build) is untouched; `build()` is k4.
5. **Docs:** `docs/CELL-INVENTORY.md`'s generator column names the new module for each part.

## Byte-equal rules (the snapshot is the referee)
- **Copy expressions verbatim.** Don't regroup arithmetic (`a + b + c` to `a + (b + c)`), merge constants, or replace a loop with `map`: floating-point sums change in the last bit and the rounded snapshot can still flip.
- **Same draws, same order.** Every `rng.*` call stays, including ones whose result looks unused, and `rng.chance` short-circuits stay where they are (`a || rng.chance()` draws only sometimes).
- **No module-level random state.** `layoutCell` must be callable twice and give the same result; add a test for that.
- Literals that k2 left in `makeLayout` (listed in the inventory note) move with their code as they are; moving them into the spec is not this step.

## Files it may touch
- New: `kit/cell/layout.js`, `kit/cell/geom.js` (if used), `kit/cell/organelles/*.js`, `kit/cell/layout.test.js`.
- Edit: `places/neuronCell.js` (the layout section and the two add-ons only), `docs/CELL-INVENTORY.md`.
- Not the fixture, and not `kit/cells/ca1Soma.js` unless a value is missing (say which).

## Acceptance
- `npx vitest run src/lib/explorer/places/neuronCell.snapshot.test.js src/lib/explorer/kit/cell` passes, and `git diff --stat` shows nothing under `__snapshots__`.
- `kit/cell/layout.test.js`: `layoutCell(CA1_SOMA, cell)` called twice gives deep-equal results; each organelle module, called alone on a fresh `L` after the earlier ones, adds the expected count for the neuron (9 stacks, 53 mitochondria in all, and so on: take them from the snapshot).
- `places/neuronCell.js` shrinks by roughly the 230 lines of the layout and add-ons; `grep -n "createRng" places/neuronCell.js` lists only the build streams (`-build`, `-build2`, `-golgi`, `-grain`).
- One full explorer vitest under the lock; eslint clean.

## Numbers checked (9 December 2026)
- `makeLayout` is `places/neuronCell.js` lines 111 to 264, sections in this order: rough ER stacks, mitochondria, lysosomes, vesicles, smooth ER, microtubules and neurofilaments. `LAYOUT = makeLayout()` is line 265.
- `transportKeepOut`, `makeNissl` (stream `-er2`) and `makeCrowd` (stream `-crowd`) are lines 274 to 348.
- The build streams `-build`, `-build2`, `-golgi`, `-grain` are in `build()` (line 585 on) and stay for k4.
- The snapshot: 55 meshes, 1,606,828 triangles, 49,226 instances, 53 mitochondria, 5,003 ribosomes, `MITO_HOT` (-4.071175, -5.085171, -0.6).

## Rules
- The brief rules (the explorer-step agent type has them). Heavy jobs through the lock.
- Moving, not rewriting. If the snapshot changes, find the line that changed the draw or the arithmetic and put it back; never update the fixture.
