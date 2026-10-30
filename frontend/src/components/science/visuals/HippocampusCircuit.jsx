import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { ActionButton, Chip, InfoPanel, RichText, VisualFrame } from '../ui';

const AREAS = {
  ec: {
    label: 'Entorhinal cortex',
    pos: [95, 230],
    text: 'The gateway: highly processed input from across the cortex arrives here. Layer II neurons send the perforant path into the hippocampus. Home of grid cells.',
    ad: 'Ground zero for tau (Braak I–II). About 60% of layer II neurons are already gone in very mild Alzheimer\'s, cutting the hippocampus off from its input.',
    cite: '[@hafting2005,gomezisla1996]',
  },
  dg: {
    label: 'Dentate gyrus',
    pos: [360, 222],
    text: 'Granule cells receive the perforant path. The dentate gyrus is thought to make similar experiences distinct ("pattern separation") so that, say, today\'s parking spot doesn\'t overwrite yesterday\'s.',
    cite: '[@purves]',
  },
  ca3: {
    label: 'CA3',
    pos: [440, 100],
    text: 'Receives mossy fibres from the dentate gyrus. CA3 neurons are heavily interconnected with each other, a network thought to recall a whole memory from a partial cue ("pattern completion").',
    cite: '[@purves]',
  },
  ca1: {
    label: 'CA1',
    pos: [225, 80],
    text: 'Receives Schaffer collaterals from CA3, the synapse where long-term potentiation is classically studied. Place cells, which fire at specific locations, were first recorded in the hippocampus.',
    ad: 'One of the first hippocampal fields to develop tangles (Braak II).',
    cite: '[@okeefe1971,purves,braak1991]',
  },
  sub: {
    label: 'Subiculum',
    pos: [175, 175],
    text: 'The main output station, sending processed information back to the entorhinal cortex and on to the rest of the brain.',
    cite: '[@purves]',
  },
};

// Signal route: EC → DG → CA3 → CA1 → subiculum → EC
const ROUTE = [
  { from: 'ec', to: 'dg', name: 'perforant path', d: 'M 140 222 C 220 250 300 250 345 222' },
  { from: 'dg', to: 'ca3', name: 'mossy fibres', d: 'M 368 210 C 400 190 400 150 425 115' },
  { from: 'ca3', to: 'ca1', name: 'Schaffer collaterals', d: 'M 425 95 C 380 40 280 40 238 76' },
  { from: 'ca1', to: 'sub', name: '', d: 'M 220 92 C 200 120 185 140 178 165' },
  { from: 'sub', to: 'ec', name: '', d: 'M 168 185 C 150 205 130 212 120 220' },
];


export default function HippocampusCircuit() {
  const [sel, setSel] = useState('ec');
  const [ad, setAd] = useState(false);
  const [progress, setProgress] = useState(null); // 0..ROUTE.length
  const [dot, setDot] = useState(null);
  const pathRefs = useRef([]);
  const raf = useRef();
  const adRef = useRef(ad);
  useEffect(() => { adRef.current = ad; }, [ad]);

  function send() {
    cancelAnimationFrame(raf.current);
    let start;
    const tick = now => {
      start ??= now;
      const p = (now - start) / 700; // 0.7 s per leg
      setProgress(p);
      const leg = Math.floor(p);
      const el = pathRefs.current[leg];
      if (el) {
        const pt = el.getPointAtLength(el.getTotalLength() * (p - leg));
        // With entorhinal layer II lost, most of the signal never makes it into the hippocampus.
        setDot({ x: pt.x, y: pt.y, weak: adRef.current });
      }
      if (p < ROUTE.length) raf.current = requestAnimationFrame(tick);
      else setTimeout(() => { setProgress(null); setDot(null); }, 400);
    };
    raf.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const a = AREAS[sel];
  return (
    <VisualFrame
      title="The hippocampal memory loop"
      hint="Click an area. Send a signal around the loop, then switch on early Alzheimer's."
      controls={<Chip active={ad} color={C.tau} onClick={() => setAd(v => !v)}>Early Alzheimer's</Chip>}
    >
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="20 20 500 260" style={{ width: '100%', minWidth: 420, display: 'block' }} role="img" aria-label="Hippocampal circuit">
          {/* Ammon's horn: CA1 → CA3 */}
          <path d="M 175 175 C 170 110 190 60 260 52" fill="none" stroke="#c7d6ea" strokeWidth="22" strokeLinecap="round" />
          <path d="M 260 52 C 380 40 470 70 455 145 C 448 178 410 182 395 168" fill="none" stroke="#b5c8e2" strokeWidth="22" strokeLinecap="round" />
          {/* dentate gyrus */}
          <path d="M 330 150 C 320 235 420 250 425 190" fill="none" stroke="#cfe3d3" strokeWidth="20" strokeLinecap="round" />
          {/* EC */}
          <rect x="40" y="205" width="110" height="52" rx="12" fill={ad ? '#e6daf0' : '#efe6d2'} />
          {ad && Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M ${52 + (i % 5) * 20} ${218 + Math.floor(i / 5) * 18} q 4 -6 8 0 q 4 6 8 0`} stroke={C.tau} strokeWidth="2.5" fill="none" />
          ))}

          {ROUTE.map((r, i) => (
            <g key={i}>
              <path
                ref={el => (pathRefs.current[i] = el)}
                d={r.d}
                fill="none"
                stroke={C.neuron}
                strokeWidth={ad && i === 0 ? 1 : 2}
                strokeDasharray={ad && i === 0 ? '3 5' : 'none'}
                markerEnd="url(#hc-arrow)"
                opacity="0.8"
              />
            </g>
          ))}
          <defs>
            <marker id="hc-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={C.neuron} />
            </marker>
          </defs>
          <g fontSize="10" fill={C.muted} fontStyle="italic">
            <text x="225" y="262">perforant path</text>
            <text x="300" y="165">mossy fibres →</text>
            <text x="300" y="34">Schaffer collaterals</text>
          </g>

          {Object.entries(AREAS).map(([id, ar]) => (
            <g key={id} onClick={() => setSel(id)} style={{ cursor: 'pointer' }}>
              <circle cx={ar.pos[0]} cy={ar.pos[1]} r="17" fill={sel === id ? C.neuron : '#fff'} stroke={C.neuron} strokeWidth="2" />
              <text x={ar.pos[0]} y={ar.pos[1] + 4} fontSize="10.5" fontWeight="600" textAnchor="middle" fill={sel === id ? '#fff' : C.ink}>
                {id === 'ec' ? 'EC' : id === 'sub' ? 'Sub' : id.toUpperCase()}
              </text>
            </g>
          ))}

          {dot && <circle cx={dot.x} cy={dot.y} r={dot.weak ? 4 : 8} fill={C.cognition} opacity={dot.weak ? 0.35 : 1} />}
        </svg>
      </div>
      <div style={{ marginTop: '0.4rem' }}>
        <ActionButton onClick={send} disabled={progress !== null}>Send a new experience through</ActionButton>
      </div>
      <InfoPanel title={a.label} color={ad && a.ad ? C.tau : C.neuron}>
        {a.text}
        {ad && a.ad && <><br /><strong>In Alzheimer's:</strong> {a.ad}</>}{' '}
        <RichText text={a.cite} />
      </InfoPanel>
      {ad && (
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: '0.6rem 0 0' }}>
          With the entorhinal input degraded, new experiences barely reach the hippocampus, which is why recent memories fail first while old, already-consolidated memories survive longer.
        </p>
      )}
    </VisualFrame>
  );
}
