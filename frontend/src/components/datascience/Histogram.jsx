// Bar histogram (or bars from precomputed {x, y} heights) with an optional curve overlay.
// domain: [lo, hi]. curve: x => density, drawn scaled to the histogram's density.
export default function Histogram({ data, domain, bins = 40, curve, color = '#c0622f', height = 190, marks = [], ticks = 5 }) {
  const [lo, hi] = domain;
  const counts = new Array(bins).fill(0);
  for (const v of data) {
    const b = Math.floor(((v - lo) / (hi - lo)) * bins);
    if (b >= 0 && b < bins) counts[b]++;
  }
  const w = (hi - lo) / bins;
  const dens = counts.map(c => c / (data.length * w));
  let top = Math.max(...dens, 1e-9);
  if (curve) top = Math.max(top, ...Array.from({ length: 60 }, (_, i) => curve(lo + ((hi - lo) * i) / 59)));
  top *= 1.08;

  const W = 600, H = height, pad = { l: 8, r: 8, t: 8, b: 24 };
  const X = v => pad.l + ((v - lo) / (hi - lo)) * (W - pad.l - pad.r);
  const Y = d => H - pad.b - (d / top) * (H - pad.t - pad.b);
  const path = curve && Array.from({ length: 120 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / 119;
    return `${i ? 'L' : 'M'}${X(x)},${Y(curve(x))}`;
  }).join('');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }}>
      {dens.map((d, i) => (
        <rect key={i} x={X(lo + i * w) + 0.5} y={Y(d)} width={Math.max(0, X(lo + w) - X(lo) - 1)}
          height={H - pad.b - Y(d)} fill={color} opacity="0.75" />
      ))}
      {path && <path d={path} fill="none" stroke="var(--color-text)" strokeWidth="2" />}
      {marks.map((m, i) => (
        <line key={i} x1={X(m)} x2={X(m)} y1={pad.t} y2={H - pad.b} stroke="var(--color-text)" strokeDasharray="4 3" />
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--color-text-muted)" />
      {Array.from({ length: ticks }, (_, i) => lo + ((hi - lo) * i) / (ticks - 1)).map((v, i) => (
        <text key={i} x={X(v)} y={H - 7} fontSize="12" textAnchor={i === 0 ? 'start' : i === ticks - 1 ? 'end' : 'middle'}
          fill="var(--color-text-muted)">{+v.toFixed(2)}</text>
      ))}
    </svg>
  );
}
