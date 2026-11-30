# Plan: new level "Transport on a microtubule" (child of "Inside a neuron"), built as a level package

Worktree: create `.claude/worktrees/transport` on a new branch `transport-level` from
`science-integration` (`git worktree add -b transport-level ../transport science-integration`, run from the integ worktree), symlink
`frontend/node_modules` -> `.claude/worktrees/integ/frontend/node_modules` and `frontend/.env.local`
-> `frontend/.env.local`, run `npm run bake:levels`. Paths are relative to that `frontend/`.

Read first: `src/lib/explorer/SPEC.md` (all of it: principles, "Consistent across levels", "Level packages", "Labels"),
`src/knowledge/KNOWLEDGE.md`, the hippocampus package (`src/lib/explorer/levels/hippocampus/{bake,runtime}.js`, `levels/bake.js`,
`levels/format.js`, `levels/loader.js`), `places/synapse.js` (the Healthy / Alzheimer's layer pattern: `layers`, `TXT` with an `ad` text,
`ctx.layer`), `places/ampa.js` + `models/ampa.js` (a scripted pure model driving a molecular scene), `kit/blobs.js` + `kit/proteins.js`
(organic protein surfaces at true size), `places/neuronCell.js` (the parent: microtubules, cargo and motors), `places/layout.js`
(VIEWS, `anchorFor`), `src/knowledge/sources.json`, `src/knowledge/parts/hippocampus.json`, `src/knowledge/steps/*.json`.

## The level

- id `transport`, name "Transport on a microtubule", parent `neuronCell`, body `microtubule` (atlas page), `layers: true`
  (Healthy / Alzheimer's / Side by side, like the synapse). Built as a **level package from the start** (`levels/transport/bake.js`
  generates everything; `levels/transport/runtime.js` builds three.js objects from the package and animates). No geometry generation in
  the browser.
- Scale: true size everywhere. 1 unit = 10 nm (add `VIEWS.transport` in layout.js with unit 1e-8; default view about 300-400 nm across).
- **Consistency with the parent (the user's permanent rule):** the child is the same microtubule, the same cargo vesicle and the same
  motor that "Inside a neuron" shows, in more detail.
  - Choose one cargo of `LAYOUT.cargo` in neuronCell whose microtubule runs in the **axon** (uniform polarity, plus end away from the
    cell body) and is in the default view; export what the child needs from neuronCell.js (e.g. `TRANSPORT_ANCHOR` = a point on that
    microtubule, its unit direction, and that cargo's radius), like neuron.js exports `SOMA_ANCHOR`. Keep the neuronCell change minimal
    (exports plus one `goTo` link, below): another agent is editing neuronCell.js (lining colour, looks) at the same time.
  - The transition only scales and translates (no rotation), so build the child with the microtubule axis along the parent
    microtubule's direction at the anchor, plus end the same way, and default camera from the same side as the parent's camera, so the
    cross-fade lines up. Colours: tubulin in the parent's microtubule green family (`0x6faf8c` as the mean; α a little lighter, β a little
    darker), vesicle in the parent's cargo pink (`0xd98fb5`), kinesin in the parent's motor purple (`0x8f7bb0`), neurofilaments (10 nm) in
    the parent's lilac (`0xbba9d1`). New things (dynein, tau, ATP) get new colours named in the legend.
  - Sizes match the parent: microtubule radius 12.5 nm; the vesicle radius = the chosen cargo's `r`; the vesicle sits the parent's
    distance from the microtubule (parent: `r0 0.0125 + 0.06 + c.r` µm).
  - Add a test that the child's microtubule radius, vesicle radius and colours equal the parent's, and that the anchor lies on the parent
    microtubule.
- Link: in neuronCell step `cytoskeleton`, add `goTo: 'transport', goToLabel: 'See a motor carry cargo ›'`.

## Facts and their sources (all Crossref-verified on 2026-11-25; add the new ones to `sources.json` with `verified: "2026-11-25"`)

Already in the registry: `alberts-2014`, `vale-1985` (kinesin discovered), `hirokawa-2010` (motors in neurons), `kapitein-2015`
(neuronal microtubules), `baas-1988` (axon microtubules all plus-end-out; dendrites mixed), `braak-braak-1991`.
New (copy fields exactly from `.claude/worktrees/checks/research/crossref.json`, which holds
title, authors in the registry's "Family I" form, container, year, volume, pages, DOI for each key; `type: "article"`, `url` =
`https://doi.org/<doi>`):
| id | what it supports |
|---|---|
| nogales-1998 | αβ-tubulin dimer structure; each monomer about 4 nm, dimer 8 nm along a protofilament |
| desai-mitchison-1997 | microtubule: 13 protofilaments, about 25 nm outer diameter (15 nm lumen), B-lattice with a seam, polarity (β-tubulin at the plus end), growth and shrinkage (curled protofilaments at a shrinking end) |
| svoboda-1993 | kinesin moves in 8 nm steps |
| schnitzer-block-1997 | one ATP hydrolysed per 8 nm step |
| yildiz-2004 | hand-over-hand: the two heads alternate, each moving 16 nm per step |
| hirokawa-1989 | kinesin is a rod about 80 nm long: two globular heads at one end, a fan-like tail that holds the cargo |
| howard-1989 | single kinesin molecules move microtubules (processive: many steps before letting go), speeds of a fraction of a µm/s |
| reck-peterson-2006 | dynein steps towards the minus end, mostly 8 nm but variable, with side and back steps |
| carter-2011 | dynein motor domain: a ring of six AAA+ modules (about 13 nm) with a stalk to the microtubule-binding domain |
| urnavicius-2015 | dynein works with dynactin (a filament about 37 nm long) |
| kellogg-2018 | tau lies along the outer ridge of protofilaments, across tubulin interfaces |
| dixit-2008 | tau patches make kinesin let go, while dynein tends to reverse |
| lindwall-cole-1984 | phosphorylation lowers tau's ability to promote microtubule assembly |
| grundke-iqbal-1986 | in Alzheimer's tau is abnormally phosphorylated |
| fitzpatrick-2017 | Alzheimer tau filaments: paired helical filaments of two C-shaped protofilaments, twisting (crossover about 65-80 nm) |
| stokin-2005 | axonal transport deficits appear early in Alzheimer's |

Use only numbers these sources support; where a number is approximate say "about". Speeds: kinesin about 0.8 µm/s at most, i.e. about
100 steps a second (if you cannot tie a number to one of these sources, phrase it qualitatively instead). Never add a source that is not
in the registry or this table; never invent a citation.

Standard ids (looked up in the EBI OLS on 2026-11-25, exact labels; put them in the parts graph file, place xref in `xrefs.js`):
GO:0005874 microtubule; GO:0035371 microtubule plus-end; GO:0036449 microtubule minus-end; GO:0045298 tubulin complex;
PR:000016807 tubulin alpha-1A chain; PR:000029780 tubulin beta chain; GO:0005871 kinesin complex; PR:000009317 kinesin-1 heavy chain;
GO:0005868 cytoplasmic dynein complex; PR:000006770 cytoplasmic dynein 1 heavy chain 1; GO:0005869 dynactin complex;
PR:000010173 microtubule-associated protein tau; GO:0097418 neurofibrillary tangle; GO:0030133 transport vesicle; GO:0005883
neurofilament; CHEBI:15422 ATP; GO:0098930 axonal transport; GO:0008089 anterograde axonal transport; GO:0008090 retrograde axonal
transport. (No GO term exists for "paired helical filament": use neurofibrillary tangle.)

Atlas: body pages `microtubule` and `m_tau` exist; Alzheimer's events `ad_ptau`, `ad_mt`, `ad_transport`, `ad_tangles` involve them
(part cards will show them automatically through `body`).

## What is drawn (all our own geometry, from code; blob proteins via kit/blobs.js, generated at bake time)

- **Microtubule** along the view (it continues beyond both edges): 13 protofilaments of α/β-tubulin (each monomer a small blob about 4 nm,
  α and β slightly different shades), B-lattice with a seam, plus end distal. Instanced (two blob shapes, low/high detail by distance).
- **Kinesin-1** carrying the vesicle towards the plus end: two motor heads (blobs about the size of a tubulin monomer pair), neck linkers,
  a coiled-coil stalk, a tail holding the vesicle; overall length about 80 nm. Hand-over-hand stepping: the rear head lets go and swings
  forward 16 nm to the next binding site on the same protofilament; the molecule's centre moves 8 nm; one ATP (a tiny molecule at true
  size, about 1.5 nm, CHEBI colour named in the legend) binds the front head before each step.
- **Dynein** (with a short dynactin) carrying a second vesicle towards the minus end on another protofilament face: ring-shaped motor
  domains (about 13 nm) with stalks to the microtubule, irregular steps (mostly 8 nm, sometimes longer, sideways or back).
- **Tau** molecules lying along protofilament ridges, with their free part waving into the cytoplasm (a disordered chain of small blobs).
- **Neurofilaments** (10 nm) passing nearby, as in the parent.
- **Alzheimer's layer** (marked uncertain where it is): tau abnormally phosphorylated (phosphate groups as small dots on it, colour named),
  detached from the microtubule, pairing into a short paired helical filament nearby (two C-shaped strands twisting, crossover about
  65-80 nm, at true size); fewer motors moving and the kinesin stalling for long pauses; the microtubule's end fraying (protofilaments curl
  outward, as at a shrinking end) — say plainly that whether losing tau makes microtubules fall apart in neurons is uncertain.

## Motion: a small pure model (`src/lib/explorer/models/kinesin.js`, no three.js)

- `kinesinAt(tReal)` and `dyneinAt(tReal)` (seeded, pure functions of time): position along the lattice (nm), which head is bound where,
  the swinging head's progress, ATP state; constants cited in a header comment (8 nm, 16 nm per head, one ATP per step, speed).
- **Time is slowed** so steps can be seen: show it on screen (a live mark or the caption: "time slowed about 100×" or what you choose)
  and in the text; sizes are never enlarged.
- Tests: step size 8 nm; heads alternate and each moves 16 nm; one ATP per step; mean real speed within the cited range; dynein mean
  direction is minus-end with some back steps; the model is deterministic.

## Timeline (about 30 s of slowed time, loops), one idea per step, 2-4 labels each, picture first

1. `track` "The track: a microtubule" — 13 protofilaments of α/β-tubulin, a plus end and a minus end; in the axon every plus end points
   away from the cell body.
2. `kinesin` "Kinesin walks to the plus end" — hand over hand, 8 nm per step, one ATP per step, carrying the vesicle out along the axon.
3. `dynein` "Dynein carries cargo back" — towards the minus end, i.e. back to the cell body; uneven steps.
4. `tau` "Tau holds the track" — tau along the protofilaments; a tau patch can make kinesin let go (Dixit 2008).
Each step has an `ad` text for the Alzheimer's layer (as in the synapse): e.g. step 2 "fewer motors run and they pause", step 4 "tau,
phosphorylated, lets go and pairs into filaments that build tangles". Steps file `src/knowledge/steps/transport.json` with prev/next
(`neuronCell/cytoskeleton` -> `transport/track` only if the step graph allows cross-place links the way synapse/actionPotential do;
otherwise null), sources per step, `status: "draft"`.

## Knowledge graph

- `src/knowledge/parts/transport.json`: one node per part (ids e.g. `microtubule`, `alpha`, `beta`, `plusEnd`, `kinesin`, `atp`,
  `vesicle`, `dynein`, `dynactin`, `tau`, `ptau` (AD), `phf` (AD), `nf`), each with name, plain text (1-3 sentences, terms explained on
  first use), body (`microtubule` / `m_tau` where right), sources (registry ids), xrefs (from the list above), status `draft`.
- The place xref (`transport`: GO:0098930 axonal transport, GO:0005874 microtubule) in `xrefs.js`.
- `npm run knowledge`: regenerate parts-index and the graph export; the knowledge checker must pass.

## Labels

Use pins (`npm run labels:pins transport`), the fast check (`labels.test.js`) and the browser checker
(`scripts/check-explorer-labels.mjs --only=transport --sizes=1440x900,1100x820`, against your dev server on port 5197) — both layers'
default view must be clean. Label a flow by its source/track (e.g. the motor), never a single moving particle that can pass behind
something.

## Checks before you report

- `npm test` (all), eslint on touched files, `npm run bake:levels` twice (second run skips), `npm run build` (no generator code from
  `levels/transport/bake.js` in `dist/assets`), `npm run knowledge` with only expected diffs.
- Screenshots of every step in both layers (`scripts/shoot-steps.mjs shoot http://127.0.0.1:5197 transport <dir> 1440x900`) into
  `.claude/worktrees/checks/shots/transport/`, plus zoom frames from neuronCell into transport (`scripts/shoot-zoom.mjs`, adapt it) into
  `.claude/worktrees/checks/shots/transport-zoom/`. Look at them and describe honestly: does the zoom stay one continuous scene? Is
  every step understandable from the picture with the caption hidden?
- Memory walk including the new level (`scripts/explorer-mem.mjs http://127.0.0.1:5197 brain,hippocampus,neurons,neuron,neuronCell,transport,neuronCell`).

## Rules

- Work only in the new worktree; never touch the main checkout or other worktrees. Never bare `git stash`. Nothing in the session
  scratchpad or /tmp. Our own geometry only (MIT). True size always; time may be slowed (say so). No cartoon devices in the scene
  (no arrows or motion tails; arrows only in labels). Plain words, technical terms explained on first use.
- Commit after each part that passes its checks (`git -c core.hooksPath=/dev/null commit -m "..."`, stage only your paths), ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVQJKiCgQsdQsswx5o`.
- Never the real GPU in headless scripts (`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`). Do not deploy. Stop your
  dev server at the end.
