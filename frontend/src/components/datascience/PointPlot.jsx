import { useEffect, useRef } from 'react';
import { SIZE } from '../../lib/datascience/datasets';
import { CLASS_COLORS } from '../../lib/datascience/colors';

const W = 520;          // viewBox is W x W; data spans 0..SIZE on both axes
const sx = x => (x / SIZE) * W;
const sy = y => W - (y / SIZE) * W;

// Editable scatter plot. Click empty space to add a point of class `tool`
// (or erase when tool === 'erase'); drag a point to move it.
// bg: {labels, conf?} draws a GRID x GRID decision map under the points.
// children(helpers) draws extra SVG in data coordinates.
export default function PointPlot({
  points, onChange, tool = 0, colorByClass = true, pointColors, bg, onHover, children, radius = 7,
}) {
  const svg = useRef(null);
  const canvas = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !bg) return;
    const n = Math.round(Math.sqrt(bg.labels.length));
    c.width = c.height = n;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(n, n);
    bg.labels.forEach((l, i) => {
      const hex = CLASS_COLORS[l % CLASS_COLORS.length];
      img.data.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16),
        Math.round(255 * (0.1 + 0.3 * (bg.conf ? bg.conf[i] : 1)))], i * 4);
    });
    ctx.putImageData(img, 0, 0);
  }, [bg]);

  function toData(e) {
    const r = svg.current.getBoundingClientRect();
    return {
      x: Math.min(SIZE, Math.max(0, ((e.clientX - r.left) / r.width) * SIZE)),
      y: Math.min(SIZE, Math.max(0, SIZE - ((e.clientY - r.top) / r.height) * SIZE)),
    };
  }

  function down(e) {
    const p = toData(e);
    const grab = points.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < 0.35);
    if (grab >= 0) {
      if (tool === 'erase') return onChange(points.filter((_, i) => i !== grab));
      drag.current = grab;
      svg.current.setPointerCapture(e.pointerId);
    } else if (tool !== 'erase') {
      onChange([...points, { ...p, c: tool }]);
    }
  }

  function move(e) {
    const p = toData(e);
    if (onHover) onHover(p);
    if (drag.current != null) onChange(points.map((q, i) => (i === drag.current ? { ...q, ...p } : q)));
  }

  return (
    <div style={{
      position: 'relative', width: '100%', maxWidth: 560, aspectRatio: '1', background: 'var(--color-surface)',
      border: '1px solid var(--color-border)', borderRadius: 12, overflow: 'hidden',
    }}>
      {bg && <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', imageRendering: 'pixelated' }} />}
      <svg ref={svg} viewBox={`0 0 ${W} ${W}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: tool === 'erase' ? 'not-allowed' : 'crosshair' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
        onPointerLeave={() => onHover && onHover(null)}>
        {[0, 2, 4, 6, 8, 10].map(v => (
          <g key={v} stroke="var(--color-border)" strokeWidth="1" opacity="0.7">
            <line x1={sx(v)} x2={sx(v)} y1="0" y2={W} />
            <line y1={sy(v)} y2={sy(v)} x1="0" x2={W} />
          </g>
        ))}
        {children && children({ sx, sy })}
        {points.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={radius}
            fill={pointColors ? pointColors[i] : colorByClass ? CLASS_COLORS[p.c % CLASS_COLORS.length] : 'var(--color-text)'}
            stroke="#fff" strokeWidth="2" style={{ cursor: 'grab' }} />
        ))}
      </svg>
    </div>
  );
}
