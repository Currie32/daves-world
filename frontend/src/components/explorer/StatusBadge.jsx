import './knowledge.css';

const TITLES = {
  draft: 'Draft: written, not yet sourced',
  sourced: 'Sourced: every claim has a source',
  reviewed: 'Reviewed: checked by a person against its sources',
};

export default function StatusBadge({ status }) {
  if (!status) return null;
  return <span className={`bx-badge ${status}`} title={TITLES[status] || status}>{status}</span>;
}
