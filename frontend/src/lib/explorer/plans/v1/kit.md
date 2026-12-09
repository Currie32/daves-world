# Cell, organelle and molecule kit (v1 phase 1)

Part of `../PLAN-v1.md` phase 1 (foundations), "do this one first" after m1. This file is the overview and the step table. Each step gets its own plan (`kit-k<n>.md`), written when the step is next; k1's is written.

## Goal
One cell kit serves every cell type in v1. A new cell becomes mostly a sourced parameter file (a **cell spec**): its shape, its nucleus, and which organelles it holds, how many, and how big. The kit places them and builds their meshes with matched detail levels.

**The proof** (PLAN-v1): "Inside a neuron" (`places/neuronCell.js`, 1,048 lines today) is rebuilt on the kit with the same look.

## How (the safe order)
"Inside a neuron" must not change while its code moves, because other things depend on its exact layout:
- the mitochondrion level's zoom anchor (`MITO_HOT`) and the transport level's anchor are found from it;
- the label pins in `pins/neuronCell.json` are measured on it;
- the owner's "consistent zooms" rule.

Today the layout comes from named random streams: `neuronCell-layout`, then the add-ons `neuronCell-er2` and `neuronCell-crowd`, then `neuronCell-build` and `-build2` for build-time detail. The kit therefore starts by **moving code, not rewriting it**:
1. **Lock in today's result with a snapshot test** (k1): the layout, the instance counts, the triangle totals per part, and the anchors.
2. **Move the data, then the layout, then the build** into `kit/cell/`, each step keeping the snapshot equal (k2 to k4).
3. **Only then add the general packer** that new cell types use (k5). The neuron keeps its own placing path, so its picture can never drift.

## Steps

| Step | What | Depends on | Acceptance |
|---|---|---|---|
| k1 | Snapshot test of today's "Inside a neuron", and a parts inventory (`docs/CELL-INVENTORY.md`). No code change. | w1 | the snapshot test passes; the inventory lists every part with its numbers, sources, generator and random stream |
| k2 | `kit/cell/spec.js` (cell spec schema and validator) and `kit/cells/ca1Soma.js` (the neuron's spec: the constants moved out of `neuronCell.js`, with source keys). `neuronCell.js` reads the spec. | k1 | snapshot unchanged; validator tests |
| k3 | Placing moves to `kit/cell/layout.js` and one module per organelle kind under `kit/cell/organelles/`, with the same streams in the same order. `neuronCell.js` calls `layoutCell(spec)`. | k2 | snapshot unchanged (byte-equal layout JSON) |
| k4 | Building moves to `kit/cell/build.js`: meshes, materials, detail levels through `engine/detail.js`, and a parts list for the click cards. `neuronCell.js` keeps only the parent's outer surface, the cut, the timeline and the text. | k3 | snapshot unchanged; step shots against the w3 baseline within control plus 0.3 points; label check 0 problems |
| k5 | `kit/cell/pack.js`: the general packer for new cells. It places organelles from sourced counts or volume fractions in any cell shape (signed distance function), with free-space checks, deterministic and seeded. A test cell spec proves it. The neuron keeps its own placing path. | k4 | no overlaps; counts and fractions within 10%; same seed gives the same result; a test cell builds in Node |

After k5, new organelle kinds (peroxisomes, a cilium, the cell types' own specials) and new cell specs come with the slices that need them (glia first). Cards for kit parts go through the card pipeline (`cards`).

## Rules for every kit step
- Our own geometry; every number cites a source key already in `knowledge/sources.json` (or a new Crossref-verified one); true size; plain words.
- Moving code must not change a single number: the snapshot test is the referee. If a step needs a visible change, it is a separate step, with shots.
- Kits extract shared code once real uses exist (ROADMAP "Rules for every kit"). k5 is the exception the owner asked for: the kit comes first, so the slices can use it.
