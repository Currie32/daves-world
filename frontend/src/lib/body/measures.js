// Live clinical readouts: what is shown, how it is computed from the model,
// and which published criterion (if any) is applied to it.
import {
  lastBeat, aorticMeanGradient, mitralMeanGradient, meanPressure, pvrWoodUnits,
  bpCategoryEsc2024, efCategoryEsc2021, aorticStenosisGradient, pulmonaryHypertension,
} from './clinical';
import { jetSpeed } from './hemodynamics';

export const MEASURES = {
  bp: { label: 'Blood pressure (aortic)', unit: 'mmHg' },
  ef: { label: 'Ejection fraction', unit: '%' },
  sv: { label: 'Stroke volume', unit: 'mL' },
  co: { label: 'Cardiac output', unit: 'L/min' },
  edv: { label: 'End-diastolic volume', unit: 'mL' },
  esv: { label: 'End-systolic volume', unit: 'mL' },
  avGrad: { label: 'Aortic valve mean gradient', unit: 'mmHg' },
  mvGrad: { label: 'Mitral valve mean gradient', unit: 'mmHg' },
  mPAP: { label: 'Mean pulmonary artery pressure', unit: 'mmHg' },
  pvr: { label: 'Pulmonary vascular resistance', unit: 'Wood units' },
  pPu: { label: 'Lung-vein (left filling) pressure, mean', unit: 'mmHg' },
};

/** Numeric readouts for one beat (used for trends and comparisons). */
export function beatNumbers(samples, beatSummary) {
  if (!beatSummary || !samples.length) return null;
  const period = 60 / beatSummary.heart_rate_bpm;
  const beat = lastBeat(samples, period);
  const co = beatSummary.cardiac_output_l_min;
  return {
    sys: beatSummary.systolic_mmhg,
    dia: beatSummary.diastolic_mmhg,
    map: beatSummary.mean_arterial_mmhg,
    ef: beatSummary.lv_ef_percent,
    sv: beatSummary.stroke_volume_ml,
    co,
    edv: beatSummary.lv_edv_ml,
    esv: beatSummary.lv_esv_ml,
    avGrad: aorticMeanGradient(beat),
    mvGrad: mitralMeanGradient(beat),
    mPAP: meanPressure(beat, 'p_pa'),
    pvr: pvrWoodUnits(beat, co),
    pPu: meanPressure(beat, 'p_pu'),
    pVc: meanPressure(beat, 'p_vc'),
    lvPeak: Math.max(...beat.map(x => x.p_lv)),
    rvPeak: Math.max(...beat.map(x => x.p_rv)),
    // peak jet speed by simplified Bernoulli, ΔP = 4v² (Baumgartner 2017)
    avJet: jetSpeed(Math.max(0, ...beat.filter(x => x.q_av > 0).map(x => x.p_lv - x.p_ao))),
  };
}

/**
 * Compute every readout for the latest beat. Each entry: { value (string),
 * verdict?: { text, flag: 'ok' | 'warn', source } }.
 */
export function computeMeasures(samples, beatSummary) {
  if (!beatSummary || !samples.length) return null;
  const period = 60 / beatSummary.heart_rate_bpm;
  const beat = lastBeat(samples, period);
  const co = beatSummary.cardiac_output_l_min;
  const sys = beatSummary.systolic_mmhg;
  const dia = beatSummary.diastolic_mmhg;
  const ef = beatSummary.lv_ef_percent;
  const av = aorticMeanGradient(beat);
  const mv = mitralMeanGradient(beat);
  const mPAP = meanPressure(beat, 'p_pa');
  const pvr = pvrWoodUnits(beat, co);
  const bpCat = bpCategoryEsc2024(sys, dia);
  const efCat = efCategoryEsc2021(ef);
  const ph = pulmonaryHypertension(mPAP, pvr);
  return {
    bp: { value: `${sys.toFixed(0)}/${dia.toFixed(0)}`, verdict: { text: bpCat.label, flag: bpCat.key === 'hypertension' ? 'warn' : 'ok', source: 'esc2024htn' } },
    ef: { value: ef.toFixed(0), verdict: { text: efCat.label, flag: efCat.key === 'preserved' ? 'ok' : 'warn', source: 'esc2021hf' } },
    sv: { value: beatSummary.stroke_volume_ml.toFixed(0) },
    co: { value: co.toFixed(2) },
    edv: { value: beatSummary.lv_edv_ml.toFixed(0) },
    esv: { value: beatSummary.lv_esv_ml.toFixed(0) },
    avGrad: {
      value: Number.isFinite(av) ? av.toFixed(1) : '–',
      verdict: { text: aorticStenosisGradient(av).severe ? 'Meets the severe-stenosis gradient (≥40)' : 'Below the severe-stenosis gradient (40)', flag: aorticStenosisGradient(av).severe ? 'warn' : 'ok', source: 'baumgartner2017' },
    },
    mvGrad: { value: Number.isFinite(mv) ? mv.toFixed(1) : '–', verdict: { text: 'Graded by valve area (≤1.5 cm²), which the model lacks', flag: 'na', source: 'esc2025vhd' } },
    mPAP: { value: mPAP.toFixed(1), verdict: { text: ph.ph ? 'Meets the PH definition (>20)' : 'Below the PH threshold (20)', flag: ph.ph ? 'warn' : 'ok', source: 'esc2022ph' } },
    pvr: { value: pvr.toFixed(2), verdict: { text: ph.pvrElevated ? 'Above 2 WU' : 'At or below 2 WU', flag: ph.pvrElevated ? 'warn' : 'ok', source: 'esc2022ph' } },
    pPu: { value: meanPressure(beat, 'p_pu').toFixed(1) },
  };
}
