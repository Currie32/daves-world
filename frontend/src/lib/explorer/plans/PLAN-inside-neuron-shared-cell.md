# Plan: "Inside a neuron" becomes the same cell as "A whole neuron"

Worktree: create `.claude/worktrees/cell` on a new branch `inside-neuron` from
`science-integration` (run `git worktree add -b inside-neuron ../cell science-integration` from the integ worktree), symlink
`frontend/node_modules` -> `.claude/worktrees/integ/frontend/node_modules` and
`frontend/.env.local` -> `frontend/.env.local`, run `npm run bake:levels` once.
Paths below are relative to that worktree's `frontend/src/lib/explorer/`.

## The rule (from the user, permanent)

Zooming in or out must feel continuous: a child level shows the **same object** as its parent (same shape, branches,
colours, materials, position), only in more detail. A child may add detail inside and may cut the object open, but the cut is
shown happening. Never a different-looking copy. Add this as a principle to `SPEC.md` ("Consistent across levels").

## What is wrong now

`places/neuronCell.js` ("Inside a neuron", child of `neuron`, anchored at `SOMA_ANCHOR = [0, 0, 0]`) builds its own cell from a
hand-written `BRANCH_DEFS` list: 3 straight basal dendrites (the whole neuron has 6 that fork within about 20 µm), an extra
oblique 12 µm above the soma (the whole neuron's first oblique starts at about 38 µm), its own soma SDF (`cellSd`, numbers
copied from `kit/pyramidal.js` `SOMA`, without the whole neuron's surface noise), its own nucleus deformation, its own sparse
long-necked spines, and an opaque beige palette (`COL.outer 0xd9b4a8`), while the whole neuron (`places/neuron.js`, meshes in
`kit/neuronMesh.js`) is translucent pink with a soft rim and colour from thickness (`PAL` in neuron.js, `cellMaterial`).
Both levels use micrometres with the soma at the origin, and the zoom maps child to parent 1:1 (verify: `TR.childScale` of the
neuronCell anchor with its default camera is 1 within 1%; add that as a test).

## Design

`neuronCell` draws the whole neuron's own geometry, made by the same functions, plus what only the close-up needs.

1. **Outer surface = the parent's meshes.** Build `ca1()` once (cached already) and use `somaGeometry(cell)`,
   `dendriteGeometries(cell)`, `axonGeometries(cell)` and `buildSpines(cell, …)` + `updateSpineLod` from `kit/neuronMesh.js`, with
   `cellMaterial(shared, PAL.<part>.real, …)` exactly as `places/neuron.js` builds them (same alpha for the soma, same look
   settings as the "realistic" look). Move `PAL` and `LOOKS` out of `places/neuron.js` into `kit/neuronMesh.js` (or a new
   `kit/neuronPalette.js`) and import them in both places, so they cannot drift. Check what `neuron.js` does per frame for these
   meshes (spine LOD, minimum pixel width uniforms, `shared` updates) and do the same in neuronCell's `update`.
   Performance: the whole-cell meshes are what the parent draws already; keep them (frustum culling handles the rest). If the
   dendrite geometry is too heavy to also give an inner lining, only the lining and cut rims are limited to the near region (below).
2. **The cut opens on arrival.** A clipping plane owned by this place (not the shared `CUT_PLANES`): normal (0, 0, -1), starting
   far in front of the cell (nothing cut, e.g. offset 25 µm) and moving to z = 0 over about 1.5 s after the place is entered
   (follow the hippocampus pattern: wall clock, `born`, `place.animated = true` while moving; skip straight to open when the
   reader arrives by a direct jump/deep link only if that is simpler, but the zoom from the whole neuron must show it). Every
   membrane material of this place (outer meshes, lining, organelles that use `clip: true`) uses this plane. The cut rims (dark
   lines where the membrane meets z = 0) fade in when the plane reaches 0.
3. **Inner lining and cut rims near the soma.** The inside face of the membrane: the same soma geometry (and the branch tubes within
   the near region, about |x| < 50, |y| < 75 µm, |z| < 30) drawn with `side: BackSide` in a lighter tone of the same pink
   (choose it from `PAL.soma.real`, lighter; name the colour in the legend). Cut rims with the existing `lineSet` + `cutSegments`
   approach, from those same near-region geometries, in a darker tone of the same pink.
4. **Organelles inside the same surface.** `makeLayout()` keeps its seeds and logic but tests "inside" with `somaSd(cell)` (the
   whole neuron's own SDF, from neuronMesh) instead of `cellSd`, and walks the grown branches (`cell.branches`: trunk, basals and
   their forks, the axon, from `kit/pyramidal.js`) instead of `BRANCH_DEFS`, for microtubules, neurofilaments, cargo paths and
   the mitochondria in branches. Delete `BRANCH_DEFS`, `sampleBranch`, `CONE`, the local ellipsoid and `cellSd`; export a `cellSd`
   alias of the shared SDF if tests need the name.
5. **Nucleus.** One shape: export from `kit/neuronMesh.js` the deformation `nucleusGeometry()` uses (a `nucleusPoint(x, y, z)`
   on the unit sphere -> deformed point, from `SOMA.nucleus` and the same noise), use it in `nucleusGeometry()` and for
   neuronCell's two envelope shells, pores and chromatin limits (replace the local `NUC`, `nucPoint`, `nucDist` with versions built on
   it). The parent's faint nucleus and the child's envelope then coincide.
6. **Spines.** The parent's spines (same instanced spine shapes and LOD). The "marked" spine (`SPINE_AT`, the one whose membrane
   the Cell membrane place shows): choose one real spine of the grown cell inside the default view (on a basal or the trunk, clearly
   visible), and keep the label and the link text that point at it.
7. **Colours and text.** The legend lists the new colours (outer membrane: the whole neuron's pink; inner face; cut edge). The
   `what`/`text` wording stays true (e.g. "the pale lining" -> the new tone's name; "dendrites leaving at the top and bottom" stays
   true). Keep the step texts unless a statement becomes false (e.g. counts of branches); list every text change in the report.
8. **Labels.** Labels of `membrane`, `apical`, `basal`, `axon`, `spines` and region notes may point at places that moved; fix
   them so the browser label checker passes (`scripts/check-explorer-labels.mjs --only=neuronCell`, both sizes) without moving the
   scene for the labels' sake. Note: another branch (`label-pins`) is changing how labels pick targets; keep label changes minimal
   (positions and `at` points), no new anchor helpers.

## Tests (vitest)

- The soma surface of neuronCell is the parent's: same geometry function and same vertex positions as `somaGeometry(ca1())`
  (compare position arrays exactly).
- Every branch centreline neuronCell uses is a slice of a `ca1()` branch (same points).
- Spines: the instanced spine positions/kinds are those of `ca1().spines` (subset within the near region if limited).
- Palette: neuronCell's outer materials use `PAL.*.real` colours (the same objects/values the parent uses).
- `TR.childScale(anchor, viewHeight(child default camera))` is 1 within 1%.
- The cut plane starts with nothing cut and ends at z = 0; after it ends every organelle lies inside `somaSd(cell)` or a branch
  tube (port the existing layout tests).
- Existing tests that import `SPINE_AT`/`cellSd` from `places/neuronCell.js` keep working (update imports if names move).
- `npm test` all pass; eslint clean on touched files.

## Browser checks (headless, software rendering only: `--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`)

Start a dev server for this worktree: `npx vite --port 5196 --strictPort --host 127.0.0.1` (background; stop it at the end).
- Screenshot the zoom from the whole neuron into the cell body: open `/science/explore#neuron`, `goToStep(2)` ("The cell body
  combines the inputs"), then `goTo('neuronCell')`, and capture frames every ~150 ms through the transition and the cut opening
  (save them under `.claude/worktrees/checks/shots/inside-zoom/` with numbered names). Look at them: the cell must stay the same
  cell (same branches, same pink) and then open. Report what you see honestly.
- `npx -y node@22 scripts/shoot-steps.mjs shoot http://127.0.0.1:5196 neuronCell ../../checks/shots/inside-after 1440x900`.
- `npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:5196 --only=neuronCell --sizes=1440x900,1100x820` passes.
- `npx -y node@22 scripts/explorer-mem.mjs http://127.0.0.1:5196 brain,hippocampus,neurons,neuron,neuronCell,neuron` and report
  the neuronCell row (freeze, heap) next to today's (longest freeze about 4.1 s, total 7.5 s in the last run).

## Rules

- Work only in the new worktree. Never touch the main checkout, the integ, pilot or labels worktrees. Never bare `git stash`. No
  work in the session scratchpad or /tmp.
- Our own geometry only (MIT); life size; no cartoon devices; plain words; never invent sources (keep existing citations).
- Commit after each part that passes its checks (`git -c core.hooksPath=/dev/null commit -m "..."`, stage only your paths), with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVQJKiCgQsdQsswx5o`.
- Never the real GPU in headless scripts. Do not deploy.
