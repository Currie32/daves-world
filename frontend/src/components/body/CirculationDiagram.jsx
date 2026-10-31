import { useState } from 'react';

// Schematic of the model's compartments (not anatomy): lungs on top, heart in
// the middle, body below. Chamber size follows volume, valves show open/shut,
// and dashes move along each path at a speed proportional to flow.

const OXY = '#c4473f'; // oxygen-rich blood
const DEOXY = '#3d6fb0'; // oxygen-poor blood
const INK = '#1a1a1a';
const MUTED = '#6b6b6b';


const PATHS = [
  { id: 'vc-rv', d: 'M 150 352 L 150 250 L 182 232', q: 'q_tc', color: DEOXY },
  { id: 'rv-pa', d: 'M 218 178 L 190 128 L 160 104', q: 'q_pv', color: DEOXY },
  { id: 'pa-pu', d: 'M 196 74 L 444 74', q: 'q_pul', color: DEOXY, toColor: OXY },
  { id: 'pu-lv', d: 'M 480 104 L 450 128 L 422 178', q: 'q_mt', color: OXY },
  { id: 'lv-ao', d: 'M 458 232 L 490 250 L 490 352', q: 'q_av', color: OXY },
  { id: 'ao-vc', d: 'M 446 382 L 194 382', q: 'q_sys', color: OXY, toColor: DEOXY },
];

const VALVES = [
  { id: 'tc', x: 165, y: 241, q: 'q_tc' },
  { id: 'pv', x: 190, y: 128, q: 'q_pv' },
  { id: 'mt', x: 450, y: 128, q: 'q_mt' },
  { id: 'av', x: 475, y: 241, q: 'q_av' },
];

/**
 * `sample`: latest model sample. `volumeMoved`: cumulative mL that has passed
 * through each flow path (keys q_tc, q_pv, …), which drives the dash animation.
 */
export default function CirculationDiagram({ sample, volumeMoved = {}, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  if (!sample) return null;
  // one dash period (16 px) per 64 mL moved
  const offset = q => -(((volumeMoved[q] || 0) / 4) % 1600);

  const r = v => 6 * Math.sqrt(Math.max(v, 1));
  const click = id => ({
    onClick: () => onSelect(id),
    onPointerEnter: () => setHover(id),
    onPointerLeave: () => setHover(h => (h === id ? null : h)),
    style: { cursor: 'pointer' },
  });
  const outline = id => (selected === id ? INK : hover === id ? '#555' : 'none');

  const vessel = (id, cx, cy, v, p, color, label) => (
    <g {...click(id)}>
      <ellipse cx={cx} cy={cy} rx={64} ry={25} fill={color} opacity="0.85" stroke={outline(id)} strokeWidth="2" />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff">{label}</text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontSize="10.5" fill="#fff">{p.toFixed(0)} mmHg · {v.toFixed(0)} mL</text>
    </g>
  );

  return (
    <svg viewBox="0 0 640 430" style={{ width: '100%', display: 'block' }} role="img" aria-label="Live circulation diagram">
      <defs>
        <linearGradient id="pulm-grad" x1="0" x2="1"><stop offset="0" stopColor={DEOXY} /><stop offset="1" stopColor={OXY} /></linearGradient>
        <linearGradient id="sys-grad" x1="1" x2="0"><stop offset="0" stopColor={OXY} /><stop offset="1" stopColor={DEOXY} /></linearGradient>
      </defs>

      {/* regions */}
      <rect x="110" y="30" width="420" height="92" rx="16" fill="#eef3f8" />
      <text x="320" y="48" textAnchor="middle" fontSize="12" fill={MUTED}>Lungs (pulmonary circulation, inside the chest)</text>
      <rect x="110" y="340" width="420" height="84" rx="16" fill="#f6eee6" />
      <text x="320" y="414" textAnchor="middle" fontSize="12" fill={MUTED}>Body (systemic circulation)</text>
      <rect x="160" y="150" width="320" height="140" rx="70" fill="none" stroke="#d9cfc2" strokeDasharray="5 4" />
      <text x="320" y="302" textAnchor="middle" fontSize="11" fill={MUTED}>pericardium {sample.p_peri.toFixed(1)} mmHg</text>

      {/* flow paths */}
      {PATHS.map(p => (
        <g key={p.id}>
          <path d={p.d} fill="none" stroke={p.toColor ? `url(#${p.id === 'pa-pu' ? 'pulm' : 'sys'}-grad)` : p.color} strokeWidth="9" strokeLinecap="round" opacity="0.35" />
          <path d={p.d} fill="none" stroke={p.toColor ? `url(#${p.id === 'pa-pu' ? 'pulm' : 'sys'}-grad)` : p.color} strokeWidth="3" strokeLinecap="round" strokeDasharray="6 10" strokeDashoffset={offset(p.q)} />
        </g>
      ))}

      {/* resistances as zig-zags you can click */}
      <g {...click('pul')}>
        <rect x="270" y="60" width="100" height="28" fill="transparent" />
        <path d="M 272 74 l 8 -9 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -9" fill="none" stroke={outline('pul') === 'none' ? '#7d8a99' : INK} strokeWidth="2.5" />
        <text x="320" y="104" textAnchor="middle" fontSize="10.5" fill={MUTED}>lung vessels · {sample.q_pul.toFixed(0)} mL/s</text>
      </g>
      <g {...click('sys')}>
        <rect x="270" y="368" width="100" height="28" fill="transparent" />
        <path d="M 272 382 l 8 -9 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -18 l 8 18 l 8 -9" fill="none" stroke={outline('sys') === 'none' ? '#9a8a7a' : INK} strokeWidth="2.5" />
        <text x="320" y="364" textAnchor="middle" fontSize="10.5" fill={MUTED}>body vessels · {sample.q_sys.toFixed(0)} mL/s</text>
      </g>

      {/* vessels */}
      {vessel('pa', 150, 82, sample.v_pa, sample.p_pa, DEOXY, 'Pulmonary artery')}
      {vessel('pu', 490, 82, sample.v_pu, sample.p_pu, OXY, 'Pulmonary veins')}
      {vessel('vc', 150, 382, sample.v_vc, sample.p_vc, DEOXY, 'Veins')}
      {vessel('ao', 490, 382, sample.v_ao, sample.p_ao, OXY, 'Aorta')}

      {/* ventricles: radius ∝ √volume */}
      <g {...click('rv')}>
        <circle cx="240" cy="220" r={r(sample.v_rv)} fill={DEOXY} opacity="0.9" stroke={outline('rv')} strokeWidth="2" />
        <text x="240" y="216" textAnchor="middle" fontSize="12" fontWeight="600" fill="#fff">Right ventricle</text>
        <text x="240" y="231" textAnchor="middle" fontSize="11" fill="#fff">{sample.p_rv.toFixed(0)} mmHg · {sample.v_rv.toFixed(0)} mL</text>
      </g>
      <g {...click('lv')}>
        <circle cx="400" cy="220" r={r(sample.v_lv)} fill={OXY} opacity="0.9" stroke={outline('lv')} strokeWidth="2" />
        <text x="400" y="216" textAnchor="middle" fontSize="12" fontWeight="600" fill="#fff">Left ventricle</text>
        <text x="400" y="231" textAnchor="middle" fontSize="11" fill="#fff">{sample.p_lv.toFixed(0)} mmHg · {sample.v_lv.toFixed(0)} mL</text>
      </g>
      {/* septum position (bulges toward the lower-pressure side) */}
      <line x1={320 - 4 * sample.v_spt} y1="180" x2={320 - 4 * sample.v_spt} y2="260" stroke="#7a4a4a" strokeWidth="4" strokeLinecap="round" />

      {/* valves */}
      {VALVES.map(v => {
        const open = sample[v.q] > 0.5;
        return (
          <g key={v.id} {...click(v.id)}>
            <circle cx={v.x} cy={v.y} r="11" fill={open ? '#fff' : '#f2ede6'} stroke={selected === v.id ? INK : '#8a8178'} strokeWidth={selected === v.id ? 2.5 : 1.5} />
            {open ? (
              <g stroke="#3a8f55" strokeWidth="2.5" strokeLinecap="round"><line x1={v.x - 5} y1={v.y - 5} x2={v.x - 2} y2={v.y + 5} /><line x1={v.x + 5} y1={v.y - 5} x2={v.x + 2} y2={v.y + 5} /></g>
            ) : (
              <line x1={v.x - 6} y1={v.y} x2={v.x + 6} y2={v.y} stroke="#8a8178" strokeWidth="3" strokeLinecap="round" />
            )}
          </g>
        );
      })}

      {/* legend */}
      <g fontSize="10.5" fill={MUTED}>
        <circle cx="16" cy="16" r="5" fill={OXY} /><text x="26" y="20">oxygen-rich</text>
        <circle cx="16" cy="34" r="5" fill={DEOXY} /><text x="26" y="38">oxygen-poor</text>
        <line x1="10" y1="52" x2="22" y2="52" stroke="#3a8f55" strokeWidth="2.5" /><text x="26" y="56">valve open</text>
      </g>
    </svg>
  );
}
