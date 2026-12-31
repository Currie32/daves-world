import { CLASS_COLORS } from '../../lib/datascience/colors';

const label = {
  fontSize: '0.78rem', color: 'var(--color-text-muted)', fontWeight: 600,
  textTransform: 'uppercase', letterSpacing: '0.04em',
};

export function Slider({ name, value, min, max, step = 1, onChange, format = v => v }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
      <span style={{ ...label, display: 'flex', justifyContent: 'space-between' }}>
        <span>{name}</span>
        <span style={{ color: 'var(--color-text)' }}>{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ accentColor: 'var(--color-accent)', width: '100%' }} />
    </label>
  );
}

// Row of pill buttons. options: [{value, label, color?}]
export function Segmented({ name, options, value, onChange }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
      {name && <span style={label}>{name}</span>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <button key={String(o.value)} onClick={() => onChange(o.value)} style={{
              padding: '0.35rem 0.75rem', borderRadius: '999px', cursor: 'pointer',
              border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`,
              background: on ? 'var(--color-accent)' : 'var(--color-surface)',
              color: on ? '#fff' : 'var(--color-text)',
              fontFamily: 'var(--font-body)', fontSize: '0.85rem',
              display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
            }}>
              {o.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: o.color, border: '1.5px solid #fff' }} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Button({ children, onClick, primary, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      padding: '0.45rem 0.9rem', borderRadius: '8px', cursor: disabled ? 'default' : 'pointer',
      border: '1px solid var(--color-accent)', opacity: disabled ? 0.45 : 1,
      background: primary ? 'var(--color-accent)' : 'transparent',
      color: primary ? '#fff' : 'var(--color-accent)',
      fontFamily: 'var(--font-body)', fontSize: '0.88rem', fontWeight: 600,
    }}>{children}</button>
  );
}

// One big number with a caption.
export function Stat({ name, value }) {
  return (
    <div>
      <div style={label}>{name}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem' }}>{value}</div>
    </div>
  );
}

export function Panel({ children }) {
  return (
    <div style={{
      background: 'var(--color-surface)', border: '1px solid var(--color-border)',
      borderRadius: '12px', padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '1rem',
    }}>{children}</div>
  );
}

// Which class a click adds (or erase), plus clear. classes: how many class colours to offer.
export function PointTools({ classes = 1, tool, setTool, onClear }) {
  const options = [
    ...Array.from({ length: classes }, (_, i) => ({ value: i, label: classes > 1 ? `Class ${'ABC'[i]}` : 'Add points', color: CLASS_COLORS[i] })),
    { value: 'erase', label: 'Erase' },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <Segmented name="Click the plot to" options={options} value={tool} onChange={setTool} />
      <div><Button onClick={onClear}>Clear</Button></div>
    </div>
  );
}
