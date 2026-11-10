export default function Sources({ sources }) {
  if (!sources || !sources.length) return null;
  return (
    <details className="bx-sources">
      <summary>Sources</summary>
      <ul>
        {sources.map((s, i) => <li key={i}>{s.cite}{s.note ? <span style={{ color: 'var(--color-text-muted)' }}>: {s.note}</span> : null}</li>)}
      </ul>
    </details>
  );
}
