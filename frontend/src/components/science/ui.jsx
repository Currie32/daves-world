import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { conceptById } from '../../data/science/concepts';
import { CiteContext } from './shared';



// Card that frames one interactive visual.
export function VisualFrame({ title, hint, children, controls }) {
  return (
    <section style={{
      background: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: '12px',
      padding: '1rem 1.1rem 1.1rem',
      marginBottom: '1.25rem',
    }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem 1rem', marginBottom: '0.75rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{title}</h3>
          {hint && <div style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', marginTop: '0.15rem' }}>{hint}</div>}
        </div>
        {controls && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>{controls}</div>}
      </div>
      {children}
    </section>
  );
}

export function Chip({ active, onClick, children, color = 'var(--color-accent)' }) {
  return (
    <button
      onClick={onClick}
      style={{
        border: `1px solid ${active ? color : 'var(--color-border)'}`,
        background: active ? color : 'var(--color-surface)',
        color: active ? '#fff' : 'var(--color-text)',
        borderRadius: '999px',
        padding: '0.3rem 0.8rem',
        fontSize: '0.85rem',
        fontFamily: 'var(--font-body)',
        cursor: 'pointer',
        transition: 'background 0.15s, border-color 0.15s',
      }}
    >
      {children}
    </button>
  );
}

export function ActionButton({ onClick, disabled, children }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        border: 'none',
        background: disabled ? 'var(--color-border)' : 'var(--color-accent)',
        color: '#fff',
        borderRadius: '8px',
        padding: '0.45rem 1rem',
        fontSize: '0.9rem',
        fontWeight: 600,
        fontFamily: 'var(--font-body)',
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, format }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.9rem', flexWrap: 'wrap' }}>
      <span style={{ color: 'var(--color-text-muted)', minWidth: '7rem' }}>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ flex: 1, minWidth: '140px', accentColor: 'var(--color-accent)' }}
      />
      <span style={{ fontWeight: 600, minWidth: '4.5rem', textAlign: 'right' }}>{format ? format(value) : value}</span>
    </label>
  );
}

// An explanatory panel under a visual (what you're currently looking at).
export function InfoPanel({ title, children, color }) {
  return (
    <div style={{
      marginTop: '0.75rem',
      padding: '0.7rem 0.9rem',
      background: 'var(--color-bg)',
      borderLeft: `3px solid ${color || 'var(--color-accent)'}`,
      borderRadius: '6px',
      fontSize: '0.92rem',
      lineHeight: 1.55,
    }}>
      {title && <div style={{ fontWeight: 600, marginBottom: '0.2rem' }}>{title}</div>}
      {children}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem 1rem', fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
      {items.map(it => (
        <span key={it.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          <span style={{
            width: it.line ? 16 : 10,
            height: it.line ? 2 : 10,
            borderRadius: it.line ? 1 : 3,
            background: it.color,
            border: it.dashed ? `1px dashed ${it.color}` : 'none',
            display: 'inline-block',
          }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

// Concept titles read mid-sentence, so lowercase them unless they're a proper noun.
const inlineTitle = t => (/^Alzheimer/.test(t) ? t : t[0].toLowerCase() + t.slice(1));

// Renders a paragraph string with [[concept|label]] links, [@cite] markers and **bold**.
export function RichText({ text }) {
  const cites = useContext(CiteContext);
  const parts = [];
  const re = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[@([^\]]+)\]|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) {
      const c = conceptById[m[1]];
      parts.push(
        <Link key={i++} to={`/science/${m[1]}`} style={{ color: 'var(--color-accent)', borderBottom: '1px dotted var(--color-accent)' }}>
          {m[2] || inlineTitle(c?.title || m[1])}
        </Link>,
      );
    } else if (m[3]) {
      const nums = m[3].split(',').map(k => cites[k.trim()]).filter(Boolean);
      parts.push(
        <sup key={i++} style={{ fontSize: '0.72em', lineHeight: 0 }}>
          [{nums.map((n, j) => (
            <span key={n}>
              {j > 0 && ','}
              <a href={`#ref-${n}`} style={{ color: 'var(--color-accent)' }}>{n}</a>
            </span>
          ))}]
        </sup>,
      );
    } else if (m[4]) {
      parts.push(<strong key={i++}>{m[4]}</strong>);
    } else if (m[5]) {
      parts.push(<em key={i++}>{m[5]}</em>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
