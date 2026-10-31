//! ODE integrators for the physiology engine.
//!
//! * [`Rk4`]: classical fixed-step 4th-order Runge–Kutta. Used for
//!   cross-language checks: with the same equations and the same step size it
//!   should agree with an independent implementation to round-off.
//! * [`Dopri5`]: adaptive Dormand–Prince 5(4) with 4th-order dense output
//!   (Dormand & Prince 1980; coefficients and dense output as in Hairer,
//!   Nørsett & Wanner, *Solving Ordinary Differential Equations I*, 2nd ed.,
//!   §II.5–II.6).

use std::fmt;

/// A first-order system y' = f(t, y).
pub trait OdeSystem {
    fn dim(&self) -> usize;
    fn rhs(&self, t: f64, y: &[f64], dy: &mut [f64]);
}

#[derive(Debug, Clone, PartialEq)]
pub enum SolverError {
    /// The state or derivative became NaN/∞ (e.g. finite-time blow-up).
    NonFinite { t: f64 },
    /// The step size fell below what floating point can resolve at `t`.
    StepTooSmall { t: f64 },
    /// More steps than `max_steps` were needed.
    TooManySteps { t: f64 },
}

impl fmt::Display for SolverError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SolverError::NonFinite { t } => write!(f, "non-finite state at t = {t}"),
            SolverError::StepTooSmall { t } => write!(f, "step size underflow at t = {t}"),
            SolverError::TooManySteps { t } => write!(f, "step limit reached at t = {t}"),
        }
    }
}

impl std::error::Error for SolverError {}

// ───────────────────────────── fixed step ─────────────────────────────

pub trait FixedStepMethod {
    /// Advance `y` (at time `t`) by `h`, writing the result into `out`.
    fn step(&self, sys: &dyn OdeSystem, t: f64, y: &[f64], h: f64, out: &mut [f64]);
}

/// Classical 4th-order Runge–Kutta.
pub struct Rk4;

impl FixedStepMethod for Rk4 {
    fn step(&self, sys: &dyn OdeSystem, t: f64, y: &[f64], h: f64, out: &mut [f64]) {
        let n = y.len();
        let mut k1 = vec![0.0; n];
        let mut k2 = vec![0.0; n];
        let mut k3 = vec![0.0; n];
        let mut k4 = vec![0.0; n];
        let mut tmp = vec![0.0; n];
        sys.rhs(t, y, &mut k1);
        for i in 0..n {
            tmp[i] = y[i] + 0.5 * h * k1[i];
        }
        sys.rhs(t + 0.5 * h, &tmp, &mut k2);
        for i in 0..n {
            tmp[i] = y[i] + 0.5 * h * k2[i];
        }
        sys.rhs(t + 0.5 * h, &tmp, &mut k3);
        for i in 0..n {
            tmp[i] = y[i] + h * k3[i];
        }
        sys.rhs(t + h, &tmp, &mut k4);
        for i in 0..n {
            out[i] = y[i] + h / 6.0 * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]);
        }
    }
}

/// Integrate from `t0` to `t_end` with fixed step `h` (the last step is
/// shortened to land exactly on `t_end`). Returns the final state.
pub fn integrate_fixed(
    method: &dyn FixedStepMethod,
    sys: &dyn OdeSystem,
    t0: f64,
    y0: &[f64],
    t_end: f64,
    h: f64,
) -> Vec<f64> {
    let mut y = y0.to_vec();
    let mut next = vec![0.0; y.len()];
    let n_steps = ((t_end - t0) / h).round() as usize;
    let mut t = t0;
    for i in 0..n_steps {
        // compute t from the step index to avoid accumulating round-off
        let t_next = if i + 1 == n_steps { t_end } else { t0 + (i + 1) as f64 * h };
        method.step(sys, t, &y, t_next - t, &mut next);
        std::mem::swap(&mut y, &mut next);
        t = t_next;
    }
    if (t_end - t).abs() > 0.0 {
        method.step(sys, t, &y, t_end - t, &mut next);
        y = next;
    }
    y
}

// ───────────────────────────── Dormand–Prince 5(4) ─────────────────────────────

const C2: f64 = 1.0 / 5.0;
const C3: f64 = 3.0 / 10.0;
const C4: f64 = 4.0 / 5.0;
const C5: f64 = 8.0 / 9.0;
const A21: f64 = 1.0 / 5.0;
const A31: f64 = 3.0 / 40.0;
const A32: f64 = 9.0 / 40.0;
const A41: f64 = 44.0 / 45.0;
const A42: f64 = -56.0 / 15.0;
const A43: f64 = 32.0 / 9.0;
const A51: f64 = 19372.0 / 6561.0;
const A52: f64 = -25360.0 / 2187.0;
const A53: f64 = 64448.0 / 6561.0;
const A54: f64 = -212.0 / 729.0;
const A61: f64 = 9017.0 / 3168.0;
const A62: f64 = -355.0 / 33.0;
const A63: f64 = 46732.0 / 5247.0;
const A64: f64 = 49.0 / 176.0;
const A65: f64 = -5103.0 / 18656.0;
const A71: f64 = 35.0 / 384.0;
const A73: f64 = 500.0 / 1113.0;
const A74: f64 = 125.0 / 192.0;
const A75: f64 = -2187.0 / 6784.0;
const A76: f64 = 11.0 / 84.0;
// error estimate: 5th-order minus embedded 4th-order weights
const E1: f64 = 71.0 / 57600.0;
const E3: f64 = -71.0 / 16695.0;
const E4: f64 = 71.0 / 1920.0;
const E5: f64 = -17253.0 / 339200.0;
const E6: f64 = 22.0 / 525.0;
const E7: f64 = -1.0 / 40.0;
// dense output
const D1: f64 = -12715105075.0 / 11282082432.0;
const D3: f64 = 87487479700.0 / 32700410799.0;
const D4: f64 = -10690763975.0 / 1880347072.0;
const D5: f64 = 701980252875.0 / 199316789632.0;
const D6: f64 = -1453857185.0 / 822651844.0;
const D7: f64 = 69997945.0 / 29380423.0;

/// Adaptive Dormand–Prince 5(4).
#[derive(Debug, Clone)]
pub struct Dopri5 {
    pub rtol: f64,
    pub atol: f64,
    /// Upper bound on the step (useful for periodic forcing such as heartbeats).
    pub h_max: f64,
    pub max_steps: usize,
}

/// Final state of an adaptive integration.
#[derive(Debug, Clone)]
pub struct Solution {
    pub t: f64,
    pub y: Vec<f64>,
    pub accepted_steps: usize,
    pub rejected_steps: usize,
}

/// One accepted step plus what is needed to interpolate inside it.
struct Step {
    t0: f64,
    h: f64,
    rcont: [Vec<f64>; 5],
}

impl Step {
    fn interpolate(&self, t: f64, out: &mut [f64]) {
        let theta = (t - self.t0) / self.h;
        let theta1 = 1.0 - theta;
        let [r1, r2, r3, r4, r5] = &self.rcont;
        for i in 0..out.len() {
            out[i] = r1[i] + theta * (r2[i] + theta1 * (r3[i] + theta * (r4[i] + theta1 * r5[i])));
        }
    }
}

impl Dopri5 {
    pub fn new(rtol: f64, atol: f64) -> Self {
        Dopri5 { rtol, atol, h_max: f64::INFINITY, max_steps: 10_000_000 }
    }

    pub fn with_max_step(mut self, h_max: f64) -> Self {
        self.h_max = h_max;
        self
    }

    /// Integrate to `t_end`, returning the final state.
    pub fn integrate(&self, sys: &dyn OdeSystem, t0: f64, y0: &[f64], t_end: f64) -> Result<Solution, SolverError> {
        self.run(sys, t0, y0, t_end, |_| {})
    }

    /// Integrate and return the state at each of the (ascending) `times`,
    /// using the method's continuous extension between steps.
    pub fn sample(&self, sys: &dyn OdeSystem, t0: f64, y0: &[f64], times: &[f64]) -> Result<Vec<Vec<f64>>, SolverError> {
        let t_end = *times.last().unwrap_or(&t0);
        let mut out = Vec::with_capacity(times.len());
        let mut next = 0;
        while next < times.len() && times[next] <= t0 {
            out.push(y0.to_vec());
            next += 1;
        }
        let n = y0.len();
        self.run(sys, t0, y0, t_end, |step| {
            while next < times.len() && times[next] <= step.t0 + step.h {
                let mut y = vec![0.0; n];
                step.interpolate(times[next], &mut y);
                out.push(y);
                next += 1;
            }
        })?;
        Ok(out)
    }

    fn run(
        &self,
        sys: &dyn OdeSystem,
        t0: f64,
        y0: &[f64],
        t_end: f64,
        mut on_step: impl FnMut(&Step),
    ) -> Result<Solution, SolverError> {
        let n = y0.len();
        let mut y = y0.to_vec();
        let mut t = t0;
        let mut k = vec![vec![0.0; n]; 7];
        let mut ytmp = vec![0.0; n];
        let mut ynew = vec![0.0; n];
        sys.rhs(t, &y, &mut k[0]);
        if !finite(&k[0]) {
            return Err(SolverError::NonFinite { t });
        }
        let mut h = self.initial_step(sys, t, &y, &k[0], t_end - t0).min(self.h_max);
        let (mut accepted, mut rejected) = (0usize, 0usize);
        let mut fac_prev = 1e-4f64;

        while t < t_end {
            if accepted + rejected >= self.max_steps {
                return Err(SolverError::TooManySteps { t });
            }
            // If the step would end within 1% of t_end, stretch it to end exactly
            // there (as in Hairer's DOPRI5). Otherwise round-off in t += h can
            // leave a sliver before t_end too small to integrate.
            let last = t + 1.01 * h >= t_end;
            if last {
                h = t_end - t;
            }
            if h <= f64::EPSILON * t.abs().max(1.0) * 10.0 {
                return Err(SolverError::StepTooSmall { t });
            }

            // stages 2–7 (FSAL: k[0] is f(t, y))
            for i in 0..n {
                ytmp[i] = y[i] + h * A21 * k[0][i];
            }
            sys.rhs(t + C2 * h, &ytmp, &mut k[1]);
            for i in 0..n {
                ytmp[i] = y[i] + h * (A31 * k[0][i] + A32 * k[1][i]);
            }
            sys.rhs(t + C3 * h, &ytmp, &mut k[2]);
            for i in 0..n {
                ytmp[i] = y[i] + h * (A41 * k[0][i] + A42 * k[1][i] + A43 * k[2][i]);
            }
            sys.rhs(t + C4 * h, &ytmp, &mut k[3]);
            for i in 0..n {
                ytmp[i] = y[i] + h * (A51 * k[0][i] + A52 * k[1][i] + A53 * k[2][i] + A54 * k[3][i]);
            }
            sys.rhs(t + C5 * h, &ytmp, &mut k[4]);
            for i in 0..n {
                ytmp[i] = y[i] + h * (A61 * k[0][i] + A62 * k[1][i] + A63 * k[2][i] + A64 * k[3][i] + A65 * k[4][i]);
            }
            sys.rhs(t + h, &ytmp, &mut k[5]);
            for i in 0..n {
                ynew[i] = y[i] + h * (A71 * k[0][i] + A73 * k[2][i] + A74 * k[3][i] + A75 * k[4][i] + A76 * k[5][i]);
            }
            sys.rhs(t + h, &ynew, &mut k[6]);

            if !finite(&ynew) || !finite(&k[6]) {
                // shrink and retry; if the step is already tiny this ends in StepTooSmall
                rejected += 1;
                h *= 0.2;
                continue;
            }

            // scaled RMS error norm (Hairer's dopri5)
            let mut err = 0.0;
            for i in 0..n {
                let e = h * (E1 * k[0][i] + E3 * k[2][i] + E4 * k[3][i] + E5 * k[4][i] + E6 * k[5][i] + E7 * k[6][i]);
                let sc = self.atol + self.rtol * y[i].abs().max(ynew[i].abs());
                err += (e / sc).powi(2);
            }
            err = (err / n as f64).sqrt();

            // PI step-size controller (Hairer: beta = 0.04)
            let fac11 = err.powf(0.2 - 0.04 * 0.75);
            let mut fac = fac11 / fac_prev.powf(0.04);
            fac = (fac / 0.9).clamp(1.0 / 10.0, 1.0 / 0.2);
            let h_new = (h / fac).min(self.h_max);

            if err <= 1.0 {
                fac_prev = err.max(1e-4);
                let mut rcont = [vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]];
                for i in 0..n {
                    let ydiff = ynew[i] - y[i];
                    let bspl = h * k[0][i] - ydiff;
                    rcont[0][i] = y[i];
                    rcont[1][i] = ydiff;
                    rcont[2][i] = bspl;
                    rcont[3][i] = ydiff - h * k[6][i] - bspl;
                    rcont[4][i] = h * (D1 * k[0][i] + D3 * k[2][i] + D4 * k[3][i] + D5 * k[4][i] + D6 * k[5][i] + D7 * k[6][i]);
                }
                on_step(&Step { t0: t, h, rcont });
                accepted += 1;
                t = if last { t_end } else { t + h };
                std::mem::swap(&mut y, &mut ynew);
                k.swap(0, 6);
                h = if rejected > 0 && err > 0.5 { h_new.min(h) } else { h_new };
            } else {
                rejected += 1;
                h /= (fac11 / 0.9).min(1.0 / 0.2);
            }
        }
        Ok(Solution { t, y, accepted_steps: accepted, rejected_steps: rejected })
    }

    /// Starting step guess (Hairer & Wanner's `hinit`, simplified).
    fn initial_step(&self, sys: &dyn OdeSystem, t: f64, y: &[f64], f0: &[f64], span: f64) -> f64 {
        let n = y.len();
        let mut d0 = 0.0;
        let mut d1 = 0.0;
        for i in 0..n {
            let sc = self.atol + self.rtol * y[i].abs();
            d0 += (y[i] / sc).powi(2);
            d1 += (f0[i] / sc).powi(2);
        }
        d0 = (d0 / n as f64).sqrt();
        d1 = (d1 / n as f64).sqrt();
        let h0 = if d0 < 1e-5 || d1 < 1e-5 { 1e-6 } else { 0.01 * d0 / d1 };
        let mut y1 = vec![0.0; n];
        let mut f1 = vec![0.0; n];
        for i in 0..n {
            y1[i] = y[i] + h0 * f0[i];
        }
        sys.rhs(t + h0, &y1, &mut f1);
        let mut d2 = 0.0;
        for i in 0..n {
            let sc = self.atol + self.rtol * y[i].abs();
            d2 += ((f1[i] - f0[i]) / sc).powi(2);
        }
        d2 = (d2 / n as f64).sqrt() / h0;
        let h1 = if d1.max(d2) <= 1e-15 { (h0 * 1e-3).max(1e-6) } else { (0.01 / d1.max(d2)).powf(0.2) };
        (100.0 * h0).min(h1).min(span.abs())
    }
}

fn finite(v: &[f64]) -> bool {
    v.iter().all(|x| x.is_finite())
}
