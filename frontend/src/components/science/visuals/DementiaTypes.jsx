import { useState } from 'react';
import Brain from './Brain';
import { C } from '../shared';
import { Chip, InfoPanel, RichText, VisualFrame } from '../ui';
import { useIsMobile } from '../../../hooks/useIsMobile';

const TYPES = [
  {
    id: 'ad',
    name: "Alzheimer's",
    color: C.cognition,
    intensity: { entorhinal: 1, hippocampus: 1, temporal: 0.7, temporalInf: 0.85, parietal: 0.65, frontal: 0.3, occipital: 0.15 },
    protein: 'Amyloid-β plaques + tau tangles',
    share: 'Most common: may contribute to 60–70% of cases [@who2025]',
    early: 'Forgetting recent events and conversations, repeating questions, getting lost, word-finding trouble.',
    course: 'Gradual, steady decline over years.',
    link: 'alzheimers',
    cite: '[@braak1991,jack2024]',
  },
  {
    id: 'vascular',
    name: 'Vascular',
    color: C.neuron,
    intensity: { frontal: 0.35, deep: 0.6, parietal: 0.2, temporal: 0.15 },
    dots: [[110, 80, 5], [160, 60, 4], [230, 105, 6], [260, 70, 4], [140, 120, 4], [300, 120, 5], [205, 150, 4]],
    protein: 'No single protein: strokes and small-vessel disease damage white matter',
    share: 'Often mixed with Alzheimer\'s pathology',
    early: 'Slowed thinking, poor planning and attention; memory may be relatively spared early.',
    course: 'Can worsen in steps after each stroke, or gradually with small-vessel disease.',
    cite: '[@obrien2015]',
  },
  {
    id: 'dlb',
    name: 'Lewy body',
    color: C.drug,
    intensity: { occipital: 0.75, visual: 0.6, parietal: 0.55, brainstem: 0.9, deep: 0.5, temporal: 0.3, frontal: 0.3 },
    protein: 'α-synuclein (Lewy bodies)',
    share: 'Shares its pathology with Parkinson\'s disease',
    early: 'Fluctuating attention, vivid visual hallucinations, acting out dreams (REM sleep behaviour disorder), parkinsonism.',
    course: 'Progressive; often marked day-to-day fluctuation.',
    cite: '[@mckeith2017]',
  },
  {
    id: 'ftd',
    name: 'Frontotemporal',
    color: C.immune,
    intensity: { frontal: 1, motor: 0.2, temporal: 0.8, temporalInf: 0.7, entorhinal: 0.3 },
    protein: 'Usually tau or TDP-43',
    share: 'Often starts younger than Alzheimer\'s',
    early: 'Personality and behaviour change (disinhibition, apathy, loss of empathy, compulsions) or progressive loss of language; memory relatively preserved.',
    course: 'Progressive; behaviour and language variants.',
    cite: '[@rascovsky2011]',
  },
];


export default function DementiaTypes() {
  const [type, setType] = useState(TYPES[0]);
  const mobile = useIsMobile();
  return (
    <VisualFrame
      title="Four common dementias, four patterns of damage"
      hint="Pick a type to see where it hits first. Darker = more affected early. Dashed shapes are on the brain's inner surface."
      controls={TYPES.map(t => (
        <Chip key={t.id} active={type.id === t.id} color={t.color} onClick={() => setType(t)}>{t.name}</Chip>
      ))}
    >
      <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1.2fr 1fr', gap: '1rem', alignItems: 'center' }}>
        <Brain intensity={type.intensity} color={type.color} dots={type.dots} showLabels height={mobile ? 220 : 280} />
        <div style={{ fontSize: '0.92rem', lineHeight: 1.55 }}>
          <Row label="Protein">{type.protein}</Row>
          <Row label="How common"><RichText text={type.share} /></Row>
          <Row label="Early signs">{type.early}</Row>
          <Row label="Course">{type.course} <RichText text={type.cite} /></Row>
        </div>
      </div>
      <InfoPanel color={type.color}>
        Same end result (dementia), different starting points. That's why the early symptoms differ, even though in late stages the damage becomes widespread in all of them.
      </InfoPanel>
    </VisualFrame>
  );
}

function Row({ label, children }) {
  return (
    <div style={{ marginBottom: '0.55rem' }}>
      <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>{label}</div>
      <div>{children}</div>
    </div>
  );
}
