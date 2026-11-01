//! The interactive simulator that the web page drives.

use circulation::smith2004::{Params, Smith2004};
use circulation::{simulate, CirculationModel};
use engine::{base_params, ControlId, Simulator, Validation, SAMPLE_DT};

#[test]
fn advancing_in_frame_sized_chunks_matches_one_continuous_run() {
    // The page advances the model once per animation frame; that must not
    // change the answer.
    let mut sim = Simulator::new();
    for _ in 0..180 {
        sim.advance(1.0 / 60.0).unwrap();
    }
    let model = Smith2004::new(base_params());
    let reference = simulate(&model, 3.0, 1e-3).unwrap();
    let ours = sim.state();
    let theirs = &reference.states.last().unwrap();
    for (k, (a, b)) in ours.iter().zip(theirs.iter()).enumerate() {
        assert!((a - b).abs() <= 1e-6 * b.abs().max(1.0), "state {k}: {a} vs {b}");
    }
    assert!((sim.time() - 3.0).abs() < 1e-12);
}

#[test]
fn advance_returns_samples_on_a_fixed_grid() {
    let mut sim = Simulator::new();
    let first = sim.advance(0.05).unwrap();
    let second = sim.advance(0.031).unwrap();
    let times: Vec<f64> = first.iter().chain(&second).map(|s| s.t).collect();
    for w in times.windows(2) {
        assert!((w[1] - w[0] - SAMPLE_DT).abs() < 1e-9, "uneven spacing {:?}", w);
    }
    assert!(times[0] > 0.0 && *times.last().unwrap() <= 0.081 + 1e-12);
}

#[test]
fn controls_validate_their_range() {
    let mut sim = Simulator::new();
    let c = engine::control(ControlId::SystemicResistance);
    assert!(sim.set_control(ControlId::SystemicResistance, c.max + 1.0).is_err());
    assert!(sim.set_control(ControlId::SystemicResistance, c.min - 1.0).is_err());
    assert!(sim.set_control(ControlId::SystemicResistance, f64::NAN).is_err());
    sim.set_control(ControlId::SystemicResistance, 1.5).unwrap();
    assert_eq!(sim.control_value(ControlId::SystemicResistance), 1.5);
}

#[test]
fn changing_a_condition_mid_run_reaches_the_same_steady_state_as_starting_with_it() {
    let mut sim = Simulator::new();
    sim.advance(5.0).unwrap();
    sim.set_control(ControlId::SystemicResistance, 2.0).unwrap();
    sim.advance(150.0).unwrap();
    let live = sim.last_beat().unwrap();

    let mut p = base_params();
    p.r_sys = units::Resistance::mmhg_s_per_ml(p.r_sys.in_mmhg_s_per_ml() * 2.0);
    let model = Smith2004::new(p);
    let t = model.period();
    let fresh = simulate(&model, 201.0 * t, 1e-3).unwrap().beat_summary(200.0 * t, 201.0 * t);
    assert!((live.systolic_mmhg - fresh.systolic_mmhg).abs() < 0.5, "{} vs {}", live.systolic_mmhg, fresh.systolic_mmhg);
    assert!((live.diastolic_mmhg - fresh.diastolic_mmhg).abs() < 0.5, "{} vs {}", live.diastolic_mmhg, fresh.diastolic_mmhg);
}

#[test]
fn blood_volume_control_adds_or_removes_exactly_that_volume() {
    let mut sim = Simulator::new();
    sim.advance(1.0).unwrap();
    let before: f64 = sim.state()[..6].iter().sum();
    sim.set_control(ControlId::BloodVolumeChange, -300.0).unwrap();
    let after: f64 = sim.state()[..6].iter().sum();
    assert!((before - after - 300.0).abs() < 1e-9, "removed {}", before - after);
    sim.set_control(ControlId::BloodVolumeChange, 100.0).unwrap();
    let again: f64 = sim.state()[..6].iter().sum();
    assert!((again - before - 100.0).abs() < 1e-9);
}

#[test]
fn last_beat_matches_the_trace_summary_of_the_same_beat() {
    let mut sim = Simulator::new();
    assert!(sim.last_beat().is_none(), "no complete beat yet");
    sim.advance(3.0).unwrap();
    let live = sim.last_beat().unwrap();
    let model = Smith2004::new(base_params());
    let t = model.period();
    // 3.0 s = 3 full beats at 60/min; the last complete beat is [2.0, 3.0]
    let reference = simulate(&model, 3.0, SAMPLE_DT).unwrap().beat_summary(2.0 * t, 3.0 * t);
    assert!((live.systolic_mmhg - reference.systolic_mmhg).abs() < 1e-3);
    assert!((live.lv_edv_ml - reference.lv_edv_ml).abs() < 1e-3);
    assert!((live.cardiac_output_l_min - reference.cardiac_output_l_min).abs() < 1e-3);
}

#[test]
fn fast_forwarding_a_minute_in_one_call_conserves_volume() {
    let mut sim = Simulator::new();
    let v0: f64 = sim.state()[..6].iter().sum();
    sim.advance(60.0).unwrap();
    let v1: f64 = sim.state()[..6].iter().sum();
    assert!((v1 - v0).abs() < 1e-6);
}

#[test]
fn reset_restores_the_initial_state_and_defaults() {
    let mut sim = Simulator::new();
    sim.set_control(ControlId::LvContractility, 0.5).unwrap();
    sim.advance(2.0).unwrap();
    sim.reset();
    assert_eq!(sim.time(), 0.0);
    assert_eq!(sim.state(), Params::published_initial_state().to_vec());
    for c in engine::controls() {
        assert_eq!(sim.control_value(c.id), c.default);
    }
}

#[test]
fn every_control_states_its_source_and_validation_status() {
    for c in engine::controls() {
        assert!(!c.label.is_empty() && !c.unit.is_empty() && !c.source.is_empty(), "{:?}", c.id);
        assert!(c.min <= c.default && c.default <= c.max, "{:?} default outside range", c.id);
        match &c.validation {
            Validation::NotValidated { reason } => assert!(!reason.is_empty()),
            Validation::Validated { tests } => assert!(!tests.is_empty(), "{:?} claims validation without tests", c.id),
        }
    }
}

#[test]
fn steps_below_floating_point_resolution_are_carried_not_errors() {
    // Two animation frames can have (almost) the same timestamp; a 1e-14 s step
    // at t = 75 s is below what f64 can resolve and must not fail.
    let mut sim = Simulator::new();
    sim.advance(75.0).unwrap();
    for _ in 0..1000 {
        assert!(sim.advance(1e-14).unwrap().is_empty());
    }
    // the carried time is not lost
    let before = sim.time();
    sim.advance(0.01).unwrap();
    assert!((sim.time() - (before + 0.01 + 1000.0 * 1e-14)).abs() < 1e-9);
}

#[test]
fn every_control_runs_across_its_whole_range() {
    // Move each control (alone) to points across its range, the way a user
    // drags a slider, and keep simulating in frame-sized steps.
    for c in engine::controls() {
        for k in 0..=4 {
            let value = c.min + (c.max - c.min) * k as f64 / 4.0;
            let mut sim = Simulator::new();
            sim.advance(75.0).unwrap();
            sim.set_control(c.id, value).unwrap();
            for _ in 0..200 {
                if let Err(e) = sim.advance(0.1) {
                    panic!("{} = {value}: {e}", c.key);
                }
            }
        }
    }
}

#[test]
fn the_page_model_beats_at_60_per_minute() {
    // The published model beats at 80/min (period 0.75 s); the engine runs it
    // at a resting 60/min (period 1.0 s), within the 60–100 normal adult range
    // (OpenStax A&P 2e §19.4). Only the beat period changes.
    let mut sim = Simulator::new();
    assert_eq!(sim.period(), 1.0);
    sim.advance(10.0).unwrap();
    let beat = sim.last_beat().unwrap();
    assert!((beat.heart_rate_bpm - 60.0).abs() < 1e-9, "heart rate {}", beat.heart_rate_bpm);
}

#[test]
fn stiff_aorta_widens_pulse_pressure() {
    let mut healthy = Simulator::new();
    healthy.advance(100.0).unwrap();
    let h = healthy.last_beat().unwrap();

    let mut stiff = Simulator::new();
    stiff.set_control(ControlId::AorticStiffness, 3.0).unwrap();
    stiff.advance(100.0).unwrap();
    let s = stiff.last_beat().unwrap();

    assert!(s.systolic_mmhg > h.systolic_mmhg, "systolic {} vs {}", s.systolic_mmhg, h.systolic_mmhg);
    assert!(s.diastolic_mmhg < h.diastolic_mmhg, "diastolic {} vs {}", s.diastolic_mmhg, h.diastolic_mmhg);
}

#[test]
fn heart_rate_control_changes_the_beat_length() {
    let mut sim = Simulator::new();
    sim.set_control(ControlId::HeartRate, 75.0).unwrap();
    sim.advance(30.0).unwrap();
    let b = sim.last_beat().unwrap();
    assert!((b.heart_rate_bpm - 75.0).abs() < 1e-6, "rate {}", b.heart_rate_bpm);
    let co = b.heart_rate_bpm * b.stroke_volume_ml / 1000.0;
    // CO is the sampled mean aortic flow, SV the LV volume swing; they differ by
    // ~1e-4 L/min (2 ms sampling, valve closing flow), at 60/min too.
    assert!((b.cardiac_output_l_min - co).abs() < 1e-3, "{} vs {}", b.cardiac_output_l_min, co);
}

#[test]
fn faster_heart_fills_less_but_pumps_more_per_minute() {
    let mut sim = Simulator::new();
    sim.advance(100.0).unwrap();
    let slow = sim.last_beat().unwrap();
    sim.set_control(ControlId::HeartRate, 75.0).unwrap();
    sim.advance(100.0).unwrap();
    let fast = sim.last_beat().unwrap();
    assert!(fast.stroke_volume_ml < slow.stroke_volume_ml, "SV {} vs {}", fast.stroke_volume_ml, slow.stroke_volume_ml);
    assert!(fast.cardiac_output_l_min > slow.cardiac_output_l_min, "CO {} vs {}", fast.cardiac_output_l_min, slow.cardiac_output_l_min);
}

#[test]
fn rate_change_waits_for_the_next_beat() {
    let mut a = Simulator::new();
    let mut b = Simulator::new();
    a.advance(5.3).unwrap();
    b.advance(5.3).unwrap();
    b.set_control(ControlId::HeartRate, 80.0).unwrap();
    let sa = a.advance(0.7).unwrap();
    let sb = b.advance(0.7).unwrap();
    assert_eq!(sa.len(), sb.len());
    for (x, y) in sa.iter().zip(&sb) {
        assert!((x.t - y.t).abs() < 1e-12 && (x.activation - y.activation).abs() < 1e-12, "t {}", x.t);
    }
    // the rest of that beat is unchanged, then the next beat is 0.75 s long
    assert!((b.last_beat().unwrap().heart_rate_bpm - 60.0).abs() < 1e-6);
    b.advance(0.75).unwrap();
    assert!((b.last_beat().unwrap().heart_rate_bpm - 80.0).abs() < 1e-6);
    assert!((b.period() - 0.75).abs() < 1e-12);
}

#[test]
fn activation_has_ended_by_the_published_beat_length() {
    // The published activation is a Gaussian centred at C = 0.375 s, so it is
    // NOT negligible at 0.4 s (e = 0.95); it has ended (< 1e-3) only by 0.75 s,
    // the published beat length. Beats shorter than that (above 80/min) cut the
    // contraction off at the start of the next beat.
    let model = Smith2004::new(Params::published());
    assert!(model.activation(0.75 - 1e-9) < 1e-3, "e(0.75 s) = {}", model.activation(0.75 - 1e-9));
    assert!(model.activation(0.4) > 0.9);
}

#[test]
fn heart_rate_cannot_exceed_the_published_rate() {
    let mut sim = Simulator::new();
    assert!(matches!(sim.set_control(ControlId::HeartRate, 81.0), Err(engine::ControlError::OutOfRange { .. })));
    sim.set_control(ControlId::HeartRate, 80.0).unwrap();
}
