import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Drift, Hotspot, Lights, Tube } from '../three-helpers';
import { X, rng } from '../util';

// Stylised excitatory synapse onto a dendritic spine (~1 µm across).
// Every few seconds: Ca²⁺ enters, a vesicle fuses, transmitter crosses the
// cleft and lights up receptors.
const CYCLE = 4.5;
const CLEFT_TOP = 0.55;
const CLEFT_BOT = 0.25;
const N_TX = 70;

export default function SynapseScene({ level, onHotspot }) {
  const r = useMemo(() => rng(5), []);
  const vesicles = useMemo(() => {
    const out = [];
    while (out.length < 34) {
      const p = new THREE.Vector3((r() - 0.5) * 2.8, 0.8 + r() * 2.6, (r() - 0.5) * 2.8);
      if (p.clone().sub(new THREE.Vector3(0, 2.25, 0)).multiply(new THREE.Vector3(1 / 1.9, 1 / 1.7, 1 / 1.9)).length() < 0.92) out.push(p.toArray());
    }
    return out;
  }, [r]);
  const receptors = useMemo(() => {
    const out = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = 0.35 + (i % 3) * 0.28;
      out.push([Math.cos(a) * rad, CLEFT_BOT - 0.02, Math.sin(a) * rad]);
    }
    return out;
  }, []);
  const oligomers = useMemo(() => [[-2.2, 0.4, 0.9], [2.0, 0.6, -1.1], [1.6, 0.3, 1.6]], []);

  const fusing = useRef();
  const tx = useRef();
  const ca = useRef();
  const recMats = useRef([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const txSeeds = useMemo(() => Array.from({ length: N_TX }, () => [r() * Math.PI * 2, r(), r()]), [r]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime % CYCLE;
    // 1. Ca²⁺ influx (0–0.6 s)
    if (ca.current) {
      for (let i = 0; i < 24; i++) {
        const side = i % 2 ? 1 : -1;
        const k = Math.min(1, t / 0.6);
        dummy.position.set(side * (0.6 + (i % 4) * 0.04), 0.5 + k * (0.45 + (i % 5) * 0.08), ((i % 6) - 2.5) * 0.12);
        dummy.scale.setScalar(t < 1.2 ? 1 : 0);
        dummy.updateMatrix();
        ca.current.setMatrixAt(i, dummy.matrix);
      }
      ca.current.instanceMatrix.needsUpdate = true;
    }
    // 2. a docked vesicle fuses (0.5–1.0 s)
    if (fusing.current) {
      const k = THREE.MathUtils.clamp((t - 0.5) / 0.5, 0, 1);
      fusing.current.position.y = 0.95 - k * 0.3;
      fusing.current.scale.setScalar(t > 1.0 && t < CYCLE - 0.4 ? 0.0001 : 1 - k * 0.4);
    }
    // 3. transmitter diffuses across the cleft and binds (1.0–3.2 s)
    let bound = 0;
    if (tx.current) {
      for (let i = 0; i < N_TX; i++) {
        const [a, s1, s2] = txSeeds[i];
        const k = THREE.MathUtils.clamp((t - 1.0) / 0.9, 0, 1);
        const spread = 0.15 + k * (0.4 + s1 * 0.8);
        const y = CLEFT_TOP - k * (CLEFT_TOP - CLEFT_BOT) * (0.6 + s2 * 0.4);
        const visible = t > 1.0 && t < 3.2 + s2 * 0.6;
        dummy.position.set(Math.cos(a) * spread, y, Math.sin(a) * spread);
        dummy.scale.setScalar(visible ? 1 : 0);
        dummy.updateMatrix();
        tx.current.setMatrixAt(i, dummy.matrix);
        if (visible && k > 0.8) bound++;
      }
      tx.current.instanceMatrix.needsUpdate = true;
    }
    const glow = Math.min(1, bound / 30);
    recMats.current.forEach(m => { if (m) m.emissiveIntensity = 0.15 + glow * 1.2; });
  });

  const anchors = { oligomer: oligomers[0], receptor: [0, CLEFT_BOT - 0.15, 0.9] };

  return (
    <group position={[0, -0.6, 0]}>
      <Lights />
      {/* presynaptic bouton + incoming axon */}
      <mesh position={[0, 2.25, 0]} scale={[1.9, 1.7, 1.9]}>
        <sphereGeometry args={[1, 40, 40]} />
        <meshStandardMaterial color={X.neuron} transparent opacity={0.22} roughness={0.3} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <Tube points={[[0, 3.7, 0], [0.4, 5.2, 0.2], [1.2, 6.4, 0]]} radius={0.45} color={X.neuron} opacity={0.25} />
      {vesicles.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.16, 14, 14]} />
          <meshStandardMaterial color="#e8f0ff" emissive="#7aa7e8" emissiveIntensity={0.25} />
        </mesh>
      ))}
      <mesh ref={fusing} position={[0, 0.95, 0]}>
        <sphereGeometry args={[0.16, 14, 14]} />
        <meshStandardMaterial color="#ffffff" emissive={X.highlight} emissiveIntensity={0.5} />
      </mesh>
      {/* mitochondrion */}
      <mesh position={[0.9, 2.7, -0.4]} rotation={[0.3, 0.4, 1.2]}>
        <capsuleGeometry args={[0.28, 0.9, 8, 16]} />
        <meshStandardMaterial color="#d98a6a" roughness={0.6} />
      </mesh>
      {/* Ca²⁺ channels */}
      {[-1, 1].map(s => (
        <mesh key={s} position={[s * 0.6, 0.64, 0]} rotation={[0, 0, s * 0.35]}>
          <cylinderGeometry args={[0.08, 0.08, 0.2, 10]} />
          <meshStandardMaterial color={X.calcium} />
        </mesh>
      ))}
      <instancedMesh ref={ca} args={[null, null, 24]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshBasicMaterial color={X.calcium} />
      </instancedMesh>

      {/* transmitter */}
      <instancedMesh ref={tx} args={[null, null, N_TX]}>
        <sphereGeometry args={[0.03, 6, 6]} />
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>

      {/* postsynaptic spine: head, neck, dendrite shaft */}
      <mesh position={[0, -0.9, 0]} scale={[1.5, 1.15, 1.5]}>
        <sphereGeometry args={[1, 40, 40]} />
        <meshStandardMaterial color={X.neuronDeep} transparent opacity={0.3} roughness={0.3} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -2.6, 0]}>
        <cylinderGeometry args={[0.28, 0.35, 1.4, 20]} />
        <meshStandardMaterial color={X.neuronDeep} transparent opacity={0.35} />
      </mesh>
      <Tube points={[[-5, -3.6, 0], [0, -3.5, 0], [5, -3.7, 0.3]]} radius={0.7} color={X.neuronDeep} opacity={0.35} radial={20} />
      {/* postsynaptic density + receptors */}
      <mesh position={[0, CLEFT_BOT - 0.08, 0]}>
        <cylinderGeometry args={[1.05, 1.05, 0.06, 40]} />
        <meshStandardMaterial color="#2c3e56" />
      </mesh>
      {receptors.map((p, i) => (
        <mesh key={i} position={p}>
          <cylinderGeometry args={[0.06, 0.07, 0.16, 10]} />
          <meshStandardMaterial ref={el => (recMats.current[i] = el)} color={X.receptor} emissive={X.receptor} emissiveIntensity={0.15} />
        </mesh>
      ))}

      {/* Aβ oligomers floating near the synapse */}
      {oligomers.map((p, i) => (
        <Drift key={i} position={p} seed={i}>
          {Array.from({ length: 6 }, (_, k) => {
            const a = (k / 6) * Math.PI * 2;
            return (
              <mesh key={k} position={[Math.cos(a) * 0.12, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.12]}>
                <sphereGeometry args={[0.07, 10, 10]} />
                <meshStandardMaterial color={X.amyloid} emissive={X.amyloid} emissiveIntensity={0.4} />
              </mesh>
            );
          })}
        </Drift>
      ))}

      {level.hotspots.map(h => (
        <Hotspot
          key={h.id}
          position={anchors[h.id]}
          label={h.label}
          kind={h.to ? 'zoom' : 'topic'}
          onClick={() => onHotspot(h, [anchors[h.id][0], anchors[h.id][1] - 0.6, anchors[h.id][2]])}
        />
      ))}
    </group>
  );
}
