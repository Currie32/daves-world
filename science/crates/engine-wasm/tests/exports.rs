//! The exported API, exercised natively exactly as the web page calls it.

use engine_wasm::*;

fn metadata() -> serde_json::Value {
    let bytes = unsafe { std::slice::from_raw_parts(sim_metadata_ptr(), sim_metadata_len() as usize) };
    serde_json::from_slice(bytes).expect("metadata is valid JSON")
}

#[test]
fn metadata_lists_every_control_and_sample_field() {
    let m = metadata();
    let controls = m["controls"].as_array().unwrap();
    assert_eq!(controls.len(), engine::controls().len());
    for (c, meta) in engine::controls().iter().zip(controls) {
        assert_eq!(meta["key"], c.key);
        assert_eq!(meta["default"], c.default);
        assert!(meta["validation"]["status"] == "not_validated" || meta["validation"]["status"] == "validated");
    }
    let fields = m["sample_fields"].as_array().unwrap();
    assert_eq!(fields.len(), SAMPLE_FIELDS);
    assert_eq!(fields[0], "t");
    assert_eq!(m["beat_fields"].as_array().unwrap().len(), BEAT_FIELDS);
}

#[test]
fn advancing_writes_samples_the_page_can_read() {
    sim_reset();
    let n = sim_advance(0.1) as usize;
    assert_eq!(n, 50, "0.1 s at 2 ms spacing");
    let data = unsafe { std::slice::from_raw_parts(sim_samples_ptr(), n * SAMPLE_FIELDS) };
    let last_t = data[(n - 1) * SAMPLE_FIELDS];
    assert!((last_t - 0.1).abs() < 1e-9);
    assert!((sim_time() - 0.1).abs() < 1e-12);
}

#[test]
fn controls_round_trip_and_report_errors() {
    sim_reset();
    let k = engine::controls().iter().position(|c| c.key == "systemic_resistance").unwrap() as u32;
    assert_eq!(sim_set_control(k, 1.7), 0);
    assert_eq!(sim_control_value(k), 1.7);
    assert_eq!(sim_set_control(k, 99.0), 1, "out of range");
    assert_eq!(sim_set_control(k, f64::NAN), 2, "not finite");
    assert_eq!(sim_set_control(999, 1.0), 3, "unknown control");
}

#[test]
fn last_beat_becomes_available_after_a_full_beat() {
    sim_reset();
    assert_eq!(sim_last_beat(), 0);
    sim_advance(1.0);
    assert_eq!(sim_last_beat(), 1);
    let beat = unsafe { std::slice::from_raw_parts(sim_beat_ptr(), BEAT_FIELDS) };
    assert!(beat[0] > 50.0 && beat[0] < 200.0, "systolic {}", beat[0]);
}
