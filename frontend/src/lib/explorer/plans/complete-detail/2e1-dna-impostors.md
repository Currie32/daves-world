# Step 2e1: DNA level, atoms as impostors (same look, far fewer triangles)

Part of `../PLAN-complete-detail.md` (section 6, the over-budget levels). One subagent turn, about an hour. Needs 1a. Step 2d builds on it.

## Goal
The DNA level (`levels/dna/runtime.js`) draws 1.48 M triangles at the default view (measured 8 December, `scripts/explorer-detail-audit.mjs --only=dna`), over the 400 k software-check budget. It is ball-and-stick: every atom is an instanced 14 x 10 sphere and every bond an instanced 7-sided cylinder, for the main 44 bp and the faded extensions (`ext:atoms`, `ext:bonds`). Do what step 2b1 did for the nucleosome:
- **Measure first:** triangles by mesh (atoms, bonds, extensions, the rest) at the default view. Write them into a comment and into PLAN section 6 under "Measured (step 2e1)".
- Draw every atom as a sphere impostor from `kit/impostor.js` (2 triangles each), with the same colours, sizes, roughness and lighting as today.
- Bonds: keep them as meshes if they then fit the budget; if not, cut their sides where they are under the pixel rule (`kit/lod.js`, 1 px) and say what you did.
- The hydrogen bonds, highlights and every step's effects keep working (check each step's code path that touches `atoms:*`, `bonds:*` or `ext:*`).

## Files it may touch
- `levels/dna/runtime.js`, `levels/dna/dna.test.js`.
- Not `piece.js` or `bake.js` unless a test shows a real need; say so if you do.

## Acceptance
- **Triangle count:** default view at or under 400 k (`__explorer.info()` in the browser and a Node test with the audit's counting).
- **Same look:** step shots at 1100x820, before, after and a control. Every step's difference within 1.5% of pixels (the 2b1 rule for impostors), and look at each pair.
- **One close-up** at about 2 nm from the helix, to show the impostor spheres meet the bonds cleanly.
- **Label checker:** `--only=dna` at both sizes, 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
