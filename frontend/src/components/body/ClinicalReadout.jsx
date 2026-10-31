import { MEASURES } from '../../lib/body/measures';
import SOURCES, { sourceHref } from '../../lib/body/sources';

const ORDER = ['bp', 'ef', 'co', 'sv', 'edv', 'esv', 'avGrad', 'mvGrad', 'mPAP', 'pvr', 'pPu'];
const FLAG = {
  ok: { color: '#2f7d4a', icon: '✓' },
  warn: { color: '#9a6700', icon: '!' },
  na: { color: '#6b6b6b', icon: '–' },
};

/** Guideline criteria applied to the model's latest beat, with the readouts
 * the current lesson step is about highlighted. */
export default function ClinicalReadout({ measures, highlight = [] }) {
  if (!measures) return null;
  return (
    <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.6rem 0.75rem' }}>
      <h3 style={{ margin: '0 0 0.15rem', fontSize: '1rem' }}>Doctors’ criteria, live</h3>
      <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)', marginBottom: 6 }}>
        Published diagnostic thresholds applied to the model’s latest beat. A real diagnosis needs a clinician, symptoms and more tests.
      </div>
      {ORDER.map(key => {
        const m = measures[key];
        const meta = MEASURES[key];
        const lit = highlight.includes(key);
        const f = m.verdict && FLAG[m.verdict.flag];
        return (
          <div key={key} style={{
            display: 'grid', gridTemplateColumns: '1fr auto', gap: '0 8px', padding: '4px 6px', margin: '0 -6px', borderRadius: 6,
            background: lit ? '#fdeee5' : 'transparent', outline: lit ? '1px solid var(--color-accent)' : 'none', transition: 'background 0.3s',
          }}>
            <span style={{ fontSize: 12.5 }}>{meta.label}</span>
            <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{m.value} <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: 11.5 }}>{meta.unit}</span></span>
            {m.verdict && (
              <span style={{ gridColumn: '1 / -1', fontSize: 11.5, color: f.color }}>
                {f.icon} {m.verdict.text}{' '}
                <a href={sourceHref(SOURCES[m.verdict.source])} target="_blank" rel="noopener noreferrer" title={SOURCES[m.verdict.source].cite} style={{ color: 'var(--color-text-muted)' }}>(source)</a>
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}
