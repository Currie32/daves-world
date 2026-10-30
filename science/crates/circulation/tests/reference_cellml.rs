//! Cross-check against an independent solution of the official CellML model.
//!
//! `reference/julia/smith2004_cellml.jl` loads the Physiome Model Repository
//! file with CellMLToolkit.jl and solves it (Rodas5P, rtol = atol = 1e-10),
//! writing `reference/data/smith2004_cellml.csv`. The Rust model is written
//! independently from the published equations; agreement here means both the
//! transcription and the solver are right.
//!
//! Tolerance: every state, at every 1 ms sample over 10 beats, within 1e-6 of
//! that state's range over the run. (Set at 1e-4 before the first comparison;
//! observed agreement was ~1e-9, so it was tightened to catch regressions.)

use circulation::smith2004::{Params, Smith2004};
use circulation::simulate;
use std::path::PathBuf;

const STATES: [&str; 10] = ["V_lv", "V_rv", "V_pa", "V_pu", "V_ao", "V_vc", "Q_mt", "Q_av", "Q_tc", "Q_pv"];

fn reference() -> (Vec<f64>, Vec<Vec<f64>>) {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../reference/data/smith2004_cellml.csv");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("missing {}: run `julia reference/julia/smith2004_cellml.jl` from science/", path.display()));
    let mut lines = text.lines();
    let header: Vec<&str> = lines.next().unwrap().split(',').collect();
    assert_eq!(header[1..], STATES, "unexpected CSV columns");
    let mut t = Vec::new();
    let mut rows = Vec::new();
    for line in lines.filter(|l| !l.trim().is_empty()) {
        let v: Vec<f64> = line.split(',').map(|x| x.trim().parse().unwrap()).collect();
        t.push(v[0]);
        rows.push(v[1..].to_vec());
    }
    (t, rows)
}

#[test]
fn matches_the_official_cellml_model_solved_in_julia() {
    let (t_ref, y_ref) = reference();
    let model = Smith2004::new(Params::published());
    let dt = 0.001;
    let trace = simulate(&model, *t_ref.last().unwrap(), dt).unwrap();

    for (k, name) in STATES.iter().enumerate() {
        let col: Vec<f64> = y_ref.iter().map(|r| r[k]).collect();
        let range = col.iter().cloned().fold(f64::NEG_INFINITY, f64::max) - col.iter().cloned().fold(f64::INFINITY, f64::min);
        let tol = 1e-6 * range.max(1.0);
        let mut worst = (0.0, 0.0);
        for (i, t) in t_ref.iter().enumerate() {
            let j = (t / dt).round() as usize;
            assert!((trace.samples[j].t - t).abs() < 1e-9, "time grids differ at {t}");
            let ours = trace.states[j][k];
            // valve flows: the CellML state may be negative while a valve is shut
            // (it is frozen there); compare the raw state in both models
            let diff = (ours - col[i]).abs();
            if diff > worst.0 {
                worst = (diff, *t);
            }
        }
        assert!(worst.0 <= tol, "{name}: max difference {:.3e} at t={:.3} s (tolerance {:.3e})", worst.0, worst.1, tol);
    }
}
