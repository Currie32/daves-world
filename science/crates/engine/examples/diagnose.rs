//! Reproduce the solver failure (systemic resistance 0.5×, 0.1 s chunks) and
//! find the exact moment by bisecting inside the failing chunk.
use circulation::smith2004::{Params, Smith2004};
use solver::{Dopri5, OdeSystem};
use engine::{ControlId, Simulator};

fn main() {
    let mut sim = Simulator::new();
    sim.advance(75.0).unwrap();
    sim.set_control(ControlId::SystemicResistance, 0.5).unwrap();
    loop {
        let (t, y) = (sim.time(), sim.state());
        if let Err(e) = sim.advance(0.1) {
            println!("chunk [{t:.4}, {:.4}] failed: {e}", t + 0.1);
            let mut p = Params::published();
            p.r_sys = units::Resistance::mmhg_s_per_ml(p.r_sys.in_mmhg_s_per_ml() * 0.5);
            let m = Smith2004::new(p);
            // integrate the same chunk without the step cap / sampling to see if it is the solver or the model
            for (label, solver) in [("capped 5 ms", Dopri5::new(1e-9, 1e-9).with_max_step(5e-3)), ("uncapped", Dopri5::new(1e-9, 1e-9))] {
                println!("  {label}: {:?}", solver.integrate(&m, t, &y, t + 0.1).map(|s| (s.accepted_steps, s.rejected_steps)));
            }
            let mut dy = vec![0.0; 10];
            m.rhs(t, &y, &mut dy);
            println!("  state {:?}\n  dy {:?}", y, dy);
            return;
        }
        if sim.time() > 100.0 { println!("no failure"); return; }
    }
}
