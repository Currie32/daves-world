import { useState } from 'react';
import Brain from './Brain';
import { REGIONS, MEDIAL, EXTRA } from './brainRegions';
import { C } from '../shared';
import { Chip, InfoPanel, RichText, Slider, VisualFrame } from '../ui';
import { useIsMobile } from '../../../hooks/useIsMobile';

// Stage at which each region becomes affected.
// Tau: Braak & Braak 1991 (stages I–VI). Amyloid: Thal et al. 2002 (phases 1–5).
const ONSET = {
  tau: {
    entorhinal: 1, hippocampus: 2, temporalInf: 4, temporal: 5, frontal: 5, parietal: 5, occipital: 5,
    motor: 6, sensory: 6, visual: 6,
  },
  amyloid: {
    frontal: 1, parietal: 1, temporal: 1, temporalInf: 1, occipital: 1, motor: 1, sensory: 1, visual: 1,
    entorhinal: 2, hippocampus: 2, deep: 3, brainstem: 4, cerebellum: 5,
  },
};

const TAU_STAGES = [
  { label: 'No tangles', text: 'No neurofibrillary tangles yet.' },
  { label: 'Braak I', text: 'Tangles appear in the transentorhinal region, the border zone of the entorhinal cortex. No symptoms.' },
  { label: 'Braak II', text: 'Entorhinal cortex heavily involved; tangles begin in the hippocampus (CA1). Usually still no symptoms.' },
  { label: 'Braak III', text: 'Limbic stage: hippocampus and neighbouring temporal cortex. Subtle memory changes may begin.' },
  { label: 'Braak IV', text: 'Limbic stage continues into the inferior temporal cortex and amygdala. Often mild cognitive impairment or early dementia.' },
  { label: 'Braak V', text: 'Isocortical stage: tangles flood the association cortex of the frontal, parietal and temporal lobes. Clear dementia: language, reasoning, planning and spatial skills decline.' },
  { label: 'Braak VI', text: 'Even primary motor, sensory and visual cortex are involved. Severe dementia.' },
];

const AMY_PHASES = [
  { label: 'No plaques', text: 'No amyloid plaques yet.' },
  { label: 'Thal 1', text: 'Plaques appear in the neocortex, across the frontal, parietal, temporal and occipital lobes. Unlike tau, they start in the outer cortex.' },
  { label: 'Thal 2', text: 'Allocortex: entorhinal cortex and hippocampus.' },
  { label: 'Thal 3', text: 'Deep grey matter: basal ganglia and thalamus.' },
  { label: 'Thal 4', text: 'Brainstem nuclei.' },
  { label: 'Thal 5', text: 'Cerebellum. Plaques now throughout the brain.' },
];

const ALL_LABELS = { ...Object.fromEntries(Object.entries({ ...REGIONS, ...MEDIAL, ...EXTRA }).map(([k, v]) => [k, v.label])) };


export default function BrainStages() {
  const [mode, setMode] = useState('tau');
  const [stage, setStage] = useState(2);
  const [selected, setSelected] = useState(null);
  const mobile = useIsMobile();

  const stages = mode === 'tau' ? TAU_STAGES : AMY_PHASES;
  const s = Math.min(stage, stages.length - 1);
  const onset = ONSET[mode];
  const intensity = {};
  for (const [r, at] of Object.entries(onset)) {
    // Regions darken over the stages after they're first hit.
    if (s >= at) intensity[r] = Math.min(1, 0.45 + (s - at) * 0.22);
  }
  const color = mode === 'tau' ? C.tau : C.amyloid;
  const selOnset = selected && onset[selected];

  return (
    <VisualFrame
      title="How the disease spreads through the brain"
      hint="Drag the stage slider. Click a region to see when it's affected. Dashed shapes are deep/inner structures."
      controls={<>
        <Chip active={mode === 'tau'} color={C.tau} onClick={() => { setMode('tau'); setStage(2); }}>Tau tangles (Braak)</Chip>
        <Chip active={mode === 'amyloid'} color={C.amyloid} onClick={() => { setMode('amyloid'); setStage(1); }}>Amyloid plaques (Thal)</Chip>
      </>}
    >
      <Brain intensity={intensity} color={color} onSelect={setSelected} selected={selected} height={mobile ? 220 : 300} />
      <Slider
        label={mode === 'tau' ? 'Braak stage' : 'Thal phase'}
        value={s}
        min={0}
        max={stages.length - 1}
        onChange={setStage}
        format={v => stages[v].label}
      />
      <InfoPanel title={stages[s].label} color={color}>
        {stages[s].text}{' '}
        <RichText text={mode === 'tau' ? '[@braak1991]' : '[@thal2002]'} />
      </InfoPanel>
      {selected && (
        <InfoPanel title={ALL_LABELS[selected]} color={C.muted}>
          {selOnset
            ? `${mode === 'tau' ? 'Tangles' : 'Plaques'} arrive at ${mode === 'tau' ? `Braak stage ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][selOnset]}` : `Thal phase ${selOnset}`}.`
            : mode === 'tau'
              ? 'Not part of the cortical Braak sequence shown here.'
              : 'Not part of the Thal sequence shown here.'}
          {selected === 'entorhinal' && mode === 'tau' && ' This is where tau pathology starts, and it feeds the hippocampus. '}
          {selected === 'entorhinal' && mode === 'amyloid' && ' Notice: first for tau, but not for amyloid. '}
        </InfoPanel>
      )}
      <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: '0.75rem 0 0' }}>
        Compare the two modes: tau starts deep in the medial temporal lobe and moves outward, while amyloid starts in the outer cortex and moves inward. Symptoms follow tau. <RichText text="[@spires2014]" />
      </p>
    </VisualFrame>
  );
}
