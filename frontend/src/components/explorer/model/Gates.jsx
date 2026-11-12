import Chart from './Chart';
import { path } from './path';
import { COL } from './colors';
import { steadyState } from '../../../lib/explorer/models/hh.js';
import { liveAt } from './live';

const VS = Array.from({ length: 151 }, (_, i) => -100 + i);
const SS = VS.map(v => steadyState(v));
const lerpHex = (a, b, u) => { const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); const x = p(a), y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * u)).join(',')})`; };

// A tiny channel drawn like the 3D ones: two blocks in the membrane with a pore between them, and a gate that
// moves with its value. kind 'swing': a lens at the inner mouth that swings open (m, n). kind 'ball': the
// inactivation ball that plugs the pore when h is low.
function GateIcon({ kind, value, open, shut }) {
  const body = lerpHex(shut, open, kind === 'ball' ? 1 : value);
  const swing = value * 85;                       // degrees: the lens swings down out of the pore
  const plug = 1 - value;                         // ball: 1 = plugging the pore
  const bx = 92 - 32 * plug, by = 104 - 30 * plug;   // the ball hangs off the channel and swings into the pore mouth when h is low
  return (
    <svg viewBox="0 0 150 130" width="150" height="130" aria-hidden="true">
      <rect x="0" y="46" width="150" height="30" rx="4" fill="#f0d89a" stroke="#c9ae6c" />
      <text x="3" y="42" fontSize="10" fill={COL.muted}>outside</text>
      <text x="3" y="90" fontSize="10" fill={COL.muted}>inside</text>
      <rect x="40" y="26" width="30" height="76" rx="12" fill={body} stroke="#4a5a57" strokeWidth="1.4" />
      <rect x="80" y="26" width="30" height="76" rx="12" fill={body} stroke="#4a5a57" strokeWidth="1.4" />
      {kind === 'swing' && <g transform={`translate(70 96) rotate(${swing})`}><rect x="0" y="-4.5" width="12" height="9" rx="4.5" fill="#4b4f59" /></g>}
      {kind === 'ball' && <g><path d={`M110 100 Q122 116 ${bx + 8} ${by + 4}`} stroke="#8a8275" fill="none" strokeWidth="2" /><circle cx={bx} cy={by} r="9" fill={lerpHex(COL.ball, '#d9ccaa', 1 - plug)} stroke="#8a5a14" strokeWidth="1.2" /></g>}
    </svg>
  );
}

const ROWS = [
  { key: 'm', name: 'activation gate (m)', sub: 'Na⁺ channel: swings open as the voltage rises', kind: 'swing', open: COL.naOpen, shut: COL.naShut, color: COL.naLine, say: v => `${Math.round(v * 100)}% open` },
  { key: 'h', name: 'inactivation gate (h)', sub: 'Na⁺ channel: the ball that plugs the pore a moment after it opens', kind: 'ball', open: COL.naOpen, shut: COL.naShut, color: COL.ball, say: v => `${Math.round((1 - v) * 100)}% plugged` },
  { key: 'n', name: 'K⁺ gate (n)', sub: 'K⁺ channel: opens slowly as the voltage rises', kind: 'swing', open: COL.kOpen, shut: '#cfc6dc', color: COL.kLine, say: v => `${Math.round(v * 100)}% open` },
];

export default function Gates({ t }) {
  const L = liveAt(t), ss = steadyState(L.V);
  return (
    <div>
      <div className="bx-gateicons">
        {ROWS.map(r => (
          <div className="bx-gate" key={r.key}>
            <GateIcon kind={r.kind} value={L[r.key]} open={r.open} shut={r.shut} />
            <b style={{ color: r.color === COL.ball ? '#9a5a10' : r.color }}>{r.name}</b>
            <span className="v">{r.say(L[r.key])}</span>
            <span className="sub">{r.sub}</span>
          </div>
        ))}
      </div>
      <Chart label="gates" x={[-100, 50]} y={[0, 1]} xTicks={[-100, -75, -50, -25, 0, 25, 50]} yTicks={[0, 0.5, 1]} xLabel="voltage across the membrane (mV)" yLabel="how open the gate wants to be" h={200}>
        {(sx, sy, box) => (
          <g>
            <rect x={sx(-70)} width={sx(-60) - sx(-70)} y={box.pad.t} height={box.h - box.pad.t - box.pad.b} fill={COL.rest} opacity="0.1" />
            <text x={sx(-65)} y={box.pad.t + 11} fontSize="10" textAnchor="middle" fill={COL.rest}>rest</text>
            <path d={path(VS, SS.map(s => s.m), sx, sy)} fill="none" stroke={COL.naLine} strokeWidth="2.6" />
            <path d={path(VS, SS.map(s => s.h), sx, sy)} fill="none" stroke={COL.ball} strokeWidth="2.6" />
            <path d={path(VS, SS.map(s => s.n), sx, sy)} fill="none" stroke={COL.kLine} strokeWidth="2.6" />
            <text x={sx(-12)} y={sy(0.78)} fontSize="12" fontWeight="700" fill={COL.naInk}>m</text>
            <text x={sx(-92)} y={sy(0.93)} fontSize="12" fontWeight="700" fill="#9a5a10">h</text>
            <text x={sx(26)} y={sy(0.8)} fontSize="12" fontWeight="700" fill={COL.kInk}>n</text>
            <line x1={sx(L.V)} x2={sx(L.V)} y1={box.pad.t} y2={box.h - box.pad.b} stroke="#333" strokeDasharray="4 3" />
            {[['m', COL.naLine], ['h', COL.ball], ['n', COL.kLine]].map(([k, c]) => <circle key={k} cx={sx(L.V)} cy={sy(ss[k])} r="5" fill={c} stroke="#fff" strokeWidth="1.6" />)}
          </g>
        )}
      </Chart>
      <p className="bx-cap">Each curve says where its gate heads at a given voltage (it takes a moment to get there, which is why the spike has a shape). The dashed line is the voltage in the scene now, {L.V.toFixed(0).replace('-', '−')} mV. Rising voltage opens m and n and closes h: sodium floods in first, then h plugs it and n lets potassium out.</p>
    </div>
  );
}
