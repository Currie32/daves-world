import { useEffect, useRef, useState } from 'react';
import { C } from '../shared';
import { Chip, InfoPanel, RichText, VisualFrame } from '../ui';

const MOLECULES = [
  { id: 'o2', name: 'Oxygen', mw: '32 Da', how: 'diffuse', text: 'Small and uncharged: slips straight through the endothelial cell membranes.' },
  { id: 'ethanol', name: 'Ethanol', mw: '46 Da', how: 'diffuse', text: 'Small and fat-soluble enough to diffuse straight in, which is why alcohol acts on the brain within minutes.' },
  { id: 'caffeine', name: 'Caffeine', mw: '194 Da', how: 'diffuse', text: 'Small, lipophilic, few hydrogen bonds: passes by simple diffusion.' },
  { id: 'glucose', name: 'Glucose', mw: '180 Da', how: 'transporter', via: 'GLUT1', text: 'Too polar to diffuse, but the brain\'s main fuel, so the endothelium carries it across with the GLUT1 transporter.' },
  { id: 'ldopa', name: 'L-DOPA', mw: '197 Da', how: 'transporter', via: 'LAT1', text: 'Parkinson\'s drug. It hitches a ride on LAT1, the large neutral amino-acid transporter, then is converted to dopamine inside the brain.' },
  { id: 'dopamine', name: 'Dopamine', mw: '153 Da', how: 'blocked', text: 'Small but charged and polar, and there\'s no transporter to bring it in from the blood. That\'s why Parkinson\'s patients are given L-DOPA instead.' },
  { id: 'pgp', name: 'P-gp substrate', mw: 'many drugs', how: 'efflux', text: 'Many lipophilic drugs get into the endothelial cell, only to be pumped straight back into the blood by efflux transporters such as P-glycoprotein.' },
  { id: 'igg', name: 'Antibody (IgG)', mw: '150,000 Da', how: 'trace', text: 'Far too big to diffuse. Only about 0.1% of circulating antibody reaches the brain, so anti-amyloid antibodies need large IV doses.' },
  { id: 'shuttle', name: 'Antibody + TfR shuttle', mw: '~150,000 Da', how: 'transcytosis', via: 'TfR', text: 'Engineered to also bind the transferrin receptor, which the barrier uses to import iron. The receptor carries the antibody across in a vesicle (receptor-mediated transcytosis).' },
];

const BLOOD_Y = 30;
const ENDO_TOP = 110;
const ENDO_BOT = 160;
const BRAIN_Y = 255;
const LANE_X = 200;

function trajectory(how, t, lane) {
  // returns {x, y, o} for progress t in [0,1]
  const x0 = lane;
  const lerp = (a, b, f) => a + (b - a) * f;
  switch (how) {
    case 'diffuse':
    case 'transporter':
    case 'transcytosis':
      return { x: x0, y: lerp(BLOOD_Y, BRAIN_Y, t), o: 1 };
    case 'blocked':
      return t < 0.5 ? { x: x0, y: lerp(BLOOD_Y, ENDO_TOP - 10, t * 2), o: 1 } : { x: x0 - (t - 0.5) * 60, y: lerp(ENDO_TOP - 10, BLOOD_Y + 10, (t - 0.5) * 2), o: 1 };
    case 'efflux':
      return t < 0.45 ? { x: x0, y: lerp(BLOOD_Y, (ENDO_TOP + ENDO_BOT) / 2, t / 0.45), o: 1 } : { x: x0 + 70, y: lerp((ENDO_TOP + ENDO_BOT) / 2, BLOOD_Y + 10, (t - 0.45) / 0.55), o: 1 };
    default:
      return { x: x0, y: BLOOD_Y, o: 1 };
  }
}


export default function BBBCrossing() {
  const [mol, setMol] = useState(MOLECULES[0]);
  const [t, setT] = useState(null);
  const raf = useRef();

  function send(m) {
    setMol(m);
    cancelAnimationFrame(raf.current);
    let start;
    const dur = m.how === 'transcytosis' ? 2600 : 1800;
    const tick = now => {
      start ??= now;
      const p = Math.min(1, (now - start) / dur);
      setT(p);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }
  useEffect(() => {
    // Start with a molecule already crossing so the scene isn't empty.
    raf.current = requestAnimationFrame(() => send(MOLECULES[0]));
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const big = mol.how === 'trace' || mol.how === 'transcytosis';
  const particles = [];
  if (t !== null) {
    const count = mol.how === 'trace' ? 12 : 1;
    for (let i = 0; i < count; i++) {
      const lane = mol.how === 'trace' ? 60 + i * 30 : LANE_X;
      let how = mol.how;
      if (mol.how === 'trace') how = i === 7 ? 'diffuse' : 'blocked';
      particles.push({ ...trajectory(how, t, lane), key: i });
    }
  }
  const outcome = {
    diffuse: 'Crosses by diffusion',
    transporter: `Crosses via the ${mol.via} transporter`,
    blocked: 'Blocked',
    efflux: 'Pumped back out',
    trace: 'Only a trace gets in',
    transcytosis: 'Carried across by transcytosis',
  }[mol.how];

  return (
    <VisualFrame title="What gets across the blood–brain barrier?" hint="Pick a molecule and watch it try to get from blood into the brain.">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.6rem' }}>
        {MOLECULES.map(m => (
          <Chip key={m.id} active={mol.id === m.id} color={C.neuron} onClick={() => send(m)}>{m.name}</Chip>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <svg viewBox="0 0 440 280" style={{ width: '100%', maxWidth: 620, minWidth: 380, display: 'block', margin: '0 auto' }} role="img" aria-label="Blood-brain barrier cross-section">
          <rect x="0" y="0" width="440" height={ENDO_TOP} fill="#f7e1dc" />
          <text x="10" y="18" fontSize="11" fill={C.muted}>Blood (inside the capillary)</text>
          {[[40, 60], [120, 40], [330, 70], [390, 35]].map(([x, y]) => (
            <ellipse key={x} cx={x} cy={y} rx="16" ry="7" fill="#e7a397" />
          ))}

          {/* endothelial cells with tight junctions */}
          <rect x="0" y={ENDO_TOP} width="219" height={ENDO_BOT - ENDO_TOP} fill="#efe1c8" />
          <rect x="221" y={ENDO_TOP} width="219" height={ENDO_BOT - ENDO_TOP} fill="#efe1c8" />
          {[0, 1, 2].map(k => <rect key={k} x="216" y={ENDO_TOP + 8 + k * 14} width="8" height="8" fill={C.ink} />)}
          <text x="230" y={ENDO_TOP + 30} fontSize="10" fill={C.muted}>tight junction</text>
          <text x="10" y={ENDO_TOP + 30} fontSize="10" fill={C.muted}>endothelial cell</text>
          {/* transporters & pumps */}
          {(mol.how === 'transporter' || mol.how === 'transcytosis') && (
            <g>
              <rect x={LANE_X - 9} y={ENDO_TOP - 6} width="18" height="12" rx="4" fill={C.immune} />
              <rect x={LANE_X - 9} y={ENDO_BOT - 6} width="18" height="12" rx="4" fill={C.immune} />
              <text x={LANE_X + 14} y={ENDO_TOP + 4} fontSize="10" fill={C.immune} fontWeight="600">{mol.via}</text>
            </g>
          )}
          {mol.how === 'efflux' && (
            <g>
              <rect x={LANE_X + 61} y={ENDO_TOP - 6} width="18" height="12" rx="4" fill={C.cognition} />
              <text x={LANE_X + 84} y={ENDO_TOP + 4} fontSize="10" fill={C.cognition} fontWeight="600">P-gp pump</text>
            </g>
          )}

          {/* basement membrane, pericyte, astrocyte end-foot */}
          <rect x="0" y={ENDO_BOT} width="440" height="6" fill="#d8cdbb" />
          <ellipse cx="90" cy={ENDO_BOT + 14} rx="45" ry="9" fill="#c6b7d9" />
          <text x="60" y={ENDO_BOT + 36} fontSize="10" fill={C.muted}>pericyte</text>
          <path d={`M 280 ${ENDO_BOT + 6} q 40 20 110 0 l 0 14 q -60 18 -110 0 z`} fill="#cfe3d3" />
          <text x="300" y={ENDO_BOT + 42} fontSize="10" fill={C.muted}>astrocyte end-foot</text>

          <rect x="0" y={ENDO_BOT + 50} width="440" height={280 - ENDO_BOT - 50} fill="#eef1f6" />
          <text x="10" y="272" fontSize="11" fill={C.muted}>Brain</text>
          <circle cx="380" cy="250" r="12" fill="#c7d6ea" />

          {particles.map(p => (
            mol.how === 'transcytosis' && t > 0.25 && t < 0.75 ? (
              <g key={p.key}>
                <circle cx={p.x} cy={p.y} r="13" fill="#fff" stroke={C.immune} strokeWidth="1.5" />
                <circle cx={p.x} cy={p.y} r={6} fill={C.drug} />
              </g>
            ) : (
              <circle key={p.key} cx={p.x} cy={p.y} r={big ? 8 : 5} fill={big ? C.drug : C.neuron} opacity={p.o} />
            )
          ))}
        </svg>
      </div>
      <InfoPanel title={`${mol.name} · ${mol.mw} · ${t === 1 ? outcome : '…'}`} color={C.neuron}>
        {mol.text}{' '}
        <RichText text={mol.how === 'trace' ? '[@pardridge2005,bbb_shuttle2020]' : mol.how === 'transcytosis' ? '[@bbb_shuttle2020]' : '[@abbott2010]'} />
      </InfoPanel>
    </VisualFrame>
  );
}
