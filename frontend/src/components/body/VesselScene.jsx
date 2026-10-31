import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { rbcProfile, RBC } from '../../lib/body/rbc';

// Inside a small artery, healthy (top) and now (bottom), cut open along its
// length. Healthy lumen 30 µm (arterioles average ≤30 µm, OpenStax §20.1);
// the "now" radius follows Poiseuille from the model's resistance. Red cells
// are Evans–Fung biconcave discs (7.8 µm) moving at a speed proportional to
// the model's flow ÷ lumen area, slowed down for viewing. Each vessel has an
// end-on cross-section beside it; the narrowed one shows the healthy lumen
// as a dashed outline.

const S = 0.06; // scene units per µm
const LENGTH_UM = 150;
const HEALTHY_LUMEN_UM = 30;
const WALL_UM = 6; // display thickness (first version, not from a source)
const CELLS = 34;
const HEALTHY_SPEED_UM_S = 18; // display speed per simulated second at healthy mean flow (slow motion)

function rand(seed) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

function Vessel({ y, radiusUm, getSample, getClock, flowKey, meanFlow, seed, outlineUm = null }) {
  const cellGeom = useMemo(() => {
    const pts = rbcProfile(20).map(([r, z]) => new THREE.Vector2(r * S, z * S));
    const g = new THREE.LatheGeometry(pts, 32);
    g.computeVertexNormals();
    return g;
  }, []);
  // cell positions live in a ref (mutated every frame), rebuilt when the lumen changes
  const cellsRef = useRef(null);
  const makeCells = () => {
    const rnd = rand(seed);
    const room = Math.max(0, radiusUm - RBC.D0 / 2 - 0.5);
    return Array.from({ length: CELLS }, () => {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * room;
      return {
        x: (rnd() - 0.5) * LENGTH_UM,
        y: Math.cos(a) * rr,
        z: Math.sin(a) * rr,
        rot: new THREE.Euler(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI),
        spin: (rnd() - 0.5) * 0.6,
      };
    });
  };
  const inst = useRef();
  const tmp = useMemo(() => new THREE.Object3D(), []);
  // cells advance by simulated time, so playback speed and pause apply
  const lastT = useRef(null);

  useFrame(() => {
    const m = inst.current;
    const s = getSample();
    if (!m) return;
    if (!cellsRef.current || cellsRef.current.radiusUm !== radiusUm) cellsRef.current = { radiusUm, list: makeCells() };
    const cells = cellsRef.current.list;
    const flow = s ? Math.max(0, s[flowKey]) : meanFlow;
    // velocity ∝ flow / area; healthy lumen at mean flow moves at HEALTHY_SPEED_UM_S
    const speed = HEALTHY_SPEED_UM_S * (flow / meanFlow) * (HEALTHY_LUMEN_UM / 2 / radiusUm) ** 2;
    const clock = getClock();
    const t = clock ? clock.t : null;
    const step = t != null && lastT.current != null ? Math.min(2, Math.max(0, t - lastT.current)) : 0;
    lastT.current = t;
    cells.forEach((c, i) => {
      c.x += speed * step;
      if (c.x > LENGTH_UM / 2) c.x -= LENGTH_UM;
      c.rot.x += c.spin * step;
      tmp.position.set(c.x * S, c.y * S, c.z * S);
      tmp.rotation.copy(c.rot);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  const r = radiusUm * S;
  const R = (radiusUm + WALL_UM) * S;
  const L = LENGTH_UM * S;
  return (
    <group position={[0, y, 0]}>
      {/* the half of the wall away from the viewer: outer muscle and inner lining */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[R, R, L, 48, 1, true, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color="#b9675a" roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[r, r, L, 48, 1, true, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color="#efc2b5" roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      {/* cut edges of the wall, top and bottom */}
      {[1, -1].map(sg => (
        <mesh key={sg} position={[0, (sg * (r + R)) / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[L, R - r]} />
          <meshStandardMaterial color="#a8574b" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {/* the near half, faint, so the tube reads as a tube */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[R, R, L, 48, 1, true, -Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color="#d79a8c" roughness={0.6} transparent opacity={0.12} depthWrite={false} />
      </mesh>
      {/* end-on cross-section, to the left: the opening seen down the vessel */}
      <group position={[-L / 2 - 1.5, 0, 0]}>
        <mesh>
          <ringGeometry args={[r, R, 64]} />
          <meshStandardMaterial color="#b9675a" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <ringGeometry args={[r - 0.02, r, 64]} />
          <meshBasicMaterial color="#efc2b5" side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <circleGeometry args={[r, 64]} />
          <meshStandardMaterial color="#5a1512" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        {outlineUm && <DashedCircle radius={outlineUm * S} />}
      </group>
      {outlineUm && [1, -1].map(sg => <DashedLine key={sg} y={sg * outlineUm * S} length={L} z={R} />)}
      <instancedMesh ref={inst} args={[cellGeom, undefined, CELLS]}>
        <meshStandardMaterial color="#b3261e" roughness={0.45} />
      </instancedMesh>
    </group>
  );
}

// Dashed outline of the healthy lumen, drawn on top of the narrowed vessel.
function dashed(points) {
  const g = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9, depthTest: false }));
  line.computeLineDistances();
  line.renderOrder = 10;
  return line;
}

function DashedCircle({ radius }) {
  const obj = useMemo(() => dashed(Array.from({ length: 97 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0.01);
  })), [radius]);
  return <primitive object={obj} />;
}

function DashedLine({ y, length, z }) {
  const obj = useMemo(() => dashed([new THREE.Vector3(-length / 2, y, z), new THREE.Vector3(length / 2, y, z)]), [y, length, z]);
  return <primitive object={obj} />;
}

/**
 * props: getNow, getHealthy (samples), ratio (now radius / healthy),
 * flowKey ('q_sys' or 'q_pul'), meanFlow (healthy mean flow, mL/s).
 */
export default function VesselScene({ getNow, getHealthy, ratio = 1, flowKey = 'q_sys', meanFlow = 88 }) {
  const healthyR = HEALTHY_LUMEN_UM / 2;
  return (
    // shifted right so the cross-sections and tubes together are centred
    <group position={[0.75, 0, 0]}>
      <Vessel y={1.9} radiusUm={healthyR} getSample={getHealthy} getClock={getNow} flowKey={flowKey} meanFlow={meanFlow} seed={7} />
      <Vessel y={-1.9} radiusUm={healthyR * ratio} getSample={getNow} getClock={getNow} flowKey={flowKey} meanFlow={meanFlow} seed={11} outlineUm={ratio < 0.999 ? healthyR : null} />
    </group>
  );
}
