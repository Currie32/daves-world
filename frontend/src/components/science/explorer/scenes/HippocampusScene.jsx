import { useMemo } from 'react';
import { Hotspot, Lights } from '../three-helpers';
import { Frame, Part } from '../anatomy';
import { lateral, makeFrame, useAnatomy } from '../anatomyData';
import { X } from '../util';

// Close-up of the medial temporal lobe (BodyParts3D): hippocampus, the
// parahippocampal gyrus (entorhinal cortex in front), amygdala and fornix, with
// the surrounding temporal lobe and ventricles as ghosts for context.
const FRAME = makeFrame([0, -78, 1540], 100, 10);

const SOLID = {
  hippocampus: X.highlight,
  parahippocampal: '#e89ab4',
  amygdala: '#8fd1a8',
  fornix: '#e9dcc8',
};
const GHOST = { ventricles: '#7fb3e6', temporalInf: '#e8c4b9', fusiform: '#e8c4b9', temporalMid: '#e8c4b9', thalamus: '#d7a596' };

export default function HippocampusScene({ level, onHotspot }) {
  const parts = useAnatomy('/science/models/brain.glb');
  const anchors = useMemo(() => ({
    tissue: FRAME.toScene(lateral(parts.hippocampus, 10)),
    entorhinal: FRAME.toScene(lateral(parts.parahippocampal, 8)).map((v, i) => (i === 2 ? v + 1.2 : v)),
    amygdala: FRAME.toScene(lateral(parts.amygdala, 6)),
  }), [parts]);
  return (
    <group>
      <Lights />
      <Frame frame={FRAME}>
        {Object.entries(SOLID).map(([k, color]) => parts[k] && (
          <Part key={k} part={parts[k]} material={<meshStandardMaterial color={color} roughness={0.45} emissive={k === 'hippocampus' ? X.highlight : '#000'} emissiveIntensity={0.25} />} />
        ))}
        {Object.entries(GHOST).map(([k, color]) => parts[k] && (
          <Part key={k} part={parts[k]} renderOrder={2} material={<meshStandardMaterial color={color} roughness={0.6} transparent opacity={k === 'ventricles' ? 0.25 : 0.12} depthWrite={false} />} />
        ))}
      </Frame>
      {level.hotspots.map(h => anchors[h.id] && (
        <Hotspot key={h.id} position={anchors[h.id]} label={h.label} kind={h.to ? 'zoom' : 'topic'} onClick={() => onHotspot(h, anchors[h.id])} />
      ))}
    </group>
  );
}
