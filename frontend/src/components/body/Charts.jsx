import { useRef, useState } from 'react';

// Series colours (validated with the dataviz palette checker: CVD-safe on light surface).
const SERIES = {
  aorta: { key: 'p_ao', label: 'Aortic pressure', color: '#c0622f' },
  lv: { key: 'p_lv', label: 'Left ventricle pressure', color: '#2f6db5' },
  pu: { key: 'p_pu', label: 'Pulmonary vein pressure', color: '#b0892a' },
};

const INK = '#1a1a1a';
const MUTED = '#6b6b6b';
const GRID = '#ece6de';

function Frame({ title, subtitle, children, legend }) {
  return (
    <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.75rem 0.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: '1rem' }}>{title}</h3>
        {subtitle && <span style={{ fontSize: 12, color: MUTED }}>{subtitle}</span>}
      </div>
      {children}
      {legend && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem 0.9rem', fontSize: 12, color: MUTED, marginTop: 4 }}>
          {legend.map(l => (
            <span key={l.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 14, height: l.dashed ? 0 : 2, borderTop: l.dashed ? `2px dashed ${l.color}` : 'none', background: l.dashed ? 'none' : l.color, display: 'inline-block' }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function ticks(lo, hi, n = 4) {
  const span = hi - lo;
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find(s => span / s <= n) || 200;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

/** Scrolling pressure traces over the last few seconds of simulated time. */
export function PressureTraces({ samples, windowS = 3 }) {
  const svgRef = useRef(null);
  const [hover, setHover] = useState(null);
  const W = 520;
  const H = 190;
  const P = { l: 34, r: 10, t: 8, b: 22 };
  if (!samples.length) return <Frame title="Pressures" />;
  const tEnd = samples[samples.length - 1].t;
  const tStart = tEnd - windowS;
  const shown = samples.filter(s => s.t >= tStart);
  const yMax = Math.max(140, ...shown.map(s => Math.max(s.p_ao, s.p_lv))) * 1.05;
  const x = t => P.l + ((t - tStart) / windowS) * (W - P.l - P.r);
  const y = v => P.t + (1 - Math.max(0, v) / yMax) * (H - P.t - P.b);
  const path = key => shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)},${y(s[key]).toFixed(1)}`).join('');

  const onMove = e => {
    const r = svgRef.current.getBoundingClientRect();
    const t = tStart + (((e.clientX - r.left) / r.width) * W - P.l) / (W - P.l - P.r) * windowS;
    let best = shown[0];
    for (const s of shown) if (Math.abs(s.t - t) < Math.abs(best.t - t)) best = s;
    setHover(best);
  };

  return (
    <Frame
      title="Pressures"
      subtitle={`last ${windowS} s · mmHg`}
      legend={Object.values(SERIES).map(s => ({ label: s.label, color: s.color }))}
    >
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block', touchAction: 'pan-y' }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Pressure traces">
        {ticks(0, yMax).map(v => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={GRID} />
            <text x={P.l - 5} y={y(v) + 3.5} fontSize="10" textAnchor="end" fill={MUTED}>{v}</text>
          </g>
        ))}
        {Object.values(SERIES).map(s => <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />)}
        <text x={W - P.r} y={H - 6} fontSize="10" textAnchor="end" fill={MUTED}>now</text>
        <text x={P.l} y={H - 6} fontSize="10" fill={MUTED}>−{windowS} s</text>
        {hover && (
          <g>
            <line x1={x(hover.t)} x2={x(hover.t)} y1={P.t} y2={H - P.b} stroke={INK} strokeWidth="1" />
            {Object.values(SERIES).map(s => <circle key={s.key} cx={x(hover.t)} cy={y(hover[s.key])} r="4" fill={s.color} stroke="#fff" strokeWidth="2" />)}
          </g>
        )}
      </svg>
      {hover && (
        <div style={{ fontSize: 12, color: INK, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {Object.values(SERIES).map(s => <span key={s.key}><span style={{ color: MUTED }}>{s.label.replace(' pressure', '')}:</span> {hover[s.key].toFixed(1)}</span>)}
        </div>
      )}
    </Frame>
  );
}

/** Left-ventricular pressure–volume loop for the latest beat, over the normal loop. */
export function PVLoop({ samples, period, normalLoop }) {
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const W = 300;
  const H = 240;
  const P = { l: 36, r: 10, t: 8, b: 30 };
  if (!samples.length || !period) return <Frame title="Pressure–volume loop" />;
  const tEnd = samples[samples.length - 1].t;
  const beat = samples.filter(s => s.t > tEnd - period);
  const all = beat.concat(normalLoop || []);
  const vMin = Math.min(...all.map(s => s.v_lv)) - 10;
  const vMax = Math.max(...all.map(s => s.v_lv)) + 10;
  const pMax = Math.max(140, ...all.map(s => s.p_lv)) * 1.05;
  const x = v => P.l + ((v - vMin) / (vMax - vMin)) * (W - P.l - P.r);
  const y = p => P.t + (1 - Math.max(0, p) / pMax) * (H - P.t - P.b);
  const path = pts => pts.map((s, i) => `${i ? 'L' : 'M'}${x(s.v_lv).toFixed(1)},${y(s.p_lv).toFixed(1)}`).join('');
  const now = beat[beat.length - 1];

  const onMove = e => {
    const r = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    let best = null;
    let bd = Infinity;
    for (const s of beat) {
      const d = (x(s.v_lv) - px) ** 2 + (y(s.p_lv) - py) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    setHover(bd < 400 ? best : null);
  };

  return (
    <Frame
      title="Pressure–volume loop"
      subtitle="left ventricle, latest beat"
      legend={[{ label: 'Now', color: SERIES.lv.color }, ...(normalLoop ? [{ label: 'Normal', color: '#9a948c', dashed: true }] : [])]}
    >
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Left ventricle pressure-volume loop">
        {ticks(0, pMax).map(v => (
          <g key={`p${v}`}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={GRID} />
            <text x={P.l - 5} y={y(v) + 3.5} fontSize="10" textAnchor="end" fill={MUTED}>{v}</text>
          </g>
        ))}
        {ticks(vMin, vMax).map(v => (
          <text key={`v${v}`} x={x(v)} y={H - P.b + 13} fontSize="10" textAnchor="middle" fill={MUTED}>{v}</text>
        ))}
        <text x={(P.l + W - P.r) / 2} y={H - 3} fontSize="10" textAnchor="middle" fill={MUTED}>volume (mL)</text>
        <text x={10} y={P.t + 4} fontSize="10" fill={MUTED} transform={`rotate(-90 10 ${P.t + 4})`} textAnchor="end">mmHg</text>
        {normalLoop && <path d={path(normalLoop)} fill="none" stroke="#9a948c" strokeWidth="1.5" strokeDasharray="4 3" />}
        <path d={path(beat)} fill="none" stroke={SERIES.lv.color} strokeWidth="2" strokeLinejoin="round" />
        <circle cx={x(now.v_lv)} cy={y(now.p_lv)} r="4.5" fill={SERIES.lv.color} stroke="#fff" strokeWidth="2" />
        {hover && <circle cx={x(hover.v_lv)} cy={y(hover.p_lv)} r="5" fill="none" stroke={INK} strokeWidth="1.5" />}
      </svg>
      <div style={{ fontSize: 12, color: hover ? INK : MUTED, minHeight: 16 }}>
        {hover ? `${hover.v_lv.toFixed(1)} mL, ${hover.p_lv.toFixed(1)} mmHg` : 'Each beat traces one loop: filling (bottom), contraction (right), ejection (top), relaxation (left).'}
      </div>
    </Frame>
  );
}
