const OPTIONS = [['healthy', 'Healthy'], ['alzheimers', 'Alzheimer’s'], ['side', 'Side by side']];
export default function LayerToggle({ layer, onChange, focus, onFocus }) {
  return (
    <div className="bx-card bx-layers" role="group" aria-label="Disease layer">
      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginRight: 6 }}>Layer</span>
      {OPTIONS.map(([id, label]) => (
        <button key={id} type="button" className={`bx-seg${layer === id ? ' on' : ''}`} aria-pressed={layer === id} onClick={() => onChange(id)}>{label}</button>
      ))}
      {onFocus && <>
        <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--color-border)', margin: '0 6px' }} />
        <button type="button" className={`bx-seg${focus ? ' on' : ''}`} aria-pressed={!!focus} onClick={() => onFocus(!focus)}
          title="Fly the camera to each step and fade everything else">Guide</button>
      </>}
    </div>
  );
}
