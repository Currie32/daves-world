//! Physical quantities used by the cardiovascular model. Arithmetic between
//! quantities must produce the right dimension (checked by the compiler);
//! these tests check the values and the SI conversions.

use units::*;

#[test]
fn elastance_times_volume_is_pressure() {
    let p: Pressure = Elastance::mmhg_per_ml(2.0) * Volume::ml(30.0);
    assert_eq!(p.in_mmhg(), 60.0);
}

#[test]
fn pressure_over_resistance_is_flow() {
    let q: Flow = Pressure::mmhg(10.0) / Resistance::mmhg_s_per_ml(0.5);
    assert_eq!(q.in_ml_per_s(), 20.0);
}

#[test]
fn flow_times_time_is_volume() {
    let v: Volume = Flow::ml_per_s(70.0) * Time::s(0.5);
    assert_eq!(v.in_ml(), 35.0);
}

#[test]
fn pressure_over_inertance_is_flow_rate() {
    let dq: FlowRate = Pressure::mmhg(1.0) / Inertance::mmhg_s2_per_ml(0.25);
    assert_eq!(dq.in_ml_per_s2(), 4.0);
}

#[test]
fn flow_times_resistance_is_pressure() {
    let p: Pressure = Flow::ml_per_s(100.0) * Resistance::mmhg_s_per_ml(1.0);
    assert_eq!(p.in_mmhg(), 100.0);
}

#[test]
fn quantities_add_and_subtract_within_a_dimension() {
    let p = Pressure::mmhg(120.0) - Pressure::mmhg(80.0) + Pressure::mmhg(5.0);
    assert_eq!(p.in_mmhg(), 45.0);
    assert_eq!((-Pressure::mmhg(3.0)).in_mmhg(), -3.0);
}

#[test]
fn mmhg_converts_to_pascal_by_the_conventional_definition() {
    // Conventional millimetre of mercury: 13 595.1 kg/m³ × 9.806 65 m/s² × 1 mm
    // = 133.322 387 415 Pa (NIST SP 811, App. B.8: 1 mmHg = 1.333 224 E+02 Pa).
    assert!((Pressure::mmhg(1.0).in_pascal() - 133.322387415).abs() < 1e-12);
    assert!((Pressure::from_pascal(133.322387415).in_mmhg() - 1.0).abs() < 1e-12);
}

#[test]
fn flow_converts_to_litres_per_minute() {
    assert!((Flow::ml_per_s(100.0).in_l_per_min() - 6.0).abs() < 1e-12);
}

#[test]
fn heart_rate_converts_to_period() {
    assert!((Frequency::per_min(80.0).period().in_s() - 0.75).abs() < 1e-12);
}
