import { useState } from 'react';
import DemoShell from '../DemoShell';
import CurveChart from '../CurveChart';
import { Panel, Segmented, Slider, Stat } from '../Controls';
import { usePyResult } from '../../../lib/datascience/py';

// name -> params: [key, label, min, max, step, default]
const DISTS = {
  normal: [['mean', 'Mean', -5, 5, 0.1, 0], ['sd', 'Std dev', 0.3, 4, 0.1, 1]],
  t: [['df', 'Degrees of freedom', 1, 30, 1, 5]],
  uniform: [['low', 'Low', -3, 3, 0.1, 0], ['high', 'High', 3.5, 10, 0.1, 4]],
  exponential: [['rate', 'Rate', 0.2, 3, 0.1, 1]],
  gamma: [['shape', 'Shape', 0.5, 10, 0.1, 2], ['scale', 'Scale', 0.3, 3, 0.1, 1]],
  beta: [['a', 'α', 0.3, 10, 0.1, 2], ['b', 'β', 0.3, 10, 0.1, 5]],
  binomial: [['n', 'Trials n', 1, 60, 1, 20], ['p', 'Probability p', 0.01, 0.99, 0.01, 0.4]],
  poisson: [['rate', 'Rate λ', 0.5, 30, 0.5, 4]],
  geometric: [['p', 'Probability p', 0.05, 0.9, 0.01, 0.3]],
};
const defaults = name => Object.fromEntries(DISTS[name].map(([k, , , , , d]) => [k, d]));
const LABEL = { t: 'Student t' };

// P(from <= X <= to) from a cdf sampled on xs (linear interpolation).
function interp(xs, cdf, v) {
  if (v <= xs[0]) return 0;
  if (v >= xs[xs.length - 1]) return 1;
  let i = 1;
  while (xs[i] < v) i++;
  return cdf[i - 1] + ((cdf[i] - cdf[i - 1]) * (v - xs[i - 1])) / (xs[i] - xs[i - 1]);
}

export default function Distributions() {
  const [name, setName] = useState('normal');
  const [params, setParams] = useState(defaults('normal'));
  const [frac, setFrac] = useState([0.35, 0.65]);
  const { data } = usePyResult('distribution', { name, params });
  const fresh = data && DISTS[name].every(([k]) => k in params);

  const pick = n => { setName(n); setParams(defaults(n)); };
  let shade, prob;
  if (fresh) {
    const lo = data.x[0], hi = data.x[data.x.length - 1];
    let a = lo + frac[0] * (hi - lo), b = lo + frac[1] * (hi - lo);
    if (data.discrete) {
      a = Math.ceil(a); b = Math.floor(b);
      prob = data.x.reduce((t, x, i) => (x >= a && x <= b ? t + data.y[i] : t), 0);
    } else {
      prob = interp(data.x, data.cdf, b) - interp(data.x, data.cdf, a);
    }
    shade = [a, b];
  }

  return (
    <DemoShell title="Distribution explorer"
      overview="Pick a distribution, move its parameters, and watch the shape change. The shaded band shows the probability of landing between two values."
      needsPython>
      <>
        {fresh && (
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '1rem' }}>
            <CurveChart x={data.x} height={300}
              series={[{ y: data.y, color: '#c0622f', bars: data.discrete, fill: !data.discrete }]}
              shade={shade} marks={[{ at: data.mean }]} />
          </div>
        )}
      </>
      <Panel>
        <Segmented name="Distribution" value={name} onChange={pick}
          options={Object.keys(DISTS).map(n => ({ value: n, label: LABEL[n] || n[0].toUpperCase() + n.slice(1) }))} />
        {DISTS[name].map(([k, label, min, max, step]) => (
          <Slider key={k} name={label} value={params[k] ?? min} min={min} max={max} step={step}
            onChange={v => setParams(p => ({ ...p, [k]: v }))} />
        ))}
        <Slider name="Band from" value={frac[0]} min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
          onChange={v => setFrac(([, b]) => [Math.min(v, b), b])} />
        <Slider name="Band to" value={frac[1]} min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
          onChange={v => setFrac(([a]) => [a, Math.max(v, a)])} />
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          <Stat name="P(in band)" value={prob != null ? `${(prob * 100).toFixed(1)}%` : '–'} />
          <Stat name="Mean" value={fresh && data.mean != null ? data.mean.toFixed(2) : '–'} />
          <Stat name="Std dev" value={fresh && data.sd != null ? data.sd.toFixed(2) : '–'} />
        </div>
      </Panel>
    </DemoShell>
  );
}
