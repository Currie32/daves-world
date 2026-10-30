import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import concepts, { DOMAINS, conceptById } from '../data/science/concepts';
import sources from '../data/science/sources';
import ConceptMap from '../components/science/ConceptMap';
import { RichText } from '../components/science/ui';
import { CiteContext, citationOrder } from '../components/science/shared';
import { VISUALS } from '../components/science/visuals';
import { useIsMobile } from '../hooks/useIsMobile';

// three.js is heavy, so the 3D explorer is its own chunk.
const Explorer = lazy(() => import('../components/science/explorer/Explorer'));

const VISITED_KEY = 'science-visited';

// Which concepts you've opened, per browser (just a convenience for the map).
function useVisited() {
  const [visited, setVisited] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(VISITED_KEY) || '[]'));
    } catch {
      return new Set();
    }
  });
  const mark = id => setVisited(prev => {
    if (prev.has(id)) return prev;
    const next = new Set(prev).add(id);
    try { localStorage.setItem(VISITED_KEY, JSON.stringify([...next])); } catch { /* storage unavailable */ }
    return next;
  });
  return [visited, mark];
}

const visualCites = Object.fromEntries(Object.entries(VISUALS).map(([k, v]) => [k, v.cites]));

export default function Science() {
  const { conceptId } = useParams();
  const [visited, markVisited] = useVisited();
  const mobile = useIsMobile();
  const concept = conceptId ? conceptById[conceptId] : null;

  useEffect(() => {
    window.scrollTo(0, 0);
    if (concept) markVisited(concept.id);
  }, [conceptId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pad = mobile ? '1.5rem 1rem 3rem' : '2.5rem 1.5rem 4rem';

  if (conceptId && !concept) {
    return (
      <div style={{ maxWidth: 900, margin: '0 auto', padding: pad }}>
        <p>That topic doesn't exist yet. <Link to="/science" style={{ color: 'var(--color-accent)' }}>Back to the map</Link></p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: concept ? 920 : 1240, margin: '0 auto', padding: pad }}>
      {concept ? <ConceptPage concept={concept} mobile={mobile} /> : <MapPage visited={visited} mobile={mobile} />}
    </div>
  );
}

function MapPage({ visited, mobile }) {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'map' ? 'map' : 'body';
  const setView = v => setParams(v === 'map' ? { view: 'map' } : {});
  return (
    <>
      <header style={{ marginBottom: '1.25rem', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.75rem 1.5rem' }}>
        <div style={{ maxWidth: 720 }}>
          <h1 style={{ fontSize: mobile ? '2.2rem' : '2.6rem', margin: '0 0 0.4rem' }}>Science</h1>
          <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: '1.05rem', lineHeight: 1.5 }}>
            How the body works and how it goes wrong. Dive from the whole body down to DNA, or browse the
            concept map. Every topic has hands-on visuals and numbered sources.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[['body', '3D body'], ['map', 'Concept map']].map(([v, label]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              style={{
                border: `1px solid ${view === v ? 'var(--color-accent)' : 'var(--color-border)'}`,
                background: view === v ? 'var(--color-accent)' : 'var(--color-surface)',
                color: view === v ? '#fff' : 'var(--color-text)',
                borderRadius: 999,
                padding: '0.35rem 0.95rem',
                fontSize: '0.9rem',
                cursor: 'pointer',
                fontFamily: 'var(--font-body)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {view === 'body' ? (
        <Suspense fallback={<div style={{ height: '70vh', borderRadius: 14, background: '#0f1720' }} />}>
          <Explorer />
        </Suspense>
      ) : (
        <ConceptMap visited={visited} />
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.75rem', marginTop: '1.5rem' }}>
        {concepts.map(c => (
          <Link key={c.id} to={`/science/${c.id}`} style={{ display: 'block' }}>
            <div
              style={{
                height: '100%',
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderLeft: `4px solid ${DOMAINS[c.domain].color}`,
                borderRadius: 10,
                padding: '0.75rem 0.9rem',
                transition: 'transform 0.15s, box-shadow 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 6px 18px rgba(0,0,0,0.07)'; }}
              onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = 'none'; }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'baseline' }}>
                <h2 style={{ fontSize: '1.05rem', margin: 0 }}>{c.title}</h2>
                {visited.has(c.id) && <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>✓ visited</span>}
              </div>
              <p style={{ margin: '0.3rem 0 0', fontSize: '0.85rem', color: 'var(--color-text-muted)', lineHeight: 1.45 }}>{c.summary}</p>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

function ConceptPage({ concept, mobile }) {
  const cites = useMemo(() => citationOrder(concept, visualCites), [concept]);
  const domain = DOMAINS[concept.domain];
  const leadsTo = concepts.filter(c => c.buildsOn.includes(concept.id));
  const refs = Object.entries(cites).sort((a, b) => a[1] - b[1]);

  return (
    <CiteContext.Provider value={cites}>
      <Link to="/science" style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>← Concept map</Link>
      <header style={{ margin: '0.9rem 0 1.5rem' }}>
        <span style={{
          display: 'inline-block',
          fontSize: '0.75rem',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: domain.color,
          fontWeight: 600,
          marginBottom: '0.3rem',
        }}>
          {domain.label}
        </span>
        <h1 style={{ fontSize: mobile ? '2.1rem' : '2.6rem', margin: '0 0 0.6rem', lineHeight: 1.15 }}>{concept.title}</h1>
        <p style={{ margin: 0, fontSize: mobile ? '1.02rem' : '1.15rem', lineHeight: 1.55, color: '#3a3a3a' }}>{concept.summary}</p>
      </header>

      {concept.visuals.map((v, i) => {
        const entry = VISUALS[v.type];
        if (!entry) return null;
        const { Component } = entry;
        return (
          <Suspense key={i} fallback={<div style={{ height: 420 }} />}>
            <Component {...v} />
          </Suspense>
        );
      })}

      <article style={{ marginTop: '2rem', fontSize: '1.02rem', lineHeight: 1.7 }}>
        {concept.sections.map(s => (
          <section key={s.heading} style={{ marginBottom: '1.6rem' }}>
            <h2 style={{ fontSize: '1.45rem', margin: '0 0 0.5rem' }}>{s.heading}</h2>
            {s.paragraphs.map((p, i) => (
              <p key={i} style={{ margin: '0 0 0.85rem' }}><RichText text={p} /></p>
            ))}
          </section>
        ))}
      </article>

      <nav style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1fr 1fr', gap: '1rem', margin: '2rem 0' }}>
        <RelatedList title="Dig deeper" hint="what this builds on" items={concept.buildsOn.map(id => conceptById[id])} />
        <RelatedList title="Where this leads" hint="topics that build on this" items={leadsTo} />
      </nav>

      <section style={{ borderTop: '1px solid var(--color-border)', paddingTop: '1.25rem' }}>
        <h2 style={{ fontSize: '1.3rem', margin: '0 0 0.75rem' }}>Sources</h2>
        <ol style={{ listStyle: 'decimal', paddingLeft: '1.8rem', margin: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>
          {refs.map(([key, n]) => {
            const s = sources[key];
            if (!s) return null;
            const href = s.doi ? `https://doi.org/${s.doi}` : s.url;
            return (
              <li key={key} id={`ref-${n}`} value={n} style={{ marginBottom: '0.45rem', scrollMarginTop: '1rem' }}>
                {s.authors}. <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>{s.title}</a>.{' '}
                <em>{s.journal}</em>{s.year ? `, ${s.year}` : ''}.
              </li>
            );
          })}
        </ol>
      </section>
    </CiteContext.Provider>
  );
}

function RelatedList({ title, hint, items }) {
  if (!items.length) return <div />;
  return (
    <div>
      <div style={{ fontWeight: 600 }}>{title} <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>· {hint}</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.45rem' }}>
        {items.map(c => (
          <Link
            key={c.id}
            to={`/science/${c.id}`}
            style={{
              border: `1.5px solid ${DOMAINS[c.domain].color}`,
              borderRadius: 999,
              padding: '0.3rem 0.8rem',
              fontSize: '0.88rem',
              background: 'var(--color-surface)',
            }}
          >
            {c.title} →
          </Link>
        ))}
      </div>
    </div>
  );
}
