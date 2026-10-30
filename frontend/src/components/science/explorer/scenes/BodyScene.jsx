import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Hotspot, Lights } from '../three-helpers';
import { Frame, Part } from '../anatomy';
import { makeFrame, partPoint, useAnatomy } from '../anatomyData';
import { X } from '../util';

// Whole body (BodyParts3D): see-through skin, faint skeleton, a few organs for
// orientation, and the brain glowing as the way in.
const FRAME = makeFrame([0, -100, 790], 1720, 10);

const ORGANS = {
  heart: '#c8403a',
  aorta: '#d0524a',
  kidneys: '#9a3b34',
  gut: '#d9a77a',
  airway: '#c9d6e3',
};

export default function BodyScene({ level, onHotspot }) {
  const parts = useAnatomy('/science/models/body.glb');
  const glow = useRef();
  useFrame(({ clock }) => {
    if (glow.current) glow.current.emissiveIntensity = 0.8 + Math.sin(clock.elapsedTime * 2.2) * 0.3;
  });

  const anchors = useMemo(() => ({
    brain: FRAME.toScene(partPoint(parts.brain, 'top')).map((v, i) => (i === 1 ? v + 0.15 : v)),
  }), [parts]);

  return (
    <group>
      <Lights />
      <Frame frame={FRAME}>
        {parts.skeleton && (
          <Part part={parts.skeleton} material={<meshStandardMaterial color={X.bone} roughness={0.7} transparent opacity={0.32} depthWrite={false} />} />
        )}
        {Object.entries(ORGANS).map(([k, color]) => parts[k] && (
          <Part key={k} part={parts[k]} material={<meshStandardMaterial color={color} roughness={0.5} transparent opacity={0.8} />} />
        ))}
        {['brain', 'hindbrain'].map(k => parts[k] && (
          <Part
            key={k}
            part={parts[k]}
            material={<meshStandardMaterial ref={k === 'brain' ? glow : undefined} color="#f0b3a8" emissive={X.highlight} emissiveIntensity={0.45} roughness={0.45} />}
          />
        ))}
        {parts.skin && (
          <Part
            part={parts.skin}
            renderOrder={2}
            material={<meshStandardMaterial color={X.skin} roughness={0.6} transparent opacity={0.13} depthWrite={false} side={THREE.FrontSide} />}
          />
        )}
      </Frame>
      {level.hotspots.map(h => anchors[h.id] && (
        <Hotspot key={h.id} position={anchors[h.id]} label={h.label} onClick={() => onHotspot(h, anchors[h.id])} />
      ))}
    </group>
  );
}
