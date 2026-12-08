// Level 3: a patch of tissue about 300 micrometres across (1 unit is about 30 µm):
// four CA1 pyramidal neurons, two astrocytes and a capillary. The picture is rotated so the
// apical dendrites point up. Neurons are shortened to fit the view.
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { createRng } from '../rng.js';
import { growPyramidal, growAstrocyte, branchesGeometry, somaGeometry } from '../kit/neuron.js';
import { tubeGeometry } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { VIEWS, anchorFor } from './layout.js';
import { levelPoint } from '../levels/index.js';

const SOMA_Y = -3.6;
const XS = [-4.3, -1.5, 1.4, 4.2];

// grown once at import: the next level's anchor is the cell body of one of these neurons
const GROWN = (() => {
  const rng = createRng('neurons-grown');
  const cells = XS.map(x => growPyramidal(rng, new THREE.Vector3(x + rng.range(-0.3, 0.3), SOMA_Y + rng.range(-0.25, 0.25), rng.range(-0.8, 0.8)), { apicalLength: 8 + rng.range(-0.8, 1.2), obliques: 7 }));
  return { cells };
})();
// the middle of the second neuron's cell body: the "A whole neuron" level hangs here
export const NEURON_ANCHOR = [GROWN.cells[1].soma.x, GROWN.cells[1].soma.y, GROWN.cells[1].soma.z];

function build(ctx) {
  const { rng } = ctx;
  const root = new THREE.Group();
  const parts = [];
  const NEURON = 0xe0a3b8, DEND = 0xdb8fb0, OBL = 0xe9a7c3, BAS = 0xd48aac, AXON = 0xb8a0dc;
  const mat = (c, o) => phys(c, { r: 0.5, cc: 0.3, sh: 0.3, ...o });

  const all = GROWN.cells;
  const somas = all.map(c => {
    const m = new THREE.Mesh(somaGeometry(c.somaR), mat(NEURON));
    m.position.copy(c.soma);
    root.add(m);
    return m;
  });
  const apicalMesh = new THREE.Mesh(branchesGeometry(all.flatMap(c => c.apical), 8), mat(DEND));
  const oblMesh = new THREE.Mesh(branchesGeometry(all.flatMap(c => c.oblique), 6), mat(OBL));
  const basalMesh = new THREE.Mesh(branchesGeometry(all.flatMap(c => c.basal), 6), mat(BAS));
  const axonMesh = new THREE.Mesh(branchesGeometry(all.flatMap(c => c.axon), 6), mat(AXON));
  root.add(apicalMesh, oblMesh, basalMesh, axonMesh);

  // astrocytes
  const astros = [growAstrocyte(rng, new THREE.Vector3(-2.9, 0.3, -1.3)), growAstrocyte(rng, new THREE.Vector3(3.0, -0.9, -1.4), { somaR: 0.3, processes: 8 })];
  const ASTRO = 0x7fc4aa;
  const astroSoma = astros.map(a => { const m = new THREE.Mesh(new THREE.SphereGeometry(a.somaR, 24, 16), mat(ASTRO)); m.position.copy(a.soma); m.scale.set(1, 0.9, 0.85); root.add(m); return m; });
  const astroProc = new THREE.Mesh(branchesGeometry(astros.flatMap(a => a.branches), 6), mat(ASTRO));
  root.add(astroProc);

  // capillary with red blood cells
  const capPts = [[-8, -1.8, -2.3], [-4, -0.5, -2.5], [0, 1.2, -2.6], [4, 2.1, -2.4], [8, 2.5, -2.2]];
  const capCurve = new THREE.CatmullRomCurve3(capPts.map(p => new THREE.Vector3(...p)));
  const capGeo = tubeGeometry(capCurve.getPoints(80), 0.13, 14, false);
  const cap = new THREE.Mesh(capGeo, phys(0xf0a898, { op: 0.55, r: 0.35, cc: 0.6, sh: 0, side: THREE.DoubleSide }));
  root.add(cap);
  const nucG = new THREE.SphereGeometry(0.2, 14, 10);
  const nucs = new InstSet(nucG, phys(0xb88a9a, { r: 0.6, cc: 0.1, sh: 0 }), 2, 30);
  [0.28, 0.72].forEach((u, i) => { const p = capCurve.getPointAt(u); nucs.set(i, p.x, p.y + 0.12, p.z + 0.06, 1.5, 0.5, 0.8); });
  nucs.flush(); root.add(nucs.mesh);
  const NR = 7;
  // a red blood cell: a biconcave disc, about 7.5 um across and 2 um thick at the rim (1 unit = 30 um)
  const rbcProfile = [];
  for (let k = 0; k <= 12; k++) { const rho = k / 12, h = Math.sqrt(1 - rho * rho) * (0.4 + 2.2 * rho * rho) / 30; rbcProfile.push(new THREE.Vector2(rho * 3.75 / 30, h)); }
  for (let k = 11; k >= 0; k--) { const rho = k / 12, h = Math.sqrt(1 - rho * rho) * (0.4 + 2.2 * rho * rho) / 30; rbcProfile.push(new THREE.Vector2(rho * 3.75 / 30, -h)); }
  const rbc = new InstSet(new THREE.LatheGeometry(rbcProfile, 18), phys(0xc23b32, { r: 0.4, cc: 0.4, sh: 0 }), NR, 30);
  root.add(rbc.mesh);
  let flow = 0;
  const q = new THREE.Quaternion(), up = new THREE.Vector3(1, 0, 0);
  function placeRbc() {
    for (let i = 0; i < NR; i++) {
      const u = (((i / NR + flow) % 1) + 1) % 1, p = capCurve.getPointAt(0.02 + 0.96 * u), tg = capCurve.getTangentAt(0.02 + 0.96 * u);
      q.setFromUnitVectors(up, tg);
      const e = new THREE.Euler().setFromQuaternion(q);
      rbc.set(i, p.x, p.y, p.z, 1, 1, 1, e.x, e.y, e.z);
    }
    rbc.flush();
  }
  placeRbc();

  parts.push(
    { id: 'neuron', name: 'CA1 pyramidal neuron', body: 'neuron', text: 'A CA1 pyramidal neuron: a triangular cell body about 15 to 20 µm across, one long apical dendrite, several basal dendrites and a thin axon. One cell receives of the order of 30,000 synaptic inputs. Here the neurons are shortened so that they fit in view.', objects: somas },
    { id: 'apical', name: 'Apical dendrite', text: 'The apical dendrite climbs from the top of the cell body through stratum radiatum to a tuft in stratum lacunosum-moleculare. Dendrites receive signals and are covered in tiny dendritic spines (too small to draw at this scale).', objects: [apicalMesh] },
    { id: 'oblique', name: 'Oblique branches', text: 'Oblique branches leave the apical dendrite in stratum radiatum. They are studded with dendritic spines that receive input from CA3 neurons. Zoom into the whole neuron to see them.', objects: [oblMesh] },
    { id: 'basal', name: 'Basal dendrites', text: 'Basal dendrites spread from the base of the cell body into stratum oriens and receive input from neighbouring cells.', objects: [basalMesh] },
    { id: 'axon', name: 'Axon', body: 'axon', text: 'The axon is a thin cable that carries the neuron\'s output away from the cell body, here down towards the white matter and on to its targets. Only its start is drawn; the lower edge of the view cuts it off.', objects: [axonMesh] },
    { id: 'astrocyte', name: 'Astrocyte', body: 'astrocyte', text: 'Astrocytes are star-shaped support cells. Their fine processes wrap synapses and touch capillaries, linking neurons to the blood supply.', objects: [...astroSoma, astroProc] },
    { id: 'capillary', name: 'Capillary', body: 'bbb', text: 'A capillary, the smallest kind of blood vessel. It is about 6 µm wide, so red blood cells pass through nearly in single file. Its wall forms the blood-brain barrier.', objects: [cap, nucs.mesh] },
    { id: 'rbc', name: 'Red blood cells', text: 'Red blood cells carry oxygen to the neurons. Each is a biconcave disc about 7.5 µm across, drawn at life size, and they flow along the capillary.', objects: [rbc.mesh] },
  );
  const advance = dt => { flow = (flow + Math.max(0, dt || 0) * 0.03) % 1; placeRbc(); };
  // explore mode: the red blood cells keep flowing along the capillary
  return { root, parts, update(t, dt) { advance(dt); }, ambient(clock, dt) { advance(dt); }, setLayer() {} };
}

register({
  id: 'neurons', name: 'CA1 neurons', parent: 'hippocampus',
  text: 'About 300 micrometres of CA1 tissue: four pyramidal neurons, two astrocytes and a capillary. The picture is turned so the apical dendrites point up, and the neurons are shortened to fit. Zoom into the marker on a cell body to see one whole neuron.',
  what: 'about 300 µm of CA1 tissue: four pyramidal neurons (their cell bodies at the bottom, apical dendrites reaching up), two star-shaped astrocytes and a blood vessel. The thin axons (blue-purple) carry each neuron\'s output away.',
  legend: { title: 'Colours', items: [['#d495c4', 'neuron: cell body and dendrites'], ['#b8a0dc', 'axon'], ['#7fc4aa', 'astrocyte'], ['#f0a898', 'capillary (blood vessel)']] },
  labels: [
    { part: 'neuron', text: 'pyramidal neuron: cell body', side: 1, up: 1 }, { part: 'apical', text: 'apical dendrite (input)', side: -1, up: -1 },
    { part: 'axon', text: 'axon (output)', side: 1, up: 1 }, { part: 'astrocyte', text: 'astrocyte', side: -1, up: 1 }, { part: 'capillary', text: 'capillary', side: 1, up: -1 },
  ],
  span: VIEWS.neurons.span,
  camera: { ...VIEWS.neurons.camera, minDist: 1.5, maxDist: 44 },
  nav: {
    // built extent from XS, SOMA_Y, apicalLength and capPts (~16.1 x 20.3 x 6.4 units = 484 x 609 x 192 µm), +z extended to 1.7x zoom-out
    bounds: { min: [-9.5, -14.7, -4.0], max: [9.5, 8.8, 44] },
  },
  anchor: anchorFor('hippocampus', 'neurons', levelPoint('hippocampus', 'ca1Anchor')),
  fitWidth: 16,
  build,
});
