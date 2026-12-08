// Level 2 (the hippocampal formation, life size) as a level package: this file runs the generators once, in Node, and
// returns the scene as buffers (bake.js encodes them). The browser never runs this code; levels/hippocampus/runtime.js
// builds the three.js objects from the decoded package. 1 unit = 1.2 mm, so the organ is about 4.3 cm long.
//
// The solid is built from the transverse section: the section's outline is swept along the curved long axis
// (kit/hippoOrgan.js), with the digitations of the head, the toothed margin of the dentate gyrus and the white fimbria
// that leaves the tail as the fornix. One cut across the body (the plane z = 0) shows the section itself
// (kit/hippoSection.js): a picture painted by our own code, in two looks, a Nissl stain and natural tissue, with every
// cell body of the pyramidal, granule and cortical layers an instance on top. Thin fibre bundles show the loop
// entorhinal cortex -> dentate gyrus -> CA3 -> CA1 -> subiculum.
//
// Orientation: the cut face looks towards +z; medial is +x (a left hippocampus seen from behind); the head is at -z
// (front of the brain), the tail at +z, curling up. The child place (CA1 neurons) hangs at a point in CA1.
// The camera of a step cannot be turned by the engine, so step 1 turns the whole solid instead (about a vertical
// axis through that point, which therefore stays put) to show it from the side and above; steps 2 to 5 turn it back
// to face the camera, with the posterior half cut away.
//
// Names, texts, sources and standard ids of the parts are in src/knowledge/parts/hippocampus.json; this file only says
// which objects each part is (the bake joins the two).
import * as THREE from 'three';
import { tubeGeometry, smoothPoints, mergeGeos } from '../../kit/tube.js';
import { createRng } from '../../rng.js';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import {
  CA, DG, PH, FIELDS, STRATA_END, CA_LAYERS, DG_LAYERS, PH_DEPTH0, OUTLINE, FIMBRIA, srEnd, slmEnd, at,
  paintSection, makeCells, pathways,
} from '../../kit/hippoSection.js';
import { buildOrgan, buildFimbria } from '../../kit/hippoOrgan.js';
import { sourceRefs } from '../refs.js';

// where the child place (CA1 neurons) hangs: in stratum radiatum of CA1, on the cut face
export const CA1_ANCHOR = [...at(CA, 0.3, 0.55), 0];

const Z_FACE = 0, Z_CELL = 0.004, Z_OVER = 0.008, Z_FIBRE = 0.016;
const PAINT_W = 1100;

// ---------- helpers ----------
const V2 = ([x, y]) => new THREE.Vector2(x, y);
function shapeGeo(poly, z = 0, uvFrom = null) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(V2)), 1);
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) pa.setZ(i, z);
  if (uvFrom) { const uv = g.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, (pa.getX(i) - uvFrom.x0) / uvFrom.W, (uvFrom.y0 + uvFrom.H - pa.getY(i)) / uvFrom.H); }
  return g;
}
// a band of a centre line whose two edges may change along its length
function varBand(c, u0, u1, aFn, bFn, n = 140) {
  const lo = [], hi = [];
  for (let k = 0; k <= n; k++) { const u = u0 + (u1 - u0) * k / n; lo.push(at(c, u, aFn(u))); hi.push(at(c, u, bFn(u))); }
  return [...lo, ...hi.reverse()];
}
// the fissure: the narrow space between the two sheets, from the dentate molecular layer to the lacunosum-moleculare
function fissurePolygon() {
  const a = [], b = [];
  for (let k = 0; k <= 60; k++) { const u = 0.03 + 0.62 * k / 60; a.push(at(DG, u, DG_LAYERS.ml[1] - 0.02)); }
  for (let k = 0; k <= 60; k++) { const u = 0.55 - 0.45 * k / 60; b.push(at(CA, u, slmEnd(u) - 0.03)); }
  return [...a, ...b];
}
function ellipsePoly(f, g = 1, n = 48) {
  const out = [], c = Math.cos(f.rot), s = Math.sin(f.rot);
  for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, ex = Math.cos(t) * f.rx * g, ey = Math.sin(t) * f.ry * g; out.push([f.c[0] + ex * c - ey * s, f.c[1] + ex * s + ey * c]); }
  return out;
}

// ---------- cell sprites: a procedural picture of one stained cell body (a small texture; value = how dark) ----------
const SPR = 64;
function cellSprite(kind, seed) {
  const rng = createRng(seed), data = new Uint8Array(SPR * SPR * 4);
  const sd = (x, y) => {
    if (kind === 'pyr') {                 // a triangle with its apex up, rounded
      const px = Math.abs(x) * 0.95, py = (y + 0.62) / 1.5;   // 0 at the base, 1 at the apex
      return Math.max(px - (1 - py) * 0.78, -py, py - 1) - 0.0 + 0.0;
    }
    if (kind === 'glia') return Math.hypot(x, y) - 0.8;
    return Math.hypot(x * 0.92, y) - 0.86;
  };
  for (let j = 0; j < SPR; j++) for (let i = 0; i < SPR; i++) {
    const x = (i + 0.5) / SPR * 2 - 1, y = 1 - (j + 0.5) / SPR * 2;
    const d = sd(x, y), a = Math.min(1, Math.max(0, 0.5 - d * 6.5));
    let v = kind === 'glia' ? 0.62 + 0.25 * (1 - Math.hypot(x, y)) : kind === 'gran' ? 0.86 : kind === 'big' ? 0.72 : 0.62;
    const nx = x, ny = kind === 'pyr' ? y + 0.12 : y;
    const rn = Math.hypot(nx, ny);
    if (kind === 'pyr' || kind === 'big' || kind === 'cort') {
      const nucR = kind === 'big' ? 0.52 : 0.4;
      if (rn < nucR) v = 1.0 - 0.1 * (rn / nucR);                       // the nucleus: paler
      if (Math.hypot(nx - 0.07, ny + 0.03) < 0.1) v = 0.4;              // nucleolus
    } else if (kind === 'gran') {
      v = 0.8 + 0.1 * (0.5 - rn);
      for (const [cx, cy] of [[-0.3, 0.2], [0.25, 0.3], [0.1, -0.35], [-0.2, -0.3]]) if (Math.hypot(x - cx, y - cy) < 0.17) v = 0.56;   // clumped chromatin
    }
    v *= 1 + (rng.next() - 0.5) * 0.14;
    const o = (j * SPR + i) * 4, g = Math.round(255 * Math.min(1, Math.max(0, v)));
    data[o] = data[o + 1] = data[o + 2] = g; data[o + 3] = Math.round(255 * a);
  }
  return data;
}
// cell colours per look (the texture multiplies them: cytoplasm about 0.62, nucleus 1.0)
const CELL_TONE = {
  nissl: { pyr: 0x8a72cf, gran: 0x6c58b4, big: 0x9484d2, glia: 0x6f5fa6, cort: 0x8a74cc },
  natural: { pyr: 0xcdb0a6, gran: 0xc6a79d, big: 0xd0b6ad, glia: 0xc2a79d, cort: 0xcdb2a8 },
};
const CELL_KINDS = ['pyr', 'gran', 'big', 'glia', 'cort'];

// ---------- the timeline ----------
const DURATION = 30;
const spot = (at, dist) => ({ at, r: dist / 9.2 });   // framing radius for a camera distance (the engine frames about 9.2 radii away)
const WHOLE_SPOT = spot([-3.8, 6.0, -0.5], 49);
const sec = (u, d) => [...at(CA, u, d), Z_OVER];
const dgp = (u, d) => [...at(DG, u, d), Z_OVER];
const php = (u, d) => [...at(PH, u, d), Z_OVER];

// the steps' sources are not written here: they come from src/knowledge/steps/hippocampus.json (attachKnowledge adds the ids)
const timeline = {
  duration: DURATION,
  title: 'The hippocampus',
  steps: attachKnowledge('hippocampus', [
    { id: 'where', t0: 0, t1: 6, title: 'A seahorse of cortex in the temporal lobe',
      text: 'The hippocampus (Greek for seahorse) is a curved fold of cortex, about 4 to 4.5 cm long, in the inner part of each temporal lobe. It runs along the floor of the lateral ventricle (a fluid-filled chamber): a head with finger-like bumps (the digitations), a body, and a tail that curls up behind the thalamus. White fibres gather on its edge as the fimbria and leave as the fornix. The gold ring is where the next step cuts it.',
      highlight: ['head', 'body', 'tail', 'fimbria'], focusOn: [WHOLE_SPOT],
      labels: [
        { part: 'head', text: 'head, with finger-like bumps\n(digitations)', side: -1, up: -1 },
        { part: 'body', text: 'body', side: -1, up: 1 },
        { part: 'tail', text: 'tail, curling up', side: 1, up: -1 },
        { part: 'fimbria', text: 'fimbria, then the fornix:\nthe main output cable', side: 1, up: 1 },
      ] },
    { id: 'layers', t0: 6, t1: 12, title: 'Cut across: layers folded into two C shapes',
      text: 'Cut across the body, the hippocampus is two sheets of cortex folded into interlocking C shapes: the cornu ammonis ("Ammon\'s horn", CA) and the dentate gyrus. Each sheet is layered. Starting from the white matter (the alveus), a CA sheet has stratum oriens, a dense band of pyramidal cell bodies, stratum radiatum and stratum lacunosum-moleculare, then the narrow hippocampal sulcus. All layers are drawn at their true thickness.',
      highlight: ['alveus', 'so', 'sr', 'slm', 'ca1', 'subiculum', 'sulcus'], focusOn: [spot([-0.3, 0.9, 0], 20)],
      labels: [
        { at: sec(0.46, -0.69), text: 'alveus: white matter\n(a sheet of axons)', side: -1, up: 1 },
        { at: sec(0.40, -0.34), text: 'stratum oriens', side: -1, up: -1 },
        { at: sec(0.34, 0.0), text: 'stratum pyramidale:\ncell bodies, packed', side: -1, up: -1 },
        { at: sec(0.27, 0.5), text: 'stratum radiatum', side: 1, up: 1 },
        { at: sec(0.20, 1.14), text: 'stratum lacunosum-moleculare', side: 1, up: -1 },
        { at: [...at(CA, 0.17, slmEnd(0.17) + 0.28), Z_OVER], text: 'hippocampal sulcus', side: -1, up: -1 },
      ] },
    { id: 'fields', t0: 12, t1: 18, title: 'CA1, CA3 and the dentate gyrus',
      text: 'Along the pyramidal band the cornu ammonis changes: the subiculum, then CA1, CA2 and CA3, which ends in the hilus inside the dentate gyrus. The dentate gyrus has a molecular layer, a very dense layer of granule cells, and the hilus. CA3 is where signals can reach many neighbours at once; CA1 is the main output, and is where the next level zooms in.',
      highlight: ['subiculum', 'ca1', 'ca2', 'ca3', 'dentate'], focusOn: [spot([-0.3, 0.3, 0], 18)],
      labels: [
        { at: sec(0.3, 0.0), text: 'CA1 (zoom in here)', side: -1, up: -1 },
        { at: sec(0.545, 0), text: 'CA2', side: 1, up: 1 },
        { at: sec(0.8, 0.0), text: 'CA3', side: 1, up: -1 },
        { at: dgp(0.22, 0), text: 'dentate gyrus:\ngranule cells', side: 1, up: -1 },
        { at: [...at(DG, 0.5, -0.55), Z_OVER], text: 'hilus', side: 1, up: 1 },
        { at: sec(0.05, 0.0), text: 'subiculum', side: -1, up: 1 },
      ] },
    { id: 'circuit', t0: 18, t1: 24, title: 'A loop with one direction',
      text: 'Signals run round the hippocampus one way. The perforant path carries them from the entorhinal cortex into the dentate gyrus; mossy fibres link its granule cells to CA3; Schaffer collaterals link CA3 to CA1; and CA1 projects to the subiculum, which returns to the entorhinal cortex. The fibres are bundles of axons, drawn thin, with a signal running along each.',
      highlight: ['perforant', 'mossy', 'schaffer', 'ca1sub', 'entorhinal'], focusOn: [spot([-0.3, 0.3, 0], 18.5)],
      labels: [
        { at: php(0.3, -0.5), text: 'entorhinal cortex (start)', side: -1, up: -1 },
        { at: [...at(DG, 0.15, 0.34), Z_FIBRE], text: 'perforant path\n→ dentate gyrus', side: 1, up: 1 },
        { at: [...at(CA, 0.9, 0.17), Z_FIBRE], text: 'mossy fibres\n→ CA3', side: 1, up: -1 },
        { at: [...at(CA, 0.44, 0.49), Z_FIBRE], text: 'Schaffer collaterals\nCA3 → CA1', side: 1, up: 1 },
        { at: [...at(CA, 0.16, -0.3), Z_FIBRE], text: 'CA1 → subiculum', side: -1, up: -1 },
      ] },
    { id: 'memory', t0: 24, t1: 30, title: 'Why it matters: memory, and Alzheimer\'s',
      text: 'New memories depend on this loop: after both hippocampi were removed, the patient H.M. could no longer form lasting new memories. In Alzheimer\'s disease the first tangles appear in the entorhinal cortex (Braak stages I and II), and CA1 neurons are among the first to be lost. By stages III and IV the tangles reach the hippocampus itself. Click a part for its card and the link to the Alzheimer\'s map.',
      highlight: ['entorhinal', 'ca1'], focusOn: [spot([-1.8, 0.6, 0], 19.5)],
      labels: [
        { at: php(0.3, -0.5), text: 'entorhinal cortex:\nfirst tangles (Braak I–II)', side: -1, up: -1 },
        { at: sec(0.3, 0.0), text: 'CA1: neurons lost early', side: -1, up: 1 },
      ] },
  ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
};

// ---------- the place descriptor: what the registry and the engine need before the package is loaded ----------
function placeDescriptor() {
  return {
    id: 'hippocampus', name: 'Hippocampus', body: 'hippocampus', parent: 'brain',
    text: 'The hippocampus at life size (4 to 4.5 cm long), and one cut across its body. The two interlocking C shapes of the cornu ammonis and the dentate gyrus are layered like the pages of a book. Zoom into the marker in CA1 to see its neurons.',
    what: 'a curved fold of cortex about 4 to 4.5 cm long, and (from step 2) a slice cut across its body, seen as it looks under a microscope. In the slice, dark purple dots are cell bodies packed into bands; the pale bands between them are the fibres and dendrites that connect the cells. At the start of step 2 the cut face is shown fresh and unstained (grey matter pinkish grey, white matter cream), then stained.',
    legend: { title: 'Colours', items: [['#6c58b4', 'cell bodies (Nissl stain: dark purple dots)'], ['#dcd5ea', 'dendrites and fibres between the cell bodies (pale lilac)'], ['#f2efe9', 'white matter: axons wrapped in myelin (cream)'], ['#e8a838', 'gold ring: where the slice is cut'], ['#4f78c0', 'perforant path'], ['#2f9a7e', 'mossy fibres'], ['#d48a2a', 'Schaffer collaterals'], ['#b1509a', 'CA1 to subiculum']] },
    looksSteps: ['layers', 'fields', 'circuit', 'memory'],   // step 1 shows only the outside of the organ, which a stain does not change
    looks: [
      { id: 'nissl', label: 'Stained section', note: 'The classic microscope view. A Nissl stain (cresyl violet) dyes the RNA and DNA in cell bodies blue-violet, so neurons stand out as dark dots on a pale ground; white matter, which has few cell bodies, stays almost clear.' },
      { id: 'natural', label: 'Natural tissue', note: 'The slice as the fresh tissue looks, without any stain: grey matter (where the cell bodies are) pinkish grey, white matter (axons wrapped in fatty myelin) cream, with a moist sheen. The layers show only as faint changes in tone.' },
    ],
    labels: [],
    regions: [
      { at: [-0.3, 4.9, 0], text: 'side of the ventricle (above)', steps: ['layers'] },
      { at: [1.6, -3.7, 0], text: 'white matter beneath', steps: ['layers'] },
    ],
    span: VIEWS.hippocampus.span,
    camera: { ...VIEWS.hippocampus.camera, minDist: 0.9, maxDist: 70 },
    nav: {
      // built extent from LENGTH (35.5 units = 42.6 mm), CRUS (14) and OUTLINE in kit/hippoOrgan.js, sphere covering step-1 rotation and 1.7x zoom-out
      bounds: { radius: 30 },
    },
    anchor: anchorFor('brain', 'hippocampus', [1.3, -1.9, 1.15]),
    fitWidth: 12.5,
    timeline,
    points: { ca1Anchor: CA1_ANCHOR },   // named points other levels hang things on (places/neurons.js)
  };
}

// ---------- the scene as buffers ----------
// a mesh record for bake.js: typed arrays by attribute name (uv only where a texture needs it)
function meshOf(name, geo, userData = null, keepUv = false) {
  const a = geo.attributes, m = { name, position: a.position.array };
  if (a.normal) m.normal = a.normal.array;
  if (a.color) m.color = a.color.array;
  if (keepUv && a.uv) m.uv = a.uv.array;
  if (geo.index) m.index = geo.index.array;
  if (userData) m.userData = userData;
  return m;
}

export function generate() {
  const meshes = [], textures = [], arrays = [];
  const mesh = (name, geo, userData, keepUv) => { meshes.push(meshOf(name, geo, userData, keepUv)); geo.dispose(); };

  // ----- the solid organ -----
  const dummy = new THREE.MeshBasicMaterial();
  const organ = buildOrgan(dummy);
  const fim = buildFimbria(organ, dummy);
  const pieceNames = Object.keys(organ.pieces);
  for (const key of pieceNames) mesh(`organ:${key}`, organ.pieces[key].geometry, organ.pieces[key].userData);
  mesh('fimbria:ant', fim.ant.geometry);
  mesh('fimbria:post', fim.post.geometry);

  // ----- the cut face: the painted section (both looks painted in one pass) -----
  const r = paintSection(['nissl', 'natural'], PAINT_W);
  const ext = { x0: r.x0, y0: r.y0, W: r.W, H: r.H };
  // lossy WebP: colour within about 2/255, alpha exact (the stained face is drawn transparent over the natural one)
  textures.push({ name: 'face:natural', width: r.w, height: r.h, data: r.images.natural, codec: 'webp', quality: 90 });
  textures.push({ name: 'face:nissl', width: r.w, height: r.h, data: r.images.nissl, codec: 'webp', quality: 90 });
  const ovalPoly = ellipsePoly(FIMBRIA);
  mesh('face:nat', shapeGeo(OUTLINE, Z_FACE, ext), null, true);
  mesh('face:nis', shapeGeo(OUTLINE, Z_FACE + 0.0006, ext), null, true);
  mesh('oval:nat', shapeGeo(ovalPoly, Z_FACE + 0.001, ext), null, true);
  mesh('oval:nis', shapeGeo(ovalPoly, Z_FACE + 0.0016, ext), null, true);
  mesh('sheen', shapeGeo(OUTLINE, Z_FACE + 0.002));

  // ----- cell bodies: a sprite per kind, and [x, y, size, rotation, shade] per cell -----
  const cells = makeCells();
  for (const k of CELL_KINDS) {
    textures.push({ name: `sprite:${k}`, width: SPR, height: SPR, data: cellSprite(k, `cell-${k}`) });
    const list = cells[k], a = new Float32Array(list.length * 5);
    list.forEach((c, i) => { a[i * 5] = c.x; a[i * 5 + 1] = c.y; a[i * 5 + 2] = c.s; a[i * 5 + 3] = c.rot; a[i * 5 + 4] = c.shade; });
    arrays.push({ name: `cells:${k}`, data: a, itemSize: 5 });
  }

  // ----- highlight overlays (invisible until highlighted; they carry the parts' names and clicks) -----
  const U = FIELDS;
  const overs = {
    alveus: varBand(CA, 0.0, STRATA_END, () => CA_LAYERS.alveus[0], () => CA_LAYERS.alveus[1]),
    so: varBand(CA, 0.0, STRATA_END, () => CA_LAYERS.so[0], () => CA_LAYERS.so[1]),
    sr: varBand(CA, 0.12, STRATA_END, () => CA_LAYERS.sr[0], srEnd),
    slm: varBand(CA, 0.12, STRATA_END, srEnd, slmEnd),
    sub: varBand(CA, U.sub[0], U.sub[1], () => -0.16, () => 0.16),
    ca1: varBand(CA, U.ca1[0], U.ca1[1], () => -0.16, () => 0.16),
    ca2: varBand(CA, U.ca2[0], U.ca2[1], () => -0.16, () => 0.16),
    ca3: varBand(CA, U.ca3[0], 1.0, () => -0.18, () => 0.18),
    dml: varBand(DG, 0.0, 1.0, () => DG_LAYERS.ml[0], () => DG_LAYERS.ml[1]),
    gcl: varBand(DG, 0.0, 1.0, () => DG_LAYERS.gcl[0], () => DG_LAYERS.gcl[1]),
    hilus: varBand(DG, 0.1, 0.9, () => -1.15, () => DG_LAYERS.hilus[1]),
    entorhinal: varBand(PH, 0.0, 0.97, () => -PH_DEPTH0, () => 0.8),
    sulcus: fissurePolygon(),
  };
  for (const [key, poly] of Object.entries(overs)) mesh(`over:${key}`, shapeGeo(poly, Z_OVER));
  mesh('over:fimbria', shapeGeo(ovalPoly, Z_OVER + 0.002));

  // ----- fibre pathways -----
  const paths = pathways();
  const fibres = [];
  const jr = createRng('hippo-fibres');
  for (const pw of Object.values(paths)) {
    const geos = [], samples = [];
    const routes = [...pw.routes, ...(pw.extra || [])];
    routes.forEach((route, ri) => {
      const n = ri < pw.routes.length ? pw.fibres : Math.max(4, Math.round(pw.fibres / 2));
      const base = smoothPoints(route.map(([x, y]) => [x, y, 0]), 90);
      for (let f = 0; f < n; f++) {
        const off = jr.gaussian(0, 1), ph = jr.range(0, 6.28), amp = pw.spread * jr.range(0.5, 1.2);
        const pts = base.map((p, i) => {
          const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)];
          const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, u = i / (base.length - 1);
          const fan = 0.45 + 0.9 * (Math.abs(u - 0.5) * 2) ** 2;       // bundles are tight in the middle and fan out at the ends
          const o = (off * amp * fan) + Math.sin(u * 17 + ph) * 0.012;
          return new THREE.Vector3(p.x + (ty / l) * o, p.y - (tx / l) * o, Z_FIBRE + 0.002 * Math.sin(ph + u * 9));
        });
        geos.push(tubeGeometry(pts, 0.0105, 4, false));
        samples.push(pts);
      }
    });
    const merged = mergeGeos(geos);
    geos.forEach(g => g.dispose());
    mesh(`fibre:${pw.id}`, merged);
    const npts = samples[0].length, flat = new Float32Array(samples.length * npts * 3);
    samples.forEach((pts, f) => pts.forEach((p, i) => { const o = (f * npts + i) * 3; flat[o] = p.x; flat[o + 1] = p.y; flat[o + 2] = p.z; }));
    arrays.push({ name: `fibreSamples:${pw.id}`, data: flat, itemSize: 3 });
    fibres.push({ id: pw.id, color: pw.color, count: samples.length, points: npts });
  }

  // ----- the slice marker (visible while the organ is whole) -----
  const ringPts = OUTLINE.concat([OUTLINE[0]]).map(([x, y]) => new THREE.Vector3(x, y, 0.0));
  mesh('ring', tubeGeometry(ringPts, 0.06, 6, false));

  // ----- parts: which objects each is (specific parts come after their umbrella parts, so a click picks the more specific one) -----
  const named = pred => pieceNames.filter(k => pred(organ.pieces[k].userData)).map(k => `organ:${k}`);
  const seg = names => named(u => names.includes(u.seg));
  const dg3 = named(u => u.arc === 'dg'), ph3 = named(u => u.arc === 'ph');
  const parts = [
    { id: 'head', objects: seg(['head']) },
    { id: 'body', objects: seg(['bodyA', 'bodyP']) },
    { id: 'tail', objects: seg(['tail']) },
    { id: 'fimbria', objects: ['fimbria:post', 'fimbria:ant', 'oval:nat', 'oval:nis', 'over:fimbria'] },
    { id: 'section', noFade: true, objects: ['face:nat', 'face:nis'] },
    { id: 'alveus', objects: ['over:alveus'] },
    { id: 'so', objects: ['over:so'] },
    { id: 'sp', noFade: true, objects: ['cells:pyr'] },
    { id: 'sr', objects: ['over:sr'] },
    { id: 'slm', objects: ['over:slm'] },
    { id: 'sulcus', objects: ['over:sulcus'] },
    { id: 'subiculum', objects: ['over:sub'] },
    { id: 'ca1', objects: ['over:ca1'] },
    { id: 'ca2', objects: ['over:ca2'] },
    { id: 'ca3', objects: ['over:ca3'] },
    { id: 'dentate', objects: ['over:dml', 'over:gcl', 'over:hilus', 'cells:gran', ...dg3] },
    { id: 'dml', objects: ['over:dml'] },
    { id: 'gcl', objects: ['over:gcl'] },
    { id: 'hilus', objects: ['over:hilus'] },
    { id: 'entorhinal', objects: ['over:entorhinal', 'cells:cort', ...ph3] },
    { id: 'perforant', noFade: true, objects: ['fibre:perforant'] },
    { id: 'mossy', noFade: true, objects: ['fibre:mossy'] },
    { id: 'schaffer', noFade: true, objects: ['fibre:schaffer'] },
    { id: 'ca1sub', noFade: true, objects: ['fibre:ca1sub'] },
  ];

  const extra = {
    z: { face: Z_FACE, cell: Z_CELL, over: Z_OVER, fibre: Z_FIBRE },
    ext, cellKinds: CELL_KINDS, cellTone: CELL_TONE, fibres,
    pulseOrder: ['perforant', 'mossy', 'schaffer', 'ca1sub'],
  };
  return { place: placeDescriptor(), meshes, textures, arrays, parts, extra };
}
