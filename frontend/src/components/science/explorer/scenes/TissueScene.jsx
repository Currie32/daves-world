import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Hotspot, Lights, Tube } from '../three-helpers';
import { X, rng } from '../util';

// A stylised block of Alzheimer's CA1 tissue (~0.3 mm across). Units: 1 ≈ 30 µm.

function makeNeurons() {
  const r = rng(11);
  const out = [];
  const xs = [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2];
  xs.forEach((x, i) => {
    const z = (r() - 0.5) * 3;
    const y = -1.6 + (r() - 0.5) * 0.4;
    const lean = (r() - 0.5) * 0.6;
    const apical = [[x, y + 0.4, z], [x + lean * 0.3, y + 1.8, z], [x + lean * 0.7, y + 3.2, z + 0.2], [x + lean, y + 4.6, z]];
    const obliques = [1, 2].map(k => {
      const base = apical[k];
      const dir = r() > 0.5 ? 1 : -1;
      return [base, [base[0] + dir * 0.6, base[1] + 0.5, base[2] + (r() - 0.5) * 0.6], [base[0] + dir * 1.1, base[1] + 0.8, base[2] + (r() - 0.5)]];
    });
    const basals = Array.from({ length: 4 }, (_, k) => {
      const a = (k / 4) * Math.PI * 2 + r();
      return [[x, y - 0.2, z], [x + Math.cos(a) * 0.6, y - 0.8, z + Math.sin(a) * 0.6], [x + Math.cos(a) * 1.1, y - 1.4 - r() * 0.4, z + Math.sin(a) * 1.1]];
    });
    out.push({ pos: [x, y, z], apical, obliques, basals, tangle: i === 1 || i === 5 });
  });
  return out;
}

function Neuron({ n }) {
  return (
    <group>
      <mesh position={n.pos}>
        <coneGeometry args={[0.32, 0.95, 16]} />
        <meshStandardMaterial color={X.neuron} roughness={0.5} transparent opacity={n.tangle ? 0.55 : 0.9} emissive={X.neuronDeep} emissiveIntensity={0.25} />
      </mesh>
      <Tube points={n.apical} radius={0.07} color={X.neuron} />
      {n.obliques.map((p, i) => <Tube key={i} points={p} radius={0.035} color={X.neuron} />)}
      {n.basals.map((p, i) => <Tube key={i} points={p} radius={0.04} color={X.neuron} />)}
      {/* axon heading down */}
      <Tube points={[[n.pos[0], n.pos[1] - 0.4, n.pos[2]], [n.pos[0] + 0.1, n.pos[1] - 2, n.pos[2]], [n.pos[0], n.pos[1] - 3.2, n.pos[2] + 0.3]]} radius={0.025} color="#9cc0ea" />
      {n.tangle && (
        <group>
          <Tube
            points={[[n.pos[0] - 0.08, n.pos[1] - 0.25, n.pos[2]], [n.pos[0] + 0.1, n.pos[1], n.pos[2] + 0.05], [n.pos[0] - 0.06, n.pos[1] + 0.3, n.pos[2]], [n.pos[0] + 0.03, n.pos[1] + 1.1, n.pos[2]]]}
            radius={0.06}
            color={X.tau}
            emissive={X.tau}
          />
          <Tube
            points={[[n.pos[0] + 0.1, n.pos[1] - 0.2, n.pos[2] - 0.05], [n.pos[0] - 0.08, n.pos[1] + 0.15, n.pos[2] + 0.05], [n.pos[0] + 0.05, n.pos[1] + 0.6, n.pos[2]]]}
            radius={0.045}
            color={X.tau}
            emissive={X.tau}
          />
        </group>
      )}
    </group>
  );
}

function Plaque({ pos, seed, size = 1 }) {
  const parts = useMemo(() => {
    const r = rng(seed);
    const fibrils = Array.from({ length: 34 }, () => {
      const dir = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      const len = (0.35 + r() * 0.45) * size;
      return [[0, 0, 0], dir.clone().multiplyScalar(len * 0.5).toArray(), dir.clone().multiplyScalar(len).add(new THREE.Vector3((r() - 0.5) * 0.15, (r() - 0.5) * 0.15, 0)).toArray()];
    });
    const dots = Array.from({ length: 40 }, () => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar((0.4 + r() * 0.5) * size).toArray());
    return { fibrils, dots };
  }, [seed, size]);
  return (
    <group position={pos}>
      <mesh>
        <icosahedronGeometry args={[0.28 * size, 2]} />
        <meshStandardMaterial color="#b98a20" emissive={X.amyloid} emissiveIntensity={0.35} roughness={0.8} flatShading />
      </mesh>
      {parts.fibrils.map((p, i) => <Tube key={i} points={p} radius={0.018 * size} radial={5} color={X.amyloid} emissive={X.amyloid} />)}
      {parts.dots.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.03 * size, 6, 6]} />
          <meshStandardMaterial color={X.amyloid} emissive={X.amyloid} emissiveIntensity={0.4} />
        </mesh>
      ))}
      <mesh>
        <sphereGeometry args={[0.95 * size, 20, 20]} />
        <meshStandardMaterial color={X.amyloid} transparent opacity={0.07} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Microglia({ pos, seed, hug }) {
  const procs = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: 9 }, () => {
      const dir = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize();
      const len = hug ? 0.35 + r() * 0.25 : 0.6 + r() * 0.5;
      const mid = dir.clone().multiplyScalar(len * 0.5).add(new THREE.Vector3((r() - 0.5) * 0.2, (r() - 0.5) * 0.2, (r() - 0.5) * 0.2));
      const end = dir.clone().multiplyScalar(len);
      const branch = end.clone().add(new THREE.Vector3((r() - 0.5) * 0.4, (r() - 0.5) * 0.4, (r() - 0.5) * 0.4));
      return [[[0, 0, 0], mid.toArray(), end.toArray()], [mid.toArray(), branch.toArray()]];
    });
  }, [seed, hug]);
  const ref = useRef();
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = Math.sin(clock.elapsedTime * 0.4 + seed) * 0.15;
  });
  return (
    <group position={pos} ref={ref}>
      <mesh>
        <sphereGeometry args={[hug ? 0.2 : 0.15, 16, 16]} />
        <meshStandardMaterial color={X.microglia} emissive={X.microglia} emissiveIntensity={0.3} />
      </mesh>
      {procs.map((p, i) => (
        <group key={i}>
          <Tube points={p[0]} radius={0.022} radial={5} color={X.microglia} />
          <Tube points={p[1]} radius={0.014} radial={5} color={X.microglia} />
        </group>
      ))}
    </group>
  );
}

function Capillary() {
  const path = useMemo(() => [[-6, 2.2, -2.6], [-2, 1.6, -1.6], [1.5, 2.3, -2.2], [6, 1.8, -1.2]], []);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), [path]);
  const cells = useRef([]);
  useFrame(({ clock }) => {
    cells.current.forEach((m, i) => {
      if (!m) return;
      const t = (clock.elapsedTime * 0.05 + i / 9) % 1;
      m.position.copy(curve.getPointAt(t));
      m.lookAt(curve.getPointAt(Math.min(1, t + 0.01)));
    });
  });
  return (
    <group>
      <Tube points={path} radius={0.3} color={X.vessel} emissive={X.vessel} opacity={0.45} radial={20} segments={80} />
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} ref={el => (cells.current[i] = el)}>
          <cylinderGeometry args={[0.17, 0.17, 0.06, 16]} />
          <meshStandardMaterial color={X.blood} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function Astrocyte({ pos, seed, reach }) {
  const procs = useMemo(() => {
    const r = rng(seed);
    const list = Array.from({ length: 10 }, () => {
      const dir = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      return [[0, 0, 0], dir.clone().multiplyScalar(0.5).toArray(), dir.clone().multiplyScalar(0.9 + r() * 0.4).toArray()];
    });
    // processes reaching to the capillary, ending in end-feet
    const feet = reach.map(t => [[0, 0, 0], [(t[0] - pos[0]) * 0.5, (t[1] - pos[1]) * 0.6, (t[2] - pos[2]) * 0.5], [t[0] - pos[0], t[1] - pos[1], t[2] - pos[2]]]);
    return { list, feet };
  }, [seed, reach, pos]);
  return (
    <group position={pos}>
      <mesh>
        <sphereGeometry args={[0.16, 14, 14]} />
        <meshStandardMaterial color={X.astrocyte} />
      </mesh>
      {procs.list.map((p, i) => <Tube key={i} points={p} radius={0.018} radial={5} color={X.astrocyte} opacity={0.8} />)}
      {procs.feet.map((p, i) => (
        <group key={i}>
          <Tube points={p} radius={0.03} radial={6} color={X.astrocyte} />
          <mesh position={p[2]}>
            <sphereGeometry args={[0.14, 12, 12]} />
            <meshStandardMaterial color={X.astrocyte} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export default function TissueScene({ level, onHotspot }) {
  const neurons = useMemo(() => makeNeurons(), []);
  const anchors = {
    neuron: [neurons[3].pos[0], neurons[3].pos[1] + 0.3, neurons[3].pos[2]],
    tangle: [neurons[5].pos[0], neurons[5].pos[1] + 0.6, neurons[5].pos[2]],
    plaque: [-2.1, 0.6, 1.2],
    microglia: [2.2, -0.2, 1.6],
    capillary: [-2, 1.6, -1.6],
  };
  return (
    <group>
      <Lights />
      <fog attach="fog" args={[X.bg, 14, 30]} />
      {neurons.map((n, i) => <Neuron key={i} n={n} />)}
      <Plaque pos={[-2.1, 0.6, 1.2]} seed={3} size={1.1} />
      <Plaque pos={[3.4, 1.2, 0.6]} seed={8} size={0.8} />
      <Plaque pos={[0.7, -0.2, -1.4]} seed={21} size={0.6} />
      <Microglia pos={[-1.35, 0.4, 1.55]} seed={4} hug />
      <Microglia pos={[-2.6, 1.1, 0.4]} seed={5} hug />
      <Microglia pos={[2.2, -0.2, 1.6]} seed={6} />
      <Microglia pos={[-4.5, 0.8, -0.8]} seed={7} />
      <Capillary />
      <Astrocyte pos={[0.2, 0.7, -0.4]} seed={9} reach={[[-0.2, 1.75, -1.75], [1.2, 2.0, -2.0]]} />
      <Astrocyte pos={[-3.5, 0.6, -0.6]} seed={10} reach={[[-3.6, 1.95, -2.0]]} />
      {level.hotspots.map(h => (
        <Hotspot key={h.id} position={anchors[h.id]} label={h.label} kind={h.to ? 'zoom' : 'topic'} onClick={() => onHotspot(h, anchors[h.id])} />
      ))}
    </group>
  );
}
