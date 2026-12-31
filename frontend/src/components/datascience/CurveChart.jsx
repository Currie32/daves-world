// Line / bar chart for densities. x: shared x values; series: [{y, color, fill, dashed, bars}]
// shade: [from, to] fills the first series between those x values. marks: vertical dashed lines.
export default function CurveChart({ x, series, shade, marks = [], height = 260, xDomain, ticks = 6 }) {
  const lo = xDomain ? xDomain[0] : x[0], hi = xDomain ? xDomain[1] : x[x.length - 1];
  const W = 600, H = height, pad = { l: 8, r: 8, t: 10, b: 24 };
  const top = Math.max(...series.flatMap(s => s.y), 1e-9) * 1.1;
  const X = v => pad.l + ((v - lo) / (hi - lo || 1)) * (W - pad.l - pad.r);
  const Y = v => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const step = x.length > 1 ? x[1] - x[0] : 1;
  const inShade = v => shade && v >= shade[0] && v <= shade[1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
      {series.map((s, si) => {
        if (s.bars) {
          const bw = Math.max(2, (X(lo + step) - X(lo)) * 0.8);
          return s.y.map((v, i) => (
            <rect key={`${si}-${i}`} x={X(x[i]) - bw / 2} y={Y(v)} width={bw} height={H - pad.b - Y(v)}
              fill={s.color} opacity={shade && !inShade(x[i]) ? 0.25 : 0.85} />
          ));
        }
        const line = s.y.map((v, i) => `${i ? 'L' : 'M'}${X(x[i])},${Y(v)}`).join('');
        const idx = s.y.map((_, i) => i).filter(i => inShade(x[i]));
        const area = si === 0 && idx.length > 1 &&
          `M${X(x[idx[0]])},${Y(0)}` + idx.map(i => `L${X(x[i])},${Y(s.y[i])}`).join('') + `L${X(x[idx[idx.length - 1]])},${Y(0)}Z`;
        const fillPath = s.fill && `${line}L${X(x[x.length - 1])},${Y(0)}L${X(x[0])},${Y(0)}Z`;
        return (
          <g key={si}>
            {fillPath && <path d={fillPath} fill={s.color} opacity="0.2" />}
            {area && <path d={area} fill={s.color} opacity="0.45" />}
            <path d={line} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? '5 4' : undefined} />
          </g>
        );
      })}
      {marks.map((m, i) => (
        <line key={i} x1={X(m.at)} x2={X(m.at)} y1={pad.t} y2={H - pad.b} stroke={m.color || 'var(--color-text)'} strokeDasharray="4 3" strokeWidth="1.5" />
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--color-text-muted)" />
      {Array.from({ length: ticks }, (_, i) => lo + ((hi - lo) * i) / (ticks - 1)).map((v, i) => (
        <text key={i} x={X(v)} y={H - 7} fontSize="12" textAnchor={i === 0 ? 'start' : i === ticks - 1 ? 'end' : 'middle'}
          fill="var(--color-text-muted)">{+v.toFixed(2)}</text>
      ))}
    </svg>
  );
}
