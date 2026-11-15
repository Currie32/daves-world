// Level 2: the hippocampal formation, life size (1 unit = 1.2 mm, so the organ is about 4.3 cm long).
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
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys } from '../kit/materials.js';
import { tubeGeometry, smoothPoints, mergeGeos } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { createRng } from '../rng.js';
import { attachKnowledge } from '../../../knowledge/steps.js';
import { VIEWS, anchorFor } from './layout.js';
import {
  CA, DG, PH, FIELDS, STRATA_END, CA_LAYERS, DG_LAYERS, PH_DEPTH0, OUTLINE, FIMBRIA, srEnd, slmEnd, at,
  paintSection, makeCells, pathways,
} from '../kit/hippoSection.js';
import { buildOrgan, buildFimbria } from '../kit/hippoOrgan.js';

// where the child place (CA1 neurons) hangs: in stratum radiatum of CA1, on the cut face
export const CA1_ANCHOR = [...at(CA, 0.3, 0.55), 0];

const Z_FACE = 0, Z_CELL = 0.004, Z_OVER = 0.008, Z_FIBRE = 0.016;
const PAINT_W = 1100;

// ---------- sources ----------
const AW = { cite: 'Amaral & Witter, Neuroscience 1989;31:571-591', note: 'The three-dimensional organization of the hippocampal formation: a review of anatomical data' };
const DUVERNOY = { cite: 'Duvernoy, The Human Hippocampus, Springer, 2005', note: 'serial sections: size, layers and the digitations of the head' };
const DING = { cite: 'Ding & Van Hoesen, Journal of Comparative Neurology 2015;523:2233-2253', note: 'Organization and detailed parcellation of the human hippocampal head and body' };
const WITTER = { cite: 'Witter, Progress in Brain Research 2007;163:43-61', note: 'The perforant path: projections from the entorhinal cortex to the dentate gyrus' };
const CLAIBORNE = { cite: 'Claiborne et al., Journal of Comparative Neurology 1986;246:435-458', note: 'A light and electron microscopic analysis of the mossy fibers of the rat dentate gyrus' };
const ISHIZUKA = { cite: 'Ishizuka et al., Journal of Comparative Neurology 1990;295:580-623', note: 'Organization of intrahippocampal projections originating from CA3 pyramidal cells in the rat' };
const BRAAK = { cite: 'Braak & Braak, Acta Neuropathologica 1991;82:239-259', note: 'Neuropathological stageing of Alzheimer-related changes' };
const HYMAN = { cite: 'Hyman et al., Science 1984;225:1168-1170', note: 'Alzheimer\'s disease: cell-specific pathology isolates the hippocampal formation' };
const SCOVILLE = { cite: 'Scoville & Milner, Journal of Neurology, Neurosurgery and Psychiatry 1957;20:11-21', note: 'Loss of recent memory after bilateral hippocampal lesions' };
const WEST = { cite: 'West et al., The Lancet 1994;344:769-772', note: 'Differences in the pattern of hippocampal neuronal loss in normal ageing and Alzheimer\'s disease' };
const KADAR = { cite: 'Kádár et al., Journal of Neuroscience Methods 2009;184:115-118', note: 'Improved method for combination of immunocytochemistry and Nissl staining' };

// ---------- helpers ----------
const V2 = ([x, y]) => new THREE.Vector2(x, y);
// set a part's material opacity in a way the engine's own fading keeps (it rewrites opacity from userData._op0 every frame)
function setFade(mat, o) {
  const u = mat.userData; u._op0 = o; u._tr0 = o < 0.999; u._dw0 = o >= 0.999;
  if (u._f === undefined) u._f = 1;   // the engine starts its fade from 1; without this it would work from NaN
  mat.opacity = o; mat.transparent = o < 0.999; mat.depthWrite = o >= 0.999;
}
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

// highlight overlay material: invisible until the engine tints it (hover, selection, step highlight), then it glows in its own colour
function glow(color, k = 1) {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, transparent: true, opacity: 0, depthWrite: false, envMapIntensity: 0 });
  const tint = new THREE.Color(color);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTint = { value: tint };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 uTint;\nvoid main() {').replace('#include <opaque_fragment>', `
      float glw = dot(totalEmissiveRadiance, vec3(0.3333)) * ${(k * 6).toFixed(2)};
      vec3 gc_ = totalEmissiveRadiance / max(1e-4, max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), totalEmissiveRadiance.b));
      gl_FragColor = vec4(mix(gc_, uTint, 0.6), clamp(glw, 0.0, 0.42));`);
  };
  return m;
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
  const t = new THREE.DataTexture(data, SPR, SPR, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
// cell colours per look (the texture multiplies them: cytoplasm about 0.62, nucleus 1.0)
const CELL_TONE = {
  nissl: { pyr: 0x8a72cf, gran: 0x6c58b4, big: 0x9484d2, glia: 0x6f5fa6, cort: 0x8a74cc },
  natural: { pyr: 0xcdb0a6, gran: 0xc6a79d, big: 0xd0b6ad, glia: 0xc2a79d, cort: 0xcdb2a8 },
};

function toTexture(data, r) {
  const t = new THREE.DataTexture(data, r.w, r.h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return { tex: t, ext: { x0: r.x0, y0: r.y0, W: r.W, H: r.H } };
}

// ---------- the timeline ----------
const DURATION = 30;
const spot = (at, dist) => ({ at, r: dist / 9.2 });   // framing radius for a camera distance (the engine frames about 9.2 radii away)
// step 1 turns the solid: yaw about the vertical (head to the left), then pitch (top towards the camera)
const YAW = 1.4, PITCH = 0.3;
const WHOLE_SPOT = spot([-3.8, 6.0, -0.5], 49);
const sec = (u, d) => [...at(CA, u, d), Z_OVER];
const dgp = (u, d) => [...at(DG, u, d), Z_OVER];
const php = (u, d) => [...at(PH, u, d), Z_OVER];

export const hippocampusTimeline = {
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
      ],
      sources: [AW, DUVERNOY, DING] },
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
      ],
      sources: [AW, DUVERNOY, KADAR] },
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
      ],
      sources: [AW, DUVERNOY, DING] },
    { id: 'circuit', t0: 18, t1: 24, title: 'A loop with one direction',
      text: 'Signals run round the hippocampus one way. The perforant path carries them from the entorhinal cortex into the dentate gyrus; mossy fibres link its granule cells to CA3; Schaffer collaterals link CA3 to CA1; and CA1 projects to the subiculum, which returns to the entorhinal cortex. The fibres are bundles of axons, drawn thin, with a signal running along each.',
      highlight: ['perforant', 'mossy', 'schaffer', 'ca1sub', 'entorhinal'], focusOn: [spot([-0.3, 0.3, 0], 18.5)],
      labels: [
        { at: php(0.3, -0.5), text: 'entorhinal cortex (start)', side: -1, up: -1 },
        { at: [...at(DG, 0.15, 0.34), Z_FIBRE], text: 'perforant path\n→ dentate gyrus', side: 1, up: 1 },
        { at: [...at(CA, 0.9, 0.17), Z_FIBRE], text: 'mossy fibres\n→ CA3', side: 1, up: -1 },
        { at: [...at(CA, 0.44, 0.49), Z_FIBRE], text: 'Schaffer collaterals\nCA3 → CA1', side: 1, up: 1 },
        { at: [...at(CA, 0.16, -0.3), Z_FIBRE], text: 'CA1 → subiculum', side: -1, up: -1 },
      ],
      sources: [WITTER, CLAIBORNE, ISHIZUKA, AW] },
    { id: 'memory', t0: 24, t1: 30, title: 'Why it matters: memory, and Alzheimer\'s',
      text: 'New memories depend on this loop: after both hippocampi were removed, the patient H.M. could no longer form lasting new memories. In Alzheimer\'s disease the first tangles appear in the entorhinal cortex (Braak stages I and II), and CA1 neurons are among the first to be lost. By stages III and IV the tangles reach the hippocampus itself. Click a part for its card and the link to the Alzheimer\'s map.',
      highlight: ['entorhinal', 'ca1'], focusOn: [spot([-1.8, 0.6, 0], 19.5)],
      labels: [
        { at: php(0.3, -0.5), text: 'entorhinal cortex:\nfirst tangles (Braak I–II)', side: -1, up: -1 },
        { at: sec(0.3, 0.0), text: 'CA1: neurons lost early', side: -1, up: 1 },
      ],
      sources: [SCOVILLE, BRAAK, HYMAN, WEST] },
  ]),
};

// ---------- build ----------
let FACE = null;   // painted pictures are expensive: both looks are painted in one pass, shared by every build
function faceTextures(look) {
  if (!FACE) { const r = paintSection(['nissl', 'natural'], PAINT_W); FACE = { nissl: toTexture(r.images.nissl, r), natural: toTexture(r.images.natural, r) }; }
  return FACE[look];
}

function build() {
  const root = new THREE.Group();
  const S = new THREE.Group();       // everything that turns in step 1
  root.add(S);
  const parts = [];
  const part = p => { parts.push(p); return p; };

  // ----- the solid organ -----
  const organMat = phys(0xffffff, { r: 0.46, cc: 0.62 });
  organMat.vertexColors = true; organMat.clearcoatRoughness = 0.28;
  const organ = buildOrgan(organMat);
  const fimMat = phys(0xf2ece0, { r: 0.4, cc: 0.65 }); fimMat.clearcoatRoughness = 0.3;
  const fim = buildFimbria(organ, fimMat);
  const ant = new THREE.Group(), post = new THREE.Group();
  for (const m of Object.values(organ.pieces)) ((m.userData.seg === 'bodyP' || m.userData.seg === 'tail') ? post : ant).add(m);
  ant.add(fim.ant); post.add(fim.post);
  S.add(ant, post);
  const postMats = [];
  post.traverse(o => { if (o.isMesh) postMats.push(o.material); });

  // ----- the cut face: the painted section, unlit like a slide under a microscope. The natural look is the base;
  // the stained look lies over it and fades in. -----
  const nat = faceTextures('natural'), nis = faceTextures('nissl');
  const matNat = new THREE.MeshBasicMaterial({ map: nat.tex, side: THREE.DoubleSide });
  const matNis = new THREE.MeshBasicMaterial({ map: nis.tex, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
  const ovalPoly = ellipsePoly(FIMBRIA);
  const faceNat = new THREE.Mesh(shapeGeo(OUTLINE, Z_FACE, nat.ext), matNat);
  const faceNis = new THREE.Mesh(shapeGeo(OUTLINE, Z_FACE + 0.0006, nis.ext), matNis);
  const ovalNat = new THREE.Mesh(shapeGeo(ovalPoly, Z_FACE + 0.001, nat.ext), matNat);
  const ovalNis = new THREE.Mesh(shapeGeo(ovalPoly, Z_FACE + 0.0016, nis.ext), matNis);
  S.add(faceNat, faceNis, ovalNat, ovalNis);
  // moist sheen for the natural look: a black layer that adds only its specular reflection
  const sheenMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.22, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.4 });
  S.add(new THREE.Mesh(shapeGeo(OUTLINE, Z_FACE + 0.002), sheenMat));

  // ----- cell bodies (instanced sprites) -----
  const cells = makeCells();
  const quad = new THREE.PlaneGeometry(1, 1);
  const cellSets = {};
  for (const k of ['pyr', 'gran', 'big', 'glia', 'cort']) {
    const list = cells[k];
    const mat = new THREE.MeshBasicMaterial({ map: cellSprite(k, `cell-${k}`), alphaTest: 0.02, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xffffff });
    const set = new InstSet(quad, mat, list.length, 14);
    list.forEach((c, i) => set.set(i, c.x, c.y, Z_CELL + (k === 'glia' ? -0.001 : 0), c.s, c.s * (k === 'pyr' ? 1.15 : 1), 1, 0, 0, c.rot));
    set.flush(); S.add(set.mesh);
    set.mesh.raycast = () => {};   // tens of thousands of instances: ray tests (hover, labels) would cost far too much; the overlays and the cut face take the clicks
    cellSets[k] = { set, list };
  }
  const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color();
  let toned = -1;
  function toneCells(mix) {   // 0 natural .. 1 stained (quantised, so a fade does not rewrite every cell on every frame)
    const q = Math.round(mix * 12) / 12;
    if (q === toned) return;
    toned = q;
    for (const [k, { set, list }] of Object.entries(cellSets)) {
      cA.set(CELL_TONE.natural[k]); cB.set(CELL_TONE.nissl[k]); cC.copy(cA).lerp(cB, q);
      list.forEach((cell, i) => set.mesh.setColorAt(i, cA.copy(cC).multiplyScalar(cell.shade)));
      set.flush();
    }
  }
  toneCells(1);

  // ----- highlight overlays (invisible until highlighted; they carry the parts' names and clicks) -----
  const over = (poly, color, k = 1, z = Z_OVER) => { const m = new THREE.Mesh(shapeGeo(poly, z), glow(color, k)); S.add(m); return m; };
  const U = FIELDS;
  const ov = {
    alveus: over(varBand(CA, 0.0, STRATA_END, () => CA_LAYERS.alveus[0], () => CA_LAYERS.alveus[1]), 0xb8ae92),
    so: over(varBand(CA, 0.0, STRATA_END, () => CA_LAYERS.so[0], () => CA_LAYERS.so[1]), 0x9d7fd0),
    sr: over(varBand(CA, 0.12, STRATA_END, () => CA_LAYERS.sr[0], srEnd), 0xe6b84a),
    slm: over(varBand(CA, 0.12, STRATA_END, srEnd, slmEnd), 0x4aa8c8),
    sub: over(varBand(CA, U.sub[0], U.sub[1], () => -0.16, () => 0.16), 0xf0a24a),
    ca1: over(varBand(CA, U.ca1[0], U.ca1[1], () => -0.16, () => 0.16), 0xe8606a),
    ca2: over(varBand(CA, U.ca2[0], U.ca2[1], () => -0.16, () => 0.16), 0xe0904a),
    ca3: over(varBand(CA, U.ca3[0], 1.0, () => -0.18, () => 0.18), 0xc84a96),
    dml: over(varBand(DG, 0.0, 1.0, () => DG_LAYERS.ml[0], () => DG_LAYERS.ml[1]), 0x4aa88a),
    gcl: over(varBand(DG, 0.0, 1.0, () => DG_LAYERS.gcl[0], () => DG_LAYERS.gcl[1]), 0x2f8a6c),
    hilus: over(varBand(DG, 0.1, 0.9, () => -1.15, () => DG_LAYERS.hilus[1]), 0x7ec8a8),
    entorhinal: over(varBand(PH, 0.0, 0.97, () => -PH_DEPTH0, () => 0.8), 0x2f9c8c),
    sulcus: over(fissurePolygon(), 0xe0a0b0),
    fimbria: over(ovalPoly, 0xb8ae92, 1, Z_OVER + 0.002),
  };

  // ----- fibre pathways -----
  const paths = pathways();
  const fibreMeshes = {}, fibreData = {};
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
    const mat = new THREE.MeshStandardMaterial({ color: pw.color, emissive: pw.color, emissiveIntensity: 0.55, roughness: 0.6, transparent: true, opacity: 0.8, depthWrite: false });
    const mesh = new THREE.Mesh(mergeGeos(geos), mat); mesh.visible = false; S.add(mesh);
    geos.forEach(g => g.dispose());
    fibreMeshes[pw.id] = mesh; fibreData[pw.id] = samples;
  }
  // signals running along the fibres (instanced beads)
  const NP = 22, pulseOrder = ['perforant', 'mossy', 'schaffer', 'ca1sub'];
  const beads = new InstSet(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }), NP * pulseOrder.length, 14);
  pulseOrder.forEach((id, k) => { for (let j = 0; j < NP; j++) beads.color(k * NP + j, new THREE.Color(paths[id].color).lerp(new THREE.Color(0xffffff), 0.55).getHex()); });
  beads.flush(); S.add(beads.mesh);
  const beadPick = pulseOrder.map(id => Array.from({ length: NP }, (_, j) => ({ f: (j * 5 + 3) % fibreData[id].length, d: (j / NP) * 1.1 })));

  // ----- the slice marker (visible while the organ is whole) -----
  const ringPts = OUTLINE.concat([OUTLINE[0]]).map(([x, y]) => new THREE.Vector3(x, y, 0.0));
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8a838, transparent: true, opacity: 0, depthTest: true });
  const ring = new THREE.Mesh(tubeGeometry(ringPts, 0.06, 6, false), ringMat); ring.visible = false; S.add(ring);

  // ----- parts (specific parts come after their umbrella parts, so a click picks the more specific one) -----
  const pieceList = pred => Object.values(organ.pieces).filter(pred);
  const seg = names => pieceList(m => names.includes(m.userData.seg));
  const dg3 = pieceList(m => m.userData.arc === 'dg'), ph3 = pieceList(m => m.userData.arc === 'ph');
  const pyr = cellSets.pyr.set.mesh, gran = cellSets.gran.set.mesh, cort = cellSets.cort.set.mesh;

  part({ id: 'head', name: 'Head (pes hippocampi)', body: 'hippocampus', sources: [AW, DUVERNOY],
    text: 'The head is the widest and most forward part, with three or four rounded ridges on its upper surface, the digitations (together the pes hippocampi, "foot of the hippocampus"). Its front end bends towards the midline.',
    objects: seg(['head']) });
  part({ id: 'body', name: 'Body', body: 'hippocampus', sources: [AW, DUVERNOY],
    text: 'The body is the long middle part, about 2 cm of the total length of 4 to 4.5 cm. Cut across, it shows the classic pattern of folded layers: that cut is the slice on the next steps.',
    objects: seg(['bodyA', 'bodyP']) });
  part({ id: 'tail', name: 'Tail', body: 'hippocampus', sources: [AW],
    text: 'The tail is the thin hind end. It curls up and back behind the thalamus, and the white fibres on its edge leave it as the crus (leg) of the fornix.',
    objects: seg(['tail']) });
  part({ id: 'fimbria', name: 'Fimbria and fornix', body: 'hippocampus', sources: [AW, DUVERNOY],
    text: 'The fimbria ("fringe") is a ribbon of white matter: axons that leave the hippocampus gather along its medial edge. At the tail it lifts away as the crus of the fornix, which arches forward over the thalamus and carries signals on to the mammillary bodies and the septum.',
    objects: [fim.post, fim.ant, ovalNat, ovalNis, ov.fimbria] });
  part({ id: 'section', name: 'Cut surface', noFade: true, sources: [AW],
    text: 'The cut face of the slice. A real section is a few tens of micrometres thick; here it is a flat face. Between the layers lie white matter and the fluid-filled spaces around the folds.',
    objects: [faceNat, faceNis] });
  part({ id: 'alveus', name: 'Alveus (white matter)', sources: [AW],
    text: 'The alveus is a thin sheet of axons (white matter, because of the fatty myelin that wraps them) that covers the hippocampus on the side of the ventricle. It collects the output fibres of CA1 and the subiculum and passes them on to the fimbria.',
    objects: [ov.alveus] });
  part({ id: 'so', name: 'Stratum oriens', sources: [AW],
    text: 'Stratum oriens lies next to the alveus. It holds the basal dendrites of the pyramidal neurons (the branches that spread from the base of the cell body) and a few interneurons.',
    objects: [ov.so] });
  part({ id: 'sp', name: 'Stratum pyramidale', noFade: true, sources: [AW],
    text: 'Stratum pyramidale is the dense band of pyramidal cell bodies, the neurons that carry the signal onward. Cell bodies are drawn at true size (about 15 to 20 µm), packed as closely as in life; the number is a sample of the real count.',
    objects: [pyr] });
  part({ id: 'sr', name: 'Stratum radiatum', sources: [AW, ISHIZUKA],
    text: 'Stratum radiatum is the thick layer where the main (apical) dendrites of CA1 pyramidal neurons receive the Schaffer collaterals from CA3. Zooming into the marker here reaches those neurons.',
    objects: [ov.sr] });
  part({ id: 'slm', name: 'Stratum lacunosum-moleculare', sources: [AW, WITTER],
    text: 'Stratum lacunosum-moleculare is the innermost CA layer, where the tips of the apical dendrites receive direct input from the entorhinal cortex.',
    objects: [ov.slm] });
  part({ id: 'sulcus', name: 'Hippocampal sulcus', sources: [AW],
    text: 'The hippocampal sulcus (fissure) is the narrow groove between the two folded sheets, where the surfaces of the cornu ammonis and the dentate gyrus nearly touch. Small blood vessels run in it.',
    objects: [ov.sulcus] });
  part({ id: 'subiculum', name: 'Subiculum', body: 'hippocampus', sources: [AW, DUVERNOY],
    text: 'The subiculum is the main output of the hippocampus, sending signals back to the entorhinal cortex and on to other parts of the brain. It is the transition between the three-layered hippocampus and the six-layered cortex.',
    objects: [ov.sub] });
  part({ id: 'ca1', name: 'CA1', body: 'hippocampus', sources: [AW, WEST],
    text: 'CA1 pyramidal neurons receive signals from CA3 and from the entorhinal cortex, and send them to the subiculum. CA1 is especially sensitive to a lack of oxygen and is affected early in Alzheimer\'s disease. This is where the next level zooms in.',
    objects: [ov.ca1] });
  part({ id: 'ca2', name: 'CA2', sources: [AW],
    text: 'CA2 is a small strip between CA3 and CA1. Its role is less well understood; recent work suggests it matters for social memory.',
    objects: [ov.ca2] });
  part({ id: 'ca3', name: 'CA3', sources: [AW, CLAIBORNE],
    text: 'CA3 receives from the dentate gyrus through mossy fibres and from other CA3 cells through many recurrent connections, which is thought to help recall a whole memory from a fragment. CA3 ends in a hook inside the hilus (called CA4 in older work).',
    objects: [ov.ca3] });
  part({ id: 'dentate', name: 'Dentate gyrus', body: 'hippocampus', sources: [AW],
    text: 'The dentate gyrus is the entry gate of the hippocampus. Its tightly packed granule cells receive input from the entorhinal cortex. It is one of the few places that may add new neurons in adults; how much it does in humans is debated.',
    objects: [ov.dml, ov.gcl, ov.hilus, gran, ...dg3] });
  part({ id: 'dml', name: 'Dentate molecular layer', sources: [AW, WITTER],
    text: 'The molecular layer holds the dendrites of the granule cells, with almost no cell bodies. The perforant path from the entorhinal cortex ends here.',
    objects: [ov.dml] });
  part({ id: 'gcl', name: 'Granule cell layer', sources: [AW],
    text: 'The granule cell layer is a tight, dark band of small round cell bodies (about 10 µm, smaller than pyramidal cells), two or three cells deep. Their axons are the mossy fibres.',
    objects: [ov.gcl] });
  part({ id: 'hilus', name: 'Hilus', sources: [AW, CLAIBORNE],
    text: 'The hilus (polymorphic layer) is the space inside the dentate gyrus. Mossy cells and interneurons live here, and mossy fibres leave through it towards CA3.',
    objects: [ov.hilus] });
  part({ id: 'entorhinal', name: 'Entorhinal cortex (parahippocampal gyrus)', body: 'entorhinal', sources: [BRAAK, WITTER, HYMAN],
    text: 'The entorhinal cortex is the doorway between the rest of the cortex and the hippocampus, in the parahippocampal gyrus under it. Layer II neurons gather in islands. It is among the first places where Alzheimer\'s tau tangles appear.',
    objects: [ov.entorhinal, cort, ...ph3] });
  part({ id: 'perforant', name: 'Perforant path', noFade: true, sources: [WITTER, AW],
    text: 'The perforant path is the main input: axons from entorhinal cortex layer II cross the subiculum and the hippocampal sulcus and end in the dentate molecular layer. Axons from layer III go straight to CA1.',
    objects: [fibreMeshes.perforant] });
  part({ id: 'mossy', name: 'Mossy fibres', noFade: true, sources: [CLAIBORNE, AW],
    text: 'Mossy fibres are the axons of the dentate granule cells. They leave through the hilus and run along CA3 (stratum lucidum), making large, strong synapses on CA3 neurons.',
    objects: [fibreMeshes.mossy] });
  part({ id: 'schaffer', name: 'Schaffer collaterals', noFade: true, sources: [ISHIZUKA, AW],
    text: 'Schaffer collaterals are branches of CA3 axons that run through stratum radiatum and make synapses on the dendrites of CA1 neurons. They are the best-studied synapses for long-term potentiation.',
    objects: [fibreMeshes.schaffer] });
  part({ id: 'ca1sub', name: 'CA1 to subiculum', noFade: true, sources: [AW, DUVERNOY],
    text: 'CA1 axons run through stratum oriens to the subiculum. The subiculum sends the result back to the entorhinal cortex, which closes the loop and sends it on to the neocortex.',
    objects: [fibreMeshes.ca1sub] });

  // ----- the look: stained or natural -----
  // In the first moments of step 2 the cut face is shown as it looks fresh, then it is stained (a fade). A place that
  // offers `looks` can be set by hand; that overrides the sequence.
  let stain = 1, stainGoal = 1, manualLook = false;
  function setLook(name) {
    if (name !== 'nissl' && name !== 'natural') return;
    manualLook = true; stainGoal = stain = name === 'nissl' ? 1 : 0; applyStain();
  }
  function applyStain() {
    setFade(matNis, stain);
    sheenMat.opacity = 1 - stain;
    sheenMat.visible = stain < 0.99;
    toneCells(stain);
  }
  applyStain();

  // ----- animation -----
  let po = 0, fibreOp = 0, turn = 0, born = -1, stepSeen = -1, stepAt = 0, wall = 0, lastClock = -1;
  const approach = (v, goal, d) => (v < goal ? Math.min(goal, v + d) : Math.max(goal, v - d));
  const qTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(PITCH, YAW, 0, 'XYZ')), qId = new THREE.Quaternion();
  const pivot = new THREE.Vector3(CA1_ANCHOR[0], CA1_ANCHOR[1], 0);
  const ease = x => x * x * (3 - 2 * x);
  function update(t, dt, state) {
    const si = state ? state.stepIndex : 0;
    // animations follow the real clock (not the frame time), so they take the same time on a slow screen
    const clock = typeof performance !== 'undefined' ? performance.now() / 1000 : wall;
    const d = lastClock < 0 ? 0 : Math.min(0.5, Math.max(0, clock - lastClock));
    lastClock = clock;
    wall += d;
    if (si !== stepSeen) { stepSeen = si; stepAt = wall; }
    // the first moments in the place show the slice head-on (as the zoom in from the brain arrives); then the solid turns and is whole
    const live = wall - (born < 0 ? (born = wall, 0) : born) > 1.4 || si !== 0;
    const whole = si === 0 && live;
    po = approach(po, whole ? 1 : 0, d * 0.9);
    turn = approach(turn, whole ? 1 : 0, d * 0.9);
    S.quaternion.copy(qId).slerp(qTurn, ease(turn));
    S.position.copy(pivot).sub(pivot.clone().applyQuaternion(S.quaternion));
    S.updateMatrixWorld(true);
    post.visible = po > 0.01;
    for (const m of postMats) setFade(m, po);
    ring.visible = po > 0.4 && si === 0; ringMat.opacity = ring.visible ? Math.min(1, (po - 0.4) * 2) : 0;
    // staining: in step 2 the fresh cut face first, then the stain; every other step shows the stained section
    if (!manualLook) {
      stainGoal = si === 1 ? (wall - stepAt > 2.2 ? 1 : 0) : 1;
      const was = stain;
      stain = approach(stain, stainGoal, d * 0.7);
      if (stain !== was) applyStain();
    }
    // the fibres appear in the circuit step (and stay faint in the last one)
    const fGoal = si === 3 ? 1 : si === 4 ? 0.4 : 0;
    fibreOp = approach(fibreOp, fGoal, d * 1.2);
    for (const id of pulseOrder) { const m = fibreMeshes[id]; m.visible = fibreOp > 0.01; setFade(m.material, 0.82 * fibreOp); }
    // beads: four waves in turn (perforant, mossy, Schaffer, CA1 to subiculum) in an 8 s loop, only in the circuit step
    const running = si === 3 && fibreOp > 0.5;
    const cyc = (wall * 0.8) % 8;
    pulseOrder.forEach((id, k) => {
      const smp = fibreData[id];
      for (let j = 0; j < NP; j++) {
        const i = k * NP + j;
        if (!running) { beads.hide(i); continue; }
        const b = beadPick[k][j], pr = (cyc - 2 * k - b.d * 0.6) / 1.7;
        if (pr < 0 || pr > 1) { beads.hide(i); continue; }
        const pts = smp[b.f], q = pr * (pts.length - 1), a = Math.floor(q), c = Math.min(pts.length - 1, a + 1), w = q - a;
        const s = 0.8 + 0.5 * Math.sin(Math.PI * pr);
        beads.set(i, pts[a].x + (pts[c].x - pts[a].x) * w, pts[a].y + (pts[c].y - pts[a].y) * w, Z_FIBRE + 0.01, s, s, s);
      }
    });
    beads.flush();
    // keep drawing while something moves or is about to
    const moving = Math.abs(po - (whole ? 1 : 0)) > 0.004 || Math.abs(fibreOp - fGoal) > 0.004 || running || (!manualLook && Math.abs(stain - stainGoal) > 0.004) || (si === 0 && !live) || (si === 1 && wall - stepAt < 2.4 && !manualLook);
    if (PLACE) PLACE.animated = moving;
  }
  const api = { root, parts, update, setLook, get look() { return stain > 0.5 ? 'nissl' : 'natural'; }, info: { organ } };
  if (typeof window !== 'undefined' && import.meta.env && import.meta.env.DEV) window.__hippocampus = api;   // a hook for the browser checks
  return api;
}

const PLACE = register({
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
  anchor: anchorFor('brain', 'hippocampus', [1.3, -1.9, 1.15]),
  fitWidth: 12.5,
  build,
  timeline: hippocampusTimeline,
});
