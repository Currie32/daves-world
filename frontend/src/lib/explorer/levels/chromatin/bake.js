// Level "Chromatin" (a patch of the nucleus at the edge of a packed domain, at true size: the 10 nm fibre, a chain of nucleosomes) as a level package: this
// file runs the generators once, in Node, and returns the scene as buffers (levels/bake.js encodes them). The browser never runs this code;
// levels/chromatin/runtime.js builds the three.js objects from the decoded package.
//
// 1 unit = 1 nm. The scene is built in the PARENT's own axes (no rotation): the origin is the anchor (levels/chromatin/anchor.js), a spot on the nucleus' cut
// plane (z = 0) 190 nm inside the inner nuclear membrane, which runs down the left side of the picture with the lamina under it.
//
// The chain (kit/chromatin.js, seeded): about 4,000 nucleosomes in strands, each an 11 x 5.5 nm disc (nucleosome.disc()) wrapped by 1.65 turns of a 2 nm
// DNA tube along the very path the nucleosome level draws, joined by straight linker DNA; the packing follows the nucleus's own density field
// (kit/nucleus.js chromatinDensity) with clutches; one nucleosome-depleted region (150 base pairs of free DNA) between the -1 and the +1 nucleosome of a
// gene, an evenly spaced array of nucleosomes downstream of it with RNA polymerase II on a stretch of free DNA, and two cohesin rings, each holding two
// stretches of DNA at the base of a loop with CTCF bound beside it. Hidden rule: nothing here is made up per level, every nucleosome of the nucleosome
// level's neighbourhood is a nucleosome of this chain (levels/nucleosome/anchor.js).
//
// Drawn without a source for the exact figure (said in the text): the packing reached (jams at about 20 percent of the volume, less than ChromEMT's 12 to
// 52 percent), the width of the scatter of linker lengths, the 150 base pairs of the NDR, the sizes and shapes of cohesin, CTCF and RNA polymerase II
// (low-detail stand-ins), the length of the RNA, the colours (below).
//
// Colours: the nucleosome level's (the DNA's terracotta, the histones' own hues) blended towards the parent's chromatin colours (kit of the nucleus level:
// PARENT.chromatin 0x56628f packed, PARENT.euchromatin 0x9aa3cc open) by the local packing, then towards the nucleoplasm's lilac (PARENT.nucLining) with
// depth, so that from a distance the chain's tone is the parent's (a dark blue-grey where it is packed, paler where it is open, on lilac) and from near it
// is the DNA's and histones' own. That is a choice, not a measurement: ChromEMT's pictures are grey.
import * as THREE from 'three';
import { attachKnowledge } from '../../../../knowledge/steps.js';
import { VIEWS, anchorFor } from '../../places/layout.js';
import { COL as PARENT } from '../../places/neuronCell.js';
import { sourceRefs } from '../refs.js';
import { DNA_COLORS, HISTONE_COLORS } from '../../kit/atomStyle.js';
import { makeNoise3 } from '../../kit/noise.js';
import { lumpGeometry } from '../../kit/organelles.js';
import { GEOM } from '../../kit/nucleosome.js';
import { wrapPoints, mv, DISC, RING, POL, CTCF_R, NDR_BP, REPEAT_BP, LINKER_MEAN, pairPoint } from '../../kit/chromatin.js';
import { nucDist, GAP, LAMINA, MEMBRANE, LAMIN_FILAMENT } from '../../kit/nucleus.js';
import { getChain, getBaseChain, isVisible, BOX, FIELD, PACKING, REACH, AT_UM, toUm, toNucleusUnits, CLIP, PLUS1_AT, densityAt } from './anchor.js';

const DURATION = 36;
const TAIL_DRAWN = 12;   // base pairs of a free end that are drawn
const STEPS = { fibre: [0, 9], packed: [9, 18], loops: [18, 27], gene: [27, 36] };
const hex = c => '#' + new THREE.Color(c).getHexString();
const r6 = x => Math.round(x * 1e6) / 1e6;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- colours ----------
const mean3 = cs => cs.map(c => new THREE.Color(c)).reduce((s, c) => [s[0] + c.r / cs.length, s[1] + c.g / cs.length, s[2] + c.b / cs.length], [0, 0, 0]);
export const COLORS = {
  chromatin: PARENT.chromatin, euchromatin: PARENT.euchromatin, lining: PARENT.nucLining, outer: PARENT.nucOuter,
  ...HISTONE_COLORS, ...DNA_COLORS,
  inm: 0xb9aedc, lamina: 0xf4f1fa,
  cohesin: 0x4f8b6b, ctcf: 0xd08a2e, pol: 0x8b4f7d, rna: 0x3f8f9a,
};
// the nucleosome level's own colours, as linear-ish rgb triples
export const OWN_CORE = mean3([COLORS.H3, COLORS.H4, COLORS.H2A, COLORS.H2B]);
export const OWN_DNA = mean3([COLORS.phosphate1, COLORS.sugar1, COLORS.phosphate2, COLORS.sugar2]);
const rgb = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const mix = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
const parentTone = d => mix(rgb(COLORS.euchromatin), rgb(COLORS.chromatin), smooth(0.25, 0.8, d));
// the colour of a nucleosome part at packing d and depth z (nm, negative behind the cut): its own colour, blended with the parent's tone, then with the
// nucleoplasm with depth (a haze: far chromatin is paler, as in a thick section)
export const BLEND = { core: 0.58, dna: 0.4, depth: 0.5 };
// the depth haze: the runtime mixes every pixel towards the nucleoplasm's lilac by how far below the cut plane it lies (levels/chromatin/runtime.js), from nothing at
// the cut face (z = HAZE.z0) to all of it at HAZE.z1, and sideways towards the edges of FIELD; so the baked colours here carry no depth (z = 0)
export const HAZE = { z0: -8, z1: -105, x0: 300, x1: 400, y0: 170, y1: 230 };
export function toneOf(own, w, d, z) {
  const t = mix(own, parentTone(d), w);
  return mix(t, rgb(COLORS.lining), BLEND.depth * smooth(0, 125, -z));
}

// ---------- geometry helpers: plain arrays, many small pieces into one mesh ----------
export class MeshBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; }
  get count() { return this.P.length / 3; }
  // a tube along `pts` (arrays of [x, y, z]) with radius r, `radial` sides, colour (array or function of the point index), optional end caps; parallel-transport frames
  tube(pts, r, radial, col, { caps = true, closed = false } = {}) {
    const n = pts.length; if (n < 2) return;
    const base = this.count, tans = pts.map((p, i) => unit(sub(pts[Math.min(n - 1, i + 1)] || pts[(i + 1) % n], pts[Math.max(0, i - 1)] || pts[(i - 1 + n) % n])));
    if (closed) { for (let i = 0; i < n; i++) tans[i] = unit(sub(pts[(i + 1) % n], pts[(i - 1 + n) % n])); }
    let nrm = unit(cross(tans[0], Math.abs(tans[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    for (let i = 0; i < n; i++) {
      if (i) { const ax = cross(tans[i - 1], tans[i]), s = len(ax); if (s > 1e-9) { const u = scl(ax, 1 / s), c = dot(tans[i - 1], tans[i]); nrm = add(add(scl(nrm, c), scl(cross(u, nrm), s)), scl(u, dot(u, nrm) * (1 - c))); } }
      nrm = unit(sub(nrm, scl(tans[i], dot(nrm, tans[i]))));
      const bin = cross(tans[i], nrm), cc = typeof col === 'function' ? col(i) : col, rr = typeof r === 'function' ? r(i) : r;
      for (let j = 0; j < radial; j++) {
        const a = j / radial * Math.PI * 2, nn = add(scl(nrm, Math.cos(a)), scl(bin, Math.sin(a)));
        this.P.push(pts[i][0] + nn[0] * rr, pts[i][1] + nn[1] * rr, pts[i][2] + nn[2] * rr); this.N.push(nn[0], nn[1], nn[2]); this.C.push(cc[0], cc[1], cc[2]);
      }
    }
    for (let i = 0; i < n - 1 + (closed ? 1 : 0); i++) for (let j = 0; j < radial; j++) {
      const a = base + i * radial + j, b = base + i * radial + (j + 1) % radial, c = base + ((i + 1) % n) * radial + j, d = base + ((i + 1) % n) * radial + (j + 1) % radial;
      this.I.push(a, c, b, b, c, d);
    }
    if (caps && !closed) for (const [i, flip] of [[0, true], [n - 1, false]]) {
      const c = this.count, t = tans[i], cc = typeof col === 'function' ? col(i) : col;
      this.P.push(...pts[i]); this.N.push(t[0] * (flip ? -1 : 1), t[1] * (flip ? -1 : 1), t[2] * (flip ? -1 : 1)); this.C.push(cc[0], cc[1], cc[2]);
      for (let j = 0; j < radial; j++) { const a = base + i * radial + j, b = base + i * radial + (j + 1) % radial; if (flip) this.I.push(c, b, a); else this.I.push(c, a, b); }
    }
  }
  // a lumpy ellipsoid: centre c, three axes (unit vectors) with half sizes rs, noise amount
  lump(c, axes, rs, col, noise, amount = 0.14, detail = 2) {
    const g = lumpGeometry(1, noise, { detail, amount, freq: 1.3 }), P = g.attributes.position, N = g.attributes.normal, I = g.index.array, base = this.count;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = add(add(add(c, scl(axes[0], x * rs[0])), scl(axes[1], y * rs[1])), scl(axes[2], z * rs[2]));
      this.P.push(...q);
      // the normal of an ellipsoid: the gradient, (x / a^2, ...) in the axes' frame (the lumps' own normals are used for the bumps)
      const nx = N.getX(i) / rs[0], ny = N.getY(i) / rs[1], nz = N.getZ(i) / rs[2], nn = unit(add(add(scl(axes[0], nx), scl(axes[1], ny)), scl(axes[2], nz)));
      this.N.push(...nn); this.C.push(col[0], col[1], col[2]);
    }
    const det = dot(axes[0], cross(axes[1], axes[2])) < 0;   // a left-handed set of axes mirrors the shape: turn the triangles round
    for (let t = 0; t < I.length; t += 3) { if (det) this.I.push(base + I[t], base + I[t + 2], base + I[t + 1]); else this.I.push(base + I[t], base + I[t + 1], base + I[t + 2]); }
    g.dispose();
  }
  mesh(name) { return { name, position: new Float32Array(this.P), normal: new Float32Array(this.N), color: new Float32Array(this.C), index: new Uint32Array(this.I) }; }
}

// natural-frame meshes of one nucleosome (the instanced ones): the octamer as a rounded cylinder, the wrapped DNA as a 2 nm tube, H1 as a small blob
export function coreMesh(seg = 9, fine = false, lo = false) {
  const noise = makeNoise3('chromatin-core'), b = new MeshBuilder(), prof = lo ? [[0, -2.5], [3.4, -2.5], [3.4, 2.5], [0, 2.5]] : fine
    ? [[0, -2.5], [1.2, -2.5], [2.4, -2.5], [2.95, -1.9], [3.25, -1.2], [3.42, -0.6], [3.45, 0], [3.42, 0.6], [3.25, 1.2], [2.95, 1.9], [2.4, 2.5], [1.2, 2.5], [0, 2.5]]
    : [[0, -2.5], [2.4, -2.5], [3.25, -1.2], [3.45, 0], [3.25, 1.2], [2.4, 2.5], [0, 2.5]];
  const P = [], I = [];
  for (const [r, z] of prof) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, k = 1 + 0.07 * noise(Math.cos(a) * 1.2 + 4, Math.sin(a) * 1.2, z * 0.4); P.push([r * k * Math.cos(a), r * k * Math.sin(a), z]); }
  const rows = prof.length;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, c = i * seg + (j + 1) % seg, d = (i + 1) * seg + j, e = (i + 1) * seg + (j + 1) % seg; I.push(a, c, d, c, e, d); }
  // flat shading would be cheaper but smooth normals read better at this size: computed from the triangles
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setIndex(I); g.computeVertexNormals();
  // a faint hint of the four histones' own hues (the nucleosome level's palette) on the octamer: H3 round the dyad, H4 opposite, H2A and H2B on the two faces
  const hue = h => rgb(HISTONE_COLORS[h]), col = [];
  for (const [r, z] of prof) for (let j = 0; j < seg; j++) {
    const a = j / seg * Math.PI * 2, face = Math.abs(z) > 1.8 && r > 0.1;
    const h = face ? ((j + (z > 0 ? 0 : 1)) % 2 ? 'H2A' : 'H2B') : (Math.cos(a) > 0.2 ? 'H3' : 'H4'), t = mix([1, 1, 1], hue(h), 0.22), m = 0.9 + 0.2 * noise(Math.cos(a) * 1.7 + 8, Math.sin(a) * 1.7, z * 0.6);
    col.push(t[0] * m, t[1] * m, t[2] * m);
  }
  const out = { name: lo ? 'corelo' : 'core', position: g.attributes.position.array, normal: g.attributes.normal.array, color: new Float32Array(col), index: new Uint32Array(g.index.array) };
  void b; return out;
}
export function wrapMesh(every = 10, radial = 5, name = 'wrap') {
  const pts = wrapPoints(), pick = [];
  for (let i = 0; i < pts.length; i += every) pick.push(pts[i]);
  if ((pts.length - 1) % every) pick.push(pts[pts.length - 1]);
  const b = new MeshBuilder(); b.tube(pick, 1.0, radial, [1, 1, 1], { caps: true });
  return { name, position: new Float32Array(b.P), normal: new Float32Array(b.N), index: new Uint32Array(b.I) };
}
function h1Mesh() {
  const b = new MeshBuilder(), noise = makeNoise3('chromatin-h1');
  b.lump([GEOM.radius + 2.6, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [2.0, 2.1, 1.7], [1, 1, 1], noise, 0.16, 1);
  return { name: 'h1', position: new Float32Array(b.P), normal: new Float32Array(b.N), index: new Uint32Array(b.I) };
}

// ---------- the nuclear envelope and the lamina along the left side ----------
// the x (nm) at which the nucleus' signed distance equals `d` (µm, negative inside) along the line (·, y, z): by bisection
function wallX(y, z, d) {
  let lo = -420, hi = 160;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, q = toUm([m, y, z]); if (nucDist(q[0], q[1], q[2]) > d) lo = m; else hi = m; }   // (nucDist grows outwards, to the left here)
  return (lo + hi) / 2;
}
const Y_RANGE = [-215, 215], Z_RANGE = [-135, 6], STEP = 9;
function sheet(builder, d0, col, thick) {
  // a membrane: two surfaces (nucDist = d0 and d0 - thick, in µm), a quad grid each, double sided by being closed along the borders
  const ys = [], zs = []; for (let y = Y_RANGE[0]; y <= Y_RANGE[1] + 0.1; y += STEP) ys.push(y); for (let z = Z_RANGE[0]; z <= Z_RANGE[1] + 0.1; z += STEP) zs.push(z);
  const base = builder.count;
  for (const dd of [d0, d0 - thick]) for (const z of zs) for (const y of ys) { builder.P.push(wallX(y, z, dd), y, z); builder.N.push(1, 0, 0); builder.C.push(col[0], col[1], col[2]); }
  const W = ys.length, Hh = zs.length, at = (s, i, j) => base + s * W * Hh + j * W + i;
  for (let s = 0; s < 2; s++) for (let j = 0; j < Hh - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = at(s, i, j), b = at(s, i + 1, j), c = at(s, i, j + 1), e = at(s, i + 1, j + 1);
    if (s === 0) builder.I.push(a, b, c, b, e, c); else builder.I.push(a, c, b, b, c, e);
  }
  // normals from the grid
  const P = builder.P;
  for (let s = 0; s < 2; s++) for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const g = (ii, jj) => { const k = at(s, Math.max(0, Math.min(W - 1, ii)), Math.max(0, Math.min(Hh - 1, jj))) * 3; return [P[k], P[k + 1], P[k + 2]]; };
    const du = sub(g(i + 1, j), g(i - 1, j)), dv = sub(g(i, j + 1), g(i, j - 1)); let n = unit(cross(du, dv)); if (n[0] < 0) n = scl(n, -1);
    const k = at(s, i, j) * 3; const f = s === 0 ? 1 : -1; builder.N[k] = n[0] * f; builder.N[k + 1] = n[1] * f; builder.N[k + 2] = n[2] * f;
  }
}
function laminaMesh() {
  // lamin filaments, 3.5 nm across, in a layer 14 nm thick just inside the inner membrane: a meshwork of roughly perpendicular lines about 45 nm apart,
  // two sub-layers, each line wavy and some missing (the filaments cover about half the surface: Turgay 2017)
  const rng = makeNoise3('chromatin-lamina'), b = new MeshBuilder(), col = rgb(COLORS.lamina), d0 = -(GAP + MEMBRANE);
  let seed = 0;
  const rnd = () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; };
  seed = 12345;
  const line = (alongY, fixed, depth) => {
    const pts = []; const [a0, a1] = alongY ? Y_RANGE : Z_RANGE;
    for (let s = a0; s <= a1 + 0.1; s += 6) {
      const wob = 5 * rng(fixed * 0.03, s * 0.02, depth * 0.1) + 3 * rng(fixed * 0.1 + 4, s * 0.07, depth);
      const y = alongY ? s : fixed + wob, z = alongY ? fixed + wob : s;
      pts.push([wallX(y, z, d0 - depth / 1000) + 0.01, y, z]);
    }
    b.tube(pts, LAMIN_FILAMENT * 500, 6, col, { caps: true });
  };
  for (const [depth, off] of [[5.5, 0], [12, 20]]) {
    for (let z = Z_RANGE[0] + off; z < Z_RANGE[1]; z += 44) if (rnd() > 0.2) line(true, z + (rnd() - 0.5) * 10, depth);
    for (let y = Y_RANGE[0] + off; y < Y_RANGE[1]; y += 44) if (rnd() > 0.2) line(false, y + (rnd() - 0.5) * 10, depth);
  }
  return b.mesh('lamina');
}
// the nucleoplasm behind the chromatin: one flat wall far below the field, in the parent's lilac, from the lamina to the right and far past every edge; the runtime
// draws it unlit and mixes everything above it towards the same colour with depth (HAZE), so it is never seen as a wall
function backdropMesh() {
  const b = new MeshBuilder(), col = rgb(COLORS.lining), z = BOX.min[2] - 30;
  const ys = []; for (let y = -3000; y <= 3000.1; y += y > -260 && y < 260 ? 12 : 140) ys.push(y);
  for (const y of ys) { const x0 = wallX(Math.max(-215, Math.min(215, y)), z, -(GAP + MEMBRANE + LAMINA)); b.P.push(x0, y, z, 6000, y, z); b.N.push(0, 0, 1, 0, 0, 1); b.C.push(...col, ...col); }
  for (let i = 0; i < ys.length - 1; i++) { const a = i * 2; b.I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  return b.mesh('backdrop');
}

// ---------- the molecules that are not nucleosomes: our own low-detail stand-ins ----------
function ringMeshes(rings) {
  const b = new MeshBuilder(), noise = makeNoise3('chromatin-cohesin'), col = rgb(COLORS.cohesin), deep = mix(col, [0, 0, 0], 0.2);
  for (const R of rings) {
    const e1 = R.e1, e2 = cross(R.a, R.e1), pts = [];
    // two rods (SMC proteins with 45 nm coiled coils) meet at the hinge and are closed by their heads and a kleisin: a ring, slightly oval, with bumps
    for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2, rr = R.radius * (1 + 0.08 * Math.cos(2 * a)); pts.push(add(R.c, add(scl(e1, Math.cos(a) * rr), scl(e2, Math.sin(a) * rr * 0.92)))); }
    b.tube(pts, R.tube, 8, k => mix(col, deep, 0.5 + 0.5 * Math.sin(k * 0.9)), { closed: true });
    const at = a => add(R.c, add(scl(e1, Math.cos(a) * R.radius), scl(e2, Math.sin(a) * R.radius * 0.92)));
    for (const [a, rs] of [[Math.PI, [4.6, 3.6, 3.6]], [-0.55, [4.0, 3.4, 3.4]], [0.55, [4.0, 3.4, 3.4]]]) b.lump(at(a), [e1, e2, R.a], rs, deep, noise, 0.2, 2);
  }
  return b.mesh('ring');
}
function ctcfMesh(items) {
  const b = new MeshBuilder(), noise = makeNoise3('chromatin-ctcf'), col = rgb(COLORS.ctcf);
  for (const c of items) { const ax = unit(perpTo(c.p)); b.lump(c.p, [ax, unit(cross(ax, [0.3, 0.5, 0.8])), unit(cross(ax, unit(cross(ax, [0.3, 0.5, 0.8]))))], [c.r * 1.05, c.r * 0.85, c.r * 0.8], col, noise, 0.25, 2); }
  return b.mesh('ctcf');
}
const perpTo = p => (Math.abs(p[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
function polMeshes(pol, rna) {
  const noise = makeNoise3('chromatin-pol'), b = new MeshBuilder(), col = rgb(COLORS.pol), [d, side, up] = pol.axes;
  pol.lobes.forEach((l, i) => b.lump(l.c, [d, side, up], l.r, mix(col, [1, 1, 1], i === 2 ? 0.12 : i * 0.06), noise, 0.22, 3));
  const r = new MeshBuilder();
  r.tube(rna.pts, 0.85, 6, k => mix(rgb(COLORS.rna), rgb(COLORS.lining), 0.25 * smooth(0, rna.pts.length, k)), { caps: true });
  return { pol: b.mesh('pol'), rna: r.mesh('rna') };
}

// the corner points of a polyline that is made of straight pieces (a kink above 0.6 degrees is a corner)
function corners(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const d1 = sub(pts[i], pts[i - 1]), d2 = sub(pts[i + 1], pts[i]), l1 = len(d1), l2 = len(d2);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    if (dot(d1, d2) / (l1 * l2) < 0.99995) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------- the scene ----------
export function build() {
  const chain = getChain(), nucs = chain.nucleosomes.filter(isVisible);
  const n = nucs.length;
  // per nucleosome: pose (R row-major 9, t), colours
  // a soft darkening where nucleosomes crowd (ambient occlusion: the real thing is dark inside a clutch): the share of the 18 nm sphere round each that is filled
  const grid = new Map(), cellOf = p => p.map(v => Math.floor(v / 18)).join(',');
  for (const q of nucs) { const k = cellOf(q.t); (grid.get(k) || grid.set(k, []).get(k)).push(q); }
  const crowd = q => { let c = 0; const [a, b, d] = q.t.map(v => Math.floor(v / 18)); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const o of grid.get(`${a + i},${b + j},${d + k}`) || []) if (o !== q && Math.hypot(o.t[0] - q.t[0], o.t[1] - q.t[1], o.t[2] - q.t[2]) < 18) c++; return c; };
  const pose = new Float32Array(n * 12), cCol = new Float32Array(n * 3), dCol = new Float32Array(n * 3), h1ids = [];
  nucs.forEach((nuc, i) => {
    pose.set(nuc.R, i * 12); pose.set(nuc.t, i * 12 + 9);
    const ao = 1 - 0.38 * smooth(2, 12, crowd(nuc)), jit = (0.92 + 0.16 * ((i * 2654435761 >>> 0) / 4294967296)) * ao;
    cCol.set(toneOf(OWN_CORE, BLEND.core, nuc.density, 0).map(v => v * jit), i * 3);
    dCol.set(toneOf(OWN_DNA, BLEND.dna, nuc.density, 0).map(v => v * (0.96 + 0.08 * ((i * 40503 >>> 0) % 97) / 97) * (0.5 + 0.5 * ao)), i * 3);
    if (nuc.h1) h1ids.push(i);
  });
  const idOf = new Map(nucs.map((q, i) => [q.id, i]));
  // the DNA between wrapped parts: every link with a visible end, as straight pieces (every link is straight pieces: the stretch after one nucleosome's wrapped DNA
  // and the one before the next are straight in their own frames); the NDR separately (a part of its own) as a tube
  // three groups of nucleosomes and DNA, each its own meshes and so its own part: the gene's nucleosomes (-1 to +8) and the loop bases' (the two strands through each cohesin
  // ring), which a step can keep solid while the rest of the chain fades, and everything else
  const geneIds = new Set([chain.ndr.minus1, chain.ndr.plus1]); for (let i = chain.gene.from; i < chain.gene.to; i++) geneIds.add(i);
  const loopIds = new Set(); for (const R of chain.rings) for (const st of R.strands) st.forEach(i => loopIds.add(i));
    const G = { main: { segs: [], col: [] }, gene: { segs: [], col: [] }, loop: { segs: [], col: [] } };
  const ndrB = new MeshBuilder();
  const shown = new Set(nucs.map(q => q.id));
  let linkCount = 0, ndrPts = null;
  for (const L of chain.links) {
    if (!((L.from !== null && shown.has(L.from)) || (L.to !== null && shown.has(L.to)))) continue;
    const isNdr = L.from === chain.ndr.minus1 && L.to === chain.ndr.plus1;
    if (isNdr) {
      const pts = []; for (let i = 0; i < L.pts.length; i += 3) pts.push(L.pts[i]);
      if ((L.pts.length - 1) % 3) pts.push(L.pts[L.pts.length - 1]);
      ndrPts = L.pts; ndrB.tube(pts, 1.0, 6, k => toneOf(OWN_DNA, BLEND.dna, densityAt(pts[k]), 0), { caps: true });
    } else {
      // a free end of a strand: only the first TAIL_DRAWN base pairs of the free DNA past the last nucleosome are drawn (the chain's own free ends are longer: the strand goes on out of the
      // picture, and a long straight stick would only show where the model ends)
      let pts = L.pts;
      if (L.from === null) { const t = pts.length - 1 - chain.nucleosomes[L.to].nE - TAIL_DRAWN; if (t > 0) pts = pts.slice(t); }
      else if (L.to === null) { const t = pts.length - 1 - chain.nucleosomes[L.from].nX - TAIL_DRAWN; if (t > 0) pts = pts.slice(0, pts.length - t); }
      const cs = corners(pts), ends = [L.from, L.to].filter(i => i !== null), g = ends.some(i => geneIds.has(i)) ? G.gene : ends.some(i => loopIds.has(i)) ? G.loop : G.main;
      for (let k = 0; k + 1 < cs.length; k++) {
        const mid = scl(add(cs[k], cs[k + 1]), 0.5), jit = 0.96 + 0.08 * (((g.segs.length / 6 + 1) * 40503 >>> 0) % 97) / 97;
        g.segs.push(...cs[k], ...cs[k + 1]); g.col.push(...toneOf(OWN_DNA, BLEND.dna, densityAt(mid), 0).map(v => v * jit));
      }
    }
    linkCount++;
  }
  const meshes = [coreMesh(), wrapMesh(), coreMesh(6, false, true), wrapMesh(30, 3, 'wraplo'), h1Mesh(), ndrB.mesh('ndr'), ringMeshes(chain.rings), ctcfMesh(chain.ctcf)];
  const pm = polMeshes(chain.polII, chain.rna);
  meshes.push(pm.pol, pm.rna);
  const inm = new MeshBuilder(), onm = new MeshBuilder();
  sheet(inm, -GAP, rgb(COLORS.inm), MEMBRANE); sheet(onm, 0, rgb(COLORS.outer), MEMBRANE);
  meshes.push(inm.mesh('inm'), onm.mesh('onm'), laminaMesh(), backdropMesh());
  const arrays = [
    { name: 'nuc:pose', data: pose, itemSize: 12 }, { name: 'nuc:core', data: cCol, itemSize: 3 }, { name: 'nuc:dna', data: dCol, itemSize: 3 },
    { name: 'nuc:h1', data: Float32Array.from(h1ids), itemSize: 1 },
    ...['main', 'gene', 'loop'].flatMap(k => [{ name: `link:${k}:seg`, data: Float32Array.from(G[k].segs), itemSize: 6 }, { name: `link:${k}:col`, data: Float32Array.from(G[k].col), itemSize: 3 }]),
    { name: 'grp:gene', data: Float32Array.from([...geneIds].sort((a, b) => a - b).map(i => idOf.get(i))), itemSize: 1 },
    { name: 'grp:loop', data: Float32Array.from([...loopIds].sort((a, b) => a - b).map(i => idOf.get(i))), itemSize: 1 },
  ];
  return { chain, nucs, idOf, meshes, arrays, linkCount, ndrPts, h1ids };
}

// ---------- spots for the steps and the pins ----------
function spots(g) {
  const { chain, nucs } = g, N = chain.nucleosomes, p1 = N[chain.ndr.plus1], m1 = N[chain.ndr.minus1];
  const ndrMid = scl(add(pairPoint(p1, 0), pairPoint(p1, p1.nE)), 0.5);
  const ring = chain.rings[0], pol = chain.polII;
  // the packed side and the open side: the visible nucleosomes of the highest and lowest packing near the picture's middle row
  const rows = nucs.filter(q => Math.abs(q.t[1]) < 60 && q.t[2] > -80);
  const packed = rows.filter(q => q.density > 0.75).sort((a, b) => a.t[0] - b.t[0]), open = rows.filter(q => q.density < 0.2).sort((a, b) => b.t[0] - a.t[0]);
  // an H1 near the middle of the 'packed' step's view and close under the cut plane (nothing in front of it)
  const pk = (packed[Math.floor(packed.length * 0.5)] || packed[0]).t, d2 = q => (q.t[0] - pk[0]) ** 2 + (q.t[1] - pk[1]) ** 2;
  const h1n = nucs.filter(q => q.h1 && q.density > 0.6 && q.t[2] > -18).sort((a, b) => d2(a) - d2(b))[0];
  return {
    ndr: ndrMid.map(r6), plus1: p1.t.map(r6), minus1: m1.t.map(r6),
    ring: ring.c.map(r6), ringR: RING.radius, ctcf: chain.ctcf[0].p.map(r6),
    pol: pol.c.map(r6), rnaMid: chain.rna.pts[Math.floor(chain.rna.pts.length / 3)].map(r6), rnaEnd: chain.rna.pts[chain.rna.pts.length - 1].map(r6),
    packed: (packed[Math.floor(packed.length * 0.5)] || packed[0]).t.map(r6), open: (open[Math.floor(open.length * 0.4)] || open[0]).t.map(r6),
    h1: h1n ? add(h1n.t, mv(h1n.R, [GEOM.radius + 2.6, 0, 0])).map(r6) : [0, 0, 0],
    wall: [wallX(0, -30, -GAP) + 0, 0, -30].map(r6),
    clutchA: packed.length ? packed[Math.floor(packed.length * 0.2)].t.map(r6) : [0, 0, 0],
    gene: scl(add(add(ndrMid, pol.c), chain.rna.pts[Math.floor(chain.rna.pts.length / 3)]), 1 / 3).map(r6),
  };
}

// viewing directions of the steps: from the target to the camera (the parent's own default direction, a little off the axis)
const DIR = unit(sub(VIEWS.chromatin.camera.pos, VIEWS.chromatin.camera.target)).map(r6);

function placeDescriptor(g, sp) {
  const S = STEPS, spot = (at, r) => ({ at, r });
  const nuc = g.chain.nucleosomes.length;
  const timeline = {
    duration: DURATION,
    title: 'Chromatin',
    steps: attachKnowledge('chromatin', [
      { id: 'fibre', t0: S.fibre[0], t1: S.fibre[1], title: 'Beads on a string: the 10 nm fibre',
        text: 'In the electron microscope, chromatin spilled out of a nucleus looks like beads on a string: the beads are nucleosomes, 11 nm across, joined by thin DNA (Olins & Olins 1974; Kornberg 1974 showed that a nucleosome is a repeating unit of histones and DNA). The string is the linker DNA; in neurons of the cerebral cortex the repeat is only about 160 base pairs (Thomas & Thompson 1977), so the linker is about 13 base pairs, 4 nm, and the beads nearly touch (the scatter of the length, 5 to 24 base pairs, is our illustration). There is no regular, tidy 30 nm fibre in cells: inside the cell this chain is a disordered one, 5 to 24 nm wide (Ou et al. 2017, ChromEMT), and that is what this picture shows: a seeded chain of nucleosomes, each bent and turned at random. Between the two nucleosomes in the middle the DNA is bare for 150 base pairs: that is the next but one step.',
        highlight: ['nucleosomes', 'linker', 'genedna', 'loopdna'], focusOn: [spot(sp.ndr, 40)], viewDir: DIR,
        goTo: 'nucleosome', goToLabel: 'See one nucleosome ›',
        labels: [
          { part: 'nucleosomes', text: 'a nucleosome: DNA wound round\nhistone proteins (11 nm)', side: -1, up: 1 },
          { part: 'linker', text: 'linker DNA, about 13 base pairs (4 nm)', side: 1, up: 1 },
          { part: 'ndr', text: 'a stretch of bare DNA, 150 base pairs', side: 1, up: -1 },
        ] },
      { id: 'packed', t0: S.packed[0], t1: S.packed[1], title: 'Packed and open',
        text: 'The chain is not spread evenly. Where the nucleus packs it, under the lamina (left), nucleosomes gather in irregular groups, clutches, with gaps between them (Ricci et al. 2015: nucleosomes in cells sit in groups of varying size); further in it is open, with fewer nucleosomes and room between them. How many nucleosomes each patch holds here follows the packing the nucleus level draws at the same place. The linker histone H1 sits on the nucleosomes (the small blobs), more of them where the chain is packed. Counted in the top 45 nm under the cut, the nucleosomes fill about a quarter of the volume where the chain is packed and about a tenth where it is open: inside the range ChromEMT measured (12 to 52 percent, Ou et al. 2017), at its low end for the packed side, because the chain is built nucleosome by nucleosome and jams there. Deeper in the chain is thinned and fades into the nucleoplasm, as in a thick section.',
        ad: 'In tau models and in Alzheimer\'s brain heterochromatin is lost (Frost et al. 2014); the nucleus level shows its packed layer thinner. This level does not draw a separate relaxed chain: look at the nucleus level for the Alzheimer\'s picture.',
        highlight: ['nucleosomes', 'h1', 'genedna', 'loopdna'], focusOn: [spot(sp.packed, 100)], viewDir: DIR,
        labels: [
          { part: 'nucleosomes', at: sp.clutchA, text: 'packed: nucleosomes in clutches', side: -1, up: 1 },
          { part: 'nucleosomes', at: sp.open, text: 'open: fewer nucleosomes,\nroom between them', side: 1, up: -1 },
          { part: 'h1', at: sp.h1, text: 'linker histone H1 on a nucleosome\n(a blob, approximate)', side: 1, up: 1 },
          { part: 'lamina', text: 'the lamina, and the inner membrane', side: -1, up: -1 },
        ] },
      { id: 'loops', t0: S.loops[0], t1: S.loops[1], title: 'Loops: cohesin and CTCF',
        text: 'The chain folds into loops. At the base of a loop a ring of cohesin holds two stretches of DNA together inside it, and the protein CTCF is bound next to it: the anchors of the loops that Rao et al. (2014) mapped in human cells carry CTCF sites. Cohesin is built from two long rods, each with a coiled coil 45 nm long, that close into a ring about 40 to 50 nm across, big enough to hold DNA inside (Haering et al. 2002). Here the ring is drawn as a ring with three bumps (the hinge and the two heads), CTCF as a blob, our own low-detail stand-ins; the two chains that pass through the ring are two stretches of the same fibre, and the rest of each loop runs out of the picture.',
        highlight: ['cohesin', 'ctcf', 'loopdna'], focusOn: [spot(sp.ring, 24)], viewDir: DIR,
        labels: [
          { part: 'cohesin', text: 'cohesin: a ring about 45 nm across\nholding two stretches of DNA', side: -1, up: 1 },
          { part: 'ctcf', at: sp.ctcf, text: 'CTCF bound beside it\n(a blob: stand-in)', side: 1, up: 1 },
          { part: 'loopdna', text: 'the two chains are the base of a loop', side: 1, up: -1 },
        ] },
      { id: 'gene', t0: S.gene[0], t1: S.gene[1], title: 'Reading a gene',
        text: 'At the start of an active gene, between two well-positioned nucleosomes, the -1 on one side and the +1 on the other, lies a stretch with no nucleosome at all, the nucleosome-depleted region, where the proteins that switch the gene on can reach the DNA (Jiang & Pugh 2009; Lai & Pugh 2017). It is drawn 150 base pairs long (about 50 nm), straight and bare, an illustration: the reviews give no single figure. Downstream the gene is a row of evenly spaced nucleosomes. On a stretch of bare DNA in it sits RNA polymerase II, the enzyme that reads the gene (Cramer et al. 2001 solved its structure), with the RNA it is making streaming out behind it. The polymerase is drawn as a three-lobed blob about 15 nm across, the RNA as a thin random chain: our own low-detail stand-ins, not the structure. To read on through a nucleosome the real polymerase has to get past it; that is not drawn.',
        highlight: ['ndr', 'pol2', 'rna', 'genedna'], focusOn: [spot(sp.gene, 28)], viewDir: DIR,
        labels: [
          { part: 'ndr', text: 'the nucleosome-depleted region:\n150 base pairs of bare DNA', side: -1, up: 1 },
          { part: 'pol2', text: 'RNA polymerase II (stand-in, about 15 nm)', side: 1, up: 1 },
          { part: 'rna', at: sp.rnaMid, text: 'the RNA it is making\n(a random chain)', side: 1, up: -1 },
        ] },
    ]).map(s => ({ ...s, sources: sourceRefs(s.sourceIds) })),
  };
  return {
    id: 'chromatin', name: 'Chromatin', parent: 'nucleus',
    anchor: anchorFor('nucleus', 'chromatin', toNucleusUnits([0, 0, 0])),
    text: `A patch of the nucleus 0.5 µm wide at true size, at the edge of a packed domain: the nuclear envelope and the lamina down the left side, a chain of ${nuc.toLocaleString('en')} nucleosomes (the 10 nm fibre) packed in clutches near it and open further in, one gene with its bare promoter region and RNA polymerase II, and two loop bases held by cohesin rings with CTCF. A seeded chain built with our own geometry; cohesin, CTCF, RNA polymerase II and H1 are low-detail stand-ins.`,
    what: 'a field of small round beads (the nucleosomes, blue-grey and tan) strung on thin brown threads (DNA), crowded in clutches towards the left, where a pale band (the lamina) and a lilac line (the inner membrane) run down the side, and sparser to the right. One long bare thread joins two beads in the middle; further right a plum-coloured blob sits on a thread with a thin teal chain trailing from it; two green rings, each with two threads through it, hang in the field.',
    legend: { title: 'Colours', items: [[hex(COLORS.H3), 'nucleosome core (the histones\' colours, blended towards the nucleus\' chromatin blue-grey)'], [hex(COLORS.phosphate1), 'DNA (the DNA level\'s terracotta, blended the same way)'], [hex(COLORS.H1), 'linker histone H1 (approximate)'], [hex(COLORS.cohesin), 'cohesin ring (stand-in)'], [hex(COLORS.ctcf), 'CTCF (stand-in)'], [hex(COLORS.pol), 'RNA polymerase II (stand-in)'], [hex(COLORS.rna), 'RNA (stand-in)'], [hex(COLORS.inm), 'inner nuclear membrane'], [hex(COLORS.outer), 'outer nuclear membrane'], [hex(COLORS.lamina), 'lamina filaments'], [hex(COLORS.lining), 'nucleoplasm (the parent\'s lilac)']] },
    span: VIEWS.chromatin.span,
    camera: { ...VIEWS.chromatin.camera, minDist: 18, maxDist: 1500 },
    nav: {
      // built extent from FIELD (-190..400, -230..230, -105..-8 nm) and envelope Y_RANGE/Z_RANGE (~628 x 460 x 141 nm), +z extended to 1.7x zoom-out
      bounds: { min: [-265, -265, -156], max: [460, 265, 860] },
    },
    limits: { minAzimuth: -1.2, maxAzimuth: 1.2, minPolar: 0.55, maxPolar: 2.0 },
    fitWidth: 520,
    timeline,
    link: { id: 'nucleus', label: 'See the whole nucleus ›' },
  };
}

export function generate() {
  const g = build(), sp = spots(g);
  const place = placeDescriptor(g, sp);
  const chain = g.chain, N = chain.nucleosomes, vis = g.nucs;
  const density = vis.map(q => q.density);
  const extra = {
    colors: Object.fromEntries(Object.entries(COLORS)), haze: { ...HAZE, nearZ: -40 }, clip: CLIP, spots: sp, steps: STEPS, duration: DURATION, scale: 1,
    discDiameter: DISC.r * 2, discHeight: DISC.h, blend: BLEND,
    counts: {
      nucleosomes: N.length, drawn: vis.length, strands: chain.strands.length, links: g.linkCount, h1: g.h1ids.length, rings: chain.rings.length, ctcf: chain.ctcf.length,
      ndrBp: NDR_BP, repeat: REPEAT_BP, linkerMean: LINKER_MEAN, rnaNt: chain.rna.nt, freeEnds: chain.ends,
    },
    meanDensity: r6(density.reduce((s, x) => s + x, 0) / density.length),
    anchor: { atUm: AT_UM, atNucleusUnits: toNucleusUnits([0, 0, 0]).map(r6), plus1: PLUS1_AT, box: BOX, field: FIELD, reach: REACH, packing: PACKING, firstChain: getBaseChain().nucleosomes.length },
    ring: { radius: RING.radius, tube: RING.tube }, polRadius: POL.radius, ctcfRadius: CTCF_R,
    ndr: { bp: chain.ndr.bp, lengthNm: r6(g.ndrPts ? g.ndrPts.length * 0.34 : 0) },
  };
  const parts = [
    { id: 'nucleosomes', objects: ['cores', 'wrap'] },
    { id: 'linker', objects: ['linkers'] },
    { id: 'genedna', objects: ['gcores', 'gwrap', 'glinkers'] },
    { id: 'loopdna', objects: ['lcores', 'lwrap', 'llinkers'] },
    { id: 'ndr', objects: ['ndr'] },
    { id: 'h1', objects: ['h1'] },
    { id: 'cohesin', objects: ['ring'] },
    { id: 'ctcf', objects: ['ctcf'] },
    { id: 'pol2', objects: ['pol'] },
    { id: 'rna', objects: ['rna'] },
    { id: 'envelope', objects: ['inm', 'onm'] },
    { id: 'lamina', objects: ['lamina'] },
  ];
  return { place, meshes: g.meshes, textures: [], arrays: g.arrays, parts, extra };
}

export { STEPS, DIR };
