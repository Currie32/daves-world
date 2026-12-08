# Step 2b2: nucleosome level, atoms on the neighbours near the camera

Part of `../PLAN-complete-detail.md` (section 5.1, task 2). One subagent turn, about an hour. Needs step 2b1 (the +1's atoms as impostors).

## Goal
Step 2a drew the 68 neighbour nucleosomes inside the bounds as a coarse form:
- the octamer beads as impostors;
- the wrapped DNA as a smooth 2 nm tube;
- the linkers as tubes.

Up close, a smooth tube next to the +1's atoms breaks the complete-detail rule. Give each neighbour the **atom form** when it is nearer than the 4 px switch (owner decision: about 121 nm at 900 px render height, 243 nm at pixel ratio 2), and keep the coarse form beyond. The atom form is the +1's own atoms as a template: wrapped DNA atoms, beads, tails, arginines and H1, turned by the copy's pose. The switch uses `engine/detail.js` with the 12% hysteresis from `kit/lod.js`.

## Files it may touch
- `levels/nucleosome/runtime.js`: the neighbour block (the HOOK comment from step 2a).
- `levels/nucleosome/bake.js`: only if a small extra array is needed, such as a per-copy seed. Nothing per-atom is stored, and the package stays at or under 1 MB.
- `levels/nucleosome/nucleosome.test.js`.

## What to build
- **Budget first.**
  - Count the atoms in one copy's atom form and multiply by the copies within the switch distance at the default view and at the 6 spots used in step 2a. Write the numbers into a short comment in `runtime.js`, and into `PLAN-complete-detail.md` section 5.1 under a "Measured (step 2b2)" line.
  - If the default view would exceed 400k impostor triangles on the software check, keep **nearest-first** atom copies up to that cap. Raise `detail.overBudget` (see `engine/detail.js`) rather than dropping them silently.
- **One atom impostor set** holds every copy in atom form, with capacity for the cap. When the near set changes, rewrite only the changed copies. A copy in atom form hides its coarse beads and wrap tube, so it is drawn once.
- **Linkers:** a linker whose two ends are both in atom form shows its DNA atoms. Build them with the same DNA generator the +1 uses (`dnaAlong` or what `bake.js` uses), along the link's path, at runtime, and cache them per link. Otherwise it stays a tube.
- Each copy keeps its 2a crowding shade and wobble, and gets its own tail phase from `kit/template.js` `tailPhases`.

## Acceptance
- **Detail test:** 200 seeded cameras inside `nav.bounds`. No copy nearer than `switchDistance(atom 0.34 nm, 4 px)` is in coarse form, unless the cap is reached; then the nearest copies are atom form and `overBudget` is set. Each copy is drawn once.
- **Budget test:** at the default pose, impostor triangles stay at or under 400k.
- **Screenshots:**
  - the default view, plus 3 of the step 2a spots, at 1440x900;
  - one close-up where an atom-form neighbour sits beside a coarse one farther away, to show the switch is not jarring.
  - Look at them and do a realism pass.
- **Label checker:** `--only=nucleosome` at both sizes gives 0 problems.
- eslint, the explorer vitest, `npm run bake:levels` and the build pass.

## Rules
- The standing rules in `../../docs/WORKFLOW.md` and `../../docs/ADDING-A-LEVEL.md`.
- One headless Chrome at a time, with software rendering.
