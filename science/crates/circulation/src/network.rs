//! A circulation as a network: compartments (nodes) that store blood and turn
//! volume into pressure, joined by elements (edges) that move blood between
//! them. Every element removes from one node exactly what it adds to another,
//! so total volume is conserved by construction.

use units::{Inertance, Resistance};

/// How blood moves between two compartments.
#[derive(Debug, Clone, Copy)]
pub enum Element {
    /// Poiseuille-type flow Q = ΔP / R (no inertia).
    Resistor { from: usize, to: usize, r: Resistance },
    /// A heart valve with blood inertia, "open on pressure, close on flow"
    /// (Smith et al. 2004): flow is a state, driven by
    /// L·dQ/dt = ΔP − R·Q while the valve is open; it stays closed while both
    /// the pressure difference and the flow are negative, and passes only
    /// forward flow.
    Valve { from: usize, to: usize, r: Resistance, l: Inertance, state: usize },
}

impl Element {
    fn ends(&self) -> (usize, usize) {
        match *self {
            Element::Resistor { from, to, .. } | Element::Valve { from, to, .. } => (from, to),
        }
    }
}

/// Network topology plus the per-element flow laws.
#[derive(Debug, Clone)]
pub struct Network {
    pub nodes: usize,
    pub elements: Vec<Element>,
}

impl Network {
    /// Number of valve flow states (they follow the node volumes in the state vector).
    pub fn valve_states(&self) -> usize {
        self.elements.iter().filter(|e| matches!(e, Element::Valve { .. })).count()
    }

    /// Net forward flow through each element, given node pressures (mmHg) and
    /// the full state vector. Valves pass only forward flow.
    pub fn flows(&self, pressures: &[f64], y: &[f64], out: &mut [f64]) {
        for (k, e) in self.elements.iter().enumerate() {
            out[k] = match *e {
                Element::Resistor { from, to, r } => (pressures[from] - pressures[to]) / r.in_mmhg_s_per_ml(),
                Element::Valve { state, .. } => y[state].max(0.0),
            };
        }
    }

    /// Time derivatives: dV/dt for every node and dQ/dt for every valve.
    pub fn derivatives(&self, pressures: &[f64], y: &[f64], dy: &mut [f64]) {
        for d in dy.iter_mut() {
            *d = 0.0;
        }
        let mut flows = vec![0.0; self.elements.len()];
        self.flows(pressures, y, &mut flows);
        for (e, q) in self.elements.iter().zip(&flows) {
            let (from, to) = e.ends();
            dy[from] -= q;
            dy[to] += q;
        }
        for e in &self.elements {
            if let Element::Valve { from, to, r, l, state } = *e {
                let dp = pressures[from] - pressures[to];
                let q = y[state];
                dy[state] = if dp < 0.0 && q < 0.0 { 0.0 } else { (dp - q * r.in_mmhg_s_per_ml()) / l.in_mmhg_s2_per_ml() };
            }
        }
    }
}
