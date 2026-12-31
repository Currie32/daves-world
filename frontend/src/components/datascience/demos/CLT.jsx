import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import Histogram from '../Histogram';
import { Button, Panel, Segmented, Slider } from '../Controls';
import { gauss, rng } from '../../../lib/datascience/datasets';

// Each source draws one value from a deliberately non-normal distribution on ~[0, 10].
const SOURCES = {
  Uniform: r => r() * 10,
  Skewed: r => Math.min(10, -Math.log(1 - r()) * 2),
  Bimodal: r => Math.min(10, Math.max(0, (r() < 0.5 ? 2 : 8) + gauss(r) * 0.8)),
  'Dice roll': r => 1 + Math.floor(r() * 6),
};

const gaussPdf = (m, s) => x => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));

export default function CLT() {
  const [source, setSource] = useState('Skewed');
  const [n, setN] = useState(5);
  const [seed, setSeed] = useState(1);

  const { raw, mean, sd, means } = useMemo(() => {
    const r = rng(seed * 7919 + n), draw = SOURCES[source];
    const raw = Array.from({ length: 20000 }, () => draw(r));
    const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
    const sd = Math.sqrt(raw.reduce((a, b) => a + (b - mean) ** 2, 0) / raw.length);
    const means = Array.from({ length: 3000 }, () => {
      let t = 0;
      for (let i = 0; i < n; i++) t += draw(r);
      return t / n;
    });
    return { raw, mean, sd, means };
  }, [source, n, seed]);

  return (
    <DemoShell title="Central limit theorem" needsPython={false}
      overview="Average n draws from any shape of distribution, repeat thousands of times, and the averages pile up into a bell curve. Bigger n gives a tighter bell, with width σ/√n."
      >
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '1rem' }}>
        <Caption>One draw (the source)</Caption>
        <Histogram data={raw} domain={[0, 10]} bins={source === 'Dice roll' ? 6 : 40} height={150} marks={[mean]} />
        <Caption>Average of {n} draw{n > 1 ? 's' : ''}, 3,000 times</Caption>
        <Histogram data={means} domain={[0, 10]} bins={50} color="#3f7fbf" curve={gaussPdf(mean, sd / Math.sqrt(n))} marks={[mean]} />
        <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Black curve: the normal bell the theorem predicts.</div>
      </div>
      <Panel>
        <Segmented name="Source distribution" value={source} onChange={setSource}
          options={Object.keys(SOURCES).map(s => ({ value: s, label: s }))} />
        <Slider name="Draws per average (n)" value={n} min={1} max={100} onChange={setN} />
        <div><Button onClick={() => setSeed(v => v + 1)}>Redraw</Button></div>
      </Panel>
    </DemoShell>
  );
}

function Caption({ children }) {
  return <div style={{ fontSize: '0.78rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-muted)', margin: '0.4rem 0 0.2rem' }}>{children}</div>;
}
