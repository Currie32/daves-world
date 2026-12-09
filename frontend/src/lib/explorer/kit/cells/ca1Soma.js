// The spec of the CA1 pyramidal neuron's cell body, as "Inside a neuron" (places/neuronCell.js) draws it: every constant and literal that
// the cell inventory (docs/CELL-INVENTORY.md) lists under "What a cell spec needs", moved here without changing a value. The place reads
// them as SPEC.<path>; the layout and its random draws are as before (the snapshot test places/neuronCell.snapshot.test.js proves it).
// The branches and the nucleus's shape are not copied: they come from the cell's own generator (kit/pyramidal.js) and kit/nucleus.js.
import { ca1, SOMA } from '../pyramidal.js';
import { somaSd } from '../neuronMesh.js';
import { GAP, NUCLEOLUS } from '../nucleus.js';

const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const CA1_SOMA = {
  id: 'ca1Soma',
  name: 'CA1 pyramidal neuron, cell body',
  shape: {
    sd: somaSd(ca1()),
    branches: () => ca1().branches,
    // what lives in each kind of branch: [microtubules, neurofilaments], mitochondria, smooth-ER tubes, and where along it (um) mitochondria may sit
    branchContent: {
      apical: { mt: [30, 22], mito: 9, ser: 3, sM: [14, 45] },
      oblique: { mt: [6, 4], mito: 1, ser: 2, sM: [5, 45] },
      basal: { mt: [12, 7], mito: 3, ser: 3, sM: [5, 40] },
      fork: { mt: [5, 3], mito: 0, ser: 0, sM: [3, 20] },
      axon: { mt: [10, 8], mito: 4, ser: 3, sM: [5, 40] },
    },
    cutZ: 0,
    // organelles, the cut line and the inner lining are limited to this box around the cell body (um)
    near: { x: 50, y: 75, z: 30 },
    // where the body's organelles are tried (um): mitochondria and vesicles in x, y; the crowd and grain in a wider box
    body: { x: [-7.5, 7.5], y: [-8.5, 9] },
  },
  nucleus: {
    centre: SOMA.nucleus.c, radii: SOMA.nucleus.r, gap: GAP, nucleolus: NUCLEOLUS,
    sources: ['alberts-2014', 'palay-1955'],
  },
  organelles: {
    roughER: {
      stacks: 9, tries: 700, sheets: [3, 5], gap: 0.2, radius: [0.95, 1.35],
      later: { ribosomeDensity: 40, ribosomeMax: 6500 },   // per um2 of sheet face on the sheets of kit/nissl.js, and the most added
      sources: ['palay-1955', 'alberts-2014', 'friedman-voeltz-2011'],
    },
    mitochondria: {
      cluster: { count: 6, centre: [-3.8, -5.4, -0.8], tries: 3000 }, body: { count: 26, tries: 9000 },
      length: [1.0, 2.0], width: [0.4, 0.6],
      sources: ['attwell-2001', 'alberts-2014', 'palade-1952', 'perkins-1997'],
    },
    lysosomes: {
      body: { count: 9, tries: 3000 }, radius: [0.18, 0.27],
      branchRadius: 0.2, branchAt: { apical: [18, 31], oblique: [10], basal: [14] },   // distances along the branch (um)
      sources: ['ferguson-2018', 'alberts-2014'],
    },
    vesicles: {
      golgiAttempts: 44, golgiRadius: [0.028, 0.045], free: 70, freeTries: 4000, freeRadius: [0.025, 0.045],
      sources: ['alberts-2014', 'hanus-2008'],
    },
    smoothER: { walks: 20, tries: 400, steps: [8, 18], sources: ['berridge-2002', 'alberts-2014'] },
    filaments: { arcs: 14, sources: ['kapitein-2015', 'baas-1988', 'yuan-2017'] },
    cargo: { count: 56, onApical: 30, sources: ['hirokawa-2010', 'vale-1985'] },
    crowd: { ribosomes: 5000, grain: 42000, sources: ['alberts-2014', 'fulton-1982', 'ellis-2001', 'milo-2013'] },
    golgi: {
      c: [0.6, 7.3, -1.1], axis: nrm([0.15, 1, 0.06]), radii: [1.05, 1.15, 1.1, 1.0, 0.82], step: 0.085, bend: 0.38,
      sources: ['farquhar-1998', 'hanus-2008'],
    },
  },
  clearances: {
    stackWall: 0.55, stackNucleus: 0.4, stackApart: 2.6, stackGolgi: 3.2,
    mitoWall: 0.5, mitoNucleus: 0.55,
    nissl: { cargoMt: 0.2, other: 0.12 },       // gap to microtubules that carry cargo, and to every other filament and tube
    crowd: { cargoMt: 0.17, other: 0.05 },
    transportKeepOut: 0.45,                      // round the piece of microtubule the transport place continues
  },
  // in draw order: the layout first, then everything appended to it, then the build
  streams: [
    { key: 'layout', name: 'neuronCell-layout' },
    { key: 'er2', name: 'neuronCell-er2' },
    { key: 'crowd', name: 'neuronCell-crowd' },
    { key: 'build', name: 'neuronCell-build' },
    { key: 'build2', name: 'neuronCell-build2' },
    { key: 'golgi', name: 'neuronCell-golgi' },
    { key: 'grain', name: 'neuronCell-grain' },
    { key: 'surface', name: 'neuronCell-surface' },   // the noise of the nucleus, lysosomes and nucleolus
  ],
};
