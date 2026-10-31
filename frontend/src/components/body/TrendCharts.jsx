import { useRef, useState } from 'react';
import { TREND_KEYS } from '../../lib/body/conditions';

// Beat-by-beat trend charts: one point per beat, healthy baseline dashed,
// guideline thresholds dotted, condition changes marked.

const NOW = '#2f6db5';
const HEALTHY_INK = '#9a948c';
const THRESHOLD = '#9a6700';
const MUTED = '#6b6b6b';
const GRID = '#ece6de';
const WINDOW_S = 150; // simulated seconds shown

const fmt = (key, v) => (Number.isFinite(v) ? v.toFixed(TREND_KEYS[key].digits) : '–');
const show = (key, n) => {
  if (!n) return '–';
  const t = TREND_KEYS[key];
  return t.value2 ? `${t.value(n).toFixed(0)}/${t.value2(n).toFixed(0)}` : fmt(key, t.value(n));
};

function Trend({ k, trend, healthy, now }) {
  const svg = useRef(null);
  const [hover, setHover] = useState(null);
  const t = TREND_KEYS[k];
  const W = 300;
  const H = 120;
  const P = { l: 34, r: 8, t: 8, b: 18 };
  const pts = trend.filter(p => p.t >= now - WINDOW_S && p.n);
  const series = [t.value, ...(t.value2 ? [t.value2] : [])];
  const vals = pts.flatMap(p => series.map(f => f(p.n))).filter(Number.isFinite);
  const hv = healthy ? series.map(f => f(healthy)) : [];
  const th = (t.thresholds || []).map(x => x.value);
  const all = [...vals, ...hv];
  if (!all.length) return null;
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  // include thresholds when they are near the data
  for (const v of th) if (v > lo - (hi - lo + 1) && v < hi + (hi - lo + 1)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  // never zoom in so far that a small change looks dramatic: span at least
  // 30% of the healthy value
  const ref = Math.abs(hv[0] ?? hi);
  const minSpan = Math.max(ref * 0.3, 1);
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;
  const x = tt => P.l + ((tt - (now - WINDOW_S)) / WINDOW_S) * (W - P.l - P.r);
  const y = v => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const path = f => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(f(p.n)).toFixed(1)}`).join('');
  const marks = pts.filter(p => p.mark);
  const onMove = e => {
    const r = svg.current.getBoundingClientRect();
    const tt = now - WINDOW_S + ((((e.clientX - r.left) / r.width) * W - P.l) / (W - P.l - P.r)) * WINDOW_S;
    let best = null;
    for (const p of pts) if (!best || Math.abs(p.t - tt) < Math.abs(best.t - tt)) best = p;
    setHover(best);
  };
  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.45rem 0.55rem 0.3rem', background: 'var(--color-surface)', position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
        <strong style={{ fontWeight: 600 }}>{t.label}</strong>
        <span style={{ color: MUTED }}>{t.unit}</span>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {[lo + pad, (lo + hi) / 2, hi - pad].map((v, i) => (
          <g key={i}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={GRID} />
            <text x={P.l - 4} y={y(v) + 3} fontSize="9" textAnchor="end" fill={MUTED}>{v.toFixed(Math.abs(hi - lo) < 6 ? 1 : 0)}</text>
          </g>
        ))}
        {(t.thresholds || []).filter(z => z.value > lo && z.value < hi).map(z => (
          <g key={z.label}>
            <line x1={P.l} x2={W - P.r} y1={y(z.value)} y2={y(z.value)} stroke={THRESHOLD} strokeDasharray="2 3" />
            <text x={W - P.r - 2} y={y(z.value) - 3} fontSize="8.5" textAnchor="end" fill={THRESHOLD}>{z.label}</text>
          </g>
        ))}
        {hv.map((v, i) => <line key={i} x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={HEALTHY_INK} strokeWidth="1.5" strokeDasharray="5 3" />)}
        {marks.map(m => (
          <g key={m.t}>
            <line x1={x(m.t)} x2={x(m.t)} y1={P.t} y2={H - P.b} stroke={MUTED} strokeWidth="1" />
            <text x={x(m.t) + (x(m.t) > W / 2 ? -3 : 3)} y={H - P.b - 4} fontSize="8.5" textAnchor={x(m.t) > W / 2 ? 'end' : 'start'} fill={MUTED}>{m.mark}</text>
          </g>
        ))}
        {series.map((f, i) => <path key={i} d={path(f)} fill="none" stroke={NOW} strokeWidth={i ? 1.5 : 2} />)}
        <text x={P.l} y={H - 4} fontSize="9" fill={MUTED}>−{WINDOW_S} s</text>
        <text x={W - P.r} y={H - 4} fontSize="9" textAnchor="end" fill={MUTED}>now</text>
        {hover && (
          <line x1={x(hover.t)} x2={x(hover.t)} y1={P.t} y2={H - P.b} stroke="#1a1a1a" strokeOpacity="0.35" />
        )}
      </svg>
      {hover && (
        <div style={{ position: 'absolute', top: 22, left: 40, background: 'rgba(255,255,255,0.95)', border: '1px solid var(--color-border)', borderRadius: 6, padding: '2px 6px', fontSize: 11, pointerEvents: 'none' }}>
          {(hover.t - now).toFixed(0)} s: <strong>{show(k, hover.n)}</strong> {t.unit}
        </div>
      )}
    </div>
  );
}

export default function TrendCharts({ keys, trend, healthy, now }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
      {keys.map(k => <Trend key={k} k={k} trend={trend} healthy={healthy} now={now} />)}
    </div>
  );
}
