//! The CellML -> Rust compiler, proven on the Smith et al. 2004 model.
//!
//! 1. the generated derivatives equal the hand-written model's;
//! 2. the generated trajectory matches the official model solved independently in Julia;
//! 3. defaults equal the values in the CellML file;
//! 4. the parameter array is live (changing it changes the dynamics).
//!
//! Tolerances are fixed here, before results were seen: derivatives 1e-9 relative to
//! max(1, |value|); septum volume 1e-9; trajectory 1e-6 of each state's range (as in
//! `circulation/tests/reference_cellml.rs`).

use circulation::smith2004::{Params, Smith2004};
use circulation::{ATOL, RTOL};
use cellml_models::smith2004::{self as gen, Model};
use solver::{Dopri5, OdeSystem};
use std::path::PathBuf;

/// Generated state name -> index in the hand-written model's state vector.
const MAPPING: [(&str, usize); 10] = [
    ("left_ventricle__V_lv", circulation::smith2004::LV),
    ("right_ventricle__V_rv", circulation::smith2004::RV),
    ("pulmonary_artery__V_pa", circulation::smith2004::PA),
    ("pulmonary_vein__V_pu", circulation::smith2004::PU),
    ("aorta__V_ao", circulation::smith2004::AO),
    ("vena_cava__V_vc", circulation::smith2004::VC),
    ("flow__Q_mt", circulation::smith2004::Q_MT),
    ("flow__Q_av", circulation::smith2004::Q_AV),
    ("flow__Q_tc", circulation::smith2004::Q_TC),
    ("flow__Q_pv", circulation::smith2004::Q_PV),
];

fn state_index(name: &str) -> usize {
    gen::STATE_NAMES.iter().position(|n| *n == name).unwrap_or_else(|| panic!("no state {name}"))
}

fn algebraic_index(name: &str) -> usize {
    gen::ALGEBRAIC_NAMES.iter().position(|n| *n == name).unwrap_or_else(|| panic!("no algebraic variable {name}"))
}

/// splitmix64, so the test needs no dependency and is reproducible.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^= z >> 31;
        (z >> 11) as f64 / (1u64 << 53) as f64
    }
    fn uniform(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next()
    }
}

#[test]
fn derivatives_equal_the_hand_written_model() {
    let hand = Smith2004::new(Params::published());
    let generated = Model::new();
    let septum = algebraic_index("septum__V_spt");
    let mut rng = Rng(20261101);
    let mut worst_rhs = (0.0_f64, 0usize);
    let mut worst_spt = 0.0_f64;
    for _ in 0..1000 {
        // plausible volumes (mL) and valve flows (mL/s)
        let mut y_hand = [0.0; 10];
        let ranges = [(20.0, 200.0), (20.0, 200.0), (10.0, 100.0), (200.0, 1000.0), (50.0, 250.0), (100.0, 600.0)];
        for (i, (lo, hi)) in ranges.iter().enumerate() {
            y_hand[i] = rng.uniform(*lo, *hi);
        }
        for v in y_hand.iter_mut().skip(6) {
            *v = rng.uniform(-100.0, 500.0);
        }
        let t = rng.uniform(0.0, 0.75);

        let mut y_gen = [0.0; 10];
        for (name, hi) in MAPPING {
            y_gen[state_index(name)] = y_hand[hi];
        }
        let mut d_hand = [0.0; 10];
        hand.rhs(t, &y_hand, &mut d_hand);
        let mut d_gen = [0.0; 10];
        generated.rhs(t, &y_gen, &mut d_gen);
        for (name, hi) in MAPPING {
            let (a, b) = (d_gen[state_index(name)], d_hand[hi]);
            let err = (a - b).abs() / b.abs().max(1.0);
            if err > worst_rhs.0 {
                worst_rhs = (err, hi);
            }
            assert!(err <= 1e-9, "{name}: generated {a} vs hand-written {b} (relative error {err:.3e}) at t={t}, y={y_hand:?}");
        }

        let mut alg = [0.0; gen::ALGEBRAIC_NAMES.len()];
        generated.compute(t, &y_gen, &mut alg);
        let spt_hand = hand.pressures(t, &y_hand).v_spt;
        let diff = (alg[septum] - spt_hand).abs();
        worst_spt = worst_spt.max(diff);
        assert!(diff <= 1e-9, "septum volume: generated {} vs hand-written {spt_hand}", alg[septum]);
    }
    println!("largest relative derivative difference: {:.3e} (state {}); largest septum volume difference: {:.3e}", worst_rhs.0, worst_rhs.1, worst_spt);
}

fn reference() -> (Vec<String>, Vec<f64>, Vec<Vec<f64>>) {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../reference/data/smith2004_cellml.csv");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|_| panic!("missing {}: run `julia reference/julia/smith2004_cellml.jl` from science/", path.display()));
    let mut lines = text.lines();
    let header: Vec<String> = lines.next().unwrap().split(',').map(|s| s.to_string()).collect();
    let mut t = Vec::new();
    let mut rows = Vec::new();
    for line in lines.filter(|l| !l.trim().is_empty()) {
        let v: Vec<f64> = line.split(',').map(|x| x.trim().parse().unwrap()).collect();
        t.push(v[0]);
        rows.push(v[1..].to_vec());
    }
    (header[1..].to_vec(), t, rows)
}

#[test]
fn trajectory_matches_the_official_model_solved_in_julia() {
    let (columns, t_ref, y_ref) = reference();
    // CSV column (Julia reference, official variable names) -> generated state name
    let csv_to_generated = [
        ("V_lv", "left_ventricle__V_lv"),
        ("V_rv", "right_ventricle__V_rv"),
        ("V_pa", "pulmonary_artery__V_pa"),
        ("V_pu", "pulmonary_vein__V_pu"),
        ("V_ao", "aorta__V_ao"),
        ("V_vc", "vena_cava__V_vc"),
        ("Q_mt", "flow__Q_mt"),
        ("Q_av", "flow__Q_av"),
        ("Q_tc", "flow__Q_tc"),
        ("Q_pv", "flow__Q_pv"),
    ];
    let model = Model::new();
    // same method as circulation::simulate: Dopri5 at RTOL/ATOL, step capped at 5 ms, 1 ms samples
    let dt = 0.001;
    let n = (t_ref.last().unwrap() / dt).round() as usize;
    let times: Vec<f64> = (0..=n).map(|i| i as f64 * dt).collect();
    let solver = Dopri5::new(RTOL, ATOL).with_max_step(dt.max(1e-3) * 5.0);
    let states = solver.sample(&model, 0.0, &gen::initial_state(), &times).unwrap();

    let mut overall = 0.0_f64;
    for (csv, name) in csv_to_generated {
        let c = columns.iter().position(|x| x == csv).unwrap_or_else(|| panic!("CSV has no column {csv}"));
        let k = state_index(name);
        let col: Vec<f64> = y_ref.iter().map(|r| r[c]).collect();
        let range = col.iter().cloned().fold(f64::NEG_INFINITY, f64::max) - col.iter().cloned().fold(f64::INFINITY, f64::min);
        let tol = 1e-6 * range.max(1.0);
        let mut worst = (0.0, 0.0);
        for (i, t) in t_ref.iter().enumerate() {
            let j = (t / dt).round() as usize;
            assert!((times[j] - t).abs() < 1e-9, "time grids differ at {t}");
            let diff = (states[j][k] - col[i]).abs();
            if diff > worst.0 {
                worst = (diff, *t);
            }
        }
        overall = overall.max(worst.0 / tol);
        println!("{name}: max difference {:.3e} at t={:.3} s (tolerance {:.3e})", worst.0, worst.1, tol);
        assert!(worst.0 <= tol, "{name}: max difference {:.3e} at t={:.3} s (tolerance {:.3e})", worst.0, worst.1, tol);
    }
    println!("worst difference as a fraction of tolerance: {overall:.3e}");
}

#[test]
fn defaults_equal_the_cellml_file() {
    // literals read from reference/cellml/smith_chase_nokes_shaw_wake_2004.cellml
    let model = Model::new();
    let p = |name: &str| model.parameters[Model::parameter_index(name).unwrap_or_else(|| panic!("no parameter {name}"))];
    assert_eq!(p("lvf_calculator__E_es_lvf"), 2.8798);
    assert_eq!(p("heart_parameters__R_sys"), 1.0889);
    assert_eq!(p("heart_parameters__L_mt"), 7.6968e-5);
    assert_eq!(p("heart_parameters__P_th"), -4.0);
    assert_eq!(p("driver_function__period"), 0.75);
    assert_eq!(p("septum__lambda_spt"), 0.435);
    assert_eq!(gen::DEFAULT_PARAMETERS.len(), gen::PARAMETER_NAMES.len());
    let y0 = gen::initial_state();
    assert_eq!(y0[state_index("left_ventricle__V_lv")], 94.6812);
    assert_eq!(y0[state_index("pulmonary_vein__V_pu")], 808.4579);
    assert_eq!(y0[state_index("flow__Q_mt")], 245.5813);
    assert_eq!(y0[state_index("flow__Q_tc")], 190.0661);
    assert_eq!(y0[state_index("flow__Q_av")], 0.0);
    assert!(Model::parameter_index("no_such_parameter").is_none());
}

/// Mean aortic pressure over the last two beats of a run to 9.75 s (13 beats).
/// The official model's beat cycling covers only 14 beats (10.5 s): after that its piecewise
/// time-within-beat has no branch and the model is undefined (NaN).
fn mean_aortic_pressure(model: &Model) -> f64 {
    let dt = 0.005;
    let times: Vec<f64> = (0..=1950).map(|i| i as f64 * dt).collect();
    let solver = Dopri5::new(RTOL, ATOL).with_max_step(0.005);
    let states = solver.sample(model, 0.0, &gen::initial_state(), &times).unwrap();
    let ao = algebraic_index("aorta__P_ao");
    let (mut sum, mut count) = (0.0, 0);
    for (t, y) in times.iter().zip(&states) {
        if *t >= 8.25 - 1e-9 {
            let mut alg = [0.0; gen::ALGEBRAIC_NAMES.len()];
            model.compute(*t, y, &mut alg);
            sum += alg[ao];
            count += 1;
        }
    }
    sum / count as f64
}

#[test]
fn perturbing_a_parameter_changes_the_dynamics() {
    let baseline = Model::new();
    let base = mean_aortic_pressure(&baseline);
    let mut stiff = Model::new();
    let i = Model::parameter_index("heart_parameters__R_sys").unwrap();
    stiff.parameters[i] *= 2.0;
    let doubled = mean_aortic_pressure(&stiff);
    println!("mean aortic pressure: {base:.2} mmHg -> {doubled:.2} mmHg with doubled systemic resistance");
    assert!(doubled > base + 10.0, "doubling R_sys should raise mean aortic pressure: {base} -> {doubled}");
}

#[test]
fn a_failed_solve_reports_non_finite_instead_of_panicking() {
    // a NaN in the state makes the implicit septum equation unsolvable
    let model = Model::new();
    let mut y = gen::initial_state();
    y[state_index("left_ventricle__V_lv")] = f64::NAN;
    let mut dy = [0.0; 10];
    model.rhs(0.1, &y, &mut dy);
    assert!(dy.iter().all(|v| v.is_nan()));
}
