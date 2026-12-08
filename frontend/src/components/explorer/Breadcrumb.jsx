import { useState } from 'react';

const MAX = 4;   // longer paths fold their middle levels into "…" so the bar never grows over the labels

const NAV_CSS = `
.bx-navbtns{position:absolute;top:12px;right:calc(min(364px,calc(38vw + 24px)) + 12px);z-index:4;display:flex;align-items:center;gap:4px;padding:0.25rem 0.4rem;}
.bx-navbtn{border:1px solid var(--color-border);background:#fff;border-radius:999px;padding:0.2rem 0.6rem;font:600 0.76rem var(--font-body);cursor:pointer;color:var(--color-text);white-space:nowrap;}
.bx-navbtn:hover:not(:disabled){border-color:var(--color-accent);color:var(--color-accent);}
.bx-navbtn:disabled{opacity:0.4;cursor:default;}
.bx-navpop{position:absolute;top:calc(100% + 6px);right:0;width:min(300px,calc(100vw - 24px));padding:0.6rem 0.8rem;font-size:0.8rem;line-height:1.45;}
.bx-navpop table{border-collapse:collapse;margin-top:0.4rem;width:100%;}
.bx-navpop td{padding:1px 6px 1px 0;vertical-align:top;}
.bx-navpop td:first-child{white-space:nowrap;font-weight:600;}
@media (min-width:1251px){
  .bx-navbtns{top:56px;}   /* a second row under the centred layer / look toggle, so the two never overlap */
}
@media (max-width:1250px){
  .bx-navbtn .bx-lbl{display:none;}
  .bx-navbtn{padding:0.2rem 0.5rem;}
}
@media (max-width:700px){
  .bx-navbtns{right:8px;top:12px;gap:2px;padding:0.2rem 0.3rem;}
  .bx-navbtn{padding:0.2rem 0.45rem;}
  .bx-navbtn .bx-lbl{display:none;}
  .bx-navbtn.bx-hide-s{display:none;}
}`;
const KEYS = [
  ['Drag', 'Orbit around what is under the pointer (one finger on touch)'],
  ['Right-drag, Shift-drag', 'Pan (two fingers on touch)'],
  ['Wheel, pinch', 'Zoom toward the pointer'],
  ['W A S D, arrows, Q E', 'Fly (hold Shift for 3x); in a guided step the left and right arrows change step'],
  ['+ / -', 'Zoom to the middle of the view'],
  ['Double-click', 'Frame a part, or zoom into a place'],
  ['Enter', 'Zoom into the place the ring is on'],
  ['Home', 'This place\u2019s default view'],
  ['U, Backspace, Esc', 'Up a level (Esc deselects first)'],
];

export default function Breadcrumb({ path, onGo, nav, api }) {
  const [help, setHelp] = useState(false);
  const [openFor, setOpenFor] = useState(null);   // the place whose full path was opened; folds again on the next level
  const here = path.length ? path[path.length - 1].id : null;
  const fold = path.length > MAX && openFor !== here;
  const items = fold ? [path[0], { id: '…', hidden: path.slice(1, -2) }, ...path.slice(-2)] : path;
  return (
    <>
    <nav className="bx-card bx-crumbs" aria-label="Level">
      {items.map((p, i) => (
        <span key={p.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
          {i > 0 && <span aria-hidden="true" style={{ color: 'var(--color-text-muted)', margin: '0 0.3rem' }}>&rsaquo;</span>}
          {p.hidden
            ? <button type="button" className="bx-link" title={p.hidden.map(h => h.name).join(' › ')} aria-label={`Show ${p.hidden.length} more levels`} onClick={() => setOpenFor(here)}>…</button>
            : i === items.length - 1
              ? <span style={{ fontWeight: 600 }} aria-current="page">{p.name}</span>
              : <button type="button" className="bx-link" onClick={() => onGo(p.id)}>{p.name}</button>}
        </span>
      ))}
    </nav>
    {nav && api && nav.mode === 'free' && (   // ?nav=orbit keeps the page exactly as it was
      
      <div className="bx-card bx-navbtns" role="group" aria-label="Navigation">
        <style>{NAV_CSS}</style>
        <button type="button" className="bx-navbtn" disabled={!nav.canUp} onClick={() => api.up()} title="Up a level (U)" aria-label="Up a level"><span aria-hidden="true">&uarr;</span><span className="bx-lbl"> Up a level</span></button>
        <button type="button" className="bx-navbtn" disabled={nav.isRoot} onClick={() => api.home()} title="Home: the whole view from the top" aria-label="Home"><span aria-hidden="true">&#8962;</span><span className="bx-lbl"> Home</span></button>
        <button type="button" className="bx-navbtn bx-hide-s" onClick={() => api.resetView()} title="Reset view (Home key)" aria-label="Reset view"><span aria-hidden="true">&#8634;</span><span className="bx-lbl"> Reset view</span></button>
        <button type="button" className="bx-navbtn" aria-expanded={help} aria-label="Navigation settings and controls" title="Controls and settings" onClick={() => setHelp(v => !v)}><span aria-hidden="true">&#9881;</span></button>
        {help && (
          <section className="bx-card bx-navpop" aria-label="Navigation controls and settings">
            {nav.mode === 'free' && (
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={nav.auto} onChange={e => api.setAutoLevel(e.target.checked)} /> Change level automatically
              </label>
            )}
            <div style={{ color: 'var(--color-text-muted)', marginTop: 2 }}>{nav.mode === 'free' ? 'When off, use Enter, double-click or the chip to zoom in, and Up a level to zoom out.' : 'Orbit mode (?nav=orbit): drag to orbit, wheel to zoom.'}</div>
            {nav.mode === 'free' && <table><tbody>{KEYS.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>}
          </section>
        )}
      </div>
    )}
    </>
  );
}
