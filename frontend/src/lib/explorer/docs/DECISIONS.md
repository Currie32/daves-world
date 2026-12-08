# Decisions

Short dated entries, newest first within each group. Each has the decision, why, and where it applies. Dates come from SPEC.md, ROADMAP.md, the plans, git history and the owner's handoff; where I could not find a date it says "date unknown".

## How we build

### 2026-12-07: complete detail at every level (owner's rule, with four decisions)
- **Decision.** "All levels should have complete detail." Every part of a level is fully detailed when the camera is near it; a simplified form is allowed only where it is too far to tell (less than 1 pixel of difference, measured on screen, not in distance); the camera may never reach space that has not been built. The seven testable rules are in [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md) ("Complete-detail rules") and `plans/PLAN-complete-detail.md` section 1. Owner's four decisions: (1) atoms switch to a smooth surface baked from the same atoms at **4 px**, not 1 px; (2) bulk water is a **medium** (a tint, never cut off), single water molecules only next to the molecules; (3) over budget, **build around the camera** in tiles generated in the background, and the flight limits grow as tiles finish (shrinking the limits is a last resort); (4) in the nucleus, **real nucleosomes within about 3 µm** of the camera and a matched grain beyond that, turning into real ones on approach.
- **Budgets** (proposed in the plan, measured by `scripts/explorer-detail-audit.mjs`): at most 3 M triangles and 300 draw calls on a laptop GPU (400 k and 100 in the software check), 150 MB of textures and attributes per level, tiles built in 30 ms or less each, first detail within 0.3 s of arrival. Over budget the engine sets `overBudget` (and the quality tuner lowers the pixel ratio, which moves every pixel threshold nearer); it never drops or simplifies full detail near the camera.
- **Why.** The free camera lets the reader fly anywhere in a level, and most levels were one finished island in empty space.
- **Where.** `plans/PLAN-complete-detail.md`; `kit/lod.js` (the pixel rule), `engine/detail.js` (per-frame owner), `tiles.js`, `levels/genWorker.js`, `levels/instances.js` (tiles around the camera); `window.__explorer.detail()`.

### 2026-12-07: copies of a molecule come from a template, varied by a pure function of ids (`kit/template.js`)
- **Decision.** Many copies of one molecule share one template (parts in its own frame) and differ only in a pose (12 floats) plus values derived from `(templateId, instanceId)`: tail seed, which marked residue carries the mark, breathing phase, a rigid wobble of at most 4 degrees and 0.15 nm, and a crowding shade (0.78 to 1) from the 8 nearest copies. No random state: a copy looks the same on every visit and in the label and pin rigs.
- **Why.** "Complete detail" needs real, slightly different copies, never one repeated copy.
- **Where.** `kit/template.js`, `plans/complete-detail/1b-templates.md`.

### 2026-11-30: child levels may be generated at run time in a Web Worker from the pure kits
- **Decision.** A child level (for example one chosen mitochondrion of "Inside a neuron") may be generated in the browser at run time, in a Web Worker, from the same pure kits the bake uses. The main-thread runtime chunk still never imports a generator (SPEC.md, "How to migrate a level", step 8); only the worker chunk may. The baked package stays as the cache for the default instance and for deep links, tours and tests.
- **Why.** Letting the reader zoom into any instance (any of the ~50 mitochondria, any nucleosome) cannot be baked: the download and bake time would grow with the number of instances. One generator for both paths means a test can prove they agree. Measured generation times are in `plans/PLAN-free-exploration.md` ("Phase 0 results").
- **Where.** `plans/PLAN-free-exploration.md` (A3, A4), `scripts/explorer-gen-times.mjs`, future `levels/genWorker.js`.

### 2026-11-30: instance ids in links are append-only and never renumbered
- **Decision.** The id of an instance in a link or address (`#mitochondrion@mito-23`, a nucleosome number, a neuron number) is append-only: an id is never reused for a different object and never renumbered, even when the layout changes. New instances take new ids. This is a hard rule, next to "do not change the parent's random streams or indexes".
- **Why.** Deep links, label pins and tours name instances by id; renumbering would silently point them at other objects, and would change the random streams that the parent and its other children depend on.
- **Where.** [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md) (hard rules), `plans/PLAN-free-exploration.md` (A1, A5).

### 2026-11-30: explore is the default mode and the guided steps become tours (proposed, owner to confirm)
- **Decision (proposed).** Opening a place shows it alive and freely explorable (live motion, free camera); the guided steps become optional tours ("Take the tour") that reproduce today's steps exactly. Not yet approved by the owner: do not build on it past the plan until the owner confirms.
- **Why.** The owner's priority is freely exploring the healthy body at every level; the step-by-step guide is the current default and gets in the way of that.
- **Where.** `plans/PLAN-free-exploration.md` (C, E phase 3).

### 2026-11-29: deploy explorer work when it is complete and every check passes
- **Decision.** A standing approval from the owner ("deploy as things are improved/completed") for explorer work only. Deploy once the work is complete and all checks pass. Never deploy half-done work, and never deploy non-explorer parts of the site without asking.
- **Why.** Small finished pieces reach the owner sooner and are easier to verify live.
- **Where.** [WORKFLOW.md](WORKFLOW.md) ("Deploying"), ROADMAP.md ("Way of working").

### 2026-11-29: kits are extracted only after two or three real uses; organs are built directly, the toolbox comes later
- **Decision.**
  - Cells, organelles and molecules get a shared kit, but extracted from generators that already exist (`kit/mitochondrion.js`, `kit/nucleus.js`, `kit/dna.js`, `kit/nucleosome.js`, `kit/chromatin.js`, `kit/pyramidal.js`, `kit/nissl.js`, `kit/golgi.js`), never a speculative framework.
  - Whole organs (heart, kidney, liver, the folds of the brain) are built directly, each with a hand-authored overall shape made of sourced pieces, as the hippocampus is. Extract a toolbox (tubes, branching trees, layered walls, lobes, LODs) after the first one or two exist.
  - Every kit keeps seeded natural variation, sources, and LODs that coincide so zooms stay consistent.
- **Why.** Rules alone render organ shapes as generic; kits suit things whose shape follows rules and repeats.
- **Where.** ROADMAP.md ("Later", "Rules for every kit").

### 2026-11-29: the agreed order of body parts
- **Decision.** After the nucleus-to-DNA chain: (1) glia and the brain capillary, with the Alzheimer's layers; (2) the heart, from the organ down to actin and myosin, with motion from the Rust engine; (3) blood vessels and blood, where the organ toolbox is extracted; (4) the kidney; (5) later, as the toolbox matures: lungs, gut wall, liver lobule, skin, bone. The cell, organelle and molecular kit comes first.
- **Why.** Glia finish the Alzheimer's story across levels and are the first users of the cell kit; the heart is the first organ and the slice the body platform agreed first.
- **Where.** ROADMAP.md ("Body parts to add next", "Open decisions").

### 2026-11-29: detached places are a temporary state
- **Decision.** A place may be `detached` (no parent yet) while its parent level is still to come. It is listed in "All places" and reached by its link or `#id`, but is not part of the tree. Once nothing is detached, decide whether to keep the feature (it is harmless) or remove it.
- **Why.** The DNA and nucleosome levels were built before the chromatin level that will parent them.
- **Where.** `registry.js` (`validate`), `levels/nucleosome/bake.js` (`TODO(phase 2B)`), [SCALES.md](SCALES.md), [PLACES.md](PLACES.md). Today only `nucleosome` is detached.

### 2026-11-29: the nucleosome is anchored on the +1 nucleosome beside a promoter's nucleosome-depleted region (in progress)
- **Decision.** When the chromatin level lands, the nucleosome becomes its child, anchored on the +1 nucleosome beside a promoter's nucleosome-depleted region (NDR). Its entry linker is then free NDR DNA, which holds the DNA level's 44 base pairs (the Drew dodecamer in the middle); its exit linker is about 13 pairs long into a drawn neighbour (neuron repeat about 160 base pairs, Thomas & Thompson 1977). The DNA level's piece is therefore free DNA, not DNA wrapped on an octamer.
- **Why.** It makes the nucleus, chromatin, nucleosome and DNA levels one connected story with a believable reason to zoom into free DNA.
- **Where.** `plans/PLAN-nucleus-to-dna.md`, the handoff of 2026-11-29. Being built on the `chromatin-level` branch; this entry describes work that has not merged.

### 2026-11-29: no regular 30 nm chromatin fibre
- **Decision.** The chromatin level draws an irregular 10 nm fibre of nucleosomes, packed as clutches, with loops held by cohesin and CTCF. No regular 30 nm fibre.
- **Why.** ChromEMT shows no regular 30 nm fibre in cells (Ou 2017, `ou-2017` in `sources.json`).
- **Where.** `plans/PLAN-nucleus-to-dna.md` (`kit/chromatin.js`); the chromatin level (on another branch).

### 2026-11-28: every plan and review includes a realism pass
- **Decision.** "Remember that we are trying to make the science atlas very realistic." Reject pill, slab and capsule placeholders.
- **Why.** The owner wants EM sections, tomograms and structure pictures, not diagrams.
- **Where.** [REALISM.md](REALISM.md), ROADMAP.md ("Principles"), plans.

### 2026-11-28 (reaffirmed; first decided 2026-11-09): our own geometry only
- **Decision.** Every shape is generated by our code. No third-party meshes, textures, PDB or other structure files. On 2026-11-28 the owner declined BodyParts3D meshes and PDB again: "we want full control and no licensing issues". Published numbers are fine, with citations.
- **Why.** Full control and no licensing issues. Everything is MIT-licensed so anyone can reuse a piece.
- **Where.** SPEC.md ("Principles", "Reuse and open source"), ROADMAP.md, all plans, [REALISM.md](REALISM.md). (BodyParts3D meshes still exist in the repo for the Science atlas stills and the unrouted body model; the explorer does not use them.)

### 2026-11-24: label pins
- **Decision.** Where a label's ring lands is decided ahead of time by a pin (`pins/<placeId>.json`, made by `npm run labels:pins`), not by a search at run time. A fast Node check (`labels.test.js`) replaces most of the slow browser walk; the browser checker stays for fonts and page overlap.
- **Why.** About 15 of the first 33 explorer commits were about labels; the only check was a browser walk of every level that took hours.
- **Where.** SPEC.md ("Labels"), `plans/PLAN-label-pins.md`, `pins.js`, `labels.js`, `labelRig.js`.

### 2026-11-21: level packages, baked at build time
- **Decision.** A level's geometry is generated once, in Node, at build time (`npm run bake:levels`), and the browser downloads and decodes the result. Each package has an input hash, so only changed levels are re-baked; the directory name holds the content hash so hosting caches it for a year. The runtime may not import a generator.
- **Why.** Faster loads and zooms, and reproducible bytes (same inputs, same hash). The hippocampus was the pilot.
- **Where.** SPEC.md ("Level packages", "How to migrate a level"), `plans/PLAN-explorer-packages.md`, `levels/`. New levels are built as packages from the start (transport, mitochondrion, nucleus, nucleosome, dna).

## What the scenes must show

### Date unknown (a permanent rule from the owner, in force by 2026-11-29): consistency across levels through shared generators
- **Decision.** "The explorer should have consistency so as we zoom in/out the levels feel consistent with each other rather than changing the look of something." A child shows the same object as its parent (same place, size, shape, colours), made by one shared pure generator in `kit/`, with tests that they coincide (within about 1 nm at the child's scale; the child may add detail and may cut the object open, but the cut is shown happening).
- **Why.** A zoom must feel continuous.
- **Where.** SPEC.md ("Consistent across levels"), `plans/PLAN-inside-neuron-shared-cell.md`, `plans/PLAN-mitochondrion-level.md`, [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md).

### Date unknown (in SPEC "Principles" from the start of stage A): true size, and time slowed only if the text says so
- **Decision.** Nothing is enlarged and no movement is exaggerated. Things far below a pixel are drawn only as labelled stand-ins, at true size, with no 3D arrows or motion tails. Say "life size", never "enlarged". Time may be slowed if the text says so.
- **Why.** Correct before pretty; users zoom in to see small things.
- **Where.** SPEC.md ("Correct before pretty", "Realistic scenes"), [REALISM.md](REALISM.md).

### Date unknown: picture first, text second; one idea per step
- **Decision.** Each step is understandable from the scene alone (2 to 4 labels); the caption adds detail. Check every step with the caption hidden.
- **Where.** SPEC.md ("Principles"), [REALISM.md](REALISM.md) review checklist.

### 2026-11-10: sources and standard ids
- **Decision.** Every fact and number cites a verified source (articles are checked against Crossref); standard ids (GO, UBERON, CL, ChEBI, PR) come from an EBI OLS lookup by exact label and are never written from memory. Uncertainty is stated, never hidden.
- **Why.** Never invent a citation or an id.
- **Where.** SPEC.md ("Reuse and open source"), `src/knowledge/KNOWLEDGE.md`, [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md) (Sources, Ontology ids).

### 2026-11-10: knowledge is data, reuse is a goal (MIT)
- **Decision.** Diseases, events, parts, sources and parameters live in plain data files with a checker; code reads them. One package per job, one-way dependencies. MIT for everything.
- **Why.** Anyone should be able to take one piece without the rest.
- **Where.** SPEC.md ("Reuse and open source"), `src/knowledge/KNOWLEDGE.md`.

### 2026-12-07: atoms and beads at full detail are ray-cast impostors (`kit/impostor.js`)
- **Decision.** Many spheres are drawn as one quad each (2 triangles) whose shader ray-casts the exact sphere and writes its true depth. The material is a `MeshStandardMaterial` with only the vertex placement, the normal, the view position and the depth replaced, so lights, environment, fog and colour handling are three.js's own and match `std`.
- **Why.** A sphere that is exact at any size is full detail at 1/54 of the triangles of the low sphere. Browser check `scripts/check-impostor.mjs`: under 0.1 % of pixels differ visibly from real spheres.
- **Limits.** Perspective cameras only; no cut-away clipping planes; opaque only. Picking is an exact ray-sphere test in `mesh.raycast`.
- **Where.** `kit/impostor.js`, `plans/PLAN-complete-detail.md` (S3).

## How we work

### 2026-11-29: the main session plans and reviews; Sonnet subagents build, one per worktree
- **Decision.** Plans go in `plans/`; Sonnet subagents write the code in their own git worktree and branch (in parallel when pieces do not touch the same files); the main session looks at the screenshots itself, merges into `science-integration` and runs the checks.
- **Why.** The owner's standing instruction: use subagents whenever useful, parallelise with worktrees when possible.
- **Where.** ROADMAP.md ("Way of working"), [WORKFLOW.md](WORKFLOW.md).
