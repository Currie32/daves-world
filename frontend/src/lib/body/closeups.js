// Close-up comparisons of valves and vessels, healthy vs now. Every size is
// derived from model output with a stated relation (first version):
//  - valve opening: effective orifice area ∝ mean flow / √(mean gradient)
//    (Gorlin & Gorlin 1951); only the ratio to healthy is used, because the
//    model's valves are resistors rather than orifices.
//  - jet speed: simplified Bernoulli, ΔP [mmHg] = 4 v² [m/s] (Baumgartner 2017).
//  - small arteries: resistance ∝ 1/r⁴ (Poiseuille; OpenStax A&P 2e §20.2), so
//    r/r_healthy = (R/R_healthy)^(-1/4).
//  - large vessels: width is NOT shown changing. The model's compartment
//    volumes are stressed volumes only, so √volume would exaggerate wildly
//    (widthRatio is kept for tests and future use with unstressed volumes).

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/** Per-beat statistics from one beat of samples. */
export function beatStats(beat) {
  const ej = beat.filter(s => s.q_av > 0);
  const fill = beat.filter(s => s.q_mt > 0);
  const avGrads = ej.map(s => s.p_lv - s.p_ao);
  const mvGrads = fill.map(s => s.p_pu - s.p_lv);
  return {
    av: { flow: mean(ej.map(s => s.q_av)), grad: mean(avGrads), peakGrad: Math.max(0, ...avGrads), peakFlow: Math.max(0, ...ej.map(s => s.q_av)) },
    mv: { flow: mean(fill.map(s => s.q_mt)), grad: mean(mvGrads), peakGrad: Math.max(0, ...mvGrads), peakFlow: Math.max(0, ...fill.map(s => s.q_mt)) },
    v_ao: mean(beat.map(s => s.v_ao)),
    v_vc: mean(beat.map(s => s.v_vc)),
    v_pu: mean(beat.map(s => s.v_pu)),
    v_pa: mean(beat.map(s => s.v_pa)),
    q_sys: mean(beat.map(s => s.q_sys)),
    q_pul: mean(beat.map(s => s.q_pul)),
  };
}

/** Gorlin-type effective orifice index (arbitrary units): flow / √gradient. */
export const orificeIndex = ({ flow, grad }) => (grad > 0 && flow > 0 ? flow / Math.sqrt(grad) : NaN);

/** Opening area relative to healthy. */
export const relativeOpening = (now, healthy) => orificeIndex(now) / orificeIndex(healthy);

/** Peak jet speed (m/s) from a peak pressure drop (mmHg), simplified Bernoulli. */
export const jetSpeed = peakGradMmHg => Math.sqrt(Math.max(0, peakGradMmHg) / 4);

/** Radius relative to healthy for a vessel bed whose resistance is scaled by `resistanceRatio`. */
export const poiseuilleRadiusRatio = resistanceRatio => resistanceRatio ** -0.25;

/** Width relative to healthy for a compartment of fixed length. */
export const widthRatio = (volume, healthyVolume) => Math.sqrt(Math.max(0, volume) / healthyVolume);

// The structures shown, healthy beside now.
export const CLOSEUPS = {
  aorticValve: {
    title: 'Aortic valve',
    caption: 'Seen from the aorta. Dashed: how wide it opens (∝ flow ÷ √pressure drop, Gorlin method; relative to healthy). Bar: jet speed now, from ΔP = 4v².',
    kind: 'valve', flow: 'q_av', stat: 'av', drop: ['p_lv', 'p_ao'], leaflets: 3, threshold: { value: 4, label: 'severe stenosis ≥4 m/s' },
  },
  mitralValve: {
    title: 'Mitral valve',
    caption: 'Seen from the left atrium. Dashed: how wide it opens (∝ flow ÷ √pressure drop; relative to healthy). Bar: jet speed now, from ΔP = 4v².',
    kind: 'valve', flow: 'q_mt', stat: 'mv', drop: ['p_pu', 'p_lv'], leaflets: 2,
  },
  smallArteries: {
    title: 'Small arteries of the body',
    caption: 'Radius from the model’s resistance: R ∝ 1/r⁴ (Poiseuille). Blood colour: pressure entering them (aortic).',
    kind: 'vessel', control: 'systemic_resistance', pressure: 'p_ao', ramp: 'arterial', flow: 'q_sys', count: 3,
  },
  lungArteries: {
    title: 'Small arteries of the lungs',
    caption: 'Radius from the model’s lung resistance: R ∝ 1/r⁴ (Poiseuille). Blood colour: lung-artery pressure.',
    kind: 'vessel', control: 'pulmonary_resistance', pressure: 'p_pa', ramp: 'pulmonaryArterial', flow: 'q_pul', count: 3,
  },
  aorta: {
    title: 'Aorta',
    caption: 'Blood colour: pressure, beat by beat. Dots move with the flow out of the heart. Width is not modelled.',
    kind: 'vessel', pressure: 'p_ao', ramp: 'arterial', flow: 'q_av', count: 1,
  },
  veins: {
    title: 'Large veins',
    caption: 'Blood colour: venous pressure. Dots move with the flow back into the heart. Width is not modelled.',
    kind: 'vessel', pressure: 'p_vc', ramp: 'venous', flow: 'q_tc', count: 1,
  },
  lungVeins: {
    title: 'Lung veins (left filling pressure)',
    caption: 'Blood colour: pressure in the lung veins, which back up when the left heart fills poorly. Dots: flow into the left ventricle.',
    kind: 'vessel', pressure: 'p_pu', ramp: 'pulmonaryVenous', flow: 'q_mt', count: 1,
  },
};
