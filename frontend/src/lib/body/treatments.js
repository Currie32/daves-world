// Blood-pressure medicines for the Human Body Model's treatment step: where
// each class acts (molecule to body) and the one model control it moves.
// Lever values were calibrated against the real engine so that each drug, on
// its own, lowers the settled systolic pressure of the 'Moderate' high blood
// pressure state by the trial average of 9.1 mmHg (treatments.test.js checks
// this). `systemic_resistance` levers are multipliers on the condition's
// value; `blood_volume_change` and `heart_rate` levers are absolute values.
// Text markup as in conditions.js: **bold**, [@key] cites sources.js.

export const TREATMENTS = [
  {
    id: 'thiazide',
    name: 'Thiazide diuretic',
    short: 'Thiazide',
    target: 'kidney tubules',
    mechanism: 'Diuretics increase water loss by interfering with the recapture of solutes and water from the forming urine [@openstaxKidneyHormones]: less blood volume, so the heart fills a little less and pressure falls.',
    view: 'body',
    levels: ['organ', 'system', 'body'],
    lever: { control: 'blood_volume_change', value: -386 },
  },
  {
    id: 'ace-inhibitor',
    name: 'ACE inhibitor',
    short: 'ACE inhibitor',
    target: 'angiotensin-converting enzyme',
    mechanism: 'Blocks ACE, so less angiotensin II, “a powerful vasoconstrictor”, is made [@openstaxRegulation][@pdb1o86]: small arteries relax.',
    view: 'molecule-ace',
    levels: ['molecule', 'cell', 'tissue', 'system', 'body'],
    lever: { control: 'systemic_resistance', value: 0.899 },
  },
  {
    id: 'arb',
    name: 'Angiotensin receptor blocker',
    short: 'Receptor blocker',
    target: 'angiotensin II type 1 receptor',
    mechanism: 'Sits in the receptor’s pocket so angiotensin II cannot dock [@pdb4zud]: smooth muscle stays relaxed.',
    view: 'molecule-at1r',
    levels: ['molecule', 'cell', 'tissue', 'system', 'body'],
    lever: { control: 'systemic_resistance', value: 0.899 },
  },
  {
    id: 'ccb',
    name: 'Calcium-channel blocker',
    short: 'Calcium-channel blocker',
    target: 'L-type calcium channel',
    mechanism: 'Binds the calcium channel and blocks or slows calcium entry [@openstaxPhysiology][@pdb8we8]; smooth muscle contraction depends mostly on calcium entering from outside [@openstaxSmoothMuscle], so arteries relax.',
    view: 'molecule-cav',
    levels: ['molecule', 'cell', 'tissue', 'system', 'body'],
    lever: { control: 'systemic_resistance', value: 0.899 },
  },
  {
    id: 'beta-blocker',
    name: 'Beta blocker',
    short: 'Beta blocker',
    target: 'β1 receptors on the heart',
    mechanism: 'Blocks the heart’s adrenaline receptors, slowing the heart rate [@openstaxPhysiology]: less blood pumped per minute.',
    view: 'heart-compare',
    levels: ['molecule', 'cell', 'organ', 'system', 'body'],
    lever: { control: 'heart_rate', value: 52.7 },
  },
];

/** Placebo-adjusted average fall in blood pressure for one drug at standard dose, mmHg. */
export const TRIAL_AVERAGE = { sys: 9.1, dia: 5.5, source: 'law2003' };

/**
 * `baseTargets` (control values of the untreated state) with every selected
 * drug's lever applied, clamped to the control ranges in `controls` (the
 * engine's metadata.controls: [{ key, min, max }]).
 */
export function treatmentTargets(baseTargets, selectedIds, controls = []) {
  const out = { ...baseTargets };
  for (const id of selectedIds) {
    const t = TREATMENTS.find(x => x.id === id);
    if (!t) continue;
    const { control, value } = t.lever;
    out[control] = control === 'systemic_resistance' ? out[control] * value : value;
  }
  for (const c of controls) if (c.key in out) out[c.key] = Math.min(c.max, Math.max(c.min, out[c.key]));
  return out;
}
