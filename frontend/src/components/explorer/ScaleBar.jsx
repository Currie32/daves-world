export default function ScaleBar({ scale, up }) {
  if (!scale || !scale.label) return null;
  return (
    <div className={`bx-card bx-scale${up ? ' up' : ''}`} aria-label={`Scale bar: ${scale.label}`}>
      <div style={{ width: Math.max(8, scale.px), height: 7, borderLeft: '2px solid var(--color-text)', borderRight: '2px solid var(--color-text)', borderBottom: '2px solid var(--color-text)' }} />
      <div style={{ fontSize: '0.78rem', fontWeight: 600, marginTop: 2 }}>{scale.label}</div>
    </div>
  );
}
