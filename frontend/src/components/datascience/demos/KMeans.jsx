import { useEffect, useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import PointPlot from '../PointPlot';
import { Button, Panel, PointTools, Segmented, Slider, Stat } from '../Controls';
import { CLASS_COLORS } from '../../../lib/datascience/colors';
import { usePyResult } from '../../../lib/datascience/py';
import { blobs, moons } from '../../../lib/datascience/datasets';

const PRESETS = {
  'Three blobs': () => blobs([[2.5, 2.5], [7.5, 3], [5, 7.5]], 25, 0.8),
  'Four blobs': () => blobs([[2.5, 2.5], [7.5, 2.5], [2.5, 7.5], [7.5, 7.5]], 20, 0.8, 7),
  'Overlapping': () => blobs([[4, 5], [6, 5]], 40, 1.3, 3),
  'Moons (fails)': () => moons(50, 0.3),
};

export default function KMeans() {
  const [points, setPoints] = useState(PRESETS['Three blobs']);
  const [k, setK] = useState(3);
  const [seed, setSeed] = useState(1);
  const [step, setStep] = useState(99);
  const [playing, setPlaying] = useState(false);
  const [tool, setTool] = useState(0);

  const xy = useMemo(() => points.map(p => [p.x, p.y]), [points]);
  const { data } = usePyResult('kmeans', { points: xy, k, seed });
  const { data: elbow } = usePyResult('kmeans_elbow', { points: xy });
  const steps = data?.steps ?? [];
  const cur = Math.min(step, steps.length - 1);
  const s = steps[cur];

  const running = playing && cur < steps.length - 1;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setStep(v => v + 1), 650);
    return () => clearInterval(t);
  }, [running]);

  const restart = () => { setSeed(v => v + 1); setStep(0); setPlaying(true); };
  const usable = s && s.labels.length === points.length;

  return (
    <DemoShell title="K-means clustering"
      overview="Pick k centres, assign every point to its nearest centre, move each centre to the middle of its points, repeat until nothing changes."
      presets={Object.keys(PRESETS)} onPreset={n => { setPoints(PRESETS[n]()); setStep(0); setPlaying(true); }}>
      <PointPlot points={points} onChange={setPoints} tool={tool} colorByClass={false}
        pointColors={usable ? s.labels.map(l => CLASS_COLORS[l]) : undefined}>
        {({ sx, sy }) => usable && (
          <>
            {points.map((p, i) => (
              <line key={i} x1={sx(p.x)} y1={sy(p.y)} x2={sx(s.centers[s.labels[i]][0])} y2={sy(s.centers[s.labels[i]][1])}
                stroke={CLASS_COLORS[s.labels[i]]} strokeWidth="1" opacity="0.35" />
            ))}
            {s.centers.map((_, c) => (
              <polyline key={`t${c}`} fill="none" stroke={CLASS_COLORS[c]} strokeWidth="2" strokeDasharray="3 3"
                points={steps.slice(0, cur + 1).map(t => `${sx(t.centers[c][0])},${sy(t.centers[c][1])}`).join(' ')} />
            ))}
            {s.centers.map((c, i) => (
              <path key={`c${i}`} transform={`translate(${sx(c[0])},${sy(c[1])})`} d="M0,-13 L13,0 L0,13 L-13,0 Z"
                fill={CLASS_COLORS[i]} stroke="#1a1a1a" strokeWidth="2.5" />
            ))}
          </>
        )}
      </PointPlot>
      <Panel>
        <Slider name="k (clusters)" value={k} min={1} max={6} onChange={v => { setK(v); setStep(0); setPlaying(true); }} />
        <Slider name={`Iteration${steps.length && cur === steps.length - 1 ? ' (converged)' : ''}`}
          value={cur < 0 ? 0 : cur} min={0} max={Math.max(0, steps.length - 1)} onChange={v => { setPlaying(false); setStep(v); }} />
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button primary onClick={restart}>New random start</Button>
        </div>
        <Stat name="Inertia (sum of squared distances)" value={s ? s.inertia.toFixed(1) : '–'} />
        <Elbow inertia={elbow?.inertia} k={k} onPick={v => { setK(v); setStep(0); setPlaying(true); }} />
        <PointTools tool={tool} setTool={setTool} onClear={() => setPoints([])} />
      </Panel>
    </DemoShell>
  );
}

// Inertia against k: the "elbow" where extra clusters stop helping much.
function Elbow({ inertia, k, onPick }) {
  if (!inertia || inertia.length < 2) return null;
  const W = 260, H = 110, top = Math.max(...inertia);
  const X = i => 14 + (i / (inertia.length - 1)) * (W - 28);
  const Y = v => H - 22 - (v / top) * (H - 36);
  return (
    <div>
      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        Elbow: best inertia for each k
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
        <polyline fill="none" stroke="var(--color-text-muted)" strokeWidth="2" points={inertia.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} />
        {inertia.map((v, i) => (
          <g key={i} onClick={() => onPick(i + 1)} style={{ cursor: 'pointer' }}>
            <circle cx={X(i)} cy={Y(v)} r={i + 1 === k ? 6 : 4} fill={i + 1 === k ? 'var(--color-accent)' : 'var(--color-text-muted)'} />
            <text x={X(i)} y={H - 6} fontSize="11" textAnchor="middle" fill="var(--color-text-muted)">{i + 1}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
