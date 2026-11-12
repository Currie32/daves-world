import Sources from './Sources';
import StepLinks from './StepLinks';

export default function StepList({ timeline, layer, onStep, onGoTo, onStepLink }) {
  if (!timeline) return null;
  const showAd = layer !== 'healthy';
  return (
    <section className="bx-block" aria-label="Timeline steps">
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', margin: '0 0 0.4rem' }}>{timeline.title || 'Step by step'}</h3>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {timeline.steps.map((s, i) => {
          const on = i === timeline.stepIndex;
          return (
            <li key={s.id} style={{ marginBottom: 2 }}>
              <button type="button" className={`bx-step${on ? ' on' : ''}`} onClick={() => onStep(i)} aria-current={on ? 'step' : undefined}>
                <span className="bx-num">{i + 1}</span>
                <span style={{ fontWeight: 600 }}>{s.title}</span>
              </button>
              {on && (
                <div className="bx-steptext">
                  <p className="bx-dup" style={{ margin: 0 }}>{s.text}</p>
                  {showAd && s.ad && <p className="bx-dup" style={{ margin: '0.4rem 0 0', color: '#8a2b1e' }}><strong>Alzheimer&rsquo;s:</strong> {s.ad}</p>}
                  {s.goTo && onGoTo && <p style={{ margin: '0.4rem 0 0' }}><button type="button" className="bx-link" style={{ fontWeight: 600 }} onClick={() => onGoTo(s.goTo)}>{s.goToLabel || <>Zoom in to see how &rsaquo;</>}</button></p>}
                  {onStepLink && <StepLinks step={s} onGo={onStepLink} inList />}
                  <Sources sources={s.sources} ids={s.sourceIds} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
