// The scale ladder over the 3D viewer: one row per level of detail, from the
// whole body to genes. Filled dot = this condition's tour has steps there;
// the current step's level is bold. Click a level to jump to its first step.

const ACCENT = '#c0622f';

/**
 * props: ladder (ladderFor(condition)), current (level id), onJump(stepIndex),
 * trail (optional array of level ids: a medicine's path, highlighted in accent).
 */
export default function ScaleLadder({ ladder, current, onJump, trail = [] }) {
  return (
    <nav aria-label="Scale ladder" style={{ position: 'absolute', top: 48, left: 10, zIndex: 1, width: 150, background: 'rgba(15,23,32,0.82)', border: '1px solid #2b3b4d', borderRadius: 10, padding: '6px 8px 6px 10px' }}>
      <div style={{ fontSize: 10.5, color: '#9fb2c6', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Scale</div>
      {ladder.map((l, i) => {
        const has = l.steps.length > 0;
        const here = l.id === current;
        const on = trail.includes(l.id);
        const nextOn = i < ladder.length - 1 && on && trail.includes(ladder[i + 1].id);
        return (
          <button key={l.id} type="button" disabled={!has} onClick={() => onJump(l.steps[0])} aria-current={here ? 'step' : undefined}
            title={has ? `Go to: ${l.label}` : `${l.label} (not in this tour)`}
            style={{ display: 'flex', alignItems: 'center', gap: 8, width: 'calc(100% + 6px)', padding: 0, border: 'none', background: 'none', cursor: has ? 'pointer' : 'default', textAlign: 'left', fontFamily: 'var(--font-body)', fontSize: 12.5, height: 22, position: 'relative', borderLeft: on ? `3px solid ${ACCENT}` : '3px solid transparent', marginLeft: -6, paddingLeft: 3, boxSizing: 'border-box', color: here ? '#ffffff' : has ? '#c9d6e4' : '#6f8094', fontWeight: here ? 700 : 400 }}>
            {i < ladder.length - 1 && <span aria-hidden style={{ position: 'absolute', left: 7, top: 16, width: 1, height: 12, background: nextOn ? ACCENT : '#3b4d62', ...(nextOn ? { width: 2, left: 6.5 } : null) }} />}
            <span aria-hidden style={{ width: 9, height: 9, borderRadius: '50%', flex: 'none', boxSizing: 'border-box', background: has ? ACCENT : 'transparent', border: `1.5px solid ${has ? ACCENT : '#6f8094'}`, boxShadow: here ? '0 0 0 3px rgba(192,98,47,0.35)' : 'none' }} />
            {l.label}
          </button>
        );
      })}
    </nav>
  );
}
