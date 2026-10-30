import { useState } from 'react';
import { C } from '../shared';
import { Chip, InfoPanel, Legend, RichText, VisualFrame } from '../ui';

// Population attributable fractions (% of dementia cases) from the 2024 Lancet
// Commission, Livingston et al. They sum to ~45%.
const STAGES = {
  early: { label: 'Early life', color: C.amyloid },
  mid: { label: 'Midlife', color: C.neuron },
  late: { label: 'Later life', color: C.cognition },
};

const FACTORS = [
  { name: 'Less education', stage: 'early', paf: 5, note: 'Education in childhood is thought to build "cognitive reserve": more robust networks that tolerate damage before symptoms show.' },
  { name: 'Hearing loss', stage: 'mid', paf: 7, note: 'Tied for the largest single factor. Hearing aids are a practical, low-risk intervention.' },
  { name: 'High LDL cholesterol', stage: 'mid', paf: 7, note: 'Added in the 2024 report. Linked to vascular damage and possibly to amyloid processing.' },
  { name: 'Depression', stage: 'mid', paf: 3, note: 'May be both an early symptom and a risk factor.' },
  { name: 'Traumatic brain injury', stage: 'mid', paf: 3, note: 'Head injuries, including from contact sports.' },
  { name: 'Physical inactivity', stage: 'mid', paf: 2, note: 'Exercise improves vascular health and is linked to lower risk.' },
  { name: 'Diabetes', stage: 'mid', paf: 2, note: 'Damages small blood vessels; insulin signalling also matters in the brain.' },
  { name: 'Smoking', stage: 'mid', paf: 2, note: 'Vascular and oxidative damage.' },
  { name: 'Hypertension', stage: 'mid', paf: 2, note: 'Midlife blood-pressure control is among the best-supported interventions.' },
  { name: 'Obesity', stage: 'mid', paf: 1, note: 'Measured as midlife BMI ≥ 30.' },
  { name: 'Excessive alcohol', stage: 'mid', paf: 1, note: 'More than about 21 units per week.' },
  { name: 'Social isolation', stage: 'late', paf: 5, note: 'Less social contact means less cognitive stimulation; isolation may also be an early sign.' },
  { name: 'Air pollution', stage: 'late', paf: 3, note: 'Fine particulate matter (PM2.5).' },
  { name: 'Untreated vision loss', stage: 'late', paf: 2, note: 'Added in the 2024 report, alongside LDL cholesterol.' },
];


export default function RiskFactors() {
  const [sort, setSort] = useState('stage');
  const [sel, setSel] = useState(null);
  const rows = sort === 'size' ? [...FACTORS].sort((a, b) => b.paf - a.paf) : FACTORS;
  const max = 8;
  const total = FACTORS.reduce((s, f) => s + f.paf, 0);

  return (
    <VisualFrame
      title={`14 modifiable risk factors ≈ ${total}% of cases`}
      hint="Share of dementia cases worldwide attributable to each factor. Click a bar for context."
      controls={<>
        <Chip active={sort === 'stage'} onClick={() => setSort('stage')}>By life stage</Chip>
        <Chip active={sort === 'size'} onClick={() => setSort('size')}>By size</Chip>
      </>}
    >
      <div role="list">
        {rows.map(f => {
          const st = STAGES[f.stage];
          const active = sel?.name === f.name;
          return (
            <button
              key={f.name}
              role="listitem"
              onClick={() => setSel(active ? null : f)}
              title={`${f.name}: ${f.paf}% (${st.label})`}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(8.5rem, 11rem) 1fr 2.5rem',
                alignItems: 'center',
                gap: '0.6rem',
                width: '100%',
                padding: '0.22rem 0.3rem',
                border: 'none',
                borderRadius: '6px',
                background: active ? 'var(--color-bg)' : 'transparent',
                cursor: 'pointer',
                fontFamily: 'var(--font-body)',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: '0.85rem', color: 'var(--color-text)' }}>{f.name}</span>
              <span style={{ height: 12, background: '#f1ece5', borderRadius: 4, overflow: 'hidden' }}>
                <span style={{
                  display: 'block',
                  height: '100%',
                  width: `${(f.paf / max) * 100}%`,
                  background: st.color,
                  borderRadius: '0 4px 4px 0',
                  transition: 'width 0.4s',
                }} />
              </span>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, textAlign: 'right' }}>{f.paf}%</span>
            </button>
          );
        })}
      </div>
      <Legend items={Object.values(STAGES).map(s => ({ label: s.label, color: s.color }))} />
      {sel && (
        <InfoPanel title={`${sel.name} · ${STAGES[sel.stage].label}`} color={STAGES[sel.stage].color}>
          {sel.note} <RichText text="[@livingston2024]" />
        </InfoPanel>
      )}
    </VisualFrame>
  );
}
