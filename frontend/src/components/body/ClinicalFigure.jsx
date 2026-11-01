import STARLING from '../../data/body/starling.json';

// The chart a clinician would look at for a step, healthy (dashed grey)
// behind the current state (solid). One beat, aligned on the start of
// contraction. Colours follow the page's validated chart palette.

import { FIGURES, FIGURE_COLORS as C } from '../../lib/body/figures';
import { wallStress } from '../../lib/body/tissue';
const W = 360;
const H = 200;
const P = { l: 36, r: 10, t: 10, b: 26 };

// time within the beat, optionally measured from `shift` (s) instead of the start of contraction
const phaseOf = (t, period, shift = 0) => ((((t - shift) % period) + period) % period);
const byPhase = (beat, period, shift = 0) => beat.map(s => ({ ...s, ph: phaseOf(s.t, period, shift) })).sort((a, b) => a.ph - b.ph);

function ticks(lo, hi, n = 4) {
  const span = hi - lo;
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100].find(s => span / s <= n) || 200;
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) out.push(+(k * step).toFixed(2));
  return out;
}

function Axes({ x, y, xt, yt, xl, yl }) {
  return (
    <g fontSize="9.5" fill={C.muted}>
      {yt.map(v => (
        <g key={`y${v}`}>
          <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={C.grid} />
          <text x={P.l - 4} y={y(v) + 3} textAnchor="end">{v}</text>
        </g>
      ))}
      {xt.map(v => <text key={`x${v}`} x={x(v)} y={H - P.b + 12} textAnchor="middle">{v}</text>)}
      <text x={(P.l + W - P.r) / 2} y={H - 2} textAnchor="middle">{xl}</text>
      <text x={10} y={(P.t + H - P.b) / 2} textAnchor="middle" transform={`rotate(-90 10 ${(P.t + H - P.b) / 2})`}>{yl}</text>
    </g>
  );
}

const path = (pts, x, y) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');

function Legend({ items }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', fontSize: 11.5, color: C.muted, marginTop: 2 }}>
      {items.map(it => (
        <span key={it.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {it.fill
            ? <span style={{ width: 12, height: 10, background: it.fill, display: 'inline-block' }} />
            : <span style={{ width: 16, height: 0, borderTop: `2px ${it.dashed ? 'dashed' : 'solid'} ${it.color}`, display: 'inline-block' }} />}
          {it.label}
        </span>
      ))}
    </div>
  );
}

// Pressure tracings over one beat: series [{key, color, label}], optional
// shading between two keys while a valve flows.
function Tracing({ healthy, now, period, series, shade, yMax, yMin = 0, lines = [], window: win = null, shift = 0, xLabel = 'time in the beat (s)' }) {
  // optional time window [t0, t1] within the beat (e.g. only while filling)
  const inWin = s => !win || (s.ph >= win[0] && s.ph <= win[1]);
  const h = byPhase(healthy, period, shift).filter(inWin);
  const n = byPhase(now, period, shift).filter(inWin);
  const x0 = win ? win[0] : 0;
  const x1 = win ? win[1] : period;
  const top = yMax ?? Math.max(...[...h, ...n].flatMap(s => series.map(se => s[se.key]))) * 1.08;
  const x = v => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r);
  const y = v => P.t + (1 - (Math.min(top, Math.max(yMin, v)) - yMin) / (top - yMin)) * (H - P.t - P.b);
  let shadePath = '';
  if (shade) {
    const seg = n.filter(s => s[shade.flow] > 0 && s[shade.hi] > s[shade.lo]);
    if (seg.length > 2) shadePath = `${path(seg.map(s => [s.ph, s[shade.hi]]), x, y)}${seg.slice().reverse().map(s => `L${x(s.ph).toFixed(1)},${y(s[shade.lo]).toFixed(1)}`).join('')}Z`;
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Pressure tracing, healthy and now">
      <Axes x={x} y={y} xt={ticks(x0, x1, 4).map(v => +v.toFixed(2))} yt={ticks(yMin, top)} xl={xLabel} yl="mmHg" />
      {lines.map(l => (
        <g key={l.value}>
          <line x1={P.l} x2={W - P.r} y1={y(l.value)} y2={y(l.value)} stroke={C.threshold} strokeDasharray="3 3" />
          <text x={W - P.r - 2} y={y(l.value) - 3} fontSize="9" textAnchor="end" fill={C.threshold}>{l.label}</text>
        </g>
      ))}
      {shadePath && <path d={shadePath} fill={C.shade} />}
      {series.map(se => <path key={`h${se.key}`} d={path(h.map(s => [s.ph, s[se.key]]), x, y)} fill="none" stroke={C.healthy} strokeWidth="1.5" strokeDasharray="4 3" />)}
      {series.map(se => <path key={`n${se.key}`} d={path(n.map(s => [s.ph, s[se.key]]), x, y)} fill="none" stroke={se.color} strokeWidth="2" />)}
    </svg>
  );
}

function PVLoopFigure({ healthy, now }) {
  const all = [...healthy, ...now];
  const vMin = Math.floor(Math.min(...all.map(s => s.v_lv)) / 10) * 10 - 5;
  const vMax = Math.ceil(Math.max(...all.map(s => s.v_lv)) / 10) * 10 + 5;
  const pMax = Math.max(...all.map(s => s.p_lv)) * 1.08;
  const x = v => P.l + ((v - vMin) / (vMax - vMin)) * (W - P.l - P.r);
  const y = v => P.t + (1 - v / pMax) * (H - P.t - P.b);
  const loop = beat => `${path(beat.map(s => [s.v_lv, s.p_lv]), x, y)}Z`;
  const ed = beat => Math.max(...beat.map(s => s.v_lv));
  const es = beat => Math.min(...beat.map(s => s.v_lv));
  const bracket = (beat, color, dy) => (
    <g stroke={color} fill={color} fontSize="9">
      <line x1={x(es(beat))} x2={x(ed(beat))} y1={P.t + dy} y2={P.t + dy} strokeWidth="1.5" />
      <line x1={x(es(beat))} x2={x(es(beat))} y1={P.t + dy - 3} y2={P.t + dy + 3} />
      <line x1={x(ed(beat))} x2={x(ed(beat))} y1={P.t + dy - 3} y2={P.t + dy + 3} />
    </g>
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Pressure–volume loop, healthy and now">
      <Axes x={x} y={y} xt={ticks(vMin, vMax, 5)} yt={ticks(0, pMax)} xl="left ventricle volume (mL)" yl="mmHg" />
      <path d={loop(healthy)} fill="none" stroke={C.healthy} strokeWidth="1.5" strokeDasharray="4 3" />
      <path d={loop(now)} fill="rgba(47,109,181,0.08)" stroke={C.lv} strokeWidth="2" />
      {bracket(healthy, C.healthy, 4)}
      {bracket(now, C.lv, 12)}
    </svg>
  );
}

function StarlingFigure({ curveKey, healthyPt, nowPt }) {
  const hc = STARLING.curves.healthy;
  const cc = STARLING.curves[curveKey] || null;
  const pts = [...hc, ...(cc || []), healthyPt, nowPt].filter(Boolean);
  const eMin = Math.floor(Math.min(...pts.map(p => p.edv)) / 10) * 10 - 5;
  const eMax = Math.ceil(Math.max(...pts.map(p => p.edv)) / 10) * 10 + 5;
  const sMin = Math.floor(Math.min(...pts.map(p => p.sv)) / 10) * 10 - 5;
  const sMax = Math.ceil(Math.max(...pts.map(p => p.sv)) / 10) * 10 + 5;
  const x = v => P.l + ((v - eMin) / (eMax - eMin)) * (W - P.l - P.r);
  const y = v => P.t + (1 - (v - sMin) / (sMax - sMin)) * (H - P.t - P.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Frank–Starling curves, healthy and now">
      <Axes x={x} y={y} xt={ticks(eMin, eMax, 5)} yt={ticks(sMin, sMax)} xl="filling: end-diastolic volume (mL)" yl="stroke vol. (mL)" />
      <path d={path(hc.map(p => [p.edv, p.sv]), x, y)} fill="none" stroke={C.healthy} strokeWidth="1.5" strokeDasharray="4 3" />
      {cc && <path d={path(cc.map(p => [p.edv, p.sv]), x, y)} fill="none" stroke={C.lv} strokeWidth="2" />}
      {healthyPt && <circle cx={x(healthyPt.edv)} cy={y(healthyPt.sv)} r="5" fill="#fff" stroke={C.healthy} strokeWidth="2" />}
      {nowPt && <circle cx={x(nowPt.edv)} cy={y(nowPt.sv)} r="5.5" fill={C.lv} stroke="#fff" strokeWidth="2" />}
    </svg>
  );
}

// Two small panels side by side, each with its own axis from 0 (the end-of-
// filling stress is ~30× smaller than the peak): wall stress in kPa,
// healthy beside now.
function WallStressFigure({ healthyBeat, nowBeat }) {
  const h = wallStress(healthyBeat);
  const n = wallStress(nowBeat);
  const panels = [['Peak contraction', h.systolic, n.systolic], ['End of filling', h.diastolic, n.diastolic]];
  const top0 = 22; // room for panel titles
  const left = 36;
  const mid = 32; // gap between panels, holding the right panel's axis labels
  const pw = (W - left - P.r - mid) / 2;
  const base = H - P.b + 4;
  const gap = 2;
  const bw = Math.min(40, pw * 0.3);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Wall stress at peak contraction and at the end of filling, healthy and now">
      {panels.map(([name, hv, nv], i) => {
        const x0 = left + i * (pw + mid);
        const x1 = x0 + pw;
        const top = Math.max(hv, nv) * 1.18;
        const y = v => base - (v / top) * (base - top0);
        const cx = (x0 + x1) / 2;
        // rounded top (4 px), square bottom on the baseline
        const bar = (x, v, fill) => {
          const t = y(v);
          const r = Math.min(4, bw / 2, base - t);
          return <path d={`M${x},${base}V${t + r}Q${x},${t} ${x + r},${t}H${x + bw - r}Q${x + bw},${t} ${x + bw},${t + r}V${base}Z`} fill={fill} />;
        };
        const xh = cx - gap / 2 - bw;
        const xn = cx + gap / 2;
        return (
          <g key={name}>
            <text x={(x0 + x1) / 2} y={12} fontSize="10.5" fontWeight="600" fill={C.muted} textAnchor="middle">{name}</text>
            <g fontSize="9.5" fill={C.muted}>
              {ticks(0, top, 3).map(v => (
                <g key={v}>
                  <line x1={x0} x2={x1} y1={y(v)} y2={y(v)} stroke={C.grid} />
                  <text x={x0 - 4} y={y(v) + 3} textAnchor="end">{v}</text>
                </g>
              ))}
              <text x={(x0 + x1) / 2} y={H - 4} textAnchor="middle">kPa</text>
            </g>
            {bar(xh, hv, C.healthy)}
            {bar(xn, nv, C.lv)}
            <g fontSize="10" fill={C.muted} textAnchor="middle">
              <text x={xh + bw / 2} y={y(hv) - 4}>{hv.toFixed(1)}</text>
              <text x={xn + bw / 2} y={y(nv) - 4} fontWeight="600">{nv.toFixed(1)}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

// Pressure at three stations, healthy beside now: the aorta (band from
// diastolic to systolic, dot at the mean), the small arteries and capillaries
// (the drop from the aortic mean to the vein pressure) and the veins.
function PressurePathFigure({ healthy, now }) {
  if (!healthy || !now) return null;
  const top = Math.max(healthy.sys, now.sys) * 1.12;
  const xs = [P.l + 50, (P.l + W - P.r) / 2 + 10, W - P.r - 40];
  const y = v => P.t + (1 - v / top) * (H - P.t - P.b);
  const hw = 5; // half-width of a station's flat mark
  const series = [
    { n: healthy, color: C.healthy, dashed: true, dx: -9, label: 'healthy', labelDy: 14 },
    { n: now, color: C.art, dashed: false, dx: 9, label: 'now', labelDy: -8 },
  ];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Pressure in the aorta, across the small arteries and in the veins, healthy and now">
      <Axes x={() => 0} y={y} xt={[]} yt={ticks(0, top)} xl="" yl="mmHg" />
      {['Aorta', 'Small arteries & capillaries', 'Veins'].map((name, i) => (
        <text key={name} x={xs[i]} y={H - 8} fontSize="9.5" fill={C.muted} textAnchor="middle">{name}</text>
      ))}
      {series.map(({ n, color, dashed, dx, label, labelDy }) => {
        const dash = dashed ? '4 3' : undefined;
        const xa = xs[0] + dx;
        const xv = xs[2] + dx;
        const drop = n.map - n.pVc;
        const ymid = (y(n.map) + y(n.pVc)) / 2;
        return (
          <g key={label}>
            {/* systolic–diastolic band in the aorta, dot at the mean */}
            <rect x={xa - hw} y={y(n.sys)} width={2 * hw} height={Math.max(1, y(n.dia) - y(n.sys))} fill={color} fillOpacity={dashed ? 0.18 : 0.3} stroke={color} strokeWidth="1.2" strokeDasharray={dash} />
            <circle cx={xa} cy={y(n.map)} r="3.5" fill={dashed ? '#fff' : color} stroke={color} strokeWidth="1.5" />
            {/* the drop: from the aortic mean, across the small arteries, to the veins */}
            <path d={`M${xa + hw},${y(n.map)}L${xv - 4},${y(n.pVc)}`} fill="none" stroke={color} strokeWidth={dashed ? 1.5 : 2} strokeDasharray={dash} />
            <circle cx={xv} cy={y(n.pVc)} r="3.5" fill={dashed ? '#fff' : color} stroke={color} strokeWidth="1.5" />
            <text x={(xa + xv) / 2 + (dashed ? 22 : -22)} y={ymid + labelDy} fontSize="10" fontWeight={dashed ? 400 : 600} fill={dashed ? C.muted : '#9a3b1c'} textAnchor="middle">
              {label} drop {drop.toFixed(0)} mmHg
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * props: type (FIGURES key), healthyBeat, nowBeat (samples of one beat),
 * period (s), healthy / now (beatNumbers), curveKey ('<condition>:<level>'
 * or null for a healthy heart).
 */
export default function ClinicalFigure({ type, healthyBeat, nowBeat, period, healthy, now, curveKey }) {
  const f = FIGURES[type];
  if (!f || !healthyBeat?.length || !nowBeat?.length) return null;
  let body = null;
  if (type === 'bp-wave') {
    body = <Tracing healthy={healthyBeat} now={nowBeat} period={period} series={[{ key: 'p_ao', color: C.art }]} yMin={40} lines={[{ value: 140, label: '140' }, { value: 90, label: '90' }]} />;
  } else if (type === 'aortic-tracing') {
    body = <Tracing healthy={healthyBeat} now={nowBeat} period={period} series={[{ key: 'p_lv', color: C.lv }, { key: 'p_ao', color: C.art }]} shade={{ hi: 'p_lv', lo: 'p_ao', flow: 'q_av' }} />;
  } else if (type === 'mitral-tracing') {
    // only the filling period: time measured from when the mitral valve
    // opens (filling can run past the start of the next contraction)
    const open = [...healthyBeat, ...nowBeat].filter(s => s.q_mt > 0).map(s => phaseOf(s.t, period)).sort((a, b) => a - b);
    let gapEnd = open[0];
    let gap = open[0] + period - open[open.length - 1];
    for (let i = 1; i < open.length; i++) if (open[i] - open[i - 1] > gap) { gap = open[i] - open[i - 1]; gapEnd = open[i]; }
    const shift = gapEnd - 0.04;
    const win = [0, Math.min(period, period - gap + 0.08)];
    const filling = [...healthyBeat, ...nowBeat].filter(s => phaseOf(s.t, period, shift) <= win[1]);
    const top = Math.max(...filling.map(s => Math.max(s.p_pu, s.p_lv))) * 1.15;
    body = <Tracing healthy={healthyBeat} now={nowBeat} period={period} series={[{ key: 'p_pu', color: C.atrium }, { key: 'p_lv', color: C.lv }]} shade={{ hi: 'p_pu', lo: 'p_lv', flow: 'q_mt' }} yMax={top} window={win} shift={shift} xLabel="time since the mitral valve opened (s)" />;
  } else if (type === 'right-tracing') {
    body = <Tracing healthy={healthyBeat} now={nowBeat} period={period} series={[{ key: 'p_rv', color: C.lv }, { key: 'p_pa', color: C.art }]} lines={[{ value: 20, label: 'mean >20 = PH' }]} />;
  } else if (type === 'pv-loop') {
    body = <PVLoopFigure healthy={healthyBeat} now={nowBeat} />;
  } else if (type === 'wall-stress') {
    body = <WallStressFigure healthyBeat={healthyBeat} nowBeat={nowBeat} />;
  } else if (type === 'pressure-path') {
    body = <PressurePathFigure healthy={healthy} now={now} />;
  } else if (type === 'starling') {
    body = <StarlingFigure curveKey={curveKey} healthyPt={healthy && { edv: healthy.edv, sv: healthy.sv }} nowPt={now && { edv: now.edv, sv: now.sv }} />;
  }
  return (
    <figure style={{ margin: '12px 0 0', padding: '0.5rem 0.6rem', border: '1px solid var(--color-border)', borderRadius: 10, background: 'var(--color-surface)' }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{f.title}</div>
      {body}
      <Legend items={f.legend} />
      <figcaption style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.45, marginTop: 4 }}>{f.caption}</figcaption>
    </figure>
  );
}
