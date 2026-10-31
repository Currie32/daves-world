// Diseases and health conditions, shown centre stage on the Human Body Model.
//
// FIRST VERSION. Each condition is one model control moved away from normal.
// Severity steps are chosen so that, once the model settles, the readouts
// fall in the guideline category the step is named after (checked against
// the real engine in conditions.test.js). Steps without a guideline grading
// are marked `graded: false` and shown as illustrative.
//
// Text markup as in lessons.js: **bold**, [@key] cites lib/body/sources.js.
//
// `check` kinds: { bp: 'non_elevated' | 'elevated' | 'hypertension' },
// { ef: 'preserved' | 'mildly_reduced' | 'reduced' }, { key, min?, max? }
// (min inclusive, max exclusive) on beatNumbers() fields.

export const HEALTHY = {
  id: 'healthy',
  name: 'Healthy',
  summary: 'Every condition at its normal value: the reference the other conditions are compared with.',
  watch: ['bp', 'co', 'ef', 'edv'],
  closeups: ['aorticValve', 'smallArteries'],
};

const CONDITIONS = [
  {
    id: 'hypertension',
    closeups: ['smallArteries', 'aorta'],
    name: 'High blood pressure',
    lesson: 'hypertension',
    control: 'systemic_resistance',
    summary: 'Narrowed small arteries raise the resistance the left ventricle pumps against.',
    mechanism: [
      'Narrower small arteries → higher **systemic vascular resistance**.',
      'Higher resistance → higher **afterload**, the pressure the ventricle must develop to eject [@openstaxPhysiology].',
      'Blood pressure rises; the ventricle ejects less each beat and its ejection fraction falls.',
    ],
    watch: ['bp', 'sv', 'ef', 'co'],
    note: 'Every step meets the ESC 2024 definition of hypertension (≥140/90) [@esc2024htn]; mild/moderate/severe are illustrative. The model\'s healthy baseline is already "elevated" because its aortic diastolic pressure is above 70.',
    levels: [
      { label: 'Mild', value: 1.25, check: { bp: 'hypertension', key: 'sys', max: 140 }, graded: false },
      { label: 'Moderate', value: 1.5, check: { bp: 'hypertension', key: 'sys', min: 140 }, graded: false },
      { label: 'Severe', value: 2.0, check: { bp: 'hypertension', key: 'sys', min: 160 }, graded: false },
    ],
  },
  {
    id: 'hfref',
    closeups: ['aorta', 'lungVeins'],
    name: 'Weak heart muscle',
    lesson: 'systolic-hf',
    control: 'lv_contractility',
    summary: 'A weaker left ventricle ejects less of its blood each beat (heart failure with reduced ejection fraction).',
    mechanism: [
      'Weaker contraction → less blood ejected per beat, more left behind [@openstaxPhysiology].',
      'The ventricle enlarges (higher end-diastolic volume) and its ejection fraction falls.',
      'Blood backs up into the lungs: left-heart filling pressure rises.',
    ],
    watch: ['ef', 'edv', 'co', 'pPu'],
    levels: [
      { label: 'Mildly reduced EF', value: 0.6, check: { ef: 'mildly_reduced' }, graded: true, source: 'esc2021hf' },
      { label: 'Reduced EF', value: 0.4, check: { ef: 'reduced' }, graded: true, source: 'esc2021hf' },
      { label: 'Severe', value: 0.25, check: { ef: 'reduced', key: 'ef', max: 30 }, graded: false },
    ],
  },
  {
    id: 'hfpef',
    closeups: ['mitralValve', 'lungVeins'],
    name: 'Stiff heart muscle',
    lesson: 'diastolic-dysfunction',
    control: 'lv_stiffness',
    summary: 'The left ventricle squeezes normally but is too stiff to fill well (as in heart failure with preserved ejection fraction).',
    mechanism: [
      'A stiffer wall needs more pressure to fill to the same volume [@esc2021hf].',
      'The ventricle fills less (smaller end-diastolic volume), so it ejects less blood.',
      'Ejection fraction stays **preserved**: the problem is filling, not squeezing.',
    ],
    watch: ['edv', 'pPu', 'co', 'ef'],
    levels: [
      { label: 'Mild', value: 2, check: { ef: 'preserved' }, graded: false },
      { label: 'Moderate', value: 3, check: { ef: 'preserved' }, graded: false },
      { label: 'Severe', value: 5, check: { ef: 'preserved' }, graded: false },
    ],
  },
  {
    id: 'aortic-stenosis',
    closeups: ['aorticValve', 'aorta'],
    name: 'Narrow aortic valve',
    lesson: 'aortic-stenosis',
    control: 'aortic_valve_resistance',
    summary: 'A stiff, narrowed outflow valve: the left ventricle must push harder to force blood into the aorta.',
    mechanism: [
      'Narrow valve → a large pressure drop across it while blood is ejected (the **mean gradient**) [@baumgartner2017].',
      'The ventricle must generate far more pressure than reaches the aorta.',
      'Less blood gets through: stroke volume and blood pressure fall.',
    ],
    watch: ['avGrad', 'bp', 'sv', 'ef'],
    levels: [
      { label: 'Mild', value: 2.5, check: { key: 'avGrad', min: 10, max: 20 }, graded: true, source: 'baumgartner2017' },
      { label: 'Moderate', value: 5, check: { key: 'avGrad', min: 20, max: 40 }, graded: true, source: 'baumgartner2017' },
      { label: 'Severe', value: 12, check: { key: 'avGrad', min: 40 }, graded: true, source: 'baumgartner2017' },
    ],
  },
  {
    id: 'mitral-stenosis',
    closeups: ['mitralValve', 'lungVeins'],
    name: 'Narrow mitral valve',
    lesson: 'mitral-stenosis',
    control: 'mitral_valve_resistance',
    summary: 'A narrowed inflow valve: blood struggles to get from the lungs into the left ventricle.',
    mechanism: [
      'Narrow valve → pressure builds up behind it, in the left atrium and lung veins.',
      'The left ventricle under-fills (smaller end-diastolic volume).',
      'Less filling → less blood pumped out: cardiac output and blood pressure fall.',
    ],
    watch: ['mvGrad', 'pPu', 'edv', 'co'],
    note: 'Guidelines grade mitral stenosis by valve area (severe ≤1.5 cm²) [@esc2025vhd], which the model does not have; these steps are illustrative.',
    levels: [
      { label: 'Mild', value: 2, check: { key: 'mvGrad', min: 4 }, graded: false },
      { label: 'Moderate', value: 3, check: { key: 'mvGrad', min: 6 }, graded: false },
      { label: 'Severe', value: 5, check: { key: 'mvGrad', min: 8 }, graded: false },
    ],
  },
  {
    id: 'pulmonary-hypertension',
    closeups: ['lungArteries', 'veins'],
    name: 'Lung blood pressure',
    lesson: 'pulmonary-hypertension',
    control: 'pulmonary_resistance',
    summary: 'High resistance in the lung vessels: the right ventricle must pump against a higher pressure.',
    mechanism: [
      'Narrowed lung vessels → higher **pulmonary vascular resistance** [@esc2022ph].',
      'Mean pulmonary artery pressure rises above 20 mmHg: the definition of pulmonary hypertension [@esc2022ph].',
      'Less blood crosses the lungs, so the left heart under-fills and cardiac output falls.',
    ],
    watch: ['mPAP', 'pvr', 'co', 'bp'],
    levels: [
      { label: 'Mild', value: 1.5, check: { key: 'mPAP', min: 20 }, graded: false },
      { label: 'Moderate', value: 2.5, check: { key: 'mPAP', min: 25 }, graded: false },
      { label: 'Severe', value: 4, check: { key: 'mPAP', min: 35 }, graded: false },
    ],
  },
  {
    id: 'blood-loss',
    closeups: ['veins', 'aorta'],
    name: 'Blood loss',
    lesson: 'blood-loss',
    control: 'blood_volume_change',
    summary: 'Less blood in the circulation, so the heart fills less.',
    mechanism: [
      'Less blood volume → lower filling pressure in the veins.',
      'The heart fills less (preload falls), so it pumps less [@openstaxPhysiology].',
      'Blood pressure falls. A real body fights this with reflexes the model does not have [@openstaxRegulation].',
    ],
    watch: ['bp', 'co', 'edv', 'sv'],
    levels: [
      { label: '200 mL', value: -200, check: { key: 'edv', max: 110 }, graded: false },
      { label: '400 mL', value: -400, check: { key: 'edv', max: 104 }, graded: false },
      { label: '600 mL', value: -600, check: { key: 'edv', max: 98 }, graded: false },
    ],
  },
];

export default CONDITIONS;

// Healthy-vs-now comparisons and trend charts: what each key shows.
export const TREND_KEYS = {
  bp: { label: 'Blood pressure', unit: 'mmHg', value: n => n.sys, value2: n => n.dia, digits: 0, thresholds: [{ value: 140, label: 'hypertension ≥140 systolic', source: 'esc2024htn' }] },
  sv: { label: 'Stroke volume', unit: 'mL', value: n => n.sv, digits: 0 },
  co: { label: 'Cardiac output', unit: 'L/min', value: n => n.co, digits: 2 },
  ef: { label: 'Ejection fraction', unit: '%', value: n => n.ef, digits: 0, thresholds: [{ value: 50, label: 'preserved ≥50', source: 'esc2021hf' }, { value: 40, label: 'reduced ≤40', source: 'esc2021hf' }] },
  edv: { label: 'LV end-diastolic volume', unit: 'mL', value: n => n.edv, digits: 0 },
  pPu: { label: 'Left filling pressure', unit: 'mmHg', value: n => n.pPu, digits: 1 },
  avGrad: { label: 'Aortic valve mean gradient', unit: 'mmHg', value: n => n.avGrad, digits: 0, thresholds: [{ value: 40, label: 'severe ≥40', source: 'baumgartner2017' }, { value: 20, label: 'moderate ≥20', source: 'baumgartner2017' }] },
  mvGrad: { label: 'Mitral valve mean gradient', unit: 'mmHg', value: n => n.mvGrad, digits: 1 },
  mPAP: { label: 'Mean lung artery pressure', unit: 'mmHg', value: n => n.mPAP, digits: 0, thresholds: [{ value: 20, label: 'PH >20', source: 'esc2022ph' }] },
  pvr: { label: 'Lung vascular resistance', unit: 'WU', value: n => n.pvr, digits: 1, thresholds: [{ value: 2, label: '>2 WU', source: 'esc2022ph' }] },
};
