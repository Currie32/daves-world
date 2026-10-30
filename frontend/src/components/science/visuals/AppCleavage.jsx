import { useState } from 'react';
import { C } from '../shared';
import { ActionButton, Chip, InfoPanel, RichText, Slider, VisualFrame } from '../ui';

// APP drawn vertically through the membrane. y positions of the cut sites:
const BETA = 132; // start of the Aβ sequence
const ALPHA = 146; // inside Aβ (after residue 16)
const GAMMA = 178; // inside the membrane (end of Aβ40/42)
const MEM_TOP = 150;
const MEM_BOT = 196;

const STEPS = {
  alpha: [
    { text: 'APP sits in the membrane, its large domain outside the cell. The gold stretch is the Aβ sequence, which straddles the membrane surface.' },
    { cut: 'α', text: 'α-secretase (ADAM10) cuts inside the Aβ sequence. The big outer domain (sAPPα) is released. Aβ has been cut in two, so it can never form.' },
    { cut: 'γ', text: 'γ-secretase cuts within the membrane, releasing a harmless fragment called p3 and the intracellular domain (AICD). Most APP takes this route.' },
  ],
  beta: [
    { text: 'APP sits in the membrane, its large domain outside the cell. The gold stretch is the Aβ sequence, which straddles the membrane surface.' },
    { cut: 'β', text: 'β-secretase (BACE1) cuts exactly at the start of Aβ, releasing sAPPβ. The 99-residue stub left in the membrane (C99) contains the whole Aβ sequence.' },
    { cut: 'γ', text: 'γ-secretase (presenilin is its catalytic core) cuts inside the membrane, freeing intact Aβ outside the cell and AICD inside. Inherited Alzheimer\'s mutations in APP, PSEN1 and PSEN2 push this step toward more Aβ, or more of the sticky Aβ42.' },
  ],
};

const AGG = [
  { label: 'Monomers', text: 'Single Aβ peptides, mostly disordered. Made and cleared every day.' },
  { label: 'Oligomers', text: 'Small soluble clusters of a few to dozens of peptides. Thought to be the most synapse-toxic species.' },
  { label: 'Protofibrils', text: 'Larger soluble, curvy assemblies. This is what lecanemab preferentially binds.' },
  { label: 'Fibrils', text: 'Long, insoluble fibres. Peptides stack as β-strands running perpendicular to the fibre axis (see the 3D model below).' },
  { label: 'Plaque', text: 'A dense core of fibrils outside neurons, surrounded by swollen neurites and clustered microglia. The hallmark seen at autopsy and on amyloid PET.' },
];


export default function AppCleavage() {
  const [path, setPath] = useState('beta');
  const [step, setStep] = useState(0);
  const [agg, setAgg] = useState(0);
  const steps = STEPS[path];

  const firstCut = path === 'alpha' ? ALPHA : BETA;
  const s1 = step >= 1;
  const s2 = step >= 2;
  const gold = C.amyloid;

  return (
    <VisualFrame
      title="Cutting Aβ out of APP"
      hint="Pick a pathway, then step through the cuts."
      controls={<>
        <Chip active={path === 'alpha'} color={C.immune} onClick={() => { setPath('alpha'); setStep(0); }}>α pathway (safe)</Chip>
        <Chip active={path === 'beta'} color={C.amyloid} onClick={() => { setPath('beta'); setStep(0); }}>β pathway (makes Aβ)</Chip>
      </>}
    >
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="0 0 600 290" style={{ width: '100%', minWidth: 420, display: 'block' }} role="img" aria-label="APP processing diagram">
          <text x="14" y="24" fontSize="12" fill={C.muted}>Outside the cell</text>
          <text x="14" y="276" fontSize="12" fill={C.muted}>Inside (cytoplasm)</text>

          {/* membrane */}
          <rect x="0" y={MEM_TOP} width="600" height={MEM_BOT - MEM_TOP} fill="#f4ede2" />
          {Array.from({ length: 40 }, (_, i) => (
            <g key={i}>
              <circle cx={i * 15 + 7} cy={MEM_TOP + 5} r="5" fill="#e3d3bb" />
              <circle cx={i * 15 + 7} cy={MEM_BOT - 5} r="5" fill="#e3d3bb" />
            </g>
          ))}
          <text x="590" y={MEM_TOP + 27} fontSize="11" textAnchor="end" fill={C.muted}>membrane</text>

          {/* extracellular domain + linker (+ Aβ N-terminal piece for α) */}
          <g style={{ transition: 'transform 0.8s ease, opacity 0.8s', transform: s1 ? 'translate(-150px, -8px)' : 'none' }}>
            <rect x="245" y="34" width="110" height="74" rx="30" fill="#d8cfc3" />
            <rect x="294" y="106" width="12" height={BETA - 106} fill="#c9bfb2" />
            {path === 'alpha' && <rect x="290" y={BETA} width="20" height={ALPHA - BETA} rx="3" fill={gold} />}
            {s1 && <text x="300" y="76" fontSize="13" textAnchor="middle" fontWeight="600" fill={C.ink}>{path === 'alpha' ? 'sAPPα' : 'sAPPβ'}</text>}
          </g>

          {/* Aβ (β path) or p3 (α path) */}
          <g style={{ transition: 'transform 0.8s ease', transform: s2 ? 'translate(150px, -70px)' : 'none' }}>
            <rect x="290" y={firstCut} width="20" height={GAMMA - firstCut} rx="3" fill={path === 'alpha' ? '#e2cf9c' : gold} />
            {s2 && (
              <text x="320" y={(firstCut + GAMMA) / 2 + 4} fontSize="13" fontWeight="600" fill={C.ink}>
                {path === 'alpha' ? 'p3 (harmless)' : 'Aβ (40 or 42 aa)'}
              </text>
            )}
          </g>

          {/* rest of TM + AICD */}
          <g style={{ transition: 'transform 0.8s ease', transform: s2 ? 'translate(120px, 30px)' : 'none' }}>
            <rect x="294" y={GAMMA} width="12" height={MEM_BOT - GAMMA + 4} fill="#c9bfb2" />
            <rect x="290" y={MEM_BOT + 4} width="20" height="44" rx="8" fill="#b9ad9e" />
            {s2 && <text x="318" y={MEM_BOT + 32} fontSize="13" fontWeight="600" fill={C.ink}>AICD</text>}
          </g>

          {/* cut markers */}
          {[
            { y: BETA, label: 'β', show: path === 'beta', done: s1 },
            { y: ALPHA, label: 'α', show: path === 'alpha', done: s1 },
            { y: GAMMA, label: 'γ', show: true, done: s2 },
          ].filter(c => c.show).map(c => (
            <g key={c.label} opacity={c.done ? 0.35 : 1}>
              <line x1="266" x2="286" y1={c.y} y2={c.y} stroke={C.ink} strokeWidth="1.5" strokeDasharray="3 2" />
              <text x="260" y={c.y + 4} fontSize="13" textAnchor="end" fontWeight="600" fill={C.ink}>{c.label}-secretase</text>
            </g>
          ))}
          {!s1 && <text x="318" y={BETA + 10} fontSize="11" fill={C.muted}>← Aβ sequence</text>}
          {!s1 && <text x="370" y="74" fontSize="12" fill={C.muted}>APP</text>}
        </svg>
      </div>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.4rem' }}>
        <ActionButton onClick={() => setStep(s => Math.min(s + 1, 2))} disabled={step >= 2}>
          {step === 0 ? 'Make the first cut' : step === 1 ? 'Make the γ cut' : 'Done'}
        </ActionButton>
        <button onClick={() => setStep(0)} style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontFamily: 'var(--font-body)' }}>Reset</button>
      </div>
      <InfoPanel color={path === 'alpha' ? C.immune : C.amyloid}>
        {steps[step].text} <RichText text="[@obrien2011]" />
      </InfoPanel>

      <div style={{ borderTop: '1px solid var(--color-border)', marginTop: '1rem', paddingTop: '0.9rem' }}>
        <div style={{ fontWeight: 600, marginBottom: '0.4rem' }}>Then: from monomer to plaque</div>
        <AggregationArt stage={agg} />
        <Slider label="Aggregation" value={agg} min={0} max={4} onChange={setAgg} format={v => AGG[v].label} />
        <InfoPanel color={C.amyloid}>
          {AGG[agg].text} <RichText text={agg === 2 ? '[@vandyck2023]' : '[@selkoe2016]'} />
        </InfoPanel>
      </div>
    </VisualFrame>
  );
}

// Deterministic pseudo-random scatter so the art doesn't jump between renders.
function rand(seed) {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function AggregationArt({ stage }) {
  const r = rand(7);
  const gold = C.amyloid;
  const els = [];
  if (stage === 0) {
    for (let i = 0; i < 18; i++) els.push(<circle key={i} cx={30 + r() * 540} cy={20 + r() * 80} r="4" fill={gold} />);
  } else if (stage === 1) {
    for (let k = 0; k < 7; k++) {
      const cx = 50 + k * 80 + r() * 20;
      const cy = 40 + r() * 40;
      const n = 4 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        els.push(<circle key={`${k}-${i}`} cx={cx + Math.cos(a) * 9} cy={cy + Math.sin(a) * 9} r="4" fill={gold} />);
      }
    }
  } else if (stage === 2) {
    for (let k = 0; k < 5; k++) {
      const x0 = 40 + k * 110;
      const y0 = 30 + r() * 40;
      let d = `M ${x0} ${y0}`;
      for (let i = 1; i <= 6; i++) d += ` Q ${x0 + i * 12 - 6} ${y0 + (i % 2 ? -14 : 14)} ${x0 + i * 12} ${y0 + r() * 20}`;
      els.push(<path key={k} d={d} stroke={gold} strokeWidth="7" fill="none" strokeLinecap="round" />);
    }
  } else if (stage === 3) {
    for (let k = 0; k < 4; k++) {
      const yy = 22 + k * 22;
      els.push(<line key={k} x1={40 + r() * 40} x2={480 + r() * 60} y1={yy} y2={yy + (r() - 0.5) * 10} stroke={gold} strokeWidth="8" strokeLinecap="round" />);
      for (let i = 0; i < 40; i++) {
        const xx = 60 + i * 11;
        els.push(<line key={`${k}-${i}`} x1={xx} x2={xx} y1={yy - 5} y2={yy + 5} stroke="#fff" strokeWidth="1" opacity="0.6" />);
      }
    }
  } else {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const len = 30 + r() * 25;
      els.push(<line key={i} x1={300} y1={60} x2={300 + Math.cos(a) * len * 1.6} y2={60 + Math.sin(a) * len * 0.75} stroke={gold} strokeWidth="5" strokeLinecap="round" />);
    }
    els.push(<ellipse key="core" cx="300" cy="60" rx="34" ry="22" fill="#8f6c18" />);
    els.push(<circle key="mg1" cx="200" cy="40" r="10" fill={C.immune} opacity="0.85" />);
    els.push(<circle key="mg2" cx="410" cy="85" r="10" fill={C.immune} opacity="0.85" />);
    els.push(<text key="t" x="430" y="90" fontSize="11" fill={C.muted}>microglia</text>);
  }
  return (
    <svg viewBox="0 0 600 120" style={{ width: '100%', height: 'auto', display: 'block', background: '#fcfaf6', borderRadius: 8 }}>
      {els}
    </svg>
  );
}
