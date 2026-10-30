//! Model output versus measured human reference ranges.
//!
//! Lang RM et al. "Recommendations for cardiac chamber quantification by
//! echocardiography in adults", Eur Heart J Cardiovasc Imaging 2015;16:233–271,
//! doi:10.1093/ehjci/jev014, Table 2 (2D echo, normal adults, 2-SD ranges):
//!   LV EDV  men 62–150 mL,  women 46–106 mL
//!   LV ESV  men 21–61 mL,   women 14–42 mL
//!   LV EF   men 52–72 %,    women 54–74 %
//!
//! The published Smith 2004 parameters describe one generic adult, so each
//! output is checked against the union of the male and female ranges.

use circulation::smith2004::{Params, Smith2004};
use circulation::CirculationModel;
use circulation::simulate;

fn steady() -> circulation::BeatSummary {
    let model = Smith2004::new(Params::published());
    let t = model.period();
    simulate(&model, 201.0 * t, 1e-3).unwrap().beat_summary(200.0 * t, 201.0 * t)
}

#[test]
fn lv_end_diastolic_volume_is_in_the_normal_adult_range() {
    let s = steady();
    assert!((46.0..=150.0).contains(&s.lv_edv_ml), "LV EDV {} mL", s.lv_edv_ml);
}

#[test]
fn lv_end_systolic_volume_is_in_the_normal_adult_range() {
    let s = steady();
    assert!((14.0..=61.0).contains(&s.lv_esv_ml), "LV ESV {} mL", s.lv_esv_ml);
}

#[test]
fn lv_ejection_fraction_is_in_the_normal_adult_range() {
    let s = steady();
    assert!((52.0..=74.0).contains(&s.lv_ef_percent), "LV EF {}%", s.lv_ef_percent);
}
