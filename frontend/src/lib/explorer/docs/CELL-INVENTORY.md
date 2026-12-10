# Inside a neuron: parts inventory (step k1 of the cell kit)

What "Inside a neuron" (`places/neuronCell.js`, 1,048 lines) draws today, one row per part, as the code does it on 2026-12-09. It is the factual input to the cell spec (`plans/v1/kit.md`, step k2). The numbers are those recorded in `places/__snapshots__/neuronCell.layout.json`, which `places/neuronCell.snapshot.test.js` checks (positions to 1e-6 µm, every count). Nothing here says what the code should do.

Scene units are µm; the cell body is at the origin; the cut plane is z = 0 and everything inside lies at z <= 0 (the front half is cut away).

## How the place is built

- **Layout** (`layoutCell` in `kit/cell/layout.js`, one stream, one module per organelle kind under `kit/cell/organelles/`; computed once at import) places the first nine rough ER stacks, the mitochondria, lysosomes, vesicles, smooth ER, filaments and cargo. Then, appended in this order so nothing earlier moves: the transport cargo (`TRANSPORT_CARGO`), more rough ER (`makeNissl`, `LAYOUT.er2`), the crowd (`makeCrowd`, `LAYOUT.crowd`).
- **Build** (`build()` in the place, run when the place is entered, calls `buildCell` in `kit/cell/build.js`, one module per kind under `kit/cell/build/`; since k4) turns the layout into meshes. 55 meshes, 1,606,828 triangles drawn in all, 49,226 instances. Placing inside the build draws from further streams (below).
- **Random streams** are all named (`createRng('<name>')`, mulberry32 seeded by a hash of the name). No `Math.random`, no wall-clock value reaches the layout or the build. The only clock is in `update()` (the cut's opening animation, `performance.now()`), which moves a clipping plane and nothing else.
- **Detail levels:** this place registers no per-instance detail groups (`engine/detail.js`). Geometry is fixed per part (segment counts in the table). The one level choice is the whole neuron's own spine meshes (`buildSpines`, several levels inside the spines part) and the mitochondria, built at `'low'` (`mitoMeshes(model, 'low', ...)`) for all 53.
- **Limits:** organelles are only placed inside `NEAR` = x 50, y 75, z 30 µm around the cell body (`inNear`); the crowd and grain only in the cell body and the first stretches of the branches, at z < 0.

Random streams, with what draws from each, in call order:

| Stream | Drawn by (in order) |
|---|---|
| `neuronCell-layout` | rough ER stacks (angle, sheets, radius, tilt), mitochondria (cluster, then cytoplasm, then branches), lysosomes (body, the branch ones are placed without draws), Golgi vesicles, free vesicles, smooth ER walks (body, then branches), microtubules and neurofilaments per branch, nuclear-arc microtubules, cargo |
| `neuronCell-er2` | `growNissl`: radial stacks with bridges, then wrapping stacks |
| `neuronCell-crowd` | `growPolysomes` seeds and chains |
| `neuronCell-build` (`rngB`) | nuclear pores (first draws), chromatin clumps and their placement and colour, ribosomes on the first nine stacks, vesicle colour jitter, lysosome orientation and roll |
| `neuronCell-build2` | ribosomes on the `er2` sheets |
| `neuronCell-golgi` | Golgi plate holes, then rim tubules per plate |
| `neuronCell-grain` | cytosol grain points |
| `neuronCell-surface` (noise) | nuclear lining mottle, chromatin clump shape, lysosome shape, nucleolus shape |
| `ca1-pyramidal` (in `kit/pyramidal.js`) | the whole cell: soma, branches, spines (shared with "A whole neuron") |
| `mito-<i>`, `mito-<i>-keep`, `-crista-<k>`, `-cutj-<k>`, `-rip-<k>` | each mitochondrion's shape and cristae (`kit/mitochondrion.js`) |

## Parts

Sources: the code cites inline (`SRC` in `neuronCell.js`), not by `sources.json` key. Where an inline citation has an entry in `knowledge/sources.json` the key is given; "no source" means the code cites none for that part.

| Part (id, as in the code) | What it is | Count / density | Size | Sources | Generator (function, file) | Random stream (order) | Detail today |
|---|---|---|---|---|---|---|---|
| `membrane` Plasma membrane | The cell body surface, its paler inner face, and the dark cut line where the cut plane meets it | 1 soma mesh (8,972 vertices) + lining + 1 rim line set (1,122 boxes, near the body only) | 5 nm bilayer, cut line about 1.7 px wide (`lineSet`) | alberts-2014, spruston-2008 | `somaGeometry` + `stripStemCaps` (`kit/neuronMesh.js`), `cutSegments` (`kit/sdf.js`), `lineSet` (`neuronCell.js`) | none in the place (surface noise `neuron-soma`) | one mesh |
| `apical` Apical dendrite | Apical trunk, obliques and tuft tubes, outer and lining | 3 tube meshes x 2 faces | trunk about 300 µm long, thinning | spruston-2008, ishizuka-1995 | `dendriteGeometries` (`kit/neuronMesh.js`), grown by `growCA1` (`kit/pyramidal.js`) | `ca1-pyramidal` | one mesh per tube kind, trimmed |
| `basal` Basal dendrites | The six basal dendrites and their branches | 1 tube mesh x 2 faces | over 100 µm reach | spruston-2008, ishizuka-1995 | `dendriteGeometries` | `ca1-pyramidal` | one mesh |
| `axon` Axon hillock and initial segment | Axon initial segment and axon tubes | 2 tube meshes x 2 faces | about 1 µm wide at the start | kole-2012 | `axonGeometries` (`kit/neuronMesh.js`) | `ca1-pyramidal` | one mesh each |
| `spines` Dendritic spines | The cell's own spines, instanced | 7 instanced meshes (counts 0, 0, 0, 6, 17, 3, 149 in the default view) from the cell's 25,000 spines; far points not part of the part | about 1 µm long, heads about 0.5 µm | bourne-harris-2008 | `buildSpines` (`kit/neuronMesh.js`), `cellView` per frame | `ca1-pyramidal` | view-dependent levels inside `buildSpines` (the parent's) |
| `nucleus` Nucleus | Nucleoplasm lining (inner shell, mottled) and the faint whole nucleus shown before the cut opens | 1 lining mesh, 1 faint mesh | about 10 µm (r 5.0 x 5.35 x 4.85, centre 0, 0.5, -0.4) | alberts-2014, palay-1955 | `shellGeometry`, `mottle` (`kit/nucleus.js`, `kit/sdf.js`), `nucleusGeometry`; built by `buildNucleus` (`kit/cell/build/nucleus.js`) | `neuronCell-surface` (noise) | shell 96 x 64 segments |
| `envelope` Nuclear envelope | Outer and inner membranes 30 nm apart, and their cut line | 2 shells, 1 rim line set (788 boxes) | gap 30 nm (`GAP`, flagged in the code as without a verified exact figure) | alberts-2014 | `shellGeometry` (`kit/nucleus.js`), `lineSet`; built by `buildNucleus` (`kit/cell/build/nucleus.js`) | none | one mesh each |
| `pores` Nuclear pores | Rings through both membranes, only on the visible half | 1,593 instances | about 120 nm across; about 9 to 10 per µm²; none closer than 170 nm | beck-2017, alberts-2014 | `nucleusPores` (`kit/nucleus.js`), `poreGeometry(8)` (`kit/organelles.js`); built by `buildNucleus` (`kit/cell/build/nucleus.js`) | `neuronCell-build` (first draws) | 8-sided |
| `chromatin` Chromatin | Dark clumps lining the envelope and paler ones inside | 230 instances | clumps 0.1 to 0.3 µm | alberts-2014 | `chromatinClumps` (`kit/nucleus.js`), `lumpGeometry`; built by `buildNucleus` (`kit/cell/build/nucleus.js`) | `neuronCell-build` | icosphere detail 1 |
| `nucleolus` Nucleolus | One dense body in the nucleus | 1 | r 1.3 µm at (-0.9, 0.9, -2.3) | alberts-2014 | `nucleolusGeometry` (`kit/nucleus.js`); built by `buildNucleus` (`kit/cell/build/nucleus.js`) | `neuronCell-surface` (noise) | one mesh |
| `rer` Rough ER (Nissl substance) | Stacks of flat cisternae around the nucleus; flared bridges join the nearest to the outer nuclear membrane | 9 stacks (35 sheets, 3 to 5 each); 4 more stacks (15 sheets: 1 radial with 4 bridges, 3 wrapping) in 3 meshes by bend class, plus 1 merged bridge mesh | sheets R about 0.6 to 1.35 µm, 80 nm thick with membranes (`SHEET.h`), gap 0.2 µm | palay-1955, alberts-2014, friedman-voeltz-2011 | `placeRoughER` (`kit/cell/organelles/roughER.js`) stacks; `makeNissl` (`kit/cell/organelles/nissl.js`) -> `growNissl` (`kit/nissl.js`); `sheetGeometry`, `bridgeGeometry` (`kit/organelles.js`); built by `buildRoughER` (`kit/cell/build/roughER.js`) | stacks: `neuronCell-layout`; more: `neuronCell-er2` | sheets 36 and 40 segments |
| `ribosomes` Ribosomes (on the ER) | Beads on both faces of every sheet | 7,565 (first nine stacks about 55 per µm² of face; later sheets 40 per µm² up to `ER2_RIBO_MAX` 6,500) | 28 nm (icosahedron r 0.014 µm) | alberts-2014 | `buildRoughER` (`kit/cell/build/roughER.js`) | first nine: `neuronCell-build`; later: `neuronCell-build2` | icosahedron detail 0 |
| `ser` Smooth ER | Branching tubules in the body, and long ones down every branch | 32 paths, 712 rods | about 56 nm across | berridge-2002, alberts-2014 | `walk` in `placeSmoothER` (`kit/cell/organelles/smoothER.js`); `rodGeometry(7)` (`kit/organelles.js`); built by `buildSmoothER` (`kit/cell/build/smoothER.js`) | `neuronCell-layout` | 7-sided rods |
| `golgi` Golgi apparatus | Five bowl-shaped holed plates and short rim tubules | 5 plates, 212 tubule rods | plate R 0.82 to 1.15 µm, step 85 nm, 34 nm tubules | farquhar-1998, hanus-2008 | `golgiPlateGeometry` (`kit/organelles.js`), `golgiHoles`, `golgiRimTubules` (`kit/golgi.js`); stack at `GOLGI` (centre 0.6, 7.3, -1.1); built by `buildGolgi` (`kit/cell/build/golgi.js`) | `neuronCell-golgi` (holes, then tubules per plate) | 72 segments, 18 holes |
| `vesicles` Vesicles | Golgi-budding vesicles (some coated) and free ones | 38 Golgi + 70 free = 108 | r 25 to 45 nm | alberts-2014, hanus-2008 | `placeVesicles` (`kit/cell/organelles/vesicles.js`); icosphere; built by `buildGolgi` (`kit/cell/build/golgi.js`) | `neuronCell-layout` (position), `neuronCell-build` (colour jitter) | icosphere detail 1 |
| `mito` Mitochondria | Outer membrane (translucent) and matrix, each its own shape | 53: up to 6 in the cluster, up to 26 in all in the body, the rest in branches (per-branch targets: apical 9, basal 3 each, oblique 1 each, axon 4) | 1.0 to 2.0 µm long, 0.4 to 0.6 µm wide | attwell-2001, alberts-2014, palade-1952, perkins-1997 | `placeMitochondria` (`kit/cell/organelles/mitochondria.js`); `mitoModel`, `mitoFrame` (`kit/mitochondrion.js`), `mitoMeshes` (`kit/mitochondrionMesh.js`), merged into one mesh; built by `buildMitochondria` (`kit/cell/build/mitochondria.js`) | layout: `neuronCell-layout`; shape: `mito-<i>` family | built at `'low'`, all with cristae |
| `cristae` Cristae | Folds of the inner membrane, one merged mesh seen from outside and inside | 2 meshes (the same merged geometry drawn front and back; 102,600 vertices each) | about 85 nm apart | perkins-1997, frey-mannella-2000, palade-1952, cogliati-2013 | `mitoMeshes`; built by `buildMitochondria` (`kit/cell/build/mitochondria.js`) | `mito-<i>-crista-<k>` etc. | `'low'` |
| (no part) mitochondrion cut line | Dark line where the cut crosses mitochondria | 1 line set, 16,114 boxes | 1.4 px | none | `lineSet` (`neuronCell.js`), made in `buildMitochondria` (`kit/cell/build/mitochondria.js`) | none | n/a |
| `lyso` Lysosomes | Lumpy balls in the body and a few in the branches | 13 (9 body + 4 in branches) | r 0.18 to 0.27 µm | ferguson-2018, alberts-2014 | `placeLysosomes` (`kit/cell/organelles/lysosomes.js`); `lumpGeometry` (`kit/organelles.js`); built by `buildLysosomes` (`kit/cell/build/lysosomes.js`) | `neuronCell-layout`; orientation `neuronCell-build` | icosphere detail 2 |
| `mt` Microtubules | Rods along each branch (fanning from the root) and arcs round the nucleus | 129 filaments, 9,453 rods | 25 nm wide | kapitein-2015, baas-1988 | `filament` and arc loop in `placeFilaments` (`kit/cell/organelles/filaments.js`); `rodGeometry(5)`; built by `buildFilaments` (`kit/cell/build/filaments.js`) | `neuronCell-layout` | 5-sided rods |
| `nf` Neurofilaments | Thinner rods in the branches | 75 filaments, 5,969 rods | 10 nm | yuan-2017 | `filament` in `placeFilaments` (`kit/cell/organelles/filaments.js`); `rodGeometry(3)`; built by `buildFilaments` (`kit/cell/build/filaments.js`) | `neuronCell-layout` | 3-sided rods |
| `cargo` Cargo vesicle on a motor | A vesicle on a kinesin (stalk, two feet) riding a microtubule, back and forth | 57 (56 random + 1 transport anchor cargo) in 2 meshes | vesicle r 32 to 48 nm; stalk 60 nm | hirokawa-2010, vale-1985 | `placeCargo` (`kit/cell/organelles/cargo.js`); `TRANSPORT_CARGO`; `cargoPose`, `placeCargo`; built by `buildCargo` (`kit/cell/build/cargo.js`) | `neuronCell-layout`; none at run time (a pure function of t) | icosphere detail 1; stalk 5 sides |
| `polysomes` Free ribosomes and polysomes | Chains of ribosomes along one mRNA, plus singles | 5,003 ribosomes (`CROWD_N` 5,000 plus those the chains add; 776 chains) | 28 nm each; 4 to 12 per chain, about 35 nm apart | alberts-2014, fulton-1982, ellis-2001, milo-2013 | `makeCrowd` (`kit/cell/organelles/crowd.js`) -> `growPolysomes` (`kit/cytoplasm.js`); built by `buildCrowd` (`kit/cell/build/crowd.js`) | `neuronCell-crowd` | icosahedron detail 0 |
| (no part) cytosol grain | Faint points for small proteins | 42,000 points (`GRAIN_N`), a `Points` mesh, not pickable | 3 to 8 nm proteins stand for; drawn as 1.7 px points | none | `grainPoints` (`kit/cytoplasm.js`), in `buildCrowd` (`kit/cell/build/crowd.js`) | `neuronCell-grain` | one mesh |
| (no part) backdrop and cut | Hippocampal layer bands behind the cell; the cut plane | 4 band meshes; 1 plane | n/a | none | `layerBands` (`kit/neuronMesh.js`) | none | n/a |

Counts in the part table come from the fixture; the mitochondrion split by region is read from the code (`BR` and the two cytoplasm loops) and may be below the cap if the placement fails.

## Anchors other places and labels use

`MITO_HOT` (-4.071175, -5.085171, -0.6), `REF` (exported in k1), `MARKED` (spine 17084), `SPINE_AT`, the transport anchor and `vesicleStartY`, `TRANSPORT_T` 27. All are in the fixture.

## What a cell spec needs

The parameters that would let the same code place these parts in another cell. Today each is a constant, a literal in `kit/cell/organelles/*.js`, or implied by `ca1()`.

- **Shape.** The cell surface as a signed distance (`cellSd`, from `somaSd(ca1())`) and its branches (`BR`: key, centreline, radii, length, per-branch counts: microtubules and neurofilaments, mitochondria, smooth ER, and where along it mitochondria may sit). Which branches count (`behind`, `inNear`, z <= 2) is a cut-plane rule. The cut plane (z = 0), the work box `NEAR`, and the sampling box of the body (x +-7.5 to 10, y -8.5 to 11).
- **Nucleus.** Centre, radii, lumpy outline (`NUC`, `nucleusPoint`, `nucDist`, `nucOuterPoint`), envelope gap (`GAP`), pore density and spacing, chromatin clump count and sizes, nucleolus centre and radius (`NUCLEOLUS`).
- **Per-organelle counts and sizes.**
  - rough ER: stack count (9, plus 4 from `growNissl`), sheets per stack (3 to 5), sheet radius, gap, bend classes, ribosome density (55 and 40 per µm² of face, `ER2_RIBO_MAX`);
  - mitochondria: totals for the cluster (6), cytoplasm (to 26), and per branch (`mito` in `BR`), length 1.0 to 2.0, width 0.4 to 0.6, the cluster centre `C4`, cristae by seed;
  - lysosomes: 9 body, radius 0.18 to 0.27, plus fixed branch positions (distances 18, 31, 10, 14);
  - vesicles: 44 Golgi attempts, 70 free, radii;
  - smooth ER: 20 body walks (8 to 18 steps), per-branch tubes;
  - filaments: per-branch microtubule and neurofilament counts, length 30 to 80, 14 arcs round the nucleus;
  - cargo: 56, how many on the apical branch (30), amplitude, radius;
  - crowd: `CROWD_N`, chain lengths, start weights per branch, grain count `GRAIN_N`.
- **Golgi.** Centre, axis, plate radii, step, bend, hole count, rim tubule count (`GOLGI`, `GOLGI_BEND`).
- **Exclusion zones.** Clearances between everything: from the wall (`cellSd` margins 0.1 to 0.55), from the nucleus (0.04 to 0.55), the Golgi volume (`nearGolgiVol`), stacks, mitochondrion capsules, the filament grids (0.05 to 0.17 µm, more near cargo microtubules), balls for lysosomes and vesicles, the Nissl bridges, the transport keep-out (0.45 µm round the anchor piece), label pins (0.15 µm).
- **Anchors and links.** Which places hang off this cell (nucleus, transport, mitochondrion, membrane patch), the marked spine rule, `MITO_HOT`, `REF`, the transport anchor rule, step focus points.
- **Look.** Colours (`COL`), stained and realistic looks.
- **Seeds.** The stream names above; the order of draws is part of the result, so a spec must either keep the order or accept a new layout.

## Where the values live now (step k2)

The format is `kit/cell/spec.js` (`validateCellSpec`); the neuron's spec is `kit/cells/ca1Soma.js` (`CA1_SOMA`), and `places/neuronCell.js` reads it as `SPEC.<path>`. The snapshot is unchanged.

| Value | Now in the spec at |
|---|---|
| `NEAR` work box | `shape.near` |
| surface `cellSd` | `shape.sd`; branches `shape.branches` (the cell's own, computed); per-branch counts `shape.branchContent.<kind>` |
| cut plane z = 0 | `shape.cutZ` (documented; the cut itself is still drawn by the place's clipping plane) |
| body sampling box x, y | `shape.body` |
| nucleus centre, radii, gap, nucleolus | `nucleus` (referring to `kit/nucleus.js` and `SOMA`, not copied) |
| 9 stacks, 3 to 5 sheets, gap 0.2, R 0.95 to 1.35, tries 700 | `organelles.roughER` |
| `ER2_RIBO_DENSITY` 40, `ER2_RIBO_MAX` 6,500 | `organelles.roughER.later` |
| mitochondria 6 / 26, length, width, `C4`, tries | `organelles.mitochondria` |
| lysosomes 9, radius 0.18 to 0.27, branch ones (distances 18, 31, 10, 14; r 0.2) | `organelles.lysosomes` |
| 44 Golgi attempts, 70 free vesicles, radii | `organelles.vesicles` |
| 20 smooth ER walks, 8 to 18 steps | `organelles.smoothER` |
| 14 arcs | `organelles.filaments.arcs` |
| 56 cargo, 30 on the apical | `organelles.cargo` |
| `CROWD_N`, `GRAIN_N` | `organelles.crowd` |
| `GOLGI`, `GOLGI_BEND` | `organelles.golgi` |
| clearances in the stack, mitochondrion, Nissl, crowd and transport rules | `clearances` |
| stream names | `streams` (`mito-<i>` and the pyramidal cell's own stay in their kit files) |

Left in the place on purpose: the other literals in `kit/cell/organelles/*.js` that are positions or jitter rather than counts (lysosome, vesicle, smooth ER wall margins such as 0.35 to 0.5, the walk and filament shapes, the cargo amplitude), `COL` (colours, built with `mix` from the shared palette), the crowd seed weights and boxes, and everything in `build()` that is mesh detail.
