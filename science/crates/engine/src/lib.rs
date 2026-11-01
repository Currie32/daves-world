//! Interactive simulator for the web page: advance the circulation model in
//! small steps, change conditions while it runs, and read vitals.
//!
//! Conditions ("controls") are expressed as changes to the published model
//! (multipliers of a parameter, or an absolute setting). Each declares the
//! parameter it acts on, where the baseline value comes from, and whether its
//! effect has been validated against independent data.

use circulation::smith2004::{Params, Smith2004, AO, LV, PA, PU, RV, VC};
use circulation::{BeatSummary, CirculationModel, Sample, Trace, ATOL, RTOL};
use solver::{Dopri5, SolverError};
use units::{Elastance, Pressure, Resistance, Time};

/// Spacing of the samples returned by [`Simulator::advance`] (s).
pub const SAMPLE_DT: f64 = 0.002;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ControlId {
    SystemicResistance,
    PulmonaryResistance,
    LvContractility,
    LvStiffness,
    AorticValveResistance,
    MitralValveResistance,
    ThoracicPressure,
    BloodVolumeChange,
    AorticStiffness,
    HeartRate,
}

#[derive(Debug, Clone)]
pub enum Validation {
    /// Checked against independent data by the named tests.
    Validated { tests: &'static [&'static str] },
    NotValidated { reason: &'static str },
}

#[derive(Debug, Clone)]
pub struct Control {
    pub id: ControlId,
    /// Stable key used by the web page.
    pub key: &'static str,
    pub label: &'static str,
    /// The clinical condition this control mimics.
    pub condition: &'static str,
    pub unit: &'static str,
    pub min: f64,
    pub max: f64,
    pub default: f64,
    pub step: f64,
    pub description: &'static str,
    pub source: &'static str,
    pub validation: Validation,
}

const SMITH: &str = "Smith, Chase, Nokes, Shaw & Wake 2004, Med Eng Phys 26:131–139, doi:10.1016/j.medengphy.2003.10.001 (values from the curated Physiome CellML model)";
const NOT_CHECKED: &str = "The model reproduces the published baseline and normal adult LV volumes, but its response to this change has not yet been compared with independent human measurements.";

static CONTROLS: [Control; 10] = [
    Control {
        id: ControlId::SystemicResistance,
        key: "systemic_resistance",
        label: "Systemic vascular resistance",
        condition: "Hypertension (narrowed arteries) / vasodilation",
        unit: "× normal",
        min: 0.5,
        max: 3.0,
        default: 1.0,
        step: 0.05,
        description: "Resistance of the systemic small arteries and arterioles (R_sys, normally 1.0889 mmHg·s/mL).",
        source: SMITH,
        validation: Validation::NotValidated {
            reason: "Not yet compared with independent human data, and the authors' reported response to doubling resistance (165/130 mmHg) could not be reproduced from their published parameters.",
        },
    },
    Control {
        id: ControlId::PulmonaryResistance,
        key: "pulmonary_resistance",
        label: "Pulmonary vascular resistance",
        condition: "Pulmonary hypertension",
        unit: "× normal",
        min: 0.5,
        max: 5.0,
        default: 1.0,
        step: 0.1,
        description: "Resistance of the lung circulation (R_pul, normally 0.1552 mmHg·s/mL).",
        source: SMITH,
        validation: Validation::NotValidated { reason: NOT_CHECKED },
    },
    Control {
        id: ControlId::LvContractility,
        key: "lv_contractility",
        label: "Left ventricle contractility",
        condition: "Systolic heart failure (weak pump)",
        unit: "× normal",
        min: 0.2,
        max: 1.5,
        default: 1.0,
        step: 0.05,
        description: "End-systolic elastance of the left ventricular free wall (Ees,lvf, normally 2.8798 mmHg/mL).",
        source: SMITH,
        validation: Validation::NotValidated { reason: NOT_CHECKED },
    },
    Control {
        id: ControlId::LvStiffness,
        key: "lv_stiffness",
        label: "Left ventricle stiffness",
        condition: "Diastolic dysfunction (stiff ventricle)",
        unit: "× normal",
        min: 1.0,
        max: 5.0,
        default: 1.0,
        step: 0.1,
        description: "Scale of the passive (end-diastolic) pressure–volume curve of the left ventricular free wall (P0,lvf, normally 0.1203 mmHg).",
        source: SMITH,
        validation: Validation::NotValidated { reason: NOT_CHECKED },
    },
    Control {
        id: ControlId::AorticValveResistance,
        key: "aortic_valve_resistance",
        label: "Aortic valve resistance",
        condition: "Aortic stenosis (narrowed outflow valve)",
        unit: "× normal",
        min: 1.0,
        max: 50.0,
        default: 1.0,
        step: 0.5,
        description: "Resistance of the open aortic valve (R_av, normally 0.0180 mmHg·s/mL).",
        source: SMITH,
        validation: Validation::NotValidated { reason: NOT_CHECKED },
    },
    Control {
        id: ControlId::MitralValveResistance,
        key: "mitral_valve_resistance",
        label: "Mitral valve resistance",
        condition: "Mitral stenosis (narrowed inflow valve)",
        unit: "× normal",
        min: 1.0,
        max: 50.0,
        default: 1.0,
        step: 0.5,
        description: "Resistance of the open mitral valve (R_mt, normally 0.0158 mmHg·s/mL).",
        source: SMITH,
        validation: Validation::NotValidated { reason: NOT_CHECKED },
    },
    Control {
        id: ControlId::ThoracicPressure,
        key: "thoracic_pressure",
        label: "Chest (thoracic) pressure",
        condition: "Positive-pressure ventilation / tension in the chest",
        unit: "mmHg",
        min: -10.0,
        max: 10.0,
        default: -4.0,
        step: 0.5,
        description: "Pressure around the heart and lung vessels (P_th, normally −4 mmHg).",
        source: SMITH,
        validation: Validation::NotValidated {
            reason: "Not yet compared with independent human data, and the authors' reported 9% fall in cardiac output at 0 mmHg could not be reproduced from their published parameters.",
        },
    },
    Control {
        id: ControlId::BloodVolumeChange,
        key: "blood_volume_change",
        label: "Blood volume change",
        condition: "Haemorrhage (blood loss) / transfusion",
        unit: "mL",
        min: -600.0,
        max: 600.0,
        default: 0.0,
        step: 25.0,
        description: "Instantly removes or adds blood, in proportion to each compartment's volume, from the 1500 mL stressed blood volume.",
        source: "Modelling choice for this simulator (proportional removal); baseline stressed volume of 1500 mL from Smith et al. 2004.",
        validation: Validation::NotValidated {
            reason: "The model has no baroreflex, so it leaves out the heart-rate and vascular responses that dominate real blood loss.",
        },
    },
    Control {
        id: ControlId::AorticStiffness,
        key: "aortic_stiffness",
        label: "Stiff large arteries (aorta)",
        condition: "Arterial stiffening (ageing, isolated systolic hypertension)",
        unit: "× normal",
        min: 0.5,
        max: 4.0,
        default: 1.0,
        step: 0.1,
        description: "Elastance of the aorta (Ees,ao, normally 0.6913 mmHg/mL): a stiffer aorta means each beat raises the pressure more and it falls further between beats, so the pulse pressure widens.",
        source: SMITH,
        validation: Validation::NotValidated {
            reason: "The model has no reflexes, and the response to aortic stiffness has not been compared with patient data.",
        },
    },
    Control {
        id: ControlId::HeartRate,
        key: "heart_rate",
        label: "Heart rate",
        condition: "Tachycardia (fast heart) / bradycardia (slow heart)",
        unit: "beats/min",
        min: 40.0,
        max: 80.0,
        default: HEART_RATE_BPM,
        step: 1.0,
        description: "Beats per minute. A change takes effect at the start of the next beat; the shape of each contraction is unchanged, so only the time between beats changes.",
        source: "Normal adult resting range 60–100 beats/min (OpenStax Anatomy & Physiology 2e §19.4); the published model's own rate is 80/min.",
        validation: Validation::NotValidated {
            reason: "Only the beat period changes; the published contraction lasts about 0.7 s, so rates above the published 80/min would cut it short and are not offered. Not compared with patient data.",
        },
    },
];

pub fn controls() -> &'static [Control] {
    &CONTROLS
}

pub fn control(id: ControlId) -> &'static Control {
    CONTROLS.iter().find(|c| c.id == id).expect("every ControlId has metadata")
}

pub fn control_by_key(key: &str) -> Option<&'static Control> {
    CONTROLS.iter().find(|c| c.key == key)
}

#[derive(Debug, Clone, PartialEq)]
pub enum ControlError {
    OutOfRange { min: f64, max: f64 },
    NotFinite,
}

pub struct Simulator {
    model: Smith2004,
    values: Vec<(ControlId, f64)>,
    t: f64,
    y: Vec<f64>,
    beat: Vec<Sample>,
    last_beat: Option<BeatSummary>,
    solver: Dopri5,
    /// Time requested but too small to integrate yet (see `MIN_STEP`).
    carry: f64,
    /// Start time and length of the beat in progress.
    beat_start: f64,
    beat_len: f64,
}

/// Steps shorter than this are accumulated rather than integrated: at large
/// t they fall below what f64 can resolve (e.g. 1e-14 s at t = 75 s).
const MIN_STEP: f64 = 1e-9;

/// Resting heart rate the page runs at. The published model beats at 80/min
/// (period 0.75 s); 60/min is within the normal adult resting range of
/// 60–100/min (OpenStax A&P 2e §19.4). Only the beat period differs from the
/// published parameters; activation timing within the beat is unchanged.
pub const HEART_RATE_BPM: f64 = 60.0;

/// The published parameters at the page's heart rate.
pub fn base_params() -> Params {
    let mut p = Params::published();
    p.period = Time::s(60.0 / HEART_RATE_BPM);
    p
}

impl Default for Simulator {
    fn default() -> Self {
        Self::new()
    }
}

impl Simulator {
    pub fn new() -> Self {
        let mut model = Smith2004::new(base_params());
        model.beat_start = Some(0.0);
        let y = model.initial_state();
        let first = model.observe(0.0, &y);
        Simulator {
            model,
            values: CONTROLS.iter().map(|c| (c.id, c.default)).collect(),
            t: 0.0,
            y,
            beat: vec![first],
            last_beat: None,
            solver: Dopri5::new(RTOL, ATOL).with_max_step(5e-3),
            carry: 0.0,
            beat_start: 0.0,
            beat_len: 60.0 / HEART_RATE_BPM,
        }
    }

    pub fn reset(&mut self) {
        *self = Simulator::new();
    }

    pub fn time(&self) -> f64 {
        self.t + self.carry
    }

    /// Current state vector (volumes mL, valve flows mL/s).
    pub fn state(&self) -> Vec<f64> {
        self.y.clone()
    }

    pub fn period(&self) -> f64 {
        self.model.period()
    }

    pub fn observe(&self) -> Sample {
        self.model.observe(self.t, &self.y)
    }

    pub fn control_value(&self, id: ControlId) -> f64 {
        self.values.iter().find(|(c, _)| *c == id).map(|(_, v)| *v).unwrap()
    }

    /// Summary of the most recent complete heartbeat.
    pub fn last_beat(&self) -> Option<BeatSummary> {
        self.last_beat
    }

    pub fn set_control(&mut self, id: ControlId, value: f64) -> Result<(), ControlError> {
        if !value.is_finite() {
            return Err(ControlError::NotFinite);
        }
        let c = control(id);
        if value < c.min || value > c.max {
            return Err(ControlError::OutOfRange { min: c.min, max: c.max });
        }
        let previous = self.control_value(id);
        for entry in self.values.iter_mut() {
            if entry.0 == id {
                entry.1 = value;
            }
        }
        if id == ControlId::BloodVolumeChange {
            self.change_volume(value - previous);
        } else if id != ControlId::HeartRate {
            // a new heart rate waits for the next beat (see `start_beat`)
            self.rebuild_model();
        }
        Ok(())
    }

    /// Add (or, if negative, remove) blood in proportion to each compartment's volume.
    fn change_volume(&mut self, delta_ml: f64) {
        let compartments = [LV, RV, PA, PU, AO, VC];
        let total: f64 = compartments.iter().map(|&i| self.y[i]).sum();
        for &i in &compartments {
            self.y[i] += delta_ml * self.y[i] / total;
        }
    }

    fn rebuild_model(&mut self) {
        let mut model = Smith2004::new(self.params());
        model.beat_start = Some(self.beat_start);
        self.model = model;
    }

    /// Begin the next beat at `at`, with the latest heart-rate setting.
    fn start_beat(&mut self, at: f64) {
        self.beat_start = at;
        self.beat_len = 60.0 / self.control_value(ControlId::HeartRate);
        self.rebuild_model();
    }

    fn params(&self) -> Params {
        let mut p = base_params();
        p.period = Time::s(self.beat_len);
        let base = base_params();
        let v = |id| self.control_value(id);
        p.r_sys = Resistance::mmhg_s_per_ml(base.r_sys.in_mmhg_s_per_ml() * v(ControlId::SystemicResistance));
        p.r_pul = Resistance::mmhg_s_per_ml(base.r_pul.in_mmhg_s_per_ml() * v(ControlId::PulmonaryResistance));
        p.e_es_lvf = Elastance::mmhg_per_ml(base.e_es_lvf.in_mmhg_per_ml() * v(ControlId::LvContractility));
        p.p0_lvf = Pressure::mmhg(base.p0_lvf.in_mmhg() * v(ControlId::LvStiffness));
        p.r_av = Resistance::mmhg_s_per_ml(base.r_av.in_mmhg_s_per_ml() * v(ControlId::AorticValveResistance));
        p.r_mt = Resistance::mmhg_s_per_ml(base.r_mt.in_mmhg_s_per_ml() * v(ControlId::MitralValveResistance));
        p.e_es_ao = Elastance::mmhg_per_ml(base.e_es_ao.in_mmhg_per_ml() * v(ControlId::AorticStiffness));
        p.p_th = Pressure::mmhg(v(ControlId::ThoracicPressure));
        p
    }

    /// Advance the simulation by `seconds`, returning samples on the global
    /// grid t = k·SAMPLE_DT that fall inside (t, t + seconds]. Integration is
    /// split at beat boundaries so the solver never steps across the change of
    /// beat (where a new heart rate may begin).
    pub fn advance(&mut self, seconds: f64) -> Result<Vec<Sample>, SolverError> {
        if seconds <= 0.0 {
            return Ok(Vec::new());
        }
        let seconds = seconds + self.carry;
        if seconds < MIN_STEP {
            self.carry = seconds;
            return Ok(Vec::new());
        }
        self.carry = 0.0;
        let t1 = self.t + seconds;
        let mut out = Vec::new();
        while t1 - self.t >= MIN_STEP {
            let beat_end = self.beat_start + self.beat_len;
            // a remainder too small to integrate is absorbed into this segment
            let seg_end = if t1 >= beat_end || beat_end - t1 < MIN_STEP { beat_end } else { t1 };
            let at_boundary = seg_end == beat_end;
            let t0 = self.t;
            let first = (t0 / SAMPLE_DT).floor() as i64 + 1;
            let last = (seg_end / SAMPLE_DT + 1e-9).floor() as i64;
            let mut times: Vec<f64> = (first..=last).map(|k| k as f64 * SAMPLE_DT).filter(|&t| t > t0 + 1e-12).collect();
            let end_on_grid = times.last().is_some_and(|&t| (t - seg_end).abs() < 1e-9);
            if !end_on_grid {
                times.push(seg_end);
            }
            let states = self.solver.sample(&self.model, t0, &self.y, &times)?;
            for (i, (t, y)) in times.iter().zip(&states).enumerate() {
                if end_on_grid || i + 1 < times.len() {
                    let s = self.model.observe(*t, y);
                    self.beat.push(s);
                    out.push(s);
                }
            }
            self.t = seg_end;
            self.y = states.last().unwrap().clone();
            if at_boundary {
                // close the beat with a sample exactly at its end, summarise it,
                // and open the next one (picking up the latest heart rate)
                let closing = self.model.observe(seg_end, &self.y);
                self.beat.push(closing);
                let trace = Trace { dt: SAMPLE_DT, samples: std::mem::take(&mut self.beat), states: Vec::new() };
                self.last_beat = Some(trace.beat_summary(self.beat_start, seg_end));
                self.start_beat(seg_end);
                self.beat.push(self.model.observe(seg_end, &self.y));
            }
        }
        // a remainder below MIN_STEP (left by a beat boundary) is carried
        self.carry = (t1 - self.t).max(0.0);
        Ok(out)
    }
}
