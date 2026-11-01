import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Frame, Part } from '../science/explorer/anatomy';
import { makeFrame, partPoint, useAnatomy } from '../science/explorer/anatomyData';
import { RAMPS } from '../../lib/body/ramps';
import { beatPositions, toBody } from '../../lib/body/heartAtlas';
import HeartCutaway from './HeartCutaway';
import ProteinFilament from './ProteinFilament';
import VesselScene from './VesselScene';
import SarcomereScene from './SarcomereScene';
import TissueScene from './TissueScene';
import SmoothMuscleScene from './SmoothMuscleScene';
import MoleculeScene from './MoleculeScene';
import GeneScene from './GeneScene';

// Real human anatomy (BodyParts3D) driven by the circulation model. Each
// vessel group shows the pressure of the model compartment it belongs to:
// all systemic arteries share one compartment, all systemic veins another,
// and so on. Colours follow absolute pressure; brightness pulses with each beat.

const FRAME = makeFrame([0, -100, 790], 1720, 10);


const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function rampColor(ramp, p, out) {
  const k = Math.min(1, Math.max(0, (p - ramp.lo) / (ramp.hi - ramp.lo)));
  tmpA.set(ramp.from);
  tmpB.set(ramp.to);
  return out.copy(tmpA).lerp(tmpB, k);
}

// Tracks a slowly decaying min/max so brightness can follow the beat.
function makePulse() {
  return { lo: Infinity, hi: -Infinity, frac(p, dt) {
    const decay = Math.min(1, dt * 0.8);
    this.lo = Math.min(p, this.lo + (p - this.lo) * decay);
    this.hi = Math.max(p, this.hi + (p - this.hi) * decay);
    return this.hi - this.lo > 1e-6 ? (p - this.lo) / (this.hi - this.lo) : 0;
  } };
}

// Organs-at-risk view: highlighted parts glow warm, the rest fade.
const HOT = '#ff7a45';
const DIM_OPACITY = 0.14;

const VESSELS = [
  { part: 'arteries', key: 'p_ao', ramp: 'arterial' },
  { part: 'veins', key: 'p_vc', ramp: 'venous' },
  { part: 'pulmonary_arteries', key: 'p_pa', ramp: 'pulmonaryArterial' },
  { part: 'pulmonary_veins', key: 'p_pu', ramp: 'pulmonaryVenous' },
];

// Ventricles from the UK Biobank atlas, fitted to the model's beat and moved
// every frame so the LV cavity holds the model's current LV volume.
function AtlasHeart({ atlas, fit, getLatest, pick, mode }) {
  const geom = useMemo(() => {
    if (!atlas) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5810 * 3), 3));
    // outer surfaces + valve rims; the cavities stay hidden inside
    const show = ['LV_EPICARDIAL', 'RV_EPICARDIAL', 'MITRAL_VALVE_CUT', 'AORTA_VALVE_CUT', 'TRICUSPID_VALVE_CUT', 'PULMONARY_VALVE__CUT']
      .map(n => atlas.manifest.materialNames.indexOf(n));
    const idx = [];
    for (let f = 0; f < atlas.mats.length; f++) if (show.includes(atlas.mats[f])) idx.push(atlas.faces[3 * f], atlas.faces[3 * f + 1], atlas.faces[3 * f + 2]);
    g.setIndex(idx);
    return g;
  }, [atlas]);
  const work = useRef(new Float64Array(5810 * 3));
  const mesh = useRef();
  const mat = useRef();
  const pulse = useRef(makePulse());
  useFrame((_, dt) => {
    const s = getLatest();
    const g = mesh.current?.geometry;
    if (!g || !fit || !s) return;
    beatPositions(atlas, fit, s.v_lv, work.current);
    toBody(atlas, work.current, g.attributes.position.array);
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    if (mat.current) {
      const f = pulse.current.frac(s.p_lv, dt);
      if (mode === 'hot') { mat.current.emissive.set(HOT); mat.current.emissiveIntensity = 0.3 + 0.4 * f; } else { mat.current.emissive.set('#ff5a3c'); mat.current.emissiveIntensity = 0.08 + 0.5 * f; }
    }
  });
  if (!geom || !fit) return null;
  return (
    <mesh ref={mesh} geometry={geom} {...pick('heart')}>
      <meshStandardMaterial ref={mat} color="#b8443a" emissive="#ff5a3c" emissiveIntensity={0.2} roughness={0.5} side={THREE.DoubleSide} transparent={mode === 'dim'} opacity={mode === 'dim' ? DIM_OPACITY : 1} depthWrite={mode !== 'dim'} />
    </mesh>
  );
}

function Anatomy({ getLatest, selected, onSelect, view, atlas, fit, highlight }) {
  const body = useAnatomy('/science/models/body.glb');
  const circ = useAnatomy('/science/models/circulation.glb');
  const mats = useRef({});
  const pulses = useRef(Object.fromEntries(VESSELS.map(v => [v.part, makePulse()])));
  const heartPulse = useRef(makePulse());

  // 'normal' | 'hot' | 'dim' for a highlight key (null highlight = everything normal)
  const modeOf = key => (!highlight ? 'normal' : highlight.includes(key) ? 'hot' : 'dim');
  const dimProps = key => { const d = modeOf(key) === 'dim'; return { transparent: d, opacity: d ? DIM_OPACITY : 1, depthWrite: !d }; };

  const heartCenter = useMemo(() => partPoint(circ.ventricles), [circ]);

  // Camera presets; the chest view aims at the heart's actual position.
  const camera = useThree(st => st.camera);
  const controls = useThree(st => st.controls);
  const goal = useRef(null);
  useEffect(() => {
    const heart = new THREE.Vector3(...FRAME.toScene(heartCenter));
    goal.current = view === 'chest'
      ? { pos: heart.clone().add(new THREE.Vector3(0.5, 0.35, 3.6)), target: heart }
      : view === 'heart'
        ? { pos: new THREE.Vector3(0, 0, 11), target: new THREE.Vector3(0, 0, 0) }
        : { pos: new THREE.Vector3(0, 1.0, 12), target: new THREE.Vector3(0, 0.8, 0) };
  }, [view, heartCenter]);

  useFrame((st, dt) => {
    const g = goal.current;
    if (g && controls) {
      const k = Math.min(1, dt * 3);
      camera.position.lerp(g.pos, k);
      controls.target.lerp(g.target, k);
      controls.update();
      if (camera.position.distanceTo(g.pos) < 0.01) goal.current = null;
    }
    const s = getLatest();
    if (!s) return;
    for (const v of VESSELS) {
      const m = mats.current[v.part];
      if (!m) continue;
      rampColor(RAMPS[v.ramp], s[v.key], m.color);
      const f = pulses.current[v.part].frac(s[v.key], dt);
      m.emissive.copy(m.color);
      m.emissiveIntensity = 0.08 + 0.55 * f;
      if (v.part === 'arteries' && modeOf('arteries') === 'hot') {
        m.emissive.set(HOT);
        m.emissiveIntensity = 0.3 + 0.4 * f;
      }
    }
    // brain and kidneys glow when highlighted, otherwise stay plain
    const beat = 0.5 + 0.5 * Math.sin(st.clock.elapsedTime * 3);
    for (const k of ['brain', 'hindbrain', 'kidneys']) {
      const m = mats.current[k];
      if (!m) continue;
      const hot = modeOf(k === 'hindbrain' ? 'brain' : k) === 'hot';
      m.emissive.set(HOT);
      m.emissiveIntensity = hot ? 0.25 + 0.5 * beat : 0;
    }
    // Static anatomical ventricles are only shown until the atlas heart is fitted.
    const hm = mats.current.ventricles;
    if (hm) {
      const f = heartPulse.current.frac(s.p_lv, dt);
      hm.emissive.set(modeOf('heart') === 'hot' ? HOT : '#ff5a3c');
      hm.emissiveIntensity = modeOf('heart') === 'hot' ? 0.3 + 0.4 * f : 0.1 + 0.6 * f;
    }
  });

  // Double-click: glide so the clicked point becomes the centre of rotation,
  // keeping the current viewing direction and moving in if far away.
  const focus = e => {
    e.stopPropagation();
    if (!controls) return;
    const target = e.point.clone();
    const back = camera.position.clone().sub(controls.target);
    const dist = Math.min(back.length(), 2.5);
    goal.current = { pos: target.clone().add(back.normalize().multiplyScalar(dist)), target };
  };

  const pick = key => ({
    onClick: e => { e.stopPropagation(); onSelect(key); },
    onPointerOver: e => { e.stopPropagation(); document.body.style.cursor = 'pointer'; },
    onPointerOut: () => { document.body.style.cursor = ''; },
  });
  const glow = key => (selected === key ? 0.35 : 0);

  return (
    <group onDoubleClick={focus}>
    <Frame frame={FRAME}>
      {/* context: skin, skeleton, brain, organs */}
      {body.skeleton && <Part part={body.skeleton} material={<meshStandardMaterial color="#e8e0cf" roughness={0.75} transparent opacity={highlight ? 0.1 : 0.22} depthWrite={false} />} />}
      {['brain', 'hindbrain'].map(k => body[k] && <Part key={k} part={body[k]} material={<meshStandardMaterial ref={m => { mats.current[k] = m; }} color="#e6c3b8" roughness={0.6} transparent opacity={modeOf('brain') === 'dim' ? DIM_OPACITY : modeOf('brain') === 'hot' ? 0.85 : 0.55} />} />)}
      {['kidneys', 'gut'].map(k => body[k] && <Part key={k} part={body[k]} material={<meshStandardMaterial ref={m => { mats.current[k] = m; }} color={k === 'gut' ? '#d9b08a' : '#9a3b34'} roughness={0.6} transparent opacity={k === 'kidneys' && modeOf('kidneys') === 'hot' ? 0.9 : highlight ? 0.08 : 0.25} depthWrite={false} />} />)}
      {circ.airways && <Part part={circ.airways} {...pick('airways')} material={<meshStandardMaterial color="#d9e2ec" roughness={0.6} transparent opacity={highlight ? 0.08 : 0.35} depthWrite={false} emissive="#ffffff" emissiveIntensity={glow('airways')} />} />}

      {/* vessels driven by the model */}
      {VESSELS.map(v => circ[v.part] && (
        <Part
          key={v.part}
          part={circ[v.part]}
          {...pick(v.part)}
          material={<meshStandardMaterial ref={m => { mats.current[v.part] = m; }} roughness={0.45} metalness={0.05} {...dimProps(v.part === 'arteries' ? 'arteries' : v.part)} />}
        />
      ))}

      {/* heart at its anatomical size */}
      <group>
        <group>
          <group>
            {fit ? (
              <AtlasHeart atlas={atlas} fit={fit} getLatest={getLatest} pick={pick} mode={modeOf('heart')} />
            ) : circ.ventricles && (
              <Part part={circ.ventricles} {...pick('heart')} material={<meshStandardMaterial ref={m => { mats.current.ventricles = m; }} color="#b8443a" emissive="#ff5a3c" emissiveIntensity={0.2} roughness={0.5} {...dimProps('heart')} />} />
            )}
            {circ.left_atrium && <Part part={circ.left_atrium} {...pick('heart')} material={<meshStandardMaterial color="#c4574c" roughness={0.5} emissive={HOT} emissiveIntensity={modeOf('heart') === 'hot' ? 0.35 : 0} {...dimProps('heart')} />} />}
            {circ.right_atrium && <Part part={circ.right_atrium} {...pick('heart')} material={<meshStandardMaterial color="#6f5f9a" roughness={0.5} emissive={HOT} emissiveIntensity={modeOf('heart') === 'hot' ? 0.35 : 0} {...dimProps('heart')} />} />}
          </group>
        </group>
      </group>

      {body.skin && (
        <Part part={body.skin} renderOrder={3} raycast={() => null} material={<meshStandardMaterial color="#e7b49a" roughness={0.6} transparent opacity={0.1} depthWrite={false} />} />
      )}
    </Frame>
    </group>
  );
}

export default function Body3D({ getLatest, selected, onSelect, view = 'body', atlas, fit, level = 'body', cut = true, filament, filamentMode = 'beat', compare = null, focus = null, vessel = null, valveOpen = null, ghost = null, plane = 'long', sarcomere = null, tissue = null, smoothMuscle = null, molecule = null, highlight = null }) {
  return (
    <Canvas
      key={level}
      camera={{ position: level === 'heart' ? [0, 0, 11] : level === 'proteins' ? [0, 0, 14] : level === 'vessel' ? [0, 0, 15.5] : level === 'sarcomere' ? [0, 0, 11] : level === 'tissue' ? [0, 0, 12] : level === 'smooth-muscle' ? [0, 0, 12] : level === 'molecule' ? [0, 0, 14] : level === 'gene' ? [0, 0, 14] : [0, 1.0, 12], fov: 38, near: 0.01, far: 200 }}
      gl={{ localClippingEnabled: true }}
      dpr={[1, 2]}
      style={{ background: 'radial-gradient(ellipse at 50% 35%, #1d2a3a 0%, #0f1720 75%)', borderRadius: 10 }}
      onPointerMissed={() => onSelect(null)}
    >
      <hemisphereLight args={['#dfe9ff', '#2a2018', 0.9]} />
      <directionalLight position={[5, 8, 6]} intensity={1.5} />
      <directionalLight position={[-6, -2, -4]} intensity={0.5} color="#9fb8ff" />
      <Suspense fallback={null}>
        {level === 'heart'
          ? atlas && fit && (compare ? (
            <>
              <HeartCutaway atlas={atlas} fit={compare.fit} getLatest={compare.getLatest} cut={cut} slot={-1} distance={plane === 'short' ? 19 : 27} plane={plane} />
              <HeartCutaway atlas={atlas} fit={fit} getLatest={getLatest} cut={cut} slot={1} distance={plane === 'short' ? 19 : 27} valveOpen={valveOpen} ghost={ghost} plane={plane} />
            </>
          ) : <HeartCutaway atlas={atlas} fit={fit} getLatest={getLatest} cut={cut} focus={focus} valveOpen={valveOpen} ghost={ghost} plane={plane} distance={13} />)
          : level === 'tissue'
          ? tissue && <TissueScene getNow={getLatest} {...tissue} />
          : level === 'sarcomere'
          ? sarcomere && <SarcomereScene getNow={getLatest} {...sarcomere} />
          : level === 'vessel'
          ? vessel && <VesselScene getNow={getLatest} {...vessel} />
          : level === 'smooth-muscle'
          ? smoothMuscle && <SmoothMuscleScene getNow={getLatest} {...smoothMuscle} />
          : level === 'molecule'
          ? molecule && <MoleculeScene mol={molecule.mol} spec={molecule.spec} />
          : level === 'gene'
          ? <GeneScene />
          : level === 'proteins'
          ? <ProteinFilament set={filament} getLatest={getLatest} mode={filamentMode} />
          : <Anatomy getLatest={getLatest} selected={selected} onSelect={onSelect} view={view} atlas={atlas} fit={fit} highlight={highlight} />}
      </Suspense>
      {/* scroll zooms toward the cursor; right-drag pans; double-click a part to orbit around it */}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} zoomToCursor screenSpacePanning minDistance={0.05} maxDistance={30} />
    </Canvas>
  );
}
