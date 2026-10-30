import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Hotspot, Lights, Tube } from '../three-helpers';
import { X } from '../util';

// A real human CA1 pyramidal neuron (NeuroMorpho.Org; Benavides-Piccione et al.
// 2019). 1 unit = 50 µm. Dendrite radii are exaggerated ×3 so they're visible.
const S = 1 / 50;

function buildGeometry(sections, type) {
  const geoms = [];
  for (const sec of sections) {
    if (sec.t !== type || sec.p.length < 2) continue;
    const pts = sec.p.map(p => new THREE.Vector3(p[0] * S, p[1] * S, p[2] * S));
    // drop duplicate consecutive points (they break tube frames)
    const clean = pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 1e-4);
    if (clean.length < 2) continue;
    const r = Math.max(0.012, (sec.p.reduce((a, p) => a + p[3], 0) / sec.p.length) * S * 3);
    const curve = new THREE.CatmullRomCurve3(clean);
    geoms.push(new THREE.TubeGeometry(curve, Math.min(200, clean.length * 2), r, 5, false));
  }
  return geoms.length ? mergeGeometries(geoms) : null;
}

export default function NeuronScene({ level, onHotspot }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/science/neurons/ca1-human.json').then(r => r.json()).then(d => alive && setData(d));
    return () => { alive = false; };
  }, []);

  const geoms = useMemo(() => {
    if (!data) return null;
    return { basal: buildGeometry(data.sections, 3), apical: buildGeometry(data.sections, 4) };
  }, [data]);

  // A point partway along an apical oblique dendrite, for the synapse marker.
  const synapsePoint = useMemo(() => {
    if (!data) return [0.8, 4, 0];
    const obliques = data.sections.filter(s => s.t === 4 && s.p.length > 30);
    const sec = obliques[Math.floor(obliques.length / 3)] || data.sections[0];
    const p = sec.p[Math.floor(sec.p.length / 2)];
    return [p[0] * S, p[1] * S, p[2] * S];
  }, [data]);

  // stylised axon heading down from the soma, with myelin and a travelling spike
  const axon = useMemo(() => [[0, -0.2, 0], [0.05, -1.5, 0.05], [-0.05, -3, 0], [0.1, -4.6, -0.1], [0, -6.2, 0]], []);
  const axonCurve = useMemo(() => new THREE.CatmullRomCurve3(axon.map(p => new THREE.Vector3(...p))), [axon]);
  const spike = useRef();
  useFrame(({ clock }) => {
    if (!spike.current) return;
    const t = (clock.elapsedTime * 0.35) % 1;
    spike.current.position.copy(axonCurve.getPointAt(t));
    spike.current.material.opacity = t < 0.95 ? 0.9 : 0;
  });

  const anchors = { synapse: synapsePoint, axon: [0.05, -2.6, 0], nucleus: [0, 0, 0] };

  return (
    <group position={[0, -2.5, 0]}>
      <Lights />
      {geoms?.basal && (
        <mesh geometry={geoms.basal}>
          <meshStandardMaterial color={X.neuronDeep} roughness={0.5} emissive={X.neuronDeep} emissiveIntensity={0.2} />
        </mesh>
      )}
      {geoms?.apical && (
        <mesh geometry={geoms.apical}>
          <meshStandardMaterial color={X.neuron} roughness={0.5} emissive={X.neuronDeep} emissiveIntensity={0.2} />
        </mesh>
      )}
      {/* soma + nucleus */}
      <mesh>
        <sphereGeometry args={[0.32, 24, 24]} />
        <meshStandardMaterial color={X.neuron} transparent opacity={0.45} roughness={0.4} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.15, 20, 20]} />
        <meshStandardMaterial color="#d9e6ff" emissive="#8fb3ff" emissiveIntensity={0.5} />
      </mesh>
      {/* stylised axon */}
      <Tube points={axon} radius={0.035} color="#9cc0ea" segments={80} />
      {[0.22, 0.38, 0.54, 0.7, 0.86].map(t => {
        const p = axonCurve.getPointAt(t);
        return (
          <mesh key={t} position={p}>
            <capsuleGeometry args={[0.07, 0.6, 6, 12]} />
            <meshStandardMaterial color="#efe3c4" roughness={0.6} />
          </mesh>
        );
      })}
      <mesh ref={spike}>
        <sphereGeometry args={[0.1, 16, 16]} />
        <meshBasicMaterial color={X.highlight} transparent opacity={0.9} />
      </mesh>
      {!data && (
        <mesh>
          <sphereGeometry args={[0.4, 16, 16]} />
          <meshBasicMaterial color="#334" wireframe />
        </mesh>
      )}
      {level.hotspots.map(h => {
        const pos = anchors[h.id];
        const world = [pos[0], pos[1] - 2.5, pos[2]];
        return <Hotspot key={h.id} position={pos} label={h.label} onClick={() => onHotspot(h, world)} />;
      })}
    </group>
  );
}
