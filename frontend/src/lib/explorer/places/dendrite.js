// Level 4: about 10 micrometres of a dendrite (1 unit is 1 µm): a shaft with about 30
// spines of three kinds (mushroom, thin, stubby) and axons whose boutons touch spine heads.
// The mushroom spine pointing straight up in the middle is the one the next level zooms into.
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { smooth } from '../kit/membrane.js';
import { tubeGeometry, smoothPoints, mergeGeos } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { VIEWS, anchorFor } from './layout.js';
import { OBLIQUE_ANCHOR } from './neuron.js';

const R = 0.5;                       // shaft radius
const SHAFT_Y = (x) => 0.18 * Math.sin(x * 0.35);
export const SYNAPSE_ANCHOR = [0, R + 1.2 + 0.04, 0];  // cleft of the designated spine (head top at 1.2 above the base)

// spine shapes, drawn along +y from the shaft surface
function spineGeo(kind) {
  let prof;
  if (kind === 'mushroom') prof = smooth([[0.0, -0.1], [0.17, -0.1], [0.11, 0.1], [0.085, 0.4], [0.09, 0.7], [0.2, 0.78], [0.27, 0.9], [0.26, 1.08], [0.15, 1.19], [0.0, 1.2]], 40);
  else if (kind === 'thin') prof = smooth([[0.0, -0.1], [0.14, -0.1], [0.08, 0.15], [0.055, 0.6], [0.05, 1.0], [0.1, 1.1], [0.15, 1.2], [0.14, 1.32], [0.07, 1.4], [0.0, 1.4]], 40);
  else prof = smooth([[0.0, -0.1], [0.3, -0.1], [0.24, 0.1], [0.2, 0.3], [0.17, 0.5], [0.0, 0.55]], 30);
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18);
}

function build(ctx) {
  const { rng } = ctx;
  const root = new THREE.Group();
  const parts = [];
  const mat = (c, o) => phys(c, { r: 0.5, cc: 0.3, sh: 0.3, ...o });
  const LILAC = 0xd495c4;

  // shaft with a gentle bend, and microtubule-like streaks drawn into its surface
  const axis = smoothPoints(Array.from({ length: 9 }, (_, i) => { const x = -10 + i * 2.5; return [x, SHAFT_Y(x), 0]; }), 60);
  const shaft = new THREE.Mesh(tubeGeometry(axis, R, 20, true), mat(LILAC));
  root.add(shaft);

  // spines: designated one first, then random ones with a minimum spacing
  const spines = [{ x: 0, th: Math.PI / 2, kind: 'mushroom', s: 1, designated: true }];
  const kinds = ['mushroom', 'thin', 'thin', 'stubby', 'mushroom', 'thin', 'stubby'];
  for (let tries = 0; spines.length < 30 && tries < 3000; tries++) {
    const x = rng.range(-9.2, 9.2), th = rng.range(0, Math.PI * 2);
    if (spines.some(p => Math.abs(p.x - x) < 0.5 && Math.abs(Math.sin((p.th - th) / 2)) < 0.5)) continue;
    spines.push({ x, th, kind: rng.pick(kinds), s: rng.range(0.85, 1.15) });
  }
  const by = { mushroom: [], thin: [], stubby: [] };
  spines.forEach(sp => by[sp.kind].push(sp));
  const sets = {}, d = new THREE.Object3D();
  const spineMat = { mushroom: 0xe3a2cf, thin: 0xd69ac6, stubby: 0xc98bbb };
  for (const k of Object.keys(by)) {
    const set = new InstSet(spineGeo(k), mat(spineMat[k], { side: THREE.DoubleSide }), by[k].length, 30);
    by[k].forEach((sp, i) => {
      const y0 = SHAFT_Y(sp.x), dy = Math.sin(sp.th), dz = Math.cos(sp.th);
      sp.base = new THREE.Vector3(sp.x, y0 + dy * R, dz * R);
      sp.dir = new THREE.Vector3(sp.designated ? 0 : rng.range(-0.15, 0.15), dy, dz).normalize();
      set.setDir(i, sp.base.x, sp.base.y, sp.base.z, sp.dir.x, sp.dir.y, sp.dir.z, sp.s);
    });
    set.flush(); root.add(set.mesh); sets[k] = set;
  }
  void d;
  // head centre and radius of each spine, for placing boutons
  const headOf = sp => {
    const h = sp.kind === 'mushroom' ? 0.98 : sp.kind === 'thin' ? 1.2 : 0.3, r = (sp.kind === 'mushroom' ? 0.27 : sp.kind === 'thin' ? 0.15 : 0.2) * sp.s;
    return { c: sp.base.clone().addScaledVector(sp.dir, h * sp.s), r };
  };

  // axons: each runs along the dendrite on one side and bends through the boutons it touches
  const SECT = [Math.PI / 2, Math.PI * 1.5 + 0.2, Math.PI, 0.05];
  const axonGeos = [], boutons = [];
  SECT.forEach((th, k) => {
    const mine = spines.filter(p => p.kind !== 'stubby' && Math.abs(Math.atan2(Math.sin(p.th - th), Math.cos(p.th - th))) < 0.7)
      .sort((a, b) => a.x - b.x);
    const chosen = [];
    if (k === 0) chosen.push(spines[0]);
    for (const p of mine) if (chosen.length < (k === 3 ? 1 : 3) && !chosen.includes(p) && chosen.every(c => Math.abs(c.x - p.x) > 2.2)) chosen.push(p);
    chosen.sort((a, b) => a.x - b.x);
    const rad = 2.5 + k * 0.1, off = [Math.sin(th), Math.cos(th)];
    const pts = [new THREE.Vector3(-11, SHAFT_Y(-11) + off[0] * rad, off[1] * rad)];
    chosen.forEach(sp => {
      const h = headOf(sp), b = h.c.clone().addScaledVector(sp.dir, h.r + 0.3);
      boutons.push({ p: b, k });
      pts.push(new THREE.Vector3(b.x - 1.2, b.y + (b.y - SHAFT_Y(b.x)) * 0.05 + rng.range(-0.1, 0.1), b.z));
      pts.push(b.clone());
      pts.push(new THREE.Vector3(b.x + 1.2, b.y + rng.range(-0.1, 0.1), b.z));
    });
    pts.push(new THREE.Vector3(11, SHAFT_Y(11) + off[0] * rad, off[1] * rad));
    axonGeos.push(tubeGeometry(smoothPoints(pts, 90), 0.065, 8, true));
  });
  const axons = new THREE.Mesh(mergeGeos(axonGeos), mat(0xb8a0dc));
  root.add(axons);
  const bset = new InstSet(new THREE.SphereGeometry(1, 20, 14), mat(0xc9b2ea), boutons.length, 30);
  boutons.forEach((b, i) => bset.set(i, b.p.x, b.p.y, b.p.z, 0.46, 0.34, 0.34, 0, 0, 0));
  bset.flush(); root.add(bset.mesh);

  parts.push(
    { id: 'dendrite', name: 'Dendrite', text: 'A stretch of dendrite about 1 µm thick, the branch of the neuron that receives signals. Microtubules run inside along its length. The roughly 30 dendritic spines drawn here (each a tiny bump where one synapse sits; nothing to do with the spinal column) are a typical stretch; real dendrites carry about one or two dendritic spines per micrometre.', objects: [shaft], sources: [{ cite: 'Bourne & Harris, Annual Review of Neuroscience, 2008' }] },
    { id: 'mushroom', name: 'Mushroom dendritic spines', text: 'Mushroom dendritic spines have a large head on a thin neck. They are the most stable dendritic spines, usually carry the strongest synapses and hold the most receptors. The one pointing straight up has a marker: zoom into its synapse.', objects: [sets.mushroom.mesh], sources: [{ cite: 'Bourne & Harris, Annual Review of Neuroscience, 2008' }] },
    { id: 'thin', name: 'Thin dendritic spines', text: 'Thin dendritic spines have a small head on a long thin neck. They are the more changeable ones and are often called "learning dendritic spines", because they can grow into mushroom dendritic spines when strengthened. The three-way classification is a simplification.', objects: [sets.thin.mesh], sources: [{ cite: 'Bourne & Harris, Annual Review of Neuroscience, 2008' }] },
    { id: 'stubby', name: 'Stubby dendritic spines', text: 'Stubby dendritic spines are short and wide, with no clear neck. They are most common in young animals and their role is less clear.', objects: [sets.stubby.mesh] },
    { id: 'axon', name: 'Passing axons', body: 'axon', text: 'Axons from other neurons pass along the dendrite. Where an axon swells into a bouton and touches a dendritic spine head, there is a synapse.', objects: [axons] },
    { id: 'bouton', name: 'Axonal boutons', body: 'synapse', text: 'Presynaptic boutons (the sending neuron\'s terminals) are swellings on an axon, packed with vesicles of neurotransmitter. Each one here touches a dendritic spine head to form a synapse.', objects: [bset.mesh] },
  );
  return { root, parts, update() {}, setLayer() {} };
}

register({
  id: 'dendrite', name: 'Dendrite', parent: 'neuron',
  text: 'About 10 micrometres of dendrite with about 30 dendritic spines of three kinds (a dendritic spine is a tiny bump on a dendrite where one synapse sits; nothing to do with the spinal column). Axons pass by and touch dendritic spine heads at synapses. Zoom into the marker on the mushroom dendritic spine that points straight up.',
  what: 'about 10 µm of dendrite (the thick lilac shaft) covered in tiny bumps called dendritic spines, where signals arrive (nothing to do with the spinal column). Thin axons (blue-purple) from other neurons pass along it and touch dendritic spine heads at synapses.',
  legend: { title: 'Colours', items: [['#d495c4', 'dendrite shaft'], ['#e3a2cf', 'dendritic spines'], ['#b8a0dc', 'passing axons'], ['#c9b2ea', 'presynaptic boutons (axon terminals)']] },
  labels: [
    { part: 'dendrite', text: 'dendrite shaft', side: -1, up: 1 }, { part: 'mushroom', text: 'dendritic spine (mushroom type)', side: 1, up: -1 },
    { part: 'axon', text: 'axon from another neuron', side: -1, up: -1 }, { part: 'bouton', text: 'presynaptic bouton (sending neuron\'s\nterminal): touches a dendritic spine', side: 1, up: 1 },
  ],
  span: VIEWS.dendrite.span,
  camera: { ...VIEWS.dendrite.camera, minDist: 1.2, maxDist: 34 },
  nav: {
    // built extent from shaft axis (-10..10 µm), passing axons (-11..11 µm, rad 2.5..2.8) and spines (~22 x 5.4 x 5.6 µm), +z extended to 1.7x zoom-out
    bounds: { min: [-12.7, -3.2, -3.3], max: [12.7, 3.2, 28] },
  },
  anchor: anchorFor('neuron', 'dendrite', OBLIQUE_ANCHOR),
  fitWidth: 16,
  build,
});
