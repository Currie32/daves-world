import { useMemo, useState } from 'react';
import LESSONS from '../../lib/body/lessons';
import SOURCES, { sourceHref } from '../../lib/body/sources';

// Renders lesson text: **bold** and [@source] → numbered citation.
function LessonText({ text, numbers }) {
  const parts = [];
  const re = /\*\*([^*]+)\*\*|\[@([^\]]+)\]/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(<strong key={i++}>{m[1]}</strong>);
    else parts.push(<sup key={i++} style={{ color: 'var(--color-accent)', fontSize: '0.72em' }}>[{m[2].split(',').map(k => numbers[k.trim()]).join(',')}]</sup>);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

const card = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 10,
  padding: '0.6rem 0.75rem',
};

export default function LearnPanel({ onAction, onStep, onFreePlay }) {
  const [lessonId, setLessonId] = useState(null);
  const [step, setStep] = useState(0);
  const lesson = LESSONS.find(l => l.id === lessonId);

  // citation numbers in order of first use within the lesson
  const numbers = useMemo(() => {
    const out = {};
    let n = 1;
    for (const s of lesson?.steps || []) for (const m of s.text.matchAll(/\[@([^\]]+)\]/g)) for (const k of m[1].split(',')) if (!out[k.trim()]) out[k.trim()] = n++;
    return out;
  }, [lesson]);

  const go = (id, k) => {
    setLessonId(id);
    setStep(k);
    const l = LESSONS.find(x => x.id === id);
    onStep(l ? l.steps[k].measures || [] : []);
  };

  if (!lesson) {
    return (
      <section>
        <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.15rem' }}>Start here</h2>
        <p style={{ margin: '0 0 0.75rem', fontSize: 13.5, lineHeight: 1.55, color: 'var(--color-text-muted)' }}>
          This is a working model of the heart and circulation. It computes, beat by beat, the pressures, volumes and flows that
          doctors measure. Pick a lesson: each one changes the model for you and points at what to watch.
        </p>
        <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-muted)', margin: '0 0 4px' }}>The basics</div>
        {LESSONS.filter(l => l.kind === 'basics').map(l => (
          <LessonCard key={l.id} lesson={l} onOpen={() => go(l.id, 0)} />
        ))}
        <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-muted)', margin: '12px 0 4px' }}>Diseases</div>
        {LESSONS.filter(l => l.kind === 'disease').map(l => (
          <LessonCard key={l.id} lesson={l} onOpen={() => go(l.id, 0)} />
        ))}
        <button onClick={onFreePlay} style={{ ...card, width: '100%', marginTop: 12, cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--font-body)', fontSize: 13.5 }}>
          <strong>Free play</strong>
          <div style={{ color: 'var(--color-text-muted)', fontSize: 12.5 }}>Every condition slider at once, no guidance.</div>
        </button>
      </section>
    );
  }

  const s = lesson.steps[step];
  const last = step === lesson.steps.length - 1;
  return (
    <section>
      <button onClick={() => go(null, 0)} style={{ background: 'none', border: 'none', color: 'var(--color-accent)', cursor: 'pointer', padding: 0, fontSize: 13, fontFamily: 'var(--font-body)' }}>
        ← All lessons
      </button>
      <h2 style={{ margin: '0.3rem 0 0.15rem', fontSize: '1.2rem' }}>{lesson.title}</h2>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 8 }}>Step {step + 1} of {lesson.steps.length}</div>
      <div style={{ display: 'flex', gap: 3, marginBottom: 10 }}>
        {lesson.steps.map((_, k) => (
          <button key={k} onClick={() => go(lesson.id, k)} aria-label={`Step ${k + 1}`}
            style={{ flex: 1, height: 5, border: 'none', borderRadius: 3, cursor: 'pointer', background: k <= step ? 'var(--color-accent)' : 'var(--color-border)' }} />
        ))}
      </div>
      <div style={{ ...card, fontSize: 14, lineHeight: 1.6 }}>
        <LessonText text={s.text} numbers={numbers} />
        {s.actions && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {s.actions.map(a => (
              <button key={a.label} onClick={() => onAction(a)}
                style={{ border: '1px solid var(--color-accent)', background: 'var(--color-accent)', color: '#fff', borderRadius: 999, padding: '0.3rem 0.8rem', fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font-body)' }}>
                ▶ {a.label}
              </button>
            ))}
          </div>
        )}
        {s.watch && <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--color-text-muted)' }}><strong>Watch:</strong> {s.watch}</div>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
        <button disabled={step === 0} onClick={() => go(lesson.id, step - 1)} style={navBtn(step === 0)}>← Back</button>
        {last
          ? <button onClick={() => go(null, 0)} style={navBtn(false, true)}>Finish</button>
          : <button onClick={() => go(lesson.id, step + 1)} style={navBtn(false, true)}>Next →</button>}
      </div>
      {Object.keys(numbers).length > 0 && (
        <ol style={{ listStyle: 'decimal', paddingLeft: '1.2rem', margin: '14px 0 0', fontSize: 11.5, color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
          {Object.entries(numbers).sort((a, b) => a[1] - b[1]).map(([k, n]) => (
            <li key={k} value={n} style={{ marginBottom: 3 }}>
              {SOURCES[k].cite} <a href={sourceHref(SOURCES[k])} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>link</a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function LessonCard({ lesson, onOpen }) {
  return (
    <button onClick={onOpen} style={{ ...card, width: '100%', marginBottom: 6, cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--font-body)', display: 'block' }}>
      <div style={{ fontSize: 13.5, fontWeight: 600 }}>{lesson.title}</div>
      <div style={{ fontSize: 12.5, color: 'var(--color-text-muted)', lineHeight: 1.45 }}>{lesson.summary}</div>
    </button>
  );
}

const navBtn = (disabled, primary) => ({
  border: `1px solid ${primary ? 'var(--color-accent)' : 'var(--color-border)'}`,
  background: primary ? 'var(--color-accent)' : 'var(--color-surface)',
  color: primary ? '#fff' : disabled ? 'var(--color-border)' : 'var(--color-text)',
  borderRadius: 999,
  padding: '0.3rem 0.9rem',
  fontSize: 13,
  cursor: disabled ? 'default' : 'pointer',
  fontFamily: 'var(--font-body)',
});
