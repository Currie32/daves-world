//! Physical laws the circulation model must obey regardless of parameters.

use circulation::smith2004::{Params, Smith2004};
use circulation::CirculationModel;
use circulation::simulate;

const BEATS: f64 = 10.0;

fn baseline() -> (Smith2004, circulation::Trace) {
    let model = Smith2004::new(Params::published());
    let trace = simulate(&model, BEATS * model.period(), 1e-3).expect("simulation runs");
    (model, trace)
}

#[test]
fn blood_volume_is_conserved() {
    // Blood only moves between compartments: total stressed volume is constant.
    let (_, trace) = baseline();
    let v0 = trace.samples[0].total_volume_ml;
    for s in &trace.samples {
        let drift = (s.total_volume_ml - v0).abs();
        assert!(drift < 1e-6, "volume drifted by {drift} mL at t={}", s.t);
    }
}

#[test]
fn closed_valves_pass_no_backward_flow() {
    // Valves are "open on pressure, close on flow": net flow through each valve
    // into the next chamber is never negative.
    let (_, trace) = baseline();
    for s in &trace.samples {
        for (name, q) in [("mitral", s.q_mt), ("aortic", s.q_av), ("tricuspid", s.q_tc), ("pulmonary", s.q_pv)] {
            assert!(q >= 0.0, "{name} valve flow {q} < 0 at t={}", s.t);
        }
    }
}

#[test]
fn septum_is_in_pressure_equilibrium() {
    // The septum's position satisfies its algebraic force balance at every sample.
    let (_, trace) = baseline();
    for s in &trace.samples {
        assert!(s.septum_residual_mmhg.abs() < 1e-8, "septum residual {} at t={}", s.septum_residual_mmhg, s.t);
    }
}

#[test]
fn ventricles_relax_to_their_passive_curve_in_diastole() {
    // Free-wall pressure is e(t)·(active curve) + (1 − e(t))·(passive curve).
    // The Gaussian activation never reaches exactly zero (its minimum is
    // exp(−B·C²) ≈ 1.3e-5), so between beats the pressure must sit on the
    // passive exponential P0·(exp(λ·V) − 1) to within that residual activation.
    let (model, trace) = baseline();
    let p = &model.params;
    let s = trace
        .samples
        .iter()
        .min_by(|a, b| a.activation.partial_cmp(&b.activation).unwrap())
        .unwrap();
    let v = s.v_lv - s.v_spt;
    let passive = p.p0_lvf.in_mmhg() * ((p.lambda_lvf * v).exp() - 1.0);
    let active = p.e_es_lvf.in_mmhg_per_ml() * v;
    let bound = s.activation * (active - passive).abs() + 1e-12;
    assert!(s.activation < 2e-5, "activation minimum {}", s.activation);
    assert!((s.p_lvf - passive).abs() <= bound, "{} vs passive {} (bound {bound})", s.p_lvf, passive);
}

#[test]
fn settles_into_a_periodic_heartbeat() {
    // A stable model repeats itself beat to beat once transients die out.
    // Blood redistributes slowly into the large venous compartments (the vena
    // cava's compliance × systemic resistance is minutes), so check after
    // 200 beats.
    let model = Smith2004::new(Params::published());
    let t = model.period();
    let trace = simulate(&model, 202.0 * t, 1e-3).unwrap();
    let a = trace.at(200.0 * t);
    let b = trace.at(201.0 * t);
    for (name, x, y) in [("V_lv", a.v_lv, b.v_lv), ("V_ao", a.v_ao, b.v_ao), ("V_pu", a.v_pu, b.v_pu)] {
        assert!((x - y).abs() < 0.05, "{name} changed {x} → {y} mL between beats");
    }
}
