// Level 2: a transverse (coronal) slice of the hippocampus, a few millimetres thick.
// The dentate gyrus and the cornu ammonis (CA3, CA2, CA1) interlock like two C shapes;
// the subiculum leads out. 1 unit is about 1.3 mm.
// Layers of CA1, from the white matter inwards: stratum oriens, stratum pyramidale (a dense
// band of cell bodies), stratum radiatum, stratum lacunosum-moleculare.
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { smoothPoints } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { VIEWS, anchorFor } from './layout.js';

const DEPTH = 0.4;

// centre line of the pyramidal layer: subiculum -> CA1 -> CA2 -> CA3 -> the hook into the hilus
const CA_PTS = [[-4.3, -1.7], [-4.6, -0.3], [-4.15, 1.3], [-2.95, 2.4], [-1.2, 2.95], [0.6, 3.05], [2.2, 2.8], [3.4, 1.95], [3.95, 0.85], [3.75, -0.1], [3.0, -0.5], [2.0, -0.45], [1.1, -0.2]];
// centre line of the granule cell layer of the dentate gyrus (a C open to the right)
const DG_PTS = [[2.7, 0.85], [1.3, 1.0], [-0.5, 0.8], [-1.6, 0.1], [-1.65, -0.6], [-0.8, -1.25], [0.8, -1.5], [2.4, -1.2]];
// field boundaries as fractions of the length of the path
const F = { sub: [0, 0.12], ca1: [0.12, 0.5], ca2: [0.5, 0.59], ca3: [0.59, 1.0] };
const STRATA_END = 0.84;   // layers are drawn up to here; the hook has no strata

// frames along a centre line: position, right-hand normal (towards the inner side)
function frames(pts, n = 220) {
  const P = smoothPoints(pts.map(([x, y]) => [x, y, 0]), n);
  const out = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    return { x: p.x, y: p.y, nx: ty / l, ny: -tx / l };
  });
  return out;
}
const CA = frames(CA_PTS), DG = frames(DG_PTS);
const at = (fr, u, off) => {
  const i = Math.min(fr.length - 1, Math.max(0, Math.round(u * (fr.length - 1)))), f = fr[i];
  return [f.x + f.nx * off, f.y + f.ny * off];
};

// a strip between two offsets of a centre line, between two fractions, extruded in z
function strip(fr, u0, u1, a, b, depth = DEPTH, bevel = 0.03) {
  const i0 = Math.round(u0 * (fr.length - 1)), i1 = Math.round(u1 * (fr.length - 1));
  const pts = [];
  for (let i = i0; i <= i1; i++) pts.push(new THREE.Vector2(fr[i].x + fr[i].nx * a, fr[i].y + fr[i].ny * a));
  for (let i = i1; i >= i0; i--) pts.push(new THREE.Vector2(fr[i].x + fr[i].nx * b, fr[i].y + fr[i].ny * b));
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

export const CA1_ANCHOR = [...at(CA, 0.3, 0.55), 0];

function build(ctx) {
  const { rng } = ctx;
  const root = new THREE.Group();
  const parts = [];
  const mesh = (geo, color, o = {}) => { const m = new THREE.Mesh(geo, phys(color, { r: 0.6, cc: 0.2, sh: 0.15, ...o })); root.add(m); return m; };

  // layers of CA1 to CA3 (inner side positive)
  const layerSpec = [
    ['so', 'Stratum oriens', [-0.55, -0.14], 0xd8cbe6, 'Stratum oriens is the layer next to the white matter (the alveus). It holds the basal dendrites of the pyramidal neurons and some interneurons.'],
    ['sr', 'Stratum radiatum', [0.14, 0.95], 0xf1e4b8, 'Stratum radiatum is the thick layer where the apical dendrites of pyramidal cells receive input from CA3 (the Schaffer collaterals). Zooming in here reaches those dendrites and their dendritic spines (tiny bumps on a dendrite where one synapse sits; nothing to do with the spinal column).'],
    ['slm', 'Stratum lacunosum-moleculare', [0.95, 1.4], 0xe3d4ec, 'Stratum lacunosum-moleculare is the innermost layer, where the tips of the apical dendrites receive input from the entorhinal cortex.'],
  ];
  const so = {};
  for (const [id, name, [a, b], color, text] of layerSpec) {
    const m = mesh(strip(CA, F.ca1[0], STRATA_END, a, b), color);
    so[id] = m;
    parts.push({ id, name, text, objects: [m] });
  }

  // pyramidal layer, coloured by field
  const fields = [
    ['subiculum', 'Subiculum', F.sub, 0xf0c987, 'The subiculum is the main output of the hippocampus, sending signals back to the entorhinal cortex and on to other brain regions.', [-0.3, 0.5]],
    ['ca1', 'CA1', F.ca1, 0xe89a9a, 'CA1 pyramidal neurons receive input from CA3 and from the entorhinal cortex, and send it on to the subiculum. CA1 is especially sensitive to a lack of oxygen and is affected early in Alzheimer\'s disease. This is where the next level zooms in.', [-0.14, 0.14]],
    ['ca2', 'CA2', F.ca2, 0xe8b28a, 'CA2 is a small strip between CA3 and CA1. Its role is less well understood; recent work suggests it matters for social memory.', [-0.14, 0.14]],
    ['ca3', 'CA3', F.ca3, 0xd98fb5, 'CA3 receives from the dentate gyrus through mossy fibres and from itself through many recurrent connections, which is thought to help recall whole memories from fragments.', [-0.14, 0.14]],
  ];
  for (const [id, name, [u0, u1], color, text, [a, b]] of fields) {
    const m = mesh(strip(CA, u0, u1, a, b), color);
    parts.push({ id, name, text, objects: [m], body: id === 'ca1' ? 'hippocampus' : undefined });
  }

  // dense band of pyramidal cell bodies
  const nPyr = 760;
  const pyr = new InstSet(new THREE.SphereGeometry(0.075, 10, 8), phys(0xffffff, { r: 0.5, cc: 0.3, sh: 0 }), nPyr, 20);
  for (let i = 0; i < nPyr; i++) {
    const u = rng.next(), off = rng.gaussian(0, 0.065), z = rng.chance(0.8) ? DEPTH / 2 - 0.02 + rng.range(-0.03, 0.03) : -DEPTH / 2 + 0.02;
    const sub = u < F.sub[1];
    const [x, y] = at(CA, u, off + (sub ? 0.12 : 0));
    pyr.set(i, x, y, z, rng.range(0.8, 1.15), rng.range(0.9, 1.25), rng.range(0.8, 1.1), rng.next() * 3, rng.next() * 3, 0);
    pyr.color(i, sub ? 0x7a4a5a : 0x6a3a68);
  }
  pyr.flush(); root.add(pyr.mesh);
  parts.push({ id: 'sp', name: 'Stratum pyramidale', text: 'Stratum pyramidale is a dense band of pyramidal cell bodies, the neurons that carry the signal onward. Cell bodies are drawn larger than true scale so that the band is visible.', objects: [pyr.mesh] });

  // dentate gyrus: molecular layer outside, granule cell layer, polymorphic layer (hilus) inside
  const ml = mesh(strip(DG, 0, 1, 0.12, 0.62), 0xcfe3d6);
  const gr = mesh(strip(DG, 0, 1, -0.14, 0.14, DEPTH, 0.03), 0x4f8f78);
  const nGr = 620;
  const grc = new InstSet(new THREE.SphereGeometry(0.058, 10, 8), phys(0x2f6b58, { r: 0.5, cc: 0.3, sh: 0 }), nGr, 20);
  for (let i = 0; i < nGr; i++) {
    const u = rng.next(), off = rng.gaussian(0, 0.06), z = rng.chance(0.8) ? DEPTH / 2 - 0.02 + rng.range(-0.03, 0.03) : -DEPTH / 2 + 0.02;
    const [x, y] = at(DG, u, off);
    grc.set(i, x, y, z, 1, rng.range(0.9, 1.2), 1, rng.next() * 3, rng.next() * 3, 0);
  }
  grc.flush(); root.add(grc.mesh);
  parts.push({ id: 'dentate', sources: [{ cite: 'Amaral & Witter, Neuroscience, 1989' }], name: 'Dentate gyrus', text: 'The dentate gyrus is the entry gate to the hippocampus. Its tightly packed granule cells (green) receive input from the entorhinal cortex. It is one of the few places that may add new neurons in adults; how much it does in humans is debated.', objects: [ml, gr, grc.mesh] });
  const hilus = mesh(strip(DG, 0.12, 0.88, -0.8, -0.14, DEPTH * 0.7, 0.02), 0xe6f0e8);
  parts.push({ id: 'hilus', name: 'Hilus', text: 'The hilus (polymorphic layer) is the inside of the dentate gyrus. Mossy cells and interneurons live here, and mossy fibres leave through it towards CA3.', objects: [hilus] });

  // the tissue the slice sits in: a soft rounded backdrop
  const bg = new THREE.Shape();
  bg.moveTo(-5.3, -2.6); bg.lineTo(5.0, -2.6); bg.quadraticCurveTo(5.6, -2.6, 5.6, -2.0); bg.lineTo(5.6, 3.4); bg.quadraticCurveTo(5.6, 4.3, 4.7, 4.3);
  bg.lineTo(-4.4, 4.3); bg.quadraticCurveTo(-5.6, 4.3, -5.6, 3.1); bg.lineTo(-5.6, -2.3); bg.quadraticCurveTo(-5.6, -2.6, -5.3, -2.6);
  const bgG = new THREE.ExtrudeGeometry(bg, { depth: 0.1, bevelEnabled: false, curveSegments: 8 }); bgG.translate(0, 0, -DEPTH / 2 - 0.2);
  const bgm = new THREE.Mesh(bgG, phys(0xdcd3c7, { r: 0.9, cc: 0, sh: 0 })); root.add(bgm);
  parts.push({ id: 'tissue', name: 'Surrounding tissue', text: 'The rest of the brain tissue around the hippocampus (white matter and the temporal lobe cortex), left plain here.', objects: [bgm] });

  return { root, parts, update() {}, setLayer() {} };
}

register({
  id: 'hippocampus', name: 'Hippocampus', body: 'hippocampus', parent: 'brain',
  text: 'A cross-section (transverse slice) of the hippocampus, a few millimetres thick. The dentate gyrus (green) and the cornu ammonis (CA3, CA2, CA1) interlock like two C shapes, and the subiculum leads out. Signals run in a loop: entorhinal cortex, dentate gyrus, CA3, CA1, subiculum. Zoom into the marker in CA1 to see its neurons.',
  what: 'a thin slice cut across the hippocampus, a few millimetres thick. Two interlocking C shapes (the dentate gyrus, green, and the CA fields, pink and orange) form a loop that signals run around. The pyramidal cell bodies are the dark dots.',
  legend: { title: 'Colours', items: [['#4f8f78', 'dentate gyrus (granule cells)'], ['#d98fb5', 'CA3'], ['#e8b28a', 'CA2'], ['#e89a9a', 'CA1'], ['#f0c987', 'subiculum'], ['#6a3a68', 'pyramidal cell bodies']] },
  labels: [
    { text: 'dentate gyrus: the entry gate', at: [...at(DG, 0.3, 0), 0.3], side: 1, up: 1 }, { text: 'CA3', at: [...at(CA, 0.8, 0), 0.3], side: 1, up: -1 },
    { text: 'CA1 (zoom in here)', at: [...at(CA, 0.3, 0), 0.3], side: -1, up: -1 }, { text: 'subiculum: the output', at: [...at(CA, 0.05, 0), 0.3], side: -1, up: 1 },
  ],
  span: VIEWS.hippocampus.span,
  camera: { pos: [1.2, 1.1, 14], target: [0, 0.4, 0], minDist: 1.2, maxDist: 30 },
  anchor: anchorFor('brain', 'hippocampus', [1.3, -1.9, 1.15]),
  fitWidth: 12.5,
  build,
});
