import { RAMPS } from '../../lib/body/ramps';

const ROWS = [
  { ramp: 'arterial', key: 'p_ao', label: 'Arteries' },
  { ramp: 'venous', key: 'p_vc', label: 'Veins' },
  { ramp: 'pulmonaryArterial', key: 'p_pa', label: 'Lung arteries' },
  { ramp: 'pulmonaryVenous', key: 'p_pu', label: 'Lung veins' },
];

/** Colour keys for the 3D body, each with a marker at the current pressure. */
export default function PressureLegend({ sample }) {
  if (!sample) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.4rem 1rem', fontSize: 11.5, color: 'var(--color-text-muted)' }}>
      {ROWS.map(r => {
        const ramp = RAMPS[r.ramp];
        const p = sample[r.key];
        const k = Math.min(1, Math.max(0, (p - ramp.lo) / (ramp.hi - ramp.lo)));
        return (
          <div key={r.key}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{r.label}</span>
              <span style={{ color: 'var(--color-text)', fontVariantNumeric: 'tabular-nums' }}>{p.toFixed(0)} mmHg</span>
            </div>
            <div style={{ position: 'relative', height: 8, borderRadius: 4, background: `linear-gradient(90deg, ${ramp.from}, ${ramp.to})`, margin: '2px 0' }}>
              <span style={{ position: 'absolute', left: `${k * 100}%`, top: -3, width: 3, height: 14, background: '#1a1a1a', borderRadius: 1, transform: 'translateX(-1.5px)' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}><span>{ramp.lo}</span><span>{ramp.hi}</span></div>
          </div>
        );
      })}
    </div>
  );
}
