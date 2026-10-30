import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Hotspot, Lights, Tube } from '../three-helpers';
import { X } from '../util';

// A microtubule (13 protofilaments of α/β-tubulin, ~25 nm wide) inside an axon,
// with tau bound along it and a kinesin carrying a vesicle. 1 unit ≈ 10 nm.
const PF = 13;
const R = 1.1;
const MONO = 0.4; // 4 nm per tubulin monomer
const LEN = 30; // monomers per protofilament (~120 nm)
const X0 = -6;
const FRAY_FROM = 21; // monomers past this peel away when tau is lost

const TAU = [
  { pf: 0, start: 3 }, { pf: 4, start: 8 }, { pf: 9, start: 5 }, { pf: 2, start: 14 },
  { pf: 7, start: 17 }, { pf: 11, start: 12 }, { pf: 5, start: 22 }, { pf: 12, start: 24 },
];

function monomerPos(pf, i, fray) {
  const a = (pf / PF) * Math.PI * 2;
  const x = X0 + i * MONO + (pf * 3 * MONO) / PF;
  let r = R;
  let xx = x;
  if (fray > 0 && i >= FRAY_FROM) {
    // protofilaments curl outward ("ram's horns") as the lattice falls apart
    const k = (i - FRAY_FROM) * fray;
    r = R + k * k * 0.06;
    xx = x - k * k * 0.012;
  }
  return [xx, Math.cos(a) * r, Math.sin(a) * r];
}

export function MicrotubuleControls({ state, setState }) {
  const phos = state.phos ?? 0;
  return (
    <div>
      <label style={{ fontSize: 12, color: '#9fb2c6', display: 'block', marginBottom: 4 }}>
        Tau phosphorylation: <strong style={{ color: '#fff' }}>{phos < 35 ? 'normal' : phos < 70 ? 'elevated' : 'hyperphosphorylated'}</strong>
      </label>
      <input type="range" min={0} max={100} value={phos} onChange={e => setState({ phos: Number(e.target.value) })} style={{ width: '100%', accentColor: '#b07ae0' }} />
      <div style={{ fontSize: 12, color: '#9fb2c6', marginTop: 4 }}>
        {phos < 35
          ? 'Tau holds the lattice together and cargo moves freely.'
          : phos < 70
            ? 'Phosphates (orange) loosen tau\'s grip; some molecules let go.'
            : 'Tau has detached. The microtubule end frays apart and transport stalls.'}
      </div>
    </div>
  );
}

export default function MicrotubuleScene({ level, state, onHotspot }) {
  const phos = state.phos ?? 0;
  const target = useRef(phos);
  useEffect(() => { target.current = phos; }, [phos]);
  const cur = useRef(phos);

  const inst = useRef();
  const tauRefs = useRef([]);
  const motor = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colors = useMemo(() => [new THREE.Color('#cdd9ea'), new THREE.Color('#8fa9cc')], []);

  useEffect(() => {
    if (!inst.current) return;
    let k = 0;
    for (let pf = 0; pf < PF; pf++) for (let i = 0; i < LEN; i++) inst.current.setColorAt(k++, colors[i % 2]);
    inst.current.instanceColor.needsUpdate = true;
  }, [colors]);

  useFrame(({ clock }, dt) => {
    cur.current += (target.current - cur.current) * Math.min(1, dt * 2.5);
    const p = cur.current / 100;
    const fray = THREE.MathUtils.clamp((p - 0.55) / 0.35, 0, 1);
    // tubulin lattice
    if (inst.current) {
      let k = 0;
      for (let pf = 0; pf < PF; pf++) {
        for (let i = 0; i < LEN; i++) {
          dummy.position.set(...monomerPos(pf, i, fray));
          dummy.scale.setScalar(fray > 0.9 && i > LEN - 3 && pf % 3 === 0 ? 0 : 1);
          dummy.updateMatrix();
          inst.current.setMatrixAt(k++, dummy.matrix);
        }
      }
      inst.current.instanceMatrix.needsUpdate = true;
    }
    // tau: each molecule lets go at its own threshold and drifts off
    tauRefs.current.forEach((g, idx) => {
      if (!g) return;
      const threshold = 0.3 + (idx % 5) * 0.12;
      const off = THREE.MathUtils.clamp((p - threshold) / 0.2, 0, 1);
      const a = (TAU[idx].pf / PF) * Math.PI * 2;
      g.position.set(Math.sin(clock.elapsedTime * 0.5 + idx) * 0.3 * off, Math.cos(a) * off * 2.2, Math.sin(a) * off * 2.2);
      g.rotation.x = off * Math.sin(idx) * 0.8;
      g.children.forEach(c => { if (c.userData.phos) c.visible = p > 0.25 + (c.userData.phos % 3) * 0.08; });
    });
    // kinesin walks along the top protofilament; it stalls at the frayed end
    if (motor.current) {
      const stop = fray > 0.2 ? X0 + FRAY_FROM * MONO - 1 : X0 + LEN * MONO + 1;
      const span = stop - (X0 - 1);
      const x = X0 - 1 + ((clock.elapsedTime * 0.9) % 6) / 6 * (span + 4);
      motor.current.position.x = Math.min(x, stop);
      motor.current.children[0].rotation.z = Math.sin(clock.elapsedTime * 8) * 0.35;
    }
  });

  const tauPts = t => {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const [x, y, z] = monomerPos(t.pf, t.start + i * 0.6, 0);
      const s = 1 + 0.2 / R;
      pts.push([x, y * s, z * s]);
    }
    return pts;
  };

  const anchors = { tau: [X0 + 9 * MONO, 1.6, 0.6] };

  return (
    <group>
      <Lights />
      <fog attach="fog" args={[X.bg, 16, 34]} />
      <instancedMesh ref={inst} args={[null, null, PF * LEN]}>
        <sphereGeometry args={[0.2, 14, 14]} />
        <meshStandardMaterial roughness={0.5} />
      </instancedMesh>

      {TAU.map((t, i) => (
        <group key={i} ref={el => (tauRefs.current[i] = el)}>
          <Tube points={tauPts(t)} radius={0.07} color={X.tau} emissive={X.tau} radial={6} />
          {/* disordered projection domain sticking out */}
          <Tube
            points={(() => {
              const [x, y, z] = tauPts(t)[0];
              const n = new THREE.Vector3(0, y, z).normalize();
              return [[x, y, z], [x - 0.3, y + n.y * 0.7, z + n.z * 0.7], [x + 0.2, y + n.y * 1.3, z + n.z * 1.3], [x - 0.1, y + n.y * 1.8, z + n.z * 1.8]];
            })()}
            radius={0.03}
            color={X.tau}
            radial={5}
            opacity={0.7}
          />
          {[0, 1, 2, 3, 4].map(k => {
            const pts = tauPts(t);
            const [x, y, z] = pts[Math.min(pts.length - 1, 1 + k * 2)];
            return (
              <mesh key={k} position={[x, y * 1.12, z * 1.12]} userData={{ phos: k + 1 }} visible={false}>
                <sphereGeometry args={[0.09, 10, 10]} />
                <meshStandardMaterial color={X.highlight} emissive={X.highlight} emissiveIntensity={0.6} />
              </mesh>
            );
          })}
        </group>
      ))}

      {/* kinesin + vesicle cargo riding on top */}
      <group ref={motor} position={[X0, 0, 0]}>
        <group position={[0, R + 0.3, 0]}>
          <mesh position={[-0.2, 0, 0]}><sphereGeometry args={[0.18, 12, 12]} /><meshStandardMaterial color="#7fd0c0" /></mesh>
          <mesh position={[0.2, 0, 0]}><sphereGeometry args={[0.18, 12, 12]} /><meshStandardMaterial color="#7fd0c0" /></mesh>
        </group>
        <Tube points={[[0, R + 0.4, 0], [0.1, R + 1.6, 0], [0, R + 2.6, 0]]} radius={0.05} color="#7fd0c0" />
        <mesh position={[0, R + 4.0, 0]}>
          <sphereGeometry args={[1.5, 32, 32]} />
          <meshStandardMaterial color="#f2e2c6" transparent opacity={0.75} roughness={0.4} />
        </mesh>
      </group>

      {level.hotspots.map(h => (
        <Hotspot key={h.id} position={anchors[h.id]} label={h.label} onClick={() => onHotspot(h, anchors[h.id])} />
      ))}
    </group>
  );
}
