import { useEffect, useState } from 'react';
import Katex from '../Katex';
import Chart from './Chart';
import { path } from './path';
import { COL } from './colors';
import { liveAt, traces } from './live';

// The membrane equation as a picture: one card per term, coloured like the thing it stands for in the scene and
// the graphs. Hover or tap a card: its channels light up in the 3D scene, its curve is drawn bold in the graph,
// and a plain sentence says what it means. Each card shows its live value at the current moment of the pulse.
const TERMS = [
  { id: 'cap', sym: 'C_m\\,\\frac{dV}{dt}', formula: null, name: 'capacitor', color: COL.volt, part: 'bilayer', curve: 'V', field: 'cap',
    meaning: 'The capacitor term: how fast the voltage across the membrane is changing right now. The membrane stores charge like a capacitor, so current has to flow to change the voltage.' },
  { id: 'na', sym: 'I_{Na}', formula: '\\bar g_{Na}\\,m^3 h\\,(V - E_{Na})', name: 'sodium current', color: COL.naOpen, ink: COL.naInk, part: 'nav', curve: 'gNa', field: 'INa',
    meaning: 'Sodium current: how much Na⁺ is flowing through the open Na⁺ channels right now. Negative means Na⁺ is flowing into the axon.' },
  { id: 'k', sym: 'I_K', formula: '\\bar g_K\\,n^4\\,(V - E_K)', name: 'potassium current', color: COL.kOpen, ink: COL.kInk, part: 'kv', curve: 'gK', field: 'IK',
    meaning: 'Potassium current: how much K⁺ is flowing out through the open K⁺ channels right now. Positive means K⁺ is leaving the axon.' },
  { id: 'l', sym: 'I_L', formula: 'g_L\\,(V - E_L)', name: 'leak', color: COL.leak, part: null, curve: 'gL', field: 'IL',
    meaning: 'Leak current: a small, steady trickle through channels that are always open. It is what makes the resting voltage sit where it does.' },
  { id: 'ext', sym: 'I_{ext}', formula: null, name: 'from next door', color: COL.ext, part: null, curve: null, field: 'Iext',
    meaning: 'Current arriving from the next bit of axon (or from an electrode). This is what starts a pulse and what carries it along.' },
];
const OPS = { cap: '', na: '=  −', k: '−', l: '−', ext: '+' };
const fmt = v => `${v < 0 ? '−' : ''}${Math.abs(v) >= 100 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(1)}`;

export default function EquationPicture({ api, t, active, setActive, pinned, setPinned }) {
  const [built, setBuilt] = useState(0);        // changes each time "Build it up" is pressed
  const L = liveAt(t), tr = traces();
  const cur = TERMS.find(x => x.id === active);
  // light up the matching channels in the 3D scene (the engine's own hover tint)
  useEffect(() => { if (api) api.highlight(cur && cur.part ? cur.part : null); }, [api, cur]);
  useEffect(() => () => { if (api) api.highlight(null); }, [api]);

  const bold = id => !active || active === id;
  return (
    <div>
      <div className="bx-eqrow" role="group" aria-label="The membrane equation, one card per term" key={built}>
        {TERMS.map((tm, i) => (
          <div className="bx-eqitem" key={tm.id} style={built ? { animation: `bxpop .5s ${i * 0.55}s both` } : undefined}>
            {OPS[tm.id] && <span className="bx-op">{OPS[tm.id]}</span>}
            <button type="button" className={`bx-term${active === tm.id ? ' on' : ''}${pinned === tm.id ? ' pin' : ''}`}
              style={{ '--tc': tm.color }}
              onMouseEnter={() => setActive(tm.id)} onMouseLeave={() => setActive(pinned)}
              onFocus={() => setActive(tm.id)} onBlur={() => setActive(pinned)}
              onClick={() => { const p = pinned === tm.id ? null : tm.id; setPinned(p); setActive(p || tm.id); }}
              aria-pressed={pinned === tm.id} aria-label={`${tm.name}: ${tm.meaning}`}>
              <span className="sym"><Katex tex={tm.sym} /></span>
              <span className="nm">{tm.name}</span>
              {tm.formula && <span className="fo"><Katex tex={tm.formula} /></span>}
              <span className="val" style={{ color: tm.ink || tm.color }}>{fmt(L[tm.field])}<small> µA/cm²</small></span>
            </button>
          </div>
        ))}
      </div>
      <div className="bx-eqtools">
        <button type="button" className="bx-pillbtn" onClick={() => setBuilt(b => b + 1)}>▶ Build it up, term by term</button>
        <span className="bx-eqhint">Hover or tap a term. Numbers are live: they change as the pulse passes the electrode.</span>
      </div>
      <p className="bx-meaning" aria-live="polite" style={{ borderLeftColor: cur ? cur.color : 'var(--color-border)' }}>
        {cur ? cur.meaning : 'Read it as: the voltage changes (capacitor) by whatever the sodium, potassium and leak currents, plus current from next door, add up to.'}
      </p>
      <Chart label="conductances" x={[0, 12]} y={[0, 40]} xTicks={[0, 2, 4, 6, 8, 10, 12]} yTicks={[0, 10, 20, 30, 40]} xLabel="time (ms, real)" yLabel="conductance (mS/cm²)" h={190}
        y2={{ range: [-85, 50], ticks: [-80, -40, 0, 40], label: 'voltage (mV)' }}>
        {(sx, sy, box, sy2) => (
          <g>
            <path d={path(tr.t, tr.V, sx, sy2)} fill="none" stroke={COL.volt} strokeWidth={active === 'cap' ? 3.4 : 1.6} opacity={active === 'cap' ? 1 : active ? 0.25 : 0.55} />
            <path d={path(tr.t, tr.gNa, sx, sy)} fill="none" stroke={COL.naLine} strokeWidth={active === 'na' ? 3.6 : 2} opacity={bold('na') ? 1 : 0.2} />
            <path d={path(tr.t, tr.gK, sx, sy)} fill="none" stroke={COL.kLine} strokeWidth={active === 'k' ? 3.6 : 2} opacity={bold('k') ? 1 : 0.2} />
            <line x1={sx(0)} x2={sx(12)} y1={sy(L.gL)} y2={sy(L.gL)} stroke={COL.leak} strokeWidth={active === 'l' ? 3.4 : 1.6} opacity={bold('l') ? 1 : 0.25} />
            <text x={sx(0.2)} y={sy(L.gL) - 5} fontSize="10.5" fill={COL.leak}>leak (always on)</text>
            <text x={sx(7.4)} y={sy(32)} fontSize="11.5" fill={COL.naInk} fontWeight="700" opacity={bold('na') ? 1 : 0.3}>Na⁺ conductance</text>
            <text x={sx(6.9)} y={sy(9)} fontSize="11.5" fill={COL.kInk} fontWeight="700" opacity={bold('k') ? 1 : 0.3}>K⁺ conductance</text>
            <line x1={sx(L.ms)} x2={sx(L.ms)} y1={box.pad.t} y2={box.h - box.pad.b} stroke="#333" strokeDasharray="4 3" />
            <circle cx={sx(L.ms)} cy={sy(L.gNa)} r="4.5" fill={COL.naLine} stroke="#fff" strokeWidth="1.5" />
            <circle cx={sx(L.ms)} cy={sy(L.gK)} r="4.5" fill={COL.kLine} stroke="#fff" strokeWidth="1.5" />
            <circle cx={sx(L.ms)} cy={sy2(L.V)} r="4.5" fill={COL.volt} stroke="#fff" strokeWidth="1.5" />
          </g>
        )}
      </Chart>
      <p className="bx-cap">Conductance is how open the channels are. The dashed line is the moment shown in the 3D scene: now {L.ms.toFixed(2)} ms, voltage {fmt(L.V)} mV.</p>
    </div>
  );
}
