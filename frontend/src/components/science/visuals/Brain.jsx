import { useId } from 'react';
import { C } from '../shared';
import { OUTLINE, REGIONS, MEDIAL, EXTRA, SULCI, SYLVIAN, FOLIA } from './brainRegions';

// A stylised lateral (left-side) view of the brain, front to the left. Lobes
// are polygons clipped to the cerebrum outline, so the boundaries read as sulci.
// Medial structures (entorhinal cortex, hippocampus, deep grey matter) can't be
// seen from the side, so they are drawn dashed, "seen through" the temporal lobe.

const mix = (color, t) => `color-mix(in srgb, ${color} ${Math.round(t * 100)}%, #f3eee7)`;

// intensity: {regionId: 0..1}. color: fill hue. selected: highlighted region id.
export default function Brain({ intensity = {}, color = C.tau, onSelect, selected, dots = [], showLabels = false, height = 300 }) {
  const id = useId().replace(/:/g, '');
  const fill = r => mix(color, Math.min(1, intensity[r] || 0) * 0.9);
  const stroke = r => (selected === r ? C.ink : '#fff');
  const common = r => ({
    onClick: onSelect ? () => onSelect(r) : undefined,
    style: { cursor: onSelect ? 'pointer' : 'default', transition: 'fill 0.4s' },
  });

  return (
    <svg viewBox="20 10 365 270" style={{ width: '100%', height, display: 'block' }} role="img" aria-label="Side view of the brain">
      <defs>
        <clipPath id={`clip-${id}`}><path d={OUTLINE} /></clipPath>
      </defs>

      {Object.entries(EXTRA).map(([r, s]) => (
        <path key={r} d={s.d} fill={fill(r)} stroke={stroke(r)} strokeWidth={selected === r ? 2 : 1.5} {...common(r)}>
          <title>{s.label}</title>
        </path>
      ))}

      {FOLIA.map(d => <path key={d} d={d} fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.8" pointerEvents="none" />)}

      <g clipPath={`url(#clip-${id})`}>
        {Object.entries(REGIONS).map(([r, s]) => (
          <polygon key={r} points={s.points} fill={fill(r)} stroke={stroke(r)} strokeWidth={selected === r ? 3 : 2} {...common(r)}>
            <title>{s.label}</title>
          </polygon>
        ))}
        {SULCI.map(d => <path key={d} d={d} fill="none" stroke="#fff" strokeWidth="1.3" opacity="0.75" pointerEvents="none" />)}
        <path d={SYLVIAN} fill="none" stroke={C.faint} strokeWidth="2.5" strokeLinecap="round" pointerEvents="none" />
      </g>
      <path d={OUTLINE} fill="none" stroke={C.faint} strokeWidth="1.5" pointerEvents="none" />

      {Object.entries(MEDIAL).map(([r, s]) => (
        <path
          key={r}
          d={s.d}
          fill={intensity[r] ? fill(r) : 'rgba(255,255,255,0.35)'}
          stroke={selected === r ? C.ink : C.muted}
          strokeWidth={selected === r ? 2 : 1.2}
          strokeDasharray="4 3"
          {...common(r)}
        >
          <title>{s.label} (inner surface, seen through)</title>
        </path>
      ))}

      {dots.map((d, i) => (
        <circle key={i} cx={d[0]} cy={d[1]} r={d[2] || 4} fill={C.ink} opacity="0.55" pointerEvents="none" />
      ))}

      {showLabels && (
        <g fontSize="11" fill={C.muted} pointerEvents="none" fontFamily="var(--font-body)">
          <text x="70" y="95">Frontal</text>
          <text x="248" y="70">Parietal</text>
          <text x="318" y="105">Occip.</text>
          <text x="110" y="172">Temporal</text>
          <text x="295" y="225">Cerebellum</text>
        </g>
      )}
    </svg>
  );
}
