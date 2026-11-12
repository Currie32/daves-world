import Sources from './Sources';
import PartLinks from './PartLinks';

// The selected part, or (when nothing is selected) the current place.
export default function PartCard({ selected, place, onClear, compact, placeId, onGoPlace, onGoTo }) {
  const item = selected || place;
  return (
    <section className="bx-block" aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', margin: 0, flex: 1 }}>{item.name}</h2>
        {selected && <button type="button" className="bx-x" onClick={onClear} aria-label="Close part card">&times;</button>}
      </div>
      {selected && <div style={{ fontSize: '0.72rem', color: 'var(--color-accent)', fontWeight: 600, margin: '2px 0 4px' }}>Part of {place.name}</div>}
      {!selected && place.what && <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem', lineHeight: 1.45 }}><strong>You are looking at </strong>{place.what}</p>}
      {!selected && place.legend && (
        <div style={{ marginTop: 8 }} aria-label={place.legend.title}>
          <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: 3 }}>{place.legend.title}</div>
          {place.legend.gradient && <>
            <div style={{ height: 10, borderRadius: 5, background: `linear-gradient(90deg, ${place.legend.gradient.join(', ')})` }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: 2 }}>{place.legend.ticks.map(t => <span key={t}>{t}</span>)}</div>
          </>}
          {place.legend.items && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: '0.78rem' }}>{place.legend.items.map(([c, l]) => <span key={l}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: c, marginRight: 5, verticalAlign: -1 }} />{l}</span>)}</div>}
        </div>
      )}
      {compact && !selected
        ? <details className="bx-about"><summary>About this place</summary><p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>{item.text}</p></details>
        : <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', lineHeight: 1.5 }}>{item.text}</p>}
      {!selected && place.link && onGoTo && (
        <p style={{ margin: '0.4rem 0 0' }}><button type="button" className="bx-link" style={{ fontWeight: 600 }} onClick={() => onGoTo(place.link.id)}>{place.link.label}</button></p>
      )}
      <PartLinks placeId={placeId || place.id} partId={selected ? selected.id : null} bodyId={item.body} onGoPlace={onGoPlace || (() => {})} />
      <Sources sources={item.sources} />
    </section>
  );
}
