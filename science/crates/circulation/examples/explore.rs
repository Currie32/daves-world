//! Prints beat summaries over time, to see how long the model takes to settle.
use circulation::smith2004::{Params, Smith2004};
use circulation::{simulate, CirculationModel};
use units::{Pressure, Resistance};

fn report(label: &str, p: Params) {
    let m = Smith2004::new(p);
    let t = m.period();
    let beats = 800.0;
    let tr = simulate(&m, beats * t, 1e-3).unwrap();
    println!("── {label}");
    for b in [10.0, 30.0, 100.0, 200.0, 400.0, 600.0, 799.0] {
        let s = tr.beat_summary(b * t, (b + 1.0) * t);
        let s0 = tr.at(b * t);
        println!(
            "beat {b:>4}: {:6.1}/{:5.1} mmHg  CO {:.3} L/min  EDV {:6.1} ESV {:5.1} EF {:4.1}%  V_pu {:.3} V_vc {:.3}",
            s.systolic_mmhg, s.diastolic_mmhg, s.cardiac_output_l_min, s.lv_edv_ml, s.lv_esv_ml, s.lv_ef_percent, s0.v_pu, s0.v_vc
        );
    }
}

fn main() {
    let min_e = (0..750).map(|i| Smith2004::new(Params::published()).activation(i as f64 * 1e-3)).fold(1.0, f64::min);
    println!("minimum activation e(t) = {min_e:.3e}");
    report("published", Params::published());
    let mut p = Params::published();
    p.r_sys = Resistance::mmhg_s_per_ml(p.r_sys.in_mmhg_s_per_ml() * 2.0);
    report("2 × R_sys", p);
    let mut p = Params::published();
    p.p_th = Pressure::mmhg(0.0);
    report("P_th = 0", p);
}
