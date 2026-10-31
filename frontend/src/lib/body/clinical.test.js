// Clinical measures computed from the model, and guideline criteria applied
// to them. Boundary cases come straight from the quoted guideline tables.
import { describe, it, expect } from 'vitest';
import { lastBeat, aorticMeanGradient, mitralMeanGradient, meanPressure, pvrWoodUnits, bpCategoryEsc2024, efCategoryEsc2021, aorticStenosisGradient, pulmonaryHypertension } from './clinical';

// A synthetic beat: 10 samples, 0.1 s apart.
const beat = Array.from({ length: 10 }, (_, i) => ({
  t: i * 0.1,
  p_lv: i < 5 ? 120 : 10,
  p_ao: i < 5 ? 100 : 80,
  q_av: i < 5 ? 300 : 0,
  p_pu: i < 5 ? 8 : 12,
  q_mt: i < 5 ? 0 : 200,
  p_pa: 20,
}));

describe('measures', () => {
  it('takes the last beat from a sample history', () => {
    const history = [...beat.map(s => ({ ...s, t: s.t - 1 })), ...beat];
    const b = lastBeat(history, 1.0);
    expect(b).toHaveLength(10);
    expect(b[0].t).toBeCloseTo(0, 9);
  });

  it('aortic mean gradient averages instantaneous LV − aortic pressure over ejection (Baumgartner 2017)', () => {
    expect(aorticMeanGradient(beat)).toBeCloseTo(20, 9);
  });

  it('mitral mean gradient averages pulmonary venous − LV pressure while the mitral valve is open', () => {
    expect(mitralMeanGradient(beat)).toBeCloseTo(2, 9);
  });

  it('mean pressure is the time average over the beat', () => {
    expect(meanPressure(beat, 'p_pa')).toBeCloseTo(20, 9);
  });

  it('PVR in Wood units = (mean PA − mean pulmonary venous pressure) / cardiac output', () => {
    // (20 − 10) mmHg / 5 L/min = 2 WU
    expect(pvrWoodUnits(beat, 5)).toBeCloseTo(2, 9);
  });
});

describe('guideline criteria', () => {
  it('ESC 2024 office BP categories (Table 5)', () => {
    expect(bpCategoryEsc2024(119, 69).key).toBe('non_elevated');
    expect(bpCategoryEsc2024(120, 69).key).toBe('elevated');
    expect(bpCategoryEsc2024(119, 70).key).toBe('elevated');
    expect(bpCategoryEsc2024(139, 89).key).toBe('elevated');
    expect(bpCategoryEsc2024(140, 60).key).toBe('hypertension');
    expect(bpCategoryEsc2024(110, 90).key).toBe('hypertension');
  });

  it('ESC 2021 LVEF categories (Table 3)', () => {
    expect(efCategoryEsc2021(40).key).toBe('reduced');
    expect(efCategoryEsc2021(40.5).key).toBe('mildly_reduced');
    expect(efCategoryEsc2021(49.9).key).toBe('mildly_reduced');
    expect(efCategoryEsc2021(50).key).toBe('preserved');
  });

  it('severe aortic stenosis by mean gradient ≥ 40 mmHg (Baumgartner 2017, Table 3)', () => {
    expect(aorticStenosisGradient(39.9).severe).toBe(false);
    expect(aorticStenosisGradient(40).severe).toBe(true);
  });

  it('pulmonary hypertension by mPAP > 20 mmHg; pre-capillary PVR > 2 WU (ESC/ERS 2022, Table 5)', () => {
    expect(pulmonaryHypertension(20, 3).ph).toBe(false);
    expect(pulmonaryHypertension(20.1, 1).ph).toBe(true);
    expect(pulmonaryHypertension(25, 2).pvrElevated).toBe(false);
    expect(pulmonaryHypertension(25, 2.1).pvrElevated).toBe(true);
  });
});
