# Step k1: snapshot of "Inside a neuron", and a parts inventory

Part of `kit.md` (the cell kit, v1 phase 1). One subagent turn, about an hour. No change to how anything looks or works.

## Goal
1. **A snapshot test** in `places/neuronCell.snapshot.test.js`. It builds the place in Node, the way the other place tests do; read `places.test.js` and an existing place test for the pattern. It compares against a committed JSON fixture `places/__snapshots__/neuronCell.layout.json` (or vitest's `toMatchFileSnapshot`). The fixture records:
   - **the layout:** every placed item from the layout and its add-ons (`LAYOUT` and the `-er2` and `-crowd` results), with positions, orientations, sizes and kinds, rounded to 1e-6 µm. Polysomes and grain points can be large: store their count, and a hash of the rounded coordinates, rather than every point;
   - **the build:** each mesh's name, instance count and triangle count, and the total triangles;
   - **the anchors other places use:** `MITO_HOT`, the transport anchor (`transportAnchor`, `vesicleStartY`), and `REF`.
   If a value is not exported, export it for the test, with no behaviour change. Say which exports you added.
   The test must fail when any placed item moves by more than 1e-6 µm, or when any count changes. Prove it by changing one number, then reverting.
2. **A parts inventory**, `docs/CELL-INVENTORY.md`: one table row per part that "Inside a neuron" draws. The columns are:
   - part;
   - what it is, in plain words;
   - count or density;
   - size;
   - the source key(s) in `knowledge/sources.json`, or "no source", as the code says;
   - the generator function and file;
   - the random stream it draws from, and in what order;
   - the detail levels it has today.
   It ends with a section, "What a cell spec needs". This lists the parameters that would let the same code place these parts in a different cell: shape, nucleus, per-organelle counts and sizes, and exclusion zones. It is the input to step k2's schema. Keep it factual: what the code does today, not what it should do.
3. Add the inventory to `docs/README.md`'s index.

## Files it may touch
- New: `places/neuronCell.snapshot.test.js`, the fixture, `docs/CELL-INVENTORY.md`.
- Edit: `places/neuronCell.js` (exports only), `docs/README.md`.

## Acceptance
- The snapshot test passes, and fails when one placed item is moved (shown in the report, then reverted).
- Every part in the build (each mesh name the place creates) appears in the inventory.
- Run the explorer vitest once, under the lock (`npm run heavy -- npx vitest run src/lib/explorer`). eslint is clean.

## Numbers checked (8 December 2026)
- `places/neuronCell.js` has 1,048 lines. Its random streams are `neuronCell-layout`, `neuronCell-er2`, `neuronCell-crowd`, `neuronCell-build` and `neuronCell-build2`, and the layout is computed once at import.
- Its kit imports: `kit/cytoplasm.js` (polysomes, grain), `kit/organelles.js` (sheets, pores, rods, lumps, bridges, Golgi plates), `kit/nissl.js`, `kit/golgi.js`, `kit/mitochondrion.js` and `kit/mitochondrionMesh.js`, `kit/nucleus.js`, `kit/pyramidal.js` and `kit/neuronMesh.js` (the parent's surface).
- `GRAIN_N` is 42,000 points. `NEAR` is a box of x 50, y 75, z 30 µm round the soma.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`. Heavy jobs through the lock; run only your own test files apart from the one full run.
- No behaviour change: if you are unsure whether an export changes anything, don't add it, and record the value from the outside instead.
