import { COL } from './colors';

const nice = v => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(v) : String(+v.toFixed(2))).replace('-', '−');

// A small responsive SVG chart. children(sx, sy, box) draws inside the plot; sx/sy map data to pixels.
// y2 = { range, ticks, label } adds a right-hand axis (for a second quantity drawn with sy2).
export default function Chart({ w = 560, h = 210, x, y, xTicks, yTicks, xLabel, yLabel, y2, children, label, pad: p0 }) {
  const pad = { l: 46, r: y2 ? 46 : 12, t: 10, b: 36, ...p0 };
  const sx = v => pad.l + (v - x[0]) / (x[1] - x[0]) * (w - pad.l - pad.r);
  const sy = v => h - pad.b - (v - y[0]) / (y[1] - y[0]) * (h - pad.t - pad.b);
  const sy2 = y2 ? (v => h - pad.b - (v - y2.range[0]) / (y2.range[1] - y2.range[0]) * (h - pad.t - pad.b)) : null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={label} style={{ display: 'block', maxWidth: '100%', fontFamily: 'var(--font-body)' }}>
      {(yTicks || []).map(v => <g key={`y${v}`}><line x1={pad.l} x2={w - pad.r} y1={sy(v)} y2={sy(v)} stroke={COL.grid} /><text x={pad.l - 6} y={sy(v) + 4} textAnchor="end" fontSize="11" fill={COL.muted}>{nice(v)}</text></g>)}
      {(xTicks || []).map(v => <g key={`x${v}`}><line x1={sx(v)} x2={sx(v)} y1={pad.t} y2={h - pad.b} stroke={COL.grid} strokeDasharray="2 3" /><text x={sx(v)} y={h - pad.b + 15} textAnchor="middle" fontSize="11" fill={COL.muted}>{nice(v)}</text></g>)}
      {y2 && y2.ticks.map(v => <text key={`z${v}`} x={w - pad.r + 6} y={sy2(v) + 4} fontSize="11" fill={COL.volt}>{nice(v)}</text>)}
      <line x1={pad.l} x2={w - pad.r} y1={h - pad.b} y2={h - pad.b} stroke="#bdb5a9" />
      <line x1={pad.l} x2={pad.l} y1={pad.t} y2={h - pad.b} stroke="#bdb5a9" />
      {xLabel && <text x={(pad.l + w - pad.r) / 2} y={h - 5} textAnchor="middle" fontSize="11.5" fill={COL.muted}>{xLabel}</text>}
      {yLabel && <text transform={`translate(12 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11.5" fill={COL.muted}>{yLabel}</text>}
      {y2 && y2.label && <text transform={`translate(${w - 8} ${(pad.t + h - pad.b) / 2}) rotate(90)`} textAnchor="middle" fontSize="11.5" fill={COL.volt}>{y2.label}</text>}
      <clipPath id={`clip-${label.replace(/\W/g, '')}`}><rect x={pad.l} y={pad.t} width={w - pad.l - pad.r} height={h - pad.t - pad.b} /></clipPath>
      <g clipPath={`url(#clip-${label.replace(/\W/g, '')})`}>{children(sx, sy, { pad, w, h }, sy2)}</g>
    </svg>
  );
}
