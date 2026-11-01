import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SARCOMERE, sarcomereLength } from '../../lib/body/sarcomere';
import { tissueFor } from '../../lib/body/tissue';

// A block of left-ventricle wall, cut open: healthy (top) and the
// condition's remodelled tissue (bottom). Cardiomyocytes are capsules of the
// profile's length and width (lib/body/tissue.js: Gerdes 1992 and others),
// laid end to end in a brick pattern, 2 layers deep, with a dark
// intercalated disc at every junction. Capillaries and collagen strands run
// through the gaps (count, position and waviness are illustrative; collagen
// count follows the profile's fibrosis). Each slab shortens and thickens with
// the sarcomere stretch of its own heart's left-ventricle volume (volume
// conserved). The remodelling itself is not computed by the model.

const ROWS = 3;
const COLS = 3;
const GAP_UM = 8; // space between cells for capillaries and collagen (illustrative)
const MAX_SCALE = 0.02; // scene units per µm, reduced when long cells would not fit
const FRAME_W = 9.5; // scene units the widest slab may span

function rand(seed) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

// thin light/dark bands along the cell (one sarcomere per tile, Z-line dark);
// the texture is drawn once and never changed afterwards
function striations(repeat) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 32);
  grad.addColorStop(0, '#9c7f7a');
  grad.addColorStop(0.12, '#d9c4c0');
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(0.88, '#d9c4c0');
  grad.addColorStop(1, '#9c7f7a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, repeat);
  return t;
}

function Slab({ y, profile, S, getSample, vRef, seed }) {
  const group = useRef();
  const len = profile.cellLengthUm * S;
  const r = (profile.cellWidthUm * S) / 2;
  const pitchY = (profile.cellWidthUm + GAP_UM) * S;
  const pitchZ = pitchY;
  const pitchX = len - r * 0.8; // end caps interlock slightly at each junction

  const geom = useMemo(() => new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 6, 16), [r, len]);
  const tex = useMemo(() => striations(profile.cellLengthUm / SARCOMERE.SL_REF_UM), [profile.cellLengthUm]);
  const discGeom = useMemo(() => new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.02, 20), [r]);
  const cells = useMemo(() => {
    const out = [];
    for (let layer = 0; layer < 2; layer++) {
      for (let row = 0; row < ROWS; row++) {
        const stagger = ((row + layer) % 2) * 0.5 * pitchX + layer * 0.25 * pitchX;
        for (let col = 0; col < COLS; col++) {
          out.push({
            x: (col - (COLS - 1) / 2) * pitchX + stagger - 0.375 * pitchX,
            y: (row - (ROWS - 1) / 2) * pitchY + (layer ? pitchY / 2 : 0) - pitchY / 4,
            z: (layer ? -0.5 : 0.5) * pitchZ,
          });
        }
      }
    }
    return out;
  }, [pitchX, pitchY, pitchZ]);

  const capGeom = useMemo(() => new THREE.CylinderGeometry(3 * S, 3 * S, len * 0.9, 8), [S, len]);
  const strands = useMemo(() => {
    const rnd = rand(seed);
    const count = Math.round(6 * profile.fibrosis);
    const half = ((COLS + 0.5) * pitchX) / 2;
    return Array.from({ length: count }, () => {
      const y0 = ((Math.floor(rnd() * (ROWS + 1)) - ROWS / 2) * pitchY) - pitchY / 4;
      const z0 = (rnd() - 0.5) * pitchZ * 1.4;
      const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(
        -half + (i / 8) * 2 * half,
        y0 + (rnd() - 0.5) * pitchY * 0.5,
        z0 + (rnd() - 0.5) * pitchZ * 0.5,
      ));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.6 * S, 5, false);
    });
  }, [seed, profile.fibrosis, pitchX, pitchY, pitchZ, S]);

  // beat: stretch along the fibre by λ, thin by 1/√λ (volume conserved)
  useFrame(() => {
    const s = getSample();
    const vr = vRef();
    const g = group.current;
    if (!s || !vr || !g) return;
    const lam = sarcomereLength(s.v_lv, vr) / SARCOMERE.SL_REF_UM;
    const t = 1 / Math.sqrt(lam);
    g.scale.set(lam, t, t);
  });

  return (
    <group position={[0, y, 0]}>
      <group ref={group}>
        {cells.map((c, i) => (
          <group key={i} position={[c.x, c.y, c.z]}>
            <mesh geometry={geom} rotation={[0, 0, Math.PI / 2]}>
              <meshStandardMaterial color="#b5524a" map={tex} roughness={0.6} />
            </mesh>
            {/* intercalated disc at the cell's far end */}
            <mesh geometry={discGeom} position={[len / 2 - r * 0.4, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <meshStandardMaterial color="#3b2323" roughness={0.7} />
            </mesh>
            {/* capillary in the gap below the cell */}
            <mesh geometry={capGeom} position={[0, -pitchY / 2, 0]} rotation={[0, 0, Math.PI / 2]}>
              <meshStandardMaterial color="#d6382e" roughness={0.4} />
            </mesh>
          </group>
        ))}
        {strands.map((tg, i) => (
          <mesh key={i} geometry={tg}>
            <meshStandardMaterial color="#e8dcc0" roughness={0.8} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** props: getNow, getHealthy (samples), vRef () => healthy end-diastolic volume (mL), profile (lib/body/tissue.js). */
export default function TissueScene({ getNow, getHealthy, vRef, profile }) {
  const healthy = tissueFor('healthy');
  // one scale for both slabs so they compare directly
  const S = Math.min(MAX_SCALE, FRAME_W / ((COLS + 0.5) * 1.1 * Math.max(healthy.cellLengthUm, profile.cellLengthUm)));
  return (
    <group>
      <Slab y={1.8} profile={healthy} S={S} getSample={getHealthy} vRef={vRef} seed={11} />
      <Slab y={-1.8} profile={profile} S={S} getSample={getNow} vRef={vRef} seed={29} />
    </group>
  );
}
