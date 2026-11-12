import { useMemo } from 'react';
import Chart from './Chart';
import { path } from './path';
import { COL } from './colors';
import { simulatePoint } from '../../../lib/explorer/models/hh.js';
import { results } from '../../../knowledge';

// "Does it match reality?": our spike with the published targets drawn as bands on the same plot. The checks
// and their numbers come from the test run (the results file), the curve is the same model run live.
const ok = (res, id) => !!(res && res.results[id] && res.results[id].pass);
const mvs = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} mV`;

function Check({ pass }) { return <span className={`bx-tick ${pass ? 'y' : 'n'}`} aria-label={pass ? 'check passed' : 'check failed'}>{pass ? '✓' : '✗'}</span>; }

// a comparison bar: ours against a published value, with the tolerance shaded
function Bar({ ours, theirs, tol, unit, theirsLabel, pass, oursLabel }) {
  const max = Math.max(ours, theirs * (1 + tol / 100)) * 1.08, pc = v => `${(v / max) * 100}%`;
  return (
    <div className="bx-bar">
      <div className="row"><span className="who">{oursLabel}</span><div className="track"><i className="fill" style={{ width: pc(ours), background: COL.volt }} /></div><b>{ours.toFixed(1)} {unit}</b><Check pass={pass} /></div>
      <div className="row"><span className="who">{theirsLabel}</span><div className="track"><i className="band" style={{ left: pc(theirs * (1 - tol / 100)), width: `${(theirs * 2 * tol / 100 / max) * 100}%` }} /><i className="fill" style={{ width: pc(theirs), background: '#9a9285' }} /></div><b>{theirs} {unit}</b><span /></div>
    </div>
  );
}

export default function Reality({ model }) {
  const res = results[model.id];
  const V = Object.fromEntries(model.validation.map(v => [v.id, v]));
  const r = useMemo(() => simulatePoint({ tEnd: 30, dt: 0.01, stimulus: { amp: 10, start: 5, dur: 1 } }), []);
  const m = id => res && res.results[id] && res.results[id].measured;
  const bands = ['spike-peak', 'undershoot'].map(id => V[id]);
  const vel = m('conduction-velocity'), sq = m('sqrt-diameter');
  const total = model.validation.length, passed = res ? model.validation.filter(v => ok(res, v.id)).length : 0;
  // where the model's own spike crosses half height (for the width bracket)
  let pk = -Infinity; for (const v of r.V) pk = Math.max(pk, v);
  const half = (r.V[0] + pk) / 2; let up = null, down = null;
  for (let i = 1; i < r.V.length; i++) {
    if (up === null && r.V[i - 1] < half && r.V[i] >= half) up = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (half - r.V[i - 1]) / (r.V[i] - r.V[i - 1]);
    if (up !== null && down === null && r.V[i - 1] >= half && r.V[i] < half) down = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (r.V[i - 1] - half) / (r.V[i - 1] - r.V[i]);
  }
  const W = V['spike-width'].band;
  return (
    <div>
      <Chart label="reality" x={[3, 15]} y={[-90, 55]} xTicks={[3, 5, 7, 9, 11, 13, 15]} yTicks={[-80, -40, 0, 40]} xLabel="time (ms, real)" yLabel="voltage (mV)" h={250}>
        {(sx, sy) => (
          <g>
            {bands.map(b => <rect key={b.id} x={sx(3)} width={sx(15) - sx(3)} y={sy(b.band.max)} height={sy(b.band.min) - sy(b.band.max)} fill={ok(res, b.id) ? COL.ok : COL.bad} opacity="0.13" />)}
            <text x={sx(14.9)} y={sy(37.5) + 4} textAnchor="end" fontSize="11" fill={ok(res, 'spike-peak') ? COL.ok : COL.bad}>published peak range {ok(res, 'spike-peak') ? '✓' : '✗'}</text>
            <text x={sx(3.2)} y={sy(-80) + 4} fontSize="11" fill={ok(res, 'undershoot') ? COL.ok : COL.bad}>published undershoot: below −70 mV {ok(res, 'undershoot') ? '✓' : '✗'}</text>
            {up !== null && down !== null && <g>
              <rect x={sx(up + W.min)} width={sx(up + W.max) - sx(up + W.min)} y={sy(half) - 7} height="14" fill={ok(res, 'spike-width') ? COL.ok : COL.bad} opacity="0.2" />
              <line x1={sx(up)} x2={sx(down)} y1={sy(half)} y2={sy(half)} stroke="#333" strokeWidth="2" />
              <line x1={sx(up)} x2={sx(up)} y1={sy(half) - 6} y2={sy(half) + 6} stroke="#333" strokeWidth="2" />
              <line x1={sx(down)} x2={sx(down)} y1={sy(half) - 6} y2={sy(half) + 6} stroke="#333" strokeWidth="2" />
              <text x={sx(up + W.max) + 5} y={sy(half) + 4} fontSize="11" fill="#333">spike width {ok(res, 'spike-width') ? '✓' : '✗'}</text>
              <text x={sx(up + W.min)} y={sy(half) + 24} fontSize="10.5" fill={COL.ok}>green: published width range</text>
            </g>}
            <path d={path(r.t, r.V, sx, sy, 4)} fill="none" stroke={COL.volt} strokeWidth="2.8" />
          </g>
        )}
      </Chart>
      <ul className="bx-checks">
        <li><Check pass={ok(res, 'spike-peak')} /> <span>Peak {m('spike-peak') ? mvs(m('spike-peak').peak) : '?'}: inside the published +30 to +45 mV band.</span></li>
        <li><Check pass={ok(res, 'undershoot')} /> <span>Undershoot to {m('undershoot') ? mvs(m('undershoot').trough) : '?'}: below −70 mV, as in the real axon.</span></li>
        <li><Check pass={ok(res, 'spike-width')} /> <span>Width {m('spike-width') ? m('spike-width').width_ms.toFixed(2) : '?'} ms at half height: inside the 0.5 to 2.5 ms range.</span></li>
        <li><Check pass={ok(res, 'rest-potential')} /> <span>Rests at {m('rest-potential') ? mvs(m('rest-potential').V_REST) : '?'}, and settles back there after a nudge.</span></li>
      </ul>
      <h4 className="bx-minih">How fast does the pulse travel?</h4>
      {vel && <Bar oursLabel="our model" theirsLabel="Hodgkin & Huxley" ours={vel.velocity_m_per_s} theirs={V['conduction-velocity'].compare.value} tol={V['conduction-velocity'].compare.tolerancePercent} unit="m/s" pass={ok(res, 'conduction-velocity')} />}
      <p className="bx-cap">A 476 µm axon at 18.5 °C. The pale band is the allowed ±{V['conduction-velocity'].compare.tolerancePercent}%.</p>
      {sq && <Bar oursLabel="our model" theirsLabel="square-root law" ours={sq.ratio} theirs={V['sqrt-diameter'].compare.value} tol={V['sqrt-diameter'].compare.tolerancePercent} unit="×" pass={ok(res, 'sqrt-diameter')} />}
      <p className="bx-cap">Make an axon 4 times thicker and the pulse should go 2 times faster. Ours: {sq ? sq.ratio.toFixed(2) : '?'}×.</p>
      <p className="bx-tested"><b>{passed} of {total}</b> automatic checks pass{res ? ` (the test run of ${res.ranAt.slice(0, 10)} wrote these numbers; they are not typed in)` : ''}. The full list is below.</p>
    </div>
  );
}
