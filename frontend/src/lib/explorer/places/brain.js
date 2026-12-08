// Level 1: a stylised left hemisphere, seen from the left (front of the brain on the left of
// the screen). Everything is generated from code: a deformed sphere with ridged-noise folds,
// explicit lateral and central sulci, a cerebellum with folia and a brainstem. The hippocampus
// shows through the translucent temporal lobe. 1 unit is about 1.25 cm.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { makeNoise3 } from '../kit/noise.js';
import { tubeGeometry, smoothPoints } from '../kit/tube.js';
import { VIEWS } from './layout.js';

const C0 = [0, 0.1, 0], A = 6.0, B = 3.45, Cz = 3.0;
const U_T = new THREE.Vector3(-0.3, -0.85, 0.45).normalize();

// polylines in the lateral (x, y) plane
const LATERAL = [[-3.0, -0.9], [-1.6, -0.95], [0.1, -0.55], [1.7, 0.1], [3.0, 1.0], [3.8, 1.7]];
const CENTRAL = [[0.65, 3.35], [0.25, 2.5], [-0.35, 1.5], [-0.95, 0.55]];
const OCCIP = [[3.5, 3.2], [3.9, 1.0], [4.0, -1.6]];

function distToPoly(x, y, poly) {
  let best = 1e9;
  for (let i = 0; i < poly.length - 1; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[i + 1];
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
    best = Math.min(best, Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)));
  }
  return best;
}
// y of a polyline at x (clamped at the ends), for polylines that run along x
function polyY(poly, x) {
  if (x <= poly[0][0]) return poly[0][1];
  for (let i = 0; i < poly.length - 1; i++) {
    if (x <= poly[i + 1][0]) { const u = (x - poly[i][0]) / (poly[i + 1][0] - poly[i][0]); return poly[i][1] + u * (poly[i + 1][1] - poly[i][1]); }
  }
  return poly[poly.length - 1][1];
}
// x of a polyline at y (for lines that run mostly along y; poly is listed from high y to low y)
function polyX(poly, y) {
  if (y >= poly[0][1]) return poly[0][0] + (poly[0][1] - y) * 0.15;
  for (let i = 0; i < poly.length - 1; i++) {
    if (y >= poly[i + 1][1]) { const u = (poly[i][1] - y) / (poly[i][1] - poly[i + 1][1]); return poly[i][0] + u * (poly[i + 1][0] - poly[i][0]); }
  }
  const n = poly.length; return poly[n - 1][0] + (poly[n - 1][1] - y) * 0.25;
}

export function lobeAt(x, y) {
  if (y < polyY(LATERAL, x) && x < 4.1 && x > -3.9) return 'temporal';
  if (x > polyX(OCCIP, y)) return 'occipital';
  if (x < polyX(CENTRAL, y)) return 'frontal';
  return 'parietal';
}

const LOBE_COLOR = { frontal: 0xeab3a0, parietal: 0xe6cb96, temporal: 0x6fa9d0, occipital: 0xb9cfa2 };

function build() {
  const noise = makeNoise3(11);
  const root = new THREE.Group();
  const parts = [];

  // radius of the smooth hemisphere in direction d (no folds)
  const baseRadius = (dx, dy, dz) => {
    const az = Math.abs(dz);
    let R = 1 / Math.sqrt((dx / A) ** 2 + (dy / B) ** 2 + (az / Cz) ** 2);
    const ang = Math.acos(Math.max(-1, Math.min(1, dx * U_T.x + dy * U_T.y + dz * U_T.z)));
    R *= 1 + 0.34 * Math.exp(-((ang / 0.58) ** 2));
    // the frontal pole is blunt, the occipital pole tapers a little
    R *= 1 - 0.05 * Math.max(0, dx) ** 2 / 4;
    return R;
  };

  // ---- cortex ----
  let g = new THREE.IcosahedronGeometry(1, 52);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const P = g.attributes.position, n = P.count;
  const colorShade = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let dx = P.getX(i), dy = P.getY(i), dz = P.getZ(i);
    const R = baseRadius(dx, dy, dz);
    let x = C0[0] + dx * R, y = C0[1] + dy * R, z = C0[2] + dz * R;
    // folds: narrow valleys (sulci) between broad ridges (gyri)
    const r1 = noise.ridged(x * 0.62 + 3, y * 0.62, z * 0.62, 2), r2 = noise.ridged(x * 1.5, y * 1.5 + 5, z * 1.5, 2);
    let depth = 0.34 * Math.pow(r1, 2.4) + 0.09 * Math.pow(r2, 2);
    // the explicit grooves
    const lat = Math.max(0, Math.min(1, (z + 1) / 2));
    depth += 0.7 * Math.exp(-((distToPoly(x, y, LATERAL) / 0.2) ** 2)) * lat;
    depth += 0.42 * Math.exp(-((distToPoly(x, y, CENTRAL) / 0.14) ** 2)) * lat;
    const k = (R - depth) / R;
    x = C0[0] + dx * R * k; y = C0[1] + dy * R * k; z = C0[2] + dz * R * k;
    // flat medial face
    if (z < 0.02) { z = 0; }
    P.setXYZ(i, x, y, z);
    colorShade[i] = 1 - Math.min(1, depth * 1.7) * 0.34;
  }
  g.computeVertexNormals();
  // medial face normals point -z
  const N = g.attributes.normal;
  for (let i = 0; i < n; i++) if (P.getZ(i) === 0) N.setXYZ(i, 0, 0, -1);

  // split the triangles into the four lobes
  const idx = g.index.array;
  const buckets = { frontal: [], parietal: [], temporal: [], occipital: [] };
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f], b = idx[f + 1], c = idx[f + 2];
    const cx = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, cy = (P.getY(a) + P.getY(b) + P.getY(c)) / 3;
    buckets[lobeAt(cx, cy)].push(a, b, c);
  }
  const lobeMeshes = {};
  for (const [name, tri] of Object.entries(buckets)) {
    const pos = new Float32Array(tri.length * 3), nor = new Float32Array(tri.length * 3), col = new Float32Array(tri.length * 3);
    const base = new THREE.Color(LOBE_COLOR[name]);
    tri.forEach((vi, k) => {
      pos[k * 3] = P.getX(vi); pos[k * 3 + 1] = P.getY(vi); pos[k * 3 + 2] = P.getZ(vi);
      nor[k * 3] = N.getX(vi); nor[k * 3 + 1] = N.getY(vi); nor[k * 3 + 2] = N.getZ(vi);
      const s = colorShade[vi];
      col[k * 3] = base.r * s; col[k * 3 + 1] = base.g * s; col[k * 3 + 2] = base.b * s;
    });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    lg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    lg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const translucent = name === 'temporal';
    const mat = phys(0xffffff, { r: 0.62, cc: 0.15, sh: 0.2, op: translucent ? 0.36 : 1, side: THREE.FrontSide });
    mat.vertexColors = true;
    const m = new THREE.Mesh(lg, mat);
    if (translucent) m.renderOrder = 2;
    root.add(m);
    lobeMeshes[name] = m;
  }
  g.dispose();

  // ---- the explicit sulci as thin dark lines lying in the grooves ----
  const surfaceZ = (x, y) => {
    let lo = 0, hi = 6;
    for (let i = 0; i < 28; i++) {
      const z = (lo + hi) / 2, dx = x - C0[0], dy = y - C0[1], dz = z - C0[2], l = Math.hypot(dx, dy, dz);
      if (l < baseRadius(dx / l, dy / l, dz / l)) lo = z; else hi = z;
    }
    return lo;
  };
  const groove = (poly, rad, color) => {
    const pts = smoothPoints(poly.map(([x, y]) => [x, y, surfaceZ(x, y) - 0.2]), 40);
    const m = new THREE.Mesh(tubeGeometry(pts, rad, 6, true), phys(color, { r: 0.6, cc: 0, sh: 0 }));
    root.add(m); return m;
  };
  const latLine = groove(LATERAL, 0.05, 0x6a4a44), cenLine = groove(CENTRAL, 0.045, 0x6a4a44);

  // ---- cerebellum: an ellipsoid with fine horizontal folia ----
  const cg = new THREE.SphereGeometry(1, 96, 64);
  {
    const p = cg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const ridge = 0.045 * Math.sin(y * 17 + noise(x * 2, 0, z * 2) * 2.2) + 0.02 * Math.sin(y * 41 + x * 3);
      const r = 1 + ridge;
      p.setXYZ(i, x * r * 2.15, y * r * 1.1, Math.max(z * r * 1.7, 0) + 0);
    }
    cg.computeVertexNormals();
  }
  const cere = new THREE.Mesh(cg, phys(0xcfa9c0, { r: 0.65, cc: 0.1, sh: 0.2, side: THREE.DoubleSide }));
  cere.position.set(4.35, -2.75, 0.0);
  root.add(cere);

  // ---- brainstem: midbrain, pons (the bulge) and medulla ----
  const stemPts = smoothPoints([[1.3, -1.7, 0.55], [1.5, -2.7, 0.55], [1.85, -3.7, 0.5], [2.2, -4.7, 0.45], [2.4, -5.5, 0.4]], 40);
  const stem = new THREE.Mesh(
    tubeGeometry(stemPts, u => 0.5 + 0.28 * Math.exp(-(((u - 0.38) / 0.18) ** 2)) - 0.2 * u, 20, true),
    phys(0xd9c3a6, { r: 0.6, cc: 0.1, sh: 0.2 }));
  root.add(stem);

  // ---- hippocampus: a curved structure in the medial temporal lobe ----
  const hipPts = smoothPoints([[-1.7, -1.55, 1.15], [-0.5, -2.0, 1.2], [0.9, -1.95, 1.15], [2.2, -1.45, 1.05], [3.1, -0.55, 0.9], [3.35, 0.7, 0.75], [3.0, 1.75, 0.6]], 60);
  const hipo = new THREE.Mesh(
    tubeGeometry(hipPts, u => 0.36 - 0.14 * u + 0.05 * Math.sin(u * 20), 22, true),
    phys(0xd9482a, { r: 0.45, cc: 0.3, sh: 0, em: 0x7a2208, ei: 0.5 }));
  root.add(hipo);

  // ---- entorhinal cortex: a patch on the medial surface of the anterior temporal lobe ----
  const ento = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), phys(0x2f9c8c, { r: 0.45, cc: 0.4, sh: 0, em: 0x0a3b34, ei: 0.25 }));
  ento.scale.set(0.55, 0.3, 0.4);
  ento.position.set(-1.9, -2.55, 1.0);
  root.add(ento);

  const T = {
    brain: 'The human brain weighs about 1.3 kg. This is a stylised left hemisphere seen from the left, with the front on the left. The folds are generated by our code, not scanned from a person. Zoom into the gold marker to reach the hippocampus.',
  };
  parts.push(
    { id: 'frontal', name: 'Frontal lobe', body: 'neocortex', text: 'The frontal lobe handles planning, decisions, movement and, usually on the left side, speech production. It is the largest lobe.', objects: [lobeMeshes.frontal] },
    { id: 'parietal', name: 'Parietal lobe', body: 'neocortex', text: 'The parietal lobe processes touch and the position of the body, and builds our sense of space. It sits behind the central sulcus.', objects: [lobeMeshes.parietal] },
    { id: 'temporal', name: 'Temporal lobe', body: 'neocortex', text: 'The temporal lobe handles hearing, understanding language and memory. The hippocampus and the entorhinal cortex lie in its inner (medial) part, shown here through the translucent surface.', objects: [lobeMeshes.temporal] },
    { id: 'occipital', name: 'Occipital lobe', body: 'neocortex', text: 'The occipital lobe holds the visual cortex, at the back of the brain.', objects: [lobeMeshes.occipital] },
    { id: 'cerebellum', name: 'Cerebellum', text: 'The cerebellum coordinates movement and balance. It holds roughly four fifths of all the neurons in the brain, packed into fine folds (folia).', objects: [cere] },
    { id: 'brainstem', name: 'Brainstem', text: 'The brainstem (midbrain, pons and medulla) joins the brain to the spinal cord. It controls breathing, heart rate and alertness.', objects: [stem] },
    { id: 'hippocampus', name: 'Hippocampus', body: 'hippocampus', text: 'The hippocampus forms new memories. It is a curved structure about 5 cm long, deep in the medial temporal lobe, and one of the first regions affected in Alzheimer\'s disease. Zoom in.', objects: [hipo], sources: [{ cite: 'Amaral & Witter, Neuroscience, 1989', note: 'The three-dimensional organization of the hippocampal formation' }] },
    { id: 'entorhinal', name: 'Entorhinal cortex', body: 'entorhinal', text: 'The entorhinal cortex is the gateway between the cortex and the hippocampus. It is among the first places where Alzheimer\'s tau tangles appear. Its size and exact outline here are schematic.', objects: [ento], sources: [{ cite: 'Braak & Braak, Acta Neuropathologica, 1991', note: 'Neuropathological staging of Alzheimer-related changes' }] },
    { id: 'lateral-sulcus', name: 'Lateral sulcus', text: 'The lateral sulcus (Sylvian fissure) is the deep groove that separates the temporal lobe from the frontal and parietal lobes.', objects: [latLine] },
    { id: 'central-sulcus', name: 'Central sulcus', text: 'The central sulcus is the groove between the frontal lobe (movement, in front) and the parietal lobe (touch, behind).', objects: [cenLine] },
  );
  return { root, parts, update() {}, setLayer() {}, texts: T };
}

register({
  id: 'brain', name: 'Brain', body: 'brain',
  text: 'The human brain weighs about 1.3 kg. This is a stylised left hemisphere seen from the left, with the front on the left. The folds are generated by our code, not scanned from a person. Zoom into the gold marker to reach the hippocampus.',
  what: 'a stylised left hemisphere seen from the left, with the front of the brain on the left. Each coloured region is a lobe; the cerebellum and brainstem sit below. The hippocampus is deep inside the temporal lobe, shown through its translucent surface.',
  legend: { title: 'Colours', items: [['#eab3a0', 'frontal lobe'], ['#e6cb96', 'parietal lobe'], ['#6fa9d0', 'temporal lobe'], ['#b9cfa2', 'occipital lobe'], ['#cfa9c0', 'cerebellum'], ['#d9482a', 'hippocampus']] },
  labels: [
    { part: 'frontal', text: 'frontal lobe: planning, movement', side: -1, up: -1 }, { part: 'parietal', text: 'parietal lobe: touch, space', side: 1, up: -1 },
    { part: 'occipital', text: 'occipital lobe: vision', side: 1, up: -1 }, { part: 'temporal', text: 'temporal lobe: hearing, language\n(the hippocampus, red, lies inside it)', side: -1, up: 1 },
    { part: 'cerebellum', text: 'cerebellum: balance', side: 1, up: 1 }, { part: 'brainstem', text: 'brainstem', side: 1, up: 1 },
  ],
  span: VIEWS.brain.span,
  camera: { ...VIEWS.brain.camera, minDist: 3, maxDist: 34 },
  nav: {
    // built extent from C0, A, B, Cz, cerebellum and brainstem (~12.5 x 9.0 x 3.1 units = 15.6 x 11.3 x 3.9 cm); z >= 0 keeps camera in front of medial cut face, +z reaches 1.7x zoom-out
    bounds: { min: [-7.0, -6.5, 0], max: [8.0, 4.5, 31] },
  },
  fitWidth: 15,
  build,
});
