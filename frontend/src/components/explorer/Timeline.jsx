const SPEEDS = [0.25, 0.5, 1];

export default function Timeline({ timeline, api, sheetOpen, stopAtSteps, onEnd }) {
  if (!timeline) return null;
  const { t, duration, playing, speed, steps } = timeline;
  return (
    <div className={`bx-card bx-timeline${sheetOpen ? ' sheetopen' : ''}`} role="group" aria-label="Timeline">
      <button type="button" className="bx-btn" onClick={() => api.step(-1)} aria-label="Previous step">&#9198;&#xFE0E;</button>
      <button type="button" className="bx-btn bx-play" onClick={() => api.toggle()} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
      <button type="button" className="bx-btn" onClick={() => api.step(1)} aria-label="Next step">&#9197;&#xFE0E;</button>
      <div className="bx-scrub">
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 22, pointerEvents: 'none' }}>
          {steps.map((s, i) => (
            <div key={s.id} title={s.title} style={{ position: 'absolute', left: `${(s.t0 / duration) * 100}%`, top: 4, bottom: 4, width: 2, background: i === 0 ? 'transparent' : 'var(--color-border)' }} />
          ))}
        </div>
        <input type="range" min={0} max={duration} step={0.01} value={t} aria-label="Time in the cycle"
          onPointerDown={() => api.pause()} onChange={e => api.setTime(parseFloat(e.target.value))} />
      </div>
      <button type="button" className={`bx-seg${stopAtSteps ? ' on' : ''}`} aria-pressed={!!stopAtSteps} onClick={() => api.setStopAtSteps(!stopAtSteps)}
        title="Pause at the end of each step until you press play">Pause each step</button>
      <div className="bx-speeds" role="group" aria-label="Speed">
        {SPEEDS.map(s => (
          <button key={s} type="button" className={`bx-seg${speed === s ? ' on' : ''}`} aria-pressed={speed === s} onClick={() => api.setSpeed(s)}>{s}&times;</button>
        ))}
      </div>
      {onEnd && <button type="button" className="bx-seg" onClick={onEnd} title="Back to free exploring (Esc)">End tour</button>}
    </div>
  );
}
