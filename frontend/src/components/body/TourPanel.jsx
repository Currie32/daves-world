import { useMemo } from 'react';
import { TREND_KEYS, VIEWS } from '../../lib/body/conditions';
import SOURCES, { sourceHref } from '../../lib/body/sources';
import LessonText from './LessonText';
import ClinicalFigure from './ClinicalFigure';
import { ladderFor, stepLevel } from '../../lib/body/ladder';
import { TREATMENTS, TRIAL_AVERAGE } from '../../lib/body/treatments';

// The guided walkthrough for one condition: one idea per step, the 3D view
// set by the step, and at most two "healthy → now" numbers.

const MUTED = 'var(--color-text-muted)';

const show = (key, n) => {
  if (!n) return '–';
  const t = TREND_KEYS[key];
  const v = t.value(n);
  if (!Number.isFinite(v)) return '–';
  return t.value2 ? `${v.toFixed(0)}/${t.value2(n).toFixed(0)}` : v.toFixed(t.digits);
};

function KeyNumber({ k, healthy, now }) {
  const t = TREND_KEYS[k];
  const h = healthy ? t.value(healthy) : NaN;
  const v = now ? t.value(now) : NaN;
  const change = (v - h) / Math.abs(h);
  const moved = Number.isFinite(change) && Math.abs(change) >= 0.03;
  return (
    <div style={{ padding: '0.45rem 0.6rem', borderRadius: 8, background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
      <div style={{ fontSize: 12, color: MUTED }}>{t.label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ fontSize: 13, color: MUTED }}>healthy {show(k, healthy)}</span>
        <span style={{ color: MUTED }}>→</span>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem', fontWeight: 600, color: moved ? '#9a3b1c' : 'var(--color-text)' }}>{show(k, now)}</span>
        <span style={{ fontSize: 12, color: MUTED }}>{t.unit}</span>
        {moved && <span style={{ fontSize: 12.5, fontWeight: 600, color: '#9a3b1c' }}>{change > 0 ? '▲' : '▼'} {Math.abs(change * 100).toFixed(0)}%</span>}
      </div>
    </div>
  );
}

const pill = (active, primary) => ({
  border: `1px solid ${active || primary ? 'var(--color-accent)' : 'var(--color-border)'}`,
  background: active || primary ? 'var(--color-accent)' : 'var(--color-surface)',
  color: active || primary ? '#fff' : 'var(--color-text)',
  borderRadius: 999,
  padding: '0.3rem 0.85rem',
  fontSize: 13,
  cursor: 'pointer',
  fontFamily: 'var(--font-body)',
});

// The medicines card of a 'treat' step: toggle chips, how the latest one works,
// and the model's fall in blood pressure against the trial average.
function Medicines({ treat, now, numbers }) {
  const { ids, onToggle, untreated } = treat;
  const last = TREATMENTS.find(t => t.id === ids[ids.length - 1]);
  const drop = untreated && now ? { sys: untreated.sys - now.sys, dia: untreated.dia - now.dia } : null;
  return (
    <div style={{ marginTop: 12, padding: '0.55rem 0.65rem', borderRadius: 8, background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderLeft: '3px solid var(--color-accent)' }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-accent)', marginBottom: 6 }}>Medicines (pick one or combine)</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {TREATMENTS.map(t => {
          const on = ids.includes(t.id);
          return (
            <button key={t.id} type="button" onClick={() => onToggle(t.id)} aria-pressed={on}
              style={{ ...pill(on), borderRadius: 10, padding: '0.3rem 0.6rem', textAlign: 'left', lineHeight: 1.25 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>{on ? '✓ ' : ''}{t.name}</span>
              <span style={{ display: 'block', fontSize: 11, opacity: 0.85 }}>acts on {t.target}</span>
            </button>
          );
        })}
      </div>
      {last && (
        <p style={{ margin: '8px 0 0', fontSize: 13.5, lineHeight: 1.5 }}>
          <strong>{last.name}.</strong> <LessonText text={last.mechanism} numbers={numbers} />
        </p>
      )}
      {drop && ids.length > 0 && (
        <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.5, fontVariantNumeric: 'tabular-nums' }}>
          Model: <strong>−{drop.sys.toFixed(0)}/−{drop.dia.toFixed(0)} mmHg</strong> · trial average for one drug at standard dose: −{TRIAL_AVERAGE.sys}/−{TRIAL_AVERAGE.dia} mmHg <LessonText text={`[@${TRIAL_AVERAGE.source}]`} numbers={numbers} />
        </p>
      )}
    </div>
  );
}

/**
 * props: condition, step, onStep(i), levelIndex, onLevel(i),
 * healthy / now (beatNumbers), ramp ({k} while changing),
 * treat ({ ids, onToggle(id), untreated (beatNumbers) }) for 'treat' steps.
 */
export default function TourPanel({ condition, step, onStep, levelIndex, onLevel, healthy, now, ramp, figureData, treat }) {
  const s = condition.tour[step];
  const n = condition.tour.length;
  const last = step === n - 1;
  const link = ladderFor(condition).find(l => l.id === stepLevel(s))?.link;
  const numbers = useMemo(() => {
    const out = {};
    let i = 1;
    const drugs = condition.tour.some(x => x.do === 'treat') ? TREATMENTS.map(t => t.mechanism) : [];
    for (const text of [...condition.tour.map(x => x.text), ...Object.values(condition.links || {}), condition.note || '', ...drugs]) for (const m of text.matchAll(/\[@([^\]]+)\]/g)) if (!out[m[1]]) out[m[1]] = i++;
    return out;
  }, [condition]);

  return (
    <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderLeft: '4px solid var(--color-accent)', borderRadius: 12, padding: '0.9rem 1rem' }}>
      <div style={{ fontSize: 12, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{condition.name} · step {step + 1} of {n}</div>
      <div style={{ display: 'flex', gap: 3, margin: '6px 0 10px' }}>
        {condition.tour.map((x, k) => (
          <button key={k} onClick={() => onStep(k)} aria-label={`Step ${k + 1}: ${x.title}`} title={x.title}
            style={{ flex: 1, height: 6, border: 'none', borderRadius: 3, cursor: 'pointer', background: k <= step ? 'var(--color-accent)' : 'var(--color-border)' }} />
        ))}
      </div>
      <h2 style={{ margin: '0 0 0.15rem', fontSize: '1.35rem' }}>{s.title}</h2>
      <div style={{ fontSize: 12, color: MUTED, marginBottom: 8 }}>Showing: {VIEWS[s.view]}</div>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}><LessonText text={s.text} numbers={numbers} /></p>

      {link && (
        <div style={{ marginTop: 10, padding: '0.45rem 0.65rem', borderRadius: 8, background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderLeft: '3px solid var(--color-accent)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-accent)' }}>↓ How this leads to the next level</div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5, marginTop: 2 }}><LessonText text={link} numbers={numbers} /></div>
        </div>
      )}

      {ramp && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: MUTED }}>Changing… {(ramp.k * 100).toFixed(0)}%</div>
          <div style={{ height: 5, borderRadius: 3, background: 'var(--color-border)' }}>
            <div style={{ width: `${ramp.k * 100}%`, height: '100%', borderRadius: 3, background: 'var(--color-accent)' }} />
          </div>
        </div>
      )}

      {s.do === 'treat' && treat && <Medicines treat={treat} now={now} numbers={numbers} />}

      {s.key?.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginTop: 12 }}>
          {s.key.map(k => <KeyNumber key={k} k={k} healthy={healthy} now={now} />)}
        </div>
      )}

      {s.figure && figureData && <ClinicalFigure type={s.figure} {...figureData} healthy={healthy} now={now} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
        <button disabled={step === 0} onClick={() => onStep(step - 1)} style={{ ...pill(false), opacity: step === 0 ? 0.4 : 1 }}>← Back</button>
        {!last && <button onClick={() => onStep(step + 1)} style={pill(false, true)}>Next →</button>}
      </div>

      {condition.levels && (
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 5 }}>{last ? 'Try another severity' : 'Severity'} (✓ = guideline category)</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {condition.levels.map((l, i) => (
              <button key={l.label} onClick={() => onLevel(i)} style={{ ...pill(i === levelIndex), padding: '0.2rem 0.65rem', fontSize: 12.5 }}>
                {l.label}{l.graded ? ' ✓' : ''}
              </button>
            ))}
          </div>
          {condition.note && <p style={{ fontSize: 12, color: MUTED, margin: '6px 0 0' }}><LessonText text={condition.note} numbers={numbers} /></p>}
        </div>
      )}

      {Object.keys(numbers).length > 0 && (
        <ol style={{ listStyle: 'decimal', paddingLeft: '1.2rem', margin: '14px 0 0', fontSize: 11, color: MUTED, lineHeight: 1.45 }}>
          {Object.entries(numbers).map(([k, i]) => (
            <li key={k} value={i}>{SOURCES[k].cite} <a href={sourceHref(SOURCES[k])} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>link</a></li>
          ))}
        </ol>
      )}
    </section>
  );
}
