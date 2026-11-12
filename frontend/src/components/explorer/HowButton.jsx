import './knowledge.css';
import StatusBadge from './StatusBadge';
import { modelsForStep } from '../../knowledge';

// The entry to "How the model works": a clear button, shown only on steps that have a model.
export default function HowButton({ step, onOpen, compact }) {
  const ms = modelsForStep(step);
  if (!ms.length) return null;
  return (
    <button type="button" className={`bx-howbtn${compact ? ' compact' : ''}`} onClick={onOpen}>
      <span>How the model works</span><span aria-hidden="true">&rsaquo;</span>{!compact && <StatusBadge status={ms[0].status} />}
    </button>
  );
}
