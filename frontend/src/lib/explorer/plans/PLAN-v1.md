# Plan: Body Explorer v1 (8 December 2026)

The path to a first version the owner is happy with. This plan sits above the topic plans (`PLAN-complete-detail.md`, `PLAN-free-exploration.md`) and sets their priorities. Every phase is split into small steps (one subagent turn each, about an hour), each with its own step plan in `plans/v1/<step>.md`, written when the step is next.

## 1. What v1 is (agreed with the owner, 8 December 2026)

- A **whole body** you can fly round: the top level.
- **Every major organ system** is present. Each organ can be zoomed into its tissue, then a cell, then the cell's organelles, then molecules.
- The **cell interior and molecules are shared and reused**: one cell kit serves every cell type. The neuron chain (brain down to DNA) shows these levels already work.
- **Everything is clickable**, with a sourced card that says what it is and what it does.
- **Edges are allowed in v1:** each level is a built patch with flight limits. The owner's long-term aim of no edges except the body's surface is v2 (`PLAN-free-exploration.md`, Owner decisions, 8 December 2026).
- Levels change only by a button (step `free-exploration/m1-levels-by-button.md`).

## 2. How we build it (owner decisions, 8 December 2026)

- **Balance breadth and depth.** Each organ system is built as a slice: the organ's shape, its tissue, one or two cell types from the kit, and **one deep piece** of its own down to molecules (for example the heart's sarcomere with actin and myosin). Breadth makes the body whole; the deep piece in each slice shows what the finished product is building towards.
- **Organs are coded by us**, from published measurements: full control, no licences. No third-party meshes or scan data. The organ toolbox (tubes, branching trees, layered walls, lobes) is pulled out of the first organs once two or three use it, so later organs get faster.
- **Quite realistic, not perfect.** Each part should be recognisable at a glance as the real thing when set beside a reference image of the tissue or the structure (micrograph, histology, anatomy). The electron-micrograph-perfect pass is v2. Every review still has a realism pass, against this bar.
- **Click-to-learn in batches.** Agents draft cards in batches from a list of parts. Every source is checked automatically (Crossref DOIs, ontology ids from EBI OLS), and the batch is reviewed as a whole. Nothing is invented: a card without a verified source says so.
- **Complete detail is narrowed.** The steps already running or planned finish (2c1, 2c2, 2d, 2e1, 2e2). After that, a complete-detail step is done only when it fixes something you would notice. The rest move to v2, or into the slice that touches that level.

## 3. Phases

### Phase 0: way of working (about 6 steps; first)
Agreed on 8 December 2026 (see `docs/WORKFLOW.md`):
- **One lock** for heavy jobs: bake, build, the full vitest and headless Chrome run one at a time. Agents queue for it instead of waiting for a go-ahead. Wait with one command that exits, never repeated sleeps.
- **Vitest config:** threads, 2 workers. Measure before and after.
- **Pinned baseline screenshots** per place after each deploy.
- **One shared `?detail=low`** for the software check.
- **"Questions for you"** on the tracker.
- **Audit script** counts only the drawn form.

### Phase 1: foundations for breadth (about 15 steps)
- **Levels by button** (m1).
- **Cell, organelle and molecule kit** (ROADMAP "Later", agreed "do this one first"). It is extracted from the generators we have: mitochondrion, nucleus, ER, Golgi, cytoskeleton, ribosomes and membranes. With it, one parameterised cell can be filled from sourced counts and sizes. Prove it by rebuilding "Inside a neuron" from the kit with the same look (a screenshot diff).
- **Whole-body root** (free exploration phase 6): the body's outline and frames, the brain hung inside the head at true size, and a simple outer shape for every organ placed where it belongs. An organ's shape is replaced when its slice is built.
- **Any-instance plumbing** (free exploration phase 1), so "zoom into any cell or mitochondrion" works across slices.
- **Card pipeline:** a parts list per slice, batch drafting, source checking and a review sheet.

### Phase 2: slices, breadth with one deep piece each (about 10 to 15 steps a slice)
In the agreed order (ROADMAP, 29 November 2026), each slice adds its organ's shape, tissue, cell types from the kit, its deep piece, and cards for everything in it:

| Slice | Organ and tissue | Cell types (kit) | Deep piece |
|---|---|---|---|
| Brain, completed | glia round synapses and vessels; a brain capillary with the blood-brain barrier | astrocyte, microglia, oligodendrocyte, endothelial cell | myelin and the node of Ranvier |
| Heart | chambers and valves, heart wall | cardiomyocyte | sarcomere, actin and myosin (motion from the physiology engine where tested) |
| Vessels and blood | artery wall, capillary | red and white blood cells, platelets | haemoglobin |
| Lungs | airway tree, alveoli | pneumocytes types I and II | surfactant and gas exchange across the barrier |
| Kidney | nephron, glomerulus | podocyte | the slit diaphragm filter |
| Gut | gut wall, villi | enterocyte | microvilli and the brush border |
| Liver | lobule | hepatocyte | a liver enzyme at work (sourced choice) |
| Muscle and bone | skeletal muscle, bone, joint | muscle fibre, osteocyte | (reuses the sarcomere); bone mineral |
| Skin | epidermis and dermis | keratinocyte | the skin barrier's layers |

The toolbox is extracted after the heart and vessels (tubes, branching, layered walls) and reused from the lungs on.

### Phase 3: v1 pass (about 5 steps)
- A review of the whole body by eye at every level, and a fix list.
- Cards complete for every clickable part.
- Labels checked on every place; budgets checked on every place.
- The default start moves from the brain to the whole body (owner decision of 30 November: switch once organs beyond the nervous system exist).

## 4. Size and time (estimate, 8 December 2026)

- **Steps:** about 6 (phase 0) + 15 (phase 1) + 9 slices x 10 to 15 (phase 2) + 5 (phase 3), so about 115 to 160 steps.
- **Time:** at about 5 merged steps per active day once phase 0 lands, roughly **3 to 5 months** of steady sessions. Hand-coding the organs is the main reason this isn't shorter. These are estimates, to be checked against the real pace after phase 0 and the first slice.

## 5. What this plan does not change

- The principles in ROADMAP.md: true size, our own geometry, sourced facts, plain words and consistent zooms.
- Disease layers stay paused until the owner asks.
- Steps already in flight finish under their own plans.
