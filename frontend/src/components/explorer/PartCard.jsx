import Sources from './Sources';

// The selected part, or (when nothing is selected) the current place.
export default function PartCard({ selected, place, onClear, compact }) {
  const item = selected || place;
  return (
    <section className="bx-block" aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', margin: 0, flex: 1 }}>{item.name}</h2>
        {selected && <button type="button" className="bx-x" onClick={onClear} aria-label="Close part card">&times;</button>}
      </div>
      {selected && <div style={{ fontSize: '0.72rem', color: 'var(--color-accent)', fontWeight: 600, margin: '2px 0 4px' }}>Part of {place.name}</div>}
      {compact && !selected
        ? <details className="bx-about"><summary>About this place</summary><p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>{item.text}</p></details>
        : <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>{item.text}</p>}
      {item.body && (
        <a className="bx-open" href={`/science#/part/${item.body}`}>Open body page &rarr;</a>
      )}
      <Sources sources={item.sources} />
    </section>
  );
}
