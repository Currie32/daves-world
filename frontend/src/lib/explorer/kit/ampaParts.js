// The parts of one AMPA receptor, described in words and generated as organic blobs (see blobs.js).
//
// Everything is in nanometres in the receptor's own frame: the origin is the middle of the lipid
// bilayer, +y points out of the cell (towards the cleft) and the pore runs along y. The receptor is a
// dimer of dimers: subunits A and B form the front dimer (z > 0) and the back dimer is the same pair
// turned 180 degrees about y. Subunit A sits at +x and B is its mirror image (x -> -x), so the two
// D1 lobes of a dimer meet at x = 0 (the dimer interface) and the glutamate clefts face outwards.
//
// Sizes follow the published full-length structure in outline (Sobolevsky, Rosconi & Gouaux, Nature
// 2009): about 16 nm from the amino-terminal domains down to the C-terminal tails. The lumps are our
// own, not coordinates from a structure file.
//
// Layers, from the top (y in nm): amino-terminal domains (ATD) 9 to 13; ligand-binding domains (LBD)
// 3.5 to 9, each a clamshell of D1 (upper) and D2 (lower); transmembrane domain (TMD) -2.6 to 3
// with helices M1, M3, M4 and the re-entrant M2 loop; C-terminal tails below.
import * as THREE from 'three';
import { blobGeometry, generateResidues, ellipsoid } from './blobs.js';
import { mergeColored } from './lipids.js';
import { tubeGeometry } from './tube.js';

// ---- the one description, as descriptors in the frame of subunit A (+x, +z) ----
const E = (c, r, rr, color, o = {}) => ({ t: 'e', c, r, rr, color, ...o });
const P = (pts, rr, color, o = {}) => ({ t: 'p', pts, rr, color, ...o });
const S = (spheres, color) => ({ t: 's', spheres, color });

const H = Math.SQRT1_2;
// a point given as distance d from the pore axis along the subunit's diagonal, s sideways, and height y
export const tp = (d, s, y) => [(d - s) * H, y, (d + s) * H];

// palette (pastels, one hue per structure so the layers read at a glance)
export const COL = {
  atd1: 0xb9cdf6, atd2: 0xc9d8fa, d1: 0xc9bff2, d2: 0xe3b9ee, m1: 0x8fb9ea, m4: 0x9cc4ee, m3: 0xf0a95a,
  m2: 0xe77d93, filter: 0xd9546e, linker: 0xd9c9a2, tail: 0xe9dba9, tarp: 0xb5dba9, tarp2: 0xc9e6bd,
};

// the clamshell hinge, in subunit A's frame: D2 turns about the z axis through this point
export const HINGE = [0.9, 6.45, 2.3];
// where the linker leaves the lower lobe (D2, in its closed pose) and where it meets the top of M3
export const LINKER_FROM = [2.1, 4.35, 2.05];
export const M3_TOP = tp(0.72, 0, 2.9);          // closed
export const M3_BOTTOM = tp(1.75, 0, -2.5);      // the helices tilt about this end
export const M3_TOP_OPEN = tp(1.27, 0, 2.9);     // the top of each helix moves about 0.55 nm (5 Å) when the gate opens
// the glutamate pocket, in D1's frame (between D1 and D2, on the outer side of the clamshell)
export const SITE = [2.55, 6.45, 2.3];
// the middle of the clamshell, about which the dimer interface rotates when it lets go
export const CLAM_PIVOT = [1.5, 6.4, 2.3];

const DESCS = {
  atd: [
    E([1.45, 11.55, 3.0], [1.35, 1.15, 1.55], [0.6, 0.88], COL.atd1),
    E([1.85, 10.15, 2.9], [1.4, 1.1, 1.5], [0.6, 0.88], COL.atd2),
    P([[1.7, 9.3, 2.8], [1.5, 8.8, 2.5]], 0.5, COL.atd2),
  ],
  d1: [
    E([1.4, 7.8, 2.3], [1.4, 0.85, 1.4], [0.55, 0.8], COL.d1),
    P([[0.95, 7.2, 2.3], [0.95, 6.45, 2.3]], 0.5, COL.d1),
    P([[0.95, 7.1, 1.55], [0.95, 6.45, 1.6]], 0.45, COL.d1),
  ],
  d2: [
    E([2.7, 5.2, 2.3], [1.4, 0.85, 1.35], [0.55, 0.8], COL.d2),
    P([[2.4, 4.6, 2.15], LINKER_FROM], 0.45, COL.d2),
  ],
  m3: [
    P([M3_TOP, tp(1.235, 0, 0.2), M3_BOTTOM], 0.5, COL.m3, { spacing: 0.34 }),
  ],
  m2: [
    P([tp(1.95, 0.6, -2.7), tp(1.7, 0.6, -1.3), tp(1.4, 0.6, -0.1), tp(1.02, 0.6, -0.45), tp(0.9, 0.6, -1.05)], 0.36, COL.m2, { spacing: 0.3 }),
    S([[...tp(0.9, 0.6, -1.05), 0.4]], COL.filter),
  ],
  tmd: [
    P([tp(2.95, -1.3, -2.7), tp(2.9, -1.3, 0), tp(2.95, -1.3, 3.0)], 0.5, COL.m1, { spacing: 0.34 }),
    P([tp(3.3, 1.5, 3.0), tp(3.35, 1.5, 0), tp(3.35, 1.5, -2.7)], 0.5, COL.m4, { spacing: 0.34 }),
  ],
  ctail: [
    P([tp(3.35, 1.5, -2.6), tp(3.2, 2.0, -3.3), tp(2.8, 2.5, -3.7), tp(2.3, 3.0, -3.75)], 0.3, COL.tail, { spacing: 0.26 }),
  ],
};

const mirrorDesc = (d, m) => {
  const f = m ? -1 : 1, fp = p => [f * p[0], p[1], p[2]];
  if (d.t === 'e') return { env: ellipsoid(fp(d.c), d.r), r: d.rr, color: d.color, ...(d.n ? { n: d.n } : {}) };
  if (d.t === 'p') return { path: d.pts.map(fp), r: d.rr, spacing: d.spacing ?? 0.4, jitter: 0.03, color: d.color };
  return { spheres: d.spheres.map(([x, y, z, r]) => [f * x, y, z, r]), color: d.color };
};
const compile = (names, mirror) => names.flatMap(n => DESCS[n].map(d => mirrorDesc(d, mirror)));

// ---- the specs: one dimer (A + B) for the static parts, one subunit (A or B) for the moving ones ----
const SEEDS = { atd: 31, tmd: 32, m2: 33, ctail: 34, d1A: 35, d1B: 36, d2A: 37, d2B: 38, m3A: 39, m3B: 40, tarp: 41 };
const SPECS = {};
for (const n of ['atd', 'tmd', 'm2', 'ctail']) SPECS[n] = () => ({ seed: SEEDS[n], sigma: 0.5, ao: 0.36, domains: [...compile([n], false), ...compile([n], true)] });
for (const n of ['d1', 'd2', 'm3']) {
  SPECS[`${n}A`] = () => ({ seed: SEEDS[`${n}A`], sigma: 0.5, ao: 0.36, domains: compile([n], false) });
  SPECS[`${n}B`] = () => ({ seed: SEEDS[`${n}B`], sigma: 0.5, ao: 0.36, domains: compile([n], true) });
}

// The TARP (stargazin-like) auxiliary subunit sits beside the transmembrane domain, outside the pore
// axis, in global coordinates: four helices, a small extracellular domain that reaches up towards
// the lower lobes, and a short tail inside the cell.
export const TARP_AT = [5.5, -1.7];             // x, z of its middle (nm)
SPECS.tarp = () => {
  const [cx, cz] = TARP_AT, hel = (dx, dz, y0, y1) => ({ path: [[cx + dx, y0, cz + dz], [cx + dx, (y0 + y1) / 2, cz + dz], [cx + dx, y1, cz + dz]], r: 0.4, spacing: 0.32, jitter: 0.03, color: COL.tarp });
  return {
    seed: SEEDS.tarp, sigma: 0.5, ao: 0.36,
    domains: [
      hel(-0.55, -0.55, -2.6, 2.7), hel(0.6, -0.5, -2.6, 2.7), hel(-0.5, 0.6, -2.6, 2.7), hel(0.6, 0.6, -2.6, 2.7),
      { env: ellipsoid([cx - 0.5, 3.9, cz], [1.3, 0.9, 1.1]), r: [0.55, 0.8], color: COL.tarp2 },
      { path: [[cx - 0.2, 2.9, cz], [cx - 0.6, 3.5, cz]], r: 0.4, spacing: 0.3, jitter: 0.02, color: COL.tarp2 },
      { path: [[cx + 0.2, -2.7, cz + 0.2], [cx + 0.7, -3.4, cz + 0.4], [cx + 1.3, -3.9, cz + 0.3]], r: 0.3, spacing: 0.26, jitter: 0.03, color: COL.tail },
    ],
  };
};

// grid cell (nm) for [low, high] detail
const CELL = { lo: 1.0, hi: 0.4 };
// the feature size (nm) of the high-detail parts: the grid cell they are built on, which decides when the low form is a visible change
export const ampaPartFeature = () => CELL.hi;
export const AMPA_PARTS = Object.keys(SPECS);

const resCache = new Map(), geoCache = new Map();
// raw nanometre geometry (cached; clone before changing). lod: 'lo' or 'hi'.
export function ampaPartNm(name, lod = 'hi') {
  const key = `${name}:${lod}`;
  if (geoCache.has(key)) return geoCache.get(key);
  if (!SPECS[name]) throw new Error(`unknown AMPA part ${name}`);
  if (!resCache.has(name)) { const spec = SPECS[name](); resCache.set(name, { spec, res: generateResidues(spec) }); }
  const e = resCache.get(name);
  const g = blobGeometry(e.spec, CELL[lod], e.res);
  geoCache.set(key, g);
  return g;
}
export const ampaPartLods = name => ({ lo: ampaPartNm(name, 'lo').clone(), hi: ampaPartNm(name, 'hi').clone() });

// bounds (nm) of everything one dimer's parts are described with, mirrored and turned for all four subunits
export function ampaEnvelopeHeight() {
  let lo = Infinity, hi = -Infinity;
  for (const n of ['atd', 'tmd', 'm2', 'ctail', 'd1A', 'd2A', 'm3A']) {
    for (const d of SPECS[n]().domains) {
      const grow = (y, r = 0) => { lo = Math.min(lo, y - r); hi = Math.max(hi, y + r); };
      if (d.env) { grow(d.env.min[1]); grow(d.env.max[1]); } else if (d.path) { const r = Array.isArray(d.r) ? Math.max(...d.r) : d.r; d.path.forEach(p => grow(p[1], r)); } else if (d.spheres) d.spheres.forEach(([, y, , r]) => grow(y, r));
    }
  }
  return { min: lo, max: hi };
}

// ---- glutamate: ball-and-stick, at life size (about 0.8 nm long including the carboxyl oxygens) ----
// carbons green, oxygens red, nitrogen blue; the origin is the middle of the molecule
const GC = 0x8fd19e, GO = 0xf08585, GN = 0x7fa6f2;
export function glutamateGeometry() {
  const atoms = [
    ['C', 0.00, 0.00, 0], ['C', 0.14, -0.09, 0], ['C', 0.29, 0.00, 0], ['C', 0.43, -0.09, 0], ['C', 0.58, 0.00, 0],
    ['N', 0.14, -0.25, 0.03],
    ['O', -0.06, 0.12, 0.02], ['O', -0.10, -0.10, -0.02], ['O', 0.64, 0.12, 0.02], ['O', 0.68, -0.10, -0.02],
  ];
  const bonds = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [0, 6], [0, 7], [4, 8], [4, 9]];
  const cx = 0.29, cy = -0.06, R = { C: 0.1, N: 0.105, O: 0.095 }, COLR = { C: GC, N: GN, O: GO };
  const at = ([, x, y, z]) => new THREE.Vector3(x - cx, y - cy, z);
  const parts = atoms.map(a => { const g = new THREE.SphereGeometry(R[a[0]], 12, 8); const p = at(a); g.translate(p.x, p.y, p.z); return [g, COLR[a[0]]]; });
  for (const [i, j] of bonds) parts.push([tubeGeometry([at(atoms[i]), at(atoms[j])], 0.035, 5, false), 0xcfc7bb]);
  return mergeColored(parts);
}

// the molecule's length in nm (for the part text and the tests)
export const GLUTAMATE_NM = 0.8;
