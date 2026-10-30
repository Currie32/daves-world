import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lights, Label } from '../three-helpers';

// A real structure from the Protein Data Bank: backbone traced as a smooth tube
// per chain, optionally with every heavy atom. Coordinates are in ångströms.

const cache = new Map();
function loadPdb(id) {
  if (!cache.has(id)) {
    cache.set(id, fetch(`https://files.rcsb.org/download/${id}.pdb`).then(r => {
      if (!r.ok) throw new Error(`RCSB ${r.status}`);
      return r.text();
    }));
  }
  return cache.get(id);
}

const ELEMENT_COLORS = { C: '#c8c8c8', N: '#4f7bff', O: '#ff5a4f', S: '#ffd84f' };

function parse(text) {
  const atoms = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('ATOM')) continue;
    if (line.slice(16, 17).trim() && line.slice(16, 17) !== 'A') continue; // first altloc only
    atoms.push({
      name: line.slice(12, 16).trim(),
      chain: line.slice(21, 22),
      res: parseInt(line.slice(22, 26), 10),
      x: parseFloat(line.slice(30, 38)),
      y: parseFloat(line.slice(38, 46)),
      z: parseFloat(line.slice(46, 54)),
      el: (line.slice(76, 78).trim() || line.slice(12, 14).trim()[0]).toUpperCase(),
    });
    if (line.startsWith('ENDMDL')) break;
  }
  return atoms;
}

export function ProteinControls({ state, setState }) {
  const mode = state.mode || 'ribbon';
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {['ribbon', 'atoms'].map(m => (
        <button
          key={m}
          onClick={() => setState({ mode: m })}
          style={{
            background: mode === m ? '#ffb27a' : 'transparent',
            color: mode === m ? '#111' : '#e8eef5',
            border: '1.5px solid #ffb27a',
            borderRadius: 999,
            padding: '3px 10px',
            fontSize: 13,
            cursor: 'pointer',
            fontFamily: 'var(--font-body)',
          }}
        >
          {m === 'ribbon' ? 'Backbone' : 'All atoms'}
        </button>
      ))}
    </div>
  );
}

export default function ProteinScene({ level, state }) {
  const [atoms, setAtoms] = useState(null);
  const [error, setError] = useState(false);
  const mode = state.mode || 'ribbon';
  const spin = useRef();

  useEffect(() => {
    let alive = true;
    loadPdb(level.pdb).then(t => alive && setAtoms(parse(t))).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [level.pdb]);

  const built = useMemo(() => {
    if (!atoms?.length) return null;
    const c = new THREE.Vector3();
    atoms.forEach(a => c.add(new THREE.Vector3(a.x, a.y, a.z)));
    c.divideScalar(atoms.length);
    let rad = 0;
    atoms.forEach(a => { rad = Math.max(rad, new THREE.Vector3(a.x, a.y, a.z).distanceTo(c)); });
    const scale = 5.5 / rad;
    const chains = [...new Set(atoms.map(a => a.chain))];
    const tubes = chains.map((ch, i) => {
      const ca = atoms.filter(a => a.chain === ch && a.name === 'CA');
      // split at chain breaks
      const segs = [];
      let cur = [];
      ca.forEach((a, k) => {
        if (k && a.res - ca[k - 1].res > 1) { segs.push(cur); cur = []; }
        cur.push(new THREE.Vector3(a.x, a.y, a.z).sub(c).multiplyScalar(scale));
      });
      segs.push(cur);
      const geoms = segs.filter(s => s.length > 2).map(s => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(s), s.length * 4, 0.9 * scale, 6, false));
      return { geom: geoms.length ? mergeGeometries(geoms) : null, color: new THREE.Color().setHSL((i / chains.length) * 0.85, 0.6, 0.62) };
    });
    const heavy = atoms.filter(a => a.el !== 'H').map(a => ({ p: new THREE.Vector3(a.x, a.y, a.z).sub(c).multiplyScalar(scale), el: a.el }));
    return { tubes, heavy, scale, nChains: chains.length, nAtoms: atoms.length };
  }, [atoms]);

  const inst = useRef();
  useEffect(() => {
    if (!inst.current || !built) return;
    const d = new THREE.Object3D();
    built.heavy.forEach((a, i) => {
      d.position.copy(a.p);
      d.updateMatrix();
      inst.current.setMatrixAt(i, d.matrix);
      inst.current.setColorAt(i, new THREE.Color(ELEMENT_COLORS[a.el] || '#ff8cf0'));
    });
    inst.current.instanceMatrix.needsUpdate = true;
    if (inst.current.instanceColor) inst.current.instanceColor.needsUpdate = true;
  }, [built, mode]);

  useFrame((_, dt) => { if (spin.current) spin.current.rotation.y += dt * 0.15; });

  return (
    <group>
      <Lights />
      {!built && (
        <Label center>
          <div style={{ color: '#9fb2c6', fontSize: 13, whiteSpace: 'nowrap' }}>
            {error ? 'Couldn\'t load the structure.' : `Loading ${level.pdb} from the Protein Data Bank…`}
          </div>
        </Label>
      )}
      {built && (
        <group ref={spin}>
          {mode === 'ribbon'
            ? built.tubes.map((t, i) => t.geom && (
              <mesh key={i} geometry={t.geom}>
                <meshStandardMaterial color={t.color} roughness={0.45} />
              </mesh>
            ))
            : (
              <instancedMesh ref={inst} args={[null, null, built.heavy.length]}>
                <sphereGeometry args={[1.5 * built.scale, 8, 8]} />
                <meshStandardMaterial roughness={0.5} />
              </instancedMesh>
            )}
        </group>
      )}
      {built && (
        <Label position={[0, -6.4, 0]} center>
          <div style={{ color: '#8597aa', fontSize: 11.5, whiteSpace: 'nowrap' }}>
            PDB {level.pdb} · {built.nChains} chains · {built.nAtoms.toLocaleString()} atoms
          </div>
        </Label>
      )}
    </group>
  );
}
