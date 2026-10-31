//! WebAssembly exports for the simulator.
//!
//! A plain C ABI (no binding generators): numbers in and out, bulk data via
//! pointers into the module's memory, and one JSON document describing the
//! controls and output fields. The page reads samples as a Float64Array view
//! over `sim_samples_ptr()`.

use circulation::{BeatSummary, Sample};
use engine::{controls, ControlError, Simulator, Validation};
use std::cell::RefCell;
use std::sync::OnceLock;

/// Values per sample written by `sim_advance`, in `SAMPLE_FIELD_NAMES` order.
pub const SAMPLE_FIELDS: usize = 22;
pub const SAMPLE_FIELD_NAMES: [&str; SAMPLE_FIELDS] = [
    "t", "activation", "v_lv", "v_rv", "v_pa", "v_pu", "v_ao", "v_vc", "v_spt", "p_lv", "p_rv", "p_pa", "p_pu", "p_ao", "p_vc", "p_peri",
    "q_mt", "q_av", "q_tc", "q_pv", "q_sys", "q_pul",
];
/// Values in the beat summary, in `BEAT_FIELD_NAMES` order.
pub const BEAT_FIELDS: usize = 9;
pub const BEAT_FIELD_NAMES: [&str; BEAT_FIELDS] = [
    "systolic_mmhg", "diastolic_mmhg", "mean_arterial_mmhg", "lv_edv_ml", "lv_esv_ml", "stroke_volume_ml", "lv_ef_percent",
    "cardiac_output_l_min", "heart_rate_bpm",
];

struct State {
    sim: Simulator,
    samples: Vec<f64>,
    beat: [f64; BEAT_FIELDS],
    /// Last solver failure: 0 none, 1 non-finite state, 2 step too small, 3 too many steps.
    error: (i32, f64),
}

thread_local! {
    static STATE: RefCell<State> = RefCell::new(State { sim: Simulator::new(), samples: Vec::new(), beat: [0.0; BEAT_FIELDS], error: (0, 0.0) });
}

fn sample_row(s: &Sample) -> [f64; SAMPLE_FIELDS] {
    [
        s.t, s.activation, s.v_lv, s.v_rv, s.v_pa, s.v_pu, s.v_ao, s.v_vc, s.v_spt, s.p_lv, s.p_rv, s.p_pa, s.p_pu, s.p_ao, s.p_vc, s.p_peri,
        s.q_mt, s.q_av, s.q_tc, s.q_pv, s.q_sys, s.q_pul,
    ]
}

fn beat_row(b: &BeatSummary) -> [f64; BEAT_FIELDS] {
    [
        b.systolic_mmhg, b.diastolic_mmhg, b.mean_arterial_mmhg, b.lv_edv_ml, b.lv_esv_ml, b.stroke_volume_ml, b.lv_ef_percent,
        b.cardiac_output_l_min, b.heart_rate_bpm,
    ]
}

#[no_mangle]
pub extern "C" fn sim_reset() {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        s.sim.reset();
        s.samples.clear();
    });
}

/// Advance by `seconds`; returns the number of samples written (see
/// `sim_samples_ptr`), or u32::MAX if the solver failed.
#[no_mangle]
pub extern "C" fn sim_advance(seconds: f64) -> u32 {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        match s.sim.advance(seconds) {
            Ok(samples) => {
                s.samples.clear();
                for smp in &samples {
                    s.samples.extend_from_slice(&sample_row(smp));
                }
                samples.len() as u32
            }
            Err(e) => {
                s.error = match e {
                    solver::SolverError::NonFinite { t } => (1, t),
                    solver::SolverError::StepTooSmall { t } => (2, t),
                    solver::SolverError::TooManySteps { t } => (3, t),
                };
                u32::MAX
            }
        }
    })
}

/// Kind of the last solver failure (0 none, 1 non-finite, 2 step too small, 3 too many steps).
#[no_mangle]
pub extern "C" fn sim_error_kind() -> i32 {
    STATE.with(|s| s.borrow().error.0)
}

/// Simulated time at which the last solver failure happened.
#[no_mangle]
pub extern "C" fn sim_error_time() -> f64 {
    STATE.with(|s| s.borrow().error.1)
}

#[no_mangle]
pub extern "C" fn sim_samples_ptr() -> *const f64 {
    STATE.with(|s| s.borrow().samples.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_time() -> f64 {
    STATE.with(|s| s.borrow().sim.time())
}

/// 0 = ok, 1 = out of range, 2 = not finite, 3 = unknown control index.
#[no_mangle]
pub extern "C" fn sim_set_control(index: u32, value: f64) -> i32 {
    let Some(c) = controls().get(index as usize) else { return 3 };
    STATE.with(|s| match s.borrow_mut().sim.set_control(c.id, value) {
        Ok(()) => 0,
        Err(ControlError::OutOfRange { .. }) => 1,
        Err(ControlError::NotFinite) => 2,
    })
}

#[no_mangle]
pub extern "C" fn sim_control_value(index: u32) -> f64 {
    match controls().get(index as usize) {
        Some(c) => STATE.with(|s| s.borrow().sim.control_value(c.id)),
        None => f64::NAN,
    }
}

/// Writes the last complete beat to `sim_beat_ptr()`; returns 1 if one exists.
#[no_mangle]
pub extern "C" fn sim_last_beat() -> i32 {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        match s.sim.last_beat() {
            Some(b) => {
                s.beat = beat_row(&b);
                1
            }
            None => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn sim_beat_ptr() -> *const f64 {
    STATE.with(|s| s.borrow().beat.as_ptr())
}

static METADATA: OnceLock<String> = OnceLock::new();

fn metadata() -> &'static str {
    METADATA.get_or_init(|| {
        let mut out = String::from("{\"controls\":[");
        for (i, c) in controls().iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            let validation = match &c.validation {
                Validation::Validated { tests } => {
                    format!("{{\"status\":\"validated\",\"tests\":[{}]}}", tests.iter().map(|t| json_str(t)).collect::<Vec<_>>().join(","))
                }
                Validation::NotValidated { reason } => format!("{{\"status\":\"not_validated\",\"reason\":{}}}", json_str(reason)),
            };
            out.push_str(&format!(
                "{{\"index\":{i},\"key\":{},\"label\":{},\"condition\":{},\"unit\":{},\"min\":{},\"max\":{},\"default\":{},\"step\":{},\"description\":{},\"source\":{},\"validation\":{validation}}}",
                json_str(c.key),
                json_str(c.label),
                json_str(c.condition),
                json_str(c.unit),
                json_num(c.min),
                json_num(c.max),
                json_num(c.default),
                json_num(c.step),
                json_str(c.description),
                json_str(c.source),
            ));
        }
        out.push_str("],\"sample_fields\":[");
        out.push_str(&SAMPLE_FIELD_NAMES.iter().map(|n| json_str(n)).collect::<Vec<_>>().join(","));
        out.push_str("],\"beat_fields\":[");
        out.push_str(&BEAT_FIELD_NAMES.iter().map(|n| json_str(n)).collect::<Vec<_>>().join(","));
        out.push_str("]}");
        out
    })
}

#[no_mangle]
pub extern "C" fn sim_metadata_ptr() -> *const u8 {
    metadata().as_ptr()
}

#[no_mangle]
pub extern "C" fn sim_metadata_len() -> u32 {
    metadata().len() as u32
}

fn json_str(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn json_num(x: f64) -> String {
    // integers print without a trailing ".0" mismatch; serde parses both
    format!("{x}")
}
