import { useState } from 'react';
import { createPortal } from 'react-dom';
import './knowledge.css';
import Katex from './Katex';
import { SourceLine } from './Sources';
import StatusBadge from './StatusBadge';
import { getSource, shortCite, modelsForStep, results } from '../../knowledge';

// A link to a source in the registry: "Hodgkin & Huxley 1952", going to its DOI (or plain text for a book).
function SrcLink({ id }) {
  const s = id && getSource(id);
  if (!s) return <span className="bx-unverified">no source</span>;
  return s.doi ? <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer noopener" title={s.title}>{shortCite(s)}</a> : <span title={s.title}>{shortCite(s)} <span className="bx-unverified">(book)</span></span>;
}

const fmt = (v, d) => (typeof v === 'number' ? (d === undefined ? String(+v.toPrecision(6)) : v.toFixed(d)) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
// "peak 39.1 mV": the numbers are the ones the tests recorded in the results file
const showResult = (show, measured) => (measured ? show.map(s => `${s.label}: ${fmt(measured[s.key], s.decimals)}${s.unit ? ' ' + s.unit : ''}`) : null);

function Equations({ model }) {
  return (
    <>
      <h4>Equations</h4>
      <p style={{ color: 'var(--color-text-muted)' }}>{model.signConvention}</p>
      {model.equations.map(e => (
        <div className="bx-eqblock" key={e.id}>
          <h5>{e.title}</h5>
          <Katex tex={e.latex} display />
          <dl className="bx-where" aria-label={`Symbols in: ${e.title}`}>
            {e.where.map(w => (
              <div key={w.symbol}><dt><Katex tex={w.symbol} /></dt><dd>{w.meaning}{w.unit && w.unit !== '1' ? <> (<b>{w.unit}</b>)</> : null}</dd></div>
            ))}
          </dl>
          {e.note && <p style={{ color: 'var(--color-text-muted)' }}>{e.note}</p>}
          {e.source && <p style={{ margin: '2px 0 0', fontSize: '0.74rem' }}>Source: <SrcLink id={e.source} /></p>}
        </div>
      ))}
    </>
  );
}

function Parameters({ model }) {
  return (
    <>
      <h4>Parameters</h4>
      <div className="bx-tablewrap">
        <table className="bx-table">
          <thead><tr><th>Symbol</th><th>Meaning</th><th>Value</th><th>Source</th></tr></thead>
          <tbody>
            {model.parameters.map(p => (
              <tr key={p.symbol}>
                <td data-l="Symbol"><Katex tex={p.symbol} /></td>
                <td data-l="Meaning">{p.name}{p.note && <span className="bx-sub">{p.note}</span>}</td>
                <td className="num" data-l="Value">{p.value} {p.unit !== '1' ? p.unit : ''}</td>
                <td data-l="Source"><SrcLink id={p.source} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {model.numerics && <p style={{ color: 'var(--color-text-muted)', marginTop: 6 }}>Numerics: {model.numerics.map(n => `${n.name}: ${n.value}`).join('; ')}.</p>}
    </>
  );
}

function Validation({ model }) {
  const res = results[model.id];
  const n = model.validation.length, passed = res ? model.validation.filter(v => res.results[v.id]?.pass).length : 0;
  return (
    <>
      <h4>Validation</h4>
      <p style={{ margin: '0 0 4px' }}>
        {res ? <><b>{passed} of {n}</b> checks pass. The tests wrote these results ({res.ranAt.slice(0, 10)}); they are not typed in.</> : 'The tests have not been run yet.'}
      </p>
      <div className="bx-tablewrap">
        <table className="bx-table">
          <thead><tr><th>Claim</th><th>Target</th><th>Our result</th><th>Pass</th></tr></thead>
          <tbody>
            {model.validation.map(v => {
              const r = res && res.results[v.id], lines = r && showResult(v.show || [], r.measured);
              return (
                <tr key={v.id}>
                  <td data-l="Claim">{v.claim}{v.source && <span className="bx-sub"><SrcLink id={v.source} /></span>}{v.note && <span className="bx-sub">{v.note}</span>}</td>
                  <td data-l="Target">{v.target}<span className="bx-sub">{v.tolerance}</span></td>
                  <td data-l="Our result">{lines ? lines.map((l, i) => <span key={i} className="num" style={{ display: 'block' }}>{l}</span>) : '—'}</td>
                  <td data-l="Pass">{r ? <span className={`bx-pass ${r.pass ? 'yes' : 'no'}`}>{r.pass ? 'pass' : 'FAIL'}</span> : <span className="bx-pass none">not run</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ color: 'var(--color-text-muted)', marginTop: 6 }}>Tolerances were fixed before the results were looked at, and are not loosened to pass. Tests: <code>{model.tests}</code>.</p>
    </>
  );
}

function ModelContent({ model, step }) {
  const ids = [...new Set([...(step.sourceIds || []), ...model.sources])];
  return (
    <div className="bx-inner">
      <h4 style={{ marginTop: '0.4rem' }}>The model</h4>
      <p><b>{model.name}.</b> {model.summary}</p>
      <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Code: <code>{model.code}</code></p>
      <Equations model={model} />
      <Parameters model={model} />
      <Validation model={model} />
      <h4>What the model leaves out</h4>
      <ul className="bx-limits">{model.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <h4>Sources</h4>
      <ul className="bx-limits" style={{ listStyle: 'none', paddingLeft: 0, fontSize: '0.78rem' }}>
        {ids.map(id => <li key={id}><SourceLine source={getSource(id)} /></li>)}
      </ul>
    </div>
  );
}

// "Behind this step": the model that produces what the step shows. Only for steps that have models.
export default function BehindStep({ step }) {
  const [big, setBig] = useState(false);
  const ms = modelsForStep(step);
  if (!step || !ms.length) return null;
  const model = ms[0];
  return (
    <section className="bx-block" aria-label="Behind this step">
      <details className="bx-behind">
        <summary>Behind this step <StatusBadge status={model.status} /></summary>
        <div className="bx-tools">
          <button type="button" onClick={() => setBig(true)}>Open full size</button>
        </div>
        <ModelContent model={model} step={step} />
      </details>
      {big && createPortal(
        <>
          <div className="bx-backdrop" onClick={() => setBig(false)} />
          <div className="bx-behind bx-behind-full" role="dialog" aria-label={`Behind this step: ${model.name}`}>
            <div className="bx-inner" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h3 style={{ fontFamily: 'var(--font-display)', margin: 0, flex: 1 }}>Behind this step <StatusBadge status={model.status} /></h3>
              <button type="button" className="bx-x" onClick={() => setBig(false)} aria-label="Close">&times;</button>
            </div>
            <ModelContent model={model} step={step} />
          </div>
        </>,
        document.body
      )}
    </section>
  );
}
