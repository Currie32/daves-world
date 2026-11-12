import { useMemo, useState } from 'react';
import Chart from './Chart';
import { path } from './path';
import { COL } from './colors';
import { simulatePoint, HH } from '../../../lib/explorer/models/hh.js';

// "Try it": the real model, run in the browser each time a slider moves. The grey trace is the normal one.
const NORMAL = { gNa: 100, gK: 100, T: HH.T0, stim: 10 };
const SLIDERS = [
  { key: 'gNa', label: 'Na⁺ channels available', min: 0, max: 150, step: 1, show: v => `${v}% of normal`, color: COL.naLine },
  { key: 'gK', label: 'K⁺ channels available', min: 0, max: 200, step: 1, show: v => `${v}% of normal`, color: COL.kLine },
  { key: 'T', label: 'Temperature of the axon', min: 0, max: 30, step: 0.5, show: v => `${v.toFixed(1)} °C`, color: COL.volt },
  { key: 'stim', label: 'Stimulus strength', min: 0, max: 40, step: 0.5, show: v => `${v} µA/cm²`, color: COL.ext },
];

const run = p => simulatePoint({ tEnd: 30, dt: 0.01, stimulus: { amp: p.stim, start: 5, dur: 1 }, T: p.T, gNaScale: p.gNa / 100, gKScale: p.gK / 100 });

function measure(r) {
  const n = r.V.length;
  let peak = -Infinity, ipk = 0;
  for (let i = 0; i < n; i++) if (r.V[i] > peak) { peak = r.V[i]; ipk = i; }
  let spikes = 0;
  for (let i = 1; i < n; i++) if (r.V[i - 1] < 0 && r.V[i] >= 0) spikes++;
  let trough = Infinity;
  for (let i = ipk; i < n; i++) trough = Math.min(trough, r.V[i]);
  const half = (r.V[0] + peak) / 2;
  let up = null, down = null;
  for (let i = 1; i < n; i++) {
    if (up === null && r.V[i - 1] < half && r.V[i] >= half) up = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (half - r.V[i - 1]) / (r.V[i] - r.V[i - 1]);
    if (up !== null && down === null && r.V[i - 1] >= half && r.V[i] < half) down = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (r.V[i - 1] - half) / (r.V[i - 1] - r.V[i]);
  }
  return { peak, spikes, trough, width: up !== null && down !== null ? down - up : null, spike: spikes > 0 };
}

// the smallest percentage of Na+ channels (to the nearest 1%) that still gives a spike, with the other settings as they are
function naThreshold(p) {
  if (!measure(run({ ...p, gNa: 150 })).spike) return null;
  let lo = 0, hi = 150;
  for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (measure(run({ ...p, gNa: mid })).spike) hi = mid; else lo = mid; }
  return Math.round(hi);
}

const mv = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(0)} mV`;

// The sentence under the picture, computed from the two runs (never fixed text).
function describe(p, now, base, thr) {
  const changed = [];
  if (p.gNa < NORMAL.gNa) changed.push(`Fewer Na⁺ channels (${p.gNa}%)`); else if (p.gNa > NORMAL.gNa) changed.push(`More Na⁺ channels (${p.gNa}%)`);
  if (p.gK < NORMAL.gK) changed.push(`Fewer K⁺ channels (${p.gK}%)`); else if (p.gK > NORMAL.gK) changed.push(`More K⁺ channels (${p.gK}%)`);
  if (p.T < NORMAL.T - 0.05) changed.push(`A colder axon (${p.T.toFixed(1)} °C)`); else if (p.T > NORMAL.T + 0.05) changed.push(`A warmer axon (${p.T.toFixed(1)} °C)`);
  if (p.stim < NORMAL.stim) changed.push('A weaker stimulus'); else if (p.stim > NORMAL.stim) changed.push('A stronger stimulus');
  const head = changed.length ? `${changed.join(', ')}: ` : '';
  if (!now.spike) {
    const hint = thr !== null && p.gNa < thr ? ` With these settings it takes about ${thr}% of the Na⁺ channels to get a spike.` : p.stim < NORMAL.stim * 4 && p.gNa >= 100 ? ' A stronger push might still start one.' : '';
    return `${head}no spike. The voltage only reaches ${mv(now.peak)}, short of the threshold of about −55 mV.${hint}`;
  }
  const parts = [];
  const dp = now.peak - base.peak;
  if (Math.abs(dp) >= 2) parts.push(`the spike is ${Math.abs(dp).toFixed(0)} mV ${dp < 0 ? 'smaller' : 'taller'} (peak ${mv(now.peak)})`);
  if (base.width && now.width) { const r = now.width / base.width; if (r > 1.15) parts.push(`${r.toFixed(1)}× wider, so slower (${now.width.toFixed(1)} ms)`); else if (r < 0.87) parts.push(`${(1 / r).toFixed(1)}× narrower, so faster (${now.width.toFixed(2)} ms)`); }
  const dt = now.trough - base.trough;
  if (dt <= -2) parts.push('the undershoot is deeper'); else if (dt >= 2) parts.push('the undershoot is shallower');
  if (now.spikes > 1) parts.push(`it fires ${now.spikes} times in a row`);
  const lead = parts.length ? parts.join('; ') : changed.length ? 'the spike looks the same as normal' : `the normal spike: peak ${mv(now.peak)}, ${now.width ? now.width.toFixed(1) : '?'} ms wide`;
  const lim = thr !== null && p.gNa < 100 ? ` It would disappear below about ${thr}% Na⁺ channels.` : '';
  return `${head}${head ? lead : lead.charAt(0).toUpperCase() + lead.slice(1)}.${lim}`;
}

export default function TryIt() {
  const [p, setP] = useState(NORMAL);
  const base = useMemo(() => { const r = run(NORMAL); return { r, ...measure(r) }; }, []);
  const cur = useMemo(() => { const r = run(p); return { r, ...measure(r) }; }, [p]);
  const thr = useMemo(() => (p.gNa === NORMAL.gNa && p.gK === NORMAL.gK && p.T === NORMAL.T && p.stim === NORMAL.stim ? null : naThreshold(p)), [p]);
  const same = SLIDERS.every(s => p[s.key] === NORMAL[s.key]);
  const step = 6;   // draw every 6th sample
  return (
    <div className="bx-tryit">
      <div className="bx-sliders">
        {SLIDERS.map(s => (
          <label key={s.key} className="bx-slider" style={{ '--sc': s.color }}>
            <span className="lab">{s.label}<b>{s.show(p[s.key])}</b></span>
            <input type="range" min={s.min} max={s.max} step={s.step} value={p[s.key]} onChange={e => setP({ ...p, [s.key]: parseFloat(e.target.value) })} />
          </label>
        ))}
        <button type="button" className="bx-pillbtn" disabled={same} onClick={() => setP(NORMAL)}>Reset</button>
      </div>
      <Chart label="tryit" x={[0, 30]} y={[-90, 55]} xTicks={[0, 5, 10, 15, 20, 25, 30]} yTicks={[-80, -40, 0, 40]} xLabel="time (ms, real)" yLabel="voltage (mV)" h={220}>
        {(sx, sy) => (
          <g>
            <rect x={sx(5)} width={sx(6) - sx(5)} y={sy(-72)} height={sy(-90) - sy(-72)} fill={COL.ext} opacity="0.25" />
            <text x={sx(6.4)} y={sy(-80)} fontSize="10.5" fill={COL.ext}>stimulus</text>
            <line x1={sx(0)} x2={sx(30)} y1={sy(-55)} y2={sy(-55)} stroke={COL.leak} strokeDasharray="3 4" />
            <text x={sx(30) - 4} y={sy(-55) - 4} fontSize="10.5" textAnchor="end" fill={COL.leak}>threshold ≈ −55 mV</text>
            <path d={path(base.r.t, base.r.V, sx, sy, step)} fill="none" stroke="#b9b2a7" strokeWidth="3" />
            <path d={path(cur.r.t, cur.r.V, sx, sy, step)} fill="none" stroke={COL.volt} strokeWidth="2.4" />
            {!same && <text x={sx(29.5)} y={sy(48)} fontSize="11.5" textAnchor="end" fill="#8a8275">grey line: the normal axon</text>}
          </g>
        )}
      </Chart>
      <p className="bx-says" aria-live="polite">{describe(p, cur, base, thr)}</p>
    </div>
  );
}
