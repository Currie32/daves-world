import { useMemo, useRef, useState } from 'react';
import CONDITIONS, { HEALTHY, TREND_KEYS } from '../../lib/body/conditions';
import SOURCES, { sourceHref } from '../../lib/body/sources';
import LessonText from './LessonText';
import CloseUps from './CloseUps';

// Diseases centre stage: pick a condition and a severity, watch the body move
// from healthy to diseased, and compare healthy with now, number by number
// and over time.

const NOW = '#2f6db5';
const HEALTHY_INK = '#9a948c';
const THRESHOLD = '#9a6700';
const MUTED = '#6b6b6b';
const GRID = '#ece6de';
const WINDOW_S = 150; // simulated seconds shown in the trend charts

const chip = active => ({
  border: `1px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
  background: active ? 'var(--color-accent)' : 'var(--color-surface)',
  color: active ? '#fff' : 'var(--color-text)',
  borderRadius: 999,
  padding: '0.32rem 0.8rem',
  fontSize: 13.5,
  cursor: 'pointer',
  fontFamily: 'inherit',
});

const fmt = (key, v) => (Number.isFinite(v) ? v.toFixed(TREND_KEYS[key].digits) : '–');
const show = (key, n) => {
  if (!n) return '–';
  const t = TREND_KEYS[key];
  return t.value2 ? `${t.value(n).toFixed(0)}/${t.value2(n).toFixed(0)}` : fmt(key, t.value(n));
};

function Compare({ k, healthy, now }) {
  const t = TREND_KEYS[k];
  const h = healthy ? t.value(healthy) : NaN;
  const v = now ? t.value(now) : NaN;
  const change = (v - h) / Math.abs(h);
  const big = Math.abs(change) >= 0.05;
  const max = Math.max(h, v, ...(t.thresholds || []).map(x => x.value)) * 1.08 || 1;
  const bar = (val, color) => (
    <div style={{ height: 7, borderRadius: 4, background: '#f1ece5', overflow: 'hidden' }}>
      <div style={{ width: `${Math.max(0, Math.min(100, (val / max) * 100))}%`, height: '100%', background: color, borderRadius: 4 }} />
    </div>
  );
  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.5rem 0.65rem', background: 'var(--color-surface)' }}>
      <div style={{ fontSize: 12, color: MUTED }}>{t.label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{show(k, now)}</span>
        <span style={{ fontSize: 12, color: MUTED }}>{t.unit}</span>
        {Number.isFinite(change) && (
          <span style={{ marginLeft: 'auto', fontSize: 13, fontWeight: 600, color: big ? '#9a3b1c' : MUTED }}>
            {big ? `${change > 0 ? '▲' : '▼'} ${Math.abs(change * 100).toFixed(0)}%` : 'as healthy'}
          </span>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: '3px 6px', alignItems: 'center', fontSize: 11, color: MUTED, marginTop: 3 }}>
        <span>Healthy</span>{bar(h, HEALTHY_INK)}
        <span>Now</span>{bar(v, NOW)}
      </div>
      <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>healthy {show(k, healthy)} {t.unit}</div>
    </div>
  );
}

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

/**
 * props: sim (useSimulation result), nowNumbers (beatNumbers of the latest
 * beat), condition / level selection, onSelect(conditionId, levelIndex),
 * onDevelop(), onJump(), onRecover(), onLesson(lessonId).
 */
export default function ConditionStage({ sim, nowNumbers, closeStats, getHealthy, conditionId, levelIndex, onSelect, onDevelop, onJump, onRecover, onLesson }) {
  const cond = CONDITIONS.find(c => c.id === conditionId) || HEALTHY;
  const isHealthy = cond === HEALTHY;
  const healthy = sim.normal?.numbers;
  const ramp = sim.view.ramp;
  const numbers = useMemo(() => {
    const out = {};
    let n = 1;
    for (const line of [...(cond.mechanism || []), cond.note || '']) for (const m of line.matchAll(/\[@([^\]]+)\]/g)) if (!out[m[1]]) out[m[1]] = n++;
    return out;
  }, [cond]);
  const level = cond.levels?.[levelIndex];

  return (
    <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderLeft: '4px solid var(--color-accent)', borderRadius: 12, padding: '0.8rem 0.95rem', marginBottom: '1rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: MUTED, marginRight: 4 }}>Condition</span>
        {[HEALTHY, ...CONDITIONS].map(c => (
          <button key={c.id} onClick={() => onSelect(c.id, c.levels ? Math.min(levelIndex, c.levels.length - 1) : 0)} style={chip(c.id === cond.id)}>{c.name}</button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 0.9fr) minmax(0, 2fr)', gap: '1rem', marginTop: '0.75rem' }} className="cond-grid">
        <style>{`@media (max-width: 900px) { .cond-grid { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem' }}>{cond.name}{level ? <span style={{ color: MUTED, fontWeight: 400 }}> · {level.label}</span> : null}</h2>
          <p style={{ margin: '0.25rem 0 0.5rem', fontSize: 14, lineHeight: 1.5 }}>{cond.summary}</p>

          {!isHealthy && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 12.5, color: MUTED }}>Severity</span>
                {cond.levels.map((l, i) => (
                  <button key={l.label} onClick={() => onSelect(cond.id, i)} style={{ ...chip(i === levelIndex), padding: '0.2rem 0.65rem', fontSize: 12.5 }} title={l.graded ? `Guideline category: ${SOURCES[l.source].cite}` : 'Illustrative step (first version)'}>
                    {l.label}{l.graded ? ' ✓' : ''}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <button onClick={onDevelop} style={{ ...chip(true), borderRadius: 8 }}>▶ Watch it develop</button>
                <button onClick={onJump} style={{ ...chip(false), borderRadius: 8 }}>Jump there</button>
                <button onClick={onRecover} style={{ ...chip(false), borderRadius: 8 }}>Back to healthy</button>
              </div>
            </>
          )}
          {isHealthy && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={onRecover} style={{ ...chip(false), borderRadius: 8 }}>Return to healthy</button>
            </div>
          )}
          {ramp && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 12, color: MUTED }}>Changing… {(ramp.k * 100).toFixed(0)}%</div>
              <div style={{ height: 6, borderRadius: 3, background: '#f1ece5' }}>
                <div style={{ width: `${ramp.k * 100}%`, height: '100%', borderRadius: 3, background: 'var(--color-accent)' }} />
              </div>
            </div>
          )}

          {cond.mechanism && (
            <>
              <h3 style={{ margin: '0.8rem 0 0.3rem', fontSize: '0.95rem' }}>What goes wrong</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13.5, lineHeight: 1.45 }}>
                {cond.mechanism.map((m, i) => (
                  <div key={m} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{ flex: 'none', width: 20, height: 20, borderRadius: 10, background: 'var(--color-accent)', color: '#fff', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>{i + 1}</span>
                    <span><LessonText text={m} numbers={numbers} /></span>
                  </div>
                ))}
              </div>
            </>
          )}
          {cond.note && <p style={{ fontSize: 12, color: MUTED, margin: '0.5rem 0 0' }}><LessonText text={cond.note} numbers={numbers} /></p>}
          {Object.keys(numbers).length > 0 && (
            <ol style={{ fontSize: 11, color: MUTED, margin: '0.45rem 0 0', paddingLeft: 18 }}>
              {Object.keys(numbers).map(k => (
                <li key={k}><a href={sourceHref(SOURCES[k])} target="_blank" rel="noopener noreferrer" style={{ color: MUTED }}>{SOURCES[k].cite}</a></li>
              ))}
            </ol>
          )}
          <p style={{ fontSize: 11.5, color: MUTED, margin: '0.5rem 0 0' }}>
            <strong>First version.</strong> Each condition changes one part of the model. Steps marked ✓ land in the named guideline category; the others are illustrative. Real disease develops over months to years and the body adapts (reflexes, remodelling); this model has neither, so “develop” here is compressed into seconds.
            {cond.lesson && <> <button onClick={() => onLesson(cond.lesson)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--color-accent)', cursor: 'pointer', fontSize: 'inherit', fontFamily: 'inherit' }}>Step-by-step lesson →</button></>}
          </p>
        </div>

        <div>
          <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.95rem' }}>Look inside <span style={{ fontWeight: 400, fontSize: 12, color: MUTED }}>(live; all structures under “Valves &amp; vessels” in the 3D view)</span></h3>
          <div style={{ marginBottom: '0.8rem' }}>
            <CloseUps ids={cond.closeups} getNow={sim.getLatest} getHealthy={getHealthy} stats={closeStats} values={sim.values} />
          </div>
          <h3 style={{ margin: '0 0 0.4rem', fontSize: '0.95rem' }}>Healthy vs now</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
            {cond.watch.map(k => <Compare key={k} k={k} healthy={healthy} now={nowNumbers} />)}
          </div>
          <h3 style={{ margin: '0.8rem 0 0.4rem', fontSize: '0.95rem' }}>Over time <span style={{ fontWeight: 400, fontSize: 12, color: MUTED }}>(one point per beat; dashed grey = healthy, dotted = guideline threshold)</span></h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
            {cond.watch.map(k => <Trend key={k} k={k} trend={sim.view.trend} healthy={healthy} now={sim.view.time} />)}
          </div>
        </div>
      </div>
    </section>
  );
}
