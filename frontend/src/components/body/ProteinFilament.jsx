import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { calciumState } from '../../lib/body/proteins';
import { PROTEIN_KINDS } from './proteinKinds';

// The human cardiac thin filament in its two published states (PDB 6KN7, no
// calcium; 6KN8, calcium bound), as C-alpha backbone tubes. Coordinates are
// real; which state is shown can follow the model's activation curve, but the
// model itself has no calcium or proteins.

const SCALE = 0.02; // scene units per Å: the 467 Å filament is ~9.3 units long

function chainTubes(chain) {
  const segs = [];
  let cur = [];
  for (let i = 0; i < chain.res.length; i++) {
    if (i && chain.res[i] - chain.res[i - 1] > 1) { segs.push(cur); cur = []; }
    cur.push(new THREE.Vector3(chain.xyz[3 * i], chain.xyz[3 * i + 1], chain.xyz[3 * i + 2]).multiplyScalar(SCALE));
  }
  segs.push(cur);
  const radius = (chain.kind === 'actin' ? 1.6 : 2.0) * SCALE;
  const geoms = segs.filter(s => s.length > 2).map(s => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(s), s.length * 3, radius, 6, false));
  return geoms.length ? mergeGeometries(geoms) : null;
}

// One merged geometry per protein kind, per state.
function buildState(state) {
  const byKind = {};
  for (const c of state.chains) {
    const g = chainTubes(c);
    if (g) (byKind[c.kind] ||= []).push(g);
  }
  return Object.fromEntries(Object.entries(byKind).map(([k, gs]) => [k, mergeGeometries(gs)]));
}

/**
 * mode: 'beat' (switch with the model's activation), 'low-calcium' or 'high-calcium'.
 * Tropomyosin from the state not shown is drawn as a faint ghost so its shift is visible.
 */
export default function ProteinFilament({ set, getLatest, mode }) {
  const built = useMemo(() => set && Object.fromEntries(set.states.map(s => [s.label, buildState(s)])), [set]);
  const groups = useRef({});
  const ghosts = useRef({});
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  useFrame(() => {
    const s = getLatest();
    const shown = modeRef.current === 'beat' ? (s ? calciumState(s.activation) : 'low-calcium') : modeRef.current;
    for (const [label, g] of Object.entries(groups.current)) if (g) g.visible = label === shown;
    for (const [label, g] of Object.entries(ghosts.current)) if (g) g.visible = label !== shown;
  });

  if (!built) return null;
  return (
    // filament axis (the structures' z) laid horizontally
    <group position={[0, -0.7, 0]} rotation={[0, Math.PI / 2, 0]}>
      {Object.entries(built).map(([label, kinds]) => (
        <group key={label}>
          <group ref={g => { groups.current[label] = g; }}>
            {Object.entries(kinds).map(([kind, geom]) => (
              <mesh key={kind} geometry={geom}>
                <meshStandardMaterial color={PROTEIN_KINDS[kind]?.color || '#888'} roughness={0.55} />
              </mesh>
            ))}
          </group>
          {kinds.tropomyosin && (
            <mesh ref={m => { ghosts.current[label] = m; }} geometry={kinds.tropomyosin}>
              <meshBasicMaterial color={PROTEIN_KINDS.tropomyosin.color} transparent opacity={0.18} depthWrite={false} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
