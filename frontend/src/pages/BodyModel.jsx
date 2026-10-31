import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { fitToVolumes } from '../lib/body/heartAtlas';
import { useHeartAtlas } from '../lib/body/useHeartAtlas';
import { useThinFilament } from '../lib/body/useThinFilament';
import { calciumState, CALCIUM_DISPLAY_THRESHOLD } from '../lib/body/proteins';
import { PROTEIN_KINDS } from '../components/body/proteinKinds';
import SOURCES, { sourceHref } from '../lib/body/sources';
import { useSimulation } from '../lib/body/useSimulation';
import { PARTS } from '../lib/body/parts';
import { MODEL, CHECKS, NOT_INCLUDED, NORMAL_RANGES } from '../lib/body/validation';
import CirculationDiagram from '../components/body/CirculationDiagram';
import PressureLegend from '../components/body/PressureLegend';

// three.js is heavy; load the 3D body in its own chunk.
const Body3D = lazy(() => import('../components/body/Body3D'));
import ConditionControls from '../components/body/ConditionControls';
import LearnPanel from '../components/body/LearnPanel';
import ClinicalReadout from '../components/body/ClinicalReadout';
import { computeMeasures, beatNumbers } from '../lib/body/measures';
import CONDITIONS from '../lib/body/conditions';
import ConditionStage from '../components/body/ConditionStage';
import CloseUps from '../components/body/CloseUps';
import { beatStats, CLOSEUPS } from '../lib/body/closeups';
import { lastBeat } from '../lib/body/clinical';
import Vitals from '../components/body/Vitals';
import { PressureTraces, PVLoop } from '../components/body/Charts';

const SPEEDS = [0.25, 1, 5, 20, 50];
// "Watch it develop": simulated seconds for the change, and playback speed.
const DEVELOP_S = 40;
const DEVELOP_SPEED = 5;

// Zoom ladder from the whole body down to molecules.
const LEVELS = [
  { id: 'body', label: 'Body', level: 'body', camera: 'body', ready: true },
  { id: 'chest', label: 'Chest', level: 'body', camera: 'chest', ready: true },
  { id: 'heart', label: 'Inside the heart', level: 'heart', camera: 'heart', ready: true },
  { id: 'vessels', label: 'Valves & vessels', level: 'vessels', camera: 'vessels', ready: true },
  { id: 'muscle', label: 'Heart muscle', level: 'muscle', camera: 'muscle', ready: false },
  { id: 'proteins', label: 'Proteins', level: 'proteins', camera: 'proteins', ready: true },
  { id: 'dna', label: 'DNA', level: 'dna', camera: 'dna', ready: false },
];

const VALVE_ROWS = [
  ['mitral', 'Mitral', 'q_mt', 'lung veins → LV'],
  ['aortic', 'Aortic', 'q_av', 'LV → aorta'],
  ['tricuspid', 'Tricuspid', 'q_tc', 'veins → RV'],
  ['pulmonary', 'Pulmonary', 'q_pv', 'RV → lungs'],
];

// Live labels for the heart cutaway.
function HeartOverlay({ sample, cut, onCut, compare, onCompare }) {
  if (!sample) return null;
  const box = { background: 'rgba(15,23,32,0.82)', border: '1px solid #2b3b4d', borderRadius: 8, padding: '6px 9px', color: '#e8eef5', fontSize: 12 };
  return (
    <>
      <div style={{ position: 'absolute', top: 10, left: 10, zIndex: 1, ...box }}>
        <div style={{ fontWeight: 600, marginBottom: 3 }}>Inside the heart <span style={{ fontWeight: 400, color: '#9fb2c6' }}>(four-chamber cut)</span></div>
        <div><span style={{ color: '#ff8a80' }}>■</span> Left ventricle {sample.p_lv.toFixed(0)} mmHg · {sample.v_lv.toFixed(0)} mL</div>
        <div><span style={{ color: '#82b1ff' }}>■</span> Right ventricle {sample.p_rv.toFixed(0)} mmHg · {sample.v_rv.toFixed(0)} mL</div>
        <div style={{ color: '#9fb2c6' }}>Aorta {sample.p_ao.toFixed(0)} mmHg · lung arteries {sample.p_pa.toFixed(0)} mmHg</div>
        <label style={{ display: 'flex', gap: 5, alignItems: 'center', marginTop: 4, cursor: 'pointer', color: '#c9d6e3' }}>
          <input type="checkbox" checked={cut} onChange={e => onCut(e.target.checked)} /> cut open
        </label>
        <label style={{ display: 'flex', gap: 5, alignItems: 'center', marginTop: 2, cursor: 'pointer', color: '#c9d6e3' }}>
          <input type="checkbox" checked={compare} onChange={e => onCompare(e.target.checked)} /> healthy heart alongside
        </label>
      </div>
      <div style={{ position: 'absolute', top: 10, right: 10, zIndex: 1, ...box }}>
        {VALVE_ROWS.map(([id, name, q, path]) => {
          const flow = Math.max(0, sample[q]);
          const open = flow > 0.5;
          return (
            <div key={id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: open ? '#3a8f55' : '#8a8178', display: 'inline-block' }} />
              <span style={{ minWidth: 64 }}>{name}</span>
              <span style={{ color: '#9fb2c6', minWidth: 92 }}>{path}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: 62, textAlign: 'right' }}>{open ? `${flow.toFixed(0)} mL/s` : 'shut'}</span>
            </div>
          );
        })}
        <div style={{ color: '#9fb2c6', marginTop: 3, fontSize: 11 }}>Jet length ∝ flow (0.15 mm per mL/s)</div>
      </div>
    </>
  );
}

const FILAMENT_MODES = [
  ['beat', 'Follow the heartbeat'],
  ['low-calcium', 'No calcium (6KN7)'],
  ['high-calcium', 'Calcium bound (6KN8)'],
];

// Controls and live labels for the thin filament view.
function ProteinOverlay({ sample, filament, mode, onMode }) {
  const box = { background: 'rgba(15,23,32,0.82)', border: '1px solid #2b3b4d', borderRadius: 8, padding: '6px 9px', color: '#e8eef5', fontSize: 12 };
  const a = sample ? sample.activation : 0;
  const shown = mode === 'beat' ? calciumState(a) : mode;
  const state = filament.set?.states.find(st => st.label === shown);
  return (
    <>
      <div style={{ position: 'absolute', top: 10, left: 10, zIndex: 1, maxWidth: 300, ...box }}>
        <div style={{ fontWeight: 600, marginBottom: 3 }}>Thin filament of heart muscle <span style={{ fontWeight: 400, color: '#9fb2c6' }}>(measured structure)</span></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '4px 0' }}>
          {FILAMENT_MODES.map(([id, label]) => (
            <button key={id} onClick={() => onMode(id)} style={{ fontSize: 11.5, padding: '2px 7px', borderRadius: 6, cursor: 'pointer', border: '1px solid #3d5168', background: mode === id ? '#c0622f' : 'transparent', color: '#e8eef5' }}>{label}</button>
          ))}
        </div>
        <div>Showing: <strong>{shown === 'high-calcium' ? 'calcium bound' : 'no calcium'}</strong>{state && <span style={{ color: '#9fb2c6' }}> · PDB {state.id}, {state.resolution} Å cryo-EM</span>}</div>
        {mode === 'beat' && (
          <div style={{ marginTop: 4 }}>
            <div style={{ color: '#9fb2c6', fontSize: 11 }}>Model activation e(t) {a.toFixed(2)} (switch at {CALCIUM_DISPLAY_THRESHOLD})</div>
            <div style={{ height: 5, background: '#2b3b4d', borderRadius: 3, position: 'relative', marginTop: 2 }}>
              <div style={{ width: `${Math.min(100, a * 100)}%`, height: '100%', background: '#c0622f', borderRadius: 3 }} />
              <div style={{ position: 'absolute', left: `${CALCIUM_DISPLAY_THRESHOLD * 100}%`, top: -2, width: 1, height: 9, background: '#e8eef5' }} />
            </div>
          </div>
        )}
        {filament.error && <div style={{ color: '#ff8a80' }}>Could not load the structures: {filament.error}</div>}
        {!filament.set && !filament.error && <div style={{ color: '#9fb2c6' }}>Loading structures…</div>}
      </div>
      <div style={{ position: 'absolute', top: 10, right: 10, zIndex: 1, ...box }}>
        {Object.entries(PROTEIN_KINDS).map(([k, p]) => (
          <div key={k} title={p.role} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: p.color, display: 'inline-block' }} />{p.label}
          </div>
        ))}
        <div style={{ color: '#9fb2c6', marginTop: 2, fontSize: 11 }}>faint orange = other state</div>
      </div>
    </>
  );
}

const cite = (key, label) => (
  <a href={sourceHref(SOURCES[key])} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>{label || `doi:${SOURCES[key].doi}`}</a>
);

// What the proteins view shows, and what it does not.
function ProteinNote() {
  return (
    <div style={{ marginTop: 8, fontSize: 12.5, lineHeight: 1.55 }}>
      <p style={{ margin: 0 }}>
        <strong>What you are looking at.</strong> Inside every heart muscle cell, thin filaments like this one slide past myosin to shorten the cell. At rest, tropomyosin (orange) covers the sites on actin where myosin heads bind. When calcium binds troponin, the troponin–tropomyosin complex moves and uncovers those sites, so the heart contracts (OpenStax A&P {cite('openstaxCardiacMuscle', '§19.2')}, {cite('openstaxMuscle', '§10.3')}).
        In these two cryo-EM structures, tropomyosin shifts by about 10 Å around the filament when calcium binds, less near the tropomyosin head-to-tail junction, and the troponin core turns about 30° (Yamada et al. 2020, {cite('yamada2020')}). Compare the solid and faint orange rods.
      </p>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
        {Object.entries(PROTEIN_KINDS).map(([k, p]) => (
          <li key={k}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: p.color, marginRight: 5 }} /><strong>{p.label}</strong>: {p.role}</li>
        ))}
      </ul>
      <p style={{ margin: '6px 0 0', color: 'var(--color-text-muted)', fontSize: 11.5 }}>
        <strong>Not simulated.</strong> The circulation model has no calcium and no proteins. “Follow the heartbeat” only switches between the two published structures when the model’s activation curve crosses {CALCIUM_DISPLAY_THRESHOLD} (our display choice, for timing), and there is no in-between motion. Conditions you set do not change these proteins.
        Structures: RCSB Protein Data Bank 6KN7 and 6KN8, backbone (C-alpha) traces, superposed on actin. Troponin and tropomyosin are human; the actin is rabbit skeletal muscle actin, which the authors used to build the filament.
      </p>
    </div>
  );
}

export default function BodyModel() {
  const sim = useSimulation();
  const [selected, setSelected] = useState(null);
  const [display, setDisplay] = useState('3d');
  const [leftTab, setLeftTab] = useState('learn');
  const [highlight, setHighlight] = useState([]);
  const [camera, setCamera] = useState('body');
  const [level, setLevel] = useState('body');
  const [cut, setCut] = useState(true);
  const [filamentMode, setFilamentMode] = useState('beat');
  const [showInfo, setShowInfo] = useState(false);
  const [conditionId, setConditionId] = useState('healthy');
  const [levelIndex, setLevelIndex] = useState(2);
  const [learn, setLearn] = useState({ key: 0, lesson: null });
  const [compareHeart, setCompareHeart] = useState(true);
  const period = sim.view.beat ? 60 / sim.view.beat.heart_rate_bpm : null;

  // The model's latest beat as end-diastolic/end-systolic volumes for both
  // ventricles; the heart atlas is fitted to these.
  const { beat, samples } = sim.view;
  const heartTargets = useMemo(() => {
    if (!beat || !period || !samples.length) return null;
    const tEnd = samples[samples.length - 1].t;
    const last = samples.filter(x => x.t > tEnd - period);
    const rv = last.map(x => x.v_rv);
    const round = v => Math.round(v * 10) / 10;
    return { lv_edv: round(beat.lv_edv_ml), lv_esv: round(beat.lv_esv_ml), rv_edv: round(Math.max(...rv)), rv_esv: round(Math.min(...rv)) };
  }, [beat, samples, period]);
  const heart = useHeartAtlas(display === '3d' ? heartTargets : null);
  const filament = useThinFilament(display === '3d' && level === 'proteins');
  const measures = useMemo(() => computeMeasures(samples, beat), [samples, beat]);
  const nowNumbers = useMemo(() => beatNumbers(samples, beat), [samples, beat]);

  // The healthy heart for side-by-side comparison: the atlas fitted to the
  // normal beat, replaying that recorded beat in step with the clock.
  const normal = sim.normal;
  const healthyFit = useMemo(() => {
    if (!heart.atlas || !normal) return null;
    const rv = normal.loop.map(x => x.v_rv);
    return fitToVolumes(heart.atlas, { lv_edv: normal.beat.lv_edv_ml, lv_esv: normal.beat.lv_esv_ml, rv_edv: Math.max(...rv), rv_esv: Math.min(...rv) });
  }, [heart.atlas, normal]);
  const { getLatest } = sim;
  const getHealthy = useCallback(() => {
    const now = getLatest();
    const loop = normal?.loop;
    if (!now || !loop?.length) return null;
    const t0 = loop[0].t;
    const span = loop[loop.length - 1].t - t0;
    const phase = (((now.t - t0) % span) + span) % span;
    let i = Math.min(loop.length - 1, Math.round((phase / span) * (loop.length - 1)));
    while (i > 0 && loop[i].t - t0 > phase) i--;
    return loop[i];
  }, [getLatest, normal]);
  const closeStats = useMemo(() => (
    normal && samples.length && period ? { now: beatStats(lastBeat(samples, period)), healthy: beatStats(normal.loop) } : null
  ), [normal, samples, period]);
  const compare = level === 'heart' && compareHeart && healthyFit ? { fit: healthyFit, getLatest: getHealthy } : null;

  // Condition stage: every control at normal except the chosen condition's.
  const defaults = () => Object.fromEntries(sim.metadata.controls.map(c => [c.key, c.default]));
  const targetsFor = (id, i) => {
    const c = CONDITIONS.find(x => x.id === id);
    const t = defaults();
    if (c) t[c.control] = c.levels[i].value;
    return t;
  };
  const labelFor = (id, i) => {
    const c = CONDITIONS.find(x => x.id === id);
    return c ? `${c.name}, ${c.levels[i].label.toLowerCase()}` : 'Healthy';
  };
  const develop = (id = conditionId, i = levelIndex) => {
    sim.rampTo(targetsFor(id, i), DEVELOP_S, { mark: labelFor(id, i) });
    sim.setSpeed(DEVELOP_SPEED);
    sim.setRunning(true);
  };
  const jump = () => {
    const t = targetsFor(conditionId, levelIndex);
    for (const [k, v] of Object.entries(t)) sim.setControl(k, v);
    sim.markTrend(labelFor(conditionId, levelIndex));
    sim.setSpeed(20);
    sim.setRunning(true);
  };
  const recover = () => {
    sim.rampTo(defaults(), DEVELOP_S, { mark: 'Back to healthy' });
    sim.setSpeed(DEVELOP_SPEED);
    sim.setRunning(true);
  };
  const selectCondition = (id, i) => {
    setConditionId(id);
    setLevelIndex(i);
    if (id === 'healthy') recover();
    else develop(id, i);
  };

  // A lesson's "try it" button: optionally reset every condition, set some,
  // and fast-forward so the body settles.
  const runAction = a => {
    if (a.reset) sim.resetControls();
    for (const [k, v] of Object.entries(a.set || {})) sim.setControl(k, v);
    if (a.speed != null) sim.setSpeed(a.speed);
    sim.setRunning(true);
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto', padding: '1.5rem 1.25rem 3rem' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '0.75rem 1.5rem', marginBottom: '1rem' }}>
        <div style={{ maxWidth: 760 }}>
          <h1 style={{ margin: '0 0 0.3rem', fontSize: '2.3rem' }}>Human Body Model</h1>
          <p style={{ margin: 0, color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
            A physics-based simulation of the heart and circulation, running live in your browser. Change a condition and watch the
            body respond. Every part shows how it has been checked against data.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: '#9a6700', background: '#fdf3dc', border: '1px solid #f0d9a0', borderRadius: 999, padding: '3px 10px' }}>
            ! For education only, not medical advice
          </span>
          <button onClick={() => setShowInfo(true)} style={btn(true)}>Model &amp; validation</button>
        </div>
      </header>

      {sim.status === 'error' && <p style={{ color: '#b3261e' }}>The simulation stopped: {sim.error}</p>}
      {sim.status === 'loading' && <p style={{ color: 'var(--color-text-muted)' }}>Loading the model and letting it settle into a steady heartbeat…</p>}

      {sim.metadata && sim.status === 'ready' && (
        <ConditionStage
          sim={sim}
          nowNumbers={nowNumbers}
          closeStats={closeStats}
          getHealthy={getHealthy}
          conditionId={conditionId}
          levelIndex={levelIndex}
          onSelect={selectCondition}
          onDevelop={() => develop()}
          onJump={jump}
          onRecover={() => { setConditionId('healthy'); recover(); }}
          onLesson={id => { setLeftTab('learn'); setLearn(l => ({ key: l.key + 1, lesson: id })); }}
        />
      )}

      {sim.metadata && sim.status === 'ready' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 300px) minmax(0, 1fr) minmax(300px, 380px)', gap: '1rem', alignItems: 'start' }} className="body-grid">
          <style>{`@media (max-width: 1150px) { .body-grid { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>

          <div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <button onClick={() => setLeftTab('learn')} style={btn(leftTab === 'learn')}>Learn</button>
              <button onClick={() => setLeftTab('conditions')} style={btn(leftTab === 'conditions')}>Fine controls</button>
            </div>
            {leftTab === 'learn' ? (
              <LearnPanel key={learn.key} initialLesson={learn.lesson} onAction={runAction} onStep={setHighlight} onFreePlay={() => setLeftTab('conditions')} />
            ) : (
              <ConditionControls
                controls={sim.metadata.controls}
                values={sim.values}
                onChange={sim.setControl}
                onReset={sim.resetControls}
              />
            )}
          </div>

          <main>
            <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '0.75rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8, alignItems: 'center' }}>
                <button onClick={() => setDisplay('3d')} style={btn(display === '3d')}>3D body</button>
                <button onClick={() => setDisplay('schematic')} style={btn(display === 'schematic')}>Schematic</button>
                {display === '3d' && (
                  <nav aria-label="Zoom level" style={{ marginLeft: 'auto', display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', fontSize: 12.5 }}>
                    {LEVELS.map((l, i) => (
                      <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {i > 0 && <span style={{ color: 'var(--color-text-muted)' }}>›</span>}
                        <button
                          disabled={!l.ready}
                          title={l.ready ? '' : 'Coming next'}
                          onClick={() => { setLevel(l.level); setCamera(l.camera); }}
                          style={{ ...btn(level === l.level && camera === l.camera), opacity: l.ready ? 1 : 0.45, cursor: l.ready ? 'pointer' : 'default', padding: '0.25rem 0.65rem' }}
                        >
                          {l.label}
                        </button>
                      </span>
                    ))}
                  </nav>
                )}
              </div>
              {display === '3d' ? (
                <>
                  {level === 'vessels' ? (
                    <div>
                      <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.5 }}>
                        Each structure healthy (left) and now (right), live. Valves open as blood flows; dots move at a speed proportional to blood velocity; colours show pressure (same scales as the 3D body). <span style={{ color: 'var(--color-text-muted)' }}>First version: sizes come from the relations in each caption; vessel wall thickening and other long-term changes are not modelled.</span>
                      </p>
                      <CloseUps ids={Object.keys(CLOSEUPS)} getNow={sim.getLatest} getHealthy={getHealthy} stats={closeStats} values={sim.values} />
                      <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--color-text-muted)' }}>
                        Gorlin R, Gorlin SG. Hydraulic formula for calculation of the area of the stenotic mitral valve, other cardiac valves, and central circulatory shunts. Am Heart J 1951;41:1–29 (<a href="https://doi.org/10.1016/0002-8703(51)90002-6" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi</a>). Simplified Bernoulli and the 4 m/s threshold: Baumgartner et al. 2017 (<a href="https://doi.org/10.1093/ehjci/jew335" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi</a>). Poiseuille’s law: OpenStax A&amp;P 2e <a href="https://openstax.org/books/anatomy-and-physiology-2e/pages/20-2-blood-flow-blood-pressure-and-resistance" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>§20.2</a>.
                      </p>
                    </div>
                  ) : (
                  <div style={{ height: 'min(70vh, 640px)', minHeight: 420, position: 'relative' }}>
                    {level === 'heart' && <HeartOverlay sample={sim.view.latest} cut={cut} onCut={setCut} compare={compareHeart} onCompare={setCompareHeart} />}
                    {compare && (
                      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 30, zIndex: 1, display: 'flex', justifyContent: 'space-around', pointerEvents: 'none' }}>
                        {['Healthy', 'Now'].map(t => (
                          <span key={t} style={{ background: 'rgba(15,23,32,0.82)', border: '1px solid #2b3b4d', borderRadius: 999, padding: '3px 12px', color: '#e8eef5', fontSize: 13, fontWeight: 600 }}>{t}</span>
                        ))}
                      </div>
                    )}
                    {level === 'proteins' && <ProteinOverlay sample={sim.view.latest} filament={filament} mode={filamentMode} onMode={setFilamentMode} />}
                    <div style={{ position: 'absolute', left: 10, bottom: 8, zIndex: 1, fontSize: 11.5, color: '#9fb2c6', pointerEvents: 'none' }}>
                      Drag to rotate · scroll to zoom toward the cursor · right-drag to pan · double-click anything to focus on it
                    </div>
                    <Suspense fallback={<div style={{ height: '100%', borderRadius: 10, background: '#0f1720' }} />}>
                      <Body3D getLatest={sim.getLatest} selected={selected} onSelect={id => setSelected(id)} view={camera} atlas={heart.atlas} fit={heart.fit} level={level} cut={cut} filament={filament.set} filamentMode={filamentMode} compare={compare} />
                    </Suspense>
                  </div>
                  )}
                  {level === 'vessels' ? null : level === 'proteins' ? <ProteinNote /> : (
                  <>
                  {heart.fit && <HeartFitNote fit={heart.fit} />}
                  <div style={{ marginTop: 8 }}><PressureLegend sample={sim.view.latest} /></div>
                  <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--color-text-muted)' }}>
                    Anatomy: BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 Japan (Mitsuhashi et al. 2009,{' '}
                    <a href="https://doi.org/10.1093/nar/gkn613" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi:10.1093/nar/gkn613</a>).
                    Each vessel group is coloured by the pressure of the one model compartment it belongs to. Ventricles: UK Biobank biventricular atlas, 630 healthy adults (Mauger et al. 2019,{' '}
                    <a href="https://doi.org/10.1186/s12968-019-0551-6" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi:10.1186/s12968-019-0551-6</a>; Cardiac Atlas Project; biv-me template), used for education. Atria are not in the model and are shown static.
                  </p>
                  </>
                  )}
                </>
              ) : (
                <CirculationDiagram sample={sim.view.latest} volumeMoved={sim.view.volumeMoved} selected={selected} onSelect={id => setSelected(selected === id ? null : id)} />
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
                <button onClick={() => sim.setRunning(!sim.running)} style={btn(true)} aria-label={sim.running ? 'Pause' : 'Play'}>
                  {sim.running ? '❚❚ Pause' : '▶ Play'}
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>Speed</span>
                {SPEEDS.map(s => (
                  <button key={s} onClick={() => sim.setSpeed(s)} style={btn(sim.speed === s)}>{`${s}×`}</button>
                ))}
                <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--color-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  simulated time {formatTime(sim.view.time)}
                </span>
              </div>
            </section>

            <section style={{ marginTop: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '0.7rem 0.85rem', minHeight: 64 }}>
              {selected ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{PARTS[selected].name}</strong>
                    <button onClick={() => setSelected(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }} aria-label="Close">✕</button>
                  </div>
                  <p style={{ margin: '0.3rem 0 0', fontSize: 14, lineHeight: 1.55 }}>{PARTS[selected].text}</p>
                </>
              ) : (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-muted)' }}>
                  Click the heart, arteries, veins or lung vessels (or anything in the schematic) to learn what it does and how the model represents it.
                </p>
              )}
            </section>
          </main>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <ClinicalReadout measures={measures} highlight={highlight} />
            <Vitals beat={sim.view.beat} normal={sim.normal?.beat} />
            <PVLoop samples={sim.view.samples} period={period} normalLoop={sim.normal?.loop} />
            <PressureTraces samples={sim.view.samples} />
          </aside>
        </div>
      )}

      {showInfo && <InfoDialog onClose={() => setShowInfo(false)} />}
    </div>
  );
}

// How the fitted heart compares with healthy hearts.
function HeartFitNote({ fit }) {
  let k = 0;
  fit.z.forEach((v, i) => { if (Math.abs(v) > Math.abs(fit.z[k])) k = i; });
  const sd = Math.abs(fit.z[k]);
  return (
    <div style={{ marginTop: 8, fontSize: 12.5, lineHeight: 1.5, padding: '0.45rem 0.65rem', borderRadius: 8, background: fit.atypical ? '#fdf3dc' : 'var(--color-bg)', border: `1px solid ${fit.atypical ? '#f0d9a0' : 'var(--color-border)'}` }}>
      <strong>Heart shape:</strong> the most typical healthy heart (UK Biobank atlas) whose ventricles hold this beat’s volumes:
      LV {fit.volumes.ed.lv.toFixed(0)}→{fit.volumes.es.lv.toFixed(0)} mL, RV {fit.volumes.ed.rv.toFixed(0)}→{fit.volumes.es.rv.toFixed(0)} mL. Largest departure from the healthy mean: shape mode {k + 1}, {sd.toFixed(1)} SD.
      {fit.atypical && <span style={{ color: '#9a6700', fontWeight: 600 }}> ! Outside healthy variation (beyond 3 SD): real hearts with these volumes look different, and the atlas cannot show how.</span>}
    </div>
  );
}

function InfoDialog({ onClose }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Model and validation" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(20,16,12,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 50 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--color-surface)', borderRadius: 14, maxWidth: 720, width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '1.25rem 1.4rem', lineHeight: 1.55 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 style={{ margin: 0 }}>Model &amp; validation</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer' }} aria-label="Close">✕</button>
        </div>
        <h3 style={{ marginBottom: 4 }}>The model</h3>
        <p style={{ margin: 0, fontSize: 14 }}>
          {MODEL.name}. {MODEL.citation}{' '}
          <a href={`https://doi.org/${MODEL.doi}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi:{MODEL.doi}</a>.
          Parameters come from the curated <a href={MODEL.cellml} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>Physiome CellML model</a>.
          The engine is written in Rust and runs in your browser as WebAssembly.
        </p>
        <h3 style={{ marginBottom: 4 }}>How it has been checked</h3>
        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: 14 }}>
          {CHECKS.map(c => (
            <li key={c.what} style={{ marginBottom: 6 }}>
              <span style={{ fontWeight: 600, color: c.status === 'pass' ? '#2f7d4a' : '#9a6700' }}>{c.status === 'pass' ? '✓ Pass' : '! Known discrepancy'}</span>{' '}
              <strong>{c.what}.</strong> {c.detail}
            </li>
          ))}
        </ul>
        <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>
          Normal ranges: {NORMAL_RANGES.source},{' '}
          <a href={`https://doi.org/${NORMAL_RANGES.doi}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>doi:{NORMAL_RANGES.doi}</a>.
        </p>
        <h3 style={{ marginBottom: 4 }}>Not in the model yet</h3>
        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: 14 }}>
          {NOT_INCLUDED.map(n => <li key={n}>{n}</li>)}
        </ul>
      </div>
    </div>
  );
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

function btn(active) {
  return {
    border: `1px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-accent)' : 'var(--color-surface)',
    color: active ? '#fff' : 'var(--color-text)',
    borderRadius: 999,
    padding: '0.3rem 0.8rem',
    fontSize: 13,
    cursor: 'pointer',
    fontFamily: 'var(--font-body)',
  };
}
