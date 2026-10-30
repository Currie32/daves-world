import { useRef, useState } from 'react';
import { C } from '../shared';
import { InfoPanel, Legend, RichText, Slider, VisualFrame } from '../ui';

// Hypothetical biomarker model (Jack et al. 2013) with each curve placed so it
// first becomes detectable (crosses 10%) at the time reported by DIAN for
// inherited Alzheimer's (Bateman et al. 2012). Years are relative to expected
// symptom onset.
const SERIES = [
  { id: 'amyloid', label: 'Amyloid-β', color: C.amyloid, mid: -16, spread: 4 },
  { id: 'tau', label: 'Tau', color: C.tau, mid: -6, spread: 4 },
  { id: 'neuro', label: 'Neurodegeneration', color: C.neurodeg, mid: -3, spread: 4 },
  { id: 'cog', label: 'Cognitive impairment', color: C.cognition, mid: 0, spread: 4.5 },
];

const MILESTONES = [
  { t: -25, text: 'CSF Aβ42 starts to fall: Aβ is getting trapped in plaques.' },
  { t: -15, text: 'Amyloid visible on PET; CSF tau rising; hippocampal shrinkage detectable on MRI.' },
  { t: -10, text: 'Brain glucose metabolism drops; subtle episodic memory problems on testing.' },
  { t: -5, text: 'Global cognitive impairment measurable (CDR scale).' },
  { t: 0, text: 'Expected age of symptom onset (based on the parent\'s age at onset).' },
];

const T0 = -30;
const T1 = 10;
const W = 600;
const H = 250;
const PAD = { l: 40, r: 120, t: 14, b: 34 };
const x = t => PAD.l + ((t - T0) / (T1 - T0)) * (W - PAD.l - PAD.r);
const y = v => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
const f = (s, t) => 1 / (1 + Math.exp(-(t - s.mid) / s.spread));

// Direct labels at the right end, nudged apart so they don't overlap.
const labelYs = SERIES.map(s => ({ s, ly: y(f(s, T1)) + 4 }))
  .sort((a, b) => a.ly - b.ly)
  .reduce((out, l) => {
    const prev = out.length ? out[out.length - 1].ly : -Infinity;
    return [...out, { ...l, ly: Math.max(l.ly, prev + 13, PAD.t + 4) }];
  }, []);


export default function BiomarkerTimeline() {
  const [t, setT] = useState(-15);
  const svgRef = useRef(null);
  const milestone = [...MILESTONES].reverse().find(m => m.t <= t);

  function onMove(e) {
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const tt = T0 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (T1 - T0);
    setT(Math.max(T0, Math.min(T1, Math.round(tt))));
  }

  const path = s => {
    let d = '';
    for (let tt = T0; tt <= T1; tt += 0.5) d += `${d ? 'L' : 'M'}${x(tt).toFixed(1)},${y(f(s, tt)).toFixed(1)}`;
    return d;
  };

  return (
    <VisualFrame
      title="Decades of silent disease"
      hint="Move along the timeline (drag the slider or hover the chart). Year 0 = when symptoms are expected to begin."
    >
      <div style={{ overflowX: 'auto' }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', minWidth: 460, display: 'block', touchAction: 'pan-y' }}
          onPointerMove={onMove}
          onPointerDown={onMove}
          role="img"
          aria-label="Biomarker curves over time"
        >
          {/* gridlines */}
          {[0, 0.5, 1].map(v => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={C.border} />
              <text x={PAD.l - 6} y={y(v) + 4} fontSize="10" textAnchor="end" fill={C.muted}>{v === 0 ? 'normal' : v === 1 ? 'max' : ''}</text>
            </g>
          ))}
          {[-30, -25, -20, -15, -10, -5, 0, 5, 10].map(tt => (
            <text key={tt} x={x(tt)} y={H - PAD.b + 16} fontSize="10" textAnchor="middle" fill={C.muted}>{tt > 0 ? `+${tt}` : tt}</text>
          ))}
          <text x={(PAD.l + W - PAD.r) / 2} y={H - 4} fontSize="10" textAnchor="middle" fill={C.muted}>years from expected symptom onset</text>
          <line x1={x(0)} x2={x(0)} y1={PAD.t} y2={H - PAD.b} stroke={C.faint} strokeDasharray="3 3" />
          <text x={x(0) + 4} y={H - PAD.b - 6} fontSize="10" fill={C.muted}>symptoms begin</text>

          {SERIES.map(s => <path key={s.id} d={path(s)} fill="none" stroke={s.color} strokeWidth="2" />)}
          {labelYs.map(({ s, ly }) => (
            <text key={s.id} x={W - PAD.r + 6} y={ly} fontSize="11" fill={C.ink}>{s.label}</text>
          ))}

          {/* cursor */}
          <line x1={x(t)} x2={x(t)} y1={PAD.t} y2={H - PAD.b} stroke={C.ink} strokeWidth="1" />
          {SERIES.map(s => (
            <circle key={s.id} cx={x(t)} cy={y(f(s, t))} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />
          ))}
          {MILESTONES.map(m => (
            <circle key={m.t} cx={x(m.t)} cy={H - PAD.b} r="3.5" fill={m.t <= t ? C.ink : '#fff'} stroke={C.ink} />
          ))}
        </svg>
      </div>
      <Legend items={SERIES.map(s => ({ label: s.label, color: s.color, line: true }))} />
      <div style={{ marginTop: '0.6rem' }} />
      <Slider label="Year" value={t} min={T0} max={T1} onChange={setT} format={v => (v > 0 ? `+${v}` : `${v}`) + ' yr'} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', marginTop: '0.6rem' }}>
        {SERIES.map(s => (
          <div key={s.id} style={{ fontSize: '0.82rem', borderLeft: `3px solid ${s.color}`, paddingLeft: '0.5rem' }}>
            <div style={{ color: 'var(--color-text-muted)' }}>{s.label}</div>
            <div style={{ fontWeight: 600 }}>{Math.round(f(s, t) * 100)}% of max</div>
          </div>
        ))}
      </div>
      {milestone && (
        <InfoPanel title={`${milestone.t === 0 ? 'Year 0' : `${milestone.t} years`}`}>
          {milestone.text} <RichText text="[@bateman2012]" />
        </InfoPanel>
      )}
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0.6rem 0 0' }}>
        Curve shapes are the hypothetical model of <RichText text="[@jack2013]" />, positioned using the DIAN timings for inherited Alzheimer's <RichText text="[@bateman2012]" />. Exact timing varies between people and is less certain in the common late-onset form.
      </p>
    </VisualFrame>
  );
}
