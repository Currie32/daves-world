import './knowledge.css';
import { cardLinks, eventHref } from '../../knowledge';

// The links on a part card (or place card), all taken from the knowledge graph:
// Learn more, See it in 3D, Appears in, Diseases, Part of / contains, and the standard ids.
// placeId/partId say what the card is about (partId null: the place itself); bodyId is its atlas body page.
export default function PartLinks({ placeId, partId, bodyId, onGoPlace }) {
  const L = cardLinks(placeId, partId, bodyId);
  const nothing = !L.learnMore && !L.subject && !L.appearsIn.length && !L.diseases.length && !L.partOf.length && !L.contains.length && !L.xrefs.length;
  if (nothing) return null;
  return (
    <div className="bx-plinks">
      {(L.learnMore || L.subject) && (
        <div className="bx-actions">
          {L.learnMore && <a href={L.learnMore.href}>Learn more &rarr;</a>}
          {L.subject && <button type="button" onClick={() => onGoPlace(L.subject.id)} title={`Fly to the ${L.subject.name} place`}>See it in 3D &rarr;</button>}
        </div>
      )}
      {L.subject && <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: -2 }}>In 3D it is the subject of <b>{L.subject.name}</b>.</div>}
      {L.appearsIn.length > 0 && (
        <div>
          <h4>Appears in</h4>
          <div className="bx-chips">{L.appearsIn.map(a => <button key={a.place.id} type="button" className="bx-chip" onClick={() => onGoPlace(a.place.id)} title={`As: ${a.partName}`}>{a.place.name}</button>)}</div>
        </div>
      )}
      {L.diseases.length > 0 && (
        <div>
          <h4>Diseases</h4>
          {L.diseases.map(d => (
            <div className="bx-disease" key={d.dz}>
              <b>{d.name}</b>
              <ul>{d.events.map(e => <li key={e.id}><a href={eventHref(e)}>{e.label}</a></li>)}</ul>
            </div>
          ))}
        </div>
      )}
      {(L.partOf.length > 0 || L.contains.length > 0) && (
        <div>
          <h4>{L.partOf.length ? 'Part of' : ''}{L.partOf.length && L.contains.length ? ' / ' : ''}{L.contains.length ? 'contains' : ''}</h4>
          <div className="bx-chips">
            {L.partOf.map(p => <button key={`o${p.id}`} type="button" className="bx-chip" onClick={() => onGoPlace(p.id)} title="Part of">&uarr; {p.name}</button>)}
            {L.contains.map(p => <button key={`c${p.id}`} type="button" className="bx-chip" onClick={() => onGoPlace(p.id)} title="Contains">&darr; {p.name}</button>)}
          </div>
        </div>
      )}
      {L.xrefs.length > 0 && (
        <div className="bx-ids" aria-label="Standard identifiers">
          {L.xrefs.map(x => <a key={x.id} href={x.url} target="_blank" rel="noreferrer noopener" title={x.label}>{x.id}</a>)}
        </div>
      )}
    </div>
  );
}
