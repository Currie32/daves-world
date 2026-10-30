import { useState } from 'react';
import { C } from '../shared';
import { Chip, InfoPanel, Legend, RichText, VisualFrame } from '../ui';

const MOUSE = C.cognition;
const HUMAN = C.neuron;

// Which parts are mouse-derived at each step.
const STEPS = [
  {
    id: 'mouse',
    name: 'Mouse',
    stem: '-omab',
    human: '0%',
    example: 'Muromonab-CD3 (1986): the first therapeutic monoclonal antibody, used against transplant rejection',
    text: 'Made directly from mouse hybridomas. Patients\' immune systems recognised them as foreign and produced anti-mouse antibodies, which cleared the drug and caused reactions.',
    mouse: { v: true, cdr: true, c: true },
  },
  {
    id: 'chimeric',
    name: 'Chimeric',
    stem: '-ximab',
    human: '~65%',
    example: 'Rituximab (lymphoma), infliximab (Crohn\'s, arthritis)',
    text: 'Mouse variable domains (which carry the binding site) spliced onto human constant domains. Much less immunogenic, and the human Fc engages human immune cells properly.',
    mouse: { v: true, cdr: true, c: false },
  },
  {
    id: 'humanised',
    name: 'Humanised',
    stem: '-zumab',
    human: '~90%+',
    example: 'Trastuzumab (HER2 breast cancer). Lecanemab and donanemab are humanised too.',
    text: 'Only the six CDR loops are grafted from the mouse antibody into a human framework, often with a few back-mutations to keep the loops in shape.',
    mouse: { v: false, cdr: true, c: false },
  },
  {
    id: 'human',
    name: 'Fully human',
    stem: '-umab',
    human: '100%',
    example: 'Adalimumab (arthritis), aducanumab (cloned from B cells of healthy elderly people)',
    text: 'Entirely human sequence, from phage-display libraries, transgenic mice carrying human antibody genes, or human B cells directly.',
    mouse: { v: false, cdr: false, c: false },
  },
];


function Y({ m }) {
  const v = m.v ? MOUSE : HUMAN;
  const c = m.c ? MOUSE : HUMAN;
  const cdr = m.cdr ? MOUSE : HUMAN;
  const arm = (rot, ox) => (
    <g transform={`rotate(${rot} ${ox} 120)`}>
      <rect x={ox - 14} y="78" width="28" height="36" rx="9" fill={c} />
      <rect x={ox - 14} y="40" width="28" height="36" rx="9" fill={v} />
      <rect x={ox - 14} y="34" width="28" height="9" rx="4" fill={cdr} stroke="#fff" strokeWidth="1.5" />
    </g>
  );
  return (
    <svg viewBox="40 20 160 220" style={{ width: 150, display: 'block' }} role="img" aria-label="Antibody coloured by species origin">
      {arm(-35, 104)}
      {arm(35, 136)}
      <rect x="106" y="128" width="28" height="44" rx="9" fill={c} />
      <rect x="106" y="176" width="28" height="44" rx="9" fill={c} />
    </svg>
  );
}

export default function MabEvolution() {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  return (
    <VisualFrame
      title="Making antibodies human"
      hint="Step through 40 years of antibody engineering."
      controls={STEPS.map((st, k) => (
        <Chip key={st.id} active={k === i} color={C.drug} onClick={() => setI(k)}>{st.name}</Chip>
      ))}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', alignItems: 'center' }}>
        <Y m={s.mouse} />
        <div style={{ flex: '1 1 240px' }}>
          <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
            <Stat label="Name ending" value={s.stem} />
            <Stat label="Human sequence" value={s.human} />
          </div>
          <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>e.g. {s.example}</div>
          <Legend items={[{ label: 'Mouse-derived', color: MOUSE }, { label: 'Human', color: HUMAN }]} />
        </div>
      </div>
      <InfoPanel color={C.drug}>
        {s.text} <RichText text="[@lu2020]" />
      </InfoPanel>
      <p style={{ fontSize: '0.83rem', color: 'var(--color-text-muted)', margin: '0.6rem 0 0' }}>
        Naming note: newer antibodies no longer carry the species syllable (that is why it's lecanemab, not "lecanezumab"), and WHO has since replaced the -mab ending for new antibodies with stems such as -tug, -bart, -mig and -ment. <RichText text="[@whoInn]" />
      </p>
    </VisualFrame>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', fontWeight: 600 }}>{value}</div>
    </div>
  );
}
