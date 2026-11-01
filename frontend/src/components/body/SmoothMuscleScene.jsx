import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rbcProfile } from '../../lib/body/rbc';
import { arterioleWalls } from '../../lib/body/arteriole';

// Two small arteries seen end-on, healthy (left) and now (right). Each wall
// is two layers of spindle-shaped smooth muscle cells (single nucleus)
// wrapped around the lumen (OpenStax A&P 2e §10.8), inside a thin
// endothelial lining. Contracted cells are drawn brighter and warmer
// (illustrative: "more calcium-calmodulin activity"). Sizes and thicknesses:
// lib/body/arteriole.js. Cell count, spacing and colours are illustrative.

const S = 0.1; // scene units per µm
const CELLS_PER_LAYER = 8;
const ROWS = 2; // cells in two planes along the vessel, so it reads as a tube
const ENDOTHELIUM_UM = 0.8;
const CELL_HALF_WIDTH_UM = 3; // along the vessel

// One spindle: an ellipse swept along an arc, tapering to a point at each end.
function spindle({ rMid, halfThick, halfWidth, a0, span, z, u0 = 0, u1 = 1, grow = 1 }) {
  const SEG = 16;
  const RING = 8;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= SEG; i++) {
    const u = u0 + (u1 - u0) * (i / SEG);
    const th = a0 + u * span;
    const taper = grow * Math.max(0.06, Math.sin(Math.PI * u) ** 0.7);
    const er = [Math.cos(th), Math.sin(th)];
    for (let j = 0; j < RING; j++) {
      const ph = (j / RING) * Math.PI * 2;
      const dr = Math.cos(ph) * halfThick * taper;
      const dz = Math.sin(ph) * halfWidth * taper;
      pos.push((rMid + dr) * er[0], (rMid + dr) * er[1], z + dz);
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < RING; j++) {
      const a = i * RING + j;
      const b = i * RING + ((j + 1) % RING);
      idx.push(a, b, a + RING, b, b + RING, a + RING);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// All the cells of one wall: two layers, staggered, plus their nuclei.
function wallGeometries(lumenR, wallUm) {
  const cells = [];
  const nuclei = [];
  const layerT = wallUm / 2;
  const step = (Math.PI * 2) / CELLS_PER_LAYER;
  for (let layer = 0; layer < 2; layer++) {
    const rMid = (lumenR + ENDOTHELIUM_UM + layerT * (layer + 0.5)) * S;
    for (let row = 0; row < ROWS; row++) {
      for (let k = 0; k < CELLS_PER_LAYER; k++) {
        const a0 = k * step + (layer ? step / 2 : 0) + (row ? step / 4 : 0);
        const p = {
          rMid,
          halfThick: (layerT / 2) * S,
          halfWidth: CELL_HALF_WIDTH_UM * S,
          a0,
          span: step * 1.35,
          z: (row - 0.5) * CELL_HALF_WIDTH_UM * 2.1 * S,
        };
        cells.push(spindle(p));
        nuclei.push(spindle({ ...p, u0: 0.38, u1: 0.62, grow: 1.12 }));
      }
    }
  }
  return { cells: mergeGeometries(cells), nuclei: mergeGeometries(nuclei) };
}

const RELAXED = new THREE.Color('#b9675a');
const CONTRACTED = new THREE.Color('#ff9a5c');

function Artery({ x, lumenR, wallUm, contraction, rbcCount, seed, getSample }) {
  const lumenKey = Math.round(lumenR * 100);
  const wallKey = Math.round(wallUm * 100);
  const geoms = useMemo(() => wallGeometries(lumenKey / 100, wallKey / 100), [lumenKey, wallKey]);
  useEffect(() => () => { geoms.cells.dispose(); geoms.nuclei.dispose(); }, [geoms]);

  const cellGeom = useMemo(() => {
    const pts = rbcProfile(20).map(([r, z]) => new THREE.Vector2(r * S, z * S));
    const g = new THREE.LatheGeometry(pts, 24);
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => cellGeom.dispose(), [cellGeom]);

  const cellColor = useMemo(() => RELAXED.clone().lerp(CONTRACTED, contraction), [contraction]);

  // red cells in the lumen: fixed spots, slowly turning
  const spots = useMemo(() => {
    const room = Math.max(0, lumenR - 3.9 - 0.8);
    return Array.from({ length: rbcCount }, (_, i) => {
      const a = seed + i * 2.399963; // golden angle
      const rr = rbcCount === 1 ? 0 : room * (0.35 + 0.65 * ((i * 0.618 + seed) % 1));
      return { pos: [Math.cos(a) * rr * S, Math.sin(a) * rr * S, (i % 2 ? 1 : -1) * 0.25], rot: [(a * 3) % 3.1, (a * 5) % 3.1, a % 3.1] };
    });
  }, [lumenR, rbcCount, seed]);

  const group = useRef();
  const rbcs = useRef();
  useFrame((st) => {
    const s = getSample();
    if (group.current) {
      // the wall breathes slightly with the pressure wave
      const f = s ? Math.min(1, Math.max(0, (s.p_ao - 60) / 120)) : 0;
      group.current.scale.setScalar(1 + 0.025 * f);
    }
    if (rbcs.current) rbcs.current.rotation.z = st.clock.elapsedTime * 0.08;
  });

  const r = lumenR * S;
  return (
    <group position={[x, 0, 0]}>
      <group ref={group}>
        <mesh>
          <circleGeometry args={[r, 64]} />
          <meshStandardMaterial color="#5a1512" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0, 0.01]}>
          <ringGeometry args={[r, r + ENDOTHELIUM_UM * S, 64]} />
          <meshStandardMaterial color="#efc2b5" roughness={0.55} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geoms.cells}>
          <meshStandardMaterial color={cellColor} roughness={0.7} emissive={cellColor} emissiveIntensity={0.15 + 0.35 * contraction} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geoms.nuclei}>
          <meshStandardMaterial color="#4a2a4f" roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
        <group ref={rbcs}>
          {spots.map((c, i) => (
            <mesh key={i} geometry={cellGeom} position={c.pos} rotation={c.rot}>
              <meshStandardMaterial color="#b3261e" roughness={0.45} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/**
 * props: getNow, getHealthy (samples; the wall breathes with the pressure
 * wave), ratio (now lumen radius / healthy, Poiseuille), remodelled (bool:
 * the now wall is thicker than the normal limit).
 */
export default function SmoothMuscleScene({ getNow, getHealthy, ratio = 1, remodelled = false }) {
  const { healthy, now } = arterioleWalls({ ratio, remodelled });
  const contraction = Math.min(1, Math.max(0, (1 - ratio) / 0.25));
  return (
    <group>
      <Artery x={-3.1} lumenR={healthy.lumenR} wallUm={healthy.wall} contraction={0} rbcCount={4} seed={0.3} getSample={getHealthy} />
      <Artery x={3.1} lumenR={now.lumenR} wallUm={now.wall} contraction={contraction} rbcCount={Math.max(1, Math.round(4 * ratio * ratio))} seed={0.7} getSample={getNow} />
    </group>
  );
}
