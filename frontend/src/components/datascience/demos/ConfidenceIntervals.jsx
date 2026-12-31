import { useEffect, useState } from 'react';
import DemoShell from '../DemoShell';
import { Button, Panel, Segmented, Slider, Stat } from '../Controls';
import { callPy, usePyodide } from '../../../lib/datascience/py';

const MU = 50, SIGMA = 10, COUNT = 40;

export default function ConfidenceIntervals() {
  const [n, setN] = useState(10);
  const [level, setLevel] = useState(0.95);
  const [seed, setSeed] = useState(1);
  const [tally, setTally] = useState({ n: 0, level: 0, hit: 0, total: 0 });
  const engine = usePyodide();
  const [data, setData] = useState(null);

  // Draw a fresh set of samples; coverage is tallied across redraws and
  // restarts whenever n or the level changes.
  useEffect(() => {
    if (engine !== 'ready') return;
    let stale = false;
    callPy('confidence_intervals', { n, level, seed, count: COUNT, mu: MU, sigma: SIGMA }).then(r => {
      if (stale) return;
      setData(r);
      const hit = r.covers.filter(Boolean).length;
      setTally(t => (t.n === n && t.level === level ? { ...t, hit: t.hit + hit, total: t.total + COUNT } : { n, level, hit, total: COUNT }));
    });
    return () => { stale = true; };
  }, [engine, n, level, seed]);

  const W = 600, rowH = 12, H = COUNT * rowH + 30, lo = 25, hi = 75;
  const X = v => 10 + ((v - lo) / (hi - lo)) * (W - 20);

  return (
    <DemoShell title="Confidence intervals"
      overview={`Each bar is a ${Math.round(level * 100)}% interval from a fresh sample of ${n}. The true mean (${MU}) is fixed; the bars move. About ${Math.round(level * 100)}% of bars should cover it.`}
      >
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '1rem' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
          <line x1={X(MU)} x2={X(MU)} y1="0" y2={H - 22} stroke="var(--color-text)" strokeDasharray="4 3" strokeWidth="1.5" />
          {data?.lo.map((l, i) => {
            const c = data.covers[i] ? '#3f7fbf' : '#c0622f', y = 8 + i * rowH;
            return (
              <g key={i}>
                <line x1={X(l)} x2={X(data.hi[i])} y1={y} y2={y} stroke={c} strokeWidth="3" strokeLinecap="round" />
                <circle cx={X(data.mean[i])} cy={y} r="3" fill={c} />
              </g>
            );
          })}
          {[30, 40, 50, 60, 70].map(v => (
            <text key={v} x={X(v)} y={H - 6} fontSize="12" textAnchor="middle" fill="var(--color-text-muted)">{v}</text>
          ))}
        </svg>
      </div>
      <Panel>
        <Slider name="Sample size (n)" value={n} min={3} max={100} onChange={setN} />
        <Segmented name="Confidence level" value={level} onChange={setLevel}
          options={[0.8, 0.9, 0.95, 0.99].map(v => ({ value: v, label: `${Math.round(v * 100)}%` }))} />
        <div><Button primary onClick={() => setSeed(v => v + 1)}>Draw 40 new samples</Button></div>
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          <Stat name="This draw" value={data ? `${data.covers.filter(Boolean).length} / ${COUNT}` : '–'} />
          <Stat name="All draws" value={tally.total ? `${((tally.hit / tally.total) * 100).toFixed(0)}%` : '–'} />
        </div>
        <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
          <span style={{ color: '#3f7fbf', fontWeight: 700 }}>Blue</span> covers the true mean, <span style={{ color: '#c0622f', fontWeight: 700 }}>orange</span> misses it. Small samples give wide bars.
        </div>
      </Panel>
    </DemoShell>
  );
}
