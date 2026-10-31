import { useState } from 'react';

const AMBER = '#9a6700'; // status: warning (reserved; always with icon + label)
const GREEN = '#2f7d4a'; // status: good

function StatusBadge({ validation }) {
  const ok = validation.status === 'validated';
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      fontSize: 11,
      fontWeight: 600,
      color: ok ? GREEN : AMBER,
      background: ok ? '#e7f4ec' : '#fdf3dc',
      border: `1px solid ${ok ? '#bfe0cb' : '#f0d9a0'}`,
      borderRadius: 999,
      padding: '1px 7px',
      whiteSpace: 'nowrap',
    }}>
      <span aria-hidden="true">{ok ? '✓' : '!'}</span>
      {ok ? 'Validated' : 'Not yet validated'}
    </span>
  );
}

const fmt = (v, unit) => {
  if (unit === '× normal') return `${v.toFixed(2)}×`;
  if (unit === 'mL') return `${v > 0 ? '+' : ''}${v.toFixed(0)} mL`;
  return `${v.toFixed(1)} ${unit}`;
};

export default function ConditionControls({ controls, values, onChange, onReset }) {
  const [open, setOpen] = useState(null);
  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Conditions</h2>
        <button onClick={onReset} style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 13, fontFamily: 'var(--font-body)' }}>
          Reset all
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {controls.map(c => {
          const v = values[c.key] ?? c.default;
          const changed = Math.abs(v - c.default) > 1e-9;
          const pct = ((c.default - c.min) / (c.max - c.min)) * 100;
          return (
            <div key={c.key} style={{
              background: 'var(--color-surface)',
              border: `1px solid ${changed ? 'var(--color-accent)' : 'var(--color-border)'}`,
              borderRadius: 10,
              padding: '0.55rem 0.7rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.condition}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{c.label}</div>
                </div>
                <button
                  onClick={() => setOpen(open === c.key ? null : c.key)}
                  aria-label={`About ${c.label}`}
                  style={{ border: '1px solid var(--color-border)', background: open === c.key ? 'var(--color-bg)' : 'transparent', borderRadius: 999, width: 22, height: 22, fontSize: 12, cursor: 'pointer', flexShrink: 0, fontFamily: 'var(--font-body)' }}
                >
                  i
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="range"
                    min={c.min}
                    max={c.max}
                    step={c.step}
                    value={v}
                    onChange={e => onChange(c.key, Number(e.target.value))}
                    style={{ width: '100%', accentColor: 'var(--color-accent)' }}
                    aria-label={c.label}
                  />
                  <span title="normal" style={{ position: 'absolute', left: `calc(${pct}% )`, top: -3, width: 2, height: 6, background: '#9a948c', transform: 'translateX(-1px)' }} />
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, minWidth: 64, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(v, c.unit)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <StatusBadge validation={c.validation} />
                {changed && (
                  <button onClick={() => onChange(c.key, c.default)} style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 12, fontFamily: 'var(--font-body)' }}>
                    back to normal
                  </button>
                )}
              </div>
              {open === c.key && (
                <div style={{ marginTop: 8, fontSize: 12.5, lineHeight: 1.5, background: 'var(--color-bg)', borderRadius: 8, padding: '0.5rem 0.6rem' }}>
                  <p style={{ margin: '0 0 6px' }}>{c.description}</p>
                  <p style={{ margin: '0 0 6px' }}><strong>Validation:</strong> {c.validation.status === 'validated' ? `checked by ${c.validation.tests.join(', ')}` : c.validation.reason}</p>
                  <p style={{ margin: 0, color: 'var(--color-text-muted)' }}><strong>Source:</strong> {c.source}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
