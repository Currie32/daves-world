import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import concepts, { DOMAINS, conceptById } from '../../data/science/concepts';
import { C } from './shared';

const NODE_H = 34;
const nodeW = c => Math.max(92, c.title.length * 8.2 + 28);

// The whole concept graph. Edges point from a concept to what it builds on
// ("dig deeper"), so the diseases sit on top and the basics at the bottom.
export default function ConceptMap({ visited }) {
  const navigate = useNavigate();
  const [hover, setHover] = useState(null);

  const edges = concepts.flatMap(c => c.buildsOn.map(b => ({ from: c, to: conceptById[b] })));
  const near = id => !hover || id === hover || edges.some(e => (e.from.id === hover && e.to.id === id) || (e.to.id === hover && e.from.id === id));

  return (
    <div style={{ overflowX: 'auto', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12 }}>
      <svg viewBox="0 0 1000 690" style={{ width: '100%', minWidth: 720, display: 'block' }} role="img" aria-label="Concept map">
        <g fontSize="11" fill={C.muted} fontFamily="var(--font-body)">
          <text x="16" y="66">Diseases</text>
          <text x="16" y="196">↓ dig deeper</text>
          <text x="16" y="626">Foundations</text>
        </g>
        {edges.map(({ from, to }) => {
          const lit = hover && (from.id === hover || to.id === hover);
          const y1 = from.y + NODE_H / 2;
          const y2 = to.y - NODE_H / 2;
          const up = y2 < y1; // an edge that points back up the map
          const d = up
            ? `M ${from.x} ${from.y - NODE_H / 2} C ${from.x} ${from.y - 60}, ${to.x} ${to.y + 60}, ${to.x} ${to.y + NODE_H / 2}`
            : `M ${from.x} ${y1} C ${from.x} ${(y1 + y2) / 2}, ${to.x} ${(y1 + y2) / 2}, ${to.x} ${y2}`;
          return (
            <path
              key={`${from.id}-${to.id}`}
              d={d}
              fill="none"
              stroke={lit ? C.ink : C.faint}
              strokeWidth={lit ? 2 : 1.3}
              opacity={hover && !lit ? 0.25 : 1}
              style={{ transition: 'opacity 0.15s' }}
            />
          );
        })}
        {concepts.map(c => {
          const w = nodeW(c);
          const col = DOMAINS[c.domain].color;
          const seen = visited.has(c.id);
          return (
            <g
              key={c.id}
              transform={`translate(${c.x - w / 2}, ${c.y - NODE_H / 2})`}
              onClick={() => navigate(`/science/${c.id}`)}
              onMouseEnter={() => setHover(c.id)}
              onMouseLeave={() => setHover(null)}
              style={{ cursor: 'pointer', opacity: near(c.id) ? 1 : 0.35, transition: 'opacity 0.15s' }}
            >
              <rect width={w} height={NODE_H} rx={NODE_H / 2} fill={seen ? col : '#fff'} stroke={col} strokeWidth="2" />
              <text
                x={w / 2}
                y={NODE_H / 2 + 4.5}
                textAnchor="middle"
                fontSize="13"
                fontWeight="600"
                fontFamily="var(--font-body)"
                fill={seen ? '#fff' : C.ink}
              >
                {c.title}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem 1rem', padding: '0 1rem 0.8rem', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
        {Object.values(DOMAINS).map(d => (
          <span key={d.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, border: `2px solid ${d.color}` }} />
            {d.label}
          </span>
        ))}
        <span>· filled = visited</span>
      </div>
    </div>
  );
}
