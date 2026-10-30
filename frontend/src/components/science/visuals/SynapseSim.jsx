import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { ActionButton, Chip, InfoPanel, Legend, RichText, VisualFrame } from '../ui';

const PRE_Y = 130; // presynaptic membrane
const POST_Y = 168; // postsynaptic membrane
const RECEPTORS = [205, 240, 275, 310, 345, 380, 415];
const LOST_WITH_ABETA = new Set([240, 310, 380, 415]);
const SIM_MS = 2600;


export default function SynapseSim() {
  const [donepezil, setDonepezil] = useState(false);
  const [abeta, setAbeta] = useState(false);
  const [, setFrame] = useState(0);
  const sim = useRef(null);
  const raf = useRef();

  const receptors = RECEPTORS.filter(x => !(abeta && LOST_WITH_ABETA.has(x)));

  function fire() {
    cancelAnimationFrame(raf.current);
    sim.current = {
      start: null,
      phase: 'calcium',
      ca: Array.from({ length: 10 }, (_, i) => ({ x: i < 5 ? 160 + i * 4 : 432 + (i - 5) * 4, y: PRE_Y + 18, vy: -1.2 - Math.random() })),
      vesicleY: 98,
      tx: [],
      trace: [],
      bound: 0,
    };
    const tick = now => {
      sim.current.start ??= now;
      const s = sim.current;
      const t = now - s.start;
      // 1. Ca²⁺ enters through voltage-gated channels
      s.ca.forEach(c => { if (c.y > PRE_Y - 40) c.y += c.vy; });
      // 2. vesicle docks and fuses
      if (t > 250 && s.vesicleY < PRE_Y - 12) s.vesicleY += 2;
      if (t > 420 && s.phase === 'calcium') {
        s.phase = 'release';
        s.tx = Array.from({ length: 70 }, () => ({ x: 300 + (Math.random() - 0.5) * 20, y: PRE_Y + 2, bound: 0 }));
      }
      // 3. transmitter diffuses, binds receptors, is broken down by AChE
      const removeP = donepezil ? 0.0025 : 0.03;
      let bound = 0;
      s.tx = s.tx.filter(p => {
        if (p.bound > 0) {
          p.bound -= 1;
          bound++;
          return true;
        }
        p.x += (Math.random() - 0.5) * 9;
        p.y += (Math.random() - 0.38) * 4;
        p.y = Math.max(PRE_Y + 2, Math.min(POST_Y - 3, p.y));
        p.x = Math.max(150, Math.min(450, p.x));
        if (p.y >= POST_Y - 5 && receptors.some(r => Math.abs(r - p.x) < 7) && Math.random() < 0.5) {
          p.bound = 8 + Math.random() * 14;
          p.x = receptors.reduce((a, r) => (Math.abs(r - p.x) < Math.abs(a - p.x) ? r : a), receptors[0]);
          p.y = POST_Y - 4;
        }
        return s.phase !== 'release' || t < 450 || Math.random() > removeP;
      });
      s.bound = bound;
      // 4. postsynaptic potential follows bound receptors (with a little lag)
      const last = s.trace.length ? s.trace[s.trace.length - 1].v : 0;
      s.trace.push({ t, v: last + (bound * 0.9 - last) * 0.12 });
      setFrame(f => f + 1);
      if (t < SIM_MS) raf.current = requestAnimationFrame(tick);
      else s.phase = 'done';
    };
    raf.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const s = sim.current;
  const running = s && s.phase !== 'done';

  // EPSP chart
  const W = 180;
  const H = 110;
  const px = t => 18 + (t / SIM_MS) * (W - 24);
  const py = v => H - 18 - Math.min(v, 34) * 2.4;
  const tracePath = s?.trace.map((p, i) => `${i ? 'L' : 'M'}${px(p.t).toFixed(1)},${py(p.v).toFixed(1)}`).join('') || '';

  const message = (() => {
    if (!s) return 'An action potential is about to arrive at this cholinergic synapse. Press fire.';
    if (s.phase === 'calcium') return 'Voltage-gated Ca²⁺ channels open. Calcium floods in and triggers a vesicle to fuse with the membrane.';
    if (s.phase === 'release') return 'Acetylcholine diffuses across the ~20 nm cleft and binds receptors, which open and depolarise the next cell. Meanwhile acetylcholinesterase breaks it down.';
    return donepezil
      ? 'With donepezil blocking acetylcholinesterase, acetylcholine lingers and keeps activating receptors, so the response is larger and longer. That is how cholinesterase inhibitors boost a weakened cholinergic signal.'
      : abeta
        ? 'With Aβ oligomers, receptors and spines are lost, so the same release produces a weaker response.'
        : 'Signal over: the transmitter was cleared within moments. Try toggling donepezil or Aβ oligomers and fire again.';
  })();

  return (
    <VisualFrame
      title="Inside a synapse"
      hint="Fire the synapse. Then add a drug or Aβ oligomers and compare the response."
      controls={<>
        <Chip active={donepezil} color={C.drug} onClick={() => setDonepezil(v => !v)}>Donepezil</Chip>
        <Chip active={abeta} color={C.amyloid} onClick={() => setAbeta(v => !v)}>Aβ oligomers</Chip>
      </>}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-start' }}>
        <svg viewBox="130 0 340 250" style={{ flex: '2 1 300px', minWidth: 0, display: 'block' }} role="img" aria-label="Synapse simulation">
          {/* presynaptic terminal */}
          <path d={`M 140 0 L 140 ${PRE_Y - 30} Q 140 ${PRE_Y} 180 ${PRE_Y} L 420 ${PRE_Y} Q 460 ${PRE_Y} 460 ${PRE_Y - 30} L 460 0 Z`} fill="#dfe8f4" stroke={C.neuron} strokeWidth="2.5" />
          <text x="150" y="20" fontSize="11" fill={C.muted}>presynaptic terminal</text>
          {/* vesicles */}
          {[[220, 60], [260, 85], [350, 55], [390, 90], [330, 95]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="12" fill="#fff" stroke={C.neuron} strokeWidth="1.5" />
          ))}
          {(!s || s.phase === 'calcium') && (
            <circle cx="300" cy={s ? s.vesicleY : 98} r="12" fill="#fff" stroke={C.neuron} strokeWidth="1.5">
              <title>synaptic vesicle full of acetylcholine</title>
            </circle>
          )}
          {/* Ca channels */}
          {[165, 437].map(x => <rect key={x} x={x - 6} y={PRE_Y - 6} width="12" height="12" rx="2" fill={C.calcium} />)}
          {s?.ca.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r="2.6" fill={C.calcium} />)}

          {/* cleft */}
          <text x="452" y={(PRE_Y + POST_Y) / 2 + 4} fontSize="10" textAnchor="end" fill={C.muted}>cleft</text>
          {/* AChE enzymes in the cleft */}
          {[180, 260, 340, 420].map(x => (
            <g key={x} opacity={donepezil ? 0.35 : 1}>
              <path d={`M ${x - 7} ${PRE_Y + 22} a 7 7 0 1 1 14 0 l -7 -3 z`} fill={C.immune} />
              {donepezil && <circle cx={x + 2} cy={PRE_Y + 19} r="2.5" fill={C.drug} />}
            </g>
          ))}
          {abeta && [[200, 150], [290, 140], [370, 152]].map(([x, y]) => (
            <g key={x}>{[0, 1, 2, 3, 4].map(k => <circle key={k} cx={x + Math.cos(k * 1.26) * 6} cy={y + Math.sin(k * 1.26) * 6} r="3" fill={C.amyloid} />)}</g>
          ))}

          {/* postsynaptic */}
          <path d={`M 140 250 L 140 ${POST_Y + 20} Q 140 ${POST_Y} 180 ${POST_Y} L 420 ${POST_Y} Q 460 ${POST_Y} 460 ${POST_Y + 20} L 460 250 Z`} fill="#eef1e8" stroke={C.neuron} strokeWidth="2.5" />
          <text x="150" y="240" fontSize="11" fill={C.muted}>postsynaptic neuron</text>
          {RECEPTORS.map(x => {
            const lost = abeta && LOST_WITH_ABETA.has(x);
            const active = !lost && s?.tx.some(p => p.bound > 0 && p.x === x);
            return (
              <g key={x} opacity={lost ? 0.15 : 1}>
                <rect x={x - 6} y={POST_Y - 4} width="12" height="14" rx="3" fill={active ? C.cognition : '#7b8fa8'} />
                {active && <line x1={x} x2={x} y1={POST_Y + 12} y2={POST_Y + 30} stroke={C.cognition} strokeWidth="2" strokeDasharray="2 2" />}
              </g>
            );
          })}
          {/* transmitter */}
          {s?.tx.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2.2" fill={C.ink} opacity={p.bound > 0 ? 1 : 0.7} />)}
        </svg>

        <div style={{ flex: '1 1 170px' }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 240, background: '#fcfaf6', borderRadius: 8, display: 'block' }} role="img" aria-label="Postsynaptic potential">
            <line x1="18" x2={W - 6} y1={py(0)} y2={py(0)} stroke={C.border} />
            <path d={tracePath} fill="none" stroke={C.cognition} strokeWidth="2" />
            <text x="20" y="12" fontSize="9" fill={C.muted}>postsynaptic potential</text>
            <text x={W - 8} y={H - 4} fontSize="9" textAnchor="end" fill={C.muted}>time →</text>
          </svg>
          <div style={{ marginTop: '0.6rem' }}>
            <ActionButton onClick={fire} disabled={running}>⚡ Fire</ActionButton>
          </div>
        </div>
      </div>
      <Legend items={[
        { label: 'Ca²⁺', color: C.calcium },
        { label: 'Acetylcholine', color: C.ink },
        { label: 'Acetylcholinesterase', color: C.immune },
        { label: 'Receptor (lit = open)', color: C.cognition },
      ]} />
      <InfoPanel color={C.neuron}>
        {message}{' '}
        <RichText text={!s || s.phase !== 'done' ? '[@sudhof2013,purves]' : donepezil ? '[@cheung2012,alzassoc2024]' : abeta ? '[@spires2014]' : '[@purves]'} />
      </InfoPanel>
    </VisualFrame>
  );
}
