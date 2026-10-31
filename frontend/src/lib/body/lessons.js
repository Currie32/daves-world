// Guided lessons for the Human Body Model.
//
// Text markup: [@key] cites lib/body/sources.js, **bold**. Statements about
// medicine are cited; statements about the model never quote numbers — the
// live readouts (`measures`) show what the model computes right now.
//
// Step actions: { label, set: {controlKey: value}, reset: true (all
// conditions back to normal first), speed: n (fast-forward so the body
// settles) }.
// `measures` highlights readouts: bp, ef, sv, co, edv, esv, avGrad, mvGrad,
// mPAP, pvr, pPu.

const NORMAL = { label: 'Back to normal', reset: true, speed: 20 };

const LESSONS = [
  {
    id: 'heartbeat',
    title: 'How one heartbeat works',
    kind: 'basics',
    summary: 'The four phases of a beat, and where blood pressure, stroke volume and ejection fraction come from.',
    steps: [
      {
        text: 'Your heart is two pumps side by side. The **right ventricle** pushes oxygen-poor blood into the pulmonary trunk and lungs; the **left ventricle** pushes oxygen-rich blood into the aorta and the rest of the body [@openstaxCycle]. In the 3D body, red vessels carry blood away from the left heart and blue vessels return it.',
        actions: [{ label: 'Start from normal', reset: true, speed: 20 }],
      },
      {
        text: 'Every beat has two halves: **systole**, when the heart contracts and pumps, and **diastole**, when it relaxes and fills [@openstaxCycle]. Slow the simulation down so you can follow one beat.',
        actions: [{ label: 'Slow to ¼ speed', speed: 0.25 }],
        watch: 'The heart in the 3D body, and the dot running around the pressure–volume loop.',
      },
      {
        text: '**Filling.** The left ventricle is relaxed and the mitral valve is open, so blood flows in from the lungs at low pressure. On the pressure–volume loop this is the **bottom edge**, moving right. The largest volume reached is the **end-diastolic volume (EDV)** [@openstaxCycle].',
        watch: 'Bottom edge of the pressure–volume loop.',
        measures: ['edv'],
      },
      {
        text: '**Isovolumic contraction.** The muscle starts to contract while both valves are shut, so pressure climbs steeply but volume cannot change: the **right edge** of the loop, straight up [@openstaxCycle].',
        watch: 'Right edge of the loop.',
      },
      {
        text: '**Ejection.** Once ventricular pressure exceeds the pressure in the aorta, the aortic valve is pushed open and blood is ejected [@openstaxCycle]: the **top edge** of the loop, moving left. The peak aortic pressure is the top blood-pressure number (systolic); the lowest, just before the next ejection, is the bottom number (diastolic).',
        watch: 'Top edge of the loop, and the aortic trace in Pressures.',
        measures: ['bp'],
      },
      {
        text: '**Isovolumic relaxation.** The aortic valve closes, the muscle relaxes with both valves shut, and pressure falls at constant volume [@openstaxCycle]: the **left edge**. The smallest volume is the **end-systolic volume (ESV)**. Stroke volume = EDV − ESV [@openstaxCycle]; cardiac output = heart rate × stroke volume [@openstaxPhysiology]; ejection fraction = stroke volume ÷ EDV.',
        measures: ['esv', 'sv', 'co', 'ef'],
      },
      {
        text: 'A note on the numbers: the model reports pressure **inside the aorta**. A blood-pressure cuff measures the arm, and aortic systolic pressure is usually lower than the arm reading, by an amount that varies between people [@mceniery2014]. Guideline thresholds are written for cuff readings.',
        actions: [{ label: 'Back to normal speed', speed: 1 }],
      },
    ],
  },
  {
    id: 'hypertension',
    title: 'Hypertension (high blood pressure)',
    kind: 'disease',
    control: 'systemic_resistance',
    summary: 'Narrowed small arteries raise the pressure the heart must pump against.',
    steps: [
      {
        text: 'European guidelines classify office blood pressure as **non-elevated** (<120/70), **elevated** (120/70 to <140/90) or **hypertension** (≥140/90) [@esc2024htn]. US guidelines aim to keep blood pressure below 130/80 for all adults [@us2025htn]. The readout on the right applies the European categories to the model, live.',
        actions: [NORMAL],
        measures: ['bp'],
      },
      {
        text: 'One cause of high pressure is narrowing of the small arteries, which raises **systemic vascular resistance**. That increases **afterload**: the tension the ventricle must develop to pump against the resistance of the vessels [@openstaxPhysiology]. Raise the resistance by half.',
        actions: [{ label: 'Resistance 1.5×', reset: true, set: { systemic_resistance: 1.5 }, speed: 20 }],
        watch: 'Blood pressure and its category; the artery colour in the 3D body.',
        measures: ['bp'],
      },
      {
        text: 'Now double it. Watch the pressure–volume loop rise (the ventricle must generate more pressure to open the aortic valve) and the stroke volume fall.',
        actions: [{ label: 'Resistance 2×', reset: true, set: { systemic_resistance: 2 }, speed: 20 }],
        measures: ['bp', 'sv', 'ef'],
      },
      {
        text: '**What the model leaves out.** A real body senses pressure with baroreceptors and adjusts heart rate, contraction strength and vessel tone through the nervous system [@openstaxRegulation]. This model has no such reflexes, so its pressures are those of a heart and vessels left to the physics alone. The responses have not been checked against patient data (see "Model & validation").',
        actions: [NORMAL],
      },
    ],
  },
  {
    id: 'systolic-hf',
    title: 'Systolic heart failure (weak pump)',
    kind: 'disease',
    control: 'lv_contractility',
    summary: 'A weaker left ventricle ejects less of its blood each beat.',
    steps: [
      {
        text: 'Heart failure guidelines group patients by ejection fraction: **reduced** (≤40%), **mildly reduced** (41–49%) or **preserved** (≥50%) [@esc2021hf]. A diagnosis also needs symptoms and signs; the ejection fraction alone is not heart failure [@esc2021hf].',
        actions: [NORMAL],
        measures: ['ef'],
      },
      {
        text: 'The model weakens the left ventricle by lowering its contractility. The more forceful the contraction, the larger the stroke volume and the smaller the end-systolic volume [@openstaxPhysiology], so expect the opposite here.',
        actions: [
          { label: 'Contractility 0.6×', reset: true, set: { lv_contractility: 0.6 }, speed: 20 },
          { label: '0.4×', reset: true, set: { lv_contractility: 0.4 }, speed: 20 },
        ],
        watch: 'Ejection fraction category; the pressure–volume loop shifting right and narrowing.',
        measures: ['ef', 'sv', 'esv', 'edv', 'co'],
      },
      {
        text: 'Blood that the left ventricle fails to eject backs up behind it. Watch the pressure in the lung veins (left-heart filling pressure) rise.',
        measures: ['pPu'],
      },
      {
        text: 'The 3D heart is fitted to these volumes from 630 healthy hearts. When the note under the body says the shape is outside healthy variation, real failing hearts with these volumes look different from any healthy heart, and the atlas cannot show how.',
      },
      {
        text: '**What the model leaves out.** When cardiac output falls, the body raises heart rate and contraction through sympathetic nerves and retains fluid through hormones [@openstaxRegulation]. None of this is in the model, so it shows the weak pump without the body’s compensation.',
        actions: [NORMAL],
      },
    ],
  },
  {
    id: 'diastolic-dysfunction',
    title: 'Stiff ventricle (diastolic dysfunction)',
    kind: 'disease',
    control: 'lv_stiffness',
    summary: 'The pump squeezes normally but fills poorly.',
    steps: [
      {
        text: 'Heart failure can occur with a **preserved** ejection fraction (≥50%). Besides symptoms, guidelines then require objective evidence of diastolic dysfunction or **raised left-ventricular filling pressures** [@esc2021hf]. A stiff ventricle needs higher pressure to fill to the same volume.',
        actions: [NORMAL],
        measures: ['ef'],
      },
      {
        text: 'Make the left ventricle stiffer. Watch the bottom edge of the pressure–volume loop steepen, the end-diastolic volume shrink, the ejection fraction stay in the preserved range, and the filling pressure (lung-vein pressure) rise: the raised filling pressure guidelines look for.',
        actions: [
          { label: 'Stiffness 3×', reset: true, set: { lv_stiffness: 3 }, speed: 20 },
          { label: '5×', reset: true, set: { lv_stiffness: 5 }, speed: 20 },
        ],
        measures: ['ef', 'edv', 'sv', 'pPu'],
      },
      {
        text: 'The same reflexes and hormones that would compensate in a person are absent from the model [@openstaxRegulation].',
        actions: [NORMAL],
      },
    ],
  },
  {
    id: 'aortic-stenosis',
    title: 'Aortic stenosis (narrowed outflow valve)',
    kind: 'disease',
    control: 'aortic_valve_resistance',
    summary: 'The left ventricle must push harder to force blood through a narrowed valve.',
    steps: [
      {
        text: 'Aortic stenosis is graded with echocardiography. **Severe** aortic stenosis means a peak jet velocity ≥4 m/s, a mean pressure gradient ≥40 mmHg, or a valve area <1.0 cm² [@baumgartner2017]. The mean gradient is the average of the instantaneous pressure difference across the valve over the ejection period [@baumgartner2017], which is exactly what the readout computes from the model.',
        actions: [NORMAL],
        measures: ['avGrad'],
      },
      {
        text: 'Narrow the valve. Watch left-ventricular pressure climb far above aortic pressure during ejection (Pressures chart), and the gradient cross the severe threshold.',
        actions: [
          { label: 'Valve resistance 10×', reset: true, set: { aortic_valve_resistance: 10 }, speed: 20 },
          { label: '25×', reset: true, set: { aortic_valve_resistance: 25 }, speed: 20 },
          { label: '40×', reset: true, set: { aortic_valve_resistance: 40 }, speed: 20 },
        ],
        measures: ['avGrad', 'bp', 'sv', 'ef'],
      },
      {
        text: 'The model represents the valve as a resistance, not as an opening with an area, and it does not compute jet velocity. Only the mean-gradient criterion can be applied to it.',
        actions: [NORMAL],
      },
    ],
  },
  {
    id: 'mitral-stenosis',
    title: 'Mitral stenosis (narrowed inflow valve)',
    kind: 'disease',
    control: 'mitral_valve_resistance',
    summary: 'Blood struggles to get from the lungs into the left ventricle.',
    steps: [
      {
        text: 'Guidelines call mitral stenosis clinically severe when the valve area is ≤1.5 cm² [@esc2025vhd]. The model has no valve area (it uses a resistance), so it cannot be graded by that criterion; the readout shows the pressure difference across the valve instead.',
        actions: [NORMAL],
        measures: ['mvGrad'],
      },
      {
        text: 'Narrow the mitral valve. Watch pressure build up behind it in the lung veins while the left ventricle fills less.',
        actions: [
          { label: 'Valve resistance 5×', reset: true, set: { mitral_valve_resistance: 5 }, speed: 20 },
          { label: '10×', reset: true, set: { mitral_valve_resistance: 10 }, speed: 20 },
        ],
        measures: ['mvGrad', 'pPu', 'edv', 'co'],
      },
      {
        text: 'Pushed much further, the model’s output collapses to blood pressures no patient could survive, because nothing in it compensates. Treat extreme slider settings as a limit of the model, not of physiology.',
        actions: [NORMAL],
      },
    ],
  },
  {
    id: 'pulmonary-hypertension',
    title: 'Pulmonary hypertension',
    kind: 'disease',
    control: 'pulmonary_resistance',
    summary: 'High resistance in the lung vessels overloads the right ventricle.',
    steps: [
      {
        text: 'Pulmonary hypertension is defined by a **mean pulmonary artery pressure >20 mmHg** at rest; the pre-capillary form also has a pulmonary vascular resistance (PVR) >2 Wood units [@esc2022ph]. The readouts compute both from the model.',
        actions: [NORMAL],
        measures: ['mPAP', 'pvr'],
      },
      {
        text: 'Check PVR at normal settings: the published model’s baseline lung resistance already sits above the guideline’s 2 Wood-unit limit, even though its pulmonary pressure is normal. That is a property of the source model’s parameters [@smith2004], shown here rather than hidden.',
        measures: ['pvr'],
      },
      {
        text: 'Raise the lung-vessel resistance and watch mean pulmonary pressure cross the definition, the right ventricle work harder, and output fall.',
        actions: [
          { label: 'Resistance 2×', reset: true, set: { pulmonary_resistance: 2 }, speed: 20 },
          { label: '3×', reset: true, set: { pulmonary_resistance: 3 }, speed: 20 },
        ],
        measures: ['mPAP', 'pvr', 'co'],
      },
      { text: 'Back to normal when you are done.', actions: [NORMAL] },
    ],
  },
  {
    id: 'blood-loss',
    title: 'Blood loss',
    kind: 'disease',
    control: 'blood_volume_change',
    summary: 'Less blood in the vessels means less filling and lower pressure.',
    steps: [
      {
        text: 'Remove blood and watch filling, stroke volume, cardiac output and blood pressure fall.',
        actions: [
          { label: 'Lose 300 mL', reset: true, set: { blood_volume_change: -300 }, speed: 20 },
          { label: 'Lose 600 mL', reset: true, set: { blood_volume_change: -600 }, speed: 20 },
        ],
        measures: ['bp', 'edv', 'sv', 'co'],
      },
      {
        text: '**This is where the model differs most from a person.** After blood loss, baroreceptors trigger sympathetic responses that raise cardiac output and constrict vessels, and hormones (renin–angiotensin–aldosterone, ADH) make the kidneys retain water [@openstaxRegulation]. The model has none of these, so in a real body the heart rate would climb and pressure would be defended.',
        actions: [NORMAL],
      },
    ],
  },
];

export default LESSONS;
