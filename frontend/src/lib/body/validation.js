// What the model is, what it leaves out, and how it has been checked. Keep in
// sync with science/README.md and the engine tests.

export const MODEL = {
  name: 'Minimal closed-loop circulation (Smith et al. 2004)',
  citation: 'Smith BW, Chase JG, Nokes RI, Shaw GM, Wake G. Minimal haemodynamic system model including ventricular interaction and valve dynamics. Med Eng Phys 2004;26:131–139.',
  doi: '10.1016/j.medengphy.2003.10.001',
  cellml: 'https://models.physiomeproject.org/workspace/smith_chase_nokes_shaw_wake_2004',
};

export const NORMAL_RANGES = {
  lv_edv_ml: { men: [62, 150], women: [46, 106] },
  lv_esv_ml: { men: [21, 61], women: [14, 42] },
  lv_ef_percent: { men: [52, 72], women: [54, 74] },
  source: 'Lang RM et al. Eur Heart J Cardiovasc Imaging 2015;16:233–271, Table 2',
  doi: '10.1093/ehjci/jev014',
};

export const CHECKS = [
  { status: 'pass', what: 'Matches the official CellML model', detail: 'Solved independently in Julia (equations generated from the curated model file). Largest difference over 10 beats: about one part in a billion.' },
  { status: 'pass', what: 'Physical laws', detail: 'Blood volume conserved; no backward flow through closed valves; septum in force balance; ventricles relax to their passive curve; settles into a steady beat.' },
  { status: 'pass', what: 'Normal adult heart volumes', detail: 'At rest: LV end-diastolic volume 112 mL, end-systolic 46 mL, ejection fraction 59%, all inside the normal ranges of Lang et al. 2015.' },
  { status: 'pass', what: 'Published baseline blood pressure', detail: 'Steady state 116.5/79 mmHg vs 120/80 reported by the authors (within 5%).' },
  { status: 'discrepancy', what: 'Published response to doubled systemic resistance', detail: 'Authors report 165/130 mmHg; their published parameters give 176/144. Not reproducible from any parameter set they published.' },
  { status: 'discrepancy', what: 'Published response to chest pressure 0 mmHg', detail: 'Authors report cardiac output −9%; their published parameters give −19%.' },
];

export const NOT_INCLUDED = [
  'Reflexes (baroreflex): heart rate and vessel tone do not respond to blood pressure, so responses to blood loss or hypertension are not physiological yet.',
  'Heart rate is fixed at 60 beats/min (the published model uses 80; only the beat period is changed).',
  'Atria are not modelled separately; there is no atrial contraction.',
  'Breathing, gravity and posture.',
  'Individual organs and their blood flow; coronary circulation.',
  'Unstressed blood volume (only the 1500 mL that stretches the vessels is modelled).',
];
