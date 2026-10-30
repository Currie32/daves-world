import { C } from '../shared';
import { Chip, InfoPanel, RichText, VisualFrame } from '../ui';
import { useState } from 'react';

const HOME = [[90, 70], [470, 80], [110, 230], [480, 230]];
const PLAQUE = [290, 150];
const SYNAPSES = [[200, 60], [380, 50], [180, 250], [400, 255], [300, 40], [280, 265], [520, 150], [60, 150]];
const TAGGED = new Set([1, 2, 5, 7]);

const SCENARIOS = {
  survey: {
    label: 'Surveying',
    text: 'In healthy brain tissue each microglial cell keeps its own territory. Its fine processes constantly extend and retract, sampling everything around them every few hours.',
    cite: '[@nimmerjahn2005,ginhoux2010]',
  },
  prune: {
    label: 'Synapse pruning',
    text: 'Weak or unwanted synapses get tagged with complement proteins (C1q, C3; red dots). Microglia carry complement receptors and engulf the tagged ones. This is normal in development, but it switches back on early in Alzheimer\'s models, removing healthy synapses.',
    cite: '[@schafer2012,hong2016]',
  },
  plaque: {
    label: 'Amyloid plaque',
    text: 'Microglia sense the plaque, migrate to it and switch into a "disease-associated" state: rounder, more phagocytic. They wrap the plaque, compacting it and shielding nearby neurites. This program depends on TREM2.',
    weak: 'With a loss-of-function TREM2 variant (like R47H), fewer microglia respond and the barrier is patchy. The plaque stays diffuse and more neighbouring neurites (dashed) are damaged. Carriers have roughly two- to four-fold higher Alzheimer\'s risk.',
    cite: '[@kerenshaul2017,hansen2018,guerreiro2013,jonsson2013]',
  },
  antibody: {
    label: 'Antibody therapy',
    text: 'An anti-amyloid antibody coats the plaque with its Fab arms. Microglial Fc receptors grab the antibody\'s Fc stem, triggering engulfment, and the plaque shrinks. The same machinery, chronically activated, can also release inflammatory cytokines.',
    cite: '[@sevigny2016,heneka2015]',
  },
};


export default function MicrogliaScene() {
  const [sc, setSc] = useState('survey');
  const [trem2, setTrem2] = useState(false);
  const atPlaque = sc === 'plaque' || sc === 'antibody';
  const responders = atPlaque ? (trem2 && sc === 'plaque' ? 1 : 4) : 0;
  const plaqueR = sc === 'antibody' ? 16 : sc === 'plaque' ? (trem2 ? 40 : 30) : 0;
  const s = SCENARIOS[sc];

  const pos = i => {
    if (i < responders) {
      const a = (i / responders) * Math.PI * 2 + 0.6;
      const r = plaqueR + 26;
      return [PLAQUE[0] + Math.cos(a) * r, PLAQUE[1] + Math.sin(a) * r * 0.85];
    }
    if (sc === 'prune') {
      // move toward a tagged synapse
      const target = SYNAPSES[[...TAGGED][i]];
      return [(HOME[i][0] + target[0]) / 2, (HOME[i][1] + target[1]) / 2];
    }
    return HOME[i];
  };

  return (
    <VisualFrame
      title="A day in the life of microglia"
      hint="Switch scenarios to see what microglia do. In the plaque scenario, try the TREM2 variant."
      controls={<>
        {Object.entries(SCENARIOS).map(([k, v]) => (
          <Chip key={k} active={sc === k} color={C.immune} onClick={() => setSc(k)}>{v.label}</Chip>
        ))}
      </>}
    >
      <style>{`
        @keyframes mg-wiggle { 0%,100% { transform: rotate(0deg) scale(1); } 50% { transform: rotate(8deg) scale(0.85); } }
        .mg-proc { transform-box: fill-box; transform-origin: 0% 50%; animation: mg-wiggle 3s ease-in-out infinite; }
      `}</style>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="0 0 580 300" style={{ width: '100%', minWidth: 420, display: 'block', background: '#fcfaf6', borderRadius: 8 }} role="img" aria-label="Microglia scene">
          {/* neurites */}
          {[[0, 110, 580, 90], [0, 200, 580, 215], [150, 0, 170, 300], [420, 0, 400, 300]].map(([x1, y1, x2, y2], i) => (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#c9d6e8"
              strokeWidth="5"
              strokeDasharray={sc === 'plaque' && trem2 && i < 2 ? '10 6' : 'none'}
            />
          ))}

          {/* synapses */}
          {SYNAPSES.map(([x, y], i) => {
            const eaten = sc === 'prune' && TAGGED.has(i);
            return (
              <g key={i} style={{ transition: 'opacity 1.2s', opacity: eaten ? 0.12 : 1 }}>
                <circle cx={x - 5} cy={y} r="5" fill={C.neuron} />
                <circle cx={x + 6} cy={y} r="5" fill="#8fb0dc" />
                {sc === 'prune' && TAGGED.has(i) && <circle cx={x} cy={y - 8} r="3" fill="#d23c3c" />}
              </g>
            );
          })}

          {/* plaque */}
          <g style={{ transition: 'opacity 0.6s', opacity: plaqueR ? 1 : 0 }}>
            <circle cx={PLAQUE[0]} cy={PLAQUE[1]} r={plaqueR + (trem2 && sc === 'plaque' ? 18 : 6)} fill={C.amyloid} opacity="0.18" style={{ transition: 'r 1s' }} />
            <circle cx={PLAQUE[0]} cy={PLAQUE[1]} r={plaqueR} fill={C.amyloid} opacity="0.85" style={{ transition: 'r 1s' }} />
            {sc === 'antibody' && Array.from({ length: 9 }, (_, i) => {
              const a = (i / 9) * Math.PI * 2;
              const x = PLAQUE[0] + Math.cos(a) * (plaqueR + 6);
              const y = PLAQUE[1] + Math.sin(a) * (plaqueR + 6);
              const deg = (a * 180) / Math.PI + 90;
              return (
                <path key={i} d={`M ${x} ${y} l -4 -6 M ${x} ${y} l 4 -6 M ${x} ${y} l 0 8`} stroke={C.drug} strokeWidth="2" transform={`rotate(${deg} ${x} ${y})`} />
              );
            })}
          </g>

          {/* microglia */}
          {HOME.map((_, i) => {
            const [x, y] = pos(i);
            const active = i < responders;
            return (
              <g key={i} style={{ transition: 'transform 1.4s ease', transform: `translate(${x}px, ${y}px)` }}>
                {Array.from({ length: 7 }, (_, k) => {
                  const a = (k / 7) * 360;
                  const len = active ? 12 : 34 + (k % 3) * 8;
                  return (
                    <g key={k} transform={`rotate(${a})`}>
                      <path
                        className="mg-proc"
                        d={`M 6 0 L ${len} 0 M ${len * 0.6} 0 l 8 -7 M ${len * 0.8} 0 l 7 6`}
                        stroke={C.immune}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        fill="none"
                        style={{ animationDelay: `${(i * 7 + k) * 0.23}s`, transition: 'd 1s' }}
                      />
                    </g>
                  );
                })}
                <circle r={active ? 14 : 10} fill={C.immune} style={{ transition: 'r 1s' }} />
              </g>
            );
          })}
        </svg>
      </div>
      {sc === 'plaque' && (
        <div style={{ marginTop: '0.5rem' }}>
          <Chip active={trem2} color={C.cognition} onClick={() => setTrem2(v => !v)}>TREM2 R47H variant</Chip>
        </div>
      )}
      <InfoPanel title={s.label} color={C.immune}>
        {sc === 'plaque' && trem2 ? s.weak : s.text} <RichText text={s.cite} />
      </InfoPanel>
    </VisualFrame>
  );
}
