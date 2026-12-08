# Step 2a: nucleosome, real neighbours (coarse form)

Part of `../PLAN-complete-detail.md` (section 5.1). One subagent turn, about an hour. It needs step 1b (`kit/template.js`), which is merged.

## Goal
The nucleosome level draws one nucleosome in full: the +1 nucleosome, with atoms, histone beads and tails. Its neighbours are faint ghosts: `nb:*` arrays and `nbMeshes` in `levels/nucleosome/bake.js`, a core disc plus a wrap tube for the few within `NEIGHBOUR_REACH`. Replace the ghosts with **real neighbour nucleosomes**:
- every nucleosome of the first chromatin chain inside the level's `nav.bounds`, read from `getBaseChain()` (`levels/chromatin/anchor.js`);
- each drawn as a copy of one nucleosome template, using `kit/template.js` with per-copy variation;
- in a **coarse form**, which is histone beads plus a DNA tube at the true superhelix.

Atom detail near the camera is step 2b. Don't build it here; leave a clear hook.

## Files it may touch
- `levels/nucleosome/bake.js`: the neighbour section only.
- `levels/nucleosome/runtime.js`: draw the copies with `InstancedMesh`. Neighbours are no longer faded ghosts; they get the same palette as the +1 nucleosome, slightly shaded by `crowding`.
- `levels/nucleosome/test.js`: existing coincidence tests must stay green; add new ones.

## What to build
- One nucleosome template from `kit/nucleosome.js`. Use the same octamer beads and the same superhelix as the +1 nucleosome, in the nucleosome's natural frame with its origin at the particle centre.
- Copies: the chain's nucleosome poses (`nuc:pose`) inside `nav.bounds`, mapped into the level's frame with the same transform the +1 nucleosome uses. Variation comes from `buildInstances` (tails seed, mark, wobble, shade).
- The DNA linkers between neighbours stay as tubes, following the chain's linker path. They must connect the copies; no gaps.
- **Package size:** store poses and seeds only (12 + 1 floats a copy), not per-copy atoms. Keep `data.bin` at or under 1 MB.

## Acceptance
- **Tests:**
  - every chain nucleosome inside the bounds is drawn once;
  - copy k's histone beads equal the template transformed by pose k (within 0.01 nm);
  - the +1 nucleosome still coincides with the chain's `plus1`, as the existing test checks;
  - the package is no more than 1 MB.
- **Screenshots:** 6 off-centre spots inside the bounds, plus the default view, at 1440x900, saved to `.claude/worktrees/checks/shots/step-2a/`. Look at them: neighbours must read as real nucleosomes and must not hide the +1 nucleosome in the default view. If they do, fade only those between the camera and the +1, and say so.
- **Label checker:** `--only=nucleosome` gives 0 problems.
- Bake twice; the second run reports 0 baked. eslint and build pass.

## Rules
The standing rules in `../../docs/WORKFLOW.md`, and the hard rules in `../../docs/ADDING-A-LEVEL.md`. Our own geometry only. True size.
