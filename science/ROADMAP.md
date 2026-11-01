# Roadmap

Agreed 2 November 2026.

## Goal

A browser-based app for learning the human body at every level (body, organ system, organ, tissue, cell, inside the cell, molecule, gene) and how each disease changes it as it progresses.

- **Audience:** mainly the author's own learning. Licence-restricted data (e.g. OMIM) is acceptable only if kept private.
- **Platform:** free and open-source in spirit. It moves to its own repository and site once the cardiovascular slice works.

## Architecture: four layers

1. **Knowledge backbone (breadth).** A graph linking anatomy, cell types, proteins, genes, pathways, diseases and phenotypes, built from open sources:

   | Area | Sources |
   |---|---|
   | Anatomy | BodyParts3D, Z-Anatomy |
   | Cell types | Cell Ontology, Human Protein Atlas |
   | Proteins | UniProt, PDB, AlphaFold |
   | Pathways | Reactome |
   | Genes | Ensembl |
   | Diseases and phenotypes | MONDO, HPO, ClinVar |

   Every disease gets a multi-level page, qualitative but evidence-linked.

2. **Mechanistic models (depth).** Published, validated models, mechanically translated from CellML into Rust, composed through typed ports with units and time scales.
   - A disease is a set of perturbations at specific mechanisms, each linked to a protein or gene and a source.
   - Organ and body effects emerge; diseases and drugs interact naturally.

3. **Progression ("over years").** Each source is labelled:
   - guideline staging;
   - growth and remodelling models where they exist;
   - published cohort trajectories otherwise.

4. **Visual lenses.** Each level has a view: 3D anatomy, cells, structures, pathway diagrams, clinician charts.
   - A view reads simulated state where a model covers that level; otherwise it shows curated facts and images.
   - A badge always says which, and whether a value is simulated, measured or illustrative.

**Transparency.** A model inspector shows equations (from the CellML maths), parameters (value, unit, source, uncertainty), assumptions, known discrepancies and live validation results. Uncertainty comes from ensembles over parameter ranges.

**Content.** AI-assisted drafting is allowed. Every claim must cite a source that resolves and actually says it. Tours and ladder links are generated from the graph where possible; deep hand-checked tours are kept for key diseases.

**Machine learning** comes after the mechanistic core:
- parameter fitting to a patient-like profile;
- emulators for slow models and for uncertainty ensembles;
- model discovery as research.

It is always checked against the mechanistic model it stands in for.

## Rules (unchanged)

Test first. Every model is translated mechanically and checked against an independent reference solution. Validation against published results and human data. Tolerances fixed before results. Misses documented as known discrepancies, never hidden.

## Milestones: cardiovascular slice first

| # | Milestone | Status |
|---|---|---|
| 0 | Circulation (Smith 2004), heart atlas, tours, scale ladder, hypertension at every level, five drug classes | done |
| 1 | **CellML → Rust compiler**, proven by regenerating Smith 2004 and matching the hand-written model and the Julia reference | done |
| 2 | **Human ventricular cell**: O'Hara–Rudy 2011 (electrical activity and calcium handling), authoritative CellML, validated against the reference solution and published action-potential and calcium-transient figures; CellML from the Chaste project's curated repository, independent reference = the authors' own C++ code (Rudy lab) compiled locally | next |
| 3 | **Contraction**: Land 2017 human myofilament model coupled to the cell (calcium → troponin → force), then to the left ventricle through the one-fibre model (Arts 1991), replacing the time-varying elastance for the LV; validated against human ranges | |
| 4 | **Modules and ports + model inspector**: multi-rate coupling (ms cell, beat, minutes, days), Web Worker simulation, equations/parameters/evidence/uncertainty UI | |
| 5 | **Heart failure as a calcium-handling disease**: published cell-level remodelling applied to the cell model; the protein and organelle views driven by simulated calcium and force | |
| 6 | **Regulation**: baroreflex (Ursino 1998), then kidney, salt and the renin–angiotensin system; drug levers moved to their molecular targets | |
| 7 | **Split into its own open-source repository and site** | |
| 8 | **Breadth**: knowledge backbone and atlas; shared mechanisms (atherosclerosis, kidney/BP, glucose–insulin, inflammation/fibrosis); new diseases (hypertrophic cardiomyopathy from myosin variants, heart attack); progression models; ML fitting | |
