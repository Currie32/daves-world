//! Results reported by the model's authors (Smith et al. 2004, Med Eng Phys
//! 26:131–139, abstract). The paper reports rounded values; every check uses
//! the same pre-set tolerance of ±5% of the reported value. Each comparison
//! uses the steady state (beat 200), after slow volume shifts have settled.

use circulation::smith2004::{Params, Smith2004};
use circulation::CirculationModel;
use circulation::{simulate, BeatSummary};
use units::{Pressure, Resistance};

fn within_5_percent(got: f64, reported: f64) -> bool {
    (got - reported).abs() <= 0.05 * reported
}

fn steady_beat(params: Params) -> BeatSummary {
    let model = Smith2004::new(params);
    let t = model.period();
    simulate(&model, 201.0 * t, 1e-3).unwrap().beat_summary(200.0 * t, 201.0 * t)
}

#[test]
fn baseline_blood_pressure_is_about_120_over_80() {
    let s = steady_beat(Params::published());
    assert!(within_5_percent(s.systolic_mmhg, 120.0), "systolic {}", s.systolic_mmhg);
    assert!(within_5_percent(s.diastolic_mmhg, 80.0), "diastolic {}", s.diastolic_mmhg);
}

#[test]
#[ignore = "known discrepancy: the official model gives 176/144 mmHg at steady state (paper: 165/130); see README"]
fn doubling_systemic_resistance_raises_pressure_to_about_165_over_130() {
    let mut p = Params::published();
    p.r_sys = Resistance::mmhg_s_per_ml(p.r_sys.in_mmhg_s_per_ml() * 2.0);
    let s = steady_beat(p);
    assert!(within_5_percent(s.systolic_mmhg, 165.0), "systolic {}", s.systolic_mmhg);
    assert!(within_5_percent(s.diastolic_mmhg, 130.0), "diastolic {}", s.diastolic_mmhg);
}

#[test]
#[ignore = "known discrepancy: the official model gives a 19% fall in cardiac output (paper: 9%); see README"]
fn raising_thoracic_pressure_from_minus4_to_0_cuts_cardiac_output_about_9_percent() {
    let base = steady_beat(Params::published());
    let mut p = Params::published();
    p.p_th = Pressure::mmhg(0.0);
    let raised = steady_beat(p);
    let drop = 1.0 - raised.cardiac_output_l_min / base.cardiac_output_l_min;
    assert!(within_5_percent(drop * 100.0, 9.0), "cardiac output fell {:.2}%", drop * 100.0);
}
