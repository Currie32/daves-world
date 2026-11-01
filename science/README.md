# Physiology engine

A physics-based, data-validated model of the human body, built from first
principles. The engine is Rust (compiled to WebAssembly for the browser); the
page that drives it lives in `frontend/`. The engine has no UI code, so it can
move to its own site later.

## Rules

1. **Nothing unverified goes in.** Every equation and parameter cites a
   peer-reviewed source (or a curated machine-readable model of one), and every
   DOI is checked against Crossref before it is added.
2. **Test first.** Each behaviour starts as a failing test.
3. **Three layers of tests:**
   - *Physics:* conservation laws, units, solver accuracy on problems with exact
     answers (`crates/solver/tests`, `crates/units/tests`, `*/tests/physics.rs`).
   - *Reference:* agreement with an independent solution of the official model
     file (`reference/julia/`, compared in `*/tests/reference_*.rs`).
   - *Validation:* agreement with published results and measured human data,
     with the source and tolerance written next to each check
     (`*/tests/published_results.rs`, `*/tests/human_data.rs`).
4. **Tolerances are set before results are seen**, and stated in the test.
   A model that misses human data is reported as a known limitation; the
   tolerance is never loosened to make it pass.

## Layout

```
crates/units        physical quantities (mmHg, mL, s) with dimension-checked arithmetic
crates/solver       ODE integrators (RK4, adaptive Dormand–Prince 5(4) with dense output)
crates/circulation  cardiovascular network components + Smith et al. 2004 model
crates/cellml-models  models compiled from CellML files (generated Rust, do not edit)
tools/              CellML -> Rust compiler (`cellml_to_rust.py`, package `cellml/`, tests)
reference/cellml    official model files (Physiome Model Repository)
reference/julia     independent reference solutions (CellMLToolkit.jl + OrdinaryDiffEq.jl)
reference/data      reference trajectories written by the Julia scripts
reference/cardiac-atlas  UK Biobank biventricular atlas export for the 3D heart (see its README)
reference/proteins  PDB structure export for the Proteins view (see its README)
```

## Running

```sh
cargo test --workspace                       # needs the Xcode Command Line Tools on macOS
julia reference/julia/smith2004_cellml.jl    # regenerate reference/data/smith2004_cellml.csv
sh tools/generate_all.sh                     # regenerate crates/cellml-models/src/*.rs from the CellML files
(cd tools && python3 -m unittest discover -s tests)   # compiler tests (Python 3 standard library only)
```

### CellML -> Rust compiler

`tools/cellml_to_rust.py <model.cellml> <module> [--hints <json>] --out crates/cellml-models/src/<module>.rs`
turns a CellML 1.0/1.1 file into a self-contained Rust module whose `Model` implements
`solver::OdeSystem`. Equations are parsed to expression trees (no string matching), connected
variables are merged and named `component__variable`, assignments are ordered topologically
(cycles are errors), and constants become a parameter array (`Model::parameters`, defaults from the
file) so later work can perturb them. Implicit equations (`0 = ...`) that can be solved one scalar
unknown at a time are solved in the generated code by damped Newton, falling back to bisection; the
starting guess and bracket come from `<model>.hints.json` next to the model. A failed solve makes
every derivative NaN (the solver then reports `NonFinite`), never a panic. Unit conversion across
connections, `<import>`, higher-order derivatives and coupled implicit systems are not supported yet
and raise clear errors. Generated files are committed; a Python test fails if one is stale.
`crates/cellml-models/tests/smith2004.rs` proves the compiler on Smith 2004: derivatives equal the
hand-written model's, and the trajectory matches the Julia reference solution.


## Models

| Model | Source | Status |
|---|---|---|
| Closed-loop circulation with ventricular interaction and inertial valves | Smith, Chase, Nokes, Shaw & Wake 2004, *Med Eng Phys* 26:131–139, doi:10.1016/j.medengphy.2003.10.001; CellML: Physiome workspace `smith_chase_nokes_shaw_wake_2004` @ f7b732c | matches the official CellML model to ~1e-9 (Julia, Vern9); 2 known discrepancies with the paper |

The page's engine (`crates/engine`, `base_params()`) runs this model at a resting **60 beats/min** (beat period 1.0 s) instead of the published 80/min (0.75 s); every other parameter is the published value, and activation timing within the beat is unchanged, so the longer beat lengthens diastole. All validation and reference tests above use the published 80/min parameters.

## Validation data

| Quantity | Range | Source |
|---|---|---|
| LV end-diastolic volume | men 62–150 mL, women 46–106 mL | Lang et al. 2015, *Eur Heart J Cardiovasc Imaging* 16:233–271, doi:10.1093/ehjci/jev014, Table 2 |
| LV end-systolic volume | men 21–61 mL, women 14–42 mL | same |
| LV ejection fraction | men 52–72 %, women 54–74 % | same |

## Known discrepancies

Tests marked `#[ignore = "known discrepancy …"]` encode a published claim the
model does not reproduce. They stay in the suite (`cargo test -- --ignored`);
their tolerances are not changed.

| Check | Published (Smith et al. 2004 abstract) | Official CellML parameters (steady state) |
|---|---|---|
| Doubling systemic resistance | 120/80 → 165/130 mmHg | 116.5/79.0 → 176.4/143.7 mmHg |
| Thoracic pressure −4 → 0 mmHg | cardiac output −9% | −19% |

**Investigation (2026-10-30).** The Rust model matches the official CellML model
to ~1e-9, so the gap is between the authors' code and the abstract. The first
author's thesis (`reference/papers/`, Smith 2004) applies thoracic pressure to
the same compartments (Eqs 2.14, 2.19–2.20) but gives two other parameter sets.
Neither reproduces the abstract either (`cargo run --release -p circulation
--example thesis_params`):

| Parameter set | Baseline | 2 × R_sys | P_th → 0 |
|---|---|---|---|
| CellML (authors' MATLAB) | 116.5/79.0 | 176/144 | −19% |
| Thesis Tables 5.1–5.3 | 84/58 (EF 26%) | 102/84 | −4% |
| Thesis Table 7.2 (optimised) | 124/81 | 185/148 | −13% |

The thesis is also internally inconsistent: Table 7.3's "before optimisation"
outputs (mean aortic pressure 119 mmHg) do not follow from its Table 5.1
parameters. Conclusion: the two abstract figures cannot be independently
reproduced, so they are not used as validation targets. Responses to
interventions should instead be validated against independent experimental
measurements.
