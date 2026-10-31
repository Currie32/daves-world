import { useEffect, useRef } from 'react';
import { RAMPS } from '../../lib/body/ramps';
import { CLOSEUPS, relativeOpening, jetSpeed, poiseuilleRadiusRatio } from '../../lib/body/closeups';

// Healthy vs now, close up: valves seen from above and vessels in section,
// animated from the model each frame. Sizes follow lib/body/closeups.js.

const MUTED = '#6b6b6b';

function mix(ramp, p) {
  const k = Math.min(1, Math.max(0, (p - ramp.lo) / (ramp.hi - ramp.lo)));
  const a = parseInt(ramp.from.slice(1), 16);
  const b = parseInt(ramp.to.slice(1), 16);
  const ch = s => Math.round(((a >> s) & 255) + k * (((b >> s) & 255) - ((a >> s) & 255)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const W = 170;
const H = 120;

const VX = 62; // valve centre x
const GAUGE = { x: 132, top: 24, bottom: 100, max: 6 }; // jet speed gauge, m/s

function ValvePanel({ cfg, label }) {
  const leafletLines = cfg.leaflets === 3 ? [90, 210, 330] : [0, 180];
  const gy = v => GAUGE.bottom - (v / GAUGE.max) * (GAUGE.bottom - GAUGE.top);
  return (
    <g>
      <text x={W / 2} y={12} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1a1a1a">{label}</text>
      <circle cx={VX} cy={62} r={40} fill="#e8c9bf" stroke="#b56a5c" strokeWidth="5" />
      {leafletLines.map(a => (
        <line key={a} x1={VX} y1={62} x2={VX + 38 * Math.cos((a * Math.PI) / 180)} y2={62 - 38 * Math.sin((a * Math.PI) / 180)} stroke="#b9978c" strokeWidth="1.5" />
      ))}
      <circle data-role="orifice" cx={VX} cy={62} r={0} fill="#7d1f1a" />
      <circle data-role="fullopen" cx={VX} cy={62} r={0} fill="none" stroke="#1a1a1a" strokeOpacity="0.55" strokeDasharray="3 2" />
      <rect x={GAUGE.x} y={GAUGE.top} width={12} height={GAUGE.bottom - GAUGE.top} rx={3} fill="#f1ece5" />
      <rect data-role="jet" x={GAUGE.x} y={GAUGE.bottom} width={12} height={0} rx={3} fill="#2f6db5" />
      {cfg.threshold && (
        <g>
          <line x1={GAUGE.x - 3} x2={GAUGE.x + 15} y1={gy(cfg.threshold.value)} y2={gy(cfg.threshold.value)} stroke="#9a6700" strokeDasharray="2 2" />
          <text x={GAUGE.x + 17} y={gy(cfg.threshold.value) + 3} fontSize="8" fill="#9a6700">{cfg.threshold.value}</text>
        </g>
      )}
      <text x={GAUGE.x + 6} y={GAUGE.top - 3} textAnchor="middle" fontSize="8" fill={MUTED}>m/s</text>
      <text data-role="value" x={W / 2} y={H - 4} textAnchor="middle" fontSize="11" fill={MUTED} />
    </g>
  );
}

function VesselPanel({ cfg, label }) {
  const n = cfg.count;
  return (
    <g>
      <text x={W / 2} y={12} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1a1a1a">{label}</text>
      {Array.from({ length: n }, (_, i) => {
        const cy = n === 1 ? 62 : 32 + i * 30;
        return (
          <g key={i} data-role="tube" data-cy={cy}>
            <rect data-role="wall" x={8} width={W - 16} rx={6} fill="#e3d6cc" stroke="#c9b6a8" />
            <rect data-role="lumen" x={12} width={W - 24} rx={4} fill="#c0622f" />
            {Array.from({ length: 7 }, (_, j) => <circle key={j} data-role="dot" r={2.4} fill="#1a1a1a" fillOpacity="0.6" />)}
          </g>
        );
      })}
      <text data-role="value" x={W / 2} y={H - 4} textAnchor="middle" fontSize="11" fill={MUTED} />
    </g>
  );
}

/**
 * One structure, healthy beside now.
 * props: id (CLOSEUPS key), getNow, getHealthy (per-frame samples),
 * stats: { now, healthy } from beatStats, values: current control values.
 */
export function CloseUp({ id, getNow, getHealthy, stats, values, compact = false }) {
  const cfg = CLOSEUPS[id];
  const svg = useRef(null);
  const live = useRef({ stats, values });
  useEffect(() => { live.current = { stats, values }; }, [stats, values]);

  useEffect(() => {
    let raf;
    let last = performance.now();
    const offsets = [Array(21).fill(0).map((_, i) => (i * 37) % 100), Array(21).fill(0).map((_, i) => (i * 53) % 100)];
    const frame = now => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const root = svg.current;
      const { stats: st, values: vals } = live.current;
      if (root && st?.now && st?.healthy) {
        const panels = root.querySelectorAll('[data-panel]');
        panels.forEach((panel, p) => {
          const s = p === 0 ? getHealthy() : getNow();
          const b = p === 0 ? st.healthy : st.now;
          if (!s) return;
          const valueEl = panel.querySelector('[data-role=value]');
          if (cfg.kind === 'valve') {
            const rel = p === 0 ? 1 : relativeOpening(b[cfg.stat], st.healthy[cfg.stat]);
            const q = Math.max(0, s[cfg.flow]);
            const open = Math.min(1, q / (0.15 * (b[cfg.stat].peakFlow || 1)));
            const relOk = Number.isFinite(rel) ? rel : 1;
            const r = 30 * Math.sqrt(Math.max(0, relOk * open));
            panel.querySelector('[data-role=orifice]').setAttribute('r', r.toFixed(2));
            panel.querySelector('[data-role=fullopen]').setAttribute('r', (30 * Math.sqrt(relOk)).toFixed(2));
            const vNow = q > 0.5 ? jetSpeed(s[cfg.drop[0]] - s[cfg.drop[1]]) : 0;
            const hJet = (Math.min(vNow, GAUGE.max) / GAUGE.max) * (GAUGE.bottom - GAUGE.top);
            const jet = panel.querySelector('[data-role=jet]');
            jet.setAttribute('y', (GAUGE.bottom - hJet).toFixed(1));
            jet.setAttribute('height', hJet.toFixed(1));
            const v = jetSpeed(b[cfg.stat].peakGrad);
            valueEl.textContent = `opens ${Number.isFinite(rel) ? (rel * 100).toFixed(0) : '–'}% · peak jet ${v.toFixed(1)} m/s`;
            valueEl.setAttribute('fill', cfg.threshold && v >= cfg.threshold.value ? '#9a3b1c' : MUTED);
          } else {
            const ratio = cfg.control && p === 1 ? poiseuilleRadiusRatio(vals[cfg.control] ?? 1) : 1;
            const base = cfg.count === 1 ? 26 : 13;
            const lumenH = base * ratio;
            const color = mix(RAMPS[cfg.ramp], s[cfg.pressure]);
            // every path carries the cardiac output on average: scale by healthy mean flow
            const meanFlow = st.healthy.q_sys;
            // dot speed ∝ velocity = flow / area (area ∝ r²)
            const speed = 22 * (Math.max(0, s[cfg.flow]) / (meanFlow || 1)) / (ratio * ratio);
            panel.querySelectorAll('[data-role=tube]').forEach((tube, ti) => {
              const cy = Number(tube.dataset.cy);
              const wall = tube.querySelector('[data-role=wall]');
              const lumen = tube.querySelector('[data-role=lumen]');
              wall.setAttribute('y', (cy - lumenH / 2 - 4).toFixed(2));
              wall.setAttribute('height', (lumenH + 8).toFixed(2));
              lumen.setAttribute('fill', color);
              lumen.setAttribute('y', (cy - lumenH / 2).toFixed(2));
              lumen.setAttribute('height', lumenH.toFixed(2));
              tube.querySelectorAll('[data-role=dot]').forEach((dot, di) => {
                const k = ti * 7 + di;
                offsets[p][k] = (offsets[p][k] + speed * dt) % 100;
                dot.setAttribute('cx', (14 + (offsets[p][k] / 100) * (W - 28)).toFixed(1));
                dot.setAttribute('cy', (cy + ((di % 3) - 1) * lumenH * 0.25).toFixed(1));
              });
            });
            const pressure = s[cfg.pressure];
            valueEl.textContent = `${pressure.toFixed(0)} mmHg${cfg.control ? ` · radius ${(ratio * 100).toFixed(0)}%` : ''}`;
          }
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [cfg, getNow, getHealthy]);

  const Panel = cfg.kind === 'valve' ? ValvePanel : VesselPanel;
  return (
    <figure style={{ margin: 0, border: '1px solid var(--color-border)', borderRadius: 10, background: 'var(--color-surface)', padding: '0.45rem 0.55rem' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{cfg.title}</div>
      <svg ref={svg} viewBox={`0 0 ${2 * W + 10} ${H}`} style={{ width: '100%', display: 'block' }} role="img" aria-label={`${cfg.title}: healthy compared with now`}>
        <g data-panel="healthy"><Panel cfg={cfg} label="Healthy" /></g>
        <line x1={W + 5} x2={W + 5} y1={6} y2={H - 6} stroke="var(--color-border)" />
        <g data-panel="now" transform={`translate(${W + 10},0)`}><Panel cfg={cfg} label="Now" /></g>
      </svg>
      {!compact && <figcaption style={{ fontSize: 11, color: MUTED, lineHeight: 1.35 }}>{cfg.caption}</figcaption>}
    </figure>
  );
}

export default function CloseUps({ ids, ...rest }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
      {ids.map(id => <CloseUp key={id} id={id} {...rest} />)}
    </div>
  );
}
