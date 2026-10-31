//! Test the hypothesis that the paper's reported results came from the
//! parameter set in Smith's thesis, Tables 5.1–5.3 (SI units), not the CellML set.
use circulation::smith2004::{Params, Smith2004};
use circulation::{simulate, CirculationModel};
use units::*;

const PA: f64 = PA_PER_MMHG;
fn e(x_1e6_n_m5: f64) -> Elastance { Elastance::mmhg_per_ml(x_1e6_n_m5 / PA) }          // 10^6 N/m^5 → mmHg/mL
fn r(n_s_m5: f64) -> Resistance { Resistance::mmhg_s_per_ml(n_s_m5 / 1e6 / PA) }         // N·s/m^5 → mmHg·s/mL
fn l(n_s2_m5: f64) -> Inertance { Inertance::mmhg_s2_per_ml(n_s2_m5 / 1e6 / PA) }        // N·s²/m^5 → mmHg·s²/mL
fn p(pa: f64) -> Pressure { Pressure::mmhg(pa / PA) }
fn lam(per_m3: f64) -> f64 { per_m3 * 1e-6 }

fn thesis() -> Params {
    let mut q = Params::published();
    q.e_es_lvf = e(100.0); q.lambda_lvf = lam(33000.0); q.p0_lvf = p(10.0);
    q.e_es_rvf = e(54.0); q.lambda_rvf = lam(23000.0); q.p0_rvf = p(10.0);
    q.e_es_spt = e(6500.0); q.lambda_spt = lam(435000.0); q.p0_spt = p(148.0);
    q.lambda_pcd = lam(30000.0); q.p0_pcd = p(66.7); q.v0_pcd = Volume::ml(200.0);
    q.e_es_vc = e(1.3); q.e_es_pa = e(72.0); q.e_es_pu = e(1.9); q.e_es_ao = e(98.0);
    q.r_mt = r(6.1e6); q.r_av = r(2.75e6); q.r_tc = r(1e6); q.r_pv = r(1e6); q.r_pul = r(9.4e6); q.r_sys = r(170e6);
    q.l_mt = l(1.3e4); q.l_av = l(5e4); q.l_tc = l(1.3e4); q.l_pv = l(2e4);
    q.act_c = Time::s(0.27);
    q
}

/// Table 7.2 (optimised) on top of Tables 5.1–5.3. Note the table lists
/// P0 (not Ees) under "Elastance of Left/Right Ventricle".
fn thesis_optimised() -> Params {
    let mut q = thesis();
    q.e_es_vc = e(1.29); q.p0_lvf = p(9.07); q.e_es_pa = e(44.5); q.e_es_pu = e(0.85); q.p0_rvf = p(20.7); q.e_es_ao = e(98.0);
    q.r_tc = r(3.3e6); q.r_pv = r(1e6); q.r_pul = r(19.3e6); q.r_mt = r(2.33e6); q.r_av = r(5.33e6); q.r_sys = r(139.6e6);
    q.e_es_lvf = e(377.0); q.e_es_rvf = e(87.8);
    q
}

fn summary(q: Params) -> circulation::BeatSummary {
    let m = Smith2004::new(q);
    let t = m.period();
    simulate(&m, 201.0 * t, 1e-3).unwrap().beat_summary(200.0 * t, 201.0 * t)
}

fn report(label: &str, base: Params) {
    let b = summary(base.clone());
    let mut q = base.clone();
    q.r_sys = Resistance::mmhg_s_per_ml(q.r_sys.in_mmhg_s_per_ml() * 2.0);
    let rs = summary(q);
    let mut q = base.clone();
    q.p_th = Pressure::mmhg(0.0);
    let th = summary(q);
    println!("── {label}");
    println!("  septum check: P0_spt = {:.4} mmHg, P0_pcd = {:.4} mmHg", base.p0_spt.in_mmhg(), base.p0_pcd.in_mmhg());
    println!("  baseline   {:5.1}/{:5.1} mmHg   CO {:.2} L/min  EDV {:.0} ESV {:.0} EF {:.0}%", b.systolic_mmhg, b.diastolic_mmhg, b.cardiac_output_l_min, b.lv_edv_ml, b.lv_esv_ml, b.lv_ef_percent);
    println!("  2 × R_sys  {:5.1}/{:5.1} mmHg   (paper: 165/130)", rs.systolic_mmhg, rs.diastolic_mmhg);
    println!("  P_th 0     CO change {:+.1}%     (paper: −9%)", 100.0 * (th.cardiac_output_l_min / b.cardiac_output_l_min - 1.0));
}

fn main() {
    report("CellML parameters (paper's MATLAB code)", Params::published());
    report("Thesis Tables 5.1–5.3", thesis());
    report("Thesis Table 7.2 (optimised)", thesis_optimised());
}
