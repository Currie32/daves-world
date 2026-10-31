//! Solver tests: problems with exact solutions, so every number checked here
//! is known analytically rather than taken from another simulator.

use solver::{integrate_fixed, Dopri5, OdeSystem, Rk4};

/// dy/dt = -k y  →  y(t) = y0·exp(-k t)
struct Decay {
    k: f64,
}
impl OdeSystem for Decay {
    fn dim(&self) -> usize {
        1
    }
    fn rhs(&self, _t: f64, y: &[f64], dy: &mut [f64]) {
        dy[0] = -self.k * y[0];
    }
}

/// Unit harmonic oscillator: x'' = -x. Energy (x² + v²)/2 is conserved and
/// x(t) = cos t for x(0)=1, v(0)=0.
struct Oscillator;
impl OdeSystem for Oscillator {
    fn dim(&self) -> usize {
        2
    }
    fn rhs(&self, _t: f64, y: &[f64], dy: &mut [f64]) {
        dy[0] = y[1];
        dy[1] = -y[0];
    }
}

/// Non-autonomous: dy/dt = cos t, y(0)=0  →  y = sin t (checks time handling).
struct Forced;
impl OdeSystem for Forced {
    fn dim(&self) -> usize {
        1
    }
    fn rhs(&self, t: f64, _y: &[f64], dy: &mut [f64]) {
        dy[0] = t.cos();
    }
}

#[test]
fn rk4_matches_exponential_decay() {
    let sys = Decay { k: 2.0 };
    let y = integrate_fixed(&Rk4, &sys, 0.0, &[1.0], 1.0, 1e-3);
    assert!((y[0] - (-2.0f64).exp()).abs() < 1e-12, "got {}", y[0]);
}

#[test]
fn rk4_is_fourth_order() {
    // Halving the step should cut the global error by ~2^4 = 16.
    let sys = Decay { k: 1.0 };
    let exact = (-1.0f64).exp();
    let e1 = (integrate_fixed(&Rk4, &sys, 0.0, &[1.0], 1.0, 0.1)[0] - exact).abs();
    let e2 = (integrate_fixed(&Rk4, &sys, 0.0, &[1.0], 1.0, 0.05)[0] - exact).abs();
    let order = (e1 / e2).log2();
    assert!((order - 4.0).abs() < 0.1, "observed order {order}");
}

#[test]
fn rk4_handles_explicit_time() {
    let y = integrate_fixed(&Rk4, &Forced, 0.0, &[0.0], 2.0, 1e-3);
    assert!((y[0] - 2.0f64.sin()).abs() < 1e-12);
}

#[test]
fn dopri5_meets_tolerance_on_decay() {
    let sys = Decay { k: 3.0 };
    let solver = Dopri5::new(1e-10, 1e-12);
    let sol = solver.integrate(&sys, 0.0, &[1.0], 2.0).unwrap();
    let exact = (-6.0f64).exp();
    assert!((sol.y[0] - exact).abs() < 1e-9, "error {}", (sol.y[0] - exact).abs());
}

#[test]
fn dopri5_conserves_oscillator_energy_over_many_periods() {
    let solver = Dopri5::new(1e-11, 1e-13);
    let t_end = 100.0 * std::f64::consts::TAU;
    let sol = solver.integrate(&Oscillator, 0.0, &[1.0, 0.0], t_end).unwrap();
    let energy = 0.5 * (sol.y[0].powi(2) + sol.y[1].powi(2));
    assert!((energy - 0.5).abs() < 1e-8, "energy drift {}", energy - 0.5);
    assert!((sol.y[0] - 1.0).abs() < 1e-7, "phase error {}", sol.y[0] - 1.0);
}

#[test]
fn dopri5_reports_dense_samples_at_requested_times() {
    let solver = Dopri5::new(1e-10, 1e-12);
    let times: Vec<f64> = (0..=10).map(|i| i as f64 * 0.3).collect();
    let samples = solver.sample(&Forced, 0.0, &[0.0], &times).unwrap();
    assert_eq!(samples.len(), times.len());
    for (t, y) in times.iter().zip(&samples) {
        assert!((y[0] - t.sin()).abs() < 1e-8, "t={t}: {} vs {}", y[0], t.sin());
    }
}

#[test]
fn dopri5_rejects_non_finite_state() {
    // y' = y², y(0)=1 blows up at t=1; integrating past it must error, not loop.
    struct Blowup;
    impl OdeSystem for Blowup {
        fn dim(&self) -> usize {
            1
        }
        fn rhs(&self, _t: f64, y: &[f64], dy: &mut [f64]) {
            dy[0] = y[0] * y[0];
        }
    }
    let solver = Dopri5::new(1e-8, 1e-10);
    assert!(solver.integrate(&Blowup, 0.0, &[1.0], 2.0).is_err());
}

#[test]
fn dopri5_lands_exactly_on_the_end_time_at_large_t() {
    // Round-off in t += h can leave a sliver (~1e-13) before t_end that is
    // below the resolution of t; the solver must stretch the last step rather
    // than attempt an unresolvable one. Seen in practice at t ≈ 75 s with a
    // 5 ms step cap.
    let solver = Dopri5::new(1e-9, 1e-9).with_max_step(5e-3);
    let mut t = 75.0;
    let mut y = vec![1.0];
    for _ in 0..2000 {
        let sol = solver.integrate(&Decay { k: 0.01 }, t, &y, t + 0.1).expect("integrates");
        assert_eq!(sol.t, t + 0.1, "must land exactly on t_end");
        t = sol.t;
        y = sol.y;
    }
    assert!((y[0] - (-0.01f64 * (t - 75.0)).exp()).abs() < 1e-8);
}

#[test]
fn dopri5_sampling_hits_end_time_exactly_at_large_t() {
    let solver = Dopri5::new(1e-9, 1e-9).with_max_step(5e-3);
    let times: Vec<f64> = (1..=50).map(|k| 75.4 + k as f64 * 0.002).collect();
    let out = solver.sample(&Decay { k: 0.01 }, 75.4, &[1.0], &times).expect("samples");
    assert_eq!(out.len(), times.len());
}
