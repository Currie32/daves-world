import { useRef, useState } from 'react';
import { C } from '../shared';
import { Chip, InfoPanel, Legend, RichText, VisualFrame } from '../ui';

// Qualitative curves (relative units) after the textbook primary vs secondary
// response (Janeway, Immunobiology).
const bump = (t, peak, width, height) => height * Math.exp(-((t - peak) ** 2) / (2 * width ** 2));
const rise = (t, start, k, height, decay) => (t < start ? 0 : height * (1 - Math.exp(-(t - start) / k)) * Math.exp(-(t - start) / decay));

const MODELS = {
  primary: {
    pathogen: t => bump(t, 5, 2.3, 0.85),
    innate: t => bump(t, 2.5, 1.6, 0.55),
    adaptive: t => rise(t, 4, 3.5, 0.6, 40),
  },
  secondary: {
    pathogen: t => bump(t, 2, 0.9, 0.22),
    innate: t => bump(t, 1.5, 1.1, 0.3),
    adaptive: t => 0.08 + rise(t, 1.5, 1.4, 1.05, 60),
  },
};

// Fixed order; adjacent pairs validated for colour-blind separation.
const SERIES = [
  { id: 'pathogen', label: 'Pathogen', color: C.cognition },
  { id: 'adaptive', label: 'Adaptive (antibodies, T cells)', color: C.neuron },
  { id: 'innate', label: 'Innate response', color: C.immune },
];

const CELLS = {
  innate: [
    { name: 'Neutrophils', text: 'The most abundant white blood cell. First to arrive at infection; engulf and kill bacteria. Short-lived.' },
    { name: 'Macrophages', text: 'Long-lived tissue phagocytes that engulf microbes and debris and release signalling cytokines. Microglia are the brain\'s version.' },
    { name: 'NK cells', text: 'Natural killer cells kill virus-infected or stressed cells that have lost normal "self" markers.' },
    { name: 'Dendritic cells', text: 'Sample the tissue, then migrate to lymph nodes to present antigen to T cells: the bridge to adaptive immunity.' },
    { name: 'Complement', text: 'A cascade of blood proteins that coat microbes (opsonisation), recruit cells and punch holes in membranes.' },
  ],
  adaptive: [
    { name: 'B cells', text: 'Each carries one unique antibody as its receptor. When activated (usually with T-cell help) they become plasma cells that secrete antibody.' },
    { name: 'Helper T (CD4⁺)', text: 'Recognise antigen on MHC class II and coordinate: they license B cells, activate macrophages and help cytotoxic T cells.' },
    { name: 'Cytotoxic T (CD8⁺)', text: 'Recognise antigen on MHC class I on infected cells and kill them.' },
    { name: 'Memory cells', text: 'Long-lived B and T cells left after an infection that respond faster and stronger next time.' },
  ],
};

const W = 600;
const H = 220;
const PAD = { l: 30, r: 16, t: 12, b: 32 };
const T1 = 30;
const x = t => PAD.l + (t / T1) * (W - PAD.l - PAD.r);
const y = v => PAD.t + (1 - Math.min(v, 1.15) / 1.15) * (H - PAD.t - PAD.b);


export default function ImmuneTimeline() {
  const [mode, setMode] = useState('primary');
  const [day, setDay] = useState(6);
  const [cell, setCell] = useState(null);
  const svgRef = useRef(null);
  const m = MODELS[mode];

  const path = fn => {
    let d = '';
    for (let t = 0; t <= T1; t += 0.25) d += `${d ? 'L' : 'M'}${x(t).toFixed(1)},${y(fn(t)).toFixed(1)}`;
    return d;
  };
  function onMove(e) {
    const r = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setDay(Math.max(0, Math.min(T1, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * T1))));
  }

  const note =
    mode === 'primary'
      ? day < 3
        ? 'Hours to days: innate cells and complement fight the pathogen with generic weapons, causing inflammation. Dendritic cells carry antigen to lymph nodes.'
        : day < 10
          ? 'Days 4–10: the rare T and B cells that match the pathogen are being selected and multiplied (clonal expansion). The pathogen often peaks here, and you feel sick.'
          : 'After 1–2 weeks: antibodies and T cells clear the infection. Most effector cells die off, but memory cells remain.'
      : 'Second exposure: memory cells respond within a couple of days, with far more antibody of higher affinity. The pathogen is cleared before it can build up, often without symptoms. This is what vaccines set up.';

  return (
    <VisualFrame
      title="Innate then adaptive: the immune response over time"
      hint="Hover or tap along the timeline. Switch to a second exposure to see immune memory."
      controls={<>
        <Chip active={mode === 'primary'} color={C.immune} onClick={() => setMode('primary')}>First infection</Chip>
        <Chip active={mode === 'secondary'} color={C.neuron} onClick={() => setMode('secondary')}>Second exposure</Chip>
      </>}
    >
      <div style={{ overflowX: 'auto' }}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: 440, display: 'block', touchAction: 'pan-y' }} onPointerMove={onMove} onPointerDown={onMove} role="img" aria-label="Immune response curves">
          <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke={C.border} />
          {[0, 5, 10, 15, 20, 25, 30].map(t => (
            <text key={t} x={x(t)} y={H - PAD.b + 15} fontSize="10" textAnchor="middle" fill={C.muted}>{t}</text>
          ))}
          <text x={(W + PAD.l) / 2} y={H - 3} fontSize="10" textAnchor="middle" fill={C.muted}>days after exposure</text>

          {mode === 'secondary' && (
            <path d={path(MODELS.primary.adaptive)} fill="none" stroke={C.neuron} strokeWidth="1.5" strokeDasharray="4 4" opacity="0.6" />
          )}
          {SERIES.map(s => <path key={s.id} d={path(m[s.id])} fill="none" stroke={s.color} strokeWidth="2" />)}
          {mode === 'secondary' && <text x={x(18)} y={y(MODELS.primary.adaptive(18)) + 14} fontSize="10" fill={C.muted}>first-time response</text>}

          <line x1={x(day)} x2={x(day)} y1={PAD.t} y2={y(0)} stroke={C.ink} />
          {SERIES.map(s => <circle key={s.id} cx={x(day)} cy={y(m[s.id](day))} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />)}
        </svg>
      </div>
      <Legend items={[
        ...SERIES.map(s => ({ label: s.label, color: s.color, line: true })),
        ...(mode === 'secondary' ? [{ label: 'Adaptive, first infection', color: C.neuron, line: true, dashed: true }] : []),
      ]} />
      <InfoPanel title={`Day ${day}`} color={mode === 'primary' ? C.immune : C.neuron}>
        {note} <RichText text="[@janeway,chaplin2010]" />
      </InfoPanel>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', marginTop: '1rem' }}>
        {Object.entries(CELLS).map(([k, list]) => (
          <div key={k}>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>
              {k === 'innate' ? 'Innate players' : 'Adaptive players'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {list.map(c => (
                <Chip key={c.name} active={cell?.name === c.name} color={k === 'innate' ? C.immune : C.neuron} onClick={() => setCell(cell?.name === c.name ? null : c)}>
                  {c.name}
                </Chip>
              ))}
            </div>
          </div>
        ))}
      </div>
      {cell && <InfoPanel title={cell.name}>{cell.text} <RichText text="[@janeway]" /></InfoPanel>}
    </VisualFrame>
  );
}
