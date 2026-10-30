import { useState } from 'react';
import { C } from '../shared';
import { Chip, RichText, VisualFrame } from '../ui';

const MECH = {
  production: { label: 'Block Aβ production', color: C.amyloid },
  monomer: { label: 'Antibody to soluble Aβ', color: C.neuron },
  aggregate: { label: 'Antibody to aggregated Aβ / plaque', color: C.drug },
};

const OUTCOME = {
  fail: { icon: '✕', label: 'Failed' },
  stop: { icon: '■', label: 'Stopped' },
  win: { icon: '✓', label: 'Positive' },
  approved: { icon: '★', label: 'Approved' },
  withdrawn: { icon: '↓', label: 'Withdrawn' },
};

const EVENTS = [
  { year: 2010, drug: 'Semagacestat', mech: 'production', outcome: 'fail', text: 'γ-secretase inhibitor. Phase 3 stopped: patients on the drug declined faster than on placebo and had more skin cancers, probably because γ-secretase also cuts Notch and other proteins.', cite: '[@doody2013]' },
  { year: 2012, drug: 'Bapineuzumab', mech: 'aggregate', outcome: 'fail', text: 'First anti-amyloid antibody in phase 3 (binds the Aβ N-terminus). No clinical benefit in mild-to-moderate Alzheimer\'s; ARIA (brain swelling on MRI) was common in its trials.', cite: '[@salloway2014]' },
  { year: 2012, drug: 'Solanezumab', mech: 'monomer', outcome: 'fail', text: 'Binds soluble Aβ monomers. No benefit in mild-to-moderate disease (EXPEDITION 1 and 2).', cite: '[@doody2014]' },
  { year: 2017, drug: 'Verubecestat', mech: 'production', outcome: 'fail', text: 'BACE1 inhibitor. Lowered Aβ in cerebrospinal fluid substantially, yet gave no benefit and some side effects.', cite: '[@egan2018]' },
  { year: 2019, drug: 'Aducanumab', mech: 'aggregate', outcome: 'stop', text: 'Phase 3 trials EMERGE and ENGAGE stopped early after a futility analysis. Later analysis of more data: EMERGE positive at high dose, ENGAGE negative.', cite: '[@buddhaeberlein2022]' },
  { year: 2021, drug: 'Aducanumab', mech: 'aggregate', outcome: 'approved', text: 'FDA accelerated approval (June 2021) based on plaque reduction, despite the conflicting phase 3 results. Highly controversial.', cite: '[@fdaWithdrawn,sevigny2016]' },
  { year: 2022, drug: 'Gantenerumab', mech: 'aggregate', outcome: 'fail', text: 'GRADUATE I and II: plaque reduction was smaller than expected and decline was not significantly slowed.', cite: '[@bateman2023]' },
  { year: 2023, drug: 'Lecanemab', mech: 'aggregate', outcome: 'approved', text: 'Targets soluble protofibrils. CLARITY AD slowed decline by 27% over 18 months. Accelerated approval in January 2023, converted to traditional approval in July 2023.', cite: '[@vandyck2023,fdaLeqembi2023]' },
  { year: 2023, drug: 'Solanezumab (A4)', mech: 'monomer', outcome: 'fail', text: 'Tested even earlier, in people with amyloid but no symptoms. Still no benefit, strong evidence that targeting monomers is not enough.', cite: '[@sperling2023]' },
  { year: 2023, drug: 'Donanemab', mech: 'aggregate', outcome: 'win', text: 'Targets pyroglutamate-modified Aβ found only in plaques. TRAILBLAZER-ALZ 2 slowed decline by about 35% (iADRS) in people with low or intermediate tau.', cite: '[@sims2023]' },
  { year: 2024, drug: 'Donanemab', mech: 'aggregate', outcome: 'approved', text: 'FDA approval (Kisunla), July 2024.', cite: '[@fdaKisunla2024]' },
  { year: 2024, drug: 'Aducanumab', mech: 'aggregate', outcome: 'withdrawn', text: 'Discontinued by its maker; the accelerated approval was withdrawn in November 2024.', cite: '[@fdaWithdrawn]' },
];


export default function DrugTimeline() {
  const [filter, setFilter] = useState(null);
  const [open, setOpen] = useState(7);
  const events = EVENTS.map((e, i) => ({ ...e, i })).filter(e => !filter || e.mech === filter);

  return (
    <VisualFrame
      title="The long road to an anti-amyloid drug"
      hint="Click any event for details. Filter by strategy."
      controls={Object.entries(MECH).map(([k, m]) => (
        <Chip key={k} active={filter === k} color={m.color} onClick={() => setFilter(filter === k ? null : k)}>{m.label}</Chip>
      ))}
    >
      <div style={{ position: 'relative', paddingLeft: '4.2rem' }}>
        <div style={{ position: 'absolute', left: '3.2rem', top: 6, bottom: 6, width: 2, background: 'var(--color-border)' }} />
        {events.map(e => {
          const m = MECH[e.mech];
          const o = OUTCOME[e.outcome];
          const isOpen = open === e.i;
          return (
            <div key={e.i} style={{ position: 'relative', marginBottom: '0.45rem' }}>
              <div style={{ position: 'absolute', left: '-4.2rem', top: 3, width: '2.6rem', textAlign: 'right', fontSize: '0.82rem', color: 'var(--color-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {e.year}
              </div>
              <div style={{
                position: 'absolute',
                left: '-1.42rem',
                top: 4,
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: m.color,
                color: '#fff',
                fontSize: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid #fff',
              }}>
                {o.icon}
              </div>
              <button
                onClick={() => setOpen(isOpen ? null : e.i)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  background: isOpen ? 'var(--color-bg)' : 'transparent',
                  border: 'none',
                  borderRadius: 6,
                  padding: '0.25rem 0.5rem',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-body)',
                  fontSize: '0.92rem',
                  color: 'var(--color-text)',
                }}
              >
                <strong>{e.drug}</strong>{' '}
                <span style={{ color: 'var(--color-text-muted)' }}>· {o.label} · {m.label}</span>
                {isOpen && (
                  <div style={{ marginTop: '0.3rem', lineHeight: 1.55, color: 'var(--color-text)' }}>
                    {e.text} <RichText text={e.cite} />
                  </div>
                )}
              </button>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem 1rem', fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.4rem' }}>
        {Object.values(OUTCOME).map(o => <span key={o.label}>{o.icon} {o.label}</span>)}
      </div>
    </VisualFrame>
  );
}
