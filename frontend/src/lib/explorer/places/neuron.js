// A whole neuron: one CA1 pyramidal cell at true size, from the tip of its apical tuft to the end of its basal dendrites
// (about half a millimetre), with its axon leaving towards the subiculum. Scene units are micrometres (1 unit = 1 µm),
// the origin is the middle of the cell body and +y points up the apical dendrite (towards the tuft).
//
// What is drawn, and how:
//  - The shape is grown by our own seeded generator (kit/pyramidal.js) from published proportions of rat CA1 pyramidal cells:
//    a soma about 17 µm tall, an apical trunk about 300 µm long that thins from about 4 to about 1 µm across, two dozen oblique
//    branches, a tuft, 6 basal dendrites in a skirt about 250 µm across, about 12 mm of dendrite, and an axon with a hillock, a 35 µm
//    initial segment and three collaterals with swellings (boutons). No reconstruction file is used or copied.
//  - About 25,000 spines (thin, mushroom, stubby) sit along the dendrites at 1 to 3 per µm (fewer on the trunk and the tuft). They are
//    instanced, in chunks with three levels of detail switched by distance, plus a far view of one point per spine.
//  - The surface is smooth and slightly translucent: colour from thickness, a soft rim, branches never thinner than about one screen
//    pixel (like the blur of a real microscope image). A "stained" look draws it as a Golgi stain: a dark silhouette on pale glass.
//  - Simplified: the nucleus is the only thing drawn inside; the axon is cut off (and fades) after about a millimetre of its several; the
//    layer bands are backdrop; the neighbouring cells of the layer are not drawn.
import * as THREE from 'three';
import { register } from '../registry.js';
import { attachKnowledge } from '../../../knowledge/steps.js';
import { ca1, DS } from '../kit/pyramidal.js';
import {
  makeShared, cellMaterial, setLookOn, dendriteGeometries, axonGeometries, somaGeometry, nucleusGeometry,
  buildSpines, updateSpineLod, attachTubePick, spansOf,
} from '../kit/neuronMesh.js';
import { VIEWS, anchorFor } from './layout.js';
import { NEURON_ANCHOR } from './neurons.js';

const cell = ca1();
const pt = (b, s) => { const i = Math.min(b.n - 1, Math.max(0, Math.round(s / DS))); return [b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]]; };
const r2 = p => p.map(x => Math.round(x * 10) / 10);

// where the child places hang: the middle of the cell body, and a stretch of an oblique branch whose axis runs along x
export const SOMA_ANCHOR = [0, 0, 0];
export const OBLIQUE_ANCHOR = r2(cell.anchors.designated);

// ---------- points the labels and the camera use ----------
const basals = cell.branches.filter(b => b.kind === 'basal' && b.parent === null);
const tuftKids = cell.branches.filter(b => b.kind === 'tuft' && b.parent === cell.trunk.id);
const coll = cell.branches.filter(b => b.kind === 'collateral');
const P = {
  trunk: r2(pt(cell.trunk, 190)),
  tuft: r2(pt(tuftKids.slice().sort((a, b) => Math.abs(pt(a, 40)[2]) - Math.abs(pt(b, 40)[2]))[0], 45)),
  basal: r2(pt(basals.slice().sort((a, b) => pt(a, 30)[0] - pt(b, 30)[0])[0], 30)),
  oblique: r2(pt(cell.branches.find(b => b.kind === 'oblique' && b.parent === cell.trunk.id && pt(b, 40)[1] > 215 && Math.abs(pt(b, 40)[2]) < 12) || cell.branches.find(b => b.kind === 'oblique'), 50)),
  basalNear: r2(pt(basals.slice().sort((a, b) => pt(a, 14)[0] - pt(b, 14)[0])[0], 12)),
  hillock: r2([1.7, -11, 0]),
  ais: r2(pt(cell.axon, 30)),
  axon: r2(pt(cell.axon, 330)),
  collateral: r2(pt(coll[1], 80)),
};
const boutonSample = (() => { const bt = cell.boutonsAt.find(q => q.branch === coll[0].id && q.s > 90) || cell.boutonsAt[0]; return r2(pt(cell.branches[bt.branch], bt.s)); })();
// spines beside the designated oblique branch, facing the viewer: one mushroom, one thin
const nearSpines = (() => {
  const S = cell.spines, a = cell.anchors.designated, out = {};
  for (let i = 0; i < S.n; i++) {
    if (S.branch[i] !== cell.anchors.oblique.branch) continue;
    const x = S.pos[i * 3], y = S.pos[i * 3 + 1], z = S.pos[i * 3 + 2];
    if (Math.abs(x - a[0]) > 9 || S.dir[i * 3 + 2] < 0.6 || z < a[2]) continue;
    const k = S.kind[i], h = [0.98, 1.2, 0.3][k] * S.scale[i];
    if (k < 2 && (!out[k] || (x > a[0] + (k ? 1 : -3) && Math.abs(x - a[0] - (k ? 1 : -3)) < Math.abs(out[k].at[0] - a[0] - (k ? 1 : -3))))) out[k] = { at: r2([x + S.dir[i * 3] * h, y + S.dir[i * 3 + 1] * h, z + S.dir[i * 3 + 2] * h]) };
  }
  return out;
})();
const SPINE_ON_SHAFT = r2([OBLIQUE_ANCHOR[0] + 5, OBLIQUE_ANCHOR[1] - 0.3, OBLIQUE_ANCHOR[2] + 0.45]);

// ---------- looks ----------
const PAL = {
  soma: { real: [0xd98ab8, 0xa94f80], stain: [0x3b2614, 0x16100b] },
  apical: { real: [0xd890b9, 0xb05f8c], stain: [0x3b2614, 0x1b130d] },
  oblique: { real: [0xdf9cc3, 0xc274a1], stain: [0x4a2f18, 0x24180f] },
  tuft: { real: [0xdf9cc3, 0xc274a1], stain: [0x4a2f18, 0x24180f] },
  basal: { real: [0xdb94bc, 0xb86a97], stain: [0x45291a, 0x20150d] },
  spines: { real: [0xe3a3cb, 0xcb82ae], stain: [0x4a2f18, 0x2a1b10] },
  ais: { real: [0x8f6ce0, 0x6240c0], stain: [0x3b2614, 0x1b130d] },
  axon: { real: [0x8f78dc, 0x6c52c0], stain: [0x4a2f18, 0x24180f] },
  nucleus: { real: [0x8c80c0, 0x7468a8], stain: [0x3b2614, 0x16100b] },
};
const LOOKS = {
  realistic: { bg: null, mot: 0.22, rim: 0.34, rimColor: 0xffe6f3, points: 0xe39ac5, fog: 0xe4ded4 },
  stained: { bg: 0xeee2c0, mot: 0.12, rim: 0.3, rimColor: 0xcf9d5a, points: 0x2a1a10, fog: 0xeee2c0 },
};

function build() {
  const root = new THREE.Group();
  const parts = [];
  const shared = makeShared();
  const mats = {};
  const mat = (id, o) => (mats[id] = cellMaterial(shared, PAL[id], o));
  const keep = (m, id, name, text, objects, extra = {}) => parts.push({ id, name, text, objects, sources: SRC[id], ...extra }) && m;

  // soma and nucleus
  const somaMesh = new THREE.Mesh(somaGeometry(cell), mat('soma', { alpha: 0.82 }));
  somaMesh.renderOrder = 2;
  const nuc = new THREE.Mesh(nucleusGeometry(), mat('nucleus', { rough: 0.55 }));
  root.add(nuc, somaMesh);
  // dendrites
  const dg = dendriteGeometries(cell);
  const dmesh = {};
  for (const k of ['apical', 'oblique', 'tuft', 'basal']) {
    dmesh[k] = new THREE.Mesh(dg[k], mat(k));
    attachTubePick(dmesh[k], spansOf(cell, [k]), shared);
    root.add(dmesh[k]);
  }
  // axon
  const ag = axonGeometries(cell);
  const aisMesh = new THREE.Mesh(ag.ais, mat('ais', { minK: 1.3 }));
  const axonMesh = new THREE.Mesh(ag.axon, mat('axon', { minK: 1.3 }));
  const ax = cell.axon, a1 = Math.round(cell.AIS.s1 / DS), a0 = Math.max(0, Math.round(11 / DS) - 2);
  attachTubePick(aisMesh, [{ b: ax, i0: a0, i1: a1 }], shared);
  attachTubePick(axonMesh, [{ b: ax, i0: a1, i1: ax.n - 1 }, ...spansOf(cell, ['collateral'])], shared);
  root.add(aisMesh, axonMesh);
  // spines
  const spineMat = mat('spines', { rough: 0.6, side: THREE.DoubleSide });
  const sp = buildSpines(cell, spineMat);
  root.add(sp.group);
  // layer bands behind the cell (a backdrop for the layer names)
  const bands = new THREE.Group();
  const BAND = [[-215, -14, 0xd9cfe6, 0.0], [-14, 24, 0xe6d3dc, 0.55], [24, 312, 0xe9e1ea, 0.0], [312, 470, 0xddd6e8, 0.0]];
  BAND.forEach(([y0, y1, c, o], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1500, y1 - y0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o > 0 ? o : (i % 2 ? 0.22 : 0.14), depthWrite: false, fog: false }));
    m.position.set(180, (y0 + y1) / 2, -170); m.renderOrder = -5; m.raycast = () => {}; bands.add(m);
  });
  root.add(bands);

  keep(0, 'soma', 'Cell body (soma)', TXT.soma, [somaMesh]);
  keep(0, 'nucleus', 'Nucleus', TXT.nucleus, [nuc]);
  keep(0, 'apical', 'Apical dendrite (trunk)', TXT.apical, [dmesh.apical]);
  keep(0, 'oblique', 'Oblique branches', TXT.oblique, [dmesh.oblique]);
  keep(0, 'tuft', 'Apical tuft', TXT.tuft, [dmesh.tuft]);
  keep(0, 'basal', 'Basal dendrites', TXT.basal, [dmesh.basal]);
  keep(0, 'spines', 'Dendritic spines', TXT.spines, sp.meshes, { noFade: false });
  keep(0, 'ais', 'Axon initial segment', TXT.ais, [aisMesh]);
  keep(0, 'axon', 'Axon and collaterals', TXT.axon, [axonMesh]);

  // ---- per-view state: minimum line width, spine levels of detail, far-view dots ----
  const fwd = new THREE.Vector3(), cen = new THREE.Vector3(10, 140, 0), tmp = new THREE.Vector3();
  const stats = { hi: 0, mid: 0, low: 0 };
  function view(camera) {
    if (!camera || !camera.getWorldDirection) return;
    camera.getWorldDirection(fwd);
    const depth = Math.max(4, Math.abs(tmp.copy(cen).sub(camera.position).dot(fwd)));
    const px = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 900;   // µm per screen pixel (a 900 px tall view)
    shared.uMinR.value = 0.8 * px;
    const half = Math.min(170, 0.35 * depth);   // a little depth cue: what is farther behind the cell's middle fades into the background
    shared.uFogN.value = depth; shared.uFogR.value = 2 * half;
    Object.assign(stats, updateSpineLod(sp, camera, depth, spineMat.userData._f ?? 1));
  }
  // start in the default view (so a cross-fade into this place already shows the thin branches)
  { const c = new THREE.PerspectiveCamera(35, 1.6, 1, 1e5); c.position.set(...VIEWS.neuron.camera.pos); c.lookAt(...VIEWS.neuron.camera.target); c.updateMatrixWorld(); view(c); }

  // ---- looks ----
  let look = 'realistic';
  function setLook(id) {
    if (!LOOKS[id]) return;
    look = id;
    const L = LOOKS[id];
    for (const m of Object.values(mats)) setLookOn(m, id);
    shared.uMot.value = L.mot; shared.uRim.value = L.rim; shared.uRimColor.value.set(L.rimColor); shared.uFogC.value.set(L.fog);
    sp.pmat.color.set(L.points);
    nuc.visible = id === 'realistic';
    bands.visible = id === 'realistic';
    const scene = root.parent;
    if (scene) {
      if (!scene.userData.bg0) scene.userData.bg0 = { bg: scene.background };
      scene.background = L.bg === null ? scene.userData.bg0.bg : new THREE.Color(L.bg);
    }
  }

  return {
    root, parts, stats, view, setLook, getLook: () => look,
    update(t, dt, state, camera) { view(camera); const scene = root.parent; if (scene && look !== 'realistic' && !(scene.background && scene.background.isColor)) setLook(look); },
    setLayer() {},
  };
}

// ---------- text ----------
const ISHIZUKA = { cite: 'Ishizuka, Cowan & Amaral, Journal of Comparative Neurology 1995;362:17-45', note: 'A quantitative analysis of the dendritic organization of pyramidal cells in the rat hippocampus' };
const SPRUSTON = { cite: 'Spruston, Nature Reviews Neuroscience 2008;9:206-221', note: 'Pyramidal neurons: dendritic structure and synaptic integration' };
const BANNISTER = { cite: 'Bannister & Larkman, Journal of Comparative Neurology 1995;360:150-160', note: 'Dendritic morphology of CA1 pyramidal neurones from the rat hippocampus: I. Branching patterns' };
const MEGIAS = { cite: 'Megías, Emri, Freund & Gulyás, Neuroscience 2001;102:527-540', note: 'Total number and distribution of inhibitory and excitatory synapses on hippocampal CA1 pyramidal cells' };
const BOURNE = { cite: 'Bourne & Harris, Annual Review of Neuroscience 2008;31:47-67', note: 'Balancing structure and function at hippocampal dendritic spines' };
const STUART = { cite: 'Stuart & Spruston, Nature Neuroscience 2015;18:1713-1721', note: 'Dendritic integration: 60 years of progress' };
const KOLE = { cite: 'Kole & Stuart, Neuron 2012;73:235-247', note: 'Signal processing in the axon initial segment' };
const CENQ = { cite: 'Cenquizca & Swanson, Brain Research Reviews 2007;56:1-26', note: 'Spatial organization of direct hippocampal field CA1 axonal projections to the rest of the cerebral cortex' };
const AMARAL = { cite: 'Amaral & Witter, Neuroscience 1989;31:571-591', note: 'The three-dimensional organization of the hippocampal formation' };
const GOLGI = { cite: 'Pasternak & Woolsey, Journal of Comparative Neurology 1975;160:307-312', note: 'On the "selectivity" of the Golgi-Cox method' };
const ALBERTS = { cite: 'Alberts et al., Molecular Biology of the Cell, 6th ed., Garland Science, 2014', note: 'chapter 12, the nucleus' };

const TXT = {
  soma: 'The cell body (soma) of a CA1 pyramidal neuron: pyramid-shaped, about 15 to 20 µm across, with the nucleus inside. The cell bodies of all CA1 neurons line up in one band, stratum pyramidale. Everything the dendrites collect is added up here.',
  nucleus: 'The nucleus, about 10 µm across, holds the cell\'s DNA. It is drawn faintly, as if seen through the cell body, as it would be in a microscope picture.',
  apical: 'The apical dendrite is one thick branch that leaves the top of the cell body and climbs 300 µm or more through stratum radiatum, thinning from about 4 µm to about 1 µm across. Its side branches and its tuft collect most of the cell\'s input.',
  oblique: 'Oblique branches leave the trunk sideways, about two dozen of them, each with its own side branches. They are covered in spines and receive the connections from CA3 neurons (the Schaffer collaterals). Zoom into the marker on one to see its spines.',
  tuft: 'At its top the trunk splits into a spray of fine branches in stratum lacunosum-moleculare, where the cell receives input from the entorhinal cortex, far from the cell body. The branches are thinner and have fewer spines.',
  basal: 'Five or six basal dendrites leave the base of the cell body and branch several times into a skirt about 200 µm across in stratum oriens. They receive input from neighbouring CA1 cells and from other regions.',
  spines: 'Dendritic spines are tiny protrusions of the dendrite, about 1 µm long, each receiving one excitatory synapse. About 25,000 are drawn, and a real cell has of the order of 30,000, in thin, mushroom and stubby shapes. From far away they are too small to resolve, so they are drawn as faint points along the dendrites.',
  ais: 'The axon initial segment is the first 30 to 40 µm of the axon, about 1 µm wide, packed with voltage-gated sodium channels. It is where the cell\'s action potentials start. It is drawn in a deeper violet than the rest of the axon.',
  axon: 'The axon is a thin cable, 0.5 to 1 µm wide, that carries the cell\'s output. A few collaterals stay inside CA1 and have small swellings (boutons) where they make synapses; the main branch runs on, over several millimetres, towards the subiculum. Only its first millimetre is drawn.',
};
const SRC = {
  soma: [SPRUSTON, ISHIZUKA, STUART], nucleus: [ALBERTS], apical: [SPRUSTON, ISHIZUKA, BANNISTER], oblique: [ISHIZUKA, BANNISTER, SPRUSTON], tuft: [SPRUSTON, ISHIZUKA],
  basal: [ISHIZUKA, BANNISTER], spines: [BOURNE, MEGIAS], ais: [KOLE], axon: [CENQ, AMARAL],
};

// ---------- the timeline ----------
const spot = (at, dist) => ({ at, r: dist / 9.2 });   // framing radius for a camera distance (the engine frames about 9.2 radii away)
const A = OBLIQUE_ANCHOR;
export const neuronTimeline = {
  duration: 30,
  title: 'From the dendrites to the axon',
  // prev / next / models / status come from src/knowledge/steps/neuron.json
  steps: attachKnowledge('neuron', [
    { id: 'whole', t0: 0, t1: 6, title: 'One neuron, about half a millimetre tall',
      text: 'One CA1 pyramidal neuron at true size, generated by our own code from published measurements. The cell body is only about 17 µm across; the two dendrite trees reach about 0.5 mm: the apical tree above it and the basal tree below it. About 12 mm of dendrite in all.',
      highlight: ['soma', 'apical', 'oblique', 'tuft', 'basal'], focusOn: [spot([10, 185, 0], 1310)],
      labels: [
        { part: 'soma', at: [0, -2, 0], text: 'cell body (soma)', side: -1, up: -1 },
        { part: 'apical', at: P.trunk, text: 'apical dendrite', side: 1, up: 1 },
        { part: 'tuft', at: P.tuft, text: 'apical tuft', side: -1, up: 1 },
        { part: 'basal', at: P.basal, text: 'basal dendrites', side: -1, up: -1 },
      ],
      sources: [ISHIZUKA, SPRUSTON, BANNISTER] },
    { id: 'dendrites', t0: 6, t1: 12, title: 'Dendrites receive: about 30,000 inputs',
      text: 'Close up, a dendrite is covered in dendritic spines, tiny protrusions about 1 µm long. Each spine receives one excitatory synapse from another neuron, so one cell receives of the order of 30,000 inputs. About 25,000 spines are drawn here, in three shapes: thin, mushroom and stubby.',
      goTo: 'dendrite', goToLabel: 'Zoom into this stretch of dendrite ›',
      highlight: ['oblique', 'spines'], focusOn: [spot([A[0] + 3, A[1] + 1, A[2]], 24)],
      labels: [
        { part: 'spines', at: nearSpines[0] ? nearSpines[0].at : [A[0] + 2, A[1] + 1.2, A[2] + 0.6], text: 'mushroom spine: one input', side: 1, up: 1 },
        { part: 'spines', at: nearSpines[1] ? nearSpines[1].at : [A[0] - 2, A[1] + 1.2, A[2] + 0.6], text: 'thin spine', side: -1, up: 1 },
        { part: 'oblique', at: SPINE_ON_SHAFT, text: 'dendrite branch\n(about 1 µm wide)', side: 1, up: -1 },
      ],
      sources: [MEGIAS, BOURNE] },
    { id: 'soma', t0: 12, t1: 18, title: 'The cell body combines the inputs',
      text: 'Signals from every dendrite flow towards the cell body and add up there: excitatory inputs push the cell\'s voltage up and inhibitory ones pull it down. The nucleus (about 10 µm across) shows faintly through the membrane.',
      goTo: 'neuronCell', goToLabel: 'See inside the cell body ›',
      highlight: ['soma', 'nucleus'], focusOn: [spot([0, 1, 0], 70)],
      labels: [
        { part: 'soma', at: [-6, -2, 0], text: 'cell body (soma)', side: -1, up: -1 },
        { at: [0, 0.5, 0], text: 'nucleus (seen through\nthe membrane)', side: 1, up: 1 },
        { part: 'apical', at: [0.3, 16, 0], text: 'apical dendrite:\ninput from above', side: -1, up: 1 },
        { part: 'basal', at: P.basalNear, text: 'basal dendrite:\ninput from below', side: 1, up: -1 },
      ],
      sources: [STUART, SPRUSTON] },
    { id: 'ais', t0: 18, t1: 24, title: 'The axon initial segment is where the action potential starts',
      text: 'The axon leaves the base of the cell body at a cone, the axon hillock. Its first 30 to 40 µm, the axon initial segment, has the most sodium channels, so this is where the summed input first reaches threshold and an action potential starts.',
      goTo: 'actionPotential', goToLabel: 'See an action potential ›',
      highlight: ['ais', 'soma'], focusOn: [spot([2.5, -20, 0], 64)],
      labels: [
        { at: P.hillock, text: 'axon hillock', side: -1, up: 1 },
        { part: 'ais', at: P.ais, text: 'axon initial segment (about 35 µm):\nthe spike starts here', side: 1, up: -1 },
      ],
      sources: [KOLE] },
    { id: 'axon', t0: 24, t1: 30, title: 'The axon carries the signal away',
      text: 'The axon is far thinner than the dendrites, 0.5 to 1 µm. A few collaterals stay in CA1 and contact other CA1 cells; the main axon runs on, over several millimetres, towards the subiculum. The small swellings are boutons, where it makes synapses.',
      highlight: ['axon', 'ais'], focusOn: [spot([200, -140, 0], 800)],
      labels: [
        { part: 'axon', at: P.axon, text: 'axon (0.5 to 1 µm wide)', side: -1, up: -1 },
        { part: 'axon', at: P.collateral, text: 'collateral:\nto other CA1 cells', side: 1, up: 1 },
        { part: 'axon', at: boutonSample, text: 'bouton: where the axon\nmakes a synapse', side: 1, up: -1 },
      ],
      sources: [CENQ, AMARAL] },
  ]),
};

register({
  id: 'neuron', name: 'A whole neuron', parent: 'neurons',
  text: 'One CA1 pyramidal neuron at true size, about half a millimetre from the tip of its tuft to the ends of its basal dendrites, generated from published measurements by our own code. Zoom into the cell body, or into the marked stretch of dendrite to see its spines. Try the Golgi-stain look.',
  what: 'one neuron, with its small pyramid-shaped cell body in the middle and its two dendrite trees: the apical tree climbing above it and the basal tree spreading below. The thin axon leaves the bottom and runs off to the right. The faint bands behind are the layers of the hippocampus.',
  legend: { title: 'Colours', items: [['#c88fb5', 'cell body and thick dendrites'], ['#f3cce3', 'thin dendrites'], ['#e3accf', 'dendritic spines (tiny protrusions that each receive one synapse; only seen when zoomed in)'], ['#9a7fdc', 'axon initial segment'], ['#b9a2e0', 'axon'], ['#8279b0', 'nucleus (faint, inside the cell body)']] },
  regions: [
    { at: [-290, -85, 0], text: 'stratum oriens', steps: ['whole'] },
    { at: [-290, 5, 0], text: 'stratum pyramidale', steps: ['whole'] },
    { at: [-290, 165, 0], text: 'stratum radiatum', steps: ['whole'] },
    { at: [-290, 385, 0], text: 'stratum lacunosum-moleculare', steps: ['whole'] },
    { at: [330, -118, 0], text: 'continues several mm to the subiculum →', steps: ['axon'] },
  ],
  looks: [
    { id: 'realistic', label: 'Realistic' },
    { id: 'stained', label: 'Stained (Golgi)', note: 'A Golgi stain, the classic way to see a neuron under a light microscope: silver chromate fills a few cells completely, so each stands out as a dark silhouette on pale glass.', sources: [GOLGI] },
  ],
  span: VIEWS.neuron.span,
  camera: { ...VIEWS.neuron.camera, minDist: 3, maxDist: 1500 },
  anchor: { ...anchorFor('neurons', 'neuron', NEURON_ANCHOR), zoomK: 0.25 },
  fitWidth: 520,
  build,
  timeline: neuronTimeline,
});
