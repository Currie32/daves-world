import { useState, useEffect, useRef, useMemo } from 'react';
import { buildPlacesTree, pathIds } from '../../lib/explorer/placesTree.js';

const badge = { fontSize: '0.68rem', fontWeight: 600, border: '1px solid var(--color-border)', borderRadius: 999, padding: '0 0.4rem', color: 'var(--color-text-muted)', background: '#fff', whiteSpace: 'nowrap' };

export default function PlacesMap({ places, placeId, onGo }) {
  const [open, setOpen] = useState(false);
  const [folded, setFolded] = useState(() => new Set());   // ids whose children are hidden (all open at first)
  const box = useRef(null);
  const tree = useMemo(() => buildPlacesTree(places), [places]);
  const here = useMemo(() => pathIds(tree, placeId), [tree, placeId]);

  useEffect(() => {
    if (!open) return undefined;
    const cur = box.current && box.current.querySelector('[aria-current]');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    const onDown = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown); };
  }, [open]);

  const toggle = id => setFolded(f => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const go = id => { setOpen(false); onGo(id); };

  const row = (n, depth) => {
    const isHere = n.id === placeId;
    const shut = folded.has(n.id) && !here.includes(n.id);   // the path to where you are never folds
    return (
      <li key={n.id} style={{ listStyle: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 2, paddingLeft: depth * 14 }}>
          {n.children.length
            ? <button type="button" className="bx-link" aria-label={`${shut ? 'Show' : 'Hide'} places inside ${n.name}`} aria-expanded={!shut} onClick={() => toggle(n.id)} style={{ width: 18, flex: 'none', color: 'var(--color-text-muted)', paddingTop: 7 }}>{shut ? '▸' : '▾'}</button>
            : <span style={{ width: 18, flex: 'none' }} aria-hidden="true" />}
          <button type="button" onClick={() => go(n.id)} aria-current={isHere ? 'location' : undefined}
            style={{ flex: 1, minWidth: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'var(--color-text)', padding: '0.3rem 0.45rem', borderRadius: 8, border: '1px solid ' + (isHere ? 'var(--color-accent)' : 'transparent'), background: isHere ? '#fbece3' : 'none' }}>
            <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 6px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.88rem', color: isHere ? 'var(--color-accent)' : 'var(--color-text)' }}>{n.name}</span>
              {n.sizeLabel && <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>about {n.sizeLabel} across</span>}
              {n.hasTimeline && <span style={badge}>timeline</span>}
              {n.hasLayers && <span style={badge}>Healthy / Alzheimer&rsquo;s</span>}
            </span>
            {n.blurb && <span style={{ display: 'block', fontSize: '0.76rem', lineHeight: 1.35, color: 'var(--color-text-muted)', marginTop: 1 }}>{n.blurb}</span>}
          </button>
        </div>
        {n.children.length > 0 && !shut && <ul style={{ margin: 0, padding: 0 }}>{n.children.map(c => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div ref={box} className="bx-places" style={{ position: 'absolute', left: 12, top: 52, zIndex: 3, maxWidth: 'calc(100% - 24px)' }}>
      <button type="button" className="bx-card" aria-expanded={open} aria-controls="bx-places-panel" onClick={() => setOpen(v => !v)}
        style={{ cursor: 'pointer', padding: '0.25rem 0.7rem', font: '600 0.8rem var(--font-body)', color: 'var(--color-accent)' }}>
        All places {open ? '▴' : '▾'}
      </button>
      {open && (
        <section id="bx-places-panel" className="bx-card" aria-label="All places" style={{ marginTop: 6, width: 320, maxWidth: '100%', maxHeight: 'max(220px, min(70vh, calc(100dvh - 116px - 370px)))', overflowY: 'auto', padding: '0.7rem 0.6rem', boxSizing: 'border-box' }}>
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', margin: '0 0 2px 4px' }}>Everything you can visit</h3>
          <p style={{ margin: '0 0 8px 4px', fontSize: '0.76rem', color: 'var(--color-text-muted)', lineHeight: 1.4 }}>Zoom in from the brain, or jump straight to any level. Sizes are the width of the default view.</p>
          <ul style={{ margin: 0, padding: 0 }}>{tree.map(n => row(n, 0))}</ul>
        </section>
      )}
    </div>
  );
}
