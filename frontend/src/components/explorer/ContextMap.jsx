// "Where you are": a small drawing of one whole neuron and the neuron it talks to, with a marker at the current place,
// like the inset map in a map app. Shown for the cell-level places and everything below them.
// Coordinates are in the 300 x 230 drawing; each place id maps to the spot it zooms into.

const SPOTS = {
  neurons: { x: 112, y: 118, r: 112, note: 'the patch of CA1 tissue around this neuron (a few neurons, with their support cells and a blood vessel)' },
  neuron: { x: 104, y: 120, r: 92, note: 'the whole neuron' },
  neuronCell: { x: 104, y: 187, r: 17, lab: [190, 176], note: 'the cell body (soma) of the neuron, cut open' },
  dendrite: { x: 150, y: 70, r: 22, note: 'one dendrite branch' },
  synapse: { x: 171, y: 56, r: 9, note: 'one synapse on that branch' },
  actionPotential: { x: 192, y: 52, r: 9, note: 'the incoming axon, just before the synapse' },
  membrane: { x: 167, y: 60, r: 7, note: 'the membrane of the receiving dendritic spine' },
  ampa: { x: 168, y: 58, r: 6, note: 'one receptor on the receiving dendritic spine' },
};

export default function ContextMap({ placeId, onGo, onFlyIn }) {
  const s = SPOTS[placeId];
  if (!s) return null;
  const go = id => e => { e.preventDefault(); onGo(id); };
  return (
    <section className="bx-block" aria-label="Where you are in the neuron">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', margin: 0, flex: 1 }}>Where you are</h3>
        {placeId !== 'neurons' && placeId !== 'neuron' && <button type="button" className="bx-link" style={{ fontSize: '0.8rem', fontWeight: 600 }} onClick={onFlyIn}>Fly in from the whole neuron ›</button>}
      </div>
      <svg viewBox="0 0 300 230" style={{ width: '100%', height: 'auto', display: 'block' }} role="img"
        aria-label={`A neuron, with ${s.note} marked`}>
        {/* receiving neuron: CA1 pyramidal cell */}
        <g stroke="#a8607f" strokeLinecap="round" fill="none" style={{ cursor: 'pointer' }} onClick={go('neuron')}>
          <path d="M104 182 L104 40" strokeWidth="5" />
          <path d="M104 40 L80 14 M104 40 L124 12 M104 40 L104 8" strokeWidth="3" />
          <path d="M104 120 L66 96 M104 96 L58 74 M104 78 L150 70 L172 58" strokeWidth="3" />
          <path d="M104 150 L140 132" strokeWidth="3" />
          <path d="M98 196 L62 218 M104 198 L104 224 M110 196 L146 216" strokeWidth="3" />
          <path d="M104 200 L104 228" stroke="#6b6fb0" strokeWidth="2" strokeDasharray="0" />
        </g>
        <path d="M90 196 L104 172 L118 196 Z" fill="#d68aa8" stroke="#a8607f" strokeWidth="2" style={{ cursor: 'pointer' }} onClick={go('neuron')} />
        {/* the branch and the dendritic spine */}
        <path d="M150 70 L172 58" stroke="#a8607f" strokeWidth="3" strokeLinecap="round" style={{ cursor: 'pointer' }} onClick={go('dendrite')} />
        <circle cx="168" cy="58" r="5" fill="#d68aa8" stroke="#a8607f" strokeWidth="1.5" style={{ cursor: 'pointer' }} onClick={go('synapse')} />
        {/* sending neuron's axon (from CA3), ending in a presynaptic bouton on the dendritic spine */}
        <path d="M296 30 C 260 40, 230 46, 178 54" stroke="#6b6fb0" strokeWidth="2.4" fill="none" style={{ cursor: 'pointer' }} onClick={go('actionPotential')} />
        <circle cx="177" cy="54" r="4.5" fill="#9b9fd6" stroke="#6b6fb0" strokeWidth="1.5" style={{ cursor: 'pointer' }} onClick={go('synapse')} />
        {/* labels */}
        <g fontSize="10.5" fill="#5a4a50" fontFamily="var(--font-body, sans-serif)">
          <text x="122" y="190">cell body</text>
          <text x="10" y="70">dendrites</text>
          <text x="112" y="224">axon</text>
          <text x="186" y="18" fill="#4d518f">axon arriving from</text>
          <text x="186" y="30" fill="#4d518f">another neuron (CA3)</text>
          <text x="10" y="160">receiving neuron</text>
          <text x="10" y="172">(CA1 pyramidal)</text>
        </g>
        {/* you are here */}
        <circle cx={s.x} cy={s.y} r={s.r} fill="rgba(192,98,47,0.12)" stroke="#c0622f" strokeWidth="2.2" />
        {s.r < 30 && <>
          <path d={s.lab ? `M${s.x + s.r} ${s.y - 6} L${s.lab[0] - 2} ${s.lab[1] - 4}` : `M${s.x + s.r * 0.7} ${s.y + s.r * 0.7} L${s.x + 30} ${s.y + 52}`} stroke="#c0622f" strokeWidth="1.5" />
          <text x={s.lab ? s.lab[0] : s.x + 32} y={s.lab ? s.lab[1] : s.y + 64} fontSize="11.5" fontWeight="700" fill="#c0622f" fontFamily="var(--font-body, sans-serif)">you are here</text>
        </>}
      </svg>
      <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Marked: {s.note}. Click a part of the drawing to go there. Not to scale.</p>
    </section>
  );
}
