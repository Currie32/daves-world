import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chainSegments, elementColor, findBonds, fitLigand } from '../../lib/body/molecules';

// A drug-bound protein from the PDB, centred on the drug: each chain's
// C-alpha trace as a tube (the drug's target in a strong colour, other
// subunits muted) and the drug as ball-and-stick (heavy atoms in element
// colours, bonds between atoms closer than 1.9 Å; none to zinc). Real
// coordinates; the scene only scales and turns the structure slowly about
// the drug. The drug is drawn through the protein.

const MUTED = '#9aa7b8';
const UP = new THREE.Vector3(0, 1, 0);

function tubes(chains, scale, center, radius) {
  const geoms = [];
  for (const c of chains) {
    for (const seg of chainSegments(c)) {
      if (seg.length < 3) continue;
      const pts = seg.map(p => new THREE.Vector3((p[0] - center[0]) * scale, (p[1] - center[1]) * scale, (p[2] - center[2]) * scale));
      geoms.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, radius, 5, false));
    }
  }
  return geoms.length ? mergeGeometries(geoms) : null;
}

/**
 * props: mol (parsed structure, lib/body/molecules.js), spec (MOLECULES entry).
 */
export default function MoleculeScene({ mol, spec }) {
  const fit = useMemo(() => (mol ? fitLigand(mol, 4.5) : null), [mol]);
  const tubeRadius = fit ? 0.7 * fit.scale : 0.1;
  const built = useMemo(() => {
    if (!mol || !fit) return null;
    const main = mol.chains.filter(c => spec.mainKinds.includes(c.kind));
    const rest = mol.chains.filter(c => !spec.mainKinds.includes(c.kind));
    return { main: tubes(main, fit.scale, fit.center, tubeRadius), rest: tubes(rest, fit.scale, fit.center, tubeRadius * 0.8) };
  }, [mol, fit, spec, tubeRadius]);
  useEffect(() => () => { built?.main?.dispose(); built?.rest?.dispose(); }, [built]);

  // drug atoms and bonds in scene units
  const drug = useMemo(() => {
    if (!mol || !fit) return { atoms: [], bonds: [] };
    const atoms = [];
    const bonds = [];
    for (const l of mol.ligands) {
      const base = atoms.length;
      for (const a of l.atoms) atoms.push({ el: a.el, pos: new THREE.Vector3(...a.xyz.map((v, k) => (v - fit.center[k]) * fit.scale)) });
      for (const [i, j] of findBonds(l.atoms)) {
        const a = atoms[base + i].pos;
        const b = atoms[base + j].pos;
        const dir = b.clone().sub(a);
        bonds.push({
          mid: a.clone().add(b).multiplyScalar(0.5).toArray(),
          len: dir.length(),
          quat: new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()).toArray(),
        });
      }
    }
    return { atoms, bonds };
  }, [mol, fit]);

  const spin = useRef();
  useFrame((_, dt) => { if (spin.current) spin.current.rotation.y += dt * 0.15; });

  if (!built || !fit) return null;
  const atomR = 0.45 * fit.scale;
  const bondR = 0.15 * fit.scale;
  return (
    <group ref={spin}>
      {built.rest && (
        <mesh geometry={built.rest}>
          <meshStandardMaterial color={MUTED} roughness={0.6} transparent opacity={0.22} depthWrite={false} />
        </mesh>
      )}
      {built.main && (
        <mesh geometry={built.main}>
          <meshStandardMaterial color={spec.color} roughness={0.5} transparent opacity={0.5} depthWrite={false} />
        </mesh>
      )}
      {drug.bonds.map((b, i) => (
        <mesh key={`b${i}`} position={b.mid} quaternion={b.quat} renderOrder={5}>
          <cylinderGeometry args={[bondR, bondR, b.len, 8]} />
          <meshStandardMaterial color="#d6dbe0" roughness={0.5} depthTest={false} />
        </mesh>
      ))}
      {drug.atoms.map((a, i) => (
        <mesh key={`a${i}`} position={a.pos} renderOrder={6}>
          <sphereGeometry args={[atomR, 16, 12]} />
          <meshStandardMaterial color={elementColor(a.el)} emissive={elementColor(a.el)} emissiveIntensity={0.2} roughness={0.35} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}
