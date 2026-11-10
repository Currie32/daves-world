export default function Breadcrumb({ path, onGo }) {
  return (
    <nav className="bx-card bx-crumbs" aria-label="Level">
      {path.map((p, i) => (
        <span key={p.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
          {i > 0 && <span aria-hidden="true" style={{ color: 'var(--color-text-muted)', margin: '0 0.3rem' }}>&rsaquo;</span>}
          {i === path.length - 1
            ? <span style={{ fontWeight: 600 }} aria-current="page">{p.name}</span>
            : <button type="button" className="bx-link" onClick={() => onGo(p.id)}>{p.name}</button>}
        </span>
      ))}
    </nav>
  );
}
