// How a place is drawn ("Look"): a place may offer more than one picture of the same thing, e.g. a realistic render
// and a Golgi-stain silhouette. Shares the layer toggle's spot at the top of the view (it never shows both).
// The explanation of a look stays folded away until asked for, so the toggle is one slim row over the picture.
import { useState } from 'react';

// On steps the looks do not change (`here` false) only the Guide switch is shown.
export default function LookToggle({ looks, here = true, look, onChange, focus, onFocus }) {
  const cur = looks.find(l => l.id === look) || looks[0];
  const [open, setOpen] = useState(false);
  return (
    <div className="bx-card bx-layers" role="group" aria-label="Look" style={{ flexWrap: 'wrap', maxWidth: 'min(460px, calc(100% - 24px))' }}>
      {here && <>
      <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginRight: 6 }}>Look</span>
      {looks.map(l => (
        <button key={l.id} type="button" className={`bx-seg${cur.id === l.id ? ' on' : ''}`} aria-pressed={cur.id === l.id} onClick={() => onChange(l.id)}>{l.label}</button>
      ))}
      </>}
      {here && cur.note && <button type="button" className="bx-link" style={{ fontSize: '0.74rem', marginLeft: 4 }} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide' : 'About this look'}</button>}
      {onFocus && <>
        {here && <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--color-border)', margin: '0 6px' }} />}
        <button type="button" className={`bx-seg${focus ? ' on' : ''}`} aria-pressed={!!focus} onClick={() => onFocus(!focus)}
          title="Fly the camera to each step and fade everything else">Guide</button>
      </>}
      {here && cur.note && open && <p style={{ flexBasis: '100%', margin: '4px 2px 0', fontSize: '0.76rem', lineHeight: 1.35, color: 'var(--color-text-muted)' }}>{cur.note}</p>}
    </div>
  );
}
