import { useState } from 'react';

const MAX = 4;   // longer paths fold their middle levels into "…" so the bar never grows over the labels

export default function Breadcrumb({ path, onGo }) {
  const [openFor, setOpenFor] = useState(null);   // the place whose full path was opened; folds again on the next level
  const here = path.length ? path[path.length - 1].id : null;
  const fold = path.length > MAX && openFor !== here;
  const items = fold ? [path[0], { id: '…', hidden: path.slice(1, -2) }, ...path.slice(-2)] : path;
  return (
    <nav className="bx-card bx-crumbs" aria-label="Level">
      {items.map((p, i) => (
        <span key={p.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
          {i > 0 && <span aria-hidden="true" style={{ color: 'var(--color-text-muted)', margin: '0 0.3rem' }}>&rsaquo;</span>}
          {p.hidden
            ? <button type="button" className="bx-link" title={p.hidden.map(h => h.name).join(' › ')} aria-label={`Show ${p.hidden.length} more levels`} onClick={() => setOpenFor(here)}>…</button>
            : i === items.length - 1
              ? <span style={{ fontWeight: 600 }} aria-current="page">{p.name}</span>
              : <button type="button" className="bx-link" onClick={() => onGo(p.id)}>{p.name}</button>}
        </span>
      ))}
    </nav>
  );
}
