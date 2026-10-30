//! Lumped-parameter cardiovascular models built from network components.
//!
//! * [`network`]: compartments joined by resistors and inertial valves, with
//!   volume conserved by construction.
//! * [`smith2004`]: the minimal closed-loop model of Smith et al. (2004).
//! * [`simulate`] runs a model and returns a [`Trace`] of observables, and
//!   [`Trace::beat_summary`] reduces one beat to clinical measures.

pub mod network;
pub mod smith2004;

use solver::{Dopri5, OdeSystem, SolverError};

/// Integration tolerances used for all simulations (tight enough that solver
/// error is far below anything compared against data).
pub const RTOL: f64 = 1e-9;
pub const ATOL: f64 = 1e-9;

/// A circulation model that can be simulated and observed.
pub trait CirculationModel: OdeSystem {
    /// Cardiac cycle length (s).
    fn period(&self) -> f64;
    fn initial_state(&self) -> Vec<f64>;
    /// Derived quantities at one instant.
    fn observe(&self, t: f64, y: &[f64]) -> Sample;
}

/// Every observable at one instant. Volumes mL, pressures mmHg, flows mL/s.
#[derive(Debug, Clone, Copy, Default)]
pub struct Sample {
    pub t: f64,
    pub activation: f64,
    pub v_lv: f64,
    pub v_rv: f64,
    pub v_pa: f64,
    pub v_pu: f64,
    pub v_ao: f64,
    pub v_vc: f64,
    pub v_spt: f64,
    pub p_lv: f64,
    pub p_rv: f64,
    pub p_pa: f64,
    pub p_pu: f64,
    pub p_ao: f64,
    pub p_vc: f64,
    pub p_lvf: f64,
    pub p_rvf: f64,
    pub p_peri: f64,
    pub q_mt: f64,
    pub q_av: f64,
    pub q_tc: f64,
    pub q_pv: f64,
    pub q_sys: f64,
    pub q_pul: f64,
    pub septum_residual_mmhg: f64,
    pub total_volume_ml: f64,
}

#[derive(Debug, Clone)]
pub struct Trace {
    pub dt: f64,
    pub samples: Vec<Sample>,
    /// Raw state vectors at each sample (for cross-checks against references).
    pub states: Vec<Vec<f64>>,
}

/// Clinical summary of one beat.
#[derive(Debug, Clone, Copy)]
pub struct BeatSummary {
    /// Peak aortic pressure.
    pub systolic_mmhg: f64,
    /// Minimum aortic pressure.
    pub diastolic_mmhg: f64,
    /// Time-averaged aortic pressure.
    pub mean_arterial_mmhg: f64,
    pub lv_edv_ml: f64,
    pub lv_esv_ml: f64,
    pub stroke_volume_ml: f64,
    pub lv_ef_percent: f64,
    /// Mean aortic valve flow over the beat.
    pub cardiac_output_l_min: f64,
    pub heart_rate_bpm: f64,
}

/// Simulate from the model's initial state for `t_end` seconds, sampling every `dt`.
pub fn simulate<M: CirculationModel>(model: &M, t_end: f64, dt: f64) -> Result<Trace, SolverError> {
    let n = (t_end / dt).round() as usize;
    let times: Vec<f64> = (0..=n).map(|i| i as f64 * dt).collect();
    // Cap the step well below the ~0.1 s width of the activation pulse.
    let solver = Dopri5::new(RTOL, ATOL).with_max_step(dt.max(1e-3) * 5.0);
    let states = solver.sample(model, 0.0, &model.initial_state(), &times)?;
    let samples = times.iter().zip(&states).map(|(t, y)| model.observe(*t, y)).collect();
    Ok(Trace { dt, samples, states })
}

impl Trace {
    /// The sample nearest to time `t`.
    pub fn at(&self, t: f64) -> &Sample {
        let i = ((t / self.dt).round() as usize).min(self.samples.len() - 1);
        &self.samples[i]
    }

    /// Summarise the beat between `t0` and `t1` (normally one full period).
    pub fn beat_summary(&self, t0: f64, t1: f64) -> BeatSummary {
        let beat: Vec<&Sample> = self.samples.iter().filter(|s| s.t >= t0 - 1e-12 && s.t <= t1 + 1e-12).collect();
        let max = |f: fn(&Sample) -> f64| beat.iter().map(|s| f(s)).fold(f64::NEG_INFINITY, f64::max);
        let min = |f: fn(&Sample) -> f64| beat.iter().map(|s| f(s)).fold(f64::INFINITY, f64::min);
        // trapezoidal time averages over the interval
        let mean = |f: fn(&Sample) -> f64| {
            let mut acc = 0.0;
            for w in beat.windows(2) {
                acc += 0.5 * (f(w[0]) + f(w[1])) * (w[1].t - w[0].t);
            }
            acc / (t1 - t0)
        };
        let edv = max(|s| s.v_lv);
        let esv = min(|s| s.v_lv);
        let sv = edv - esv;
        BeatSummary {
            systolic_mmhg: max(|s| s.p_ao),
            diastolic_mmhg: min(|s| s.p_ao),
            mean_arterial_mmhg: mean(|s| s.p_ao),
            lv_edv_ml: edv,
            lv_esv_ml: esv,
            stroke_volume_ml: sv,
            lv_ef_percent: 100.0 * sv / edv,
            cardiac_output_l_min: mean(|s| s.q_av) * 60.0 / 1000.0,
            heart_rate_bpm: 60.0 / (t1 - t0),
        }
    }
}
