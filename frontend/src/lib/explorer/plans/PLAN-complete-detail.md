# Plan: complete detail at every level (7 December 2026)

The owner: "There are some levels that only have one area of detail, e.g. the nucleosome. All levels should have complete detail."

Written by a planning agent from the code at science-integration 56aae4f (the free camera merged). Read-only audit: nothing was run, no
server or browser was started, so every number below is either read from the code and the baked manifests or an **estimate** (marked
"est."). Task 0 (done 7 December 2026) measured the triangle counts, reach and extents (section 6, "Measured at the default pose") and
corrected the pixel-size constants; the figures in sections 5.x that are still marked "est." were not measured (they need a browser).

## 1. The rule

> **Every part of a level is fully detailed when the camera is near it. A simplified version may be drawn only where it is too far away
> to tell, and it must switch to full detail before the difference is visible. The camera may never be able to reach space that has not
> been built.**

What that means in practice, so it can be tested:

1. **Full detail = the same detail as the featured spot of that level.** The featured spot is what the tour frames (for the nucleosome:
   the +1 nucleosome with every atom, the beads, tails, arginines, H1 and marks). Any other place of the same level, at the same distance
   from the camera, must be drawn with the same generator, the same colours, the same shading, and natural seeded variation (not copies
   that visibly repeat).
2. **"Too far to tell" is measured in pixels, not in distance.** A simplified form is allowed only while the largest difference
   between it and the full form (silhouette error, or the size of the smallest feature the full form shows) projects to less than
   about 1 pixel at the rendered resolution. The switch itself is dithered or cross-faded over the last 20 percent of that distance.
   Because it is measured in pixels, lowering the render resolution (the quality tuner) legitimately moves the switch closer.
   - Two named exceptions, both already in the project's rules and both to be stated in the part card: a **medium** (bulk water, the
     cytosol grain, the nucleoplasm haze) is drawn as a tinted medium, never cut off; and a stand-in the text already admits to
     (tails' one shape, H1's blob) stays a stand-in but is a full-detail stand-in everywhere it appears.
3. **Level of detail (LOD) is chosen per instance, from the real camera, never from one centre point.** Today `synapse.js`,
   `actionPotential.js` and `ampa.js` switch every protein at once by the distance from the camera to the middle of the scene
   (`lodCentre`, `LodSwitch.update(d)`). With a free camera that is wrong: stand next to a protein 8 units from the middle and it is
   still the low version. `kit/neuronMesh.js` `updateSpineLod` (per spine, with caps) is the model to follow.
4. **LODs coincide.** At the switch distance the two forms occupy the same place, size and colour (the same generator at two
   resolutions, or the simple form is the average of the full one). A test proves it (section 7).
5. **Bounds match the built extent.** Each place sets `nav.bounds` explicitly (the box or sphere the camera may reach). It is never
   larger than the region where full detail exists or will exist before the camera can arrive (tiles generated ahead, section 4). Today
   no place sets `nav.bounds`, so every place gets the default: a sphere of 1.2 times `effMax` round the default target
   (`engine/freecam.js` `bounds()`), which is far bigger than what is built (table below).
6. **The surroundings are part of the level.** A child level that hangs inside a parent (mitochondrion, nucleus, transport,
   chromatin, nucleosome) must draw what the parent has round the anchor, at the child's detail, out to the bounds: not a lone object in
   an empty void.
7. **Standing rules stay.** Our own geometry only (no PDB, no downloaded meshes); true size; children coincide with parents; very
   realistic; every number sourced (a density or count that is only illustrative is marked as such in the text and listed in section 8).

## 2. What the audit found, in one paragraph

Almost every level is one **featured island**: the thing the tour looks at is drawn well, and everything else is a short cut-off
patch, a sparse sample, a flat texture or a smooth stand-in. The camera can fly 2 to 40 times farther than the detail goes (table
below). Four patterns repeat:

- **P1. A cut-off patch.** The geometry just stops: ampa and membrane lipids (a 26 to 34 nm rectangle), the synapse shaft (1.35 µm),
  the dendrite (20 µm), the action-potential axon (2 µm), the transport microtubule (600 nm), the chromatin field (590 x 460 x 97 nm),
  the DNA (116 base pairs), the neuron's axon (fades after about 1 mm).
- **P2. Featured cell, simplified neighbours.** The nucleosome level draws only the two nucleosomes joined by DNA, as ghost shapes;
  the +1 nucleosome has every atom. Chromatin draws every nucleosome as a rounded cylinder with a 2 nm tube and gives atom detail to
  none. The nucleus draws chromatin as a shader on the wall. The tissue draws four shortened cells.
- **P3. Flat stand-ins where the camera can go close.** Lipids are smooth bands in the synapse and action potential; the hippocampus
  face is a painted texture with sprite cells; the nucleus's cut face is a 1024-pixel texture (11.7 nm a pixel); the uncut parent
  shapes are the low-detail meshes.
- **P4. One global LOD switch** (three places, rule 3).

The causes are mixed: performance (atoms are 108-triangle spheres), generation time (the chromatin chain takes 11 s once; the
nucleosome build 6.6 s, mostly ambient occlusion), a deliberate focus device (the chromatin depth haze, the neuron's fade), and
simply not built.

## 3. The audit

How far the camera can go: the free camera's bounds are a sphere of 1.2 x `effMax` round the default target for every place
that has a parent (the root, `brain`, uses `effMax` itself). `effMax` is `camera.maxDist` or 1.3 x the default distance, whichever is
larger. "Reach" below is that radius in real units; "detail extends" is how far full-detail geometry actually runs from the middle of
the featured spot. Read from `places/*.js`, `levels/*/bake.js`, `levels/*/runtime.js` and `levels/levels.json`.

| Place | Full detail, and where | Simplified or missing, and where | What a flyer sees that looks unfinished | Reach vs detail extends | Cause |
|---|---|---|---|---|---|
| `brain` | Left hemisphere surface (icosphere detail 52, about 56k triangles, edge about 1 mm), noise folds plus two explicit grooves, cerebellum folia, stem | Hippocampus and entorhinal cortex are plain translucent shapes; flat medial face (z = 0) with nothing behind it; no right hemisphere; no white matter, ventricles or callosum | Fly behind z = 0: front faces only, so the brain vanishes; the cut face is blank; no inside | 42 cm reach, brain 17 cm; ends at the surface | not built (organ is a stylised shell; whole-body root is phase 6) |
| `hippocampus` | Swept solid organ (digitations, toothed dentate margin, fimbria); package 2.07 MB | Cut face is a painted 1100 px texture (about 10 µm a pixel) with every cell an instanced flat sprite (tens of thousands, picking off); fibre bundles are thin tubes; cell bodies have no shape | At the 1.1 mm minimum distance cells are flat discs of about 15 px; no cell detail behind the face | reach 10 cm, organ 4.3 cm; face texture limits the zoom | generation (WebP face) and package size; not built beyond the anchor |
| `neurons` | Four pyramidal cells (soma, apical, oblique, basal, axon as tubes), two astrocytes, a capillary with 7 red cells (7.5 µm) and 2 nuclei | Cells grown by `kit/neuron.js` and **shortened**, not the `kit/pyramidal.js` cell of the next level; no spines; no other cell bodies, no neuropil, no glia, no extracellular space; smooth tubes | Four cells in an empty void; the CA1 pyramidal layer in life is a dense sheet of cell bodies | reach 1.6 mm, detail about 260 µm wide x 240 µm tall | not built; shortening was a fit-to-view choice (the owner has since said: grow at true size) |
| `neuron` | Whole cell from `kit/pyramidal.js`: soma, dendrites (about 12 mm), 25k spines in three LODs chosen per spine (with caps) plus a point per spine; AIS and collaterals with boutons | Only a nucleus inside; axon cut off and faded after about 1 mm of several; layer bands are backdrop; neighbouring cells not drawn; branches never thinner than one pixel (deliberate) | Flying out along the axon: it fades to nothing; inside a translucent cell: a bare nucleus; no neighbours | reach 1.8 mm; cell 0.5 mm, axon about 1 mm | performance (spines), scope, a deliberate focus device (the fade) |
| `dendrite` | 30 spines of three kinds (lathe, 40 x 18), 4 passing axons with 12 boutons, shaft with a gentle bend | Shaft is an opaque tube, 20 µm long, ends cut at x = +/-10; axons end at +/-11; nothing inside the shaft; spine shape is its own lathe, **not** `kit/pyramidal.js` spines (the layer above and below use that); no glia, no neuropil, no extracellular space | Tube ends in mid-air; spines look different from the ones in "A whole neuron" | reach 41 µm, detail 22 µm | not built (small hand-made scene); consistency not tested |
| `synapse` | Proteins at true size in two LODs (receptors, channels, SNAREs, CaMKII, EAAT); bouton, spine, astrocyte skirt, vesicles, a mitochondrion, actin (9 filaments), 3 microtubules | Membranes are smooth lathe surfaces with no lipids; PSD and active zone are translucent discs; cleft is a haze; cytoplasm empty; shaft only 1.35 µm (9 units) with open ends and microtubules that stop at 8.8 units; the astrocyte is a skirt open at the front; **all** protein LODs switch by camera distance to one point (LOD_NEAR = 6 units) | Fly to the shaft end or the astrocyte rim: low-detail proteins up close, tube ends visible; no neighbouring synapse | reach 4.3 µm, detail about 2 µm | not built; LOD is one global switch |
| `ampa` | One receptor (blobs, true size, 24 s cycle) plus one TARP, in a lipid patch | Lipid patch is 26 nm wide and 8 nm deep (11 rows), the front half cut away, so the bilayer ends in a cut rectangle; nothing beyond it; one global LOD (30 units) | The membrane is a small slab floating in empty space | reach 96 nm, patch 26 nm | scope (individual lipids) |
| `actionPotential` | HH-driven voltage; 320 Na, 110 K and 26 pump channels (a sample, with a cluster by the electrode so a close-up always finds one) in 2 LODs; ions | Axon patch is 2 µm long (x = -10 to 10) and cut open; membrane is five smooth bands, no lipid molecules; nothing inside the axon (no microtubules, no cytoskeleton); 2 µm stands for 1 mm in space; one global LOD (10 units) | Patch ends at x = +/-1 µm; zoom into the membrane: flat bands | reach 4.8 µm, detail 2 µm | scope; time and space compressed on purpose (said in the text) |
| `membrane` | Every lipid of a 34 nm x 11 nm patch (about 1,200 sites, two leaflets, cholesterol, gangliosides, glycocalyx, water) in motion; AMPA, K2P, one peripheral protein | Patch ends in a rectangle (x = -17 to 17, 15 rows); nothing beyond | A slab with cut edges | reach 102 nm, patch 34 nm | scope; lipid motion is computed on the CPU per frame |
| `neuronCell` | Soma surface, dendrites, spines (parent's generator); nucleus with pores; rough ER (nine stacks plus added sheets, ribosomes on both faces); Golgi; about 50 mitochondria meshed at low detail with cristae; lysosomes; microtubules, neurofilaments, cargo; 5,000 free ribosomes in polysomes | Organelles only within a box of +/-50 x +/-75 x +/-30 µm (`NEAR`); crowd only in the soma and the first stretches of branches, behind the cut plane; ribosomes a sample of the real thousands; a few dozen microtubules of hundreds; mitochondria are the **low** mesh (the child draws high); cytosol small proteins only a faint grain; dendrites and axon interior empty | Fly down the axon or a dendrite: bare tube with spines, empty inside; mitochondria with coarse cristae when close | reach 162 µm; detail about 15 µm round the soma, branch interiors none | performance budget (ribosome = 20 triangles) and generation time; scope |
| `transport` | 600 nm of one microtubule (13 protofilaments of tubulin dimers), kinesin walking with vesicle, dynein with dynactin, tau (a seeded sample), neurofilaments of the parent that pass through the box | Microtubule runs 300 nm each way from the anchor then stops (the axon runs for centimetres); neurofilaments stop at the box (320 x 300 x 260 nm); wall is one open tube of axon membrane; no ribosomes, actin, vesicles, other motors beyond | A tube that stops in space; empty cytoplasm round it | reach 1 µm, detail 600 nm | scope; generation (only `generate()` is exported, under 0.2 s) |
| `mitochondrion` | One mitochondrion (the one the parent's cut opens), both membranes, every crista (junctions, lumen), ATP synthase dimers on **every** rim, porins (2,600), complexes, nucleoids, mitoribosomes; high mesh | Only the half behind the parent's cut (`cullAbove`); complexes 14 a face (illustrative); nucleoids only 2 to 4 and only 20 to 140 nm below the cut; 14 mitoribosomes; matrix is a granular fill; **nothing outside the outer membrane**: no cytosol, ribosomes, ER, microtubules that the parent has round it | A single organelle in empty space; sparse molecules; no context | reach 6.2 µm, detail 1.5 µm | scope; generation time was not the limit (the model takes 3 ms, healthy layer 0.2 s) |
| `nucleus` | Envelope (two shells, pores in two LODs chosen by pixel size, up to 140 near ones), lamina, nucleolus (three zones), bridges to ER, speckles, Cajal body | **Chromatin is not geometry.** A ray-marching shader on the far wall over a 64^3 density volume (187 nm voxels) plus a grain, and the cut face is a 1024 px texture (11.7 nm a pixel); 46 territories only as colour; nothing outside the envelope (no cytoplasm) | Zoom to the 60 nm minimum anywhere except the one chromatin anchor: blurry grain where there should be nucleosomes | reach 53 µm, nucleus 12 µm; chromatin detail exists only at the one anchor (190 nm inside the envelope) | generation (about 37 million nucleosomes in life); a shader was the cheap answer |
| `chromatin` | 8,291 nucleosomes (cores in two LODs split at 550 nm, wrapped DNA only for those less than 40 nm under the cut), 8,874 links, 1,995 H1, 2 cohesin rings, 2 CTCF, Pol II and RNA | Nucleosomes are rounded cylinders with a faint hue; DNA is a smooth 2 nm tube (straight links are 5-sided cylinders); cohesin, CTCF, Pol II, RNA are "low-detail stand-ins"; **depth haze** mixes everything to lilac by 125 nm under the cut and sideways at the field edge, hiding that the field ends; field is 590 x 460 x 97 nm | Flying past the field: a backdrop wall; at the 18 nm minimum, smooth shapes where the next level has atoms; deep nucleosomes have no DNA | reach 1.8 µm, field 0.6 µm; haze hides the edge | a deliberate focus device (haze), performance (14k instances), generation (chain takes 11 s once, now baked) |
| `nucleosome` | The +1 nucleosome: every one of 12,704 DNA atoms (6,147 entry, 6,027 core, 530 exit), 538 histone beads, 268 tail beads (swaying), 14 arginines, 80 H1 beads, 8 marks, breathing | Only **two** neighbours drawn, as translucent chromatin-level shapes (`nbcore`, `nbwrap`) with 4 nm DNA stubs; the other 1,700 or so nucleosomes within the reach are absent; the entry DNA is 150 bp, the exit only 13 bp, then a ghost | The owner's example: one nucleosome with atoms, ghosts beside it, empty space beyond | reach 108 nm, detail one nucleosome (about 11 nm) plus 51 nm of linker | generation (build 6.6 s, mostly ambient occlusion); atoms are 108-triangle spheres (about 0.8 M triangles for one nucleosome) |
| `dna` | 44 base pairs at atom level (1,798 atoms, 2,016 bonds, 111 hydrogen bonds), faded continuation of 36 bp each end | Water: 420 oxygens and 40 sodium ions only, a thin shell; beyond about 39 nm the DNA stops | A short rod; nothing round it | reach 72 nm, detail 39 nm | generation (build 1.7 s, mostly ambient occlusion); scope |

Package sizes today (`levels.json`): hippocampus 2.07 MB, nucleus 870 KB, mitochondrion 811 KB, chromatin 549 KB, nucleosome 217 KB,
transport about 470 KB, dna 79 KB.

### The worst gaps, most visible first

1. **Nucleosome and DNA** (the owner's example): an atom-level island of one nucleosome in a 108 nm reach. About 1,700 nucleosomes
   and all the DNA between them are missing or ghosted.
2. **Chromatin**: smooth shapes only; atom detail nowhere; the field ends; haze hides it.
3. **Nucleus interior**: chromatin is a shader; the only real chromatin is at one anchor.
4. **Every child inside the cell is a lone object in a void** (mitochondrion, transport, nucleus outside): no cytoplasm round it.
5. **Cut-off patches** at the molecular levels (ampa, membrane, action potential, synapse shaft, dendrite, transport): the geometry
   ends in plain view.
6. **Neuron cell interior, dendrite and axon interiors** (neuronCell NEAR box; neuron axon fade) and the **tissue** (four cells).
7. **Global LOD switches** (three places) that look unfinished the moment the camera is not at the middle.
8. **Hippocampus face texture and brain medial face** (organ scale; lowest priority, and the brain waits for the whole-body root).

## 4. Shared machinery (build once, used by every level)

### S1. `kit/lod.js`: the pixel rule as code (pure, tested)

- `pixelSize(dist, fovDeg, viewHeightPx)`: world size of one pixel at a distance.
- `switchDistance(featureSize, errorPx = 1, fov, viewPx)`: the distance beyond which a feature of that size is below `errorPx`.
- `lodFor(instanceDistance, thresholds)` with hysteresis (a 12 percent band, as `LodSwitch` already uses) and a dither factor for
  the last 20 percent.
- The render height comes from the engine (`c.size.h x pixelRatio`), so the quality tuner moves the thresholds honestly.

### S2. `engine/detail.js`: one place that owns the per-frame LOD and the budget

- Called from `built.view(cam)` (the hook exists: `engine.js` line 301 calls `b.view(cam)` for every drawn scene).
- Gives each level a small API: `detail.register({ name, instances, thresholds, cost })`; it returns per-frame the list of
  instances at each LOD, the triangles it will draw, and the distance to the nearest simplified instance.
- Enforces a **budget** (section 6) with a priority rule: nearest first. If the budget would be broken it never silently drops
  full-detail instances near the camera: it raises `detail.overBudget` (the test hook shows it) and the quality tuner lowers the
  pixel ratio, which lowers the pixel-based thresholds.
- Test hook `window.__explorer.detail()`: counts per LOD, triangles, nearest-simplified distance, tiles ready or pending. Used by
  the browser checker and the sampled-poses test.

### S3. `kit/impostor.js`: ray-cast sphere impostors (the full-detail form of an atom or bead)

- One quad (2 triangles) per sphere, a vertex and fragment shader that ray-casts the exact sphere and writes the true depth. It
  looks the same as a real sphere at any size, so it is "full detail" by construction, at 1/54 of the triangles of today's low
  sphere (108 triangles) and 1/126 of the high one (252).
- Same lighting and fog as `kit/materials.js` `std` (a test renders both and compares, in the browser checker), colour and
  ambient occlusion per sphere in a data texture.
- Data layout for the template-instanced case (S4): instance id -> (copy, atom) = (id / A, id mod A), read from two data textures
  (one pose per copy, one set of atoms per template). One draw call per template.
- Software rendering note: fragment cost is per pixel covered, not per atom, so it is fine under SwiftShader; the vertex count is
  what the budget limits.

### S4. Shared templates, instanced, with natural seeded variation (`kit/template.js`)

- A **template** is a molecule or complex generated once by the existing kit (the nucleosome's octamer and DNA wrap; ATP synthase;
  a ribosome; a receptor): atoms/beads/blobs in its own frame, AO baked from its own atoms only.
- A **copy** is a pose (12 floats, as `nuc:pose` already is) plus a seed. The seed varies what really varies: tail shapes (the
  tail offsets already take a phase per bead: add a per-copy seed), which lysine carries a mark, the sequence colours, breathing
  phase, small rigid wobble, and a per-copy shade from local crowding (one float computed from the 8 nearest neighbours: cheap
  stand-in for AO between copies).
- Variation is deterministic from the instance id, so an instance looks the same on every visit and in the label and pin rigs.
- Never one repeated copy: the test in section 7 checks that two neighbouring copies differ in at least the tails and the shade.

### S5. Tiles generated around the camera, in a worker (when whole-level full detail is too heavy)

Uses the plumbing planned in `PLAN-free-exploration.md` A3 and A4 (`levels/genWorker.js`, `levels/instances.js`), which is **not
built yet**: the repo has `engine/instances.js` (scene cache) only. Task 0 includes the minimum of it needed here.

- The level is divided into cubic **tiles** (size per level, below). `tiles.js` (pure) turns a camera position and a radius into the
  keys of the tiles needed (a ring around the camera, plus a look-ahead along the camera's velocity).
- A tile request goes to the worker as `{ level, tileKey, seed }`; the worker returns typed arrays (instance tables, link atoms,
  sample points) and the main thread adds them to the scene. An LRU keeps the last N tiles (about 30 to 80 MB total).
- Generation is from the same pure generators the bake uses, so a test can prove a tile equals what the bake would give.
- **Bounds follow readiness.** `nav.bounds` for a tiled place is a box that grows as tiles complete and is never larger than the
  completed tiles minus a margin of one tile ring. The camera reaches a tile's space only after the tile is built. If the camera is
  fast, the spring (`NAV.springBack`) holds it at the edge of the built area; a small "adding detail" status shows (as in the plan).
- Tiles outside the camera's reach are never generated. This is what makes "complete" affordable: complete means "wherever you can
  go", not "everywhere".

### S6. Bounds contract

- Every place declares `nav.bounds` (box or sphere) in its own units, with a comment saying where the built extent ends. A test
  (`detail.test.js`) fails for a place without it, or with bounds larger than the declared built extent plus its tile margin.
- Bounds cover the whole region a free camera can look at in full detail; the default sphere is only allowed for a place whose
  built extent really is that large (none today).

### S7. Context shell for child levels

A child hung inside a parent draws the parent's contents round the anchor, within the child's bounds, with the child's generators:
the layout comes from the parent (`LAYOUT`, `getChain`), the shapes from the child's kit at full detail. For the cell this is
`kit/cytoplasm.js` (ribosomes, polysomes), `kit/nissl.js`, `kit/golgi.js`, the filaments; for chromatin it is the packing field.
Parent layout functions are made pure (no place registration) so a worker can call them (the plan already says this, A: "Bakes
import their parent").

## 5. Fix approach per level

Triangle numbers use: sphere low 108, sphere high 252, impostor 2. "est." means an estimate to confirm in Task 0. The ratio of one
screen pixel to world size is 2 tan(fov/2) / view height = about 0.00070 x distance at the explorer's 35 degrees and 900 px (Task 0 measurement; the first draft said 0.00092 at 45 degrees).

### 5.1 nucleosome (the owner's example) and dna: one atomic chromatin scene

Facts: one nucleosome with its 13 bp exit linker is about 7.5k spheres (147 + 13 bp at about 41 atoms a base pair is 6.6k, plus
538 + 268 + 42 + 80 + 8 for protein). The chromatin chain in the **chromatin package** already holds all 8,291 nucleosomes with
pose (12 floats), density and links, so no chain generation (the 11 s) is needed: the nucleosome level reads the parent's tables.

- **What changes.**
  - Every nucleosome of the chain within the camera's reach is drawn as an instance of the same template the +1 nucleosome uses
    (S4), as ray-cast impostors (S3): octamer beads, wrapped DNA atoms, tails, arginines, H1, marks, with per-copy variation.
  - The DNA linkers between them are atom-level too: `dnaAlong` over each link's path (13 bp is about 530 atoms; the NDR is 150
    bp, 6.1k atoms), generated per tile in the worker, no AO.
  - The ghosts (`nbcore`, `nbwrap`, `nblinkers`) are removed. The nucleosome level is the same object as the chromatin level
    drawn closer.
  - The **dna level** stops being a separate 44 bp rod: it is the same atomic scene framed on the NDR, with the existing steps. Its
    faded 36 bp extensions are replaced by the real continuing DNA out to the -1 nucleosome (51 nm of linker, then the next
    nucleosome) and the real chain beyond.
- **Where the simplified form is allowed.** A DNA atom is 0.34 nm across: it is 4 px when the camera is 121 nm away and 2.5 px at
  193 nm (0.00070 x distance, 900 px; measured constants, Task 0). Choose **4 px** as the switch (about 121 nm at 900 px render height, 243 nm at pixel ratio 2, see section 6; with the 20 percent dither): beyond that, each nucleosome
  becomes a smooth molecular-surface mesh whose per-vertex colour and normal are baked from the same atoms (the template's own
  surface, 1.5 to 2k triangles), and beyond about 400 nm the chromatin level's cylinder-and-tube shape. This is the one place where
  the 1-pixel rule is relaxed to 4 px (atoms that small blend into a bumpy surface); the owner should confirm (section 8).
- **Tiles.** 40 nm cubes (est. about 20 nucleosomes in packed chromatin). Radius of atom detail: 90 nm. The worker builds a tile's
  linkers and per-copy seeds in about 5 ms (est.: `model()` for 44 bp is under 1 ms, so 530 atoms is about 0.3 ms a link).
- **Budget.** Packed density from the chromatin package is about 3 x 10^-4 nucleosomes per nm^3 (8,291 in the field), so about 230
  nucleosomes are inside a 90 nm half-view cone: 230 x 7.5k = 1.7M impostors = 3.4M triangles (est.), 14 MB of pose and atom
  textures at most. That is at the edge of a laptop GPU, so: (a) the NDR, where the default camera is, has almost no neighbours;
  (b) the quality tuner lowers the pixel ratio before anything else; (c) the software check runs poses where at most 20
  nucleosomes are inside 40 nm, about 150k impostors, 300k triangles (est.).
- **Measured (step 2b2).** The nucleosome level's 67 neighbours (inside `nav.bounds`, 64 nm): one copy in atom form is 6,955 spheres (6,027 wrapped DNA atoms, 538 beads, 42 arginine beads, 80 H1 beads, 268 tail spheres) = 13.9 k triangles; its coarse form is 538 spheres = 1.1 k; the +1 nucleosome is 13.6 k spheres = 27.3 k. Links between two atom copies add about 450 spheres per 10 bp (30.0 k link atoms for all 67 copies). At the default view and at the 6 spots of step 2a every neighbour is nearer than the 4 px switch (121 nm at 900 px), so all 67 want atoms: 1.02 M impostor triangles with a 3 M budget (no cap). With the 400 k software budget (`?detail=low`) the nearest 21 to 22 copies fit (5.5 k to 10.7 k link atoms), 389 k to 400 k triangles, and `detail.overBudget` is set. The first view that needs all links costs about 0.3 s once (the linker atoms are made then and kept); building the level costs 0.16 s. `data.bin` is 236 KB.
- **Measured (step 2e1).** The DNA level at the default view, by mesh, before: main atoms 453 k triangles (1,798 spheres of 252), main bonds 56 k (2,016 seven-sided sticks), faded extension atoms 744 k (2,952 spheres), extension bonds 93 k, hydrogen-bond dashes 16 k, water 106 k (420), ions 10 k (40) = 1.48 M. After: all 4,750 atoms are sphere impostors (9.5 k triangles); the bonds stay meshes (149 k; every stick is wider than 1 px at the default view, so the pixel rule would not cut them); dashes, water and ions stay meshes (water and ions are transparent, which an impostor cannot be) = 290 k in all, under the 400 k budget.
- **Measured (step 2c1).** The nucleosome package now carries the whole chain (FIELD: 8,291 nucleosomes, 8,874 links, 135,082 link points) as three tables: poses with crowding shades (13 floats a nucleosome), links and their corner points (66 k corners; the straight pieces are put back by the tile generator, within 0.001 nm). `data.bin` went from 236 KB to 809 KB (under 1 MB); the chromatin package could not serve: its poses are in another frame, its shades are the chromatin level's own, and its links are cut to corners without ids. One 40 nm tile in Node (tables loaded): median 0.9 ms, worst 1.6 ms (budget 30 ms); the tables load once in the worker. The 64 nm sphere touches 56 tiles and holds 159 chain nucleosomes: today's 67 neighbours (same ids and poses) and 92 grown later in FIELD, which the chromatin level already draws and the nucleosome level does not yet. Crowding shades now count the whole chain (the +1 nucleosome and the later growth too), so the 67 neighbours are a little darker near the +1 nucleosome than in step 2b2.
- **Measured (step 2c2).** The nucleosome runtime takes the chain from tiles as the camera moves: tiles within min(4 px switch, 180 nm) + one tile of the camera (and a look-ahead along its motion) are asked of the worker, finished ones are taken into the scene nearest first (at most 6 a frame), and `nav.bounds` follows the store's finished tiles minus one ring (`store.followBounds`, no change to `engine/freecam.js` was needed), limited to the tiles that hold the chain and the old 64 nm sphere (the default camera sits 34 nm above the field, so the field box alone would have pulled it in). Up to 560 tile copies are held at once beside the 67 baked ones (the 64 nm sphere's 159 are all drawn: 67 baked + 92 from tiles); atom slots 120; coarse copies take at most half of the triangle budget, nearest first. What has no room (atom slots, coarse share, tile copies) is reported through a cap group so that `detail.overBudget` is set. Links: the baked ones stay as they were; links of the grown chain and the chain outside the sphere are 8-sided 2 nm tube pieces (one instanced cylinder per piece) and become atoms between two atom copies once all their points are in. A link that joins a baked and a tile copy, or touches the sphere, stays a tube. Flight test (Node, stand-in worker, 62 poses): the nearest chain nucleosomes are atoms or the cap says so (11 poses uncapped, 51 capped), no copy twice, bounds hold only finished tiles; most copies at once 627, most tiles held 109, store 118 tiles in 397 kB (limit now 160 kB). The default-view step pictures differ from 2b2 by 8.5 to 13.5 percent of pixels (control 0.05 percent): they now show the 92 grown nucleosomes and the chain past the sphere, and under the 400 k software budget fewer copies are atoms (coarse copies take their share first).
- **Bounds.** A box inside the chromatin FIELD (x -190 to 400, y -230 to 230, z -105 to -8 nm) minus one tile of margin. The
  nucleosome's reach shrinks from 108 nm of empty sphere to what is built.
- **Variation checks.** Tails: each copy's tail phase and shape seed. Marks: a seeded subset of lysines. Sequence: per base
  pair along the chain from `randomSequence` with the chain's seed. Breathing: only the +1 breathes in the tour; others breathe at
  low seeded amplitude with phases (the 1.65 turns unwrap is the same function).
- **Why not just bake it:** 1,700 x 7.5k atoms is 12.8M spheres; the baked package would be about 100 MB.
- **Effort and risk.** The impostor kit (S3) and template instancing (S4) are the real work. Risk: AO. The 6.6 s
  nucleosome build is mostly the O(n^2) ambient occlusion. Replace it by (i) AO baked into the template from its own atoms, (ii)
  one crowding shade per copy. Compare against the current picture with `shoot-steps diff`; accept under 1.5 percent pixel
  difference at the +1 nucleosome (the shading changes a little).

### 5.2 chromatin

- **What changes.**
  - Nucleosomes within the atom radius of the camera use the atomic template (5.1); farther ones the smooth surface; beyond 400
    nm the existing cylinder form. So the chromatin level's close-ups (18 nm minimum) show atoms, matching the nucleosome level.
  - Wrapped DNA for **every** nucleosome (today only the ones less than 40 nm under the cut), because the haze is no longer the
    reason to omit it. The linkers become atom-level DNA near the camera (5.1) and the existing 5-sided 2 nm cylinders far away,
    switching at the same distances as the nucleosomes they join.
  - The depth haze stays (it is a medium: chromatin in a thick section is hazy) but is tied to the **built extent**, not used to hide
    where the field ends: the field grows with tiles (5.3) and the haze only fades what is deeper than the section thickness the
    text describes.
  - Cohesin ring, CTCF, Pol II and RNA stop being "low-detail stand-ins": built as blob molecules at their published sizes with
    the same blob kit as the mitochondrion's molecules (`kit/blobs.js`), as instances (2 rings, 2 CTCF, 1 Pol II are the featured
    ones; more along the strands are placed by the chain generator at sourced frequencies, to find).
- **Tiles.** The packing field and chain growth are the problem (11 s once for the 3,300 base chain, then the second growth). Do not
  regrow per visit: keep the baked chain for the field, and for space beyond it use **tileable chain blocks** (S5): grow K = 12
  seeded blocks of 300 nm cubes offline (each about 8,000 nucleosomes at the packed density, about 100 KB of poses), instance them
  with random rotations and mirrors, modulated by the packing field. Estimated bake: 12 x 11 s. Seams: grow each block with
  periodic boundaries so that edges meet.
- **Bounds.** The field today is 590 x 460 x 97 nm; the nucleus's own chromatin continues. Bounds are the built tile region (up to
  about 1.2 µm round the anchor, est. 40 tiles of 300 nm, 320k nucleosomes at the nucleosome-proxy level: too many, so instance
  counts are limited by the LOD rule: beyond 400 nm they are shape-only impostors, 2 triangles: 320k x 2 = 640k triangles, est.).
- **Budget.** Near atoms capped as in 5.1; mid smooth surface up to about 400 nm (est. 100 copies x 1.8k = 180k triangles);
  far impostors up to 1.2 µm (est. 640k triangles). Total est. under 1.5M triangles at the default pose.

### 5.3 nucleus

- **What changes.** Chromatin stops being only a shader. A nucleosome (11 nm) is 1 px at about 12 µm from the camera, so it is
  visible almost everywhere inside the nucleus; the budget cannot draw every one, so the nucleus needs its own tile system with
  three ranges:
  - Level 0 (camera within about 400 nm): the chromatin tiles of 5.2 (atoms near, smooth mid).
  - Level 1 (400 nm to 3 µm): **nucleosome impostors** (an oriented flat cylinder ray-cast, 2 triangles, with the wrap as a
    shaded band) in tileable blocks (5.2), density from the nucleus's own packing field (`kit/nucleus.js chromatinDensity`),
    clutches from the territory and lamina-associated domain layout. Est.: a 3 µm sphere is about 1.1 x 10^11 nm^3; at 3 x 10^-4
    nucleosomes per nm^3 and an average packing of 0.2 relative to the field's maximum that is about 7M nucleosomes, too many.
    So cap at 600k impostors (1.2M triangles) by drawing 1 in k when a nucleosome is under 4 px: k grows with distance, and the
    shader grain beyond must match this thinning (the matched-statistics test in section 7).
  - Level 2 (beyond about 3 µm, where a nucleosome is under 4 px and the thinning above blends into a texture): the existing
    ray-marched shader, but its grain is **fitted** to the statistics of level 1 (nucleosome size, packing, blue channel), so the
    switch is not visible. A test renders level 1 and level 2 at the switch distance and compares the mean and variance of colour.
  - The nucleus's cut face texture (1024 px, 11.7 nm a pixel) becomes a **cut through real instances**: the cut plane clips the same
    tiles; the dark cut line is drawn from the clip like the mitochondrion's (`cutSegments`). The texture stays only as the far
    version of the face.
- **Honest estimate.** This is the largest piece. A research step first (Task N1): measure how many impostors the machine can
  draw (the plan's budgets rest on est.), and whether a 1-in-k thinning with a matched shader grain is invisible at 3 px. If it is
  not, fall back to a smaller chromatin radius with the haze as a medium and a stated limit (and ask the owner).
- **Context shell (S7).** Outside the envelope: the parent's cytoplasm round the nucleus (ribosomes on the outer membrane, rough
  ER sheets, free ribosomes) at the nucleus's detail within the bounds (about 2 µm beyond the envelope).
- **Pores.** The pore LOD switches at 11 px: change to 1 px of the difference (the far dimple has none of the 8-fold ring), about
  the pixel size where the 8 beads of a ring stop being separate: est. 30 px for the full thousand-triangle complex. Keep 140
  full ones near; raise to 400 and use 3 LODs (dimple, ring, full) with the 1 px rule.

### 5.4 mitochondrion

- **What changes.**
  - Complete the molecules: complexes at a sourced density on every crista and on the inner boundary membrane (14 a face today);
    nucleoids and mitoribosomes through the **whole** matrix at their sourced counts (not only 20 to 140 nm below the cut);
    ATP synthase dimers are already on every rim. Find a source for each density (left to the task) and state in
    the part card where a number is illustrative.
  - The half behind the cut stays the geometry (the front half is cut, as the parent says), but the camera may fly behind: draw the
    outer membrane and cristae **from behind** with the same detail (today culled above the plane, `cullAbove`).
  - **Context shell (S7).** What the parent has round this mitochondrion within the bounds (about 6 µm): cytosol crowd (ribosomes,
    polysomes from `kit/cytoplasm.js` with the same seeds), rough ER sheets and microtubules if near, the contacts with the ER.
    Layout and shapes are the parent's; the mitochondrion's own molecules (porins on the outer face) already exist.
- **Generation.** Already cheap: the model is 3 ms; the healthy layer 0.2 s in Node (plan measurements). Shared blob molecules stay
  baked. No tiles needed; the extra crowd is instanced from the parent's layout.
- **Budget.** Per mitochondrion: complexes (est. 5,000 on cristae at about 20 triangles blob) 100k triangles; ribosomes crowd
  (parent's 5,000 per cell, 5 to 10 percent in this box) est. 10k at 20 triangles = 200k. Total est. under 800k.
- **Measured (step 2e2).** Triangles drawn by the mitochondrion level, counted from the drawn instances after the pixel rule has run (not by `scripts/explorer-detail-audit.mjs`, which does not run `engine/detail.js` and counts the hidden instance of each two-mesh set too). Before: 3.64 M at the default view; by set: ATP synthase heads 343 x 3,300 = 1.13 M, rotors 343 x 3,396 = 1.17 M, supercomplexes 70 x 5,272 = 369 k, cut-line balls 12,120 x 56 = 679 k and rods 5,487 x 16 = 88 k, the other meshes about 200 k. The sets that got a low form (same residues on a larger grid; the size that decides is the measured largest difference between the two forms, `formDeviationNm` in `levels/mitochondrion/bake.js`): synthase head 3,300 to 612 triangles (cell 0.7 to 1.6 nm, difference 1.17 nm, switch 152 units = 1.5 µm at 820 px, 167 at 900 px), rotor 3,396 to 408 (0.5 to 1.4 nm, 1.11 nm, 144 / 158 units), supercomplex 5,272 to 776 (0.8 to 2.0 nm, 1.07 nm, 139 / 153 units); the cut line's rod 8 sides to 4 (16 to 8 triangles) and ball 7 x 5 to 5 x 3 (56 to 20), a difference of 0.29 and 0.25 of the line's radius, whose smallest value is 3.5 nm (switch 136 and 118 units at 820 px; the tests check the 0.3 and 0.26 the code uses), and the balls now sit once on each point where pieces meet (12,120 to 5,510). After: **762 k at the default view** (1440 x 900 and 1100 x 820 alike: every instance is beyond its switch distance), under the 800 k target and above the 400 k software-check budget (the molecules are 404 k, the cut line 154 k, the other meshes 204 k). At the three close poses (about 50 units from the end crista's face, synthase and the nucleoid) and anywhere within about 150 units (1.5 µm) of the middle of the mitochondrion, every molecule is inside its switch distance, so all are full: **3.27 M**, over the 3 M target (8 of 200 seeded poses inside `nav.bounds`; the other 192 are 3.0 M or less), under the 5 M hard limit; the molecules alone are 2.67 M there, so only a cheaper full form, a middle form or a bigger tolerance could get under 3 M. Package `data.bin` 805 KB (was 792 KB), manifest 30.2 KB.
- **Any mitochondrion** (`PLAN-free-exploration.md` phase 4) is a separate task; this fix makes each of them complete.

### 5.5 transport

- Extend the microtubule to the bounds (`HALF` 300 nm to 900 nm, the bounds), generated as tile pieces: tubulin dimers
  (13 protofilaments x 8 nm dimer) are about 1,625 dimers per 100 nm: 900 nm each way is 29k dimers (est. at 108 triangles = 3M,
  too many), so use tube-with-lattice normal map beyond 150 nm and the real dimers only within 150 nm (a dimer is 8 nm: 1 px at 8.7
  µm, so the switch distance for the lattice detail is large; budget governs: dimers within 400 nm).
- Context shell: the parent's neurofilaments extended to the bounds; add ribosome-free axoplasm details the parent has: other
  vesicles, actin, other microtubules (parent draws a few dozen), more motors on other microtubules with walking in time.
- Tau: seeded sample extended to the whole length at the same density; the paired helical filament in the Alzheimer's layer
  repeats along the length.
- Bounds: a box along the parent's own axon centre line (which already runs much further than 600 nm), 1 µm long, wide enough
  to hold the axon's cross-section with margin.

### 5.6 neuronCell (inside a neuron)

- **What changes.** Make the NEAR box (+/-50 x +/-75 x +/-30 µm) as large as the bounds (162 µm): cytoplasm detail follows the
  branches. For the branches: microtubules and neurofilaments at the **real** counts for each branch caliber (hundreds, not a few
  dozen; each is a rod: 25 nm and 10 nm; instanced rods with LOD by pixel size), ribosomes and polysomes (kept sparse: real
  dendrite ribosome density is much lower than the soma's), mitochondria along branches (parent already does some), smooth ER
  tubes, vesicles. The inside of every dendrite and the axon is then populated, not empty.
- Mitochondria: draw the parent's mitochondria with the **high** mesh near the camera and the low one far (LOD by pixel rule; same
  model and the same cristae so they coincide: `mitoMeshes(model, 'low' | 'high')` already exist). This removes the "mitochondria
  with coarse cristae when close".
- Tile the crowd along the branches (S5) so that only the neighbourhood of the camera is generated: tile 5 µm; ribosome 20
  triangles; a ribosome is 25 to 30 nm, so it is above 1 px up to about 30 µm: nearly always visible: draw as instanced impostor
  blobs (2 triangles, ray-cast, colour from the parent's rib colour) up to 3 µm, the existing 20-triangle shape within 3 µm,
  and a grain beyond 30 µm.
- Budget: the soma crowd today is 5,000 ribosomes x 20 triangles = 100k triangles, a sample of the real count. A sourced
  density is needed before sizing (ribosomes per µm^3 in neuron soma, dendrite and axon is not in `knowledge/sources.json`;
  section 9). With impostors at 2 triangles, 1M ribosomes within the camera's range would be 2M triangles, so the density
  decides whether a cap is needed.
- Context: the nucleus child is already inside; the shell for children (S7) is built from this level, so build this first.

### 5.7 synapse, dendrite, action potential, membrane, ampa

These five share one pattern (a hand-built patch with cut edges), so one fix covers them: a **membrane kit** with a lipid lattice
shader and per-instance LOD, plus **continued geometry** to the bounds.

- **Per-instance LOD, not global (all three places).** Replace `lodCentre`/`LodSwitch.update(d)` with per-instance thresholds from
  S1/S2 (each protein: distance from the camera to that protein). The 2 LODs already exist (`moleculeLods`).
- **Lipids everywhere at true size: the lattice shader.** Lipid heads are 0.84 nm: more than 1 px up to 900 nm from the camera, so
  the whole membrane in view needs lipids. Per leaflet 1.2 lipids per nm^2 (the membrane place's lattice is 0.84 nm spacing).
  Instancing them is hopeless beyond about 60 nm (a 1 µm^2 patch is 2.4M lipids). So:
  - Within 40 nm of the camera: real lipids (head + two tails + cholesterol) as instances in tiles of 20 nm, generated per tile
    from the membrane place's own lattice with its seeded jitter, **motion on the GPU** (the vertex shader computes the jiggle,
    tail flex and drift from the instance index and the loop time, as `membrane.js` now does on the CPU), so it costs no per-frame
    JavaScript.
  - From 40 nm outward: the **same lattice evaluated analytically in a fragment shader** on a smooth membrane surface (a hexagonal
    array of head spheres with the tail shading), which is exact at any distance (it is a function, not a mesh), and
    mipmapped colour beyond 1 px per head. The two forms coincide because both are the same lattice function with the same
    seed. A test renders both at the switch distance and compares (section 7).
  - Cost: instances only inside 40 nm of the camera: est. 40 nm radius disc = 5,000 nm^2 x 2.4 = 12k lipids x about 100
    triangles (head + two 6-segment tails, est.) = 1.2M triangles, **too many**: use impostor heads (2 triangles) and 6-sided
    tail tubes (12 triangles) = 12k x 26 = 310k triangles, est. Budget accepted at 20 nm radius (3k lipids, 80k) for the software
    check.
- **Continue the geometry.**
  - ampa and membrane: the patch is a lattice function, so it simply extends to the bounds (no edge); the cut half-plane stays at
    z = 0 (the front half is removed, and the cut line is drawn like the rest). Other proteins (a sourced mix: receptors, channels,
    transporters; a sourced count is needed, section 9) are placed at the density with the same seeds used for the existing three. Extend the
    glycocalyx and the water shell likewise.
  - action potential: extend the axon to the bounds: the HH cable already spans 1.5 mm (`CABLE.length` 1500, 150 nodes): the
    drawn patch is 2 µm of it. Draw 4.8 µm either way (the bounds); this changes nothing about the scripted wave (the same function of
    x). Add the axon's inside: microtubules, neurofilaments, vesicles (reuse the transport level's microtubule piece at a lower LOD) and
    the cytoplasm grain.
  - synapse: lengthen the shaft to the bounds and grow it: microtubules to the end, actin, the dendrite's own cytoplasm crowd
    (shared with 5.6), smooth membrane replaced by the lipid shader above (the cut-away front half stays). Add neighbours: the
    astrocyte becomes a full ensheathing process (not a skirt open at the front), neighbouring synapses: a second spine and bouton
    at 1 to 3 µm, from the dendrite level's spines (it already draws 30). Alternatively reduce the bounds (rule 5) to what is built:
    the owner's choice, section 8.
  - dendrite: lengthen the shaft to the bounds (41 µm reach), spine shapes from `kit/pyramidal.js` (the same as the neuron), the
    axons continue, add the cytoplasm inside the shaft (translucent shaft with microtubules, mitochondria, ER, ribosome-free) and
    some of the neuropil (glial wrapping, a second dendrite, a bouton field). Start with the shared spine generator
    (consistency), then the shaft.
- Budget: each patch place at the default pose under 400k triangles (est.).

### 5.8 neuron and neurons (tissue)

- **neuron.** Axon: draw its full length to the bounds (1.8 mm) with LOD by pixel size (a 0.5 to 1 µm tube is 1 px beyond
  1 mm: tube with a line-width floor already exists: the "never thinner than one pixel" rule is a LOD). Remove the fade-out as a cut-off:
  fade only by the haze medium. Inside: besides the nucleus, the organelles the next level draws (so the translucent cell is not
  empty): the cell body's contents from `neuronCell` at the **far** form (shapes at tens of triangles; a grain). Neighbours:
  other cells of the layer (see `neurons`) at their own full detail.
- **neurons.** Grow the cells with `growCA1(seed_i)` at true size (the owner's decision of 30 November); then the tissue is
  crowded and the neurons are the neuron level's cells. Use **tiles** (S5) 100 µm: the cell bodies of the pyramidal layer at the
  sourced density, with the apical dendrites, spines by LOD (the existing `SPINE_LOD`), astrocytes and capillaries from
  `kit/neuron.js growAstrocyte`. A cell that is not the featured one is generated in the worker from its seed with the same
  `growCA1` (about 0.1 s each at est.).
- Budget: neurons in view limited by LOD: the neuron place today draws 25k spines in LOD chunks (caps 1,500 high, 6,000 mid): that is
  the template; tiles share it.

### 5.9 hippocampus and brain

- **hippocampus.** Cells at the face: replace the flat sprites by the real neuron cell bodies as impostors/instances (soma shapes
  from `kit/pyramidal.js` somas, 20 to 40 triangles) within about 10 mm of the camera, sprites beyond (a soma is 15 µm: 1 px at 16 mm). The
  face texture (10 µm a pixel) is correct beyond about 10 mm; closer, it is sharpened by the instanced cells and a procedural
  neuropil texture. Package: keep under 2.1 MB: the cells are already data.
- **brain.** Out of scope until the whole-body root (phase 6). Meanwhile set `nav.bounds` to a box that keeps the camera in front of the
  medial face (so that it never sees the empty back of a one-sided surface), and mark the medial face as a cut face. Right hemisphere
  and interior anatomy wait for the body root.

## 6. Budgets

These are **proposed**; Task 0 measured the triangles at the default pose (below) but not the rates, which need a browser.

| Budget | GPU laptop (default) | Software check (SwiftShader, 1440 x 900) |
|---|---|---|
| Triangles drawn at any pose inside the bounds | 3M (hard 5M) | 400k at default poses and the scripted fly poses |
| Draw calls | 300 | 100 |
| Per-frame JavaScript (LOD, tile bookkeeping) | 2 ms | not measured |
| Texture + attribute memory held by one level, including tiles | 150 MB | 150 MB |
| Packaged bytes per level (`data.bin`) | 1 MB target kept (hippocampus excepted) | same |
| Tile generation in the worker | 30 ms a tile (nucleosome tile 5 ms est.) | same |
| First visible detail at arrival | within 0.3 s of the arrival pose; farther tiles stream | same |
| Level bake time | each package under 12 s | same |

Notes:
- The software check runs at default poses and at poses where the camera is near an off-feature spot (the poses the tests sample,
  section 7). A `?detail=low` switch (caps near instances to the nearest 20 copies) exists **only for checks**, is not offered to
  users, and the browser checker names it in its output line.
- Always-on motion (phase 3) is not changed: ambient frames are capped at 30 fps, and tile work is skipped while the camera is
  still and all needed tiles are present.

### Measured at the default pose (Task 0, 7 December 2026)

`npx vite-node scripts/explorer-detail-audit.mjs` (read-only, about 10 s, no browser). It builds each place in memory, runs one engine frame
(`update` and `view` with the default camera) and counts what three.js would submit: whole meshes inside the view, every instance of them
(the number `renderer.info.render.triangles` shows). View 1440 x 900, the explorer's field of view of **35 degrees**. "Simplified" is read from
the four places in the code that have a level of detail (the `LodSwitch` proteins, the neuron's spine levels, the nucleus pores, the chromatin
octamer swap); a place with none of them has one form only, so there is nothing simplified to measure at that pose.

| Place | Triangles today (measured) | Draw calls | Instances | By level of detail | Nearest simplified |
|---|---|---|---|---|---|
| brain | 74.6 k | 10 | 0 | one form | none |
| hippocampus | 110.9 k | 31 | 28.0 k (cell sprites) | one form | none |
| neurons | 40.3 k | 14 | 9 | one form | none |
| neuron | 161.9 k | 12 | 0 (spines are one point each at this distance) | one form | none |
| dendrite | 54.0 k | 6 | 39 | one form | none |
| synapse | 247.1 k | 38 | 1.6 k | 29.2 k simplified (all proteins low), 217.9 k one form | 1.74 µm (11.6 units): a protein 8 px across, still low |
| actionPotential | 670.1 k | 19 | 3.9 k | 430.5 k full, 239.7 k one form | none (all full at the default pose) |
| membrane | 415.9 k | 20 | 2.7 k | one form | none |
| ampa | 158.9 k | 32 | 1.4 k | 13.6 k full, 145.2 k one form | none |
| neuronCell | 1.58 M | 45 | 49.2 k | one form | none |
| transport | 686.2 k | 18 | 2.4 k | one form | none |
| mitochondrion | **3.65 M** | 16 | 20.1 k | one form | none |
| nucleus | 242.2 k | 13 | 12.0 k | 76.5 k simplified (pore dimples), 165.7 k one form | 18.7 µm (1.87e3 units): a pore dimple 9 px across |
| chromatin | 1.43 M | 124 | 20.5 k | one form (the low octamer form is not used: camera z = 482 nm, switch above 550) | none |
| nucleosome | 1.61 M | 14 | 13.6 k | one form | none |
| dna | 1.48 M | 17 | 11.1 k | one form | none |

Reach of the free camera against what is built (no place sets `nav.bounds`, so every reach is the default: 1.2 x `effMax` round the default
target, `effMax` itself for the root). "Built extent" is the largest half side of the box round every visible mesh (flat backdrop quads left out);
"instanced" is the same for the instanced molecules only; the last column is reach divided by the first extent.

| Place | Reach (radius) | Built extent, all meshes | Built extent, instanced only | Reach / extent |
|---|---|---|---|---|
| brain | 42.5 cm | 78.0 mm | none | 5.4 |
| hippocampus | 10.1 cm | 11.4 mm | 6.92 mm | 8.8 |
| neurons | 1.58 mm | 305 µm | 200 µm | 5.2 |
| neuron | 2.04 mm | 767 µm | none | 2.7 |
| dendrite | 40.8 µm | 11.0 µm | 9.56 µm | 3.7 |
| synapse | 4.32 µm | 738 nm | 263 nm | 5.9 |
| actionPotential | 4.80 µm | 1.00 µm | 963 nm | 4.8 |
| membrane | 102 nm | 18.5 nm | 18.5 nm | 5.5 |
| ampa | 96.0 nm | 15.1 nm | 15.1 nm | 6.4 |
| neuronCell | 162 µm | 767 µm (the whole cell's axon) | 75.4 µm | 0.2 (the cell is far larger than the reach; the organelles are the 75 µm) |
| transport | 1.02 µm | 638 nm | 321 nm | 1.6 |
| mitochondrion | 6.24 µm | 739 nm | 737 nm | 8.4 |
| nucleus | 52.8 µm | 5.39 µm | 5.39 µm | 9.8 |
| chromatin | 1.80 µm | 3.11 µm (the envelope and lamina; the nucleosome field is 296 nm) | 296 nm | 0.6 all meshes, 6.1 for the field |
| nucleosome | 108 nm | 34.2 nm | 34.2 nm | 3.2 |
| dna | 72.0 nm | 7.58 nm | 7.58 nm | 9.5 |

**Measured vs still estimated.** Measured now: every triangle, draw-call and instance figure above, the extents and reaches, the nearest
simplified instance for the four mechanisms, and the cost of the linker atoms (`dnaAlong` in Node, warm: 13 bp, 527 atoms, 0.4 to 1.0 ms;
44 bp, 1,798 atoms, 0.1 to 0.4 ms; 150 bp, 6,144 atoms, 0.3 to 1.3 ms; so a 40 nm tile of about 19 linkers is about 10 to 20 ms, not the
5 ms of 5.1, still inside the 30 ms budget). **Still estimated** (need a browser and a GPU, not done in Task 0): frames per second and the
throughput of ray-cast impostors under SwiftShader and on a laptop GPU, per-frame JavaScript cost of the LOD pass, memory per level,
tile generation of the nucleosome chain beyond the linkers, and every "after" figure below.

**What the measurement contradicts or adds.**
- The field of view is **35 degrees** (`transition.js FOV`), not 45. One pixel is about 0.00070 x distance at 900 px, not 0.00092. A 0.34 nm
  atom is 4 px at about **121 nm**, not 90 nm (and 2.5 px at 193 nm).
- The render height in the pixel rule is canvas height x pixel ratio, up to 2: on a retina screen the same 4 px is reached at about **243 nm**,
  and the number of nucleosomes inside that range grows with the cube of it (about 8 times as many as at 900 px). The 5.1 budget (230
  nucleosomes inside 90 nm) must be redone for these distances before Task 2 relies on it.
- Today's triangle counts are higher than the estimates for three levels: **mitochondrion 3.65 M** (est. 0.6 M: already over the 3 M budget
  alone, because the one form is the high mesh), **dna 1.48 M** (est. 0.2 M: 11 k atom spheres), nucleosome 1.61 M (est. 0.9 M). Chromatin
  (1.43 M vs 1.5 M), neuronCell (1.58 M vs 1 M) and the patch places (0.05 to 0.69 M) match or are a little higher; the nucleus is lower
  (0.24 M vs 0.5 M).
- Only three places choose a level of detail at all today (`synapse`, `actionPotential`, `ampa` through `LodSwitch`), plus the neuron spines,
  the nucleus pores and the chromatin swap. At the default pose none of the three global switches is at the "full" side except
  `actionPotential` and `ampa`, which are close enough.
- In `chromatin` the built extent of all meshes (3.11 µm) is the nuclear envelope and lamina, not the nucleosome field (296 nm); the reach
  (1.80 µm) is about 6 times the field.
- The reach is 1.6 to 9.8 times the built extent for every place except `neuronCell`, where the cell is larger than the reach and the
  organelle detail (75 µm) is about 0.46 of it, and `chromatin` (see above).

Triangle budget per level at the default pose, after the fixes (**est.**, not measured; the "today" column is the measurement above):

| Level | Today (measured) | After (est.) |
|---|---|---|
| nucleosome | 1.61 M (one nucleosome, 14 x 10 spheres lo/hi) | about 0.2 M at the +1 nucleosome with impostors, under 1.5 M inside the packed chain |
| dna | 1.48 M | about 0.15 M (atoms as impostors) |
| chromatin | 1.43 M (20.5 k instances) | under 1.5 M |
| nucleus | 0.24 M (shader plus pores) | under 2 M with close tiles |
| mitochondrion | 3.65 M | under 0.8 M needs the low/high mesh by the pixel rule (not only more molecules) |
| neuronCell | 1.58 M | under 1.5 M |
| patch places | 0.05 to 0.69 M | under 0.4 M each |

## 7. Tests

All new tests go in `*.test.js` beside the code and run under `npm test`. Browser checks stay in `scripts/` with software rendering.

1. **Full detail near the camera (the headline test).** `detail.test.js`: for each place, sample 200 seeded camera poses inside
   `nav.bounds` (uniform in the box, plus 50 near-surface poses: a random point of a random drawn instance, at distances from 1 to 20
   times its size) and call the pure LOD function (S1) with the same instance tables the runtime uses. Assert: **every instance
   within the pixel-rule distance of the camera is at the full LOD** (`assert nearestSimplified(pose) > switchDistance`), and
   **every tile within the bounds is built** (`tiles.neededFor(pose)` is a subset of `tiles.builtOrBuilding`).
2. **LODs coincide.** For each pair of LODs of a template or shape: in Node, sample the surface of the full form and measure the
   largest distance to the simple form and the mean colour difference; assert the largest distance in pixels at the switch distance
   is below 1 (4 for the atoms-to-surface case, as chosen in 5.1) and the colour difference below 3 percent. For shader forms (the
   lipid lattice, the chromatin grain): evaluate the shader function in JavaScript (the GLSL is generated from one pure JS
   description) at the switch distance and compare means and variances.
3. **Bounds contract.** Every place has `nav.bounds`; bounds lie inside the declared built extent plus a tile margin; the camera
   spring holds a scripted camera that flies outward at the bounds.
4. **Variation.** Two neighbouring copies of a template differ in tail seed and shade; the same instance id gives the same output
   twice; copies are not all equal (a hash of the tail arrays has many distinct values).
5. **Generator parity.** A tile from the worker generator equals what the bake would give for the same tile (position tolerance 2^-15
   relative, same index lists): the existing "default equals baked" test pattern.
6. **Budget.** The pure triangle counter (instances x triangles by LOD) at the default and 20 sampled poses is under the level's
   budget; generation of a tile is under its time (nucleosome tile 30 ms, in Node).
7. **Consistency.** The existing coincidence tests stay (the nucleosome's +1 nucleosome is exactly the chain's `plus1`; the DNA's atoms
   are the linker's atoms); new: any nucleosome of the chain drawn at atom level equals the template transformed by its pose.
8. **Browser spot checks (not CI).** `scripts/check-explorer-detail.mjs`: fly the free camera to 6 off-feature spots per level
   (names in a table), take a screenshot at each and one at the featured spot at the same distance; print the mean sharpness and
   colour of each pair; read `window.__explorer.detail()` for `overBudget` and `nearestSimplifiedPx`. Look at every screenshot.

## 8. Order of work, and the task split

Order: the machinery first (small, unblocks everything), then the owner's example, then by visibility.

| # | Task | Files (all it may touch) | Needs | Notes |
|---|---|---|---|---|
| 0 | **Measure and build the shared pieces** | `scripts/explorer-detail-audit.mjs` (new: triangles per level, nearest-simplified distance, tile counts), `kit/lod.js` (+test), `engine/detail.js` (+test), `docs/DECISIONS.md` entry, `docs/ADDING-A-LEVEL.md` (rules 1 to 7 as hard rules), `docs/CHECKS.md` | nothing | Do first, alone. Measures the est. figures above and fixes section 6. Also the minimum worker plumbing: `levels/genWorker.js`, `levels/instances.js` (tiles), `tiles.js` |
| 1 | Impostor and template kit | `kit/impostor.js`, `kit/template.js` (+tests), `engine/detail.js` hooks only if task 0 left a gap | 0 | Parallel with 2 and 3 |
| 2 | **Nucleosome + DNA: the atomic chain** (the owner's example) | `levels/nucleosome/*`, `levels/dna/*`, `kit/nucleosome.js`, `kit/dna.js` (only to add AO-free atoms) | 0, 1 | Biggest visible change; includes removing the ghosts and the 44 bp rod limit |
| 3 | Per-instance LOD for the three places that switch globally, and `nav.bounds` for every place | `places/synapse.js`, `places/actionPotential.js`, `places/ampa.js`, `kit/proteins.js` (`LodSwitch`), every `places/*.js` for `nav.bounds` | 0 | Smallest, most visible fixes: do early. Touches many places by one line each; run alone from the others |
| 4 | Chromatin: atoms near, whole field, haze tied to built extent, real cohesin/CTCF/Pol II | `levels/chromatin/*`, `kit/chromatin.js` | 1, 2 (template) | After 2 has the template; both read the same `nuc:pose` tables |
| 5 | Membrane kit: lipid lattice shader, GPU motion, continued patches | `kit/lipids.js`, new `kit/membraneShader.js`, `places/membrane.js`, `places/ampa.js` (patch only), `places/actionPotential.js` (bilayer only) | 0, 1, 3 | Coordinate with 3 on `ampa.js` and `actionPotential.js`: 3 first |
| 6 | Cell: branches' contents, NEAR box lifted, mitochondria high/low by pixel rule, ribosome impostors | `places/neuronCell.js`, `kit/cytoplasm.js`, `kit/nissl.js`, `kit/mitochondrionMesh.js` | 0, 1 | Needed before 7 and 8 (the context shell uses its layout) |
| 7 | Mitochondrion and transport: complete molecules, behind-the-cut, context shell, longer microtubule | `levels/mitochondrion/*`, `levels/transport/*`, `models/kinesin.js` | 0, 1, 6 | Two disjoint subtrees; can be two agents |
| 8 | Nucleus: tile chromatin close up, matched shader, envelope context | `levels/nucleus/*`, `kit/nucleus.js`, `kit/chromatin.js` (read only) | 0, 1, 2, 4 | Largest and riskiest: start with the research step N1 (impostor rate, thinning test). Do not start before 4's template exists |
| 9 | Dendrite and synapse: spine generator shared with the neuron, longer shaft, cytoplasm, neighbours | `places/dendrite.js`, `places/synapse.js` (not the LOD lines from 3), `kit/pyramidal.js` (read only) | 3, 5, 6 | After 3 and 5 so `synapse.js` has no two writers |
| 10 | Neuron axon and interior; tissue at true size | `places/neuron.js`, `places/neurons.js`, `kit/neuron.js`, `kit/neuronMesh.js` | 0, 1, 6 | Follows the owner decision (true size, crowded) |
| 11 | Hippocampus cells, brain bounds | `levels/hippocampus/*`, `kit/hippoSection.js`, `places/brain.js` | 0 | Lowest priority |

Parallel groups that do not touch the same files (after task 0):
- **Group A:** tasks 1 and 3, then 2 (kit and atoms), together with 5 once 3 is merged.
- **Group B:** task 6, then 7.
- **Group C:** task 4 after 2 begins to merge, then 8.
- **Group D:** tasks 9 and 10 after 3, 5 and 6.
- Task 11 any time.

Shared files to be merged by the main session: `engine.js` (one hook call), `engine/detail.js` (task 0 owns it, others add only
their registrations), `docs/*` (task 0), `levels/levels.json` (the bake rewrites it).

## 9. Open questions for the owner, and numbers still to find

1. **The 4 px exception** for atoms (5.1): atoms smaller than 4 px (more than about 90 nm away) become a smooth surface baked from the
   same atoms. Stricter (2.5 px, 148 nm) triples the cost. Acceptable?
2. **Bulk water and ions** at the DNA and nucleosome levels: drawn as a first hydration shell and ions at a sourced density plus a
   tint, not every water molecule (about 33 per nm^3: tens of millions). Acceptable as a "medium" (rule 2)?
3. **Bounds versus building:** where the budget cannot cover the reach (synapse, ampa, transport), shrink the bounds instead of
   building more? (The plan prefers building up to a sensible reach and shrinking only the rest.)
4. **Nucleus interior** (5.3): is "real nucleosomes within about 3 µm of the camera, a matched grain beyond" acceptable, given the
   size of the job? Est. 2 weeks of work in the plan's style, with the research step first.
5. **Sourced counts and densities still to find** (each goes in `knowledge/sources.json` with a Crossref-verified citation before
   it is used): ribosome density in neurons (soma, dendrite, axon); respiratory-complex and ATP-synthase densities on cristae; number
   of mitoribosomes and nucleoids per mitochondrion; microtubule and neurofilament counts per caliber; lipids per nm^2 of a leaflet and the
   cholesterol fraction at synapses (the 26/30 percent are in the code, unsourced here); CA1 pyramidal cell body density and astrocyte
   and capillary density; nucleosome packing in euchromatin and heterochromatin (ChromEMT gives 12 to 52 percent by volume, Ou 2017).
   Where a number is only illustrative, the part card says so.
6. **Quality tuner:** lowering the pixel ratio reduces detail honestly under the pixel rule; is that the right first response on a
   slow machine, or should a "detail" setting be offered?

## 10. What this plan does not change

- No new geometry source: all from our kits and the published numbers.
- True size, parent-child coincidence tests and pins stay; the +1 nucleosome stays exactly where it is (it is the chain's `plus1`).
- No Alzheimer's layers are added (disease work is paused); the existing ones stay where they are, and any new full-detail
  surroundings are built for the healthy layer.
- The tours keep their steps and framing; they run on the featured spot.

## Owner decisions (7 December 2026)

- Atom switch: **4 px** (smooth surfaces baked from the same atoms beyond it; about 90 nm for nucleosomes).
- Bulk water: drawn as a **medium**; single water molecules only next to the molecules (bound water, first shell).
- Over budget: **build around the camera** in tiles generated in the background; flight limits grow as tiles finish; shrink limits only as a last resort.
- Nucleus interior: **real nucleosomes within about 3 µm** of the camera, a matched grain beyond that turns into real ones on approach.

## 11. Small steps (owner, 7 December 2026: smaller steps and smaller subagents)

The owner asked for smaller plan steps and smaller subagents, so each piece is easy to review and progress is visible. Long sessions also hand off more easily. The tasks in section 8 are split below into **steps**. Each step:

- is done by one subagent, on its own branch;
- takes about an hour of agent time, with a diff of a few hundred lines at most;
- has its own acceptance check, with screenshots when the step is visible;
- is reviewed, merged, checked and, if visible, deployed before the next step that depends on it;
- has its own queue item in the tracker.

If a step turns out bigger than this, split it; don't extend the agent.

Done: **0** (shared machinery), **3a** (flight limits for every place), **1a**, **1b**, **2a**, **2b1**, **2b2**, **3b**, **3c** and **3d** (all merged by 8 December 2026). Step plans live in `plans/complete-detail/<step>.md`.

| Step | What | Depends on | Acceptance |
|---|---|---|---|
| 1a | `kit/impostor.js`: ray-cast sphere impostor material and an instanced builder (no level uses it yet) | 0 | unit tests; a test page or script renders 1,000 impostors next to real spheres; screenshots match |
| 1b | `kit/template.js`: template + per-copy pose and seed, deterministic variation (tails, shade) | 0 | variation and determinism tests |
| 3b | Per-instance LOD in `synapse.js` via `engine/detail.js` | 0 | no protein near the camera at low LOD (detail test); synapse label check 0 problems |
| 3c | Per-instance LOD in `actionPotential.js` | 0 | same |
| 3d | Per-instance LOD in `ampa.js`; switch on the two `it.todo` bounds tests in `engine/detail.test.js` | 0, 3a | same, and the bounds tests pass |
| 2a | Nucleosome level: real neighbour nucleosomes from the chromatin chain table as template copies (coarse form), replacing the ghosts | 1b | screenshots from 6 spots; coincidence tests unchanged |
| 2b1 | Nucleosome level: the +1 nucleosome's atoms as impostors (1.75M triangles to under 150k), same look | 1a | triangle count; step diff under 1.5%; label check |
| 2b2 | Nucleosome level: atom form for neighbours within the 4 px switch (121 nm at 900 px, 243 nm on retina), nearest first under the budget; measure the 5.1 budget first | 2a, 2b1 | detail test at 200 poses; budget test |
| 2c1 | Nucleosome level: `levels/tiles.js` and the nucleosome tile generator (the chain by 40 nm tile, read from stored poses, not regenerated); no visible change | 2b2 | tiles and generator tests; tiles over the 64 nm sphere equal today's neighbours; under 30 ms a tile |
| 2c2 | Nucleosome level: tiles around the camera, so the chain continues wherever you fly; bounds follow readiness | 2c1 | tiles test over a 50-pose flight; fly screenshots; label check |
| 2d | DNA level: the strand continues past 44 bp along the chain's path (NDR, then onto the +1 and -1), as impostors; faded extensions removed | 2e1, 2c1 | coincidence tests; screenshots |
| 2e1 | DNA level: atoms as impostors (1.48M triangles at the default view, ball-and-stick) | 1a | at or under 400k; step diff under 1.5% |
| 2e2 | Mitochondrion: low forms by the pixel rule for the heavy sets (3.65M triangles, one form today) | 0, 1a | detail test; default view at or under 800k; step diff within control |
| 4a | Chromatin: atom form near the camera (reuses 2b2) | 2b2 | detail test |
| 4b | Chromatin: field tiles past today's edge; haze tied to the built extent | 2c2 | fly screenshots |
| 4c | Chromatin: real cohesin, CTCF and Pol II shapes (sourced) | 1b | sources verified; screenshots |
| 5a | `kit/membraneShader.js`: lipid lattice shader with matched LOD | 3d | LOD coincidence test |
| 5b | Membrane place uses it; the patch continues | 5a | screenshots |
| 5c | AMPA patch and action-potential bilayer use it | 5b | screenshots, label checks |
| 6a | Inside a neuron: lift the NEAR box (organelles through the whole soma) | 0 | budget test; screenshots |
| 6b | Inside a neuron: branch interiors | 6a | screenshots |
| 6c | Inside a neuron: mitochondria high/low by the pixel rule; ribosome impostors | 1a, 6a | detail test |
| 7a | Mitochondrion: context shell (cytoplasm round it) | 6c | screenshots |
| 7b | Mitochondrion: complete molecules behind the cut | 1b | screenshots |
| 7c | Transport: longer microtubule, context shell | 6c | screenshots |
| 8a | Nucleus: research step N1 (impostor rate, thinning test) | 2b2 | measured numbers in this plan |
| 8b | Nucleus: real nucleosome tiles within 3 µm | 8a, 4b | detail test, screenshots |
| 8c | Nucleus: matched grain beyond 3 µm; envelope context | 8b | coincidence test |
| 9a | Dendrite: spines from `kit/pyramidal.js` | 3b | coincidence test |
| 9b | Dendrite: longer shaft, interior | 9a | screenshots |
| 9c | Synapse: cytoplasm and neighbours | 3b, 5c, 6a | screenshots, label check |
| 10a | Neuron: axon and interior | 6a | screenshots |
| 10b | Tissue at true size | 10a | screenshots |
| 11 | Hippocampus cells and brain bounds | 0 | screenshots |

Step 3d: bounds-contract test measured; 14 of 16 places fail as worded (camera side beyond the cut); listed as known exceptions in `engine/detail.test.js`.

Steps with no shared files can run in parallel, at most two or three agents at a time. Start with 1a, 1b and 3b.
