import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import { fitToVolumes } from '../lib/body/heartAtlas';
import { useHeartAtlas } from '../lib/body/useHeartAtlas';
import { useThinFilament } from '../lib/body/useThinFilament';
import { calciumState } from '../lib/body/proteins';
import { PROTEIN_KINDS } from '../components/body/proteinKinds';
import { useSimulation } from '../lib/body/useSimulation';
import { PARTS } from '../lib/body/parts';
import { MODEL, CHECKS, NOT_INCLUDED, NORMAL_RANGES } from '../lib/body/validation';
import CirculationDiagram from '../components/body/CirculationDiagram';
import ConditionControls from '../components/body/ConditionControls';
import ClinicalReadout from '../components/body/ClinicalReadout';
import { computeMeasures, beatNumbers } from '../lib/body/measures';
import CONDITIONS from '../lib/body/conditions';
import { poiseuilleRadiusRatio, valveAreaRatio } from '../lib/body/hemodynamics';
import TourPanel from '../components/body/TourPanel';
import { RAMPS } from '../lib/body/ramps';
import { lastBeat } from '../lib/body/clinical';
import { sarcomereLength } from '../lib/body/sarcomere';
import { tissueFor, shortName } from '../lib/body/tissue';
import SOURCES, { sourceHref } from '../lib/body/sources';
import TrendCharts from '../components/body/TrendCharts';
import Vitals from '../components/body/Vitals';
import { PressureTraces, PVLoop } from '../components/body/Charts';
import ScaleLadder from '../components/body/ScaleLadder';
import { ladderFor, stepLevel, VIEW_LEVEL } from '../lib/body/ladder';
import { MOLECULES, elementColor } from '../lib/body/molecules';
import { useMolecule } from '../lib/body/useMolecule';
import { HEALTHY_LUMEN_UM, ML_UPPER_NORMAL, arterioleWalls } from '../lib/body/arteriole';
import { CHROMOSOME_ORDER, GENES, geneBand } from '../lib/body/genes';
import { AT_RISK, AT_RISK_KEYS } from '../lib/body/atRisk';
import { TREATMENTS, treatmentTargets } from '../lib/body/treatments';

// three.js is heavy; load the 3D body in its own chunk.
const Body3D = lazy(() => import('../components/body/Body3D'));

const SPEEDS = [0.25, 1, 5, 20];
// Moving to a condition: simulated seconds computed ahead at once so the
// body is settled almost immediately (see useSimulation().jumpTo).
const SETTLE_S = 30;
const DEFAULT_LEVEL = 2; // severe: the clearest differences

// What each tour view asks of the 3D component.
function viewProps(view) {
  switch (view) {
    case 'body': return { level: 'body', camera: 'body' };
    case 'chest': return { level: 'body', camera: 'chest' };
    case 'heart': return { level: 'heart' };
    case 'heart-compare': return { level: 'heart', compareHeart: true };
    case 'heart-short': return { level: 'heart', plane: 'short' };
    case 'heart-short-compare': return { level: 'heart', plane: 'short', compareHeart: true };
    case 'tissue': return { level: 'tissue' };
    case 'sarcomere': return { level: 'sarcomere' };
    case 'valve-aortic': return { level: 'heart', focus: 'aortic' };
    case 'valve-mitral': return { level: 'heart', focus: 'mitral' };
    case 'artery': return { level: 'vessel', vessel: { control: 'systemic_resistance', flowKey: 'q_sys' } };
    case 'lung-artery': return { level: 'vessel', vessel: { control: 'pulmonary_resistance', flowKey: 'q_pul' } };
    case 'proteins': return { level: 'proteins' };
    case 'organs-at-risk': return { level: 'body', camera: 'body', atRisk: true };
    case 'smooth-muscle': return { level: 'smooth-muscle' };
    case 'arteriole-wall': return { level: 'smooth-muscle', remodelled: true };
    case 'molecule-at1r':
    case 'molecule-ace':
    case 'molecule-cav': return { level: 'molecule', molecule: view };
    case 'gene': return { level: 'gene' };
    default: return { level: 'body', camera: 'body' };
  }
}

const FREE_VIEWS = [
  ['body', 'Body'], ['chest', 'Chest'], ['heart', 'Inside the heart'], ['heart-compare', 'Healthy vs now'],
  ['heart-short', 'Short axis'], ['heart-short-compare', 'Short axis vs healthy'],
  ['valve-aortic', 'Aortic valve'], ['valve-mitral', 'Mitral valve'], ['artery', 'Small artery'], ['lung-artery', 'Lung small artery'], ['tissue', 'Heart wall tissue'], ['sarcomere', 'Sarcomeres'], ['proteins', 'Proteins'],
  ['smooth-muscle', 'Smooth muscle cells'], ['arteriole-wall', 'Small artery wall, remodelled'], ['molecule-at1r', 'Angiotensin receptor'], ['molecule-ace', 'ACE enzyme'], ['molecule-cav', 'Calcium channel'], ['gene', 'Genes'], ['organs-at-risk', 'Organs at risk'],
];

const label = { background: 'rgba(15,23,32,0.82)', border: '1px solid #2b3b4d', borderRadius: 999, padding: '3px 12px', color: '#e8eef5', fontSize: 13, fontWeight: 600 };

function ProteinLabel({ sample, filament }) {
  const shown = calciumState(sample ? sample.activation : 0);
  const state = filament.set?.states.find(st => st.label === shown);
  return (
    <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 1, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', pointerEvents: 'none' }}>
      <span style={label}>{shown === 'high-calcium' ? 'Contracting: calcium bound' : 'Relaxed: no calcium'}{state ? ` · PDB ${state.id}` : ''}</span>
      <span style={{ ...label, fontWeight: 400, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {Object.entries(PROTEIN_KINDS).map(([k, p]) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: p.color }} />{p.label}</span>
        ))}
      </span>
    </div>
  );
}

// Small print under the viewer: where what you see comes from.
function Credits({ level, view, profile }) {
  const a = { color: 'var(--color-accent)' };
  const link = (href, text) => <a href={href} target="_blank" rel="noopener noreferrer" style={a}>{text}</a>;
  return (
    <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
      {level === 'body' && <>Anatomy: BodyParts3D, © DBCLS, CC BY-SA 2.1 JP ({link('https://doi.org/10.1093/nar/gkn613', 'Mitsuhashi 2009')}). Vessel colour = model pressure. </>}
      {(level === 'body' || level === 'heart') && <>Ventricles: UK Biobank atlas of 630 healthy hearts ({link('https://doi.org/10.1186/s12968-019-0551-6', 'Mauger 2019')}), fitted to the model’s volumes; atria are static. </>}
      {level === 'heart' && <>Valves open while blood flows (green rings); a narrowed valve’s opening area is scaled by the Gorlin relation from the model’s valve resistance (approximate). Arrows: jets, length ∝ flow. </>}
      {level === 'vessel' && <>Healthy lumen 30 µm (arterioles average ≤30 µm, OpenStax §20.1); narrowed by Poiseuille from the model’s resistance. Red cells: Evans–Fung shape, 7.8 µm. Wall thickness illustrative; flow slowed down. </>}
      {level === 'tissue' && (
        <>
          The lower block shows remodelling measured in patient studies (not computed by the model, and not scaled by severity); only the beating comes from the model, by the same one-fibre stretch as the sarcomeres. Capillary and collagen placement is illustrative.{' '}
          {profile.facts.map((f, i) => (
            <span key={i}>
              {f.text} ({f.measured ? 'measured' : 'illustrative'}{f.source && <>, {link(sourceHref(SOURCES[f.source]), shortName(SOURCES[f.source]))}</>}){' '}
            </span>
          ))}
        </>
      )}
      {level === 'sarcomere' && <>Sarcomere length from the model’s left-ventricle volume by a one-fibre model of the wall ({link('https://doi.org/10.1016/S0006-3495(91)82201-9', 'Arts 1991')}); 2.2 µm assumed at healthy end-diastole (first version). Filament lengths rounded from {link('https://doi.org/10.1113/jphysiol.1966.sp007909', 'Gordon 1966')}; thickness and spacing exaggerated. </>}
      {level === 'proteins' && <>Cryo-EM structures PDB 6KN7 / 6KN8 ({link('https://doi.org/10.1038/s41467-019-14008-1', 'Yamada 2020')}); actin is rabbit skeletal. The switch follows the model’s timing only. </>}
      {level === 'smooth-muscle' && <>Smooth muscle cells: spindle-shaped, one nucleus ({link(SOURCES.openstaxSmoothMuscle.url, 'OpenStax §10.8')}). Healthy opening 30 µm across ({link(SOURCES.openstaxVessels.url, 'OpenStax §20.1')}); the narrowed opening follows Poiseuille from the model’s resistance. Cell count, layers and colours are illustrative; contracted cells are drawn brighter and thicker. {view === 'arteriole-wall' && <>Wall-to-opening ratio 0.07 healthy (illustrative) and 0.13 remodelled; above 0.11 predicted events ({link('https://doi.org/10.1161/01.cir.0000095031.51492.c5', 'Rizzoni 2003')}); walls are drawn about 3× thicker than the ratio gives so cells are visible. </>}</>}
      {level === 'molecule' && MOLECULES[view] && <>Structure PDB {MOLECULES[view].pdb} ({link(sourceHref(SOURCES[MOLECULES[view].source]), shortName(SOURCES[MOLECULES[view].source]))}): C-alpha trace of each chain with the drug’s atoms from the experimental model. Engineered fusion partners and unrelated molecules were removed. </>}
      {level === 'gene' && <>Gene positions and chromosome bands: Ensembl release 116, GRCh38. Chromosome heights to scale. Which genes are listed is our choice of drug targets; blood pressure is shaped by many more ({link('https://doi.org/10.1038/s41588-018-0205-x', 'Evangelou 2018')}). </>}
      {view === 'organs-at-risk' && <>Consequences of untreated hypertension listed in {link(SOURCES.openstaxRegulation.url, 'OpenStax §20.4')}; the highlight shows where they occur, not how likely they are. </>}
      Model: Smith et al. 2004, running live in your browser.
    </p>
  );
}

// Per-heart label in the side-by-side view: how full it gets and how much it pumps out.
function HeartLabel({ title, n, ref0, rv = false }) {
  if (!n) return <span style={label}>{title}</span>;
  const changed = k => ref0 && Math.abs(n[k] - ref0[k]) / ref0[k] > 0.05;
  const hi = { color: '#ffb199' };
  return (
    <span style={{ ...label, fontWeight: 400, textAlign: 'center', lineHeight: 1.45, borderRadius: 10, padding: '5px 12px' }}>
      <strong>{title}</strong><br />
      left ventricle fills to <span style={changed('edv') ? hi : null}>{n.edv.toFixed(0)} mL</span> · pumps out <span style={changed('ef') ? hi : null}>{n.ef.toFixed(0)}%</span><br />
      peak pressure <span style={changed('lvPeak') ? hi : null}>{n.lvPeak.toFixed(0)} mmHg</span>
      {rv && <><br />right ventricle peak <span style={changed('rvPeak') ? hi : null}>{n.rvPeak.toFixed(0)} mmHg</span></>}
    </span>
  );
}

const css = (ramp, p) => {
  const k = Math.min(1, Math.max(0, (p - ramp.lo) / (ramp.hi - ramp.lo)));
  const a = parseInt(ramp.from.slice(1), 16);
  const b = parseInt(ramp.to.slice(1), 16);
  const ch = sh => Math.round(((a >> sh) & 255) + k * (((b >> sh) & 255) - ((a >> sh) & 255)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

// Body view: what each vessel colour means, healthy vs now (mean pressures).
function PressureKey({ healthy, now }) {
  const rows = [
    ['Arteries', 'arterial', 'map'],
    ['Veins', 'venous', 'pVc'],
    ['Lung arteries', 'pulmonaryArterial', 'mPAP'],
    ['Lung veins', 'pulmonaryVenous', 'pPu'],
  ];
  return (
    <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 1, background: 'rgba(15,23,32,0.85)', border: '1px solid #2b3b4d', borderRadius: 10, padding: '6px 10px', color: '#e8eef5', fontSize: 12, pointerEvents: 'none' }}>
      <div style={{ fontWeight: 600, marginBottom: 3 }}>Vessel colour = pressure (mean)</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto auto auto', gap: '2px 10px', alignItems: 'center' }}>
        <span /><span style={{ color: '#9fb2c6' }}>healthy</span><span style={{ color: '#9fb2c6' }}>now</span>
        {rows.map(([name, ramp, k]) => {
          const changed = Math.abs(now[k] - healthy[k]) / Math.max(1, Math.abs(healthy[k])) > 0.1;
          const chip = p => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 14, height: 10, borderRadius: 3, background: css(RAMPS[ramp], p), display: 'inline-block' }} />{p.toFixed(0)}</span>;
          return [
            <span key={name + 'n'} style={{ fontWeight: changed ? 700 : 400 }}>{name}{changed ? ' ●' : ''}</span>,
            <span key={name + 'h'}>{chip(healthy[k])}</span>,
            <span key={name + 'c'} style={{ fontWeight: changed ? 700 : 400 }}>{chip(now[k])}</span>,
          ];
        })}
      </div>
    </div>
  );
}

// Sarcomere view: length when full and when emptied, and how much it shortens.
function SarcomereLabel({ title, n, vRef, style }) {
  const full = sarcomereLength(n.edv, vRef);
  const empty = sarcomereLength(n.esv, vRef);
  return (
    <span style={{ ...label, fontWeight: 400, position: 'absolute', left: 12, zIndex: 1, ...style }}>
      <strong>{title}</strong> · sarcomere {full.toFixed(2)} µm when full → {empty.toFixed(2)} µm when emptied · shortens {((1 - empty / full) * 100).toFixed(0)}%
    </span>
  );
}

const tissueLabel = (name, p) => `${name} · cells ${p.cellLengthUm.toFixed(0)} × ${p.cellWidthUm.toFixed(0)} µm${p.fibrosis !== 1 ? ` · fibrosis ×${p.fibrosis}` : ''}`;

// Molecule view: what is shown, the drug, the PDB entry, and the atom colours.
function MoleculeLabel({ spec }) {
  return (
    <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 1, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', pointerEvents: 'none' }}>
      <span style={label}>{spec.protein} · drug: {spec.drug} · PDB {spec.pdb}</span>
      <span style={{ ...label, fontWeight: 400, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <span>Drug atoms:</span>
        {['C', 'N', 'O', 'Cl', 'S', 'Zn'].map(el => (
          <span key={el} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: elementColor(el) }} />{el}</span>
        ))}
      </span>
    </div>
  );
}

// Smooth-muscle view: opening sizes, and (remodelled) the wall-to-opening ratio.
function SmoothMuscleLabels({ ratio, remodelled }) {
  const { healthy, now } = arterioleWalls({ ratio, remodelled });
  const pos = { position: 'absolute', zIndex: 1, top: 12, pointerEvents: 'none', textAlign: 'center' };
  return (
    <>
      <span style={{ ...label, ...pos, left: '22%' }}>
        Healthy · {HEALTHY_LUMEN_UM} µm across{remodelled ? ` · wall ÷ opening ${healthy.ml.toFixed(2)}` : ''}
      </span>
      <span style={{ ...label, ...pos, right: '4%', ...(remodelled && now.ml > ML_UPPER_NORMAL ? { borderColor: '#ff7a45' } : null) }}>
        Now · {(HEALTHY_LUMEN_UM * ratio).toFixed(0)} µm across{remodelled ? ` · wall ÷ opening ${now.ml.toFixed(2)} (limit ${ML_UPPER_NORMAL})` : ratio < 0.999 ? ' · cells tightened' : ''}
      </span>
    </>
  );
}

// Gene view: chromosome and gene names under the four chromosomes, in order.
function GeneLabels() {
  return (
    <div style={{ position: 'absolute', left: 12, right: 12, bottom: 34, zIndex: 1, display: 'grid', gridTemplateColumns: `repeat(${CHROMOSOME_ORDER.length}, minmax(0, 1fr))`, gap: 8, pointerEvents: 'none' }}>
      {CHROMOSOME_ORDER.map(id => (
        <div key={id} style={{ ...label, borderRadius: 10, fontWeight: 400, fontSize: 12, lineHeight: 1.35, padding: '4px 8px', textAlign: 'center' }}>
          <strong>Chromosome {id}</strong>
          {GENES.genes.filter(g => g.chromosome === id).map(g => (
            <div key={g.symbol}><strong style={{ color: '#ff9a6b' }}>{g.symbol}</strong> <span style={{ color: '#9fb2c6' }}>{geneBand(g)}</span><br />{g.protein}</div>
          ))}
        </div>
      ))}
    </div>
  );
}

// Organs-at-risk view: pick an organ to light it up on the body.
function RiskCards({ organ, onPick }) {
  return (
    <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 1, width: 'min(230px, 42%)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      {AT_RISK.map(o => (
        <button key={o.key} type="button" onClick={() => onPick(organ === o.key ? null : o.key)} aria-pressed={organ === o.key}
          style={{ textAlign: 'left', cursor: 'pointer', fontFamily: 'var(--font-body)', background: 'rgba(15,23,32,0.88)', color: '#e8eef5', borderRadius: 10, padding: '6px 10px', border: `1px solid ${organ === o.key ? '#ff7a45' : '#2b3b4d'}`, borderLeft: '4px solid #ff7a45' }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>{o.name}</div>
          <div style={{ fontSize: 12.5, color: '#c9d6e4' }}>{o.outcomes.join(', ')}</div>
        </button>
      ))}
      <div style={{ fontSize: 11.5, color: '#9fb2c6' }}>{organ ? 'Tap the selected organ again to show all four.' : 'Tap an organ to light up only that one.'}</div>
    </div>
  );
}

export default function BodyModel() {
  const sim = useSimulation();
  const [selected, setSelected] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [conditionId, setConditionId] = useState('heartbeat');
  const [step, setStep] = useState(0);
  const [levelIndex, setLevelIndex] = useState(DEFAULT_LEVEL);
  const [freeView, setFreeView] = useState(null);
  const [riskOrgan, setRiskOrgan] = useState(null);
  // medicines picked in a treatment step (in the order toggled), and the untreated readout to compare with
  const [treatIds, setTreatIds] = useState([]);
  const [untreated, setUntreated] = useState(null);
  // which state the body has been sent to: 'healthy' or '<condition>:<level>'
  const applied = useRef('healthy');

  const condition = CONDITIONS.find(c => c.id === conditionId);
  const ladder = useMemo(() => ladderFor(condition), [condition]);
  const tourStep = condition.tour[step];
  // a treatment step shows where the latest medicine acts
  const drug = TREATMENTS.find(t => t.id === treatIds[treatIds.length - 1]);
  const view = freeView || (tourStep.view === 'treatment' ? (drug?.view ?? 'body') : tourStep.view);
  const treatStep = !freeView && tourStep.do === 'treat';
  const vp = viewProps(view);
  const level = vp.level;

  const period = sim.view.beat ? 60 / sim.view.beat.heart_rate_bpm : null;
  const { beat, samples } = sim.view;
  const heartTargets = useMemo(() => {
    if (!beat || !period || !samples.length) return null;
    const tEnd = samples[samples.length - 1].t;
    const last = samples.filter(x => x.t > tEnd - period);
    const rv = last.map(x => x.v_rv);
    const round = v => Math.round(v * 10) / 10;
    return { lv_edv: round(beat.lv_edv_ml), lv_esv: round(beat.lv_esv_ml), rv_edv: round(Math.max(...rv)), rv_esv: round(Math.min(...rv)) };
  }, [beat, samples, period]);
  const heart = useHeartAtlas(heartTargets);
  const filament = useThinFilament(level === 'proteins');
  const moleculeSpec = vp.molecule ? MOLECULES[vp.molecule] : null;
  const { mol: molecule } = useMolecule(moleculeSpec?.file ?? null);
  const highlight = vp.atRisk ? (riskOrgan ? [riskOrgan] : AT_RISK_KEYS) : null;
  const measures = useMemo(() => computeMeasures(samples, beat), [samples, beat]);
  const nowNumbers = useMemo(() => beatNumbers(samples, beat), [samples, beat]);

  // The healthy reference: the recorded normal beat, replayed in step with the clock.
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
  const aorticR = sim.values.aortic_valve_resistance ?? 1;
  const mitralR = sim.values.mitral_valve_resistance ?? 1;
  const valveOpen = useMemo(() => ({ aortic: valveAreaRatio(aorticR), mitral: valveAreaRatio(mitralR) }), [aorticR, mitralR]);
  // the healthy heart outlined on the current one, whenever a condition is shown
  const ghost = condition.id !== 'heartbeat' && healthyFit ? { fit: healthyFit, getLatest: getHealthy } : null;
  const healthyEdv = normal?.beat.lv_edv_ml;
  const tissue = useMemo(() => (healthyEdv ? { getHealthy, vRef: () => healthyEdv, profile: tissueFor(condition.id) } : null), [getHealthy, healthyEdv, condition.id]);
  const sarcomere = useMemo(() => (healthyEdv ? { getHealthy, vRef: () => healthyEdv } : null), [getHealthy, healthyEdv]);
  // data for the clinician's figure of the current step
  const figureData = useMemo(() => (normal && period && samples.length ? {
    healthyBeat: normal.loop,
    nowBeat: lastBeat(samples, period),
    period,
    curveKey: condition.levels && condition.control !== 'blood_volume_change' ? `${condition.id}:${levelIndex}` : null,
  } : null), [normal, period, samples, condition, levelIndex]);
  const sysRatio = poiseuilleRadiusRatio(sim.values.systemic_resistance ?? 1);
  const smoothMuscle = normal ? { getHealthy, ratio: sysRatio, remodelled: !!vp.remodelled } : null;
  const compare = vp.compareHeart && healthyFit ? { fit: healthyFit, getLatest: getHealthy } : null;
  const vessel = vp.vessel && normal ? {
    ratio: poiseuilleRadiusRatio(sim.values[vp.vessel.control] ?? 1),
    flowKey: vp.vessel.flowKey,
    meanFlow: (normal.beat.cardiac_output_l_min * 1000) / 60,
    getHealthy,
  } : null;

  // Move the body to the state a tour step needs: the last 'do' at or before it.
  const defaults = () => Object.fromEntries(sim.metadata.controls.map(c => [c.key, c.default]));
  const applyStep = (cond, i, lvl, drugs = treatIds) => {
    let need = 'healthy';
    for (let k = 0; k <= i; k++) {
      if (cond.tour[k].do === 'healthy') need = 'healthy';
      if (cond.tour[k].do === 'disease') need = `${cond.id}:${lvl}`;
      if (cond.tour[k].do === 'treat') need = `${cond.id}:${lvl}:treat:${[...drugs].sort().join('+')}`;
      if (cond.tour[k].do?.startsWith('variant:')) need = `${cond.id}:${cond.tour[k].do}`;
    }
    const speed = cond.tour[i].speed ?? 1;
    sim.setRunning(true);
    if (need === applied.current) { sim.setSpeed(speed, { afterChange: true }); return; }
    applied.current = need;
    if (need === 'healthy') {
      sim.jumpTo(defaults(), SETTLE_S, { mark: 'Healthy', speed });
    } else if (need.startsWith(`${cond.id}:${lvl}:treat:`)) {
      // the untreated state first (its numbers are what the drugs are compared with), then the drugs
      const untreatedTargets = { ...defaults(), [cond.control]: cond.levels[lvl].value };
      const name = `${cond.name}, ${cond.levels[lvl].label.toLowerCase()}`;
      const plain = sim.jumpTo(untreatedTargets, SETTLE_S, { mark: name, speed });
      if (plain) setUntreated(plain);
      if (drugs.length) {
        const names = drugs.map(id => TREATMENTS.find(t => t.id === id).short.toLowerCase()).join(' + ');
        sim.jumpTo(treatmentTargets(untreatedTargets, drugs, sim.metadata.controls), SETTLE_S, { mark: `${name}, treated: ${names}`, speed });
      }
    } else if (need.startsWith(`${cond.id}:variant:`)) {
      const variant = cond.variants[need.slice(`${cond.id}:variant:`.length)];
      sim.jumpTo({ ...defaults(), ...variant.set }, SETTLE_S, { mark: `${cond.name}, ${variant.label.toLowerCase()}`, speed });
    } else {
      const t = defaults();
      t[cond.control] = cond.levels[lvl].value;
      sim.jumpTo(t, SETTLE_S, { mark: `${cond.name}, ${cond.levels[lvl].label.toLowerCase()}`, speed });
    }
  };
  const goStep = i => { setStep(i); setFreeView(null); applyStep(condition, i, levelIndex); };
  const toggleDrug = id => {
    const ids = treatIds.includes(id) ? treatIds.filter(x => x !== id) : [...treatIds, id];
    setTreatIds(ids);
    applyStep(condition, step, levelIndex, ids);
  };
  const chooseCondition = id => {
    const c = CONDITIONS.find(x => x.id === id);
    setConditionId(id);
    setStep(0);
    setFreeView(null);
    applyStep(c, 0, levelIndex);
  };
  const chooseLevel = i => {
    setLevelIndex(i);
    // re-apply if the body is in this condition
    if (applied.current.startsWith(`${condition.id}:`) && !applied.current.includes(':variant:')) { applied.current = ''; applyStep(condition, step, i); }
  };
  // Hand-set controls leave the tour's bookkeeping.
  const setControlByHand = (k, v) => { applied.current = 'custom'; sim.setControl(k, v); };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto', padding: '1.5rem 1.25rem 3rem' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '0.75rem 1.5rem', marginBottom: '1rem' }}>
        <div style={{ maxWidth: 760 }}>
          <h1 style={{ margin: '0 0 0.3rem', fontSize: '2.3rem' }}>Human Body Model</h1>
          <p style={{ margin: 0, color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
            Pick a condition and walk through it step by step: what it is, what changes inside the body, and how that compares with a healthy heart. Everything moves with a live simulation of the heart and circulation.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: '#9a6700', background: '#fdf3dc', border: '1px solid #f0d9a0', borderRadius: 999, padding: '3px 10px' }}>
            First version · for education only
          </span>
          <button onClick={() => setShowInfo(true)} style={btn(false)}>About the model</button>
        </div>
      </header>

      {sim.status === 'error' && <p style={{ color: '#b3261e' }}>The simulation stopped: {sim.error}</p>}
      {sim.status === 'loading' && <p style={{ color: 'var(--color-text-muted)' }}>Loading the model and letting it settle into a steady heartbeat…</p>}

      {sim.metadata && sim.status === 'ready' && (
        <>
          <nav aria-label="Conditions" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: '0.9rem' }}>
            {CONDITIONS.map(c => (
              <button key={c.id} onClick={() => chooseCondition(c.id)} title={c.summary} style={{ ...btn(c.id === conditionId), padding: '0.38rem 0.95rem', fontSize: 14 }}>{c.name}</button>
            ))}
          </nav>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 400px)', gap: '1rem', alignItems: 'start' }} className="tour-grid">
            <style>{`@media (max-width: 1000px) { .tour-grid { grid-template-columns: minmax(0, 1fr) !important; } }`}</style>
            <div>
              <div style={{ height: 'min(72vh, 680px)', minHeight: 420, position: 'relative' }}>
                {compare && (
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, zIndex: 1, display: 'flex', justifyContent: 'space-around', pointerEvents: 'none' }}>
                    <HeartLabel title="Healthy" n={normal?.numbers} rv={condition.id === 'pulmonary-hypertension'} />
                    <HeartLabel title={condition.id === 'heartbeat' ? 'Now' : condition.name} n={nowNumbers} ref0={normal?.numbers} rv={condition.id === 'pulmonary-hypertension'} />
                  </div>
                )}
                {ghost && level === 'heart' && (
                  <span style={{ ...label, fontWeight: 400, position: 'absolute', top: 12, left: 12, zIndex: 1 }}>
                    {vp.focus ? 'White ring = how wide the healthy valve opens' : 'White outline = the healthy heart, beating in step'}
                  </span>
                )}
                {level === 'body' && !vp.atRisk && condition.id !== 'heartbeat' && normal?.numbers && nowNumbers && <PressureKey healthy={normal.numbers} now={nowNumbers} />}
                {level === 'vessel' && vessel && (
                  <>
                    <span style={{ ...label, position: 'absolute', top: 12, left: 12, zIndex: 1 }}>Healthy · 30 µm across</span>
                    <span style={{ ...label, position: 'absolute', bottom: 34, left: 12, zIndex: 1 }}>Now · {(30 * vessel.ratio).toFixed(0)} µm across{vessel.ratio < 0.999 ? ' · dashed = healthy width' : ''}</span>
                  </>
                )}
                <ScaleLadder ladder={ladder} current={freeView ? VIEW_LEVEL[freeView] : treatStep && drug ? drug.levels[0] : tourStep.view === 'treatment' ? VIEW_LEVEL.body : stepLevel(tourStep)} onJump={goStep} trail={treatStep && drug ? drug.levels : []} />
                {vp.atRisk && <RiskCards organ={riskOrgan} onPick={setRiskOrgan} />}
                {level === 'smooth-muscle' && smoothMuscle && <SmoothMuscleLabels ratio={sysRatio} remodelled={!!vp.remodelled} />}
                {level === 'molecule' && moleculeSpec && <MoleculeLabel spec={moleculeSpec} />}
                {level === 'gene' && <GeneLabels />}
                {level === 'gene' && <span style={{ ...label, fontWeight: 400, position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 1, pointerEvents: 'none' }}>Orange ring = where each gene sits on its chromosome (to scale)</span>}
                {level === 'proteins' && <ProteinLabel sample={sim.view.latest} filament={filament} />}
                {level === 'tissue' && tissue && (
                  <>
                    <span style={{ ...label, position: 'absolute', top: 12, left: 12, zIndex: 1 }}>{tissueLabel('Healthy', tissueFor('healthy'))}</span>
                    <span style={{ ...label, position: 'absolute', bottom: 34, left: 12, zIndex: 1 }}>{tissueLabel(tissue.profile.label, tissue.profile)}</span>
                  </>
                )}
                {level === 'sarcomere' && normal?.numbers && nowNumbers && (
                  <>
                    <SarcomereLabel style={{ top: 12 }} title="Healthy" n={normal.numbers} vRef={healthyEdv} />
                    <SarcomereLabel style={{ bottom: 34 }} title={condition.id === 'heartbeat' ? 'Now' : condition.name} n={nowNumbers} vRef={healthyEdv} />
                  </>
                )}
                <div style={{ position: 'absolute', left: 10, bottom: 8, zIndex: 1, fontSize: 11.5, color: '#9fb2c6', pointerEvents: 'none' }}>
                  Drag to rotate · scroll to zoom · right-drag to pan
                </div>
                <Suspense fallback={<div style={{ height: '100%', borderRadius: 10, background: '#0f1720' }} />}>
                  <Body3D getLatest={sim.getLatest} selected={selected} onSelect={id => setSelected(id)} view={vp.camera || 'body'} atlas={heart.atlas} fit={heart.fit}
                    level={level} cut filament={filament.set} smoothMuscle={smoothMuscle} molecule={molecule && moleculeSpec ? { mol: molecule, spec: moleculeSpec } : null} highlight={highlight} filamentMode="beat" compare={compare} focus={vp.focus || null} vessel={vessel} valveOpen={valveOpen} ghost={ghost} plane={vp.plane || 'long'} sarcomere={sarcomere} tissue={tissue} />
                </Suspense>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 }}>
                <button onClick={() => sim.setRunning(!sim.running)} style={btn(true)} aria-label={sim.running ? 'Pause' : 'Play'}>{sim.running ? '❚❚ Pause' : '▶ Play'}</button>
                <span style={{ fontSize: 12.5, color: 'var(--color-text-muted)', marginLeft: 6 }}>Speed</span>
                {SPEEDS.map(s => <button key={s} onClick={() => sim.setSpeed(s)} style={{ ...btn(sim.speed === s), padding: '0.2rem 0.6rem' }}>{`${s}×`}</button>)}
                <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--color-text-muted)', fontVariantNumeric: 'tabular-nums' }}>simulated time {formatTime(sim.view.time)}</span>
              </div>
              {heart.fit?.atypical && (level === 'heart' || level === 'body') && <HeartFitNote fit={heart.fit} />}
              {selected && PARTS[selected] && (
                <div style={{ marginTop: 8, padding: '0.6rem 0.75rem', border: '1px solid var(--color-border)', borderRadius: 10, background: 'var(--color-surface)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{PARTS[selected].name}</strong>
                    <button onClick={() => setSelected(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }} aria-label="Close">✕</button>
                  </div>
                  <p style={{ margin: '0.3rem 0 0', fontSize: 14, lineHeight: 1.55 }}>{PARTS[selected].text}</p>
                </div>
              )}
              <Credits level={level} view={view} profile={tissueFor(condition.id)} />
            </div>

            <TourPanel
              condition={condition}
              step={step}
              onStep={goStep}
              levelIndex={levelIndex}
              onLevel={chooseLevel}
              healthy={normal?.numbers}
              now={nowNumbers}
              ramp={sim.view.ramp}
              figureData={figureData}
              treat={{ ids: treatIds, onToggle: toggleDrug, untreated }}
            />
          </div>

          <details style={{ marginTop: '1.2rem', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '0.7rem 0.9rem' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Numbers, charts and free exploration</summary>
            <div style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12.5, color: 'var(--color-text-muted)', marginRight: 4 }}>Look at</span>
                {FREE_VIEWS.map(([id, name]) => <button key={id} onClick={() => setFreeView(id)} style={{ ...btn(view === id), padding: '0.2rem 0.65rem', fontSize: 12.5 }}>{name}</button>)}
              </div>
              <h3 style={{ margin: '0.4rem 0' }}>Over time</h3>
              <TrendCharts keys={condition.watch} trend={sim.view.trend} healthy={normal?.numbers} now={sim.view.time} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem', marginTop: '1rem', alignItems: 'start' }}>
                <ClinicalReadout measures={measures} highlight={[]} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Vitals beat={sim.view.beat} normal={normal?.beat} />
                  <PVLoop samples={samples} period={period} normalLoop={normal?.loop} />
                  <PressureTraces samples={samples} />
                </div>
                <div>
                  <h3 style={{ margin: '0 0 0.4rem' }}>Every control</h3>
                  <ConditionControls controls={sim.metadata.controls} values={sim.values} onChange={setControlByHand} onReset={() => { applied.current = 'healthy'; sim.resetControls(); }} />
                  <h3 style={{ margin: '1rem 0 0.4rem' }}>Schematic</h3>
                  <CirculationDiagram sample={sim.view.latest} volumeMoved={sim.view.volumeMoved} selected={selected} onSelect={id => setSelected(selected === id ? null : id)} />
                </div>
              </div>
            </div>
          </details>
        </>
      )}

      {showInfo && <InfoDialog onClose={() => setShowInfo(false)} />}
    </div>
  );
}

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
