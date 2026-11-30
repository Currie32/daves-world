# Plan: realistic mitochondria in "Inside a neuron" + a new level "Inside a mitochondrion" (2026-11-28)

User: "make the mitochondria more realistic and add a new view to see one in detail".

Worktree `.claude/worktrees/mito`, branch `mitochondrion`, branched from `transport-level`
(which contains integration + the transport level, `levels/transport/` is the closest model to copy). `frontend/node_modules` is a symlink
to the integ worktree's (NEVER run npm install), `frontend/.env.local` a symlink to the main checkout's. Dev server port **5201**.
Paths below are relative to `frontend/src/lib/explorer/`.

Read first (in this worktree): `SPEC.md` (Principles, "Consistent across levels", "Level packages" incl. "How to migrate a level", Labels,
Level 3b and Level 3c), `places/neuronCell.js` (layout `makeLayout()`, `LAYOUT.mitos` = {p, dir, w, L, roll}, `MITO_HOT`, step `mito`,
the mitochondria block in `build()` near "---- mitochondria ----", parts `mito`/`cristae`, `COL.mitoOut/mitoMatrix/crista`, `REF`, `SRC`,
how step `cytoskeleton` links to the child with `goTo: 'transport'`), `kit/organelles.js` (`mitoGeometries`), the whole transport level
(`levels/transport/{anchor,anchorMath,bake,runtime}.js`, `transport.test.js`, `models/kinesin.js`, `knowledge/parts/transport.json`),
`levels/{format,bake,loader,index}.js`, `levels/levels.json`, `registry.js`, `labels.js`, `pins.js`, `labels.test.js`, `places.test.js`,
`hiddenCopy.test.js`, `knowledge/KNOWLEDGE.md`, `knowledge/sources.json`, `xrefs.js`, scripts `check-explorer-labels.mjs`,
`shoot-steps.mjs`, `shoot-anchor-zoom.mjs`, `shoot-zoom.mjs`. Also `.claude/worktrees/checks/PLAN-transport-level.md` (how the last level was planned).

## Hard rules (the user's; non-negotiable)
- **Consistency across levels**: "the explorer should have consistency so as we zoom in/out the levels feel consistent with each other rather
  than changing the look of something." The child shows the SAME mitochondrion as the parent: same position, orientation, size, colours and the
  same cristae arrangement, made by ONE shared pure generator used by both (parent at low detail, child at high detail). Tests prove the
  shared structures coincide (as `transport.test.js` does for its anchor).
- Our own geometry only (no third-party meshes/models/PDB downloads); generation at bake time; same seed -> same bytes (tested).
- **True size always**; time may be slowed if the text says so. Picture first, text second; no cartoon devices in the 3D scene (no 3D arrows,
  no motion tails; arrows only in label text). Label a flow by its machine (pump/channel), never by a single moving particle. Things far below a
  pixel are drawn only as honestly-labelled stand-ins (the transport level's phosphate groups are the precedent).
- Plain words; every technical term explained on first use. They/them for people.
- **Never invent sources**: every article Crossref-verified (`curl -s https://api.crossref.org/works/<doi>`; check title, journal, year,
  first author); record the Crossref JSON summary in `.claude/worktrees/checks/research/crossref-mito.json`; add to `knowledge/sources.json`
  with `verified: "2026-11-28"`. Drop any candidate that does not verify — do not substitute from memory. Standard ids (GO, UBERON, CL, ChEBI,
  PR) only from an EBI OLS lookup by exact label (`https://www.ebi.ac.uk/ols4/api/search?q=<label>&exact=true&ontology=go`), never memory.
- Do not change the existing `createRng('neuronCell-layout')` stream, `LAYOUT.mitos` values, other organelle positions, the appended
  transport cargo, existing part order, mesh indexes or instance indexes (label pins and the transport child depend on them). New random
  choices use new seed names (e.g. `'mito-cristae-<index>'`).
- Commit after every part that passes its checks: `git -c core.hooksPath=/dev/null commit`, stage only your own paths (never `git add -A`,
  never bare `git stash`), messages end with
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVTGB89yRb64JKQLLZ`.
- Headless scripts: `npx -y node@22 …`, software rendering only (`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`); kill
  any headless Chrome you started when done. Nothing in /tmp or the scratchpad; screenshots to `.claude/worktrees/checks/shots/mito/`.
  Do not deploy, do not merge into other branches, do not touch the main checkout or other worktrees, CLAUDE.md, App.jsx, projects.json,
  vite.config.js. Start the dev server (`npx vite --port 5201 --strictPort --host 127.0.0.1`) as a background process; stop it at the end.

## Candidate sources (verify each; drop failures)
- Palade 1952 (already cited, `PALADE52`), Cogliati et al. 2013 Cell 155:160 (already cited).
- Frey & Mannella 2000, Trends Biochem Sci 25:319-324, "The internal structure of mitochondria" (cristae junctions, tomography).
- Perkins et al. 1997, J Struct Biol 119:260-272, "Electron tomography of neuronal mitochondria: three-dimensional structure and organization
  of cristae and membrane contacts" (NEURONAL mitochondria; crista junction size; lamellar vs tubular cristae).
- Mannella 2006, Biochim Biophys Acta 1763:542-548, "Structure and dynamics of the mitochondrial inner membrane cristae".
- Strauss et al. 2008, EMBO J 27:1154-1160, "Dimer ribbons of ATP synthase shape the inner mitochondrial membrane".
- Davies et al. 2011, PNAS 108:14121-14126, "Macromolecular organization of ATP synthase and complex I in whole mitochondria".
- Davies et al. 2012, PNAS 109:13602-13607, "Structure of the yeast F1Fo-ATP synthase dimer and its role in shaping the mitochondrial cristae".
- Gu et al. 2016, Nature 537:639-643, "The architecture of the mammalian respirasome" (supercomplex I+III2+IV size/shape).
- Noji et al. 1997, Nature 386:299-302, "Direct observation of the rotation of F1-ATPase".
- Walker 2013, Biochem Soc Trans 41:1-16, "The ATP synthase: the understood, the uncertain and the unknown" (3 ATP per turn, ~8 c-subunits in
  mammals, so ~2.7 H+ per ATP).
- Kukat et al. 2011, PNAS 108:13534-13539, "Super-resolution microscopy reveals that mammalian mitochondrial nucleoids have a uniform size and
  frequently contain a single copy of mtDNA" (nucleoid ~100 nm).
- Amunts et al. 2015, Science 348:95-98, "The structure of the human mitochondrial ribosome".
- Pfanner et al. 2014, J Cell Biol 204:1083-1086, "Uniform nomenclature for the mitochondrial contact site and cristae organizing system" (MICOS).
- Alzheimer's: Hirai et al. 2001, J Neurosci 21:3017-3023, "Mitochondrial abnormalities in Alzheimer's disease"; Baloyannis 2006, J Alzheimers Dis
  9:119-126, "Mitochondrial alterations in Alzheimer's disease"; Wang et al. 2009, J Neurosci 29:9090-9103, "Impaired balance of mitochondrial
  fission and fusion in Alzheimer's disease".
Use only figures these sources (or Alberts, already cited as `ALBERTS(...)`) support; where a figure has no source, say "drawn without a source
for the exact figure" in the place text, as transport does.

## Part 1: one shared mitochondrion generator (new `kit/mitochondrion.js`, pure maths, no three.js if possible)
`mitoModel(seedName, { w, L })` returns, in the mitochondrion's own frame (y along its length, units µm): the outer surface (a slightly irregular
capsule/ellipsoid — gentle bend and bulges from the seed, never changing the bounding w x L by more than a few %), the inner boundary membrane
(about 7 nm thick membranes, intermembrane space about 8-20 nm per sources), and **lamellar cristae**: flat, slightly curved/undulating sheets,
mostly roughly perpendicular to the long axis, of varied extent (some reaching across, some partial), each joined to the inner boundary
membrane by a few **crista junctions** (narrow necks about 20-40 nm per Perkins 1997 / Frey & Mannella 2000), crista lumen about 20 nm wide,
plus a few tubular cristae. Spacing per the sources. Return plain data (sheet outlines, junction positions, rims) so both levels can mesh it.
Meshing helpers in `kit/organelles.js` or `kit/mitochondrionMesh.js`: `mitoMeshes(model, detail)` -> outer, inner, cristae geometries (low
detail for the parent, high detail for the child; the crista sheets are double-walled with their lumen in the child, a single thick plate in the
parent).
Tests (`kit/mitochondrion.test.js`): deterministic; cristae inside the inner membrane; every crista has >= 1 junction on the inner boundary
membrane (within 5 nm); junction neck widths and lumen widths in the sourced ranges; bounding size within 5 % of the requested w x L.

## Part 2: "Inside a neuron" uses it (parent realism)
In `places/neuronCell.js` replace the shared unit `mitoGeometries(9)` instances with per-mitochondrion geometry from Part 1 (each `LAYOUT.mitos[i]`
gets `mitoModel('mito-' + i, {w, L})`, placed with its existing p/dir/roll). Keep parts `mito` and `cristae` (same ids, same order, mesh index 0 for
the main mesh; if you merge all mitochondria into one geometry per part instead of instancing, keep the part ids and make sure label pins still
validate). Keep the colours `COL.mito*` (they may be tuned slightly for realism, but the child must use the identical values). The ones lying across
the cut plane must show their insides (cut by the parent's clipping plane exactly as now). Budget: the place's added triangles <= 150k; layout
<= 300 ms in Node. Update the `cristae` part text (no longer "drawn as plates reaching in from alternate sides") and sources.
Run `npm run labels:pins neuronCell` (WITHOUT `--force`; report any pin that moves) and `labels.test.js`.

## Part 3: new level package "Inside a mitochondrion" (`levels/mitochondrion/{anchor,bake,runtime}.js`, `mitochondrion.test.js`,
`knowledge/parts/mitochondrion.json`, `pins/mitochondrion.json`), like transport
- Child of `neuronCell`, anchored on one mitochondrion that the parent's cut plane opens (one of the first three in `LAYOUT.mitos`, which lie
  across the plane; prefer the one nearest `MITO_HOT`). Step `mito` in the parent gets `goTo: 'mitochondrion', goToLabel: 'See inside a
  mitochondrion ›'` (keep the step's other fields). `anchor.js` reads the parent's `LAYOUT` and calls the SAME `mitoModel('mito-' + i, …)`.
- Scale: 1 unit = 10 nm (as transport). Default view: the whole cut mitochondrion seen along the parent's viewing direction, cut by the same
  plane (z = 0 in the parent's frame), so the arrival continues the parent's picture. Same colours as the parent.
- Drawn at true size (child detail): outer membrane with porin channels as a fine texture of small bumps (VDAC about 3-4 nm; stand-ins);
  intermembrane space; inner boundary membrane; double-walled cristae with lumen and the crista junctions; **ATP synthase** dimers in rows along
  the crista rims (F1 head about 10 nm, stalk, membrane rotor; dimer angle per Davies 2012; the rotor turns, time slowed and said so in the text,
  3 ATP per turn released into the matrix as small yellow stand-ins, ATP colour as in transport); **respiratory supercomplexes** (I + III2 + IV,
  about 30 nm across per Gu 2016) on the flat crista membranes; cytochrome c in the crista lumen (small stand-in, optional); protons are far below
  a pixel: show the proton gradient honestly (e.g. a faint tint of the crista lumen and intermembrane space, labelled "more protons (H⁺) here"),
  NOT as individual moving dots; in the matrix: a few mtDNA nucleoids (about 100 nm, Kukat 2011) and mitoribosomes (about 25-30 nm), sparse.
- Steps (about 4, timeline like transport): 1 two membranes and the cristae (crista junctions explained); 2 the respiratory chain pumps protons
  into the cristae; 3 ATP synthase turns and makes ATP (proton flow labelled at the synthase, never a single proton); 4 the matrix: the
  mitochondrion's own DNA and ribosomes. Each step has labels with pins; steps frame with `focusOn` spots like transport.
- **Alzheimer's layer** (Healthy / Alzheimer's / Side by side, like transport and synapse): a swollen mitochondrion with fewer, broken or
  disorganised cristae and fewer ATP synthase rows (Hirai 2001, Baloyannis 2006), text says how certain it is; per-layer labels where the
  picture differs (`layer: 'healthy' | 'alzheimers'`, as transport step 4). The parent need not show an Alzheimer's variant (it has no layers).
- Part nodes in `knowledge/parts/mitochondrion.json` with sources and OLS-looked-up ids (e.g. GO "mitochondrial crista", "mitochondrial
  inner membrane", "mitochondrial outer membrane", "mitochondrial intermembrane space", "mitochondrial matrix", "proton-transporting ATP
  synthase complex", "respiratory chain supercomplex", "mitochondrial nucleoid", "mitochondrial ribosome", "crista junction" — whatever
  exists by exact label). `npm run knowledge`.
- Register it like transport (registry / `levels/index.js` / `levels.json` via `npm run bake:levels`). Update SPEC.md (new "Level 3d" paragraph;
  Level 3b updated for the new cristae).
- Tests (`mitochondrion.test.js`): registration and structure; the child's outer membrane, cristae and junctions coincide with the parent's
  (same model; transform the parent's crista-junction points into the child frame, within 1 nm); colours equal the parent's; true sizes
  (ATP synthase head ~10 nm, supercomplex ~30 nm, nucleoid ~100 nm within tolerances from the sources); deterministic bake (same bytes);
  the Alzheimer's variant has fewer cristae and synthase rows; labels differ by layer as intended; package size reported (target data.bin
  <= 1 MB).

## Checks (all must pass before you report)
`npm test` (all), eslint on touched files, `npm run bake:levels` twice (second says up to date), `npm run knowledge` (revert pure timestamp diffs
such as `models/hodgkin-huxley.results.json`), `npm run build` (report the BodyExplorer chunk gzip size; no bake code in `dist/assets`),
`npm run labels:pins mitochondrion neuronCell`, then the browser label checker against your dev server:
`npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:5201 --only=mitochondrion --sizes=1440x900,1100x820` and the same with
`--only=neuronCell`: 0 problems. Screenshots: `shoot-steps.mjs` for mitochondrion (both layers) and neuronCell steps (both looks; before = the
`transport-level` branch, after = yours); zoom frames neuronCell -> mitochondrion with `shoot-anchor-zoom.mjs`/`shoot-zoom.mjs` (as many frames
through the switch as the script allows). LOOK at every PNG yourself with the Read tool and fix what reads badly (labels covering what they
explain, things invisible at the default zoom, pops at the zoom switch).

## Report
Files changed, commits, test counts, sources verified/dropped, ids found, triangles/layout ms/package bytes, label checker lines, pins that moved,
screenshot paths (absolute) and an honest verdict of what looks better and what does not. Do not merge; the main session reviews and merges.
