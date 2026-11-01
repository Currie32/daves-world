// Guided tours of health conditions for the Human Body Model (first version,
// for education).
//
// Each condition is one model control moved away from normal. A tour is a
// list of steps; entering a step sets the 3D view, optionally moves the body
// to healthy or to the condition, and highlights one or two readouts as
// "healthy → now". Text markup: **bold**, [@key] cites lib/body/sources.js.
// Statements about the model describe directions of change, never numbers:
// the live readouts show the numbers.
//
// Step fields: title, text, view (see VIEWS), do ('healthy' | 'disease'),
// speed (playback speed once the change has finished), key (TREND_KEYS).
//
// Severity steps (`levels`) land, once the model settles, in the category
// they are named after; checked against the real engine in
// conditions.test.js. `graded: false` steps are illustrative.
// `check` kinds: { bp }, { ef }, { key, min?, max? } on beatNumbers() fields.

export const VIEWS = {
  body: 'The whole body',
  chest: 'The heart in the chest',
  heart: 'Inside the heart',
  'heart-compare': 'Healthy heart beside this heart',
  'valve-aortic': 'The aortic valve, close up',
  'valve-mitral': 'The mitral valve, close up',
  artery: 'Inside a small artery of the body',
  'lung-artery': 'Inside a small artery of the lungs',
  proteins: 'Heart muscle proteins',
};

const CONDITIONS = [
  {
    id: 'heartbeat',
    name: 'Healthy heart',
    summary: 'How one heartbeat works, from the whole body down to the proteins.',
    watch: ['bp', 'co', 'ef', 'edv'],
    tour: [
      {
        title: 'Two pumps side by side',
        view: 'chest',
        do: 'healthy',
        speed: 1,
        text: 'Your heart is two pumps. The **right ventricle** pushes oxygen-poor blood to the lungs; the **left ventricle** pushes oxygen-rich blood into the aorta and on to the rest of the body [@openstaxCycle]. The heart here is a real measured heart shape, beating with the model’s volumes.',
        key: ['co'],
      },
      {
        title: 'Four chambers, four valves',
        view: 'heart',
        speed: 0.25,
        text: 'Cut open along its length, you can see both ventricles (red: left, blue: right). Each beat has two halves: **systole**, when the heart contracts and pumps, and **diastole**, when it relaxes and fills [@openstaxCycle]. Valve rings turn green while blood flows through them; the arrows show the jets. Playback is slowed to a quarter.',
      },
      {
        title: 'Filling',
        view: 'valve-mitral',
        speed: 0.25,
        text: 'In diastole the mitral valve opens and blood flows from the lungs into the relaxed left ventricle. The largest volume it reaches is the **end-diastolic volume** [@openstaxCycle].',
        key: ['edv'],
      },
      {
        title: 'Ejection',
        view: 'valve-aortic',
        speed: 0.25,
        text: 'In systole, once the ventricle’s pressure rises above the aorta’s, the aortic valve is pushed open and blood is ejected [@openstaxCycle]. The peak pressure in the aorta is the top blood-pressure number; the volume ejected is the **stroke volume**.',
        key: ['bp', 'sv'],
      },
      {
        title: 'Out to the body',
        view: 'body',
        speed: 1,
        text: 'Cardiac output is heart rate × stroke volume [@openstaxPhysiology]. Arteries carry it to the body and veins bring it back. Vessel colours show pressure: arteries pulse with every beat; veins stay at low pressure.',
        key: ['co'],
      },
      {
        title: 'Into the smallest arteries',
        view: 'artery',
        speed: 1,
        text: 'Arterioles, the smallest arteries, average 30 micrometres or less across and cause a substantial drop in blood pressure [@openstaxVessels]. Red blood cells are biconcave discs about 7–8 µm wide [@openstaxRbc], drawn here with their measured shape [@evansFung1972].',
      },
      {
        title: 'Down to the proteins',
        view: 'proteins',
        speed: 1,
        text: 'Inside each heart muscle cell, calcium binds troponin and moves tropomyosin off actin so myosin can pull: that is the contraction [@openstaxCardiacMuscle]. These are measured structures without and with calcium [@yamada2020]; the switch follows the model’s timing only (the model has no calcium).',
      },
    ],
  },
  {
    id: 'hypertension',
    name: 'High blood pressure',
    control: 'systemic_resistance',
    summary: 'Narrowed small arteries raise the pressure the heart pumps against.',
    watch: ['bp', 'sv', 'ef', 'co'],
    note: 'Every step meets the ESC 2024 definition of hypertension (≥140/90) [@esc2024htn]; mild/moderate/severe are illustrative.',
    levels: [
      { label: 'Mild', value: 1.5, check: { bp: 'hypertension', key: 'sys', max: 140 }, graded: false },
      { label: 'Moderate', value: 1.8, check: { bp: 'hypertension', key: 'sys', min: 140 }, graded: false },
      { label: 'Severe', value: 2.2, check: { bp: 'hypertension', key: 'sys', min: 160 }, graded: false },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'body',
        do: 'healthy',
        speed: 1,
        text: 'Hypertension is office blood pressure of **140/90 mmHg or more**; 120/70 up to that is "elevated" [@esc2024htn]. It usually causes no symptoms, which is why it is measured rather than felt.',
        key: ['bp'],
      },
      {
        title: 'The small arteries narrow',
        view: 'artery',
        do: 'disease',
        speed: 1,
        text: 'The lower artery has narrowed (the dashed lines show its healthy width). Resistance to flow rises with the fourth power of narrowing: halve the radius and resistance goes up 16 times [@openstaxFlow]. Here the radius shrinks by under a fifth, which is enough to more than double the resistance: compare the two openings end-on. Cells squeeze through a smaller opening.',
        key: ['bp'],
      },
      {
        title: 'Pressure builds up behind them',
        view: 'body',
        speed: 1,
        text: 'With the outflow narrowed, pressure rises in all the arteries upstream. The arteries in the body turn a darker red: higher pressure.',
        key: ['bp'],
      },
      {
        title: 'The heart pushes harder',
        view: 'heart-compare',
        speed: 1,
        text: 'The left ventricle must now develop more pressure to open the aortic valve, a higher **afterload** [@openstaxPhysiology]. It ejects a little less each beat, so it stays a little fuller. Compare it with the healthy heart on the left.',
        key: ['sv', 'ef'],
      },
      {
        title: 'What is missing',
        view: 'chest',
        speed: 1,
        text: 'A real body senses pressure and adjusts heart rate and vessel tone through nerves and hormones [@openstaxRegulation]; real hypertension also develops over years, changing the heart and vessels. This model has none of that: it shows the physics of a narrowed circulation alone.',
      },
    ],
  },
  {
    id: 'hfref',
    name: 'Weak heart muscle',
    control: 'lv_contractility',
    summary: 'A weaker left ventricle ejects less of its blood each beat (heart failure with reduced ejection fraction).',
    watch: ['ef', 'edv', 'co', 'pPu'],
    levels: [
      { label: 'Mildly reduced EF', value: 0.45, check: { ef: 'mildly_reduced' }, graded: true, source: 'esc2021hf' },
      { label: 'Reduced EF', value: 0.3, check: { ef: 'reduced' }, graded: true, source: 'esc2021hf' },
      { label: 'Severe', value: 0.2, check: { ef: 'reduced', key: 'ef', max: 30 }, graded: false },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'chest',
        do: 'healthy',
        speed: 1,
        text: 'Heart failure is grouped by **ejection fraction**, the share of the blood in the ventricle that each beat pushes out: reduced (≤40%), mildly reduced (41–49%) or preserved (≥50%). A diagnosis also needs symptoms and signs [@esc2021hf].',
        key: ['ef'],
      },
      {
        title: 'The muscle weakens',
        view: 'heart-compare',
        do: 'disease',
        speed: 1,
        text: 'The right-hand heart’s muscle is weakened. A weaker contraction ejects less blood and leaves more behind [@openstaxPhysiology], so the ventricle is bigger and moves less: compare it with the white outline of the healthy heart.',
        key: ['ef', 'edv'],
      },
      {
        title: 'A weaker jet',
        view: 'heart-compare',
        speed: 0.25,
        text: 'Slowed down, compare the white outflow jets leaving each heart through the aortic valve (arrow length ∝ flow). The weak heart’s jet is shorter: less blood leaves with each beat, so less reaches the body.',
        key: ['sv', 'co'],
      },
      {
        title: 'Blood backs up into the lungs',
        view: 'chest',
        speed: 1,
        text: 'Blood that the left ventricle fails to move backs up behind it, raising pressure in the lung veins. In people this congestion causes breathlessness [@esc2021hf]. (The model’s filling pressures are lower than typical measured values, so watch the direction, not the number.)',
        key: ['pPu'],
      },
      {
        title: 'What is missing',
        view: 'body',
        speed: 1,
        text: 'The body would raise heart rate and retain fluid to compensate [@openstaxRegulation]; the model does not. The 3D heart is fitted from 630 healthy hearts, so a severely failing heart’s shape can only be approximated.',
      },
    ],
  },
  {
    id: 'hfpef',
    name: 'Stiff heart muscle',
    control: 'lv_stiffness',
    summary: 'The left ventricle squeezes normally but is too stiff to fill well.',
    watch: ['edv', 'pPu', 'co', 'ef'],
    levels: [
      { label: 'Mild', value: 2, check: { ef: 'preserved' }, graded: false },
      { label: 'Moderate', value: 3, check: { ef: 'preserved' }, graded: false },
      { label: 'Severe', value: 5, check: { ef: 'preserved' }, graded: false },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'chest',
        do: 'healthy',
        speed: 1,
        text: 'Heart failure can happen with a **preserved** ejection fraction (≥50%). Then guidelines look for evidence that the ventricle relaxes or fills abnormally, such as **raised filling pressures** [@esc2021hf].',
        key: ['ef'],
      },
      {
        title: 'A stiff wall fills less',
        view: 'heart-compare',
        do: 'disease',
        speed: 1,
        text: 'The right-hand heart’s wall is stiffer. It needs more pressure to fill, so it fills less and stays smaller. It still squeezes out the same share of what it holds.',
        key: ['edv', 'ef'],
      },
      {
        title: 'Filling is harder',
        view: 'chest',
        speed: 1,
        text: 'Blood still flows in through the mitral valve, but against a stiffer ventricle. Pressure behind it, in the lung veins, rises (see the colour key): the raised filling pressure the guidelines look for [@esc2021hf].',
        key: ['pPu'],
      },
      {
        title: 'Less out to the body',
        view: 'body',
        speed: 1,
        text: 'Less filling means less blood out each beat and a lower cardiac output, even though the ejection fraction looks normal. The body’s compensations are not in the model [@openstaxRegulation].',
        key: ['co', 'sv'],
      },
    ],
  },
  {
    id: 'aortic-stenosis',
    name: 'Narrow aortic valve',
    control: 'aortic_valve_resistance',
    summary: 'A stiff, narrowed outflow valve: the left ventricle must push harder.',
    watch: ['avGrad', 'avJet', 'bp', 'sv'],
    levels: [
      { label: 'Mild', value: 2, check: { key: 'avGrad', min: 10, max: 20 }, graded: true, source: 'baumgartner2017' },
      { label: 'Moderate', value: 4, check: { key: 'avGrad', min: 20, max: 40 }, graded: true, source: 'baumgartner2017' },
      { label: 'Severe', value: 12, check: { key: 'avGrad', min: 40 }, graded: true, source: 'baumgartner2017' },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'valve-aortic',
        do: 'healthy',
        speed: 0.25,
        text: 'The aortic valve lets blood out of the left ventricle. In **aortic stenosis** it becomes stiff and narrow. It is graded with ultrasound: severe means a jet of **4 m/s or faster** or an average pressure drop across the valve of **40 mmHg or more** [@baumgartner2017]. This is a healthy valve, slowed down.',
        key: ['avJet', 'avGrad'],
      },
      {
        title: 'The valve narrows',
        view: 'valve-aortic',
        do: 'disease',
        speed: 0.25,
        text: 'The valve has narrowed (the white ring shows how wide a healthy one opens). Forcing the same blood through a smaller opening makes it faster, and a large pressure drop builds across the valve. The jet speed comes from the pressure drop (ΔP = 4v²) [@baumgartner2017].',
        key: ['avJet', 'avGrad'],
      },
      {
        title: 'The ventricle works harder',
        view: 'heart-compare',
        speed: 1,
        text: 'To push blood through, the left ventricle must generate far more pressure than reaches the aorta. Compare the two hearts: the narrowed one ejects less and stays fuller.',
        key: ['lvPeak', 'bp'],
      },
      {
        title: 'Less reaches the body',
        view: 'body',
        speed: 1,
        text: 'Less blood gets through each beat, so blood pressure in the body falls a little. In this model the valve is a resistance rather than an opening, and nothing compensates [@openstaxRegulation].',
        key: ['sv', 'bp'],
      },
    ],
  },
  {
    id: 'mitral-stenosis',
    name: 'Narrow mitral valve',
    control: 'mitral_valve_resistance',
    summary: 'A narrowed inflow valve: blood struggles to get from the lungs into the left ventricle.',
    watch: ['mvGrad', 'pPu', 'edv', 'co'],
    note: 'Guidelines grade mitral stenosis by valve area (severe ≤1.5 cm²) [@esc2025vhd], which the model does not have; these steps are illustrative.',
    levels: [
      { label: 'Mild', value: 2, check: { key: 'mvGrad', min: 4 }, graded: false },
      { label: 'Moderate', value: 3.5, check: { key: 'mvGrad', min: 6 }, graded: false },
      { label: 'Severe', value: 6, check: { key: 'mvGrad', min: 8 }, graded: false },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'valve-mitral',
        do: 'healthy',
        speed: 0.25,
        text: 'The mitral valve lets blood from the lungs into the left ventricle. In **mitral stenosis** it narrows; it is called clinically significant when its area is **1.5 cm² or less** [@esc2025vhd]. This is a healthy valve, slowed down.',
        key: ['mvGrad'],
      },
      {
        title: 'The valve narrows',
        view: 'valve-mitral',
        do: 'disease',
        speed: 0.25,
        text: 'The valve has narrowed (the white ring shows how wide a healthy one opens). Blood needs a bigger pressure difference to get through.',
        key: ['mvGrad', 'pPu'],
      },
      {
        title: 'The ventricle under-fills',
        view: 'heart-compare',
        speed: 1,
        text: 'With less blood getting in, the left ventricle fills less and so pumps less. Compare it with the healthy heart.',
        key: ['edv', 'sv'],
      },
      {
        title: 'Pressure backs up into the lungs',
        view: 'chest',
        speed: 1,
        text: 'Pressure builds behind the valve, in the lung veins, while output to the body falls. Pushed to extremes the model’s pressures become unsurvivable, because nothing in it compensates: a limit of the model, not of physiology.',
        key: ['pPu', 'co'],
      },
    ],
  },
  {
    id: 'pulmonary-hypertension',
    name: 'Lung blood pressure',
    control: 'pulmonary_resistance',
    summary: 'High resistance in the lung vessels overloads the right ventricle.',
    watch: ['mPAP', 'pvr', 'co', 'bp'],
    levels: [
      { label: 'Mild', value: 1.7, check: { key: 'mPAP', min: 20 }, graded: false },
      { label: 'Moderate', value: 2.5, check: { key: 'mPAP', min: 25 }, graded: false },
      { label: 'Severe', value: 4, check: { key: 'mPAP', min: 35 }, graded: false },
    ],
    tour: [
      {
        title: 'What it is',
        view: 'chest',
        do: 'healthy',
        speed: 1,
        text: '**Pulmonary hypertension** is a mean pressure in the lung artery above **20 mmHg** at rest [@esc2022ph]. The right ventricle, a thin-walled pump built for low pressure, has to push blood through the lungs against it.',
        key: ['mPAP'],
      },
      {
        title: 'The lung arteries narrow',
        view: 'lung-artery',
        do: 'disease',
        speed: 1,
        text: 'The lower artery has narrowed (dashed lines: healthy width). As in the body, resistance rises with the fourth power of narrowing [@openstaxFlow], so a modest narrowing raises lung resistance a lot.',
        key: ['mPAP', 'pvr'],
      },
      {
        title: 'The right ventricle pushes harder',
        view: 'heart-compare',
        speed: 1,
        text: 'The right ventricle (blue) must generate much higher pressure to get blood through the lungs. Compare its peak pressure with healthy.',
        key: ['rvPeak', 'mPAP'],
      },
      {
        title: 'The left side gets less',
        view: 'body',
        speed: 1,
        text: 'Less blood crosses the lungs, so the left ventricle has less to pump and output to the body falls. (The published model’s normal lung resistance already sits slightly above the guideline’s 2 Wood-unit limit [@smith2004].)',
        key: ['co', 'bp'],
      },
    ],
  },
  {
    id: 'blood-loss',
    name: 'Blood loss',
    control: 'blood_volume_change',
    summary: 'Less blood in the circulation, so the heart fills less.',
    watch: ['bp', 'co', 'edv', 'sv'],
    levels: [
      { label: '200 mL', value: -200, check: { key: 'edv', max: 117 }, graded: false },
      { label: '400 mL', value: -400, check: { key: 'edv', max: 113 }, graded: false },
      { label: '600 mL', value: -600, check: { key: 'edv', max: 109 }, graded: false },
    ],
    tour: [
      {
        title: 'Losing blood',
        view: 'body',
        do: 'disease',
        speed: 1,
        text: 'Blood has been removed (how much is set by the severity below). With less blood in them the veins’ pressure drops: see the colour key.',
        key: ['pVc', 'bp'],
      },
      {
        title: 'The heart fills less',
        view: 'heart-compare',
        speed: 1,
        text: 'Less blood returns to the heart, so it fills less (lower **preload**) and pumps less each beat [@openstaxPhysiology]. Compare it with the healthy heart.',
        key: ['edv', 'sv'],
      },
      {
        title: 'What a real body does',
        view: 'body',
        speed: 1,
        text: '**This is where the model differs most from a person.** After blood loss, baroreceptors trigger nerves that raise heart rate and constrict vessels, and hormones make the kidneys keep water [@openstaxRegulation]. The model has none of this, so here pressure simply falls.',
        key: ['bp', 'co'],
      },
    ],
  },
];

export default CONDITIONS;

// Readouts used in tours and charts: what each key shows.
export const TREND_KEYS = {
  bp: { label: 'Blood pressure', unit: 'mmHg', value: n => n.sys, value2: n => n.dia, digits: 0, thresholds: [{ value: 140, label: 'hypertension ≥140 systolic', source: 'esc2024htn' }] },
  sv: { label: 'Stroke volume', unit: 'mL', value: n => n.sv, digits: 0 },
  co: { label: 'Cardiac output', unit: 'L/min', value: n => n.co, digits: 2 },
  ef: { label: 'Ejection fraction', unit: '%', value: n => n.ef, digits: 0, thresholds: [{ value: 50, label: 'preserved ≥50', source: 'esc2021hf' }, { value: 40, label: 'reduced ≤40', source: 'esc2021hf' }] },
  edv: { label: 'Left ventricle when full', unit: 'mL', value: n => n.edv, digits: 0 },
  pPu: { label: 'Lung-vein pressure', unit: 'mmHg', value: n => n.pPu, digits: 1 },
  avGrad: { label: 'Pressure drop across aortic valve', unit: 'mmHg', value: n => n.avGrad, digits: 0, thresholds: [{ value: 40, label: 'severe ≥40', source: 'baumgartner2017' }, { value: 20, label: 'moderate ≥20', source: 'baumgartner2017' }] },
  mvGrad: { label: 'Pressure drop across mitral valve', unit: 'mmHg', value: n => n.mvGrad, digits: 1 },
  mPAP: { label: 'Lung artery pressure (mean)', unit: 'mmHg', value: n => n.mPAP, digits: 0, thresholds: [{ value: 20, label: 'PH >20', source: 'esc2022ph' }] },
  pVc: { label: 'Vein pressure', unit: 'mmHg', value: n => n.pVc, digits: 1 },
  lvPeak: { label: 'Peak left-ventricle pressure', unit: 'mmHg', value: n => n.lvPeak, digits: 0 },
  rvPeak: { label: 'Peak right-ventricle pressure', unit: 'mmHg', value: n => n.rvPeak, digits: 0 },
  avJet: { label: 'Aortic jet speed', unit: 'm/s', value: n => n.avJet, digits: 1, thresholds: [{ value: 4, label: 'severe ≥4', source: 'baumgartner2017' }] },
  pvr: { label: 'Lung vascular resistance', unit: 'WU', value: n => n.pvr, digits: 1, thresholds: [{ value: 2, label: '>2 WU', source: 'esc2022ph' }] },
};
