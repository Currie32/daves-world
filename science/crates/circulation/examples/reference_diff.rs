//! Largest Rust-vs-Julia difference per state over the reference run.
use circulation::simulate;
use circulation::smith2004::{Params, Smith2004};

fn main() {
    let text = std::fs::read_to_string("reference/data/smith2004_cellml.csv").unwrap();
    let mut lines = text.lines();
    let names: Vec<String> = lines.next().unwrap().split(',').skip(1).map(String::from).collect();
    let rows: Vec<Vec<f64>> = lines.map(|l| l.split(',').map(|x| x.parse().unwrap()).collect()).collect();
    let model = Smith2004::new(Params::published());
    let tr = simulate(&model, 7.5, 1e-3).unwrap();
    for (k, name) in names.iter().enumerate() {
        let (mut worst, mut range_lo, mut range_hi) = (0.0f64, f64::INFINITY, f64::NEG_INFINITY);
        for (i, r) in rows.iter().enumerate() {
            worst = worst.max((tr.states[i][k] - r[k + 1]).abs());
            range_lo = range_lo.min(r[k + 1]);
            range_hi = range_hi.max(r[k + 1]);
        }
        println!("{name:5}  max |Rust − Julia| = {worst:.2e}   ({:.1e} of range)", worst / (range_hi - range_lo).max(1.0));
    }
}
