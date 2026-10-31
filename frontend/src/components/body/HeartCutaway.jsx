import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { beatPositions, meanShape, valveGeometry } from '../../lib/body/heartAtlas';

// Inside the heart: the atlas ventricles cut open along their long axis (the
// "four-chamber" plane through apex, LV and RV), cavity volumes driven by the
// model, valves that open with forward flow and a jet whose length is
// proportional to the model's flow through each valve.

const NODES = 5810;
const SCALE = 0.06; // scene units per mm
const JET_MM_PER_ML_S = 0.15; // jet length per unit flow (display scale, shown in the legend)

const VALVE_FLOW = { mitral: 'q_mt', aortic: 'q_av', tricuspid: 'q_tc', pulmonary: 'q_pv' };
// inflow valves jet into the ventricle (against the outward normal)
const INFLOW = { mitral: true, tricuspid: true, aortic: false, pulmonary: false };

function regionIndex(atlas, names) {
  const ids = names.map(n => atlas.manifest.materialNames.indexOf(n));
  const idx = [];
  for (let f = 0; f < atlas.mats.length; f++) if (ids.includes(atlas.mats[f])) idx.push(atlas.faces[3 * f], atlas.faces[3 * f + 1], atlas.faces[3 * f + 2]);
  return idx;
}

// slot: −1 / 0 / +1 places the heart left / centre / right on screen (for a
// side-by-side comparison); distance: camera distance.
export default function HeartCutaway({ atlas, fit, getLatest, cut = true, slot = 0, distance = 11 }) {
  // Frame: centre and cutting plane from the mean end-diastolic shape.
  const frame = useMemo(() => {
    const mu = meanShape(atlas);
    const P = mu.subarray(0, NODES * 3);
    const centre = [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) centre[k] += P[i + k] / NODES;
    const valves = valveGeometry(atlas, P);
    const base = new THREE.Vector3(...valves.mitral.center);
    // apex: LV endocardial node farthest from the mitral valve
    const lvNodes = new Set(regionIndex(atlas, ['LV_ENDOCARDIAL']));
    let apex = null;
    let best = -1;
    for (const i of lvNodes) {
      const p = new THREE.Vector3(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
      const d = p.distanceTo(base);
      if (d > best) { best = d; apex = p; }
    }
    const longAxis = base.clone().sub(apex).normalize();
    const lvToRv = new THREE.Vector3(...valves.tricuspid.center).sub(new THREE.Vector3(...valves.mitral.center));
    const normal = new THREE.Vector3().crossVectors(longAxis, lvToRv).normalize();
    return { centre, normal, longAxis };
  }, [atlas]);

  const shared = useMemo(() => new THREE.BufferAttribute(new Float32Array(NODES * 3), 3), []);
  const geoms = useMemo(() => {
    const make = names => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', shared);
      g.setIndex(regionIndex(atlas, names));
      return g;
    };
    return {
      muscle: make(['LV_EPICARDIAL', 'RV_EPICARDIAL', 'MITRAL_VALVE_CUT', 'AORTA_VALVE_CUT', 'TRICUSPID_VALVE_CUT', 'PULMONARY_VALVE__CUT']),
      lv: make(['LV_ENDOCARDIAL']),
      rv: make(['RV_SEPTUM', 'RV_FREEWALL']),
    };
  }, [atlas, shared]);

  // The atlas frame is patient-aligned with +Z up; rotate to the scene's +Y up
  // (as for the body: (x, y, z) → (x, z, −y)). Clipping planes live in world
  // space, so rotate the plane's normal the same way.
  const worldNormal = useMemo(() => new THREE.Vector3(frame.normal.x, frame.normal.z, -frame.normal.y), [frame]);
  // the plane passes through this heart's centre (offsets are in-plane)
  const plane = useMemo(() => new THREE.Plane(worldNormal.clone(), 0), [worldNormal]);
  const clip = cut ? [plane] : [];

  // Look at the cut face: three.js keeps the half the plane's normal points
  // into, so the exposed face is seen from the −normal side.
  const camera = useThree(st => st.camera);
  const controls = useThree(st => st.controls);
  useEffect(() => {
    // base (valves) up, apex down, as in an anatomical four-chamber drawing
    const a = frame.longAxis;
    camera.up.set(a.x, a.z, -a.y);
    camera.position.copy(worldNormal.clone().multiplyScalar(-distance));
    camera.lookAt(0, 0, 0);
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    }
  }, [camera, controls, worldNormal, frame, distance]);

  // screen-right direction for the camera above: forward × up
  const offset = useMemo(() => {
    const a = frame.longAxis;
    const right = new THREE.Vector3().crossVectors(worldNormal, new THREE.Vector3(a.x, a.z, -a.y)).normalize();
    return right.multiplyScalar(slot * 4.4).toArray();
  }, [worldNormal, frame, slot]);

  const work = useRef(new Float64Array(NODES * 3));
  const meshes = useRef({});
  const valveRefs = useRef({});

  useFrame(() => {
    const s = getLatest();
    if (!s || !fit) return;
    const muscle = meshes.current.muscle;
    if (!muscle) return;
    const P = beatPositions(atlas, fit, s.v_lv, work.current);
    // all three surfaces share one position attribute
    const attr = muscle.geometry.attributes.position;
    const a = attr.array;
    const [cx, cy, cz] = frame.centre;
    for (let i = 0; i < P.length; i += 3) {
      a[i] = (P[i] - cx) * SCALE;
      a[i + 1] = (P[i + 1] - cy) * SCALE;
      a[i + 2] = (P[i + 2] - cz) * SCALE;
    }
    attr.needsUpdate = true;
    for (const m of Object.values(meshes.current)) {
      if (!m) continue;
      m.geometry.computeVertexNormals();
      m.geometry.computeBoundingSphere();
    }
    const valves = valveGeometry(atlas, P);
    for (const [name, v] of Object.entries(valves)) {
      const r = valveRefs.current[name];
      if (!r) continue;
      const q = Math.max(0, s[VALVE_FLOW[name]]);
      const open = q > 0.5;
      const pos = new THREE.Vector3((v.center[0] - cx) * SCALE, (v.center[1] - cy) * SCALE, (v.center[2] - cz) * SCALE);
      const n = new THREE.Vector3(...v.normal);
      r.ring.position.copy(pos);
      r.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      r.ring.scale.setScalar(v.radius * SCALE);
      r.ring.material.color.set(open ? '#4cd17a' : '#b9b2a8');
      r.ring.material.emissive.set(open ? '#2f9e57' : '#4a4540');
      // jet: a cone starting at the valve, pointing along the flow direction
      const dir = INFLOW[name] ? n.clone().negate() : n;
      const len = Math.max(1e-3, q * JET_MM_PER_ML_S * SCALE);
      r.jet.visible = open;
      r.jet.position.copy(pos);
      r.jet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const w = v.radius * SCALE * 0.35;
      const [shaft, head] = r.jet.children;
      shaft.scale.set(w, len, w);
      shaft.position.set(0, len / 2, 0);
      head.scale.set(w * 2, w * 2.4, w * 2);
      head.position.set(0, len + w * 1.2, 0);
    }
  });

  return (
    <group position={offset}>
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <mesh ref={m => { meshes.current.muscle = m; }} geometry={geoms.muscle}>
        <meshStandardMaterial color="#b56a5c" roughness={0.6} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      <mesh ref={m => { meshes.current.lv = m; }} geometry={geoms.lv}>
        <meshStandardMaterial color="#c4473f" roughness={0.45} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      <mesh ref={m => { meshes.current.rv = m; }} geometry={geoms.rv}>
        <meshStandardMaterial color="#3d6fb0" roughness={0.45} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      {Object.keys(VALVE_FLOW).map(name => (
        <group key={name}>
          <mesh ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), ring: m }; }}>
            <torusGeometry args={[1, 0.12, 12, 48]} />
            <meshStandardMaterial color="#b9b2a8" emissive="#4a4540" roughness={0.4} />
          </mesh>
          {/* jet arrow, drawn on top of the anatomy so it is never hidden */}
          <group ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), jet: m }; }} visible={false}>
            <mesh renderOrder={10}>
              <cylinderGeometry args={[1, 1, 1, 16]} />
              <meshBasicMaterial color={INFLOW[name] ? '#f2c14e' : '#ffffff'} transparent opacity={0.85} depthTest={false} />
            </mesh>
            <mesh renderOrder={10}>
              <coneGeometry args={[1, 1, 20]} />
              <meshBasicMaterial color={INFLOW[name] ? '#f2c14e' : '#ffffff'} transparent opacity={0.95} depthTest={false} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
    </group>
  );
}
