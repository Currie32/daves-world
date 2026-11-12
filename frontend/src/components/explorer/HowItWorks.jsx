import { useEffect, useState } from 'react';
import './knowledge.css';
import StatusBadge from './StatusBadge';
import EquationPicture from './model/EquationPicture';
import TryIt from './model/TryIt';
import Gates from './model/Gates';
import Reality from './model/Reality';
import NumbersAndSources from './model/NumbersAndSources';
import { modelsForStep } from '../../knowledge';

// "How the model works": a wide panel over the right side of the 3D view (a full-screen sheet on phones).
// The scene stays live on the left, so hovering a term lights up its channels there.
// One idea per section, picture first. The plain reference (all values, equations, sources) is folded away at the bottom.
const SECTIONS = [
  { id: 'eq', n: 1, title: 'The equation, as a picture', lead: 'One line says how a patch of axon membrane behaves. Each piece is a flow of electric charge, coloured like the thing that causes it.' },
  { id: 'try', n: 2, title: 'Try it yourself', lead: 'This is the real model, running in your browser. Change the axon and watch the spike change.' },
  { id: 'gates', n: 3, title: 'The gates that make the spike', lead: 'Each channel has a gate that opens or closes with the voltage. The curves show how open each gate wants to be.' },
  { id: 'real', n: 4, title: 'Does it match reality?', lead: 'The shaded bands are what Hodgkin and Huxley’s real axon does. Our curve should sit inside them.' },
];

export default function HowItWorks({ open, onClose, st, api, step }) {
  const [active, setActive] = useState(null);     // the term under the pointer (or the pinned one)
  const [pinned, setPinned] = useState(null);
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; if (open) window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open, onClose]);
  const models = modelsForStep(step);
  if (!open || !models.length) return null;
  const model = models[0], t = st.timeline.t;
  return (
    <aside className="bx-how" role="dialog" aria-label="How the model works">
      <header className="bx-howhead">
        <div>
          <h2>How the model works</h2>
          <div className="sub">{model.name} <StatusBadge status={model.status} /></div>
        </div>
        <button type="button" className="bx-x" onClick={onClose} aria-label="Close">&times;</button>
      </header>
      <nav className="bx-hownav" aria-label="Sections">
        {SECTIONS.map(s => <a key={s.id} href={`#how-${s.id}`} onClick={e => { e.preventDefault(); document.getElementById(`how-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{s.n} {s.title.split(',')[0]}</a>)}
      </nav>
      <div className="bx-howbody">
        {SECTIONS.map(s => (
          <section key={s.id} id={`how-${s.id}`} className="bx-howsec">
            <h3><span className="num">{s.n}</span>{s.title}</h3>
            <p className="lead">{s.lead}</p>
            {s.id === 'eq' && <EquationPicture api={api} t={t} active={active} setActive={setActive} pinned={pinned} setPinned={setPinned} />}
            {s.id === 'try' && <TryIt />}
            {s.id === 'gates' && <Gates t={t} />}
            {s.id === 'real' && <Reality model={model} />}
          </section>
        ))}
        <details className="bx-howsec bx-behind bx-numbers">
          <summary>All the numbers and sources</summary>
          <NumbersAndSources model={model} step={step} />
        </details>
      </div>
    </aside>
  );
}
