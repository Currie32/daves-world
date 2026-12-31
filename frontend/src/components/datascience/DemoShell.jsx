import { Link } from 'react-router-dom';
import { useIsMobile } from '../../hooks/useIsMobile';
import { usePyodide } from '../../lib/datascience/py';
import { Segmented } from './Controls';

const STATUS_TEXT = {
  idle: 'Starting scikit-learn…',
  loading: 'Loading Python… (about 40 MB the first time, cached after)',
  packages: 'Loading scikit-learn…',
  error: 'Could not load Python. Check your connection and reload.',
};

// Page frame shared by every demo: title, one-line overview, presets, then a
// plot area (children[0]) beside a controls column (children[1]).
export default function DemoShell({ title, overview, needsPython = true, presets, onPreset, children }) {
  const mobile = useIsMobile();
  const [plot, controls] = Array.isArray(children) ? children : [children];
  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: mobile ? '1.25rem 1rem' : '2rem 1.5rem' }}>
      <Link to="/data-science" style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', textDecoration: 'none' }}>
        ← Data science
      </Link>
      <h1 style={{ fontSize: mobile ? '1.9rem' : '2.4rem', margin: '0.4rem 0 0.4rem' }}>{title}</h1>
      <p style={{ margin: '0 0 1.25rem', color: 'var(--color-text-muted)', fontSize: '1.05rem', maxWidth: '60ch' }}>
        {overview}
      </p>
      {presets && (
        <div style={{ marginBottom: '1rem' }}>
          <Segmented name="Examples" options={presets.map(p => ({ value: p, label: p }))} value={null} onChange={onPreset} />
        </div>
      )}
      {needsPython && <EngineBanner />}
      <div style={{
        display: 'grid', gap: '1.25rem', alignItems: 'start',
        gridTemplateColumns: mobile || !controls ? 'minmax(0, 1fr)' : 'minmax(0, 1.5fr) minmax(260px, 1fr)',
      }}>
        <div style={{ minWidth: 0 }}>{plot}</div>
        {controls && <div style={{ minWidth: 0 }}>{controls}</div>}
      </div>
    </div>
  );
}

function EngineBanner() {
  const status = usePyodide();
  if (status === 'ready') return null;
  return (
    <div style={{
      marginBottom: '1rem', padding: '0.6rem 0.9rem', borderRadius: '8px', fontSize: '0.9rem',
      background: '#fdf1e9', border: '1px solid var(--color-border)', color: 'var(--color-text-muted)',
    }}>{STATUS_TEXT[status]}</div>
  );
}
