// Small hemodynamic relations used by the visuals (first version).

/** Peak jet speed (m/s) from a pressure drop (mmHg), simplified Bernoulli ΔP = 4v² (Baumgartner 2017). */
export const jetSpeed = dropMmHg => Math.sqrt(Math.max(0, dropMmHg) / 4);

/**
 * Radius relative to healthy for a vessel bed whose resistance is scaled by
 * `resistanceRatio`: resistance ∝ 1/r⁴ (Poiseuille; OpenStax A&P 2e §20.2).
 */
export const poiseuilleRadiusRatio = resistanceRatio => resistanceRatio ** -0.25;

/**
 * Valve opening area relative to healthy when the model's valve resistance is
 * scaled by `resistanceRatio`. Gorlin: area ∝ flow / √(pressure drop); with the
 * model's resistive valve (drop = R × flow) at equal flow, area ∝ R^(-1/2).
 * First version: an approximation, since real valves are orifices, not resistors.
 */
export const valveAreaRatio = resistanceRatio => resistanceRatio ** -0.5;
