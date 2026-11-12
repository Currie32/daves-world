import { getSource, resolveCite, familyOf } from '../../knowledge';

// One source rendered from the registry: authors, year, title, where it appeared, and a DOI link.
export function SourceLine({ source }) {
  const s = source;
  const who = s.authors.length > 3 ? `${familyOf(s.authors[0])} et al.` : s.authors.map(familyOf).join(', ');
  const where = [s.container && <i key="c">{s.container}</i>, [s.volume, s.pages].filter(Boolean).join(':')].filter(Boolean);
  return (
    <span className="bx-src">
      {who} ({s.year}). {s.title}. {where.map((w, i) => <span key={i}>{i ? ' ' : ''}{w}</span>)}
      {s.doi
        ? <> <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer noopener" title={s.verified ? `Checked against Crossref on ${s.verified}` : 'Not checked against Crossref yet'}>doi:{s.doi}</a>{!s.verified && <span className="bx-unverified"> (not yet checked)</span>}</>
        : s.type === 'book' ? <span className="bx-unverified"> (book)</span> : null}
    </span>
  );
}

// `sources`: the { cite, note } entries a place file carries; `ids`: registry ids. Both end up as registry
// entries with DOI links (a cite that is not in the registry is shown as plain text).
export default function Sources({ sources, ids }) {
  const seen = new Set(), rows = [];
  for (const id of ids || []) { const s = getSource(id); if (s && !seen.has(id)) { seen.add(id); rows.push({ key: id, source: s }); } }
  for (const c of sources || []) {
    const id = resolveCite(c);
    if (id) { if (!seen.has(id)) { seen.add(id); rows.push({ key: id, source: getSource(id) }); } }
    else rows.push({ key: c.cite, plain: c });
  }
  if (!rows.length) return null;
  return (
    <details className="bx-sources">
      <summary>Sources</summary>
      <ul>
        {rows.map(r => <li key={r.key}>{r.source ? <SourceLine source={r.source} /> : <>{r.plain.cite}{r.plain.note ? <span style={{ color: 'var(--color-text-muted)' }}>: {r.plain.note}</span> : null}</>}</li>)}
      </ul>
    </details>
  );
}
