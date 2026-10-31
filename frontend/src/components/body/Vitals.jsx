import { NORMAL_RANGES } from '../../lib/body/validation';

const ITEMS = [
  { key: 'bp', label: 'Blood pressure', unit: 'mmHg', value: b => `${b.systolic_mmhg.toFixed(0)}/${b.diastolic_mmhg.toFixed(0)}`, delta: (b, n) => b.mean_arterial_mmhg - n.mean_arterial_mmhg, deltaLabel: 'MAP' },
  { key: 'mean_arterial_mmhg', label: 'Mean arterial pressure', unit: 'mmHg', digits: 0 },
  { key: 'cardiac_output_l_min', label: 'Cardiac output', unit: 'L/min', digits: 2 },
  { key: 'stroke_volume_ml', label: 'Stroke volume', unit: 'mL', digits: 0 },
  { key: 'lv_ef_percent', label: 'Ejection fraction', unit: '%', digits: 0 },
  { key: 'lv_edv_ml', label: 'LV end-diastolic volume', unit: 'mL', digits: 0 },
  { key: 'lv_esv_ml', label: 'LV end-systolic volume', unit: 'mL', digits: 0 },
  { key: 'heart_rate_bpm', label: 'Heart rate', unit: 'bpm', digits: 0, note: 'fixed in this model' },
];

function inRange(key, v) {
  const r = NORMAL_RANGES[key];
  if (!r) return null;
  const lo = Math.min(r.men[0], r.women[0]);
  const hi = Math.max(r.men[1], r.women[1]);
  return v >= lo && v <= hi;
}

export default function Vitals({ beat, normal }) {
  if (!beat) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
      {ITEMS.map(it => {
        const value = it.value ? it.value(beat) : beat[it.key].toFixed(it.digits);
        const d = normal ? (it.delta ? it.delta(beat, normal) : beat[it.key] - normal[it.key]) : 0;
        const ok = it.key in NORMAL_RANGES ? inRange(it.key, beat[it.key]) : null;
        const r = NORMAL_RANGES[it.key];
        return (
          <div key={it.key} style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.5rem 0.65rem' }}>
            <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)' }}>{it.label}</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
              {value} <span style={{ fontSize: 12, fontFamily: 'var(--font-body)', fontWeight: 400, color: 'var(--color-text-muted)' }}>{it.unit}</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)', minHeight: 15 }}>
              {it.note
                ? it.note
                : !normal || Math.abs(d) <= 0.005 * Math.abs(it.delta ? normal.mean_arterial_mmhg : normal[it.key])
                  ? 'as normal'
                  : `${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(it.digits ?? 0)} vs normal${it.deltaLabel ? ` (${it.deltaLabel})` : ''}`}
            </div>
            {r && (
              <div style={{ fontSize: 11, marginTop: 2, color: ok ? '#2f7d4a' : '#9a6700' }} title={`${NORMAL_RANGES.source}, doi:${NORMAL_RANGES.doi}`}>
                {ok ? '✓' : '!'} adult range {Math.min(r.men[0], r.women[0])}–{Math.max(r.men[1], r.women[1])}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
