// Level "Inside the nucleus" (the nucleus of "Inside a neuron", cut open, at true size) as a level package: this file runs the generators once, in
// Node, and returns the scene as buffers (levels/bake.js encodes them). The browser never runs this code; levels/nucleus/runtime.js builds the
// three.js objects from the decoded package and animates them.
//
// 1 unit = 10 nm. The scene is built in the PARENT's own axes (no rotation), with its origin at the middle of the nucleus: a point p (µm) of the
// parent is at (p - at) * 100 here. The parent's cut plane z = 0 is the plane z = CLIP here, and the camera looks along the parent's default
// viewing direction, so the zoom continues the parent's picture.
//
// The nucleus is the parent's: kit/nucleus.js makes the outline, the two envelope shells, the pores (the very draws the parent makes from its own
// random stream), the nucleolus' surface and the chromatin density; this level draws them at high detail and with the parent's colours.
//
// Facts and sizes, with sources (knowledge/parts/nucleus.json and sources.json): two membranes (each a bilayer about 5 nm thick) round a
// perinuclear space (the parent draws 30 nm); nuclear pores about 120 nm across (Beck & Hurt 2017); the lamina, a meshwork of 3.5 nm lamin
// filaments in a layer 14 +- 2 nm thick under the inner membrane (Turgay 2017); heterochromatin as a layer under the lamina and round the nucleolus
// (Bolzer 2005; Frost 2014), the rest open; 46 chromosome territories, each a volume in proportion to the length of its chromosome (GRCh38.p14),
// the gene-rich ones near the middle (Cremer & Cremer 2010); the nucleolus with fibrillar centres, dense fibrillar component and granular component
// (Boisvert 2007); 20 to 50 nuclear speckles (Spector & Lamond 2011); Cajal bodies (Gall 2000).
// Drawn without a source for the exact figure (said in the text): the 30 nm space, the thickness and patchiness of the packed layers, the grain of
// the chromatin (a stand-in for clumps of nucleosomes, not molecules at true places), the number and size of the fibrillar centres and speckle
// granules, the size of the Cajal body, the shape of the pore (rings and spokes; the membranes are drawn unbroken at the pores).
import * as THREE from 'three';
import { createRng } from '../../rng.js';
import { makeNoise3 } from '../../kit/noise.js';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { COL as PARENT, LAYOUT } from '../../places/neuronCell.js';
import { cutSegments, mottle } from '../../kit/sdf.js';
import { bridgeGeometry } from '../../kit/organelles.js';
import * as N from '../../kit/nucleus.js';
import { sourceRefs } from '../refs.js';
import { NUCLEUS_ANCHOR, CLIP, toChild, UNITS_PER_UM as UM } from './anchor.js';

const U = 0.1;                         // scene units per nm
const DURATION = 30;
const AT = NUCLEUS_ANCHOR.at;
// the nucleolus at 12 segments per icosahedron edge (the parent has 4): every vertex of the parent's mesh is also a vertex here, on the same surface
const CHILD_DETAIL = 11;
const NUC_CUT_Z = (N.NUCLEOLUS.c[2] - AT[2]) * UM;   // the second cut of the fourth step goes through the middle of the nucleolus (scene units)

// ---------- colours: the parent's ----------
const COLORS = {
  outer: PARENT.nucOuter, lining: PARENT.nucLining, chromatin: PARENT.chromatin, euchromatin: PARENT.euchromatin, nucleolus: PARENT.nucleolus,
  rim: PARENT.envRim, pore: 0x6f77a6, rer: PARENT.rer,
  lamina: 0xf4f1fa, fc: 0xb48cb2, dfc: 0x4a2c49, speckle: 0xcdb27c, cajal: 0x5aa08a, channel: 0x2c2d4a,
};
const hex = c => '#' + new THREE.Color(c).getHexString();
const r6 = x => Math.round(x * 1e6) / 1e6;

// ---------- small helpers ----------
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function meshOf(name, geo) {
  const a = geo.attributes, m = { name, position: a.position.array, normal: a.normal.array };
  if (a.color) m.color = a.color.array;
  if (geo.index) m.index = geo.index.array;
  return m;
}
// the parent's µm -> this scene's units (in place)
function toUnits(geo) {
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, (P.getX(i) - AT[0]) * UM, (P.getY(i) - AT[1]) * UM, (P.getZ(i) - AT[2]) * UM);
  geo.computeBoundingSphere();
  return geo;
}
// drop triangles lying wholly above the cut plane (with a margin): the plane removes them for good
function cullAbove(geo, z0 = CLIP + 2) {
  const P = geo.attributes.position, N3 = geo.attributes.normal, C = geo.attributes.color, I = geo.index.array, keep = [], map = new Map();
  for (let t = 0; t < I.length; t += 3) if (!(P.getZ(I[t]) > z0 && P.getZ(I[t + 1]) > z0 && P.getZ(I[t + 2]) > z0)) keep.push(I[t], I[t + 1], I[t + 2]);
  const pos = [], nor = [], col = [], idx = [];
  for (const v of keep) {
    let k = map.get(v);
    if (k === undefined) { k = pos.length / 3; map.set(v, k); pos.push(P.getX(v), P.getY(v), P.getZ(v)); nor.push(N3.getX(v), N3.getY(v), N3.getZ(v)); if (C) col.push(C.getX(v), C.getY(v), C.getZ(v)); }
    idx.push(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
  return g;
}
// instances: a position and a quaternion each (y of the instance along `y`)
const Q = new THREE.Quaternion(), BM = new THREE.Matrix4(), UPY = new THREE.Vector3(0, 1, 0);
function pack(list) {
  const pos = new Float32Array(list.length * 3), quat = new Float32Array(list.length * 4);
  list.forEach((m, i) => {
    const y = new THREE.Vector3(...nrm(m.y)); Q.setFromUnitVectors(UPY, y);
    if (m.roll) Q.multiply(new THREE.Quaternion().setFromAxisAngle(UPY, m.roll));
    pos.set(m.o, i * 3); quat.set([Q.x, Q.y, Q.z, Q.w], i * 4);
  });
  return { pos, quat, n: list.length };
}
void BM;

// ---------- the molecules (nm in their own frames, scaled to units) ----------
// A nuclear pore complex, low detail (its own rings and spokes, not a structure): y out of the nucleus, the origin half way between the two membranes.
// A ring on the cytoplasmic face and one on the nuclear face, eight spokes between them, 120 nm across (Beck & Hurt 2017), a dark channel with a
// central plug (the transporter that real pores show in electron micrographs, drawn as a plug). The membranes themselves are drawn unbroken.
function poreGeo() {
  const parts = [], R = N.PORE_RADIUS * UM, H = (N.GAP / 2) * UM;   // 6.2 units, 1.5 units: the membranes lie at y = +-H
  const ring = (y, r, t) => { const g = new THREE.TorusGeometry(r, t, 4, 10); g.rotateX(Math.PI / 2); g.translate(0, y, 0); return g; };
  parts.push(ring(H + 1.9, R - 1.1, 1.1), ring(-H - 1.9, R - 1.1, 1.1));
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, g = new THREE.CylinderGeometry(0.95, 0.95, 2 * (H + 1.9), 4, 1);
    g.deleteAttribute('uv'); g.rotateY(-a); g.translate(Math.cos(a) * (R - 1.9), 0, Math.sin(a) * (R - 1.9)); parts.push(g);
  }
  // the channel: a dark disc a little inside the nuclear membrane, with a plug of paler material in the middle
  const disc = new THREE.CircleGeometry(2.7, 10); disc.rotateX(-Math.PI / 2); disc.translate(0, -H - 0.5, 0); parts.push(disc);
  const plug = new THREE.IcosahedronGeometry(1.3, 0); plug.translate(0, -H - 0.9, 0); parts.push(plug);
  const shades = parts.map((_, i) => (i === parts.length - 2 ? 0.3 : i === parts.length - 1 ? 1.35 : 1));   // the channel disc dark, the plug paler
  return mergeParts(parts, shades);
}
function mergeParts(list, shades = null) {
  const pos = [], nor = [], col = [], idx = [];
  for (const [gi, g] of list.entries()) {
    const base = pos.length / 3;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, Nn = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Nn.getX(i), Nn.getY(i), Nn.getZ(i)); if (shades) col.push(shades[gi], shades[gi], shades[gi]); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (shades) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  return out;
}
function sphereGeo(detail = 1) { const g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); return g; }
// a nuclear speckle granule (an interchromatin granule): a small bumpy ball; about 25 nm across (drawn without a source for the size)
function granuleGeo() { const g = new THREE.IcosahedronGeometry(1, 0); g.deleteAttribute('uv'); return g; }
// the Cajal body: coiled threads (coilin and the RNAs it holds) in a ball; a thread is about 3 nm to 30 nm across, drawn 8 nm (a stand-in)
function cajalGeo(c, r, rng) {
  const parts = [], ctr = toChild(c);
  for (let s = 0; s < 16; s++) {
    let p = rng.unit().map(x => x * r * 0.5 * UM), dir = rng.unit();
    const pts = [];
    for (let i = 0; i < 34; i++) {
      const u = rng.unit(); dir = nrm([dir[0] + u[0] * 0.9, dir[1] + u[1] * 0.9, dir[2] + u[2] * 0.9]);
      let q = [p[0] + dir[0] * r * UM * 0.13, p[1] + dir[1] * r * UM * 0.13, p[2] + dir[2] * r * UM * 0.13];
      const l = Math.hypot(...q); if (l > r * UM * 0.9) { q = q.map(x => x * r * UM * 0.9 / l); dir = dir.map(x => -x); }
      pts.push(new THREE.Vector3(...q)); p = q;
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.55 * 1.5, 5, false); g.deleteAttribute('uv'); parts.push(g);
  }
  const g = mergeParts(parts);
  g.translate(ctr[0], ctr[1], ctr[2]);
  return g;
}

// ---------- the envelope, and its changes in the Alzheimer's layer ----------
// Frost et al. 2016 (Current Biology) saw invaginations of the nuclear envelope and a disrupted lamina in a tau model of Drosophila and in post-mortem
// Alzheimer's brain (super-resolution microscopy). The variant pushes a few folds of both membranes into the nucleus (the same outline otherwise).
let sitesMemo = null;
function foldSites() {
  if (sitesMemo) return sitesMemo;
  const rng = createRng('nucleus-folds'), out = [];
  for (let tries = 0; tries < 400 && out.length < 5; tries++) {
    const d = nrm(rng.unit());
    if (d[2] > -0.15 || d[2] < -0.95) continue;                    // on the far half, not at the very back
    if (out.some(o => o.d[0] * d[0] + o.d[1] * d[1] + o.d[2] * d[2] > 0.82)) continue;
    out.push({ d, depth: rng.range(0.8, 1.3), width: rng.range(0.45, 0.7) });
  }
  sitesMemo = out;
  return out;
}
// how far (µm) a point of the envelope in direction d (unit, from the centre) is pushed in
export function foldDepth(d) {
  let s = 0;
  for (const f of foldSites()) {
    const ang = Math.acos(Math.min(1, d[0] * f.d[0] + d[1] * f.d[1] + d[2] * f.d[2])) * 5.1;   // µm along the surface
    s += f.depth * Math.exp(-Math.pow(ang / f.width, 4));   // a blunt finger, not a cone
  }
  return s;
}
const dirOf = p => nrm([p[0] - AT[0], p[1] - AT[1], p[2] - AT[2]]);
function envelopeShell(inset, ad, widthSegs = 96, heightSegs = 64) {
  const g = N.shellGeometry(inset, widthSegs, heightSegs);
  if (ad) {
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const p = [P.getX(i), P.getY(i), P.getZ(i)], d = dirOf(p), k = foldDepth(d);
      P.setXYZ(i, p[0] - d[0] * k, p[1] - d[1] * k, p[2] - d[2] * k);
    }
    g.computeVertexNormals(); g.computeBoundingSphere();
  }
  return g;
}

// ---------- one layer ----------
function layerData(layer) {
  const ad = layer === 'ad', sfx = ad ? ':ad' : '';
  const noise = makeNoise3('neuronCell-surface');
  const meshes = [], arrays = [];
  // the two membranes (the parent's shells, same resolution, same colours), the lamina just under the inner one
  const outerG = envelopeShell(0, ad), innerG = envelopeShell(N.GAP, ad), lamG = envelopeShell(N.GAP + 0.011, ad);
  const innerCut = innerG.clone();
  mottle(innerG, 0xffffff, noise, 0.08, 0.7);                                   // the parent's mottle of the lining, same noise at the same places (µm)
  // the lamina is intact in the healthy nucleus; in the variant it is thin and broken, most near the folds (per-vertex 0..1 in the red channel)
  const L = lamG.attributes.position, col = new Float32Array(L.count * 3), dn = makeNoise3('nucleus-lamina-damage');
  for (let i = 0; i < L.count; i++) {
    let v = 1;
    if (ad) { const d = dirOf([L.getX(i), L.getY(i), L.getZ(i)]), near = Math.min(1, foldDepth(d) / 0.8); v = 0.62 - 0.4 * near + 0.25 * dn(d[0] * 5, d[1] * 5, d[2] * 5); v = Math.max(0.08, Math.min(1, v)); }
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  lamG.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const cutsOf = g => cutSegments(g, CLIP);
  const outerU = toUnits(outerG), innerU = toUnits(innerG), lamU = toUnits(lamG), innerCutU = toUnits(innerCut);
  const segs = [...cutsOf(outerU), ...cutsOf(innerCutU)];
  arrays.push({ name: 'cut' + sfx, data: Float32Array.from(segs), itemSize: 4 });
  meshes.push(meshOf('outer' + sfx, cullAbove(outerU)), meshOf('inner' + sfx, cullAbove(innerU)), meshOf('lamina' + sfx, cullAbove(lamU)));
  // the pores: the parent's own (first draws of its stream 'neuronCell-build'), on the shells of this layer
  const pRng = createRng('neuronCell-build');
  const refShell = N.shellGeometry(0);
  const pores = N.nucleusPores(pRng, refShell);
  let list = pores.map(q => ({ p: q.p, n: q.n }));
  if (ad) {
    // follow the folds: the pore keeps its place on the membrane, which has moved in; its axis is the displaced membrane's normal (nearest vertex)
    const P = outerG.attributes.position, Nn = outerG.attributes.normal;
    list = list.map(q => {
      const d = dirOf(q.p), k = foldDepth(d), p = [q.p[0] - d[0] * k, q.p[1] - d[1] * k, q.p[2] - d[2] * k];
      if (k < 0.02) return { p: q.p, n: q.n };
      let best = 0, bd = Infinity;
      for (let i = 0; i < P.count; i++) { const dd = (P.getX(i) - p[0]) ** 2 + (P.getY(i) - p[1]) ** 2 + (P.getZ(i) - p[2]) ** 2; if (dd < bd) { bd = dd; best = i; } }
      return { p, n: [Nn.getX(best), Nn.getY(best), Nn.getZ(best)] };
    });
  }
  const rollRng = createRng('nucleus-pore-roll');
  const placed = list.map(q => ({ o: toChild(q.p), y: q.n, roll: rollRng.range(0, Math.PI / 4) }));
  const kept = placed.filter(m => m.o[2] <= CLIP + 8);
  const pp = pack(kept);
  arrays.push({ name: 'pore:pos' + sfx, data: pp.pos, itemSize: 3 }, { name: 'pore:quat' + sfx, data: pp.quat, itemSize: 4 });
  return { meshes, arrays, segs: segs.length / 4, pores: { all: list, kept: pp.n, placed: kept } };
}

// ---------- the whole build ----------
function build() {
  const healthy = layerData('healthy'), ad = layerData('ad');
  const meshes = [...healthy.meshes, ...ad.meshes], arrays = [...healthy.arrays, ...ad.arrays];
  // the nucleolus: the parent's surface (the same function and noise), the perinucleolar shell round it, the zones that the second cut shows
  const nucG = N.nucleolusGeometry(undefined, CHILD_DETAIL); nucG.translate(...N.NUCLEOLUS.c);   // (the geometry is round the origin; the parent moves the mesh to the nucleolus' place)
  const nuc = toUnits(nucG);
  meshes.push(meshOf('nucleolus', nuc));
  const peri = N.nucleolusGeometry(undefined, CHILD_DETAIL);
  { const P = peri.attributes.position; for (let i = 0; i < P.count; i++) { const d = nrm([P.getX(i), P.getY(i), P.getZ(i)]); P.setXYZ(i, P.getX(i) + d[0] * 0.1, P.getY(i) + d[1] * 0.1, P.getZ(i) + d[2] * 0.1); } peri.computeVertexNormals(); }
  peri.deleteAttribute('color'); peri.translate(...N.NUCLEOLUS.c);
  meshes.push(meshOf('nucleolusShell', toUnits(peri)));
  const zones = N.nucleolusZones().map(z => ({ c: toChild(z.c), rf: z.rf * UM, rd: z.rd * UM }));
  // only the zones that the second cut meets (or lies behind) are drawn: the ones wholly behind the plane would stand out of it like balls
  const drawn = zones.filter(z => z.c[2] + z.rd > NUC_CUT_Z + 0.0 && z.c[2] - z.rd < NUC_CUT_Z + 400);
  const zonePos = Float32Array.from(drawn.flatMap(z => z.c)), zoneR = Float32Array.from(drawn.flatMap(z => [z.rf, z.rd]));
  arrays.push({ name: 'zone:pos', data: zonePos, itemSize: 3 }, { name: 'zone:r', data: zoneR, itemSize: 2 });
  meshes.push(meshOf('zone', sphereGeo(2)));
  // the nuclear pore complex
  meshes.push(meshOf('pore', poreGeo()));
  // the ER: the bridges of the parent's Nissl stacks (the very same funnels) that start at the outer membrane
  const snap = p => N.nucOuterPoint(p[0] - AT[0], p[1] - AT[1], p[2] - AT[2]);
  const bgeos = LAYOUT.er2.flatMap(st => (st.bridges || []).map(b => bridgeGeometry({ ...b, snap }).geometry));
  const bridgeList = LAYOUT.er2.flatMap(st => (st.bridges || []));
  if (bgeos.length) {
    const bm = mergeParts(bgeos.map(g => { g.deleteAttribute('uv'); return g; }));
    meshes.push(meshOf('bridges', cullAbove(toUnits(bm), CLIP + 30)));
  }
  // nuclear speckles: clusters of small granules in the open nucleoplasm
  const sp = N.nuclearSpeckles(), srng = createRng('nucleus-speckle-granules'), gran = [];
  for (const s of sp) {
    const n = Math.round(240 + 900 * s.r), c = toChild(s.c);
    for (let i = 0; i < n; i++) {
      // a blob: granules thin out towards the edge (a few stray ones beyond it), the blob stretched a little
      const u = srng.unit(), k = Math.pow(srng.next(), 0.55) * 1.05;
      const o = [c[0] + u[0] * k * s.r * UM * s.stretch[0], c[1] + u[1] * k * s.r * UM * s.stretch[1], c[2] + u[2] * k * s.r * UM * s.stretch[2]];
      if (o[2] > CLIP + 2) continue;
      gran.push({ o, y: u, roll: srng.range(0, 6.28), s: srng.range(1.1, 1.6) });
    }
  }
  const gp = pack(gran);
  arrays.push({ name: 'gran:pos', data: gp.pos, itemSize: 3 }, { name: 'gran:quat', data: gp.quat, itemSize: 4 }, { name: 'gran:size', data: Float32Array.from(gran.map(g => g.s)), itemSize: 1 });
  meshes.push(meshOf('granule', granuleGeo()));
  const cb = N.cajalBody();
  meshes.push(meshOf('cajal', cajalGeo(cb.c, cb.r, createRng('nucleus-cajal-threads'))));
  // the chromatin volume and the chromosome territories, packed as an atlas of 64 slices of 64 x 64: red = density (healthy), green = density
  // (Alzheimer's), blue = territory (255 outside), alpha = 255
  const vol = N.sampleVolume(), n = vol.n, tiles = 8, W = n * tiles, data = new Uint8Array(W * W * 4);
  for (let k = 0; k < n; k++) {
    const tx = k % tiles, ty = Math.floor(k / tiles);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = ((ty * n + j) * W + tx * n + i) * 4, v = i + n * (j + n * k);
      data[o] = vol.healthy[v]; data[o + 1] = vol.ad[v]; data[o + 2] = vol.territory[v]; data[o + 3] = 255;
    }
  }
  const textures = [{ name: 'volume', width: W, height: W, data, codec: 'image' }];

  const parts = [
    { id: 'nucleus', objects: ['inner'] },
    { id: 'envelope', objects: ['outer', 'rim'] },
    { id: 'lamina', objects: ['lamina'] },
    { id: 'pores', objects: ['pore'] },
    { id: 'er', objects: ['bridges'] },
    { id: 'chromatin', objects: ['inner'] },
    { id: 'territories', objects: ['inner'] },
    { id: 'nucleolus', objects: ['nucleolus', 'nucleolusShell'] },
    { id: 'fibrillar', objects: ['zoneDfc', 'zone'] },
    { id: 'speckles', objects: ['granule'] },
    { id: 'cajal', objects: ['cajal'] },
  ];
  const T = N.territories();
  const palette = T.items.map(it => {
    const hue = (GENE_ORDER_HUE(it.chr)), l = it.copy ? 0.62 : 0.5;
    return '#' + new THREE.Color().setHSL(hue, 0.55, l).getHexString();
  });
  const extra = {
    colors: COLORS, clip: r6(CLIP), duration: DURATION, nucleolusCutZ: r6(NUC_CUT_Z),
    anchor: { at: AT.map(r6) },
    volume: { n, tiles, half: r6(vol.half * UM) },
    palette,
    sizes: { membrane: N.MEMBRANE * 1000, gap: N.GAP * 1000, lamina: N.LAMINA * 1000, laminFilament: N.LAMIN_FILAMENT * 1000, pore: 2 * N.PORE_RADIUS * 1000, nucleolus: 2 * N.NUCLEOLUS.r * 1000 },
    counts: { pores: healthy.pores.kept, poresAll: healthy.pores.all.length, poresAd: ad.pores.kept, zones: drawn.length, zonesAll: zones.length, speckles: sp.length, granules: gp.n, bridges: bridgeList.length, cutSegments: healthy.segs, territories: T.items.length },
    territories: T.items.map(it => ({ id: it.id, chr: it.chr, bp: it.bp, volume: r6(it.volume), fraction: r6(it.fraction), share: r6(it.share), c: it.c.map(r6) })),
    cajal: { c: cb.c.map(r6), r: cb.r },
    tint: { in0: 6.8, in1: 7.9, out0: 13.2, out1: 14.0 },   // the territories are in place when the second step starts (8 to 14 s) and fade out at its end
    cutSweep: { start: 20.4, end: 21.9 },          // the nucleolus' own cut sweeps in during the last seconds of the third step, so that the fourth starts with it open
  };
  return { meshes, arrays, textures, parts, extra, healthy, ad, drawn, sp, cb, T };
}
// one hue per chromosome (the two copies of a chromosome share it and differ in lightness)
function GENE_ORDER_HUE(chr) { const keys = Object.keys(N.CHROMOSOME_LENGTH); return (keys.indexOf(chr) * 0.618034) % 1; }

// ---------- where the steps look (scene units) ----------
function focusSpots(g) {
  const pores = g.healthy.pores.placed;
  // the first step looks at a stretch of the rim (the cut edge of the envelope) that has a bridge to the rough ER just behind the plane, a pore
  // that the cut runs through (its profile shows) and the lamina: the bridge whose mouth is nearest to the plane, on the left half of the outline
  const bridges = LAYOUT.er2.flatMap(st => (st.bridges || []).map(b => ({ p: toChild(b.p0) })));
  const bridge = bridges.filter(b => b.p[0] < 0).sort((a, c) => Math.abs(a.p[2] - CLIP) - Math.abs(c.p[2] - CLIP))[0] || bridges[0];
  let cutPore = null;
  for (const q of pores) {
    const dz = Math.abs(q.o[2] - CLIP);
    if (dz > 3 || Math.abs(q.y[2]) > 0.3) continue;
    const score = dz * 6 + Math.abs(q.y[2]) * 4 + 0.02 * Math.hypot(q.o[0] - bridge.p[0], q.o[1] - bridge.p[1]);
    if (!cutPore || score < cutPore.score) cutPore = { score, o: q.o, y: q.y };
  }
  const rimAt = [(bridge.p[0] + cutPore.o[0]) / 2, (bridge.p[1] + cutPore.o[1]) / 2, CLIP - 5];
  // a patch of pores on the far wall, looking along the parent's viewing direction
  let patch = null;
  for (const q of pores) {
    const w = Math.hypot(q.o[0] - 80, q.o[1] + 40) + (q.y[2] > -0.8 ? 400 : 0);
    if (!patch || w < patch.w) patch = { w, o: q.o, y: q.y };
  }
  const nuc = toChild(N.NUCLEOLUS.c);
  const cb = toChild(g.cb.c);
  // points on the nucleolus' section (the plane of its own cut) that are clear of every fibrillar centre and its shell: one in the middle band for the
  // granular component, one in the upper part for the label of the whole nucleolus (they must not sit under the caption)
  const Rn = N.NUCLEOLUS.r * UM, clearOf = (x, y) => Math.min(...g.drawn.map(z => { const dz = NUC_CUT_Z - z.c[2], rs = Math.sqrt(Math.max(0, z.rd * z.rd - dz * dz)); return Math.hypot(x - z.c[0], y - z.c[1]) - rs; }));
  const best = (r, a0, a1) => { let w = null; for (let k = 0; k <= 36; k++) { const a = a0 + (a1 - a0) * k / 36, x = nuc[0] + Math.cos(a) * r, y = nuc[1] + Math.sin(a) * r, m = clearOf(x, y); if (!w || m > w.m) w = { m, p: [x, y, NUC_CUT_Z] }; } return w.p; };
  const gcAt = best(0.45 * Rn, 0.35, Math.PI - 0.35), nucAt = best(0.8 * Rn, 0.35, Math.PI - 0.35);
  // the lamina and the packed layer at the rim, beside the nucleolus' side: a point of the inner wall in the direction of the nucleus' left rim
  const rimDir = nrm([-1, 0.35, -0.25]), wallP = N.nucOuterPoint(rimDir[0], rimDir[1], rimDir[2]);
  const rim = toChild([wallP[0] - rimDir[0] * (N.GAP + 0.1), wallP[1] - rimDir[1] * (N.GAP + 0.1), wallP[2] - rimDir[2] * (N.GAP + 0.1)]);
  // a speckle in view (nearest the middle among those behind the cut)
  const spk = g.sp.slice().sort((a, b) => Math.hypot(a.c[0] - AT[0], a.c[1] - AT[1]) - Math.hypot(b.c[0] - AT[0], b.c[1] - AT[1]))[0];
  // the fold nearest the middle of the picture, for the Alzheimer's view of the first step: the point on the pushed-in wall
  const fs = foldSites().slice().sort((a, c) => Math.hypot(a.d[0], a.d[1]) - Math.hypot(c.d[0], c.d[1]))[0];
  const fp = N.nucOuterPoint(fs.d[0], fs.d[1], fs.d[2]), fd = foldDepth(fs.d);
  const fold = toChild([fp[0] - fs.d[0] * (fd + N.GAP), fp[1] - fs.d[1] * (fd + N.GAP), fp[2] - fs.d[2] * (fd + N.GAP)]);
  return {
    fold: fold.map(r6),
    cutPore: cutPore.o.map(r6), cutPoreAxis: cutPore.y.map(r6), bridge: bridge.p.map(r6), rimAt: rimAt.map(r6),
    nucleolusCajal: nuc.map((v, i) => r6(0.62 * v + 0.38 * cb[i])),
    patch: patch.o.map(r6), patchAxis: patch.y.map(r6),
    nucleolus: nuc.map(r6), gcAt: gcAt.map(r6), nucAt: nucAt.map(r6), cajal: cb.map(r6), rim: rim.map(r6), speckle: toChild(spk.c).map(r6), speckleR: spk.r,
  };
}

// ---------- the place descriptor ----------
function placeDescriptor(g) {
  const sp = focusSpots(g);
  const spot = (at, dist) => ({ at, r: dist / 9.2 });
  const timeline = {
    duration: DURATION,
    title: 'Inside the nucleus',
    steps: attachKnowledge('nucleus', [
      { id: 'envelope', t0: 0, t1: 8, title: 'Two membranes, pores and the lamina',
        text: 'The nucleus is wrapped in two membranes, each a lipid bilayer about 5 nm thick, with a gap between them (drawn 30 nm wide). The outer one carries on into the rough ER: the funnels where the two join are the start of the Nissl stacks of the cell. Nuclear pore complexes, about 120 nm across, pierce both membranes; the ring and spoke shapes are our own low-detail stand-ins, and the membranes are drawn unbroken at the pores. Just under the inner membrane lies the nuclear lamina, a meshwork of 3.5 nm lamin filaments in a layer about 14 nm thick (Turgay et al. 2017).',
        ad: 'In tau models and in post-mortem Alzheimer\'s brain the envelope is folded into the nucleus and the lamina is disrupted (Frost et al. 2016: seen in Drosophila neurons and, by super-resolution microscopy, in human brain tissue). This layer folds the envelope inward in five places and breaks up the lamina; how often a single neuron looks like this is uncertain.',
        highlight: ['envelope', 'pores', 'lamina', 'er'], focusOn: [spot(sp.rimAt, Math.max(420, 2.1 * Math.hypot(sp.bridge[0] - sp.cutPore[0], sp.bridge[1] - sp.cutPore[1])))], focusOnAd: [spot([0, 0, CLIP - 100], 1500)],
        labels: [
          { part: 'envelope', text: 'two membranes (5 nm each)\nwith a 30 nm gap', side: -1, up: 1 },
          { part: 'pores', text: 'nuclear pore complex (about 120 nm)', side: 1, up: 1 },
          { part: 'lamina', text: 'lamina: a meshwork of filaments, 14 nm thick', side: -1, up: -1 },
          { part: 'er', text: 'the outer membrane carries on\ninto the rough ER', side: 1, up: -1, layer: 'healthy' },
          { part: 'envelope', text: 'folds of the envelope pushed in,\nlamina broken up (uncertain)', side: 1, up: -1, layer: 'alzheimers' },
        ] },
      { id: 'territories', t0: 8, t1: 14, title: 'Every chromosome has its own territory',
        text: 'The 46 chromosomes do not mix: each fills its own region of the nucleus, a chromosome territory, with a volume in proportion to the length of its chromosome (here the lengths of the human reference genome, from 47 to 249 million base pairs). Gene-rich chromosomes tend to lie nearer the middle and gene-poor ones near the rim (Cremer & Cremer 2010; Bolzer et al. 2005 found that in flat nuclei size matters most). The colours here are for telling territories apart; real chromosomes are not coloured, and the positions are a seeded sample.',
        ad: 'The territories are drawn as in the healthy nucleus: the sources describe changes in packing and in the lamina, not a reshuffling of territories.',
        highlight: ['territories'], focusOn: [spot([0, 0, CLIP - 100], 1650)],
        labels: [
          { part: 'territories', at: sp.rim, text: 'one chromosome territory', side: -1, up: 1 },
          { part: 'territories', text: 'its pair: the other copy\nhas its own territory', side: 1, up: -1 },
          { part: 'nucleus', text: 'about 10 µm across', side: 1, up: 1 },
        ] },
      { id: 'chromatin', t0: 14, t1: 22, title: 'Packed and open chromatin',
        text: 'Inside a territory the DNA is wound with proteins into chromatin. Tightly packed chromatin (heterochromatin, mostly switched off, darker) lines the nucleus just under the lamina and wraps the nucleolus; open chromatin (euchromatin, being read, paler) fills most of a neuron\'s nucleus. The fine grain is a stand-in for clumps of nucleosomes, not molecules at true places. Nuclear speckles, clusters of small granules rich in splicing machinery, sit in the open stretches between chromatin domains (Spector & Lamond 2011).',
        // TODO(chromatin level): link this step to the `chromatin` level ("See the chromatin fibre ›") when that level is registered.
        ad: 'In tau models and in Alzheimer\'s brain, heterochromatin is lost: the packed layer under the lamina and the rings round the nucleolus thin out (Frost et al. 2014: tau transgenic flies and mice, and human brain). Drawn here as thinner, patchier layers and fewer dense clumps; the amount in a single neuron is uncertain.',
        highlight: ['chromatin', 'speckles'], focusOn: [spot(sp.rim, 560)],
        labels: [
          { part: 'chromatin', at: sp.rim, text: 'packed chromatin (heterochromatin)\nunder the lamina', side: -1, up: 1 },
          { part: 'chromatin', text: 'open chromatin (euchromatin)', side: -1, up: -1 },
          { part: 'speckles', text: 'nuclear speckle', side: 1, up: 1, layer: 'healthy' },
          { part: 'chromatin', text: 'thinner packed layer\n(uncertain how much)', side: 1, up: 1, layer: 'alzheimers' },
        ] },
      { id: 'nucleolus', t0: 22, t1: 27, title: 'The nucleolus makes the parts of ribosomes',
        text: 'The nucleolus, here about 2.6 µm across, is where ribosome parts are made. It forms round the genes for ribosomal RNA and has three zones (Boisvert et al. 2007): pale fibrillar centres, each wrapped in a dark shell of dense fibrillar component where the RNA is made, in a granular component where the parts are put together. A second cut, through its middle, opens it. Packed chromatin wraps its surface. A Cajal body, a ball of coiled threads, lies beside it (Gall 2000).',
        ad: 'Drawn as in the healthy nucleus, but with a thinner packed ring (Frost et al. 2014, tauopathy mice; uncertain for one neuron).',
        highlight: ['nucleolus', 'fibrillar', 'cajal'], focusOn: [spot(sp.nucleolusCajal, 600)],
        labels: [
          { part: 'nucleolus', text: 'nucleolus (about 2.6 µm)', side: -1, up: 1 },
          { part: 'fibrillar', text: 'fibrillar centre in a dark shell\nof dense fibrillar component', side: 1, up: 1 },
          { part: 'nucleolus', at: sp.nucleolus, text: 'granular component', side: 1, up: -1 },
          { part: 'cajal', text: 'Cajal body', side: -1, up: -1 },
        ] },
      { id: 'pores', t0: 27, t1: 30, title: 'Traffic through the pores',
        text: 'Everything that goes in or out of the nucleus goes through the pores: proteins made in the cytoplasm go in, messenger RNA copies of genes and the new ribosome parts go out. Each pore complex handles traffic in both directions; the picture shows the pores, not single moving molecules.',
        ad: 'Tau can bind the proteins of the pore and disturb its traffic in tau-transgenic mice and in human Alzheimer\'s brain (Eftekharzadeh et al. 2018). The pores are drawn the same here: the change is in how they work, not in how they look.',
        highlight: ['pores', 'lamina'], focusOn: [spot(sp.patch, 150)], viewDir: nrm(sp.patchAxis.map(v => -v)).map(r6),
        labels: [
          { part: 'pores', text: 'nuclear pore complex:\nthe only gate in the envelope', side: -1, up: 1 },
          { part: 'pores', text: 'messenger RNA and ribosome parts go out,\nproteins come in', side: 1, up: -1 },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  return {
    id: 'nucleus', name: 'Inside the nucleus', parent: 'neuronCell', layers: true,
    text: 'The nucleus of the neuron from "Inside a neuron", about 10 µm across, cut by the same plane and at true size: the membranes are 5 nm thick, the pores 120 nm wide. It is the same nucleus, with the same pores, the same nucleolus and the same colours, now in detail: the lamina under the envelope, 46 chromosome territories, packed and open chromatin, the three zones of the nucleolus, speckles and a Cajal body. The fine grain of the chromatin is a stand-in for clumps of nucleosomes, not molecules at true positions.',
    what: 'the nucleus cut open: lilac wall with the envelope at its edge, small rings (the nuclear pores) in it, a grainy blue-grey texture that is darker where chromatin is packed (a thin layer at the rim and a ring round the nucleolus) and paler where it is open, and the dark purple nucleolus. In the second step each chromosome territory takes its own tint.',
    legend: { title: 'Colours', items: [[hex(COLORS.lining), 'nucleoplasm and inner membrane (the parent\'s lilac)'], [hex(COLORS.chromatin), 'packed chromatin (the parent\'s dark blue-grey)'], [hex(COLORS.euchromatin), 'open chromatin (paler)'], [hex(COLORS.nucleolus), 'nucleolus (the parent\'s purple)'], [hex(COLORS.outer), 'outer membrane'], [hex(COLORS.rim), 'membrane cut edge'], [hex(COLORS.pore), 'nuclear pore complex']] },
    regions: [],
    span: VIEWS.nucleus.span,
    camera: { ...VIEWS.nucleus.camera, minDist: 6, maxDist: 4400 },
    limits: { minAzimuth: -2.6, maxAzimuth: 2.6, minPolar: 0.3, maxPolar: 2.7 },
    anchor: anchorFor('neuronCell', 'nucleus', NUCLEUS_ANCHOR.at),
    fitWidth: 1300,
    timeline,
    link: { id: 'neuronCell', label: 'See the whole cell ›' },
  };
}

export function generate() {
  const g = build();
  g.extra.spots = focusSpots(g);
  const place = placeDescriptor(g);
  return { place, meshes: g.meshes, textures: g.textures, arrays: g.arrays, parts: g.parts, extra: g.extra };
}

// (for the tests)
export { layerData, focusSpots, foldSites, CLIP, NUC_CUT_Z };
