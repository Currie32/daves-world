import { useState, useEffect, useRef, useMemo } from 'react';
import { buildPlacesTree, layoutPlacesGraph } from '../../lib/explorer/placesTree.js';

export default function PlacesMap({ places, placeId, onGo }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const graph = useMemo(() => layoutPlacesGraph(buildPlacesTree(places)), [places]);
  const byId = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph]);

  useEffect(() => {
    if (!open) return undefined;
    const cur = box.current && box.current.querySelector('[aria-current]');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    const onDown = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown); };
  }, [open]);

  const go = id => { setOpen(false); onGo(id); };

  return (
    <div ref={box} className="bx-places" style={{ position: 'absolute', left: 12, top: 52, zIndex: open ? 5 : 3, maxWidth: 'calc(100% - 24px)' }}>
      <button type="button" className="bx-card" aria-expanded={open} aria-controls="bx-places-panel" onClick={() => setOpen(v => !v)}
        style={{ cursor: 'pointer', padding: '0.25rem 0.7rem', font: '600 0.8rem var(--font-body)', color: 'var(--color-accent)' }}>
        All places {open ? '▴' : '▾'}
      </button>
      {open && (
        <section id="bx-places-panel" className="bx-card" aria-label="All places"
          style={{ marginTop: 6, width: 'max-content', maxWidth: 'min(760px, calc(100vw - 24px))', maxHeight: 'max(220px, min(70vh, calc(100dvh - 116px - 370px)))', overflow: 'auto', padding: 0, boxSizing: 'border-box' }}>
          <svg width={graph.width} height={graph.height} viewBox={`0 0 ${graph.width} ${graph.height}`} role="group" aria-label="Map of all places, from the brain down" style={{ display: 'block', fontFamily: 'var(--font-body)' }}>
            {graph.edges.map(e => {
              const a = byId.get(e.from), b = byId.get(e.to);
              const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y, my = (y1 + y2) / 2;
              return <path key={e.from + '>' + e.to} d={`M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`} fill="none" stroke="var(--color-border)" strokeWidth="1.5" />;
            })}
            {graph.nodes.map(n => {
              const here = n.id === placeId;
              return (
                <g key={n.id} role="button" tabIndex={0} aria-label={n.name} aria-current={here ? 'location' : undefined} style={{ cursor: 'pointer', outline: 'none' }}
                  onClick={() => go(n.id)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(n.id); } }}
                  onFocus={e => e.currentTarget.querySelector('rect').setAttribute('stroke-width', '3')}
                  onBlur={e => e.currentTarget.querySelector('rect').setAttribute('stroke-width', '1.5')}>
                  <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="8" fill={here ? 'var(--color-accent)' : '#fff'} stroke={here ? 'var(--color-accent)' : 'var(--color-text-muted)'} strokeWidth="1.5" />
                  <text x={n.x + n.w / 2} y={n.y + n.h / 2} textAnchor="middle" dominantBaseline="central" fontSize="12.5" fontWeight="600" fill={here ? '#fff' : 'var(--color-text)'}>{n.name}</text>
                </g>
              );
            })}
          </svg>
        </section>
      )}
    </div>
  );
}
