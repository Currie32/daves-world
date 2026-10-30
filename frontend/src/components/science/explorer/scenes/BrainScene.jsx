import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Hotspot, Label, Lights } from '../three-helpers';
import { Frame, Part } from '../anatomy';
import { lateral, makeFrame, partPoint, useAnatomy } from '../anatomyData';
import { X } from '../util';

// The brain (BodyParts3D), one mesh per region. Overlays colour each region by
// when it is reached by tau tangles (Braak stages; Braak & Braak 1991) or
// amyloid plaques (Thal phases; Thal et al. 2002). Mapping the stages onto
// whole gyri is an approximation.
const FRAME = makeFrame([0, -80, 1550], 190, 10);

const NAMES = {
  frontal: 'Frontal lobe (association cortex)',
  precentral: 'Precentral gyrus (primary motor cortex)',
  postcentral: 'Postcentral gyrus (primary sensory cortex)',
  parietal: 'Parietal lobe',
  occipital: 'Occipital lobe (visual cortex)',
  temporalSup: 'Superior temporal gyrus',
  temporalMid: 'Middle temporal gyrus',
  temporalInf: 'Inferior temporal gyrus',
  fusiform: 'Fusiform gyrus',
  parahippocampal: 'Parahippocampal gyrus (entorhinal cortex)',
  hippocampus: 'Hippocampus',
  amygdala: 'Amygdala',
  cingulate: 'Cingulate gyrus',
  insula: 'Insula',
  thalamus: 'Thalamus',
  basalGanglia: 'Basal ganglia',
  corpusCallosum: 'Corpus callosum',
  ventricles: 'Ventricles',
  fornix: 'Fornix',
  brainstem: 'Brainstem',
  cerebellum: 'Cerebellum',
  whiteMatter: 'White matter',
};

const CORTEX = ['frontal', 'precentral', 'postcentral', 'parietal', 'occipital', 'temporalSup', 'temporalMid', 'temporalInf', 'fusiform', 'cingulate', 'insula', 'parahippocampal'];
const DEEP = ['hippocampus', 'amygdala', 'thalamus', 'basalGanglia', 'fornix', 'corpusCallosum', 'ventricles'];

const ONSET = {
  tau: { parahippocampal: 1, hippocampus: 2, amygdala: 3, fusiform: 3, temporalInf: 4, insula: 4, cingulate: 4, temporalMid: 5, temporalSup: 5, frontal: 5, parietal: 5, occipital: 5.5, precentral: 6, postcentral: 6 },
  amyloid: {
    frontal: 1, precentral: 1, postcentral: 1, parietal: 1, occipital: 1, temporalSup: 1, temporalMid: 1, temporalInf: 1, fusiform: 1, cingulate: 1, insula: 1,
    parahippocampal: 2, hippocampus: 2, amygdala: 2, basalGanglia: 3, thalamus: 3, brainstem: 4, cerebellum: 5,
  },
};

const STAGE_TEXT = {
  tau: [
    'No tangles yet.',
    'Braak I: transentorhinal cortex. No symptoms.',
    'Braak II: entorhinal cortex and hippocampus (CA1). Usually still no symptoms.',
    'Braak III: limbic regions — amygdala, fusiform gyrus. Subtle memory changes may start.',
    'Braak IV: inferior temporal cortex, insula, cingulate. Often mild cognitive impairment.',
    'Braak V: association cortex across the frontal, parietal and temporal lobes. Dementia.',
    'Braak VI: even primary motor, sensory and visual cortex. Severe dementia.',
  ],
  amyloid: [
    'No plaques yet.',
    'Thal 1: plaques scattered through the neocortex.',
    'Thal 2: allocortex: entorhinal cortex and hippocampus.',
    'Thal 3: basal ganglia and thalamus.',
    'Thal 4: brainstem.',
    'Thal 5: cerebellum. Plaques throughout the brain.',
  ],
};

export function BrainControls({ state, setState }) {
  const mode = state.mode || 'anatomy';
  const max = mode === 'amyloid' ? 5 : 6;
  const stage = Math.min(state.stage ?? 2, max);
  const btn = (m, label, color) => (
    <button
      key={m}
      onClick={() => setState({ mode: m, stage: m === 'amyloid' ? 1 : 2 })}
      style={{
        background: mode === m ? color : 'transparent',
        color: mode === m ? '#111' : '#e8eef5',
        border: `1.5px solid ${color}`,
        borderRadius: 999,
        padding: '3px 10px',
        fontSize: 13,
        cursor: 'pointer',
        fontFamily: 'var(--font-body)',
      }}
    >
      {label}
    </button>
  );
  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {btn('anatomy', 'Anatomy', '#9fb2c6')}
        {btn('tau', 'Tau (Braak)', X.tau)}
        {btn('amyloid', 'Amyloid (Thal)', X.amyloid)}
      </div>
      {mode !== 'anatomy' && (
        <>
          <input type="range" min={0} max={max} value={stage} onChange={e => setState({ stage: Number(e.target.value) })} style={{ width: '100%', accentColor: mode === 'tau' ? X.tau : X.amyloid }} />
          <div style={{ fontSize: 12.5, color: '#c9d6e3' }}>{STAGE_TEXT[mode][stage]}</div>
        </>
      )}
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#9fb2c6', marginTop: 8, cursor: 'pointer' }}>
        <input type="checkbox" checked={state.xray ?? true} onChange={e => setState({ xray: e.target.checked })} />
        See-through cortex (shows hippocampus and deep structures)
      </label>
    </div>
  );
}

const BASE = new THREE.Color('#e8c4b9');
const DEEP_BASE = new THREE.Color('#d7a596');

export default function BrainScene({ level, state, onHotspot }) {
  const parts = useAnatomy('/science/models/brain.glb');
  const [hover, setHover] = useState(null);
  const mode = state.mode || 'anatomy';
  const stage = state.stage ?? 2;
  const xray = state.xray ?? true;

  const colors = useMemo(() => {
    const out = {};
    const hue = new THREE.Color(mode === 'tau' ? X.tau : X.amyloid);
    for (const name of Object.keys(NAMES)) {
      const base = CORTEX.includes(name) ? BASE : DEEP_BASE;
      if (mode === 'anatomy') {
        out[name] = name === 'hippocampus' ? new THREE.Color(X.highlight) : name === 'parahippocampal' ? new THREE.Color('#e89ab4') : base.clone();
        continue;
      }
      const at = ONSET[mode][name];
      const k = at && stage >= Math.floor(at) ? Math.min(1, 0.55 + (stage - at) * 0.2) : 0;
      out[name] = base.clone().lerp(hue, k);
    }
    return out;
  }, [mode, stage]);

  const anchors = useMemo(() => ({
    hippocampus: FRAME.toScene(lateral(parts.hippocampus)),
    cerebellum: FRAME.toScene(partPoint(parts.cerebellum, 'bottom')),
  }), [parts]);

  const hoverProps = name => ({
    onPointerOver: e => { e.stopPropagation(); setHover({ name, point: e.point.toArray() }); },
    onPointerOut: () => setHover(h => (h?.name === name ? null : h)),
  });

  const cortexOpacity = xray ? (mode === 'anatomy' ? 0.22 : 0.55) : 1;
  return (
    <group>
      <Lights />
      <Frame frame={FRAME}>
        {CORTEX.map(name => parts[name] && (
          <Part
            key={name}
            part={parts[name]}
            renderOrder={2}
            {...hoverProps(name)}
            material={<meshStandardMaterial color={colors[name]} roughness={0.55} transparent={cortexOpacity < 1} opacity={cortexOpacity} depthWrite={cortexOpacity === 1} emissive={hover?.name === name ? '#553322' : '#000'} />}
          />
        ))}
        {DEEP.map(name => parts[name] && (xray || name === 'hippocampus' || name === 'amygdala') && (
          <Part
            key={name}
            part={parts[name]}
            {...hoverProps(name)}
            material={
              <meshStandardMaterial
                color={colors[name]}
                roughness={0.5}
                transparent={name === 'ventricles' || name === 'corpusCallosum' || name === 'fornix'}
                opacity={name === 'ventricles' ? 0.35 : name === 'corpusCallosum' || name === 'fornix' ? 0.5 : 1}
                emissive={name === 'hippocampus' && mode === 'anatomy' ? X.highlight : hover?.name === name ? '#553322' : '#000'}
                emissiveIntensity={name === 'hippocampus' && mode === 'anatomy' ? 0.4 : 1}
              />
            }
          />
        ))}
        {['brainstem', 'cerebellum'].map(name => parts[name] && (
          <Part key={name} part={parts[name]} {...hoverProps(name)} material={<meshStandardMaterial color={colors[name]} roughness={0.6} emissive={hover?.name === name ? '#553322' : '#000'} />} />
        ))}
      </Frame>
      {hover && (
        <Label position={hover.point} style={{ pointerEvents: 'none' }}>
          <div style={{ transform: 'translate(12px, -50%)', background: 'rgba(15,23,32,0.85)', color: '#fff', fontSize: 12, padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap', border: '1px solid #2b3b4d' }}>
            {NAMES[hover.name]}
          </div>
        </Label>
      )}
      {level.hotspots.map(h => anchors[h.id] && (
        <Hotspot key={h.id} position={anchors[h.id]} label={h.label} kind={h.to ? 'zoom' : 'topic'} onClick={() => onHotspot(h, anchors[h.id])} />
      ))}
    </group>
  );
}
