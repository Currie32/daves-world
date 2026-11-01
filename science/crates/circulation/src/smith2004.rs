//! Minimal closed-loop cardiovascular model of Smith, Chase, Nokes, Shaw &
//! Wake (2004), "Minimal haemodynamic system model including ventricular
//! interaction and valve dynamics", Med Eng Phys 26:131–139,
//! doi:10.1016/j.medengphy.2003.10.001.
//!
//! Equations and parameter values follow the curated CellML translation in the
//! Physiome Model Repository (workspace `smith_chase_nokes_shaw_wake_2004`,
//! revision f7b732c9707a), which its curators built from the authors' MATLAB
//! code. A copy is kept at `science/reference/cellml/`.
//!
//! Structure: two ventricles that share a septum inside a pericardium, the
//! aorta and vena cava (systemic circulation), the pulmonary artery and vein
//! (pulmonary circulation, inside the thorax), four inertial valves, and two
//! vascular resistances. Heart chambers use a time-varying elastance driven by
//! a Gaussian activation function e(t).
//!
//! Units: mmHg, mL, s (see the `units` crate).

use crate::network::{Element, Network};
use crate::{CirculationModel, Sample};
use solver::OdeSystem;
use units::{Elastance, Inertance, Pressure, Resistance, Time, Volume};

/// Node indices (also the first six entries of the state vector, in the
/// CellML model's order).
pub const LV: usize = 0;
pub const RV: usize = 1;
pub const PA: usize = 2;
pub const PU: usize = 3;
pub const AO: usize = 4;
pub const VC: usize = 5;
/// Valve flow states.
pub const Q_MT: usize = 6;
pub const Q_AV: usize = 7;
pub const Q_TC: usize = 8;
pub const Q_PV: usize = 9;
pub const STATES: usize = 10;

/// Model parameters. `published()` gives the values of the source model; the
/// field docs give their physical meaning.
#[derive(Debug, Clone)]
pub struct Params {
    // ── resistances (mmHg·s/mL) ──
    /// Mitral valve resistance.
    pub r_mt: Resistance,
    /// Aortic valve resistance.
    pub r_av: Resistance,
    /// Tricuspid valve resistance.
    pub r_tc: Resistance,
    /// Pulmonary valve resistance.
    pub r_pv: Resistance,
    /// Pulmonary vascular resistance.
    pub r_pul: Resistance,
    /// Systemic vascular resistance.
    pub r_sys: Resistance,
    // ── valve inertances (mmHg·s²/mL) ──
    pub l_mt: Inertance,
    pub l_av: Inertance,
    pub l_tc: Inertance,
    pub l_pv: Inertance,
    // ── left ventricular free wall ──
    /// End-systolic elastance.
    pub e_es_lvf: Elastance,
    /// Volume at zero end-systolic pressure.
    pub v_d_lvf: Volume,
    /// End-diastolic pressure scale.
    pub p0_lvf: Pressure,
    /// End-diastolic stiffness exponent (1/mL).
    pub lambda_lvf: f64,
    /// Volume at zero end-diastolic pressure.
    pub v0_lvf: Volume,
    // ── right ventricular free wall ──
    pub e_es_rvf: Elastance,
    pub v_d_rvf: Volume,
    pub p0_rvf: Pressure,
    pub lambda_rvf: f64,
    pub v0_rvf: Volume,
    // ── septum ──
    pub e_es_spt: Elastance,
    pub v_d_spt: Volume,
    pub p0_spt: Pressure,
    pub lambda_spt: f64,
    pub v0_spt: Volume,
    // ── pericardium ──
    pub p0_pcd: Pressure,
    pub v0_pcd: Volume,
    pub lambda_pcd: f64,
    // ── vessels (linear elastance chambers) ──
    pub e_es_ao: Elastance,
    pub v_d_ao: Volume,
    pub e_es_vc: Elastance,
    pub v_d_vc: Volume,
    pub e_es_pa: Elastance,
    pub v_d_pa: Volume,
    pub e_es_pu: Elastance,
    pub v_d_pu: Volume,
    /// Intrathoracic pressure, acting on the pericardium and pulmonary vessels.
    pub p_th: Pressure,
    // ── activation e(t) = A·exp(−B·(τ − C)²), τ = time within the beat ──
    pub act_a: f64,
    /// 1/s².
    pub act_b: f64,
    pub act_c: Time,
    /// Beat period (0.75 s = 80 beats/min).
    pub period: Time,
}

impl Params {
    /// Parameter values of the published model (CellML `heart_parameters`,
    /// `*_calculator`, `septum`, `pericardium`, vessel and `driver_function`
    /// components).
    pub fn published() -> Self {
        Params {
            r_mt: Resistance::mmhg_s_per_ml(0.0158),
            r_av: Resistance::mmhg_s_per_ml(0.0180),
            r_tc: Resistance::mmhg_s_per_ml(0.0237),
            r_pv: Resistance::mmhg_s_per_ml(0.0055),
            r_pul: Resistance::mmhg_s_per_ml(0.1552),
            r_sys: Resistance::mmhg_s_per_ml(1.0889),
            l_mt: Inertance::mmhg_s2_per_ml(7.6968e-5),
            l_av: Inertance::mmhg_s2_per_ml(1.2189e-4),
            l_tc: Inertance::mmhg_s2_per_ml(8.0093e-5),
            l_pv: Inertance::mmhg_s2_per_ml(1.4868e-4),
            e_es_lvf: Elastance::mmhg_per_ml(2.8798),
            v_d_lvf: Volume::ml(0.0),
            p0_lvf: Pressure::mmhg(0.1203),
            lambda_lvf: 0.033,
            v0_lvf: Volume::ml(0.0),
            e_es_rvf: Elastance::mmhg_per_ml(0.585),
            v_d_rvf: Volume::ml(0.0),
            p0_rvf: Pressure::mmhg(0.2157),
            lambda_rvf: 0.023,
            v0_rvf: Volume::ml(0.0),
            e_es_spt: Elastance::mmhg_per_ml(48.754),
            v_d_spt: Volume::ml(2.0),
            p0_spt: Pressure::mmhg(1.1101),
            lambda_spt: 0.435,
            v0_spt: Volume::ml(2.0),
            p0_pcd: Pressure::mmhg(0.5003),
            v0_pcd: Volume::ml(200.0),
            lambda_pcd: 0.03,
            e_es_ao: Elastance::mmhg_per_ml(0.6913),
            v_d_ao: Volume::ml(0.0),
            e_es_vc: Elastance::mmhg_per_ml(0.0059),
            v_d_vc: Volume::ml(0.0),
            e_es_pa: Elastance::mmhg_per_ml(0.369),
            v_d_pa: Volume::ml(0.0),
            e_es_pu: Elastance::mmhg_per_ml(0.0073),
            v_d_pu: Volume::ml(0.0),
            p_th: Pressure::mmhg(-4.0),
            act_a: 1.0,
            act_b: 80.0,
            act_c: Time::s(0.375),
            period: Time::s(0.75),
        }
    }

    /// Initial state from the CellML model (mL and mL/s).
    pub fn published_initial_state() -> [f64; STATES] {
        [94.6812, 90.7302, 43.0123, 808.4579, 133.3381, 329.7803, 245.5813, 0.0, 190.0661, 0.0]
    }
}

/// Everything the pressure law computes in one evaluation.
#[derive(Debug, Clone, Copy, Default)]
pub struct Pressures {
    pub activation: f64,
    pub v_spt: f64,
    pub septum_residual: f64,
    pub p_lvf: f64,
    pub p_rvf: f64,
    pub p_peri: f64,
    /// Node pressures, indexed by LV..VC.
    pub nodes: [f64; 6],
}

pub struct Smith2004 {
    pub params: Params,
    /// Start time of the current beat. `None` (the published model): beats
    /// follow t mod period. `Some(t0)`: τ = t − t0, used by the interactive
    /// engine, which changes the beat length only at beat boundaries.
    pub beat_start: Option<f64>,
    network: Network,
}

impl Smith2004 {
    pub fn new(params: Params) -> Self {
        let p = &params;
        let network = Network {
            nodes: 6,
            elements: vec![
                Element::Valve { from: PU, to: LV, r: p.r_mt, l: p.l_mt, state: Q_MT },
                Element::Valve { from: LV, to: AO, r: p.r_av, l: p.l_av, state: Q_AV },
                Element::Resistor { from: AO, to: VC, r: p.r_sys },
                Element::Valve { from: VC, to: RV, r: p.r_tc, l: p.l_tc, state: Q_TC },
                Element::Valve { from: RV, to: PA, r: p.r_pv, l: p.l_pv, state: Q_PV },
                Element::Resistor { from: PA, to: PU, r: p.r_pul },
            ],
        };
        Smith2004 { params, beat_start: None, network }
    }

    /// Activation e(t): time within the beat τ ∈ [0, period).
    pub fn activation(&self, t: f64) -> f64 {
        let p = &self.params;
        let period = p.period.in_s();
        let tau = match self.beat_start {
            Some(t0) => t - t0,
            None => t - period * (t / period).floor(),
        };
        p.act_a * (-p.act_b * (tau - p.act_c.in_s()).powi(2)).exp()
    }

    /// Free-wall pressure: e·Ees·(V − Vd) + (1 − e)·P0·(exp(λ(V − V0)) − 1).
    fn wall(e: f64, ees: Elastance, vd: Volume, p0: Pressure, lambda: f64, v0: Volume, v: f64) -> f64 {
        e * ees.in_mmhg_per_ml() * (v - vd.in_ml()) + (1.0 - e) * p0.in_mmhg() * ((lambda * (v - v0.in_ml())).exp() - 1.0)
    }

    fn wall_dv(e: f64, ees: Elastance, p0: Pressure, lambda: f64, v0: Volume, v: f64) -> f64 {
        e * ees.in_mmhg_per_ml() + (1.0 - e) * p0.in_mmhg() * lambda * (lambda * (v - v0.in_ml())).exp()
    }

    /// Septal force balance (CellML `septum`): P_spt(V_spt) = P_lvf(V_lv − V_spt) − P_rvf(V_rv + V_spt).
    fn septum_residual(&self, e: f64, v_lv: f64, v_rv: f64, v_spt: f64) -> (f64, f64) {
        let p = &self.params;
        let spt = Self::wall(e, p.e_es_spt, p.v_d_spt, p.p0_spt, p.lambda_spt, p.v0_spt, v_spt);
        let lvf = Self::wall(e, p.e_es_lvf, p.v_d_lvf, p.p0_lvf, p.lambda_lvf, p.v0_lvf, v_lv - v_spt);
        let rvf = Self::wall(e, p.e_es_rvf, p.v_d_rvf, p.p0_rvf, p.lambda_rvf, p.v0_rvf, v_rv + v_spt);
        let g = spt - lvf + rvf;
        let dg = Self::wall_dv(e, p.e_es_spt, p.p0_spt, p.lambda_spt, p.v0_spt, v_spt)
            + Self::wall_dv(e, p.e_es_lvf, p.p0_lvf, p.lambda_lvf, p.v0_lvf, v_lv - v_spt)
            + Self::wall_dv(e, p.e_es_rvf, p.p0_rvf, p.lambda_rvf, p.v0_rvf, v_rv + v_spt);
        (g, dg)
    }

    /// Septal volume: the residual is strictly increasing in V_spt, so a
    /// bracketed Newton iteration always converges to the unique root.
    fn solve_septum(&self, e: f64, v_lv: f64, v_rv: f64) -> f64 {
        let (mut lo, mut hi) = (-50.0, 50.0);
        while self.septum_residual(e, v_lv, v_rv, lo).0 > 0.0 {
            lo -= 100.0;
        }
        while self.septum_residual(e, v_lv, v_rv, hi).0 < 0.0 {
            hi += 100.0;
        }
        let mut x = 0.5 * (lo + hi);
        for _ in 0..200 {
            let (g, dg) = self.septum_residual(e, v_lv, v_rv, x);
            if g > 0.0 {
                hi = x;
            } else {
                lo = x;
            }
            let mut next = x - g / dg;
            if !(next > lo && next < hi) {
                next = 0.5 * (lo + hi);
            }
            if (next - x).abs() <= 1e-13 * (1.0 + x.abs()) {
                return next;
            }
            x = next;
        }
        x
    }

    /// Pressures of every node at time `t` for the volumes in `y`.
    pub fn pressures(&self, t: f64, y: &[f64]) -> Pressures {
        let p = &self.params;
        let e = self.activation(t);
        let (v_lv, v_rv) = (y[LV], y[RV]);
        let v_spt = self.solve_septum(e, v_lv, v_rv);
        let p_lvf = Self::wall(e, p.e_es_lvf, p.v_d_lvf, p.p0_lvf, p.lambda_lvf, p.v0_lvf, v_lv - v_spt);
        let p_rvf = Self::wall(e, p.e_es_rvf, p.v_d_rvf, p.p0_rvf, p.lambda_rvf, p.v0_rvf, v_rv + v_spt);
        let p_pcd = p.p0_pcd.in_mmhg() * ((p.lambda_pcd * (v_lv + v_rv - p.v0_pcd.in_ml())).exp() - 1.0);
        let p_th = p.p_th.in_mmhg();
        let p_peri = p_pcd + p_th;
        let mut nodes = [0.0; 6];
        nodes[LV] = p_lvf + p_peri;
        nodes[RV] = p_rvf + p_peri;
        nodes[PA] = p.e_es_pa.in_mmhg_per_ml() * (y[PA] - p.v_d_pa.in_ml()) + p_th;
        nodes[PU] = p.e_es_pu.in_mmhg_per_ml() * (y[PU] - p.v_d_pu.in_ml()) + p_th;
        nodes[AO] = p.e_es_ao.in_mmhg_per_ml() * (y[AO] - p.v_d_ao.in_ml());
        nodes[VC] = p.e_es_vc.in_mmhg_per_ml() * (y[VC] - p.v_d_vc.in_ml());
        Pressures { activation: e, v_spt, septum_residual: self.septum_residual(e, v_lv, v_rv, v_spt).0, p_lvf, p_rvf, p_peri, nodes }
    }
}

impl OdeSystem for Smith2004 {
    fn dim(&self) -> usize {
        STATES
    }
    fn rhs(&self, t: f64, y: &[f64], dy: &mut [f64]) {
        let pr = self.pressures(t, y);
        self.network.derivatives(&pr.nodes, y, dy);
    }
}

impl CirculationModel for Smith2004 {
    fn period(&self) -> f64 {
        self.params.period.in_s()
    }
    fn initial_state(&self) -> Vec<f64> {
        Params::published_initial_state().to_vec()
    }
    fn observe(&self, t: f64, y: &[f64]) -> Sample {
        let pr = self.pressures(t, y);
        let mut flows = [0.0; 6];
        self.network.flows(&pr.nodes, y, &mut flows);
        Sample {
            t,
            activation: pr.activation,
            v_lv: y[LV],
            v_rv: y[RV],
            v_pa: y[PA],
            v_pu: y[PU],
            v_ao: y[AO],
            v_vc: y[VC],
            v_spt: pr.v_spt,
            p_lv: pr.nodes[LV],
            p_rv: pr.nodes[RV],
            p_pa: pr.nodes[PA],
            p_pu: pr.nodes[PU],
            p_ao: pr.nodes[AO],
            p_vc: pr.nodes[VC],
            p_lvf: pr.p_lvf,
            p_rvf: pr.p_rvf,
            p_peri: pr.p_peri,
            // element order: mitral, aortic, systemic, tricuspid, pulmonary valve, pulmonary
            q_mt: flows[0],
            q_av: flows[1],
            q_sys: flows[2],
            q_tc: flows[3],
            q_pv: flows[4],
            q_pul: flows[5],
            septum_residual_mmhg: pr.septum_residual,
            total_volume_ml: y[..6].iter().sum(),
        }
    }
}

