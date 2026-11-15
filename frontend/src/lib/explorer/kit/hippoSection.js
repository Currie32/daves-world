// The transverse section of the hippocampal body, as data: the centre lines of the three folded
// sheets (the cornu ammonis with the subiculum, the dentate gyrus, and the parahippocampal cortex),
// what lies at every point of the section, and a painted picture of it in two looks (a Nissl stain
// and natural tissue). Pure maths plus one DataTexture-free raster (a Uint8Array); no DOM, so it runs
// in the tests. 1 unit = 1.2 mm.
//
// Layer thicknesses are those of the human body of the hippocampus, from Duvernoy and from Amaral &
// Witter (see the source registry), rounded: alveus about 0.3 mm, stratum oriens 0.45 mm, stratum
// pyramidale about 0.25 mm, stratum radiatum 1 mm, stratum lacunosum-moleculare 0.4 mm; dentate
// molecular layer 0.6 mm, granule cell layer 0.2 mm.
import { smoothPoints } from './tube.js';
import { makeNoise3 } from './noise.js';
import { createRng } from '../rng.js';

export const UNIT = 1.2e-3;

// centre line of the pyramidal layer: subiculum -> CA1 -> CA2 -> CA3 -> the hook into the hilus
const CA_PTS = [[-4.3, -1.7], [-4.6, -0.3], [-4.15, 1.3], [-2.95, 2.4], [-1.2, 2.95], [0.6, 3.05], [2.2, 2.8], [3.4, 1.95], [3.95, 0.85], [3.75, -0.1], [3.0, -0.5], [2.0, -0.45], [1.1, -0.2]];
// centre line of the granule cell layer of the dentate gyrus (a C open to the right)
const DG_PTS = [[2.7, 0.85], [1.3, 1.0], [-0.6, 0.85], [-1.9, 0.2], [-2.0, -0.6], [-1.0, -1.3], [0.8, -1.5], [2.4, -1.2]];
// the parahippocampal gyrus (with the entorhinal cortex): runs from the bottom, joins the subiculum
const PH_PTS = [[-0.9, -3.95], [-2.1, -3.7], [-3.2, -3.3], [-3.95, -2.6], [-4.3, -1.7]];

// field boundaries as fractions of the length of the CA path
export const FIELDS = { sub: [0, 0.12], ca1: [0.12, 0.5], ca2: [0.5, 0.59], ca3: [0.59, 0.86], ca4: [0.86, 1.0] };
export const STRATA_END = 0.86;   // layers are drawn up to here; the hook has no strata

// where each layer sits across the CA path (offset d, units; positive is towards the dentate gyrus)
export const CA_LAYERS = {
  alveus: [-0.82, -0.56], so: [-0.56, -0.12], sp: [-0.12, 0.12], sr: [0.12, 0.95], slm: [0.95, 1.30],
};
// radiatum and lacunosum-moleculare thin out towards CA3 (where the dentate gyrus's hilus lies against them)
export const srEnd = u => 0.95 - 0.38 * Math.min(1, Math.max(0, (u - 0.45) / 0.3));
export const slmEnd = u => srEnd(u) + 0.35 - 0.12 * Math.min(1, Math.max(0, (u - 0.45) / 0.3));
// across the dentate gyrus (offset e; positive is away from the hilus)
export const DG_LAYERS = { hilus: [-1.7, -0.09], gcl: [-0.09, 0.09], ml: [0.09, 0.58] };
// across the parahippocampal cortex: depth below the pial surface, in units (offset e = depth - 1.05)
export const PH_DEPTH0 = 1.05;
export const PH_LAYERS = { I: [0, 0.2], II: [0.2, 0.46], III: [0.46, 0.9], IV: [0.9, 1.05], V: [1.05, 1.4], VI: [1.4, 1.85], wm: [1.85, 2.4] };

function makeCentre(pts, n = 280) {
  const P = smoothPoints(pts.map(([x, y]) => [x, y, 0]), n - 1);
  const c = { n, x: new Float32Array(n), y: new Float32Array(n), tx: new Float32Array(n), ty: new Float32Array(n), nx: new Float32Array(n), ny: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    c.x[i] = P[i].x; c.y[i] = P[i].y; c.tx[i] = tx / l; c.ty[i] = ty / l; c.nx[i] = ty / l; c.ny[i] = -tx / l;
  }
  return c;
}
export const CA = makeCentre(CA_PTS), DG = makeCentre(DG_PTS), PH = makeCentre(PH_PTS, 160);

// a point at fraction u along a centre line, offset d to the positive side
export function at(c, u, d = 0) {
  const f = Math.min(c.n - 1.0001, Math.max(0, u * (c.n - 1))), i = Math.floor(f), t = f - i;
  const nx = c.nx[i] + (c.nx[i + 1] - c.nx[i]) * t, ny = c.ny[i] + (c.ny[i + 1] - c.ny[i]) * t, l = Math.hypot(nx, ny) || 1;
  return [c.x[i] + (c.x[i + 1] - c.x[i]) * t + nx / l * d, c.y[i] + (c.y[i + 1] - c.y[i]) * t + ny / l * d];
}
// the unit direction along the line at fraction u
export function tangent(c, u) {
  const f = Math.min(c.n - 1.0001, Math.max(0, u * (c.n - 1))), i = Math.floor(f), t = f - i;
  const tx = c.tx[i] + (c.tx[i + 1] - c.tx[i]) * t, ty = c.ty[i] + (c.ty[i + 1] - c.ty[i]) * t, l = Math.hypot(tx, ty) || 1;
  return [tx / l, ty / l];
}
// the outline of a band between two offsets, between two fractions, as a closed list of [x, y]
export function bandOutline(c, u0, u1, a, b, step = 1) {
  const i0 = Math.round(u0 * (c.n - 1)), i1 = Math.round(u1 * (c.n - 1)), out = [];
  for (let i = i0; i <= i1; i += step) out.push([c.x[i] + c.nx[i] * a, c.y[i] + c.ny[i] * a]);
  for (let i = i1; i >= i0; i -= step) out.push([c.x[i] + c.nx[i] * b, c.y[i] + c.ny[i] * b]);
  return out;
}

// ---------- nearest point on a centre line (a coarse grid finds the neighbourhood, then a short scan) ----------
const BX0 = -7, BY0 = -7, BW = 14, BH = 14, GC = 0.06;
const GNX = Math.ceil(BW / GC), GNY = Math.ceil(BH / GC);
class Nearest {
  constructor(c) {
    this.c = c;
    this.cell = new Int16Array(GNX * GNY);
    for (let gy = 0; gy < GNY; gy++) for (let gx = 0; gx < GNX; gx++) {
      const x = BX0 + (gx + 0.5) * GC, y = BY0 + (gy + 0.5) * GC;
      let best = 0, bd = 1e9;
      for (let i = 0; i < c.n; i++) { const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
      this.cell[gy * GNX + gx] = best;
    }
    this.r = 0; this.d = 0; this.a = 0; this.i = 0;
  }
  // sets this.i (index), this.u, this.d (signed offset), this.a (along the line beyond an end), this.r (distance)
  at(x, y) {
    const c = this.c, gx = Math.min(GNX - 1, Math.max(0, Math.floor((x - BX0) / GC))), gy = Math.min(GNY - 1, Math.max(0, Math.floor((y - BY0) / GC)));
    const ci = this.cell[gy * GNX + gx];
    let best = ci, bd = 1e9;
    const lo = Math.max(0, ci - 6), hi = Math.min(c.n - 1, ci + 6);
    for (let i = lo; i <= hi; i++) { const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
    const dx = x - c.x[best], dy = y - c.y[best];
    this.i = best; this.u = best / (c.n - 1);
    this.d = dx * c.nx[best] + dy * c.ny[best];
    const a = dx * c.tx[best] + dy * c.ty[best];
    this.a = (best === 0 && a < 0) || (best === c.n - 1 && a > 0) ? a : 0;
    this.r = Math.sqrt(bd);
    return this;
  }
}
let NCA = null, NDG = null, NPH = null;
function nearests() { if (!NCA) { NCA = new Nearest(CA); NDG = new Nearest(DG); NPH = new Nearest(PH); } return [NCA, NDG, NPH]; }

// ---------- the outline of the whole section ----------
// Along the top and the left it hugs the alveus (the CA path offset by -0.82); the rest is drawn by hand.
function closedSpline(pts, n) {
  const P = smoothPoints(pts.map(([x, y]) => [x, y, 0]), n, true);
  return P.slice(0, n).map(p => [p.x, p.y]);
}
function buildOutline() {
  const pts = [];
  // CA outer edge from the subiculum round the top to the CA3 end
  for (let k = 0; k <= 15; k++) { const i = Math.round((0.005 + 0.74 * k / 15) * (CA.n - 1)); pts.push([CA.x[i] + CA.nx[i] * -0.84, CA.y[i] + CA.ny[i] * -0.84]); }
  // right side and bottom (hand drawn), then the pial surface of the parahippocampal gyrus back up to the start
  pts.push([4.75, -0.75], [4.55, -1.55], [3.95, -2.15], [2.9, -2.45], [1.5, -2.52], [0.2, -2.55], [-0.45, -2.8], [-0.35, -3.7], [-0.6, -4.55]);
  // pial surface of the parahippocampal gyrus: the centre line offset by -PH_DEPTH0
  for (let k = 0; k <= 7; k++) { const i = Math.round(k / 8 * (PH.n - 1)); pts.push([PH.x[i] - PH.nx[i] * PH_DEPTH0, PH.y[i] - PH.ny[i] * PH_DEPTH0]); }
  return closedSpline(pts, 200);
}
export const OUTLINE = buildOutline();
export const BOX = (() => { const xs = OUTLINE.map(p => p[0]), ys = OUTLINE.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })();
export const CENTRE = [(BOX.x0 + BOX.x1) / 2, (BOX.y0 + BOX.y1) / 2];

// the fimbria: an oval of white matter on the top right edge (a cut across the bundle)
export const FIMBRIA = { c: [4.7, 2.8], rx: 0.95, ry: 0.5, rot: 0.85 };

export function insideOutline(x, y, poly = OUTLINE) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function insideFimbria(x, y, k = 1) {
  const f = FIMBRIA, c = Math.cos(-f.rot), s = Math.sin(-f.rot), dx = x - f.c[0], dy = y - f.c[1];
  const u = (dx * c - dy * s) / f.rx, v = (dx * s + dy * c) / f.ry;
  return u * u + v * v <= k * k;
}

// ---------- what lies at a point ----------
// kinds: alveus so sp sr slm ml gcl hilus ca4 | ph(I..VI, wm) | fimbria | fissure | white | out
export const KIND = { out: 0, alveus: 1, so: 2, sp: 3, sr: 4, slm: 5, ml: 6, gcl: 7, hilus: 8, ca4: 9, phI: 10, phII: 11, phIII: 12, phIV: 13, phV: 14, phVI: 15, phwm: 16, fimbria: 17, fissure: 18, white: 19 };
const KIND_NAME = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [v, k]));
export const kindName = k => KIND_NAME[k];

// out: { kind, family ('ca' | 'dg' | 'ph' | null), u, d }
export function classify(x, y, out = {}) {
  const [nca, ndg, nph] = nearests();
  out.family = null; out.u = 0; out.d = 0; out.kind = KIND.white;
  if (insideFimbria(x, y)) { out.kind = KIND.fimbria; return out; }
  nca.at(x, y); ndg.at(x, y); nph.at(x, y);
  // the hook (CA3c / CA4): a thin band of scattered large cells inside the hilus
  if (nca.u > STRATA_END && !nca.a && Math.abs(nca.d) < 0.3) { out.family = 'ca'; out.u = nca.u; out.d = nca.d; out.kind = KIND.ca4; return out; }
  // the strata of CA1 to CA3 and the subiculum
  const dCa = nca.d, inCa = !nca.a && nca.u <= STRATA_END && dCa >= CA_LAYERS.alveus[0] && dCa < slmEnd(nca.u);
  const eDg = ndg.d, inDg = eDg >= DG_LAYERS.hilus[0] && eDg < DG_LAYERS.ml[1] && (!ndg.a || (eDg < 0 ? Math.abs(ndg.a) < 1.6 : ndg.r < 0.58));
  const ePh = nph.d, inPh = ePh >= -PH_DEPTH0 && ePh < PH_LAYERS.wm[1] - PH_DEPTH0 && (!nph.a || (nph.i === 0 && nph.r < 1.0 + ePh * 0));
  if (inCa && (!inDg || Math.abs(dCa) <= Math.abs(eDg) + 0.4)) {
    out.family = 'ca'; out.u = nca.u; out.d = dCa;
    const L = CA_LAYERS;
    out.kind = dCa < L.alveus[1] ? KIND.alveus : dCa < L.so[1] ? KIND.so : dCa < L.sp[1] ? KIND.sp : dCa < srEnd(nca.u) ? KIND.sr : KIND.slm;
    return out;
  }
  if (inDg) {
    out.family = 'dg'; out.u = ndg.u; out.d = eDg;
    const L = DG_LAYERS;
    out.kind = eDg < L.hilus[1] ? KIND.hilus : eDg < L.gcl[1] ? KIND.gcl : KIND.ml;
    return out;
  }
  if (inPh) {
    out.family = 'ph'; out.u = nph.u; out.d = ePh;
    const p = ePh + PH_DEPTH0, L = PH_LAYERS;
    out.kind = p < L.I[1] ? KIND.phI : p < L.II[1] ? KIND.phII : p < L.III[1] ? KIND.phIII : p < L.IV[1] ? KIND.phIV : p < L.V[1] ? KIND.phV : p < L.VI[1] ? KIND.phVI : KIND.phwm;
    return out;
  }
  // between the sheets: the hippocampal fissure (cerebrospinal fluid space, pia and vessels) on the left,
  // white matter elsewhere
  const fiss = nca.d > slmEnd(nca.u) - 0.05 && nca.u < 0.62 && !nca.a && ndg.d > 0.3 && ndg.r < 1.6;
  out.kind = fiss ? KIND.fissure : KIND.white;
  return out;
}

// ---------- colours of the two looks ----------
const rgb = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const LOOKS = {
  // Nissl (cresyl violet): the dye binds the rough ER and the DNA, so cell bodies come out blue-violet
  // on a pale ground; white matter, which has almost no cell bodies, stays nearly unstained
  nissl: {
    bg: rgb(0xe4dfee), neuro: rgb(0xdcd5ea), wm: rgb(0xf2efe9), fissure: rgb(0xe9e3ee), pia: rgb(0xdcd2e4),
    dense: rgb(0xb4a4d4), mid: rgb(0xcbc0e1), ml: rgb(0xe0daee), slm: rgb(0xd7cfe8), sr: rgb(0xe3ddef), so: rgb(0xded8ec), alveus: rgb(0xf0ede8),
    cortex: [rgb(0xe3ddee), rgb(0xb5a3d3), rgb(0xcdc1e2), rgb(0xe6e1f0), rgb(0xb9a8d6), rgb(0xcfc4e4), rgb(0xf0ede8)],
    fimbria: rgb(0xf0ede6), vessel: rgb(0xc9a6bf),
  },
  // fresh tissue: grey matter is pinkish grey, white matter creamy; the layers show only as faint tone changes
  natural: {
    bg: rgb(0xd9c5bc), neuro: rgb(0xd6beb4), wm: rgb(0xeee5d2), fissure: rgb(0xd7a99f), pia: rgb(0xc99d94),
    dense: rgb(0xc2a39b), mid: rgb(0xcdb1a8), ml: rgb(0xdcc7be), slm: rgb(0xd5beb5), sr: rgb(0xdbc4ba), so: rgb(0xd8c1b7), alveus: rgb(0xeee6d4),
    cortex: [rgb(0xdfcbc2), rgb(0xc7aaa1), rgb(0xd1b9b0), rgb(0xdac5bc), rgb(0xc6a9a0), rgb(0xd0b8af), rgb(0xede4d1)],
    fimbria: rgb(0xf1e9d7), vessel: rgb(0xb3524a),
  },
};
export const LOOK_NAMES = Object.keys(LOOKS);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const CORTEX_EDGES = [0.2, 0.46, 0.9, 1.05, 1.4, 1.85];
function cortexColour(C, p, n2, islands) {
  let idx = 0; while (idx < 6 && p >= CORTEX_EDGES[idx]) idx++;
  let col = C.cortex[idx];
  const prev = idx > 0 ? C.cortex[idx - 1] : null, next = idx < 6 ? C.cortex[idx + 1] : null;
  const lo = idx > 0 ? CORTEX_EDGES[idx - 1] : -1, hi = idx < 6 ? CORTEX_EDGES[idx] : 9;
  if (prev) col = mix(prev, col, sm(lo - 0.05, lo + 0.05, p));
  if (next) col = mix(col, next, sm(hi - 0.05, hi + 0.05, p));
  if (islands) col = mix(col, C.cortex[2], 0.55 * (0.5 + 0.5 * n2));   // layer II comes in islands of cells
  return col;
}

// colour (r, g, b, 0..255) at a classified point, with soft edges between layers
function paintColour(P, k, look, n1, n2) {
  const C = LOOKS[look], d = k.d;
  let col;
  switch (k.kind) {
    case KIND.alveus: col = mix(C.alveus, C.so, sm(-0.62, -0.5, d)); break;
    case KIND.so: col = mix(mix(C.alveus, C.so, sm(-0.62, -0.5, d)), C.mid, sm(-0.3, -0.1, d) * 0.7); break;
    case KIND.sp: col = mix(C.dense, C.mid, 0.0); col = mix(col, C.mid, sm(0.05, 0.12, Math.abs(d)) * 0.6); break;
    case KIND.sr: { const se = srEnd(k.u); col = mix(C.mid, C.sr, sm(0.12, 0.2, d)); col = mix(col, C.slm, sm(se - 0.07, se + 0.05, d)); break; }
    case KIND.slm: { const se = srEnd(k.u), me = slmEnd(k.u); col = mix(C.sr, C.slm, sm(se - 0.03, se + 0.05, d)); col = mix(col, C.pia, sm(me - 0.08, me, d)); break; }
    case KIND.ml: col = mix(C.dense, C.ml, sm(0.09, 0.2, d)); col = mix(col, C.pia, sm(0.5, 0.58, d) * 0.7); break;
    case KIND.gcl: col = mix(C.dense, C.mid, sm(0.05, 0.09, Math.abs(d)) * 0.5); break;
    case KIND.hilus: col = mix(C.mid, C.neuro, sm(-0.3, -0.09, -d) * 0.9 + 0.1); break;
    case KIND.ca4: col = mix(C.neuro, C.mid, 1 - sm(0.1, 0.3, Math.abs(d))); break;
    case KIND.fimbria: col = C.fimbria; break;
    case KIND.fissure: col = mix(C.fissure, C.pia, n1 * 0.5 + 0.2); break;
    case KIND.white: col = mix(C.wm, C.bg, 0.15 + 0.25 * (0.5 + 0.5 * n1)); break;
    default: col = cortexColour(C, d + PH_DEPTH0, n2, k.kind === KIND.phII); break;
  }
  // the subiculum is the transition from the cortex of the parahippocampal gyrus to the three-layered hippocampus
  if (k.family === 'ca' && k.u < 0.1) col = mix(cortexColour(C, d + PH_DEPTH0, n2, false), col, sm(0.0, 0.1, k.u));
  return col;
}

// Painted section: a Uint8Array of RGBA, w x h, covering BOX plus a margin. Alpha 0 outside the outline and the fimbria.
// `looks` is a name or a list of names; all are painted in one pass (the classification is the expensive part). Returns data for the first and `images` for all.
export function paintSection(looks = 'nissl', w = 1280, seed = 'hippo-paint') {
  const list = Array.isArray(looks) ? looks : [looks];
  const m = 0.2, x0 = BOX.x0 - m, y0 = BOX.y0 - m, W = BOX.x1 - BOX.x0 + 2 * m, H = BOX.y1 - BOX.y0 + 2 * m;
  const h = Math.round(w * H / W), px = W / w;
  const images = Object.fromEntries(list.map(l => [l, new Uint8Array(w * h * 4)]));
  const noise = makeNoise3(41), rng = createRng(seed), k = {};
  // scanline mask of the outline
  const rowSpans = [];
  for (let j = 0; j < h; j++) {
    const y = y0 + H - (j + 0.5) * px, xs = [];
    for (let i = 0, jj = OUTLINE.length - 1; i < OUTLINE.length; jj = i++) {
      const [xi, yi] = OUTLINE[i], [xj, yj] = OUTLINE[jj];
      if ((yi > y) !== (yj > y)) xs.push((xj - xi) * (y - yi) / (yj - yi) + xi);
    }
    xs.sort((a, b) => a - b);
    rowSpans.push(xs);
  }
  for (let j = 0; j < h; j++) {
    const y = y0 + H - (j + 0.5) * px, xs = rowSpans[j];
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * px;
      let ins = false;
      for (let q = 0; q + 1 < xs.length; q += 2) if (x >= xs[q] && x < xs[q + 1]) { ins = true; break; }
      const o = (j * w + i) * 4;
      if (!ins && !insideFimbria(x, y)) continue;   // alpha stays 0
      classify(x, y, k);
      const n1 = noise.fbm(x * 9, y * 9, 1.3, 3), n2 = noise.fbm(x * 3.2 + 7, y * 3.2, 4.1, 3);
      // neuropil mottling and fibre texture: radial streaks in the strata that hold radial dendrites, tangential in white matter
      let g = 1 + 0.035 * noise.fbm(x * 38, y * 38, 2.2, 2) + 0.05 * (rng.next() - 0.5);
      if (k.kind === KIND.sr || k.kind === KIND.slm || k.kind === KIND.ml) g += 0.03 * noise.fbm(k.u * 90, k.d * 9, 3.3, 2);
      if (k.kind === KIND.alveus || k.kind === KIND.fimbria || k.kind === KIND.phwm) g += 0.025 * noise.fbm(x * 14 + y * 6, y * 70 - x * 28, 5.5, 2);
      for (const look of list) {
        const col = paintColour(null, k, look, n1, n2), data = images[look];
        data[o] = Math.max(0, Math.min(255, col[0] * g)); data[o + 1] = Math.max(0, Math.min(255, col[1] * g)); data[o + 2] = Math.max(0, Math.min(255, col[2] * g)); data[o + 3] = 255;
      }
    }
  }
  return { data: images[list[0]], images, w, h, x0, y0, W, H };
}

// ---------- the cell bodies ----------
// kinds of instanced cell: 'pyr' (pyramidal, triangular), 'gran' (small round, dense), 'big' (large pale: hilar mossy cells,
// interneurons, cortical neurons), 'glia' (small dark dots). Sizes are cell diameters in units (1 unit = 1.2 mm).
const D_PYR = 0.0165, D_GRAN = 0.0115, D_CORT = 0.017, D_BIG = 0.021, D_GLIA = 0.0085;

// dart throwing with a grid so cells do not overlap: returns accepted points
class Darts {
  constructor(minDist) { this.m = minDist; this.cell = minDist; this.g = new Map(); this.pts = []; }
  tryAdd(x, y, r = this.m) {
    const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const l = this.g.get((cx + a) * 7919 + (cy + b));
      if (l) for (const p of l) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r) return false;
    }
    const k = cx * 7919 + cy; let l = this.g.get(k); if (!l) { l = []; this.g.set(k, l); }
    l.push([x, y]); return true;
  }
}

// returns { pyr, gran, big, glia }: arrays of { x, y, rot, s, shade, field }
export function makeCells(seed = 'hippo-cells') {
  const rng = createRng(seed);
  const out = { pyr: [], gran: [], big: [], glia: [] };
  const darts = new Darts(0.0135);
  // --- pyramidal cells: CA1 to CA3 and subiculum, a band whose width and looseness change along the path
  const widthAt = u => (u < FIELDS.sub[1] ? 0.30 : u < FIELDS.ca1[1] ? 0.20 : u < FIELDS.ca2[1] ? 0.15 : 0.27);
  const sizeAt = u => (u < FIELDS.ca1[1] ? 1 : u < FIELDS.ca2[1] ? 0.95 : 1.12);
  for (let tries = 0; tries < 70000 && out.pyr.length < 11000; tries++) {
    const u = 0.004 + rng.next() * (STRATA_END - 0.004), w = widthAt(u);
    const d = Math.max(-w * 0.55, Math.min(w * 0.55, rng.gaussian(0, w * 0.28)));
    const [x, y] = at(CA, u, d);
    if (!darts.tryAdd(x, y, D_PYR * (u < FIELDS.ca1[1] ? 0.78 : 0.88))) continue;
    const i = Math.round(u * (CA.n - 1));
    out.pyr.push({ x, y, rot: Math.atan2(CA.ny[i], CA.nx[i]) - Math.PI / 2 + rng.gaussian(0, 0.22), s: D_PYR * sizeAt(u) * rng.range(0.85, 1.15), shade: rng.range(0.82, 1.1), u });
  }
  // scattered large cells in the hook (CA4)
  for (let k = 0, tries = 0; k < 90 && tries < 5000; tries++) {
    const u = STRATA_END + 0.005 + rng.next() * (1 - STRATA_END - 0.01), d = rng.gaussian(0, 0.12);
    const [x, y] = at(CA, u, d);
    if (!darts.tryAdd(x, y, D_BIG * 0.9)) continue;
    out.big.push({ x, y, rot: rng.range(0, 6.28), s: D_BIG * rng.range(0.9, 1.2), shade: rng.range(0.8, 1), u }); k++;
  }
  // --- granule cells of the dentate gyrus: two or three cells deep per 0.2 mm (smaller, denser)
  const dg = new Darts(0.0105);
  for (let tries = 0; tries < 90000 && out.gran.length < 13000; tries++) {
    const u = 0.01 + rng.next() * 0.98;
    const d = Math.max(-0.1, Math.min(0.1, rng.gaussian(0, 0.04)));
    const [x, y] = at(DG, u, d);
    if (!dg.tryAdd(x, y, D_GRAN * 0.82)) continue;
    out.gran.push({ x, y, rot: rng.range(0, 6.28), s: D_GRAN * rng.range(0.85, 1.12), shade: rng.range(0.8, 1.1), u });
  }
  // hilar cells: large, pale, sparse
  for (let k = 0, tries = 0; k < 150 && tries < 9000; tries++) {
    const u = 0.12 + rng.next() * 0.76, e = -rng.range(0.15, 1.35);
    const [x, y] = at(DG, u, e);
    if (!dg.tryAdd(x, y, D_BIG * 1.4)) continue;
    out.big.push({ x, y, rot: rng.range(0, 6.28), s: D_BIG * rng.range(0.9, 1.25), shade: rng.range(0.75, 1), u }); k++;
  }
  // --- interneurons in the strata (sparse), and the rows of small glial nuclei in the white matter
  for (let k = 0, tries = 0; k < 210 && tries < 9000; tries++) {
    const u = 0.1 + rng.next() * 0.74, d = rng.pick([rng.range(-0.5, -0.16), rng.range(0.14, 1.2)]);
    const [x, y] = at(CA, u, d);
    if (!darts.tryAdd(x, y, D_BIG * 1.6)) continue;
    out.big.push({ x, y, rot: rng.range(0, 6.28), s: D_BIG * rng.range(0.7, 1), shade: rng.range(0.8, 1), u }); k++;
  }
  for (let k = 0; k < 520; k++) {
    const u = 0.02 + rng.next() * 0.84, d = rng.range(-0.8, -0.58);
    const [x, y] = at(CA, u, d);
    out.glia.push({ x, y, rot: rng.range(0, 6.28), s: D_GLIA * rng.range(0.8, 1.2), shade: 1, u });
  }
  for (let k = 0; k < 600; k++) {   // glia scattered through the grey matter
    const u = rng.range(0.02, 0.85), d = rng.range(-0.5, 1.2);
    const [x, y] = at(CA, u, d);
    out.glia.push({ x, y, rot: rng.range(0, 6.28), s: D_GLIA * rng.range(0.8, 1.2), shade: 1, u });
  }
  // --- the cortex of the parahippocampal gyrus (entorhinal): layer II in islands, III, V, VI; I and IV nearly empty
  const ph = new Darts(0.0145);
  const noise = makeNoise3(77), cortex = [];
  const layers = [['II', PH_LAYERS.II, 0.0], ['III', PH_LAYERS.III, 0.0], ['V', PH_LAYERS.V, 0.0], ['VI', PH_LAYERS.VI, 0.0]];
  for (let tries = 0; tries < 60000 && cortex.length < 4200; tries++) {
    const u = rng.next() * 0.97, [name, [a, b]] = rng.pick(layers), p = rng.range(a, b);
    const [x, y] = at(PH, u, p - PH_DEPTH0);
    const isl = noise.fbm(x * 5.5, y * 5.5, 2.2, 2);
    if (name === 'II' && isl < 0.02) continue;                  // islands
    if (name === 'III' && rng.next() > 0.55) continue;
    if (name === 'VI' && rng.next() > 0.45) continue;
    if (!ph.tryAdd(x, y, D_CORT * (name === 'II' ? 0.82 : 1.0))) continue;
    const i = Math.round(u * (PH.n - 1));
    cortex.push({ x, y, rot: Math.atan2(PH.ny[i], PH.nx[i]) - Math.PI / 2 + rng.gaussian(0, 0.3), s: D_CORT * (name === 'II' ? 0.95 : name === 'V' ? 1.2 : 1) * rng.range(0.85, 1.15), shade: rng.range(0.8, 1.05), u });
  }
  out.cort = cortex;
  return out;
}

// ---------- the nerve pathways, in section coordinates ----------
// Control points follow the real routes: perforant path (entorhinal cortex -> fissure -> dentate molecular layer, and -> CA1
// stratum lacunosum-moleculare), mossy fibres (granule cells -> hilus -> CA3 stratum lucidum), Schaffer collaterals (CA3 -> CA1
// stratum radiatum), CA1 -> subiculum -> entorhinal cortex. Each is a list of fibre routes (a bundle).
export function pathways() {
  const P = {};
  const ecA = at(PH, 0.22, -0.5 + 0.0), ecB = at(PH, 0.5, -0.35);
  // perforant path to the dentate molecular layer (top arm, reached through the fissure; and the bottom arm from below)
  P.perforant = {
    id: 'perforant', color: 0x4f78c0, fibres: 14, spread: 0.07,
    routes: [
      [ecA, at(PH, 0.55, 0.0), at(PH, 0.95, 0.3), at(CA, 0.03, -0.05), at(CA, 0.06, 0.55), [-3.15, -0.6], [-2.75, 0.2], [-2.55, 0.95], at(DG, 0.5, 0.33), at(DG, 0.3, 0.33), at(DG, 0.12, 0.33)],
      [ecB, at(PH, 0.35, 0.55), [-0.9, -3.0], [-0.55, -2.5], at(DG, 0.86, 0.34), at(DG, 0.93, 0.34), at(DG, 0.99, 0.34)],
    ],
    // the temporoammonic part: along CA1 stratum lacunosum-moleculare
    extra: [[at(CA, 0.03, -0.05), at(CA, 0.1, 1.1), at(CA, 0.2, 1.12), at(CA, 0.3, 1.12), at(CA, 0.4, 1.12)]],
  };
  // mossy fibres: from the granule cells of both blades, through the hilus, along CA3 (stratum lucidum)
  P.mossy = {
    id: 'mossy', color: 0x2f9a7e, fibres: 12, spread: 0.05,
    routes: [
      [at(DG, 0.22, 0), at(DG, 0.22, -0.55), [1.6, 0.3], at(CA, 1.0, 0.12), at(CA, 0.94, 0.16), at(CA, 0.88, 0.18), at(CA, 0.8, 0.18), at(CA, 0.72, 0.18), at(CA, 0.64, 0.18)],
      [at(DG, 0.75, 0), at(DG, 0.75, -0.55), [1.6, -0.35], at(CA, 1.0, 0.1), at(CA, 0.94, 0.14), at(CA, 0.88, 0.16), at(CA, 0.8, 0.16), at(CA, 0.7, 0.16)],
    ],
  };
  // Schaffer collaterals: from CA3 across CA2 into CA1 stratum radiatum
  P.schaffer = {
    id: 'schaffer', color: 0xd48a2a, fibres: 16, spread: 0.1,
    routes: [[at(CA, 0.66, 0.02), at(CA, 0.64, 0.4), at(CA, 0.58, 0.5), at(CA, 0.5, 0.5), at(CA, 0.42, 0.48), at(CA, 0.34, 0.46), at(CA, 0.26, 0.44), at(CA, 0.19, 0.4)]],
  };
  // CA1 -> subiculum (along stratum oriens), then subiculum -> entorhinal cortex
  P.ca1sub = {
    id: 'ca1sub', color: 0xb1509a, fibres: 10, spread: 0.05,
    routes: [[at(CA, 0.3, -0.06), at(CA, 0.28, -0.28), at(CA, 0.2, -0.3), at(CA, 0.12, -0.26), at(CA, 0.05, -0.14), at(CA, 0.0, -0.1), at(PH, 0.98, -0.1), at(PH, 0.85, -0.3), at(PH, 0.7, -0.4)]],
  };
  return P;
}
