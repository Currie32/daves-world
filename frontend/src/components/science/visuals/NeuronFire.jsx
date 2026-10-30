import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { ActionButton, Chip, InfoPanel, RichText, VisualFrame } from '../ui';

const AX0 = 170; // axon start (initial segment)
const AX1 = 540; // axon end
const AY = 110;
const NODES = [AX0 + 20, 230, 290, 350, 410, 470, 530];
const ELECTRODE = 350;

const PARTS = {
  dendrites: { label: 'Dendrites', text: 'Branching inputs. Thousands of synapses land here (often on small spines), each nudging the membrane potential up (excitatory) or down (inhibitory).' },
  soma: { label: 'Soma (cell body)', text: 'Contains the nucleus and makes nearly all the cell\'s proteins, which then have to be shipped down the axon along microtubules.' },
  hillock: { label: 'Axon initial segment', text: 'Packed with voltage-gated Na⁺ channels. This is where all the inputs are summed and where the action potential is triggered if threshold (~−55 mV) is reached.' },
  myelin: { label: 'Myelin', text: 'Insulating wraps of membrane (made by oligodendrocytes in the brain). They stop current leaking out, so the signal travels much faster.' },
  node: { label: 'Node of Ranvier', text: 'Gaps in the myelin crowded with Na⁺ channels. The action potential is regenerated only here, jumping node to node (saltatory conduction).' },
  terminal: { label: 'Axon terminals', text: 'Where the electrical signal is converted into a chemical one: neurotransmitter release at the synapse.' },
};

// Membrane potential (mV) t ms after the spike reaches a point.
function ap(t) {
  if (t < 0) return -70;
  if (t < 0.5) return -70 + 110 * (1 - Math.cos((t / 0.5) * Math.PI)) / 2;
  if (t < 1.6) return 40 - 120 * (1 - Math.cos(((t - 0.5) / 1.1) * Math.PI)) / 2;
  if (t < 4.5) return -80 + 10 * (1 - Math.cos(((t - 1.6) / 2.9) * Math.PI)) / 2;
  return -70;
}


export default function NeuronFire() {
  const [myelin, setMyelin] = useState(true);
  const [part, setPart] = useState(null);
  const [pulse, setPulse] = useState(null); // axon x of the spike, null when idle
  const [trace, setTrace] = useState(0); // ms of the recorded trace revealed
  const [arrival, setArrival] = useState(null);
  const raf = useRef();

  function fire() {
    cancelAnimationFrame(raf.current);
    const dur = myelin ? 700 : 3200;
    let start;
    setTrace(0);
    setArrival(null);
    const tick = now => {
      start ??= now;
      const p = Math.min(1, (now - start) / dur);
      let x;
      if (myelin) {
        // jump between nodes: dwell at each node, then a quick hop
        const seg = p * (NODES.length - 1);
        const i = Math.floor(seg);
        const f = seg - i;
        const hop = f < 0.7 ? 0 : (f - 0.7) / 0.3;
        x = i >= NODES.length - 1 ? NODES[NODES.length - 1] : NODES[i] + (NODES[i + 1] - NODES[i]) * hop;
      } else {
        x = AX0 + p * (AX1 - AX0);
      }
      setPulse(x);
      // trace time base: 1 axon-px ≈ a fixed time; reveal the recording after the spike passes
      const passedAt = (ELECTRODE - AX0) / (AX1 - AX0);
      if (p >= passedAt) setTrace(Math.min(5, ((p - passedAt) / (1 - passedAt)) * 5 + (p >= 1 ? 5 : 0)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else {
        setArrival(myelin ? 'about 1 ms' : 'about 50–100 ms');
        setTimeout(() => setPulse(null), 300);
      }
    };
    raf.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const hit = (id, extra = {}) => ({
    onClick: () => setPart(id),
    style: { cursor: 'pointer' },
    ...extra,
  });

  // trace chart geometry
  const TW = 260;
  const TH = 120;
  const tx = t => 30 + (t / 5) * (TW - 40);
  const ty = v => 10 + ((50 - v) / 140) * (TH - 30);
  let d = '';
  for (let t = 0; t <= trace; t += 0.05) d += `${d ? 'L' : 'M'}${tx(t).toFixed(1)},${ty(ap(t)).toFixed(1)}`;

  return (
    <VisualFrame
      title="Firing a neuron"
      hint="Click parts of the neuron to learn what they do, then fire it, with and without myelin."
      controls={<>
        <Chip active={myelin} onClick={() => setMyelin(true)} color={C.neuron}>Myelinated</Chip>
        <Chip active={!myelin} onClick={() => setMyelin(false)} color={C.neuron}>Unmyelinated</Chip>
      </>}
    >
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="0 0 600 200" style={{ width: '100%', minWidth: 460, display: 'block' }} role="img" aria-label="Neuron diagram">
          {/* dendrites */}
          <g {...hit('dendrites')} stroke={C.neuron} strokeWidth="4" strokeLinecap="round" fill="none">
            <path d="M 110 100 L 60 50 L 30 40 M 60 50 L 55 20" />
            <path d="M 105 95 L 40 95 L 15 80 M 40 95 L 15 112" />
            <path d="M 110 120 L 60 165 L 30 175 M 60 165 L 70 192" />
            <path d="M 120 85 L 110 40 L 125 15" />
            <path d="M 120 135 L 115 180" />
          </g>
          {/* soma */}
          <ellipse {...hit('soma')} cx="125" cy="110" rx="34" ry="30" fill="#cfdcef" stroke={C.neuron} strokeWidth="3" />
          <circle cx="122" cy="108" r="11" fill={C.neuron} opacity="0.55" pointerEvents="none" />
          {/* initial segment */}
          <path {...hit('hillock')} d={`M 157 100 L ${AX0 + 20} ${AY - 4} L ${AX0 + 20} ${AY + 4} L 157 120 Z`} fill={part === 'hillock' ? C.cognition : '#9fb7d6'} />
          {/* axon */}
          <line x1={AX0 + 20} x2={AX1} y1={AY} y2={AY} stroke={C.neuron} strokeWidth="5" />
          {/* myelin */}
          {myelin && NODES.slice(0, -1).map((n, i) => (
            <rect key={i} {...hit('myelin')} x={n + 5} y={AY - 11} width={NODES[i + 1] - n - 10} height="22" rx="10" fill="#efe6d2" stroke="#d6c7a4" />
          ))}
          {myelin && NODES.slice(1, -1).map(n => (
            <rect key={n} {...hit('node')} x={n - 5} y={AY - 8} width="10" height="16" fill="transparent" />
          ))}
          {/* terminals */}
          <g {...hit('terminal')} stroke={C.neuron} strokeWidth="3.5" fill="none" strokeLinecap="round">
            <path d={`M ${AX1} ${AY} L 570 80 M ${AX1} ${AY} L 575 112 M ${AX1} ${AY} L 565 142`} />
          </g>
          {[[570, 80], [575, 112], [565, 142]].map(([x, y]) => (
            <circle key={x + y} {...hit('terminal')} cx={x} cy={y} r="6" fill={C.neuron} />
          ))}
          {/* electrode */}
          <line x1={ELECTRODE} x2={ELECTRODE} y1={AY - 60} y2={AY - 12} stroke={C.muted} strokeWidth="1.5" />
          <text x={ELECTRODE + 4} y={AY - 52} fontSize="10" fill={C.muted}>recording electrode</text>
          {/* spike */}
          {pulse !== null && (
            <g pointerEvents="none">
              <circle cx={pulse} cy={AY} r="16" fill={C.cognition} opacity="0.25" />
              <circle cx={pulse} cy={AY} r="7" fill={C.cognition} />
            </g>
          )}
          <g fontSize="10.5" fill={C.muted} pointerEvents="none">
            <text x="10" y="196">dendrites</text>
            <text x="138" y="152">soma</text>
            <text x="300" y="150">axon{myelin ? ' (myelinated)' : ''}</text>
          </g>
        </svg>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center', marginTop: '0.5rem' }}>
        <ActionButton onClick={fire} disabled={pulse !== null}>⚡ Fire action potential</ActionButton>
        {arrival && (
          <span style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
            Real-world time to travel 10 cm: <strong style={{ color: 'var(--color-text)' }}>{arrival}</strong> ({myelin ? 'up to ~100 m/s' : '~1–2 m/s'})
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-start', marginTop: '0.75rem' }}>
        <svg viewBox={`0 0 ${TW} ${TH}`} style={{ width: 300, maxWidth: '100%', background: '#fcfaf6', borderRadius: 8 }} role="img" aria-label="Membrane potential trace">
          {[40, 0, -70].map(v => (
            <g key={v}>
              <line x1="30" x2={TW - 10} y1={ty(v)} y2={ty(v)} stroke={C.border} />
              <text x="26" y={ty(v) + 3} fontSize="9" textAnchor="end" fill={C.muted}>{v}</text>
            </g>
          ))}
          <line x1="30" x2={TW - 10} y1={ty(-55)} y2={ty(-55)} stroke={C.cognition} strokeDasharray="3 3" />
          <text x={TW - 12} y={ty(-55) - 3} fontSize="9" textAnchor="end" fill={C.cognition}>threshold −55</text>
          <path d={d || `M${tx(0)},${ty(-70)}`} fill="none" stroke={C.neuron} strokeWidth="2" />
          {trace >= 5 && (
            <g fontSize="9" fill={C.ink}>
              <text x={tx(0.35) + 4} y={ty(20)}>Na⁺ rushes in</text>
              <text x={tx(1.2) + 6} y={ty(-20)}>K⁺ flows out</text>
              <text x={tx(1.9)} y={ty(-80) + 12}>undershoot</text>
            </g>
          )}
          <text x={TW / 2 + 10} y={TH - 2} fontSize="9" textAnchor="middle" fill={C.muted}>0–5 ms at the electrode (mV)</text>
        </svg>
        <div style={{ flex: 1, minWidth: 220 }}>
          <InfoPanel title={part ? PARTS[part].label : 'Click part of the neuron'} color={C.neuron}>
            {part
              ? <>{PARTS[part].text} <RichText text="[@purves]" /></>
              : <>At rest the inside sits at about −70 mV. Once threshold is crossed, Na⁺ channels open, the membrane swings to about +40 mV, then K⁺ channels bring it back down, all in about 2 ms. <RichText text="[@hodgkin1952,purves]" /></>}
          </InfoPanel>
        </div>
      </div>
    </VisualFrame>
  );
}
