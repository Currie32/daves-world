// The neuron's nucleus: one shared generator for "Inside a neuron" (places/neuronCell.js, low detail) and "Inside the nucleus"
// (levels/nucleus/, high detail). Everything here is deterministic maths on the whole neuron's own nucleus (kit/pyramidal.js SOMA.nucleus,
// kit/neuronMesh.js nucleusPoint / nucleusScale): its outline, the two envelope membranes, the nuclear pores, the chromatin clumps and the
// nucleolus that the parent draws, and (new, used only by the child) a chromatin density field, 46 chromosome territories, the zones of the
// nucleolus, the nuclear speckles and the Cajal body.
//
// Units: micrometres, in the parent's own frame (the nucleus centre is NUC.c). The parent keeps the random streams it had before this file
// existed: the functions that were written out in neuronCell.js (the pores, the clumps) take the parent's own stream and draw from it in
// the same order, so the picture is the same. The new things here use their own seed names ('nucleus-...').
//
// Sources (see src/knowledge/sources.json and parts/nucleus.json):
//  - Two membranes with a perinuclear space, pores about 120 nm across, a lamina 14 +- 2 nm thick of 3.5 nm filaments (Turgay et al. 2017),
//    heterochromatin as a layer under the envelope and round the nucleolus, gene-poor chromatin at the rim (Bolzer et al. 2005; Cremer &
//    Cremer 2010), chromosome lengths of the human reference assembly GRCh38.p14 (Ensembl REST, checks/research/grch38-chromosome-lengths.json;
//    Schneider et al. 2017 describes the assembly), 20 to 50 speckles (Spector & Lamond 2011), the three zones of the nucleolus (Boisvert et al.
//    2007), Cajal bodies (Gall 2000).
//  - Drawn without a source for the exact figure: the thickness of the packed layer at the rim, the share of the nucleus that is packed, the
//    sizes and numbers of fibrillar centres, speckle granules and the Cajal body, and the gene-density order of the chromosomes (an approximate
//    ranking: chromosome 19 richest, 13, 18 and Y poorest, as in Croft et al. 1999).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nucleusPoint, nucleusScale } from './neuronMesh.js';
import { SOMA } from './pyramidal.js';
import { makeNoise3 } from './noise.js';
import { createRng } from '../rng.js';
import { lumpGeometry } from './organelles.js';
import { mottle } from './sdf.js';

export const NUC = SOMA.nucleus;
export const GAP = 0.03;          // the perinuclear space between the two membranes (30 nm; drawn without a verified source for the exact figure)
export const MEMBRANE = 0.005;    // one lipid bilayer, about 5 nm
export const LAMINA = 0.014;      // the nuclear lamina, 14 +- 2 nm thick (Turgay 2017)
export const LAMIN_FILAMENT = 0.0035;   // a lamin filament, 3.5 nm across (Turgay 2017)
export const PORE_RADIUS = 0.062; // a nuclear pore complex, about 120 nm across (Beck & Hurt 2017), as drawn by the parent
export const NUCLEOLUS = { c: [-0.9, 0.9, -2.3], r: 1.3 };

const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// the point of the outer nuclear membrane in direction d from the centre of the nucleus (any length of d)
export const nucOuterPoint = (dx, dy, dz) => {
  const a = dx / NUC.r[0], b = dy / NUC.r[1], c = dz / NUC.r[2], l = Math.hypot(a, b, c) || 1;
  return nucleusPoint(a / l, b / l, c / l);
};
// signed distance from the nuclear surface (negative inside); good enough for placing things
export function nucDist(x, y, z) {
  const px = x - NUC.c[0], py = y - NUC.c[1], pz = z - NUC.c[2], L = Math.hypot(px, py, pz) || 1e-9;
  const dx = px / L, dy = py / L, dz = pz / L, m = nucleusScale(dx, dy, dz);
  return L - Math.hypot(dx * NUC.r[0] * m, dy * NUC.r[1] * m, dz * NUC.r[2] * m);
}

// one envelope membrane: the nucleus' own outline pulled in by `inset` µm along the radial direction (0 = the outer membrane, GAP = the inner)
export function shellGeometry(inset, widthSegs = 96, heightSegs = 64) {
  const g = new THREE.SphereGeometry(1, widthSegs, heightSegs);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-5); g.dispose();
  const P = m.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), pt = nucleusPoint(x, y, z);
    let nx = x / NUC.r[0], ny = y / NUC.r[1], nz = z / NUC.r[2]; const l = Math.hypot(nx, ny, nz) || 1;
    P.setXYZ(i, pt[0] - nx / l * inset, pt[1] - ny / l * inset, pt[2] - nz / l * inset);
  }
  m.computeVertexNormals(); m.computeBoundingSphere();
  return m;
}

// Nuclear pores, about 9 per µm² of the visible half of the outer membrane (dart throwing, none closer than 170 nm). `rng` is the parent's
// stream 'neuronCell-build' at the point where the pores are made (they are its first draws); the draws are exactly the parent's. Returns
// [{ p, n }]: the centre of the pore (half way between the two membranes) and the outward normal.
export function nucleusPores(rng, envOuter) {
  const P = envOuter.attributes.position, I = envOuter.index, tris = [];
  let total = 0;
  for (let t = 0; t < I.count / 3; t++) {
    const a = I.getX(t * 3), b = I.getX(t * 3 + 1), c = I.getX(t * 3 + 2);
    const cz = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3; if (cz > 0.05) continue;
    const ax = P.getX(b) - P.getX(a), ay = P.getY(b) - P.getY(a), az = P.getZ(b) - P.getZ(a), bx = P.getX(c) - P.getX(a), by = P.getY(c) - P.getY(a), bz = P.getZ(c) - P.getZ(a);
    const area = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); total += area; tris.push([a, b, c, total]);
  }
  const bary = (A, i, j, k, w, u, v) => [A.getX, A.getY, A.getZ].map(f => w * f.call(A, i) + u * f.call(A, j) + v * f.call(A, k));
  const pores = [], cell = 0.18, hash = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const N = envOuter.attributes.normal, want = Math.round(total * 9);
  for (let tries = 0; tries < want * 4 && pores.length < want; tries++) {
    const r = rng.next() * total; let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid][3] < r) lo = mid + 1; else hi = mid; }
    const [a, b, c] = tris[lo]; let u = rng.next(), v = rng.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v, pos = bary(P, a, b, c, w, u, v);
    if (pos[2] > 0.05) continue;
    const nn = nrm(bary(N, a, b, c, w, u, v));
    const kx = Math.floor(pos[0] / cell), ky = Math.floor(pos[1] / cell), kz = Math.floor(pos[2] / cell);
    let clashes = false;
    for (let i = -1; i <= 1 && !clashes; i++) for (let j = -1; j <= 1 && !clashes; j++) for (let k = -1; k <= 1 && !clashes; k++) {
      const l = hash.get(`${kx + i},${ky + j},${kz + k}`); if (l) for (const q of l) if (Math.hypot(q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]) < 0.17) { clashes = true; break; }
    }
    if (clashes) continue;
    pores.push({ p: [pos[0] - nn[0] * GAP / 2, pos[1] - nn[1] * GAP / 2, pos[2] - nn[2] * GAP / 2], n: nn });
    const kk = key(...pos); (hash.get(kk) || hash.set(kk, []).get(kk)).push(pos);
  }
  return pores;
}

// The chromatin clumps the parent draws: dark ones along the envelope, paler ones through the nucleus (the parent's loop, with the parent's stream).
// Returns [{ p, size, edge, d }]; the parent then draws the rolls and colours for each from the same stream.
export function chromatinClumps(rng) {
  const list = [];
  for (let tries = 0; tries < 3000 && list.length < 230; tries++) {
    const d = rng.unit(), f = 1 - Math.pow(rng.next(), 1.6) * 0.62, pt = nucleusPoint(d[0], d[1], d[2]);
    const p = [NUC.c[0] + (pt[0] - NUC.c[0]) * f, NUC.c[1] + (pt[1] - NUC.c[1]) * f, NUC.c[2] + (pt[2] - NUC.c[2]) * f];
    const size = rng.range(0.1, 0.3) * (f > 0.82 ? 1.2 : 0.85);
    if (p[2] + size > 0.05) continue;
    if (Math.hypot(p[0] - NUCLEOLUS.c[0], p[1] - NUCLEOLUS.c[1], p[2] - NUCLEOLUS.c[2]) < NUCLEOLUS.r + size + 0.1) continue;
    if (nucDist(p[0], p[1], p[2]) > -(size * 0.5 + GAP + 0.04)) continue;
    list.push({ p, size, edge: f > 0.82, d });
  }
  return list;
}

// The nucleolus surface: a knobbly ball of radius NUCLEOLUS.r, with the parent's noise (makeNoise3('neuronCell-surface')) so that both levels
// draw the very same surface. `noise` is the parent's instance (any instance made from that seed gives the same shape).
export const SURFACE_NOISE_SEED = 'neuronCell-surface';
export const NUCLEOLUS_SHAPE = { detail: 3, amount: 0.12, freq: 1.1 };
export function nucleolusGeometry(noise = makeNoise3(SURFACE_NOISE_SEED), detail = NUCLEOLUS_SHAPE.detail) {
  const g = lumpGeometry(NUCLEOLUS.r, noise, { ...NUCLEOLUS_SHAPE, detail });
  mottle(g, 0xffffff, noise, 0.28, 3.2);
  return g;
}
// the radius of the nucleolus' surface in the unit direction u (the function lumpGeometry samples at its vertices)
let surfaceNoise = null;
export function nucleolusRadius(u) {
  surfaceNoise ||= makeNoise3(SURFACE_NOISE_SEED);
  const { amount, freq } = NUCLEOLUS_SHAPE;
  return NUCLEOLUS.r * (1 + amount * surfaceNoise(u[0] * freq + 3.1, u[1] * freq - 1.7, u[2] * freq + 0.4));
}
// signed distance (µm) to the nucleolus' surface along the radial direction: negative inside
export function nucleolusDist(p) {
  const d = [p[0] - NUCLEOLUS.c[0], p[1] - NUCLEOLUS.c[1], p[2] - NUCLEOLUS.c[2]], l = Math.hypot(d[0], d[1], d[2]) || 1e-9;
  return l - nucleolusRadius([d[0] / l, d[1] / l, d[2] / l]);
}

// ---------- the chromatin density field ----------
// chromatinDensity(p, { relax }) in 0 (open) to 1 (packed): high in a thin layer just under the lamina (heterochromatin at the nuclear rim:
// Bolzer 2005; the lamina holds it there, Gruenbaum & Foisner 2015) and round the nucleolus (perinucleolar heterochromatin; Frost 2014 saw it
// in mouse neurons), with patchy domains inside. A neuron's nucleus is mostly open: the interior is mostly low, with a few dense domains and
// a few chromocentres (dense clumps). relax in 0..1 is the Alzheimer's variant: the layers thin and the clumps fade (Frost 2014: loss of
// heterochromatin in tau models and in Alzheimer's brain).
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let fieldNoise = null, chromoCentres = null;
const noise01 = (x, y, z) => 0.5 + 0.5 * Math.max(-1, Math.min(1, 1.5 * fieldNoise.fbm(x, y, z, 3)));
function centres() {
  if (chromoCentres) return chromoCentres;
  const rng = createRng('nucleus-chromocentres'), out = [];
  for (let tries = 0; tries < 400 && out.length < 12; tries++) {
    const d = rng.unit(), f = rng.range(0.25, 0.85), pt = nucleusPoint(d[0], d[1], d[2]);
    const p = [NUC.c[0] + (pt[0] - NUC.c[0]) * f, NUC.c[1] + (pt[1] - NUC.c[1]) * f, NUC.c[2] + (pt[2] - NUC.c[2]) * f];
    const r = rng.range(0.14, 0.3);
    // half of them hug the nucleolus (as the perinucleolar chromocentres of Frost 2014), the rest sit anywhere inside
    let q = p;
    if (out.length % 2 === 0) {
      const u = nrm(d), s = nucleolusRadius(u) + r * 0.6;
      q = [NUCLEOLUS.c[0] + u[0] * s, NUCLEOLUS.c[1] + u[1] * s, NUCLEOLUS.c[2] + u[2] * s];
    }
    if (nucDist(q[0], q[1], q[2]) > -(GAP + 0.3) || out.some(o => Math.hypot(o.p[0] - q[0], o.p[1] - q[1], o.p[2] - q[2]) < 0.5)) continue;
    out.push({ p: q, r, k: rng.next() });
  }
  chromoCentres = out;
  return out;
}
export function chromatinDensity(p, { relax = 0 } = {}) {
  fieldNoise ||= makeNoise3('nucleus-chromatin');
  const x = p[0], y = p[1], z = p[2];
  // under the lamina: a plaque, patchy, about 0.15 µm thick
  const depth = -nucDist(x, y, z) - GAP - LAMINA, t = Math.max(0, depth);
  const patch = smooth(0.25, 0.75, noise01(x * 2.4 + 7, y * 2.4, z * 2.4));
  const thick = 0.17 * (1 - 0.45 * relax);
  const rim = (0.55 + 0.45 * patch) * (1 - 0.55 * relax) / (1 + Math.pow(t / thick, 3));
  // round the nucleolus: a shell that is thicker in patches
  const e = nucleolusDist(p);
  const nuc = e < 0 ? 0 : (0.45 + 0.5 * smooth(0.3, 0.8, noise01(x * 3.1 + 2, y * 3.1 + 5, z * 3.1))) * (1 - 0.6 * relax) * Math.exp(-Math.pow(e / 0.11, 2));
  // the inside: mostly open, with domains
  const dom = smooth(0.52, 0.85, noise01(x * 0.85 + 11, y * 0.85 + 3, z * 0.85 + 5));
  const inside = 0.07 + 0.38 * dom * (1 - 0.35 * relax) + 0.06 * noise01(x * 6, y * 6, z * 6);
  let chromo = 0;
  for (const c of centres()) {
    const d = Math.hypot(x - c.p[0], y - c.p[1], z - c.p[2]) / c.r;
    if (d < 1.6) chromo = Math.max(chromo, 0.9 * Math.exp(-d * d * 1.6) * (1 - relax * (0.4 + 0.5 * c.k)));
  }
  const v = Math.max(rim, nuc, inside, chromo);
  return Math.min(1, Math.max(0, v));
}

// ---------- chromosome territories ----------
// The human reference assembly GRCh38.p14: length of each chromosome in base pairs (Ensembl REST info/assembly/homo_sapiens, fetched 2026-11-29,
// checks/research/grch38-chromosome-lengths.json; the assembly is described in Schneider et al. 2017, Genome Research 27:849-864).
export const CHROMOSOME_LENGTH = {
  1: 248956422, 2: 242193529, 3: 198295559, 4: 190214555, 5: 181538259, 6: 170805979, 7: 159345973, 8: 145138636, 9: 138394717, 10: 133797422,
  11: 135086622, 12: 133275309, 13: 114364328, 14: 107043718, 15: 101991189, 16: 90338345, 17: 83257441, 18: 80373285, 19: 58617616, 20: 64444167,
  21: 46709983, 22: 50818468, X: 156040895, Y: 57227415,
};
// an approximate order of gene density, richest first (chromosome 19 is the richest, 13, 18 and Y the poorest; the middle of the order is approximate)
export const GENE_RICH_ORDER = ['19', '17', '22', '16', '20', '11', '12', '1', '14', '15', '9', '7', '6', '2', '3', '5', '10', '21', '8', 'X', '4', '18', '13', 'Y'];
// 46 territories: two copies of each autosome and two X chromosomes (a female nucleus; the choice only fixes what is drawn)
export const KARYOTYPE = [...Object.keys(CHROMOSOME_LENGTH).filter(k => k !== 'Y').flatMap(k => [k, k])];

export const NUCLEUS_VOLUME = (4 / 3) * Math.PI * NUC.r[0] * NUC.r[1] * NUC.r[2];   // µm³ (the ellipsoid; the drawn outline differs by a few percent)
let territoryMemo = null;
// 46 seeded territories: { id, chr, copy, bp, share (of the chromosome length of all 46), volume (µm³ of the nucleus), c (centre), w (weight), gene (0 = poorest, 1 = richest) }
// plus territoryAt(p) -> index, by the nearest weighted centre (a power diagram, tuned until each volume is its share of the nucleus).
export function territories() {
  if (territoryMemo) return territoryMemo;
  const rng = createRng('nucleus-territories');
  const total = KARYOTYPE.reduce((a, k) => a + CHROMOSOME_LENGTH[k], 0);
  const items = KARYOTYPE.map((chr, i) => {
    const rank = GENE_RICH_ORDER.indexOf(chr);
    return { id: chr + (i % 2 ? 'b' : 'a'), chr, copy: i % 2, bp: CHROMOSOME_LENGTH[chr], share: CHROMOSOME_LENGTH[chr] / total, gene: 1 - rank / (GENE_RICH_ORDER.length - 1), c: [0, 0, 0], w: 0 };
  });
  // the sample of points in the nucleus
  const S = [], n = 26000, R = Math.max(...NUC.r) * 1.1;
  for (let tries = 0; S.length < n && tries < n * 6; tries++) {
    const p = [NUC.c[0] + rng.range(-R, R), NUC.c[1] + rng.range(-R, R), NUC.c[2] + rng.range(-R, R)];
    if (nucDist(p[0], p[1], p[2]) < -GAP) S.push(p);
  }
  // first centres: the gene-rich near the middle (round nuclei: Cremer & Cremer 2010), the gene-poor near the rim
  items.forEach(it => {
    const d = rng.unit(), f = 0.12 + 0.66 * (1 - it.gene) + rng.range(-0.07, 0.07), pt = nucleusPoint(d[0], d[1], d[2]);
    it.c = [NUC.c[0] + (pt[0] - NUC.c[0]) * f, NUC.c[1] + (pt[1] - NUC.c[1]) * f, NUC.c[2] + (pt[2] - NUC.c[2]) * f];
  });
  const m = items.length, owner = new Int16Array(S.length);
  const assign = () => {
    const cnt = new Float64Array(m), sum = new Float64Array(m * 3);
    for (let s = 0; s < S.length; s++) {
      const p = S[s]; let best = 0, bd = Infinity;
      for (let i = 0; i < m; i++) { const c = items[i].c, d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 - items[i].w; if (d < bd) { bd = d; best = i; } }
      owner[s] = best; cnt[best]++; sum[best * 3] += p[0]; sum[best * 3 + 1] += p[1]; sum[best * 3 + 2] += p[2];
    }
    return { cnt, sum };
  };
  for (let it = 0; it < 120; it++) {
    const { cnt, sum } = assign();
    const gain = 10 * Math.pow(0.97, it);
    for (let i = 0; i < m; i++) {
      const v = cnt[i] / S.length;
      items[i].w += gain * (items[i].share - v) / items[i].share * 0.35;
      // a gentle pull towards the centroid keeps a territory in one piece, but the radial order is the prior: not all the way
      if (it < 60 && cnt[i] > 0) for (let k = 0; k < 3; k++) items[i].c[k] += 0.12 * (sum[i * 3 + k] / cnt[i] - items[i].c[k]);
    }
  }
  const fin = assign();
  items.forEach((it, i) => { it.fraction = fin.cnt[i] / S.length; it.volume = it.fraction * NUCLEUS_VOLUME; });
  const at = p => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < m; i++) { const c = items[i].c, d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 - items[i].w; if (d < bd) { bd = d; best = i; } }
    return best;
  };
  territoryMemo = { items, at, total };
  return territoryMemo;
}

// ---------- the nucleolus' three zones ----------
// Fibrillar centres (FC, pale; where the ribosomal DNA sits), each wrapped by a shell of dense fibrillar component (DFC, dark; where the RNA is
// made), in a granular component (GC; where the ribosome parts are put together): Boisvert et al. 2007. Sizes and numbers are drawn without a source.
let zonesMemo = null;
export function nucleolusZones() {
  if (zonesMemo) return zonesMemo;
  const rng = createRng('nucleus-nucleolus-zones'), out = [];
  for (let tries = 0; tries < 20000 && out.length < 26; tries++) {
    // a bigger share lies near the plane through the nucleolus' middle (the second cut of the child), so that the section meets many of them
    const u = rng.unit(), s = nucleolusRadius(u), f = rng.range(0.12, 0.85), rf = rng.range(0.09, 0.17);
    const c = [NUCLEOLUS.c[0] + u[0] * s * f, NUCLEOLUS.c[1] + u[1] * s * f, NUCLEOLUS.c[2] + u[2] * s * f];
    if (out.length < 15 && Math.abs(c[2] - NUCLEOLUS.c[2]) > 0.1) continue;
    const rd = rf + 0.05;                                       // the dense shell round the centre
    if (s * f + rd > s * 0.93) continue;
    if (out.some(o => Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]) < o.rd + rd + 0.03)) continue;
    out.push({ c, rf, rd });
  }
  zonesMemo = out;
  return out;
}

// ---------- the nuclear speckles and the Cajal body ----------
// 20 to 50 speckles of irregular size in the nucleoplasm between chromatin domains (Spector & Lamond 2011); the drawn nucleus shows about 24, in the
// open stretches. One Cajal body (Gall 2000: round bodies of coiled threads about 0.1 to 2 µm across; a neuron's is large), beside the nucleolus.
let speckleMemo = null;
export function nuclearSpeckles() {
  if (speckleMemo) return speckleMemo;
  const rng = createRng('nucleus-speckles'), out = [];
  for (let tries = 0; tries < 6000 && out.length < 24; tries++) {
    const d = rng.unit(), f = rng.range(0.2, 0.8), pt = nucleusPoint(d[0], d[1], d[2]);
    const c = [NUC.c[0] + (pt[0] - NUC.c[0]) * f, NUC.c[1] + (pt[1] - NUC.c[1]) * f, NUC.c[2] + (pt[2] - NUC.c[2]) * f];
    const r = rng.range(0.18, 0.5);
    if (nucDist(c[0], c[1], c[2]) > -(GAP + 0.35 + r)) continue;
    if (nucleolusDist(c) < r + 0.35) continue;
    if (chromatinDensity(c) > 0.3) continue;
    if (out.some(o => Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]) < o.r + r + 0.15)) continue;
    out.push({ c, r, stretch: [rng.range(0.7, 1.5), rng.range(0.6, 1.1), rng.range(0.7, 1.4)] });
  }
  speckleMemo = out;
  return out;
}
let cajalMemo = null;
export function cajalBody() {
  if (cajalMemo) return cajalMemo;
  const rng = createRng('nucleus-cajal');
  const r = 0.42;
  for (let tries = 0; tries < 4000; tries++) {
    // nearer to the viewer than the nucleolus' middle but behind the cut plane: found where the picture looks in
    const u = rng.unit(), s = nucleolusRadius(u) + r + rng.range(0.15, 0.45);
    const c = [NUCLEOLUS.c[0] + u[0] * s, NUCLEOLUS.c[1] + u[1] * s, NUCLEOLUS.c[2] + u[2] * s];
    if (c[2] > -1.2 || c[2] < -3.4) continue;
    if (nucDist(c[0], c[1], c[2]) > -(GAP + 0.8)) continue;
    if (nuclearSpeckles().some(o => Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]) < o.r + r + 0.1)) continue;
    cajalMemo = { c, r };
    return cajalMemo;
  }
  throw new Error('nucleus: no place for the Cajal body');
}

// ---------- the volume the child bakes ----------
// A cube N x N x N voxels centred on the nucleus, VOLUME_HALF µm either side. sampleVolume gives the density (healthy and Alzheimer's, 0..255) and
// the territory index of every voxel (255 outside the nucleus), x fastest.
export const VOLUME_N = 64;
export const VOLUME_HALF = 6.0;
export function sampleVolume() {
  const n = VOLUME_N, T = territories(), warp = makeNoise3('nucleus-territory-warp'), dh = new Uint8Array(n ** 3), da = new Uint8Array(n ** 3), ter = new Uint8Array(n ** 3).fill(255);
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = [NUC.c[0] + ((i + 0.5) / n * 2 - 1) * VOLUME_HALF, NUC.c[1] + ((j + 0.5) / n * 2 - 1) * VOLUME_HALF, NUC.c[2] + ((k + 0.5) / n * 2 - 1) * VOLUME_HALF];
    const o = i + n * (j + n * k);
    if (nucDist(p[0], p[1], p[2]) > 0.05) { continue; }   // (outside: stays 0 and 255)
    dh[o] = Math.round(255 * chromatinDensity(p)); da[o] = Math.round(255 * chromatinDensity(p, { relax: 1 }));
    // ragged borders: the point is moved by a smooth noise (about 0.5 µm, in two sizes) before it is given to a territory
    const w = (a, f) => [warp(p[0] * f + a, p[1] * f, p[2] * f), warp(p[0] * f, p[1] * f + a + 7, p[2] * f), warp(p[0] * f, p[1] * f, p[2] * f + a + 13)];
    const w1 = w(3, 1.1), w2 = w(11, 3.2);
    ter[o] = T.at([p[0] + 0.55 * w1[0] + 0.18 * w2[0], p[1] + 0.55 * w1[1] + 0.18 * w2[1], p[2] + 0.55 * w1[2] + 0.18 * w2[2]]);
  }
  return { n, half: VOLUME_HALF, healthy: dh, ad: da, territory: ter };
}
