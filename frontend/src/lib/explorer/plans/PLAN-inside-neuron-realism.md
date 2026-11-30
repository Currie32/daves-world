# Plan: make "Inside a neuron" look more realistic (items 1, 2 and 6 of the agreed list)

Worktree: `.claude/worktrees/realism`, branch `inside-realism` from `science-integration`
(`git worktree add -b inside-realism ../realism science-integration` from the integ worktree; symlink `frontend/node_modules` to
`.claude/worktrees/integ/frontend/node_modules` and `frontend/.env.local` to
`frontend/.env.local`; NEVER run npm install). Paths below are relative to `frontend/src/lib/explorer/`.

Read first: `SPEC.md` (Principles, "Consistent across levels", Labels, "Level 3b"), `places/neuronCell.js` (the whole place; `makeLayout()` is
the seeded layout, `build()` makes the meshes; `COL` palette; `setLook`), `kit/organelles.js`, `kit/neuronMesh.js` (`PAL`, `LOOKS`,
`setLookOn`), `kit/blobs.js`, `labels.js`, `pins/neuronCell.json`, `labels.test.js`, `places.test.js`, `scripts/shoot-steps.mjs`,
`scripts/explorer-mem.mjs`. The place is built in the browser (it is NOT a level package yet; a later task will migrate it), so put all new
generation in pure, three-free-where-possible modules under `kit/` so a later bake can reuse it.

## The problem (user: "how can we make inside a neuron look more realistic?")
Looking at `.claude/worktrees/checks/shots/inside-after/neuronCell-1440x900-step3.png` and `step4.png`: a few organelles float in an empty flat
pink cytoplasm; the rough ER is a few small stacks away from the nucleus; the Golgi is five smooth bowls; there is only the realistic and the
Golgi-stained look.

## Hard rules (the user's, non-negotiable)
- Our own geometry only; true size always (ribosome about 25-30 nm, existing `IcosahedronGeometry(0.014)` = 28 nm; a membrane 5 nm); no
  cartoon devices; plain words; never invent a source (Crossref-verify every new article, look ids up in the EBI OLS by exact label).
- **Consistency**: the cell, its membrane, spines, filaments, cargo and all existing organelle POSITIONS stay exactly as they are (the zoom
  from "A whole neuron", the child level "Transport on a microtubule" and the labels depend on them). Do not change the order of calls on
  the existing `createRng('neuronCell-layout')` stream: every new random choice uses its OWN new seed names (e.g. `'neuronCell-crowd'`,
  `'neuronCell-er2'`) and is computed AFTER the existing layout, rejecting anything that touches existing mitochondria (capsules), lysosomes,
  the Golgi, the nucleus (+ envelope gap), filaments (clearance 0.05 µm) or the cell wall (`cellSd`). Existing mesh and part order stays;
  new parts are appended at the end of the parts list so existing pins (part + mesh index) stay valid.
- Commit after every part that passes its checks: `git -c core.hooksPath=/dev/null commit`, stage only your own paths (never `git add -A`,
  never bare `git stash`), messages end with
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVY9cDLoo7B64MuHQy`.
- Headless scripts: software rendering only (`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`), run with `npx -y node@22`.
  Nothing in /tmp or the session scratchpad; screenshots go to `.claude/worktrees/checks/shots/realism/`.
  Do not deploy. Do not touch the main checkout, other worktrees, CLAUDE.md, App.jsx, projects.json, vite.config.js.
  Use dev-server port 5199. Start the dev server as a managed background process and stop it at the end.

## Part A: crowded cytoplasm (new `kit/cytoplasm.js`, pure)
What a real cytoplasm looks like: densely packed with protein, ribosomes free and in strings (polysomes: several ribosomes on one mRNA,
spacing about 30-40 nm, curved chains of 4-12). Draw, in the soma and the first branch stretches inside `NEAR`, behind the cut plane (z < ~0.05):
1. **Free ribosomes and polysomes** as instanced meshes (same ribosome size and colour as the rough-ER ribosomes), a new part `polysomes`
   "Free ribosomes and polysomes (cytoplasm)". Count chosen by a budget (below), clearly labelled in the text as "fewer than in life".
2. **Cytosol grain**: the thousands of small proteins (3-8 nm) are far below a pixel at these scales, so render them as a faint depth-faded
   point cloud or shader grain (not clickable, no part), low contrast so labelled organelles still stand out. State in the text that this
   stands for the dense mix of proteins and is not individual molecules at true position.
3. Optional gentle Brownian jiggle of the free ribosomes only if it costs nothing measurable; otherwise none.
Budget (measure, report): added triangles <= 200k in total; layout in Node <= 400 ms; entering the place adds no more than +500 ms to the
longest freeze measured by `scripts/explorer-mem.mjs` (run old build and new build back to back; headless software rendering cannot measure
shader-compile freezes fairly, say so); heap +<= 15 MB. Use `InstSet` and the camera-distance pattern already used for spines if needed.
Tests (`kit/cytoplasm.test.js`): deterministic; no free ribosome inside an organelle/nucleus/outside the cell; no two overlap; counts within budget.

## Part B: rough ER and Golgi that look like a neuron's (edit `places/neuronCell.js` build + a new layout appendix)
- Nissl substance: more and larger rough ER sheet stacks, curved around the nucleus (use `sheetGeometry` with a bend), added by a SECOND
  pass (new rng) after the existing 9 stacks; the nearest stacks are **continuous with the outer nuclear membrane**: a flared bridge
  (a ruled sheet or tapering tube geometry in `kit/organelles.js`) from the sheet's inner edge to the envelope, endpoints exactly on the
  outer membrane (test: every bridge end within 30 nm of `nucDist = 0`). Ribosomes sit on the new sheets as on the old ones (these join the existing
  `ribosomes` part ONLY if you can append without moving existing instance indexes; otherwise a new part `ribosomes2`... prefer appending to the end of the same instanced array).
- Golgi: keep the 5 plates' positions/axis; make each plate fenestrated (holes) and rim-tubulated (short tubules at the rim), a little more curved,
  as in Farquhar & Palade 1998. Keep the part id `golgi` and mesh index 0.
- Part text, `SRC` sources: Alberts 2014 (ER continuous with the nuclear envelope; Nissl), Palay & Palade 1955, Farquhar & Palade 1998
  (already in the file), plus any NEW source you Crossref-verify. Candidates to verify (drop any that do not verify, record the Crossref JSON
  in `.claude/worktrees/checks/research/crossref-realism.json`): Fulton 1982 "How crowded is the cytoplasm?" Cell 30:345-347; Ellis 2001
  "Macromolecular crowding: obvious but underappreciated" Trends Biochem Sci 26:597-604; Milo 2013 "What is the total number of protein
  molecules per cell volume?" BioEssays 35:1050-1055; Friedman & Voeltz 2011 "The ER in 3D: a multifunctional dynamic membrane network"
  Trends Cell Biol 21:709-717. Standard ids for new parts (EBI OLS, exact labels, never from memory): cytosolic ribosome, polysome; add to `xrefs.js`.

## Part C: a third Look, "Electron microscope" (`em`)
A real micrograph is greyscale: membranes dark (heavy-metal stain), ribosomes black dots, nucleus with dark clumped chromatin at the edge and
paler centre, mitochondrial matrix mid-grey with dark cristae, cytoplasm light grey and grainy. Add `{ id: 'em', label: 'Electron microscope', note }`
to the place's `looks` and handle it in `setLook`: every material of the place (cell membrane mats via `setLookOn`/`LOOKS` — add an `em`
entry to `LOOKS` in `kit/neuronMesh.js` only if the whole neuron can keep working unchanged; the whole neuron does NOT offer `em`, so verify
`engine.js` falls back to the parent's/realistic look when you leave to a place that lacks it, in BOTH directions, including the zoom into
"Transport on a microtubule" and back) maps to a grey with a tuned contrast curve; light grey background; roughness 1, no coloured rim light, grain via the
existing fog/point shaders. The look's note must say plainly: "A stylised view: real electron micrographs are grey because the stain is heavy metal,
not colour; here it is shading, not a photograph." Legend swaps to grey-level meanings under this look (or hides colour swatches).
Tests: build the place in Node (as `places.test.js` does), apply `em`, and assert every mesh material colour (and instance colours sampled) has
|r-g|,|g-b| <= 2/255; switching back restores the exact original colours.

## Labels and checks
- The label pins for existing labels must stay valid. Run `npm run labels:pins neuronCell` (WITHOUT `--force`; existing pins are kept while they
  validate; report any that move), `labels.test.js` (fast check) in the realistic look; then the browser checker against your dev server:
  `npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:5199 --only=neuronCell --sizes=1440x900,1100x820`; must be 0 problems.
  New particles must not hide a label's target (keep them clear of the pinned points by 0.15 µm) — report if you had to adjust.
- `npm test` (all), eslint on touched files, `npm run build`, `npm run knowledge` (revert pure-timestamp diffs such as
  `models/hodgkin-huxley.results.json`).
- Screenshots of every step in all three looks (`scripts/shoot-steps.mjs shoot http://127.0.0.1:5199 neuronCell <dir> 1440x900`; extend it only
  if it hard-codes two looks) plus a before/after pair of steps 1-5 in the realistic look; `shoot-zoom.mjs` frames of the zoom from "A whole neuron"
  into "Inside a neuron" to confirm the arrival is unchanged (existing look: same frames within noise 0.3%). Describe honestly what looks better and what does not.
- Update `SPEC.md` ("Level 3b": crowding, Nissl continuity, fenestrated Golgi, the `em` look; remove the sentence "ribosomes are fewer than in life" or correct it).
- Memory/perf walk: `scripts/explorer-mem.mjs http://127.0.0.1:5199 neurons,neuron,neuronCell,neuron,neuronCell` before (build from `science-integration` in a second
  worktree dir or via `git stash`-free checkout of the old commit into a scratch worktree under `.claude/worktrees/`) and after; report both tables.

## Report
Files changed, test counts, bounds measured (triangles, layout ms, heap, freezes before/after), label checker lines, which pins (if any) changed,
screenshots and an honest verdict. Do not merge; the main session reviews and merges.
