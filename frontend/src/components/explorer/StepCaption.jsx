import StepLinks from './StepLinks';
import HowButton from './HowButton';

// The current timeline step, written over the scene so you can follow along without looking away.
export default function StepCaption({ timeline, layer, stopAtSteps, onGoTo, onStepLink, onHow }) {
  const s = timeline.steps[timeline.stepIndex];
  if (!s) return null;
  return (
    <div className={`bx-card bx-caption${s.prev || s.next ? ' hasLinks' : ''}`} aria-live="polite">
      <b>{timeline.stepIndex + 1} · {s.title}</b>{s.text}
      {layer !== 'healthy' && s.ad && <div style={{ color: '#8a2b1e', marginTop: 4 }}><b style={{ color: '#8a2b1e' }}>Alzheimer&rsquo;s:</b>{s.ad}</div>}
      {s.goTo && onGoTo && (
        <div style={{ marginTop: 4 }}><button type="button" className="bx-link" style={{ fontWeight: 600 }} onClick={() => onGoTo(s.goTo)}>{s.goToLabel || <>Zoom in to see how &rsaquo;</>}</button></div>
      )}
      {/* always laid out, only shown when paused, so the caption (and the 3D view above it) never changes height */}
      {stopAtSteps && <div style={{ marginTop: 4, fontSize: '0.78rem', color: 'var(--color-text-muted)', visibility: timeline.playing ? 'hidden' : 'visible' }}>Press ▶ or Space for the next step</div>}
      {onStepLink && <StepLinks step={s} onGo={onStepLink} middle={onHow ? <HowButton step={s} onOpen={onHow} /> : null} />}
    </div>
  );
}
