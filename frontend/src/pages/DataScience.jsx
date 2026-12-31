import { Suspense } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { AREAS, DEMOS } from '../components/datascience/registry';
import { useIsMobile } from '../hooks/useIsMobile';

export default function DataScience() {
  const { demoId } = useParams();
  const mobile = useIsMobile();
  if (demoId) {
    const demo = DEMOS.find(d => d.id === demoId);
    if (!demo) return <Navigate to="/data-science" replace />;
    const Demo = demo.component;
    return (
      <Suspense fallback={<div style={{ padding: '2rem' }}>Loading…</div>}>
        <Demo />
      </Suspense>
    );
  }
  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: mobile ? '2rem 1rem' : '3rem 1.5rem' }}>
      <PageHeader title="Data science" subtitle="Play with the ideas: drag points, move sliders, see how it works." />
      {AREAS.map(area => (
        <section key={area} style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.4rem', margin: '0 0 0.8rem' }}>{area}</h2>
          <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {DEMOS.filter(d => d.area === area).map(d => (
              <Link key={d.id} to={`/data-science/${d.id}`} className="ds-card" style={{
                display: 'block', background: 'var(--color-surface)', border: '1px solid var(--color-border)',
                borderLeft: '4px solid var(--color-accent)', borderRadius: 12, padding: '1rem 1.1rem',
                textDecoration: 'none', color: 'var(--color-text)', transition: 'transform 0.15s, box-shadow 0.15s',
              }}
                onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 6px 16px rgba(0,0,0,0.08)'; }}
                onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = ''; }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>{d.title}</div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginTop: '0.25rem' }}>{d.blurb}</div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
