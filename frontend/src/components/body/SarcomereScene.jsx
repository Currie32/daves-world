import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SARCOMERE, sarcomereLength } from '../../lib/body/sarcomere';

// Heart muscle up close: two sarcomeres in series (Z-disc | sarcomere |
// Z-disc | sarcomere | Z-disc), healthy above and now below. Their length
// follows each heart's left-ventricle volume through the one-fibre model
// (lib/body/sarcomere.js); thin (actin) filaments slide over thick (myosin)
// filaments. Myosin heads light up while the model's activation is high
// (timing only). Filament thickness and spacing are exaggerated so they can
// be seen; lengths are to scale.

const S = 1.6; // scene units per µm along the fibre
const THICK = SARCOMERE.THICK_UM * S;
const THIN = SARCOMERE.THIN_UM * S;
const BARE = 0.16 * S; // myosin's head-free middle (approximate)

// cross-section lattice (exaggerated): thick filaments on a hexagon, thin between
const LATTICE = (() => {
  const thick = [[0, 0]];
  for (let k = 0; k < 6; k++) thick.push([Math.cos((k * Math.PI) / 3) * 0.32, Math.sin((k * Math.PI) / 3) * 0.32]);
  const thin = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + Math.PI / 6;
    thin.push([Math.cos(a) * 0.185, Math.sin(a) * 0.185]);
    thin.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5]);
  }
  return { thick, thin };
})();

function Thick({ heads }) {
  const headPos = useMemo(() => {
    const out = [];
    for (let x = -THICK / 2 + 0.05; x < THICK / 2; x += 0.12) {
      if (Math.abs(x) < BARE / 2) continue;
      for (let a = 0; a < 3; a++) out.push([x, (a * 2 * Math.PI) / 3 + x * 7]);
    }
    return out;
  }, []);
  return (
    <group>
      {LATTICE.thick.map(([y, z], i) => (
        <group key={i} position={[0, y, z]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.045, 0.045, THICK, 10]} />
            <meshStandardMaterial color="#8a5cb8" roughness={0.6} />
          </mesh>
          {headPos.map(([x, a], j) => (
            <mesh key={j} position={[x, Math.cos(a) * 0.07, Math.sin(a) * 0.07]} material={heads}>
              <sphereGeometry args={[0.03, 6, 6]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

// thin filaments leaving a Z-disc to one side (+1) or the other (−1)
function Thin({ side }) {
  return (
    <group>
      {LATTICE.thin.map(([y, z], i) => (
        <mesh key={i} position={[(side * THIN) / 2, y, z]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, THIN, 8]} />
          <meshStandardMaterial color="#9fb0c0" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function ZDisc() {
  return (
    <mesh rotation={[0, Math.PI / 2, 0]}>
      <cylinderGeometry args={[0.62, 0.62, 0.05, 6]} />
      <meshStandardMaterial color="#3a4654" roughness={0.7} />
    </mesh>
  );
}

function Myofibril({ y, getSample, vRef }) {
  const z = useRef([]);
  const thick = useRef([]);
  const heads = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c9a3e8', emissive: '#ffd36b', emissiveIntensity: 0 }), []);
  const headsRef = useRef(heads);

  useFrame(() => {
    const s = getSample();
    const vr = vRef();
    if (!s || !vr) return;
    const L = sarcomereLength(s.v_lv, vr) * S;
    // Z-discs at −L, 0, +L; sarcomere centres at ±L/2
    [-L, 0, L].forEach((x, i) => { if (z.current[i]) z.current[i].position.x = x; });
    [-L / 2, L / 2].forEach((x, i) => { if (thick.current[i]) thick.current[i].position.x = x; });
    headsRef.current.emissiveIntensity = s.activation > 0.5 ? 0.9 : 0;
  });

  return (
    <group position={[0, y, 0]} rotation={[0.35, 0, 0]}>
      {[0, 1, 2].map(i => (
        <group key={i} ref={m => { z.current[i] = m; }}>
          <ZDisc />
          {i > 0 && <Thin side={-1} />}
          {i < 2 && <Thin side={1} />}
        </group>
      ))}
      {[0, 1].map(i => (
        <group key={i} ref={m => { thick.current[i] = m; }}>
          <Thick heads={heads} />
        </group>
      ))}
    </group>
  );
}

/** props: getNow, getHealthy (samples), vRef () => healthy end-diastolic volume (mL). */
export default function SarcomereScene({ getNow, getHealthy, vRef }) {
  return (
    <group>
      <Myofibril y={1.7} getSample={getHealthy} vRef={vRef} />
      <Myofibril y={-1.7} getSample={getNow} vRef={vRef} />
    </group>
  );
}
