# Plan: from the cell body down to DNA (2026-11-29)

User: "I think I want to go deeper first, i.e. inside the nucleus. Write a plan to go down to the DNA level with all steps along the way,
then start on that with subagents."

## The chain (each level a baked package in `levels/<id>/`, each the child of the one above, zooming continuously)

| Level | id | Parent (step, link) | Scale (1 unit) | Default view | What it shows |
|---|---|---|---|---|---|
| 3b Inside a neuron (exists) | `neuronCell` | — | 1 µm | 30 µm | the nucleus is one organelle among many |
| **3e Inside the nucleus** | `nucleus` | neuronCell step `nucleus`, "See inside the nucleus ›" | 10 nm | the whole cut nucleus, ~12 µm | envelope, pores, lamina, chromosome territories, packed vs open chromatin, nucleolus, speckles |
| **3f Chromatin** | `chromatin` | nucleus step "packed and open chromatin", "See the chromatin fibre ›" | 1 nm | ~250 nm box at the edge of a packed domain | the 10 nm fibre of nucleosomes, clutches, loops held by cohesin/CTCF, RNA polymerase II reading a gene |
| **3g The nucleosome** | `nucleosome` | chromatin step 1, "See one nucleosome ›" | 0.1 nm | ~25 nm | the histone octamer, 147 bp of DNA wrapped 1.65 turns, linker DNA, H1, histone tails and their marks |
| **3h DNA** | `dna` | nucleosome step 4 (breathing/unwrapping), "See the DNA double helix ›" | 0.1 nm (or 0.05) | ~6 nm, 2-3 helical turns | B-DNA atom by atom: two antiparallel strands, sugar-phosphate backbone, base pairs (A-T two hydrogen bonds, G-C three), major and minor grooves |

Side branch, later (not in this plan's first phases): **the nuclear pore complex** (`npc`, child of nucleus step 1; 120 nm, eight-fold).

## Shared generators (the consistency rule, and the start of the molecular kit for the whole body)
- `kit/nucleus.js` (pure): the neuron's nucleus layout: shape (it already comes from the whole neuron, `SOMA.nucleus`, `nucleusPoint`,
  `nucleusScale`), envelope (two membranes, perinuclear space), pore positions, nucleolus, chromatin density field (territories, packed
  regions at the lamina and around the nucleolus). Used by neuronCell (low detail, unchanged look) and by `nucleus` (high detail).
- `kit/dna.js` (pure): B-DNA from published helical parameters: atom positions per nucleotide computed by us from fibre-model cylindrical
  coordinates (Arnott & Hukins 1972, verify), along ANY smooth path (straight, or the nucleosome superhelix) with the correct twist; LODs:
  atoms (dna level), backbone tubes + base slabs (nucleosome level), a 2 nm tube with groove shading (chromatin level). Sequence: seeded
  and said to be illustrative.
- `kit/nucleosome.js` (pure): octamer of our own shapes (H3-H4 tetramer + two H2A-H2B dimers; each histone fold = three alpha-helices as
  rods, topology from the published structure, approximate placement said in the text), the DNA superhelix (147 bp, about 1.65 left-handed
  turns, radius about 4.2 nm, pitch about 2.4 nm, Luger 1997, verify), entry/exit linker directions, tails, H1 on the dyad. LODs: full
  (nucleosome level), disc + tube (chromatin level).
- `kit/chromatin.js` (pure): a seeded nucleosome chain (10 nm fibre, nucleosome repeat length from a source; no regular 30 nm fibre:
  Ou 2017 ChromEMT), packed as clutches (Ricci 2015) with a density that follows the nucleus's density field, loops with cohesin at the base
  and CTCF (Rao 2014). The nucleus level's chromatin at its closest zoom uses the same density field, so the zoom into `chromatin` lands in
  matching texture.
- Each child's anchor reads its parent's generator and tests prove they coincide (within 1 nm at the child's scale), as transport and
  mitochondrion do.

## Steps per level (draft; the subagent refines with sources)
**Inside the nucleus** (5): 1 two membranes, pores and the lamina (outer membrane continuous with the rough ER, as the parent shows);
2 every chromosome has its own territory (46 seeded territories, volume by chromosome length, gene-rich ones nearer the centre; Cremer &
Cremer 2010, Bolzer 2005); 3 packed and open chromatin (heterochromatin at the lamina and around the nucleolus, euchromatin inside; neurons'
nuclei are largely open with a big nucleolus) → link to chromatin; 4 the nucleolus makes ribosome parts (fibrillar centres, dense fibrillar
component, granular component); 5 traffic through the pores (mRNA out, proteins in; shown by the pores, not single moving dots).
Alzheimer's layer: tau-linked loss of packed chromatin and lamina invaginations (Frost 2014, Frost 2016; text says these come from tauopathy
models and AD brain tissue and how certain they are). Only if the sources verify.

**Chromatin** (4): 1 beads on a string: the 10 nm fibre (Olins & Olins 1974; Kornberg 1974), irregular, no 30 nm fibre in cells → link to
nucleosome; 2 packed and open (density; clutches); 3 loops: cohesin rings hold loops with CTCF at their bases; 4 reading a gene: RNA
polymerase II on an open stretch with its RNA chain. Alzheimer's layer optional (relaxed packing, Frost 2014).

**The nucleosome** (4): 1 eight histones: the octamer (H3, H4, H2A, H2B, two of each); 2 DNA wraps about 1.65 turns, 147 bp; positive
histone surfaces meet the DNA's phosphates, arginines reach into the minor groove; 3 tails and marks: tails leave between the gyres;
acetylation (loosens) and methylation (marks) as small honest stand-ins; H1 at the dyad closes the entry/exit; 4 breathing: the end of the
DNA peels off and rewraps, letting proteins reach it → link to dna. No Alzheimer's layer unless a source supports a nucleosome-level picture.

**DNA** (4): 1 the double helix: two strands winding round each other, antiparallel, about 2 nm wide, a turn every 10.5 base pairs (3.4 nm);
2 base pairs: A pairs with T (two hydrogen bonds), G with C (three); 3 grooves: the major and minor grooves, where proteins read the bases;
4 how much: 3 billion base pairs per set of chromosomes, about 2 m of DNA per cell, folded into a 10 µm nucleus by every level above
(a summary that links back up the chain). No Alzheimer's layer (optionally later: oxidative damage, 8-oxoguanine, if sourced).

## Phases and subagents (parallel worktrees, Sonnet, each reports; I review screenshots, merge, check, deploy each connected piece)
- **Phase 1A — `nucleus`** (worktree `.claude/worktrees/nucleus`, branch `nucleus-level`, port 5204): `kit/nucleus.js` extracted from
  neuronCell without changing its picture (before/after `shoot-steps` diff ~0), then the `nucleus` level package. Deployable on its own.
- **Phase 1B — `dna`** (worktree `.claude/worktrees/dna`, branch `dna-kit`, port 5205): `kit/dna.js` with tests, then the `dna` level
  package (built so that its anchor can later be set from the nucleosome's linker DNA; registered but with no parent link until 2A).
- **Phase 2A — `nucleosome`** (same `dna` worktree, after 1B): `kit/nucleosome.js` + the `nucleosome` level; links nucleosome → dna and
  sets dna's anchor on its linker DNA.
- **Phase 2B — `chromatin`** (after 1A and 2A are merged): `kit/chromatin.js` + the `chromatin` level; links nucleus → chromatin →
  nucleosome. The chain is deployed when it is connected end to end (the nucleus level alone may deploy first).
- **Phase 3**: Alzheimer's layers review, realism pass over the whole chain, NPC side branch.

## Hard rules for every subagent (copy of the standing rules)
- Read first: `SPEC.md` (Principles, "Consistent across levels", "Level packages", Labels, Levels 3b, 3c and the mitochondrion level),
  `.claude/worktrees/checks/PLAN-mitochondrion-level.md` (the last level's plan: the same structure, rules, checks and report apply),
  the mitochondrion level (`levels/mitochondrion/*`, `kit/mitochondrion.js`, `kit/mitochondrionMesh.js`, tests) and the transport level as
  models, `places/neuronCell.js`, `registry.js`, `labels.js`, `pins.js`, `levels/*`, `knowledge/KNOWLEDGE.md`, `knowledge/sources.json`.
- **Very realistic** (user: "we are trying to make the science atlas very realistic"): it should look like the real thing (EM sections,
  cryo-ET, crystal structures as published pictures), not schematic: irregular, crowded, natural variation, non-plastic materials, a fine
  grain. Realism never overrides true size, sources or consistency.
- **Consistency**: the child shows the same object as the parent (same place, orientation, size, colours), from one shared pure generator;
  tests prove it.
- **Our own geometry only**: no PDB, no downloaded meshes or structure files (user: "we want full control and no licensing issues").
  Published numbers (helical parameters, dimensions, counts) are fine, cited.
- True size; time slowed only if the text says so; no 3D arrows or motion tails; things far below a pixel only as labelled stand-ins.
- Plain words, terms explained on first use, they/them.
- Never invent sources: Crossref-verify every article (`curl -s https://api.crossref.org/works/<doi>`, check title/journal/year/first
  author), save the summaries to `.claude/worktrees/checks/research/crossref-<level>.json`, add to `knowledge/sources.json` with
  `verified: "<date>"`; drop failures, never substitute from memory. Ontology ids only from an EBI OLS exact-label lookup.
- Don't change the neuronCell layout random stream, existing positions, part order, mesh or instance indexes (pins and the transport and
  mitochondrion children depend on them).
- Commits: stage own paths only (never `git add -A`, never bare `git stash`), `git -c core.hooksPath=/dev/null commit`, message ends with
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit after each working part.
- Never `npm install` (node_modules is a symlink). Nothing in /tmp; `export TMPDIR=.claude/worktrees/checks/chrome-tmp`.
  Dev server on your own port only; don't touch 5173, 5198, 5199, 5201, 5203 or the other agent's port. Headless scripts with
  `gtimeout 1500 npx -y node@22 …` (label checker `gtimeout 2400`), software rendering only; kill only headless Chrome you started.
  Revert the timestamp-only diff in `src/knowledge/models/hodgkin-huxley.results.json`. Don't deploy, don't merge, don't touch other worktrees.
- Checks before reporting: as in the mitochondrion plan (vitest all, eslint, bake twice, knowledge, build, labels:pins, label checker 0
  problems at 1440x900 and 1100x820 for every place touched, step screenshots all layers, zoom frames), LOOK at every screenshot.
- Report: commits, what was built, sources verified/dropped, ids, sizes/triangles/package bytes, check lines, screenshot paths, honest
  verdict including what still looks unrealistic.
