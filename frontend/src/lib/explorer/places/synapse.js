// Level 5: a glutamatergic synapse, cut open (3D cut-away) and animated.
// Scene units: 1 unit is 150 nm and sizes are true: cleft 20 nm, vesicle 40 nm, receptors about
// 15 nm. Particles are true size too (glutamate about 0.7 nm, a hydrated ion about 0.4 nm across): zoom in to see them.
// Layout: sending bouton above, cleft at y = 0, spine head below, dendrite shaft at the bottom,
// an astrocyte process collaring the cleft. The front half (z > 0) of every membrane is cut away.
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys, std, setEmissive } from '../kit/materials.js';
import { lathePair, smooth } from '../kit/membrane.js';
import { at, mergeGeos, tubeGeometry, smoothPoints } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { detail } from '../engine/detail.js';
import { moleculeLods, moleculeGeometry, moleculeFeature, rodGeometry, InstancedLod, camkiiLayout } from '../kit/proteins.js';
import { pastelMaterial } from '../kit/blobs.js';
import { seg, lin, lerp, wobble, CYCLE } from '../kit/anim.js';
import { VIEWS, anchorFor } from './layout.js';
import { SYNAPSE_ANCHOR } from './dendrite.js';
import { attachKnowledge } from '../../../knowledge/steps.js';

const BOT = 0.065, TOP = -0.065;   // presynaptic and postsynaptic membrane: cleft 0.13 units = 20 nm
const NM = 1 / 150;                // scene units per nanometre: proteins are drawn at true size (an AMPA receptor is about 16 nm tall)
const MID = 0.0225;                // half the drawn membrane thickness: proteins are centred on the middle of the bilayer
// where the cell membrane level hangs: on the spine membrane, beside the receptors
export const MEMBRANE_ANCHOR = [0.02, TOP - MID, -0.02];
// where the AMPA receptor level hangs: on one receptor in the spine membrane (the third healthy receptor, present in both variants)
export const AMPA_ANCHOR = [-0.14, TOP - MID, -0.1];
const VR = 0.133;                  // vesicle radius (about 40 nm)

// [healthy text, Alzheimer's text]
const TXT = {
  bouton: ['The presynaptic bouton (the sending neuron\'s terminal): the swollen end of its axon. It is packed with synaptic vesicles and mitochondria and presses against the dendritic spine of the receiving neuron.'],
  vesicles: ['Synaptic vesicles are about 40 nm across and each holds thousands of glutamate molecules (only some of them are drawn). Vesicles docked at the active zone are ready to fuse when calcium arrives.',
    'Fewer vesicles than in the healthy synapse, so less glutamate is released per signal. Amyloid-β is thought to reduce release; how much varies between studies (uncertain).'],
  azone: ['The active zone: the patch of presynaptic membrane where vesicles dock and release. A mesh of proteins holds the vesicles and the calcium channels close together.'],
  vgcc: ['Voltage-gated calcium channels open when the action potential reaches the terminal. Calcium floods in through them, and that is the trigger for release.'],
  snare: ['SNARE proteins on the vesicle and on the membrane zip together, pulling the two membranes into fusion. Calcium-sensing synaptotagmin (not drawn) tells them when.'],
  mito: ['Mitochondria make ATP, which the terminal needs to refill vesicles and pump calcium back out. The folded inner membrane (cristae) is cut open here.'],
  cleft: ['The synaptic cleft is the gap between the two cells. It is only about 20 nm wide (drawn to true scale; zoom in to see it). Glutamate crosses it in a fraction of a millisecond.'],
  glu: ['Glutamate released into the cleft (green). It is the main excitatory neurotransmitter in the brain. Each molecule is drawn at life size (about 0.7 nm long), so zoom in close to see them; the number shown is illustrative. It binds receptors for about a millisecond and is then cleared away.',
    'Less glutamate is released per signal in this layer. Amyloid-β is also thought to slow its clearance, leaving more of it outside the synapse (uncertain).'],
  ampa: ['AMPA receptors are four-part ion channels, about 16 nm tall and 11 nm wide, drawn at true size. When glutamate binds, the four subunits twist and the pore opens: sodium flows in and depolarises the dendritic spine within about a millisecond.',
    'Fewer AMPA receptors here, matching the smaller dendritic spine head. The size of this loss in people is uncertain.'],
  nmda: ['NMDA receptors need two things at once: glutamate bound, and a dendritic spine that is already depolarised. At rest a magnesium ion plugs the pore; once it is pushed out, calcium can enter.',
    'Fewer NMDA receptors stay on the surface: amyloid-β oligomers are thought to make cells pull them inside. Whether this happens in people to the same degree is uncertain.'],
  mg: ['A magnesium ion (Mg²⁺) plugs the NMDA receptor pore at the resting voltage. Depolarisation pushes it out. It is drawn at life size as a hydrated ion, about 0.4 nm across.'],
  ca: ['Calcium ions (Ca²⁺, gold) in the bouton. They enter through the open channels and trigger release. Each is drawn at life size as a hydrated ion (the ion with its shell of water), about 0.4 nm across, and jiggles randomly (Brownian motion).'],
  caSp: ['Calcium ions (Ca²⁺, gold) in the dendritic spine. They enter through open NMDA receptors and are the signal that starts strengthening. Drawn at life size like the other ions.'],
  gluVes: ['Glutamate packed inside the synaptic vesicles (green). Each vesicle holds thousands of molecules, each about 0.7 nm long and drawn at life size; only some are drawn.'],
  ampaNew: ['A new AMPA receptor delivered from the recycling endosome to the membrane during strengthening. In life added receptors stay; the loop removes it so it can replay.'],
  na: ['Sodium ions (Na⁺) flowing in through open AMPA receptors. Their positive charge depolarises the dendritic spine. Drawn at life size like the other ions.'],
  psd: ['The postsynaptic density is a dense protein scaffold under the dendritic spine membrane. It holds the receptors in place and links them to signalling enzymes. About 30 nm thick in life.'],
  spine: ['A mushroom-shaped dendritic spine: a tiny bump on a dendrite where one synapse sits (nothing to do with the spinal column). The head receives the signal and the thin neck keeps it apart from the shaft. Head size tracks synaptic strength. The neck is shorter and the dendrite shaft narrower than real ones, to keep the synapse in view.',
    'A smaller dendritic spine head. Dendritic spine shrinkage and loss are well documented in Alzheimer\'s tissue and models; the order of events is still debated (uncertain).'],
  actin: ['Actin filaments give the dendritic spine its shape and let it change size. They also help move receptors and other cargo inside the dendritic spine.'],
  camkii: ['CaMKII is an enzyme that calcium switches on. Active CaMKII helps add AMPA receptors to the synapse, a key step in long-term potentiation (LTP).',
    'CaMKII stays inactive here because too little calcium arrives. This simplifies a more tangled picture (uncertain).'],
  endo: ['A recycling endosome: a membrane pocket that stores spare AMPA receptors inside the dendritic spine. During strengthening it delivers them to the surface. In a real synapse the added receptors stay for hours; the loop returns them so it can replay.',
    'No new receptors are delivered in this layer, so the synapse is not strengthened.'],
  nmdaIn: ['An NMDA receptor pulled inside the dendritic spine in a small vesicle (endocytosis). Amyloid-β oligomers are thought to cause this in models; how much happens in people is uncertain.'],
  eaat: ['EAAT glutamate transporters on the astrocyte pull glutamate out of the cleft. That ends the signal and keeps glutamate from reaching neighbouring synapses.'],
  astro: ['An astrocyte process partly wraps the synapse, which makes it a "tripartite synapse". Astrocytes clear glutamate and potassium and can also release signalling molecules. Drawn simplified.'],
  dend: ['The dendrite shaft: the main branch of the receiving neuron. Drawn narrower than a real shaft (which is several times wider) so that the dendritic spine and the synapse stay in view.'],
  mt: ['Microtubules are hollow protein tubes that run along dendrites. They are tracks for moving cargo.'],
  abeta: ['Amyloid-β oligomers: small clumps of a few amyloid-β peptides. They are found around synapses in Alzheimer\'s brain and are thought to harm them, by lowering release, slowing glutamate clearance and removing receptors. Which of these matters most is uncertain.'],
};

// Standard references (only where confident). Textbook: Kandel et al., Principles of Neural Science, 6th ed., 2021.
const KANDEL = { cite: 'Kandel et al., Principles of Neural Science, 6th ed., McGraw-Hill, 2021', note: 'chapters on synaptic transmission and plasticity' };
const SRC = {
  bouton: [KANDEL], cleft: [KANDEL], psd: [KANDEL],
  vesicles: [{ cite: 'Südhof, Annual Review of Neuroscience, 2004', note: 'The synaptic vesicle cycle' }],
  snare: [{ cite: 'Südhof, Annual Review of Neuroscience, 2004', note: 'The synaptic vesicle cycle' }],
  vgcc: [KANDEL],
  ampa: [{ cite: 'Sobolevsky et al., Nature, 2009', note: 'Structure of the AMPA receptor GluA2' }],
  nmda: [{ cite: 'Nowak et al., Nature, 1984', note: 'Magnesium gates glutamate-activated channels' }],
  mg: [{ cite: 'Nowak et al., Nature, 1984', note: 'Magnesium gates glutamate-activated channels' }],
  camkii: [{ cite: 'Lisman, Schulman & Cline, Nature Reviews Neuroscience, 2002', note: 'The molecular basis of CaMKII function in synaptic and behavioural memory' }],
  endo: [{ cite: 'Malenka & Bear, Neuron, 2004', note: 'LTP and LTD: an embarrassment of riches' }],
  eaat: [{ cite: 'Danbolt, Progress in Neurobiology, 2001', note: 'Glutamate uptake' }],
  astro: [{ cite: 'Araque et al., Trends in Neurosciences, 1999', note: 'Tripartite synapses' }],
  spine: [{ cite: 'Bourne & Harris, Annual Review of Neuroscience, 2008', note: 'Balancing structure and function at hippocampal dendritic spines' }],
  abeta: [{ cite: 'Shankar et al., Nature Medicine, 2008', note: 'Amyloid-β dimers from Alzheimer\'s brain impair synaptic plasticity and memory' }],
  nmdaIn: [{ cite: 'Snyder et al., Nature Neuroscience, 2005', note: 'Regulation of NMDA receptor trafficking by amyloid-β' }],
};
const txt = (k, ad) => (ad && TXT[k][1]) || TXT[k][0];

// close-ups for the steps about particles that are 0.4 to 0.7 nm across: about 30 nm wide. build() moves each onto particles that are in view
// at the times the step is checked, so the label can always ring one
const HERO = { fuse: { at: [0.2, BOT + 0.1, -0.15], r: 0.12 }, na: { at: [0, TOP - 0.05, -0.1], r: 0.06 }, mg: { at: [0, TOP, -0.38], r: 0.07 }, ves: { at: [0, BOT + 0.3, -0.18], r: 0.14 } };
export const synapseTimeline = {
  duration: CYCLE,
  title: 'One signal, step by step',
  // prev / next / models / status come from src/knowledge/steps/synapse.json
  steps: attachKnowledge('synapse', [
    { id: 'ap', t0: 0, t1: 1.2, title: 'An action potential arrives',
      text: 'The glowing ring is a brief electrical pulse. For about 1 ms the inside of the membrane swings from about −70 mV to +30 mV as it runs down the axon into the bouton.',
      ad: 'The pulse itself is drawn the same in Alzheimer\'s.',
      goTo: 'actionPotential',
      highlight: ['ap', 'bouton'], focusOn: ['bouton'], labels: [{ part: 'ap', text: 'electrical pulse (action potential)\ntravelling down into the bouton ↓' }, { part: 'bouton', text: 'bouton: the tip of the sending neuron', side: 1, up: -1 }] },
    { id: 'ca-in', t0: 1.2, t1: 2.2, title: 'Calcium channels open',
      text: 'The voltage change opens voltage-gated calcium channels at the active zone. There is about 10,000 times more calcium outside the cell than inside, so calcium ions rush in.',
      ad: 'Calcium entry is drawn the same here. In models amyloid-β can change it, but that is uncertain.',
      highlight: ['vgcc', 'ca'], focusOn: ['vgcc'], labels: [{ part: 'vgcc', text: 'Ca²⁺ channel (opens)' }, { part: 'ca', text: 'Ca²⁺ (gold) flowing in ↓', side: 1, up: 1 }] },
    { id: 'fuse', t0: 2.2, t1: 3.2, title: 'A vesicle fuses',
      text: 'Calcium binds a sensor protein (synaptotagmin, not drawn) on a docked vesicle. The SNARE proteins then zip up and pull the vesicle membrane into the cell membrane, which opens like a pore.',
      ad: 'Fewer vesicles are docked and ready.',
      highlight: ['snare', 'vesicles', 'glu'], focusOn: [HERO.fuse], labels: [{ part: 'snare', text: 'SNARE proteins zip up' }, { part: 'vesicles', text: 'vesicle merging with the membrane', side: 1, up: -1 }, { part: 'glu', text: 'glutamate (green) escaping ↓', side: -1, up: 1 }], sources: [{ cite: 'Südhof, Annual Review of Neuroscience, 2004' }] },
    { id: 'cross', t0: 3.2, t1: 4.6, title: 'Glutamate crosses the cleft',
      text: 'Thousands of glutamate molecules spill out and spread across the 20 nm gap. In life this takes about a microsecond; here it is slowed down enormously.',
      ad: 'Less glutamate is released, and amyloid-β oligomers (red) sit in the cleft.',
      highlight: ['glu', 'cleft'], focusOn: ['ampa', 'snare'], labels: [{ part: 'glu', text: 'glutamate (green) crossing ↓' }, { part: 'ampa', text: 'receptors waiting on the dendritic spine', side: -1, up: 1 }] },
    { id: 'ampa-open', t0: 4.6, t1: 5.6, title: 'AMPA receptors open',
      text: 'Each AMPA receptor is an ion channel. Binding glutamate twists its four parts apart, which opens the pore (zoom in to see how).',
      ad: 'A smaller dendritic spine head carries fewer AMPA receptors.',
      goTo: 'ampa',
      highlight: ['ampa', 'glu'], focusOn: ['ampa'], labels: [{ part: 'ampa', text: 'AMPA receptor: twists open (turns lighter)' }, { part: 'glu', text: 'glutamate bound to it', side: 1, up: -1 }], sources: [KANDEL] },
    { id: 'depol', t0: 5.6, t1: 6.6, title: 'Sodium flows in',
      text: 'The open AMPA receptors let sodium in. Sodium is positive, so the inside of the dendritic spine becomes less negative (depolarised), by a few tens of millivolts. Zoom in to see the membrane the channel sits in.',
      ad: 'Less sodium enters, so the dendritic spine depolarises less.',
      goTo: 'membrane',
      highlight: ['na', 'ampa', 'spine'], focusOn: [HERO.na], labels: [{ part: 'na', text: 'Na⁺ (grey-blue) flowing in ↓' }, { part: 'spine', text: 'dendritic spine glows orange as the inside\nturns less negative', side: 1, up: 1 }], sources: [KANDEL] },
    { id: 'mg-out', t0: 6.6, t1: 7.6, title: 'The magnesium block lifts',
      text: 'At rest a magnesium ion plugs each NMDA receptor, even with glutamate bound. The depolarisation (positive charge arriving in the dendritic spine) pushes the plug out of the pore.',
      ad: 'Some NMDA receptors have been pulled inside the dendritic spine.',
      highlight: ['mg', 'nmda'], focusOn: [HERO.mg], labels: [{ part: 'mg', text: 'Mg²⁺ plug pushed out ↑' }, { part: 'nmda', text: 'NMDA receptor (was blocked)', side: 1, up: 1 }], sources: [{ cite: 'Nowak et al., Nature, 1984' }] },
    { id: 'nmda-ca', t0: 7.6, t1: 8.6, title: 'Calcium enters the dendritic spine',
      text: 'The NMDA receptor opens only when both things happen: glutamate bound and the dendritic spine depolarised. That makes it a detector for the two cells being active together.',
      ad: 'Less calcium enters.',
      highlight: ['nmda', 'caSp'], focusOn: ['nmda'], labels: [{ part: 'nmda', text: 'NMDA receptor (open)' }, { part: 'caSp', text: 'Ca²⁺ (gold) entering the dendritic spine ↓', side: 1, up: 1 }], sources: [{ cite: 'Nowak et al., Nature, 1984' }] },
    { id: 'camkii', t0: 8.6, t1: 9.4, title: 'CaMKII switches on',
      text: 'Calcium (with the protein calmodulin) switches on CaMKII, a ring of 12 enzyme units. Once on, it can keep itself on after the calcium has gone.',
      ad: 'CaMKII stays inactive (a simplification; uncertain).',
      highlight: ['camkii', 'caSp'], focusOn: [{ at: [-0.05, TOP - 0.6, -0.2], r: 0.28 }], labels: [{ part: 'camkii', text: 'CaMKII: grey when off,\ngreen when switched on' }, { part: 'caSp', text: 'Ca²⁺ inside the dendritic spine', side: 1, up: -1 }], sources: [{ cite: 'Lisman, Schulman & Cline, Nature Reviews Neuroscience, 2002' }] },
    { id: 'insert', t0: 9.4, t1: 10.5, title: 'New AMPA receptors are added',
      text: 'Active CaMKII triggers the endosome to deliver spare receptors into the membrane, so the next signal will be stronger (long-term potentiation, LTP). Real added receptors stay; the loop removes them so it can replay.',
      ad: 'No receptors are added, so there is no strengthening.',
      highlight: ['endo', 'ampaNew'], focusOn: [{ at: [0.05, TOP - 0.35, -0.2], r: 0.3 }], labels: [{ part: 'endo', text: 'recycling endosome:\na store of spare receptors' }, { part: 'ampaNew', text: 'new AMPA receptor delivered ↑', side: 1, up: 1 }], sources: [{ cite: 'Malenka & Bear, Neuron, 2004', note: 'LTP and LTD: an embarrassment of riches' }] },
    { id: 'uptake', t0: 10.5, t1: 11.3, title: 'The astrocyte clears glutamate',
      text: 'Ending the signal matters: left alone, glutamate would keep the receptors firing and spill over to neighbouring synapses. Transporters on the astrocyte pull it in.',
      ad: 'Amyloid-β is thought to slow glutamate uptake (uncertain; drawn the same here).',
      highlight: ['eaat', 'astro', 'glu'], focusOn: [{ at: [1.7, 0, 0], r: 0.6 }], labels: [{ part: 'eaat', text: 'EAAT transporter:\npulls glutamate (green) in' }, { part: 'astro', text: 'astrocyte process', side: 1, up: 1 }], sources: [{ cite: 'Danbolt, Progress in Neurobiology, 2001' }] },
    { id: 'recycle', t0: 11.3, t1: 12.0, title: 'The vesicle is recycled',
      text: 'The empty vesicle is pinched back off the membrane (endocytosis) and refilled with glutamate by pumps, ready for another signal.',
      ad: 'Drawn the same.',
      highlight: ['vesicles', 'gluVes'], focusOn: [HERO.ves], labels: [{ part: 'vesicles', text: 'vesicle pulled back into the bouton ↑,\nthen refilled with glutamate (green dots)' }] },
  ]),
};

// radius of the bouton profile at a given y (upper, monotone part), for the travelling pulse
function buildBouton() {
  return smooth([[0.001, 0], [0.7, 0.01], [1.25, 0.12], [1.55, 0.55], [1.6, 0.73], [1.45, 1.38], [1.0, 1.83], [0.55, 2.13], [0.32, 2.58], [0.3, 2.98]])
    .map(([r, dy]) => [r, BOT + dy]);
}

let built_n = 0;   // makes each built scene's detail group names unique (the healthy and Alzheimer's variants are both cached)
function build(ctx) {
  const { rng } = ctx;
  const ad = ctx.layer === 'alzheimers';
  const root = new THREE.Group();
  const parts = [];
  const mkPart = (id, name, key, objects, body) => { parts.push({ id, name, body, text: txt(key, ad), objects, sources: SRC[key] || [] }); };
  const HS = ad ? 0.74 : 1;                       // spine head size
  const PINK = 0xe5a0a6, PINKIN = 0xf7d6d6;       // sending side
  const LILAC = 0xd495c4, LILACIN = 0xf2d3ea;     // receiving side
  const TEAL = 0x86c2b0, TEALIN = 0xd3ece4;       // astrocyte

  // protein instances come in two levels of detail, chosen per instance by the pixel rule (kit/proteins.js InstancedLod, engine/detail.js)
  const lods = [];
  const lodSet = (name, mat, count, o = {}) => {
    const geos = moleculeLods(name, { scale: NM, ...o });
    const set = new InstSet(geos.lo, mat, count);
    lods.push({ name, il: new InstancedLod(set, geos, moleculeFeature(name) * (o.scale || NM)) });
    return set;
  };
  const pastel = (hex, o = {}) => pastelMaterial(hex, { vertexColors: true, ...o });

  // ---- sending bouton ----
  const boutonProfile = buildBouton();
  const bouton = lathePair(boutonProfile, { color: PINK, inside: PINKIN, rim: 0xb8606a });
  root.add(bouton.outer, bouton.inner, bouton.rim);
  mkPart('bouton', 'Presynaptic bouton', 'bouton', [bouton.outer, bouton.inner, bouton.rim], 'synapse');

  // active zone: a dense disc of protein on the inside of the membrane
  const azone = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 48), phys(0x9a7d86, { r: 0.8, cc: 0, sh: 0, clip: true, side: THREE.DoubleSide, op: 0.45 }));
  azone.position.y = BOT + 0.035;
  root.add(azone);
  mkPart('azone', 'Active zone', 'azone', [azone], 'synapse');

  // ---- spine head, neck and dendrite shaft ----
  const spineProfile = smooth([[0.001, 0], [0.55 * HS, -0.01], [0.92 * HS, -0.2 * HS], [1.0 * HS, -0.55 * HS], [0.78 * HS, -0.95 * HS], [0.26, -1.25 * HS],
    [0.2, -1.85], [0.24, -2.1], [0.42, -2.26], [0.8, -2.3]]).map(([r, dy]) => [r, TOP + dy]);
  const spine = lathePair(spineProfile, { color: LILAC, inside: LILACIN, rim: 0x9a5a8c, phase: 1 });
  root.add(spine.outer, spine.inner, spine.rim);
  mkPart('spine', ad ? 'Dendritic spine (smaller head)' : 'Dendritic dendritic spine', 'spine', [spine.outer, spine.inner, spine.rim], 'synapse');

  const SHAFT_R = 0.8, shaftTop = TOP - 2.3, shaftY = shaftTop - SHAFT_R;
  const shaftG = new THREE.CylinderGeometry(SHAFT_R, SHAFT_R, 9, 64, 1, true); shaftG.rotateZ(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftG, phys(LILAC, { clip: true, side: THREE.DoubleSide, r: 0.5, cc: 0.35, sh: 0.3 }));
  shaft.position.y = shaftY;
  const shaftInG = new THREE.CylinderGeometry(SHAFT_R - 0.045, SHAFT_R - 0.045, 9, 64, 1, true); shaftInG.rotateZ(Math.PI / 2);
  const shaftIn = new THREE.Mesh(shaftInG, phys(LILACIN, { clip: true, side: THREE.BackSide, r: 0.8, cc: 0, sh: 0 }));
  shaftIn.position.y = shaftY;
  const L = (x0, y0, x1, y1) => tubeGeometry([new THREE.Vector3(x0, y0, 0), new THREE.Vector3(x1, y1, 0)], 0.03, 8, false);
  const shaftRim = new THREE.Mesh(mergeGeos([L(-4.5, shaftTop, -0.8, shaftTop), L(0.8, shaftTop, 4.5, shaftTop), L(-4.5, shaftY - SHAFT_R, 4.5, shaftY - SHAFT_R)]), phys(0x9a5a8c, { r: 0.5 }));
  root.add(shaft, shaftIn, shaftRim);
  mkPart('dend', 'Dendrite shaft', 'dend', [shaft, shaftIn, shaftRim]);

  // microtubules inside the shaft
  const mtGeos = [[0.0, -0.25], [-0.3, -0.35], [0.28, -0.05]].map(([dy, z]) =>
    tubeGeometry([new THREE.Vector3(-4.4, shaftY + dy, z), new THREE.Vector3(4.4, shaftY + dy, z)], 0.035, 8, true));
  const mts = new THREE.Mesh(mergeGeos(mtGeos), phys(0x6d8fcf, { r: 0.4 }));
  root.add(mts);
  mkPart('mt', 'Microtubules', 'mt', [mts], 'microtubule');

  // actin filaments in the neck and head
  const actinGeos = [];
  for (let i = 0; i < 9; i++) {
    const a = rng.next() * Math.PI, x = (rng.next() - 0.5) * 0.5 * HS, z = -rng.next() * 0.5 * HS;
    actinGeos.push(tubeGeometry(smoothPoints([
      [x * 0.3, TOP - 2.2, z * 0.3], [x * 0.5, TOP - 1.5, z * 0.6], [x * 0.8, TOP - 0.9 * HS, z * 0.9], [x + Math.cos(a) * 0.3 * HS, TOP - 0.5 * HS, z], [x + Math.cos(a) * 0.45 * HS, TOP - 0.2, z * 0.8],
    ], 28), 0.014, 6, true));
  }
  const actin = new THREE.Mesh(mergeGeos(actinGeos), phys(0xb07a98, { r: 0.6 }));
  root.add(actin);
  mkPart('actin', 'Actin filaments', 'actin', [actin]);

  // postsynaptic density
  const psd = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * HS, 0.6 * HS, 0.16, 48), phys(0x6e3d5c, { clip: true, r: 0.9, cc: 0, sh: 0, side: THREE.DoubleSide, op: 0.55 }));
  psd.position.y = TOP - 0.09;
  root.add(psd);
  mkPart('psd', 'Postsynaptic density', 'psd', [psd], 'synapse');

  // ---- cleft haze (clickable "cleft") ----
  const cleftG = new THREE.CylinderGeometry(1.3, 1.3, BOT - TOP, 48, 1, true, Math.PI / 2, Math.PI);
  const cleft = new THREE.Mesh(cleftG, phys(0xa8d4f2, { op: 0.13, side: THREE.DoubleSide, r: 0.3, cc: 0, sh: 0 }));
  root.add(cleft);
  mkPart('cleft', 'Synaptic cleft', 'cleft', [cleft], 'synapse');

  // ---- astrocyte process: a skirt around the cleft, open at the front ----
  const astroProfile = [[1.7, 0], [1.9, 0.2], [2.3, 0.38], [3.0, 0.55], [3.9, 0.6], [4.8, 0.55], [4.8, -0.55], [3.9, -0.6], [3.0, -0.55], [2.3, -0.38], [1.9, -0.2]];
  const astroPts = astroProfile.map(([r, y]) => new THREE.Vector2(r, y));
  const aG = new THREE.LatheGeometry(smoothClosed(astroPts), 72, 0.7, Math.PI * 2 - 1.4);
  aG.computeVertexNormals();
  const astro = new THREE.Mesh(aG, phys(TEAL, { clip: true, side: THREE.DoubleSide, r: 0.5, cc: 0.35, sh: 0.3 }));
  const cx = 3.2, shrink = 0.93;
  const aGi = new THREE.LatheGeometry(smoothClosed(astroPts.map(p => new THREE.Vector2(cx + (p.x - cx) * shrink, p.y * shrink))), 72, 0.7, Math.PI * 2 - 1.4);
  aGi.computeVertexNormals();
  const astroIn = new THREE.Mesh(aGi, phys(TEALIN, { clip: true, side: THREE.BackSide, r: 0.8, cc: 0, sh: 0 }));
  const astroRim = new THREE.Mesh(mergeGeos([-1, 1].map(sg => tubeGeometry(
    [...smoothClosed(astroPts).map(p => new THREE.Vector3(sg * (p.x - 0.022 * Math.sign(p.x - cx)), p.y, 0)), new THREE.Vector3(sg * smoothClosed(astroPts)[0].x, smoothClosed(astroPts)[0].y, 0)], 0.028, 8, false))),
  phys(0x3f8f7d, { r: 0.5 }));
  root.add(astro, astroIn, astroRim);
  mkPart('astro', 'Astrocyte process', 'astro', [astro, astroIn, astroRim], 'astrocyte');

  // EAAT transporters on the tip of the astrocyte process
  const eaatSites = [[90, 0], [270, 0], [90, 0.11], [270, -0.11], [120, 0.05], [240, -0.05], [150, 0], [210, 0.1], [180, -0.1], [60, 0.0]]
    .map(([deg, y]) => { const a = deg * Math.PI / 180; return { x: Math.sin(a) * (1.7 + MID), y, z: Math.cos(a) * (1.7 + MID), dx: -Math.sin(a), dz: -Math.cos(a), mx: Math.sin(a) * 1.7, mz: Math.cos(a) * 1.7 }; });
  const nEaat = eaatSites.length;
  const eaat = lodSet('eaat', pastelMaterial(0x9fdcb4, { vertexColors: true }), nEaat);
  eaatSites.forEach((s, i) => eaat.setDir(i, s.x, s.y, s.z, s.dx, 0.0001, s.dz, 1));
  eaat.flush();
  root.add(eaat.mesh);
  mkPart('eaat', 'EAAT transporters', 'eaat', [eaat.mesh]);

  // ---- vesicles ----
  const docked = ad ? [[-0.15, -0.2]] : [[-0.55, -0.15], [-0.18, -0.28], [0.2, -0.15], [0.55, -0.3]];
  const fi = ad ? 0 : 2;                         // the docked vesicle that fuses
  const dockedY = BOT + 0.07 + 0.05 + VR;
  const nVes = ad ? 13 : 30, nDocked = docked.length;
  const vesPos = docked.map(([x, z]) => [x, dockedY, z]);
  const reserve = [];
  for (let tries = 0; reserve.length < nVes && tries < 5000; tries++) {
    const x = (rng.next() - 0.5) * 2.2, yr = 0.45 + rng.next() * 1.2, z = -0.1 - rng.next() * 0.9;
    if (Math.hypot(x, (yr - 0.88) * 0.9) > 1.25) continue;
    if (x > 0.35 && yr > 0.83) continue;       // room for the mitochondrion
    if ([...vesPos, ...reserve].some(v => Math.hypot(v[0] - x, v[1] - (BOT + yr), v[2] - z) < 0.3)) continue;
    reserve.push([x, BOT + yr, z]);
  }
  const allVes = [...vesPos, ...reserve];        // 0..nDocked-1 docked, then reserve
  const nV = allVes.length;
  const vesSet = new InstSet(new THREE.SphereGeometry(VR, 20, 14), phys(0xfff1c2, { op: 0.6, r: 0.15, cc: 0.8, sh: 0 }), nV);
  const DOTS = 40;
  const dotOff = Array.from({ length: nV * DOTS }, () => [(rng.next() - 0.5) * VR * 1.1, (rng.next() - 0.5) * VR * 1.1, (rng.next() - 0.5) * VR * 1.1]);
  const dotsInV = new InstSet(new THREE.SphereGeometry(0.0023, 8, 6), std(0x2fa36a, { em: 0x0c4d2c, ei: 0.4 }), nV * DOTS);
  root.add(vesSet.mesh, dotsInV.mesh);
  mkPart('vesicles', 'Synaptic vesicles', 'vesicles', [vesSet.mesh], 'synapse');

  const snares = lodSet('snare', pastel(0xf3cf86), nDocked);
  root.add(snares.mesh);
  mkPart('snare', 'SNARE proteins', 'snare', [snares.mesh]);

  // ---- calcium channels ----
  const chan = [[-0.85, -0.3], [0.82, -0.22], [-0.38, -0.12], [0.42, -0.34]];
  const vg = lodSet('vgcc', pastel(0xffffff), chan.length);
  const gates = new InstSet(moleculeGeometry('gateSmall', 'hi', { scale: NM }), pastelMaterial(0x8a6a44, { vertexColors: true }), chan.length);
  root.add(vg.mesh, gates.mesh);
  mkPart('vgcc', 'Voltage-gated Ca²⁺ channels', 'vgcc', [vg.mesh, gates.mesh]);

  // ---- mitochondrion with cristae ----
  const mito = new THREE.Group(); mito.position.set(0.82, BOT + 1.33, 0); mito.rotation.z = -0.35;
  const cap1 = new THREE.CapsuleGeometry(0.28, 0.7, 12, 32); cap1.rotateZ(Math.PI / 2);
  const cap2 = new THREE.CapsuleGeometry(0.24, 0.66, 12, 32); cap2.rotateZ(Math.PI / 2);
  const mOuter = new THREE.Mesh(cap1, phys(0xe58a45, { clip: true, side: THREE.DoubleSide, r: 0.45 }));
  const mIn = new THREE.Mesh(cap2, phys(0xf6c38f, { clip: true, side: THREE.BackSide, r: 0.8, cc: 0 }));
  const cristaeG = [];
  for (let k = 0; k < 7; k++) cristaeG.push(at(new THREE.BoxGeometry(0.035, 0.34, 0.46, 1, 4, 4), -0.48 + k * 0.16, k % 2 ? 0.07 : -0.07, -0.05));
  const mCrist = new THREE.Mesh(mergeGeos(cristaeG), phys(0xc8642a, { clip: true, r: 0.6, side: THREE.DoubleSide }));
  mito.add(mOuter, mIn, mCrist); root.add(mito);
  mkPart('mito', 'Mitochondrion', 'mito', [mOuter, mIn, mCrist], 'mitochondrion');

  // ---- receptors ----
  const ampaXZ = ad ? [[-0.36, -0.12], [-0.14, -0.1], [0.18, -0.12], [0.3, -0.25]] : [[-0.48, -0.08], [-0.3, -0.3], [-0.14, -0.1], [0.18, -0.12], [0.34, -0.32], [0.5, -0.1]];
  const nAmpa = ampaXZ.length;
  const ampaPos = ampaXZ.map(([x, z]) => [x * HS, z]);
  const AMPA_A = 0x93a9ee, AMPA_B = 0xc4d8ff;
  const ampa = lodSet('ampa', pastel(0xffffff), nAmpa);
  const ampaN = lodSet('ampa', pastel(0xffffff), 1);   // the receptor the endosome delivers
  root.add(ampa.mesh, ampaN.mesh);
  mkPart('ampa', 'AMPA receptors', 'ampa', [ampa.mesh], 'synapse');
  mkPart('ampaNew', 'Newly delivered AMPA receptor', 'ampaNew', [ampaN.mesh], 'synapse');
  const nmdaXZ = ad ? [[0.06, -0.42]] : [[0.0, -0.38], [-0.04, -0.06]];
  const nNmda = nmdaXZ.length;
  const NMDA_A = 0xb494e4, NMDA_B = 0xdcc4ff;
  const nmda = lodSet('nmda', pastel(0xffffff), nNmda + (ad ? 1 : 0));
  root.add(nmda.mesh);
  mkPart('nmda', 'NMDA receptors', 'nmda', [nmda.mesh], 'synapse');
  const mg = new InstSet(new THREE.SphereGeometry(0.0014, 14, 10), phys(0xb7c2cf, { r: 0.25, metal: 0.4, cc: 0.4, sh: 0 }), nNmda);
  root.add(mg.mesh);
  mkPart('mg', 'Magnesium block (Mg²⁺)', 'mg', [mg.mesh]);

  // ---- inside the spine: endosome with a stored AMPA receptor, CaMKII ----
  const ES = new THREE.Vector3(0.55 * HS, TOP - 0.62 * (ad ? 0.8 : 1), -0.25);
  const EM = new THREE.Vector3(0.0, TOP - 0.3, -0.2);
  const endoMat = phys(0xe9eefc, { op: 0.5, r: 0.2, cc: 0.8, sh: 0 });
  const endo = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 20), endoMat);
  root.add(endo);
  mkPart('endo', 'Recycling endosome', 'endo', [endo]);
  let nmdaIn = null;
  if (ad) {
    nmdaIn = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 18), phys(0xf3e6f0, { op: 0.5, r: 0.2, cc: 0.8, sh: 0 }));
    nmdaIn.position.set(0.3, TOP - 0.62, -0.15);
    root.add(nmdaIn);
    mkPart('nmdaIn', 'Internalised NMDA receptor', 'nmdaIn', [nmdaIn]);
  }
  const CK = new THREE.Vector3(-0.25 * HS, TOP - 0.76 * HS, -0.22);
  const ckLay = camkiiLayout(6.4);
  const ckHub = lodSet('hub', pastel(0xffffff), 1);
  const ckKin = lodSet('kinase', pastel(0xffffff), ckLay.length);
  const rod = rodGeometry(0.42); rod.scale(NM, NM, NM);
  const ckStalk = new InstSet(rod, pastelMaterial(0xc9d8d1, {}), ckLay.length);   // the linker between hub and kinase: its length is the moving part
  root.add(ckHub.mesh, ckKin.mesh, ckStalk.mesh);
  mkPart('camkii', 'CaMKII', 'camkii', [ckHub.mesh, ckKin.mesh, ckStalk.mesh]);

  // ---- particles ----
  const nGlu = ad ? 24 : 90;
  const gluSet = new InstSet(new THREE.SphereGeometry(0.0023, 8, 6), std(0x2fa36a, { em: 0x0c4d2c, ei: 0.45 }), nGlu);
  const caSet = new InstSet(new THREE.SphereGeometry(0.0013, 10, 8), std(0xf0b429, { em: 0x8a5a00, ei: 0.4 }), 12);
  const caSp = new InstSet(new THREE.SphereGeometry(0.0013, 10, 8), std(0xf0b429, { em: 0x8a5a00, ei: 0.4 }), 10);   // Ca2+ in the spine (through the NMDA receptors)
  const naSet = new InstSet(new THREE.SphereGeometry(0.0013, 10, 8), std(0x8aa4bd, { em: 0x2a3d52, ei: 0.3 }), nAmpa * 2);
  root.add(gluSet.mesh, caSet.mesh, caSp.mesh, naSet.mesh);
  // glutamate lives in the vesicles too
  parts.push({ id: 'glu', name: 'Glutamate in the cleft', body: 'm_glutamate', text: txt('glu', ad), objects: [gluSet.mesh], sources: [KANDEL] });
  parts.push({ id: 'gluVes', name: 'Glutamate inside the vesicles', text: txt('gluVes', ad), objects: [dotsInV.mesh], sources: [KANDEL] });
  mkPart('ca', 'Calcium ions (Ca²⁺) in the bouton', 'ca', [caSet.mesh]);
  mkPart('caSp', 'Calcium ions (Ca²⁺) in the dendritic spine', 'caSp', [caSp.mesh]);
  mkPart('na', 'Sodium ions (Na⁺)', 'na', [naSet.mesh]);

  // AP pulse ring that travels down the terminal membrane
  const pulseMat = phys(0xfff2b0, { clip: true, r: 0.3, cc: 0, sh: 0, em: 0xffd36b, ei: 1.4, side: THREE.DoubleSide });
  pulseMat.transparent = true;
  const pulse = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 64), pulseMat);
  pulse.rotation.x = Math.PI / 2; pulse.visible = false;
  root.add(pulse);
  parts.push({ id: 'ap', name: 'Action potential', text: 'The action potential: a wave of voltage change that travels along the axon membrane at up to 100 m/s. Sodium channels open, sodium rushes in, then potassium channels let potassium out and the membrane resets. The glowing ring marks where it is.', objects: [pulse], sources: [{ cite: 'Hodgkin & Huxley, Journal of Physiology, 1952' }] });

  // amyloid-β oligomers (Alzheimer's)
  let abSet = null, abBase = [];
  if (ad) {
    const oligo = [[-0.7, 0.0, -0.25], [-0.25, -0.02, -0.5], [0.25, 0.02, -0.2], [0.62, -0.01, -0.45], [1.05, 0.02, -0.3], [-1.05, -0.02, -0.3], [0.0, -0.03, -0.75]];
    for (const [x, y, z] of oligo) for (let k = 0; k < 7; k++) abBase.push([x + (rng.next() - 0.5) * 0.14, y + (rng.next() - 0.5) * 0.04, z + (rng.next() - 0.5) * 0.1]);
    abSet = new InstSet(new THREE.SphereGeometry(0.03, 12, 9), phys(0xc0392b, { r: 0.4, cc: 0.5, sh: 0 }), abBase.length);
    abBase.forEach((p, i) => abSet.set(i, ...p));
    abSet.flush();
    root.add(abSet.mesh);
    mkPart('abeta', 'Amyloid-β oligomers', 'abeta', [abSet.mesh], 'm_abeta');
  }

  // ---- scripted motion data ----
  const fx = docked[fi][0], fz = docked[fi][1];
  // where a label may hang: on the copy that shows the thing (the fusing vesicle, an ion on its way through a channel, glutamate in the cleft)
  const part = id => parts.find(x => x.id === id);
  part('vesicles').anchorPenalty = v => 2 * Math.hypot(v.x - fx, v.y - (BOT + 0.2), v.z - fz);
  part('gluVes').anchorPenalty = v => 2 * Math.hypot(v.x - fx, v.y - (BOT + 0.2), v.z - fz); part('gluVes').anchorMinScale = 0.25;
  part('ca').anchorPenalty = v => 3 * Math.abs(v.y - (BOT + 0.08));
  part('caSp').anchorPenalty = v => 3 * Math.abs(v.y - (TOP - 0.1));
  part('na').anchorPenalty = v => 3 * Math.abs(v.y - (TOP - 0.1));
  part('glu').anchorPenalty = v => 3 * Math.max(0, Math.abs(v.y) - 0.07);
  const cleftPos = [];
  while (cleftPos.length < nGlu) {
    const x = (rng.next() - 0.5) * 2.2, z = -0.1 - rng.next() * 0.9, y = TOP + 0.02 + rng.next() * (BOT - TOP - 0.04);
    if (Math.hypot(x, z) < 1.25) cleftPos.push([x, y, z]);
  }
  // which glutamate dots bind which receptors
  // glutamate binds in the clamshell of a ligand-binding domain: a point just above subunit A's domain, turned with the receptor
  const bindSite = (x, z, yaw, [lx, ly, lz]) => [x + (lx * Math.cos(yaw) + lz * Math.sin(yaw)) * NM, TOP - MID + ly * NM, z + (-lx * Math.sin(yaw) + lz * Math.cos(yaw)) * NM];
  const aSites = ampaPos.map(([x, z], i) => bindSite(x, z, i * 0.9, [2.3, 8.2, 1.0]));
  const nSites = nmdaXZ.map(([x, z], i) => bindSite(x, z, i * 1.3, [2.5, 8.6, 1.1]));
  const eaatMouth = eaatSites.map(s => [s.mx + s.dx * 0.06, s.y + 0.03, s.mz + s.dz * 0.06]);
  const glu = Array.from({ length: nGlu }, (_, j) => {
    const g = { tRel: 2.5 + 0.6 * (j / nGlu), C: cleftPos[j], site: null, tb: 0, E: eaatMouth[j % nEaat], tUp: 10.5 + 0.3 * (j / nGlu) };
    if (j < nAmpa) { g.site = aSites[j]; g.tb = 4.55 + 0.05 * j; } else if (j < nAmpa + nNmda) { g.site = nSites[j - nAmpa]; g.tb = 6.55 + 0.1 * (j - nAmpa); }
    return g;
  });
  const naIons = [];
  ampaPos.forEach(([x, z], r) => { for (let m = 0; m < 2; m++) naIons.push({ x, z, t0: 5.2 + 0.12 * m + 0.06 * r, end: [x + (m ? 0.14 : -0.12), TOP - 0.5 - 0.1 * m, z - 0.1 - 0.05 * r] }); });
  const caIons = [];
  chan.forEach(([x, z], c) => { for (let k = 0; k < 3; k++) caIons.push({ x, z, k, t0: 1.55 + 0.35 * k + 0.08 * c, end: [x * 0.9 + (k - 1) * 0.07, BOT + 0.36 + 0.02 * k, z + (k - 1) * 0.05] }); });
  const caIn = [];
  nmdaXZ.forEach(([x, z], n) => { for (let m = 0; m < (ad ? 2 : 5); m++) caIn.push({ x, z, t0: 7.7 + 0.15 * m + 0.1 * n, end: [x + (m - 2) * 0.07, TOP - 0.45 - 0.07 * m, z - 0.1 - 0.04 * m] }); });

  const sp4 = new THREE.Vector3();
  const glowMats = [spine.outer.material, shaft.material];
  const jit = (i, t, a) => [wobble(i, t, 0) * a, wobble(i, t, 1) * a, wobble(i, t, 2) * a];

  // ---- per-frame update: everything is a pure function of the timeline time t ----
  function update(t) {
    // pulse
    const pu = lin(t, 0.1, 1.4);
    pulse.visible = pu > 0 && pu < 1;
    if (pulse.visible) {
      const e = 1 - pu, idx = Math.min(boutonProfile.length - 1, Math.max(0, Math.round(e * (boutonProfile.length - 1))));
      const [r, y] = boutonProfile[idx];
      pulse.position.y = y; pulse.scale.set(Math.max(r - 0.02, 0.04), Math.max(r - 0.02, 0.04), 1);
      pulse.scale.z = 1;
    }
    // channels
    const gO = seg(t, 1.3, 1.7) * (1 - seg(t, 3.4, 3.9));
    chan.forEach(([x, z], c) => {
      vg.setDir(c, x, BOT + MID, z, 0, -1, 0, 1);
      vg.colorLerp(c, 0xe3be8c, 0xffd966, gO);
      gates.set(c, x + 0.05 * gO, BOT + MID - 6.2 * NM, z - 1.2 * NM, 1, 1, 1, 0, 0, 0.35 * gO);   // a lens over the outer mouth of the pore, hinged at one edge
    });
    vg.flush(); gates.flush();
    // calcium into the terminal
    caIons.forEach((p, i) => {
      const u = seg(t, p.t0, p.t0 + 1.0);
      const s = seg(t, p.t0, p.t0 + 0.08) * (1 - seg(t, 4.6 + 0.15 * p.k, 5.4));
      if (s <= 0.001) { caSet.hide(i); return; }
      const j = jit(i, t, 0.004 * seg(t, p.t0 + 0.9, p.t0 + 1.2));
      const y0 = BOT - 0.1, y1 = BOT + 0.08;
      let x = p.x, y, z = p.z;
      if (u < 0.5) y = lerp(y0, y1, u * 2); else { y = lerp(y1, p.end[1], (u - 0.5) * 2); x = lerp(p.x, p.end[0], (u - 0.5) * 2); z = lerp(p.z, p.end[2], (u - 0.5) * 2); }
      caSet.set(i, x + j[0], y + j[1], z + j[2], s);
    });
    // calcium into the spine through NMDA receptors
    caIn.forEach((p, i) => {
      const s = seg(t, p.t0, p.t0 + 0.08) * (1 - seg(t, 10.4, 11.3));
      if (s <= 0.001) { caSp.hide(i); return; }
      const u = seg(t, p.t0, p.t0 + 1.0);
      const j = jit(40 + i, t, 0.004 * seg(t, p.t0 + 0.9, p.t0 + 1.3));
      let x = p.x, y, z = p.z;
      if (u < 0.5) y = lerp(TOP + 0.1, TOP - 0.05, u * 2); else { y = lerp(TOP - 0.05, p.end[1], (u - 0.5) * 2); x = lerp(p.x, p.end[0], (u - 0.5) * 2); z = lerp(p.z, p.end[2], (u - 0.5) * 2); }
      caSp.set(i, x + j[0], y + j[1], z + j[2], s);
    });
    caSet.flush(); caSp.flush();
    // sodium into the spine through AMPA receptors
    naIons.forEach((p, i) => {
      const s = seg(t, p.t0, p.t0 + 0.08) * (1 - seg(t, 9.2, 10.2));
      if (s <= 0.001) { naSet.hide(i); return; }
      const u = seg(t, p.t0, p.t0 + 1.1);
      const j = jit(80 + i, t, 0.004 * seg(t, p.t0 + 1.0, p.t0 + 1.4));
      let x = p.x, y, z = p.z;
      if (u < 0.5) y = lerp(TOP + 0.1, TOP - 0.05, u * 2); else { y = lerp(TOP - 0.05, p.end[1], (u - 0.5) * 2); x = lerp(p.x, p.end[0], (u - 0.5) * 2); z = lerp(p.z, p.end[2], (u - 0.5) * 2); }
      naSet.set(i, x + j[0], y + j[1], z + j[2], s);
    });
    naSet.flush();
    // depolarisation glow on the spine
    const gl = seg(t, 5.4, 6.6) * (1 - seg(t, 9.6, 10.6)) * (ad ? 0.6 : 1);
    for (const m of glowMats) setEmissive(m, 0xff8a3d, 0.42 * gl);
    // vesicles
    const f = seg(t, 2.35, 3.2) * (1 - seg(t, 10.6, 11.6));
    const vf = t < 7 ? 1 - seg(t, 2.55, 3.0) : seg(t, 11.2, 12.0);
    for (let v = 0; v < nV; v++) {
      const [bx, by, bz] = allVes[v];
      let x = bx, y = by, z = bz, sx = 1, sy = 1, sz = 1;
      if (v === fi) { y = lerp(by, BOT + 0.075, f); sx = sz = 1 + 0.22 * f; sy = 1 - 0.55 * f; }
      else { const j = jit(120 + v, t, 0.012); x += j[0]; y += j[1]; z += j[2]; }
      vesSet.set(v, x, y, z, sx, sy, sz);
      const dotS = v === fi ? vf : 1;
      for (let d = 0; d < DOTS; d++) {
        const o = dotOff[v * DOTS + d], jj = jit(200 + v * DOTS + d, t, 0.01);
        dotsInV.set(v * DOTS + d, x + (o[0] + jj[0]) * sx, y + (o[1] + jj[1]) * sy, z + (o[2] + jj[2]) * sz, dotS);
      }
    }
    vesSet.flush(); dotsInV.flush();
    // SNARE complexes zip up and vanish under the fusing vesicle
    for (let v = 0; v < nDocked; v++) {
      const k = v === fi ? 1 - 0.92 * f : 1;
      snares.set(v, docked[v][0], BOT + 0.07, docked[v][1], 1, 0.83 * k, 1, 0, v * 1.3, 0);
    }
    snares.flush();
    // glutamate released into the cleft
    const gp = { x: 0, y: 0, z: 0, s: 0 };
    const gluPose = (g, j, tt, o, jitter) => {
      if (tt < g.tRel) { o.s = 0; return; }
      const aJ = seg(tt, g.tRel + 0.5, g.tRel + 0.9);
      const jj = jitter ? jit(300 + j, tt, 0.006 * aJ) : [0, 0, 0];
      const e0 = seg(tt, g.tRel, g.tRel + 0.55);
      let x = lerp(fx, g.C[0], e0) + jj[0], y = lerp(BOT - 0.005, g.C[1], e0) + jj[1], z = lerp(fz, g.C[2], e0) + jj[2];
      if (g.site) {
        const eB = seg(tt, g.tb, g.tb + 0.7);
        x = lerp(x, g.site[0], eB); y = lerp(y, g.site[1], eB); z = lerp(z, g.site[2], eB);
      }
      const eU = seg(tt, g.tUp, g.tUp + 0.85);
      x = lerp(x, g.E[0], eU); y = lerp(y, g.E[1], eU); z = lerp(z, g.E[2], eU);
      o.x = x; o.y = y; o.z = z; o.s = seg(tt, g.tRel, g.tRel + 0.1) * (1 - seg(tt, g.tUp + 0.65, g.tUp + 0.85));
    };
    glu.forEach((g, j) => {
      gluPose(g, j, t, gp, true);
      if (gp.s <= 0.001) { gluSet.hide(j); return; }
      gluSet.set(j, gp.x, gp.y, gp.z, gp.s);
    });
    gluSet.flush();
    // AMPA receptors
    const aO = seg(t, 5.0, 5.5) * (1 - seg(t, 10.4, 11.1));
    ampaPos.forEach(([x, z], i) => {
      ampa.set(i, x, TOP - MID, z, 1, 1, 1, 0, i * 0.9 + 0.15 * aO, 0);   // binding twists the four subunits slightly
      ampa.colorLerp(i, AMPA_A, AMPA_B, aO);
    });
    // endosome and the receptor it delivers (healthy only)
    const goes = !ad;
    const mv = goes ? seg(t, 9.0, 9.8) * (1 - seg(t, 11.3, 12.0)) : 0;
    const ex = lerp(ES.x, EM.x, mv), ey = lerp(ES.y, EM.y, mv), ez = lerp(ES.z, EM.z, mv);
    const flat = goes ? seg(t, 9.8, 10.3) * (1 - seg(t, 10.9, 11.4)) : 0;
    endo.position.set(ex, ey, ez); endo.scale.set(1 + 0.2 * flat, 1 - 0.6 * flat, 1 + 0.2 * flat);
    endoMat.opacity = 0.5 - 0.2 * flat;   // stays visible as a membrane pocket
    const pIns = goes ? seg(t, 9.5, 10.0) * (1 - seg(t, 11.0, 11.7)) : 0;
    const sx0 = ex, sy0 = ey - 0.04, sz0 = ez;
    ampaN.set(0, lerp(sx0, EM.x, pIns), lerp(sy0, TOP - MID, pIns), lerp(sz0, EM.z, pIns), lerp(0.7, 1 + 0.06 * aO, pIns), lerp(0.7, 1 + 0.02 * aO, pIns), lerp(0.7, 1 + 0.06 * aO, pIns), 0, 0.5, 0);
    ampaN.colorLerp(0, AMPA_A, AMPA_B, aO * pIns);
    ampa.flush(); ampaN.flush();
    // NMDA receptors and their magnesium blocks
    const nO = seg(t, 7.3, 7.8) * (1 - seg(t, 10.6, 11.1));
    nmdaXZ.forEach(([x, z], i) => {
      nmda.set(i, x, TOP - MID, z, 1, 1, 1, 0, i * 1.3 + 0.12 * nO, 0);
      nmda.colorLerp(i, NMDA_A, NMDA_B, nO);
      const out = seg(t, 6.8, 7.6) * (1 - seg(t, 10.8, 11.8));
      const jj = jit(400 + i, t, 0.003 * out);
      // out of the pore: up about 2.5 nm to the level of the side openings between the ligand-binding domains and the
      // membrane part (ions reach the pore through these, not through the top of the receptor), then about 5 nm out of the
      // opening that faces the default view (+z, a little +x) into the cleft, so the receptor's own domains never hide it
      const rise = Math.min(1, out * 3), side = seg(out, 0.33, 1);
      mg.set(i, x + 0.006 * side + jj[0], TOP + 0.017 * rise + 0.013 * side + jj[1], z + 0.035 * side + jj[2], 1);
    });
    if (ad) { nmda.set(nNmda, nmdaIn.position.x, nmdaIn.position.y - 0.02, nmdaIn.position.z, 0.8, 0.8, 0.8, Math.PI, 0.4, 0); nmda.colorLerp(nNmda, NMDA_A, NMDA_B, 0); }
    mg.flush(); nmda.flush();
    // CaMKII
    const k = goes ? seg(t, 8.8, 9.4) * (1 - seg(t, 11.0, 11.8)) : 0;
    // switched on, the twelve kinase domains swing out from the hub on their linkers and the ring turns
    const R = lerp(6.4, 9.0, k), ang = k * (t - 8.8) * 1.2, ca = Math.cos(ang), sa = Math.sin(ang);
    ckLay.forEach(({ dir: [dx0, dy, dz0] }, i) => {
      const dx = dx0 * ca + dz0 * sa, dz = -dx0 * sa + dz0 * ca;
      ckKin.setDir(i, CK.x + dx * R * NM, CK.y + dy * R * NM, CK.z + dz * R * NM, dx, dy, dz, 1);
      ckKin.colorLerp(i, 0xbccfc5, 0x57d894, k);
      ckStalk.setDir(i, CK.x + dx * 3.8 * NM, CK.y + dy * 3.8 * NM, CK.z + dz * 3.8 * NM, dx, dy, dz, 1, R - 5.1, 1);
    });
    ckHub.set(0, CK.x, CK.y, CK.z, 1, 1, 1, 0, ang, 0);
    ckHub.colorLerp(0, 0xa9bfb4, 0x86d6ae, k);
    ckKin.flush(); ckStalk.flush(); ckHub.flush();
    // amyloid-β jostles
    if (abSet) { abBase.forEach((p, i) => { const j = jit(500 + i, t, 0.012); abSet.set(i, p[0] + j[0], p[1] + j[1], p[2] + j[2]); }); abSet.flush(); }
  }

  // ---- close-up framing: put each particle close-up on particles that are drawn at the times the step is checked (healthy variant) ----
  if (!ad) {
    const spotMesh = { na: naSet.mesh, mg: mg.mesh, ves: dotsInV.mesh };
    const stepOf = { na: 'depol', mg: 'mg-out', ves: 'recycle' };
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (const key of ['na', 'mg', 'ves']) {
      const st = synapseTimeline.steps.find(x => x.id === stepOf[key]), mesh = spotMesh[key], H = HERO[key];
      const times = [0.5, 0.8].map(u => st.t0 + (st.t1 - st.t0) * u);
      const at = times.map(tm => {
        update(tm, 0, null);
        const out = [];
        for (let i = 0; i < (mesh.userData.lodCount ?? mesh.count); i++) { mesh.getMatrixAt(i, m4); m4.decompose(sp4, q4, sc); if (Math.hypot(m4.elements[0], m4.elements[1], m4.elements[2]) > 0.5) out.push(sp4.clone()); }
        return out;
      });
      let best = null, bs = -1;
      for (const c of at[0].concat(at[1])) {
        const sc2 = at.reduce((n, list) => n + (list.some(v => v.distanceTo(c) < 0.5 * H.r) ? 1 : 0), 0) * 100 + at.reduce((n, list) => n + list.filter(v => v.distanceTo(c) < 0.5 * H.r).length, 0);
        if (sc2 > bs) { bs = sc2; best = c; }
      }
      if (best) H.at = best.toArray();
    }
  }
  update(0);
  for (const { il } of lods) il.attach(parts);
  const built = { root, parts, update, setLayer() {}, lodGroups: [], dispose() { for (const n of groupNames) detail.unregister(n); } };
  // every protein set is a detail group of this scene: the engine calls detail.view each frame, which sets each instance's level
  const groupNames = lods.map(({ name, il }, k) => { const n = `synapse:${ad ? 'ad' : 'h'}:${++built_n}:${k}:${name}`; const g = il.group(n); built.lodGroups.push(g); detail.register(g, built); return n; });
  return built;
}


// a closed polyline made smooth (profile of the astrocyte skirt)
function smoothClosed(pts) {
  const c = new THREE.SplineCurve([...pts, pts[0]]);
  return c.getPoints(60);
}

register({
  id: 'synapse', name: 'Synapse', body: 'synapse', parent: 'dendrite',
  text: 'A glutamatergic synapse, cut open. The presynaptic bouton (the sending neuron\'s terminal) is above and the dendritic spine below: a tiny bump on a dendrite where one synapse sits, nothing to do with the spinal column. An astrocyte process wraps the cleft. Press play, or step through the six stages of one signal. Everything is drawn at true size, ions and glutamate included, so zoom right in to see the cleft, the receptors and the ions.',
  span: VIEWS.synapse.span,
  anchor: anchorFor('dendrite', 'synapse', SYNAPSE_ANCHOR),
  camera: { ...VIEWS.synapse.camera, minDist: 0.04, maxDist: 24 },
  nav: {
    // built extent from astroProfile (r 4.8), shaft (9 units), SHAFT_R (0.8) and bouton (~9.8 x 7.0 x 8.7 units = 1.48 x 1.06 x 1.30 µm), +z extended to 1.7x zoom-out
    bounds: { min: [-5.7, -4.6, -5.7], max: [5.7, 3.6, 22] },
  },
  limits: { minAzimuth: -1.15, maxAzimuth: 1.15, minPolar: 1.22, maxPolar: 1.92 },   // stay near side-on: the 20 nm cleft only shows edge-on
  what: 'a glutamatergic synapse sliced open. The sending neuron\'s bouton is above, the receiving neuron\'s dendritic spine below, and the narrow gap between them is the cleft. An astrocyte (a support cell) wraps around the gap. Each step highlights one stage of a single signal. A dendritic spine is a tiny bump on a dendrite where one synapse sits (nothing to do with the spinal column).',
  legend: { title: 'What the colours are', items: [['#e5a0a6', 'sending neuron'], ['#d495c4', 'receiving neuron'], ['#86c2b0', 'astrocyte'], ['#2fa36a', 'glutamate'], ['#f0b429', 'Ca²⁺'], ['#8aa4bd', 'Na⁺'], ['#93a9ee', 'AMPA receptor'], ['#b494e4', 'NMDA receptor'], ['#b7c2cf', 'Mg²⁺ plug']] },
  regions: [
    { at: [-1.15, BOT + 0.8, 0], text: 'sending neuron', steps: ['ap', 'ca-in', 'fuse', 'cross', 'uptake', 'recycle'] },
    { at: [-1.1, TOP - 0.8, 0], text: 'receiving neuron (dendritic spine)', steps: ['ap', 'ca-in', 'cross', 'ampa-open', 'depol', 'mg-out', 'uptake'] },
    { at: [0.45, 0.0, -0.25], text: 'synaptic cleft: the 20 nm gap between the two cells', steps: ['cross'] },
    { at: [1.55, 0, 0.05], text: 'cleft', steps: ['ca-in', 'fuse', 'cross', 'ampa-open'] },
    { at: [3.4, 0.75, 0], text: 'astrocyte', steps: ['uptake', 'recycle'] },
    { at: [-0.9, TOP - 0.95, -0.2], text: 'inside the dendritic spine', steps: ['depol', 'mg-out', 'nmda-ca', 'camkii', 'insert'] },
    { at: [0.9, TOP + 0.35, 0], text: 'cleft (outside the cells)', steps: ['mg-out', 'nmda-ca'] },
  ],
  layers: ['alzheimers'],
  fitWidth: 7,
  build,
  timeline: synapseTimeline,
});
