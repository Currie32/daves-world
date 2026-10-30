import { useState } from 'react';
import { C } from '../shared';
import { Chip, InfoPanel, RichText, VisualFrame } from '../ui';

// CLARITY AD (van Dyck 2023): CDR-SB change from baseline at 18 months.
const LEC = { placebo: 1.66, drug: 1.21 };
// ARIA-E incidence (%), drug vs placebo.
const ARIA = [
  { drug: 'Lecanemab', on: 12.6, placebo: 1.7, cite: '[@vandyck2023]' },
  { drug: 'Donanemab', on: 24.0, placebo: 2.1, cite: '[@sims2023]' },
  { drug: 'Aducanumab (high dose)', on: 35.2, placebo: 2.7, cite: '[@salloway2022]' },
];


function Bar({ label, value, max, color, unit = '', note }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(6.5rem, 9rem) 1fr 3.5rem', alignItems: 'center', gap: '0.6rem', margin: '0.3rem 0' }} title={`${label}: ${value}${unit}`}>
      <span style={{ fontSize: '0.85rem' }}>{label}</span>
      <span style={{ height: 16, background: '#f1ece5', borderRadius: 4, overflow: 'hidden' }}>
        <span style={{ display: 'block', height: '100%', width: `${(value / max) * 100}%`, background: color, borderRadius: '0 4px 4px 0', transition: 'width 0.6s' }} />
      </span>
      <span style={{ fontSize: '0.85rem', fontWeight: 600, textAlign: 'right' }}>{value}{unit}{note}</span>
    </div>
  );
}

export default function TrialEffect() {
  const [tab, setTab] = useState('benefit');
  const [full, setFull] = useState(false);
  const max = full ? 18 : 2;
  // Months of delay at the placebo group's average rate of decline (our arithmetic).
  const months = ((LEC.placebo - LEC.drug) / (LEC.placebo / 18)).toFixed(1);

  return (
    <VisualFrame
      title="Effect size, in proportion"
      hint="How much benefit, and how much risk?"
      controls={<>
        <Chip active={tab === 'benefit'} color={C.drug} onClick={() => setTab('benefit')}>Benefit</Chip>
        <Chip active={tab === 'risk'} color={C.cognition} onClick={() => setTab('risk')}>Risk (ARIA-E)</Chip>
      </>}
    >
      {tab === 'benefit' ? (
        <>
          <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)', marginBottom: '0.4rem' }}>
            Lecanemab, CLARITY AD: worsening on the CDR-SB dementia scale over 18 months (higher = worse; the scale runs 0–18)
          </div>
          <Bar label="Placebo" value={LEC.placebo} max={max} color={C.placebo} />
          <Bar label="Lecanemab" value={LEC.drug} max={max} color={C.drug} />
          <div style={{ marginTop: '0.5rem' }}>
            <Chip active={full} onClick={() => setFull(v => !v)}>{full ? 'Zoom in' : 'Show on the full 0–18 scale'}</Chip>
          </div>
          <InfoPanel color={C.drug}>
            Difference: <strong>0.45 points</strong>, a 27% slowing <RichText text="[@vandyck2023]" />. At the placebo group's average pace, that's roughly <strong>{months} months</strong> of delay over 18 months (our arithmetic, assuming linear decline). {full ? 'On the full scale the gap looks small, which is why its clinical meaning is debated.' : 'Zoomed in, it looks big. Toggle the full scale for perspective.'}
          </InfoPanel>
        </>
      ) : (
        <>
          <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)', marginBottom: '0.4rem' }}>
            Share of participants with ARIA-E (brain swelling on MRI) in phase 3 trials
          </div>
          {ARIA.map(a => (
            <div key={a.drug} style={{ marginBottom: '0.6rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{a.drug} <RichText text={a.cite} /></div>
              <Bar label="Drug" value={a.on} max={40} color={C.cognition} unit="%" />
              <Bar label="Placebo" value={a.placebo} max={40} color={C.placebo} unit="%" />
            </div>
          ))}
          <InfoPanel color={C.cognition}>
            Most ARIA is detected only on MRI and has no symptoms, but some cases are serious and a few have been fatal. Risk is highest in people with two copies of APOE ε4. <RichText text="[@salloway2022,sims2023]" />
          </InfoPanel>
        </>
      )}
    </VisualFrame>
  );
}
