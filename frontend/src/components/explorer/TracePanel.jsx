import { useEffect, useRef } from 'react';

// A live trace drawn over the scene: values against time, drawn up to a moving cursor.
// Generic: a place describes it (returned in `built.panel`) and the page renders it.
//   { kind: 'trace', id, title, xLabel, yLabel, xRange: [a, b], yRange: [a, b], yTicks?, xTicks?,
//     series: [{ label, color, x: ArrayLike, y: ArrayLike }], note?, cursorAt(timelineT) -> x }
// The cursor value is read from the engine (api.getPanels()) every animation frame, so the trace
// follows the timeline exactly, including when it is paused or scrubbed.
const W = 300;

export default function TracePanel({ api, desc }) {
  const H = desc.height || 132;
  const ref = useRef(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const pad = { l: 42, r: 8, t: 8, b: 30 };
    const [x0, x1] = desc.xRange, [y0, y1] = desc.yRange;
    const X = v => pad.l + (v - x0) / (x1 - x0) * (W - pad.l - pad.r);
    const Y = v => H - pad.b - (v - y0) / (y1 - y0) * (H - pad.t - pad.b);
    const css = getComputedStyle(cv);
    const font = css.getPropertyValue('--font-body') || 'sans-serif';
    let raf = 0, last = null;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const p = api.getPanels().find(q => q.id === desc.id);
      if (!p) return;
      const c = p.cursor;
      if (last === c) return;
      last = c;
      g.clearRect(0, 0, W, H);
      // grid and axes
      g.lineWidth = 1; g.font = `10px ${font}`; g.fillStyle = '#6b6b6b'; g.textAlign = 'right'; g.textBaseline = 'middle';
      for (const v of desc.yTicks) {
        g.strokeStyle = v === 0 && y0 < 0 ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.08)';
        g.beginPath(); g.moveTo(pad.l, Y(v)); g.lineTo(W - pad.r, Y(v)); g.stroke();
        g.fillText(String(v), pad.l - 5, Y(v));
      }
      g.textAlign = 'center'; g.textBaseline = 'top';
      for (const v of desc.xTicks) {
        g.strokeStyle = 'rgba(0,0,0,0.08)';
        g.beginPath(); g.moveTo(X(v), pad.t); g.lineTo(X(v), H - pad.b); g.stroke();
        g.fillText(String(v), X(v), H - pad.b + 4);
      }
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.beginPath(); g.moveTo(pad.l, pad.t); g.lineTo(pad.l, H - pad.b); g.lineTo(W - pad.r, H - pad.b); g.stroke();
      g.fillStyle = '#444'; g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillText(desc.xLabel, pad.l + (W - pad.l - pad.r) / 2, H - 1);
      g.save(); g.translate(10, pad.t + (H - pad.t - pad.b) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillText(desc.yLabel, 0, 0); g.restore();
      // series, up to the cursor
      for (const s of desc.series) {
        g.strokeStyle = s.color; g.lineWidth = 2; g.lineJoin = 'round';
        g.beginPath();
        let started = false, lastY = 0;
        for (let i = 0; i < s.x.length; i++) {
          if (s.x[i] > c) { // the partial segment up to the cursor
            if (started && i > 0) { const u = (c - s.x[i - 1]) / (s.x[i] - s.x[i - 1]); lastY = s.y[i - 1] + u * (s.y[i] - s.y[i - 1]); g.lineTo(X(c), Y(lastY)); }
            break;
          }
          lastY = s.y[i];
          if (!started) { g.moveTo(X(s.x[i]), Y(s.y[i])); started = true; } else g.lineTo(X(s.x[i]), Y(s.y[i]));
        }
        g.stroke();
        if (started) { g.fillStyle = s.color; g.beginPath(); g.arc(X(Math.min(c, x1)), Y(lastY), 3.2, 0, Math.PI * 2); g.fill(); }
      }
      // cursor
      g.strokeStyle = 'rgba(192,98,47,0.75)'; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(X(Math.min(c, x1)), pad.t); g.lineTo(X(Math.min(c, x1)), H - pad.b); g.stroke(); g.setLineDash([]);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [api, desc.id]); // eslint-disable-line react-hooks/exhaustive-deps -- the description for an id never changes

  return (
    <div className="bx-card bx-trace" role="img" aria-label={`${desc.title}: ${desc.yLabel} against ${desc.xLabel}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', padding: '4px 10px 0', fontSize: '0.74rem', fontWeight: 600 }}>
        <span style={{ flexBasis: '100%' }}>{desc.title}</span>
        {desc.series.map(s => <span key={s.label} style={{ color: s.color, whiteSpace: 'nowrap' }}>&#9632; {s.label}</span>)}
      </div>
      <canvas ref={ref} style={{ width: W, height: H, display: 'block' }} />
    </div>
  );
}
