import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { beatPositions, meanShape, planeContour, valveGeometry } from '../../lib/body/heartAtlas';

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
// focus: null for the whole heart, or a valve name to look at it close up.
// plane: 'long' (four-chamber cut along the heart's length) or 'short' (cut
// across the ventricles halfway from base to apex, seen from the base, as in
// an echo short-axis view).
// valveOpen: opening area relative to healthy per valve (e.g. { aortic: 0.3 }).
// ghost: { fit, getLatest } of a healthy heart: its chambers are outlined in
// white on the cut face, beating in step; in a valve close-up its opening is
// drawn as a thin white ring on the current valve.
export default function HeartCutaway({ atlas, fit, getLatest, cut = true, slot = 0, distance = 11, focus = null, valveOpen = null, ghost = null, plane: planeKind = 'long' }) {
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
    return { centre, normal, longAxis, valves, base, apex };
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
  // The cut: normal n (atlas frame; three.js keeps the half n points into) and
  // a point on it (mm, relative to the frame centre). The cut face is seen
  // from the −n side.
  const cutPlane = useMemo(() => {
    const toW = v => new THREE.Vector3(v.x, v.z, -v.y);
    if (planeKind === 'short') {
      const mid = frame.apex.clone().lerp(frame.base, 0.5).sub(new THREE.Vector3(...frame.centre));
      const n = frame.longAxis.clone().negate(); // keep the apical half
      return { n, p: mid, nW: toW(n), pW: toW(mid).multiplyScalar(SCALE), upW: worldNormal.clone() };
    }
    const a = frame.longAxis;
    return { n: frame.normal.clone(), p: new THREE.Vector3(), nW: worldNormal.clone(), pW: new THREE.Vector3(), upW: toW(a) };
  }, [frame, worldNormal, planeKind]);
  // offsets are in-plane, so the plane passes through every slot's heart
  const plane = useMemo(() => new THREE.Plane(cutPlane.nW.clone(), -cutPlane.nW.dot(cutPlane.pW)), [cutPlane]);
  const clip = cut ? [plane] : [];

  // Look at the cut face: three.js keeps the half the plane's normal points
  // into, so the exposed face is seen from the −normal side.
  const camera = useThree(st => st.camera);
  const controls = useThree(st => st.controls);
  useEffect(() => {
    // base (valves) up, apex down, as in an anatomical four-chamber drawing
    const a = frame.longAxis;
    // target: the heart's centre, or a valve (atlas mm → scene, then the
    // group's rotation (x, y, z) → (x, z, −y))
    const toWorld = v => new THREE.Vector3(v[0], v[2], -v[1]);
    const longW = toWorld([a.x, a.y, a.z]);
    let target = cutPlane.pW.clone();
    let dir = cutPlane.nW.clone().negate(); // look at the cut face
    let dist = distance;
    let upHint = cutPlane.upW;
    if (focus && frame.valves[focus]) {
      const v = frame.valves[focus];
      target = toWorld(v.center.map((x, k) => (x - frame.centre[k]) * SCALE));
      // from outside the heart, down the valve's axis, tilted ~35° toward the cut face
      dir = toWorld(v.normal).multiplyScalar(0.82).add(worldNormal.clone().multiplyScalar(-0.57)).normalize();
      dist = 6;
      upHint = longW;
    }
    // keep the hinted direction as "up" where possible
    const up = upHint.clone().addScaledVector(dir, -upHint.dot(dir));
    camera.up.copy(up.lengthSq() > 1e-6 ? up.normalize() : worldNormal);
    camera.position.copy(target.clone().addScaledVector(dir, dist));
    camera.lookAt(target);
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [camera, controls, worldNormal, frame, distance, focus, cutPlane]);

  // screen-right direction for the whole-heart camera above: forward × up
  const offset = useMemo(() => {
    const f = cutPlane.nW;
    const up = cutPlane.upW.clone().addScaledVector(f, -cutPlane.upW.dot(f)).normalize();
    const right = new THREE.Vector3().crossVectors(f, up).normalize();
    return right.multiplyScalar(slot * 4.4).toArray();
  }, [cutPlane, slot]);

  const openRef = useRef(valveOpen);
  useEffect(() => { openRef.current = valveOpen; }, [valveOpen]);
  const focusRef = useRef(focus);
  useEffect(() => { focusRef.current = focus; }, [focus]);
  const cutPlaneRef = useRef(cutPlane);
  useEffect(() => { cutPlaneRef.current = cutPlane; }, [cutPlane]);
  const ghostRef = useRef(ghost);
  useEffect(() => { ghostRef.current = ghost; }, [ghost]);
  const ghostWork = useRef(new Float64Array(NODES * 3));
  const contourBuf = useRef(new Float32Array(30000));
  const outlineArray = useMemo(() => new Float32Array(30000), []);
  const outlineRef = useRef();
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
    // healthy outline on the cut face
    const gh = ghostRef.current;
    const hs = gh?.fit ? gh.getLatest() : null;
    const outline = outlineRef.current;
    if (outline && hs && cut && !focusRef.current) {
      const GP = beatPositions(atlas, gh.fit, hs.v_lv, ghostWork.current);
      const buf = contourBuf.current;
      const cp = cutPlaneRef.current;
      const nrm = cp.n.toArray();
      const at = cp.p.toArray().map((x, k) => x + frame.centre[k]);
      let cnt = planeContour(GP, atlas.groups.lv, nrm, at, buf);
      cnt += planeContour(GP, atlas.groups.rv, nrm, at, buf.subarray(cnt));
      const out = outline.geometry.attributes.position.array;
      // back to frame-centre coordinates, a little toward the viewer (−n)
      const off = nrm.map((x, k) => -x * 0.4 + cp.p.getComponent(k));
      for (let i = 0; i < cnt; i += 3) {
        out[i] = (buf[i] + off[0]) * SCALE;
        out[i + 1] = (buf[i + 1] + off[1]) * SCALE;
        out[i + 2] = (buf[i + 2] + off[2]) * SCALE;
      }
      outline.geometry.attributes.position.needsUpdate = true;
      outline.geometry.setDrawRange(0, cnt / 3);
      outline.visible = true;
    } else if (outline) {
      outline.visible = false;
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
      // leaflets: a disc across the ring with an opening while blood flows;
      // the opening's area (relative to healthy) is set by valveOpen
      if (r.leaf && r.hole) {
        r.leaf.position.copy(pos);
        r.leaf.quaternion.copy(r.ring.quaternion);
        r.leaf.scale.setScalar(v.radius * SCALE * 0.97);
        const area = openRef.current?.[name] ?? 1;
        const openFrac = Math.min(1, q / 40);
        const hr = v.radius * SCALE * 0.85 * Math.sqrt(area) * openFrac;
        r.hole.visible = hr > 1e-3;
        r.hole.position.copy(pos).addScaledVector(n, 0.002);
        r.hole.quaternion.copy(r.ring.quaternion);
        r.hole.scale.setScalar(Math.max(hr, 1e-4));
      }
      // healthy opening, in a valve close-up
      const gc = r.ghostRing;
      const showGhost = Boolean(hs) && focusRef.current === name;
      const hq = hs ? Math.max(0, hs[VALVE_FLOW[name]]) : 0;
      if (gc) gc.visible = showGhost && hq > 0.5;
      if (gc?.visible) {
        gc.position.copy(pos).addScaledVector(n, 0.004);
        gc.quaternion.copy(r.ring.quaternion);
        gc.scale.setScalar(v.radius * SCALE * 0.85 * Math.min(1, hq / 40));
      }
      // jet: a cone starting at the valve, pointing along the flow direction
      const dir = INFLOW[name] ? n.clone().negate() : n;
      const len = Math.max(1e-3, q * JET_MM_PER_ML_S * SCALE);
      // in a valve close-up, only that valve's jet is shown
      r.jet.visible = open && (!focusRef.current || focusRef.current === name);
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
      <lineSegments ref={outlineRef} renderOrder={11} frustumCulled={false} visible={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[outlineArray, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.95} />
      </lineSegments>
      <mesh ref={m => { meshes.current.muscle = m; }} geometry={geoms.muscle}>
        <meshStandardMaterial color="#b56a5c" roughness={0.6} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      <mesh ref={m => { meshes.current.lv = m; }} geometry={geoms.lv}>
        <meshStandardMaterial color="#c4473f" roughness={0.45} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      <mesh ref={m => { meshes.current.rv = m; }} geometry={geoms.rv}>
        <meshStandardMaterial color="#3d6fb0" roughness={0.45} side={THREE.DoubleSide} clippingPlanes={clip} />
      </mesh>
      {/* valves sit on the base, which the short-axis cut removes */}
      <group visible={planeKind === 'long'}>
      {Object.keys(VALVE_FLOW).map(name => (
        <group key={name}>
          <mesh ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), ring: m }; }}>
            <torusGeometry args={[1, 0.12, 12, 48]} />
            <meshStandardMaterial color="#b9b2a8" emissive="#4a4540" roughness={0.4} />
          </mesh>
          <mesh ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), leaf: m }; }}>
            <circleGeometry args={[1, 48]} />
            <meshStandardMaterial color="#f0dccb" emissive="#3a2a22" roughness={0.7} side={THREE.DoubleSide} transparent opacity={0.95} polygonOffset polygonOffsetFactor={-1} />
          </mesh>
          <mesh ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), hole: m }; }} renderOrder={5}>
            <circleGeometry args={[1, 48]} />
            <meshBasicMaterial color="#2a0807" side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} />
          </mesh>
          <mesh ref={m => { valveRefs.current[name] = { ...(valveRefs.current[name] || {}), ghostRing: m }; }} visible={false} renderOrder={12}>
            <torusGeometry args={[1, 0.035, 8, 64]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.9} depthTest={false} />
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
    </group>
  );
}
