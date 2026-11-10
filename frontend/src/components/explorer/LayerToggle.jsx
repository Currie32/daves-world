const OPTIONS = [['healthy', 'Healthy'], ['alzheimers', 'Alzheimer’s'], ['side', 'Side by side']];
export default function LayerToggle({ layer, onChange }) {
  return (
    <div className="bx-card bx-layers" role="group" aria-label="Disease layer">
      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginRight: 6 }}>Layer</span>
      {OPTIONS.map(([id, label]) => (
        <button key={id} type="button" className={`bx-seg${layer === id ? ' on' : ''}`} aria-pressed={layer === id} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}
