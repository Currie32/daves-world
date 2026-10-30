import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { InfoPanel, RichText, Slider, VisualFrame } from '../ui';

const SEGMENTS = 14;
const SEG_W = 38;
const X0 = 24;
const MT_Y = 120;

// Each tau molecule lets go at its own phosphorylation level; each microtubule
// segment falls apart once the tau around it is gone.
const TAU_RELEASE = [62, 48, 81, 55, 70, 44, 90, 58, 66, 50, 77, 85, 53, 72];


export default function TauMicrotubule() {
  const [phos, setPhos] = useState(10);
  const cargoRef = useRef(null);

  const bound = TAU_RELEASE.map(t => phos < t);
  // A segment survives if its own tau, or both neighbours' tau, still hold it.
  const present = bound.map((b, i) => b || (bound[i - 1] && bound[i + 1]));
  const firstGap = present.findIndex(p => !p);
  const detached = bound.filter(b => !b).length;

  // Cargo rides kinesin along the microtubule, stopping at the first gap.
  useEffect(() => {
    let x = 0;
    let raf;
    const end = (firstGap === -1 ? SEGMENTS : firstGap) * SEG_W - 20;
    const tick = () => {
      x += 1.4;
      if (firstGap === -1 && x > end + 40) x = -30;
      if (firstGap !== -1 && x > end) x = end;
      if (cargoRef.current) cargoRef.current.setAttribute('transform', `translate(${X0 + x}, 0)`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [firstGap]);

  const stageText =
    phos < 40
      ? 'Normal phosphorylation. Tau binds along the microtubule, which stays assembled, and cargo (a vesicle pulled by the motor protein kinesin) travels smoothly toward the synapse.'
      : detached < 6
        ? 'Rising phosphorylation. Phosphate groups (the dots) weaken tau\'s grip, so some molecules let go and the microtubule starts to become unstable.'
        : 'Hyperphosphorylated. Most tau has detached. Without it the microtubule falls apart, transport stops, and free tau sticks together into paired helical filaments, then tangles.';

  return (
    <VisualFrame title="Tau, microtubules and transport" hint="Raise tau phosphorylation and watch what happens to the rail and the cargo.">
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="0 0 580 230" style={{ width: '100%', minWidth: 440, display: 'block' }} role="img" aria-label="Microtubule with tau">
          <text x="10" y="20" fontSize="11" fill={C.muted}>Inside an axon, toward the synapse →</text>

          {/* microtubule segments: alternating α/β tubulin */}
          {present.map((p, i) => (
            <g key={i} style={{ transition: 'opacity 0.6s, transform 0.6s', opacity: p ? 1 : 0.08, transform: p ? 'none' : 'translateY(14px)' }}>
              {[0, 1, 2, 3].map(j => (
                <g key={j}>
                  <circle cx={X0 + i * SEG_W + j * 9.5 + 5} cy={MT_Y - 7} r="4.6" fill={j % 2 ? '#9fb7d6' : '#c7d6ea'} />
                  <circle cx={X0 + i * SEG_W + j * 9.5 + 5} cy={MT_Y + 3} r="4.6" fill={j % 2 ? '#c7d6ea' : '#9fb7d6'} />
                </g>
              ))}
            </g>
          ))}

          {/* tau: bound molecules lie along the microtubule; detached ones float up to the tangle */}
          {bound.map((b, i) => {
            const bx = X0 + i * SEG_W + 2;
            const tx = 380 + (i % 5) * 26;
            const ty = 175 + Math.floor(i / 5) * 12;
            const nP = Math.min(4, Math.floor(phos / 22));
            return (
              <g key={i} style={{ transition: 'transform 0.9s ease', transform: b ? 'none' : `translate(${tx - bx}px, ${ty - MT_Y + 20}px)` }}>
                <path
                  d={`M ${bx} ${MT_Y + 12} q 9 ${b ? 6 : -8} 18 0 q 9 ${b ? -6 : 8} 18 0`}
                  stroke={C.tau}
                  strokeWidth="3.5"
                  fill="none"
                  strokeLinecap="round"
                />
                {Array.from({ length: nP }, (_, k) => (
                  <circle key={k} cx={bx + 5 + k * 8} cy={MT_Y + 20} r="2.6" fill={C.cognition} />
                ))}
              </g>
            );
          })}

          {/* cargo */}
          <g ref={cargoRef}>
            <line x1="6" x2="10" y1={MT_Y - 12} y2={MT_Y - 26} stroke={C.ink} strokeWidth="2" />
            <line x1="14" x2="10" y1={MT_Y - 12} y2={MT_Y - 26} stroke={C.ink} strokeWidth="2" />
            <circle cx="10" cy={MT_Y - 40} r="14" fill="#f5e3c9" stroke={C.amyloid} strokeWidth="2" />
          </g>

          {detached > 4 && (
            <text x="380" y="166" fontSize="11" fill={C.tau} fontWeight="600">tau aggregating → tangle</text>
          )}
          {firstGap !== -1 && (
            <text x={X0 + firstGap * SEG_W - 10} y={MT_Y - 62} fontSize="11" fill={C.cognition} fontWeight="600">transport blocked</text>
          )}
          <circle cx="14" cy="216" r="3" fill={C.cognition} />
          <text x="22" y="220" fontSize="10" fill={C.muted}>phosphate</text>
        </svg>
      </div>
      <Slider label="Phosphorylation" value={phos} min={0} max={100} onChange={setPhos} format={v => (v < 40 ? 'normal' : v < 65 ? 'elevated' : 'hyper')} />
      <InfoPanel color={C.tau}>
        {stageText} <RichText text="[@wang2016,kellogg2018]" />
      </InfoPanel>
    </VisualFrame>
  );
}
