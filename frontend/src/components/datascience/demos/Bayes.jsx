import { useMemo, useState } from 'react';
import DemoShell from '../DemoShell';
import CurveChart from '../CurveChart';
import { Button, Panel, Segmented, Slider, Stat } from '../Controls';
import { usePyResult } from '../../../lib/datascience/py';

const PRIORS = {
  'No idea': [1, 1],
  'Probably fair': [10, 10],
  'Probably heads-heavy': [8, 2],
};

export default function Bayes() {
  const [truth, setTruth] = useState(0.7);
  const [prior, setPrior] = useState('No idea');
  const [flips, setFlips] = useState({ heads: 0, tails: 0 });
  const [a0, b0] = PRIORS[prior];
  const args = useMemo(() => ({ a0, b0, ...flips }), [a0, b0, flips]);
  const { data } = usePyResult('beta_posterior', args);

  const flip = n => setFlips(f => {
    let h = 0;
    for (let i = 0; i < n; i++) if (Math.random() < truth) h++;
    return { heads: f.heads + h, tails: f.tails + n - h };
  });
  const post = data?.posterior;

  return (
    <DemoShell title="Bayesian updating"
      overview="Start with a belief about a coin's chance of heads (dashed), flip it, and the belief updates (solid). More flips make the belief narrower and pull it toward the truth."
      presets={null}>
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '1rem' }}>
        {data && (
          <CurveChart x={data.x} height={300} xDomain={[0, 1]}
            series={[
              { y: data.prior.y, color: '#6b6b6b', dashed: true },
              { y: data.posterior.y, color: '#c0622f', fill: true },
            ]}
            marks={[{ at: truth, color: '#3f7fbf' }]} />
        )}
        <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
          Chance of heads, 0 to 1. <span style={{ color: '#3f7fbf', fontWeight: 700 }}>Blue line</span> = the coin's true value.
        </div>
      </div>
      <Panel>
        <Slider name="True chance of heads" value={truth} min={0.05} max={0.95} step={0.05}
          format={v => v.toFixed(2)} onChange={setTruth} />
        <Segmented name="Starting belief" value={prior} onChange={setPrior}
          options={Object.keys(PRIORS).map(p => ({ value: p, label: p }))} />
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button primary onClick={() => flip(1)}>Flip 1</Button>
          <Button primary onClick={() => flip(10)}>Flip 10</Button>
          <Button primary onClick={() => flip(100)}>Flip 100</Button>
          <Button onClick={() => setFlips({ heads: 0, tails: 0 })}>Reset</Button>
        </div>
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          <Stat name="Heads / tails" value={`${flips.heads} / ${flips.tails}`} />
          <Stat name="Belief" value={post ? post.mean.toFixed(2) : '–'} />
          <Stat name="95% range" value={post ? `${post.lo.toFixed(2)}–${post.hi.toFixed(2)}` : '–'} />
        </div>
      </Panel>
    </DemoShell>
  );
}
