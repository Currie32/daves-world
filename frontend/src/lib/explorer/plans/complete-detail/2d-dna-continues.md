# Step 2d: DNA level, the strand continues past 44 base pairs

Part of `../PLAN-complete-detail.md` (section 5.1, the dna level). One subagent turn, about an hour. Needs 2e1 (the DNA level's atoms as impostors) and 2c1 (the chain by tile, and how the chain's links are read).

## Goal
The DNA level builds 44 bp (`levels/dna/piece.js`, 14.9 nm) and fades out 36 bp extensions at each end. Up close those faded ends break the complete-detail rule. The 44 bp is a piece of the +1 nucleosome's entry linker, in the nucleosome-depleted region (150 bp, 51 nm, to the -1 nucleosome). Make the DNA continue at full detail along the chain's own path:
- the rest of the NDR on both sides, then the wrap onto the +1 and -1 nucleosomes, as atoms (impostors), from the same DNA generator and the same sequence the nucleosome level uses, so the two levels show the same DNA;
- the faded extensions removed;
- past the reach of `nav.bounds`, nothing needs to be built; bounds are set to what is built minus a margin.

## What to check first
- How the nucleosome level and the DNA level share the 44 bp today (`piece.js`, the coincidence tests in `dna.test.js` and `nucleosome.test.js`). Those tests must keep passing unchanged.
- How 2c1 reads link points; use the same source.

## Files it may touch
- `levels/dna/runtime.js`, `levels/dna/bake.js` (staying at or under 1 MB), `levels/dna/dna.test.js`, `levels/levels.json`.

## Acceptance
- **Coincidence tests:** unchanged and passing; a new test that the continued strand's atoms match the nucleosome level's linker atoms over their shared stretch (same positions to 0.01 nm).
- **Budget:** default view at or under 400 k triangles.
- **Screenshots:** default view before and after (only the ends should change), plus 2 fly shots toward each end, showing DNA continuing at full detail. Realism pass.
- **Label checker:** `--only=dna` at both sizes, 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
