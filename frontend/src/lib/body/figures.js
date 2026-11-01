// Clinician's figures shown in tour steps (components/body/ClinicalFigure.jsx).

export const FIGURE_COLORS = { lv: '#2f6db5', art: '#c0622f', atrium: '#b0892a', healthy: '#9a948c', shade: 'rgba(192,98,47,0.22)', grid: '#ece6de', muted: '#6b6b6b', threshold: '#9a6700' };
const C = FIGURE_COLORS;

export const FIGURES = {
  'bp-wave': {
    title: 'Pressure in the aorta, one beat',
    caption: 'The top of the wave is systolic pressure, the bottom diastolic. Dotted lines: the 140/90 hypertension thresholds (written for cuff readings, which differ from aortic pressure).',
    legend: [{ label: 'Healthy', color: C.healthy, dashed: true }, { label: 'Now', color: C.art }],
  },
  'aortic-tracing': {
    title: 'Left ventricle vs aorta (cath-lab tracing)',
    caption: 'While the aortic valve is open the two pressures should almost match. The shaded gap is the pressure drop across the valve; its average over ejection is the mean gradient (severe ≥40 mmHg).',
    legend: [{ label: 'Left ventricle', color: C.lv }, { label: 'Aorta', color: C.art }, { label: 'Healthy', color: C.healthy, dashed: true }, { label: 'Pressure drop', fill: C.shade }],
  },
  'mitral-tracing': {
    title: 'Lung veins vs left ventricle while filling',
    caption: 'While the mitral valve is open, pressure behind it (lung veins, standing in for the left atrium the model lacks) should barely exceed the ventricle’s. The shaded gap is the pressure drop across the valve.',
    legend: [{ label: 'Lung veins', color: C.atrium }, { label: 'Left ventricle', color: C.lv }, { label: 'Healthy', color: C.healthy, dashed: true }, { label: 'Pressure drop', fill: C.shade }],
  },
  'right-tracing': {
    title: 'Right heart pressures (right-heart catheter)',
    caption: 'Right ventricle and lung artery over one beat. Pulmonary hypertension is a mean lung-artery pressure above 20 mmHg (dotted).',
    legend: [{ label: 'Right ventricle', color: C.lv }, { label: 'Lung artery', color: C.art }, { label: 'Healthy', color: C.healthy, dashed: true }],
  },
  'pv-loop': {
    title: 'Pressure–volume loop of the left ventricle',
    caption: 'Each beat traces a loop: filling along the bottom, squeezing up the right, ejecting across the top, relaxing down the left. Its width (brackets) is the stroke volume.',
    legend: [{ label: 'Healthy', color: C.healthy, dashed: true }, { label: 'Now', color: C.lv }],
  },
  'wall-stress': {
    title: 'Stress in the heart wall (model)',
    caption: 'Fibre stress in the left-ventricle wall at peak contraction and at the end of filling (one-fibre model). Raised stress is what drives the wall to remodel over years: pressure overload thickens it, an enlarged ventricle stretches it.',
    legend: [{ label: 'Healthy', fill: C.healthy }, { label: 'Now', fill: C.lv }],
  },
  'pressure-path': {
    title: 'Pressure along the circulation (model)',
    caption: 'Most of the pressure is lost crossing the small arteries. The drop equals blood flow × their resistance (flow = ΔP / resistance), so narrowing them raises the pressure in every artery upstream.',
    legend: [{ label: 'Healthy', color: C.healthy, dashed: true }, { label: 'Now', color: C.art }],
  },
  starling: {
    title: 'Frank–Starling curve',
    caption: 'More filling, more stroke volume: “within physiological limits, the force of heart contraction is directly proportional to the initial length of the muscle fiber” (OpenStax A&P 2e §19.4). Curves come from the model at different blood volumes; dots mark where each heart sits now.',
    legend: [{ label: 'Healthy heart', color: C.healthy, dashed: true }, { label: 'This heart', color: C.lv }],
  },
};
