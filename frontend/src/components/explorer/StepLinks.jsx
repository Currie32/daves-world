import './knowledge.css';
import { steps } from '../../knowledge';

// "← Before: <title>" and "Next: <title> →" for one step. A link to another place flies there and opens that step.
export default function StepLinks({ step, onGo, inList, middle }) {
  if (!step || (!step.prev && !step.next)) return null;
  const prev = step.prev && steps[step.prev], next = step.next && steps[step.next];
  return (
    <div className={`bx-links${inList ? ' inlist' : ''}`}>
      {prev && <button type="button" className="bx-prev" onClick={() => onGo(step.prev)} title={`Go to: ${prev.title}`}>← <small>Before:</small>{prev.title}</button>}
      {middle}
      {next && <button type="button" className="bx-next" onClick={() => onGo(step.next)} title={`Go to: ${next.title}`}><small>Next:</small>{next.title} →</button>}
    </div>
  );
}
