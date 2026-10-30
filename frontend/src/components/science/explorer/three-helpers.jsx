import { useContext, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LabelPortal } from './util';

// drei <Html>, always portalled into the explorer's overlay element.
export function Label(props) {
  const portal = useContext(LabelPortal);
  return <Html portal={portal} {...props} />;
}

// A pulsing marker with a label, pinned to a 3D point. Clicking it either dives
// to another level or opens a topic.
export function Hotspot({ position, label, kind = 'zoom', onClick, active }) {
  const color = kind === 'zoom' ? '#ffb27a' : '#9fd3ff';
  return (
    <group position={position}>
      <Label center zIndexRange={[20, 0]} style={{ pointerEvents: 'auto' }}>
        <button
          onClick={onClick}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
            background: active ? color : 'rgba(15,23,32,0.78)',
            color: active ? '#111' : '#fff',
            border: `1.5px solid ${color}`,
            borderRadius: 999,
            padding: '3px 10px 3px 6px',
            fontSize: 12,
            fontFamily: 'var(--font-body)',
            cursor: 'pointer',
            boxShadow: `0 0 12px ${color}66`,
          }}
        >
          <span className="sx-pulse" style={{ width: 9, height: 9, borderRadius: '50%', background: color, display: 'inline-block', color }} />
          {label}
          <span style={{ opacity: 0.7 }}>{kind === 'zoom' ? '⤢' : '→'}</span>
        </button>
      </Label>
    </group>
  );
}

// Tube along a list of points (smooth curve).
export function Tube({ points, radius = 0.05, color, segments, radial = 8, opacity = 1, emissive, closed = false, ...rest }) {
  const geom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    return new THREE.TubeGeometry(curve, segments || Math.max(8, points.length * 6), radius, radial, closed);
  }, [points, radius, segments, radial, closed]);
  return (
    <mesh geometry={geom} {...rest}>
      <meshStandardMaterial
        color={color}
        roughness={0.55}
        metalness={0.05}
        transparent={opacity < 1}
        opacity={opacity}
        emissive={emissive || '#000'}
        emissiveIntensity={emissive ? 0.35 : 0}
      />
    </mesh>
  );
}

// Standard light rig used by every level.
export function Lights({ intensity = 1 }) {
  return (
    <>
      <hemisphereLight args={['#dfe9ff', '#2a2018', 0.9 * intensity]} />
      <directionalLight position={[5, 8, 6]} intensity={1.6 * intensity} />
      <directionalLight position={[-6, -2, -4]} intensity={0.5 * intensity} color="#9fb8ff" />
    </>
  );
}

// Slowly bobbing group, for things floating in fluid.
export function Drift({ children, seed = 0, amp = 0.05, speed = 0.6, ...rest }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime * speed + seed * 13.7;
    ref.current.position.y = Math.sin(t) * amp;
    ref.current.rotation.z = Math.sin(t * 0.7) * amp * 0.6;
  });
  return <group {...rest}><group ref={ref}>{children}</group></group>;
}
