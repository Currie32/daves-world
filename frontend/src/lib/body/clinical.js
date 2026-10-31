// Clinical measures from the model's samples, and published diagnostic
// criteria applied to them. Each criterion quotes its source table.

/** Samples of the most recent full beat (the last `period` seconds). */
export function lastBeat(samples, period) {
  if (!samples.length) return [];
  const tEnd = samples[samples.length - 1].t;
  return samples.filter(s => s.t > tEnd - period + 1e-9);
}

const average = (xs, f) => (xs.length ? xs.reduce((a, s) => a + f(s), 0) / xs.length : NaN);

/**
 * Mean transaortic gradient: "averaging the instantaneous gradients over the
 * ejection period" (Baumgartner et al. 2017, EACVI/ASE). Ejection = aortic
 * valve passing forward flow.
 */
export const aorticMeanGradient = beat => average(beat.filter(s => s.q_av > 0), s => s.p_lv - s.p_ao);

/** Mean transmitral gradient over the period the mitral valve passes flow. */
export const mitralMeanGradient = beat => average(beat.filter(s => s.q_mt > 0), s => s.p_pu - s.p_lv);

/** Time-averaged pressure over the beat (samples are evenly spaced). */
export const meanPressure = (beat, key) => average(beat, s => s[key]);

/**
 * Pulmonary vascular resistance in Wood units (mmHg·min/L):
 * (mean pulmonary artery − mean pulmonary venous pressure) / cardiac output.
 * The model's pulmonary vein compartment stands in for the wedge pressure.
 */
export const pvrWoodUnits = (beat, cardiacOutputLMin) => (meanPressure(beat, 'p_pa') - meanPressure(beat, 'p_pu')) / cardiacOutputLMin;

/** ESC 2024 hypertension guideline, Table 5 (office BP). */
export function bpCategoryEsc2024(sys, dia) {
  if (sys >= 140 || dia >= 90) return { key: 'hypertension', label: 'Hypertension (≥140/90)' };
  if (sys < 120 && dia < 70) return { key: 'non_elevated', label: 'Non-elevated (<120/70)' };
  return { key: 'elevated', label: 'Elevated (120/70 to <140/90)' };
}

/** ESC 2021 heart failure guideline, Table 3 (LVEF categories). */
export function efCategoryEsc2021(ef) {
  if (ef <= 40) return { key: 'reduced', label: 'Reduced (≤40%)' };
  if (ef < 50) return { key: 'mildly_reduced', label: 'Mildly reduced (41–49%)' };
  return { key: 'preserved', label: 'Preserved (≥50%)' };
}

/** Baumgartner et al. 2017 (EACVI/ASE), Table 3: severe AS mean gradient ≥ 40 mmHg. */
export function aorticStenosisGradient(meanGradient) {
  return { severe: meanGradient >= 40 };
}

/** ESC/ERS 2022 pulmonary hypertension guideline, Table 5. */
export function pulmonaryHypertension(mPAP, pvrWU) {
  return { ph: mPAP > 20, pvrElevated: pvrWU > 2 };
}
