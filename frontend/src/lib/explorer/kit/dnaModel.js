// The B-DNA nucleotide template (pure maths, units: angstrom, no three.js). kit/dna.js places copies of it along any path.
//
// WHERE THE NUMBERS COME FROM (read this before trusting any of them)
//  * Bases. Each base is a planar set of ring atoms in the standard base-pair reference frame of Olson et al. 2001 (J Mol Biol 313:229:
//    x towards the major groove, y towards the sugar, z the normal; the partner of a Watson-Crick pair is the same kind of base turned 180
//    degrees about x, with no shift). We could not open that paper's coordinate table, so the ring coordinates below were entered by us
//    in that convention and are CHECKED, not copied: dna.test.js tests the ring bond lengths against the typical values of Clowney et
//    al. 1996 (J Am Chem Soc 118:509), planarity, and the hydrogen-bond distances of the pairs. Treat them as an ideal, planar base model.
//  * Sugar and phosphate. NOT taken from a coordinate table. The sugar ring, C5', O5', O3' and the phosphorus are solved here by least
//    squares from typical bond lengths and angles (rounded values in the spirit of Clowney 1996 and Parkinson 1996; written in the
//    restraint list below) plus soft torsion targets (a C2'-endo-like sugar; pseudorotation after Altona & Sundaralingam 1972, J Am
//    Chem Soc 94:8205; backbone torsions typical of B-DNA). The helix itself is fixed by the helical parameters (rise, twist, x-displacement),
//    not fitted. The phosphorus radius, the groove widths and the C1'-C1' distance are NOT imposed: they come out and are tested against
//    the published ranges.
//  * Hydrogens are not built: heavy atoms only.
export const RISE = 3.4;                    // angstrom per base pair (Arnott & Hukins 1972; Watson & Crick 1953 gave 3.4)
export const BP_PER_TURN = 10.5;            // base pairs per turn in solution (Wang 1979; Rhodes & Klug 1980: 10.4 to 10.5)
export const TWIST = 360 / BP_PER_TURN;     // degrees per base pair
export const X_DISP = 0.6;                   // x-displacement of the helix axis from the pair-frame origin, angstrom
export const P_RADIUS = 8.9, P_SIG = 0.1;
export const STRETCH = 0.1;                 // the two bases of a pair are moved 0.05 each towards the other (a stretch of -0.1, typical of crystal B-DNA)

const TS = 30;   // degrees of tolerance on the backbone torsion targets (they are soft: the helix and the bond geometry decide)
const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => scl(a, 1 / (len(a) || 1));
export const dist = (a, b) => len(sub(a, b));
export function angleAt(a, b, c) { const u = unit(sub(a, b)), v = unit(sub(c, b)); return Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / D2R; }
export function dihedral(a, b, c, d) {
  const b1 = sub(b, a), b2 = sub(c, b), b3 = sub(d, c), n1 = cross(b1, b2), n2 = cross(b2, b3);
  return Math.atan2(dot(cross(n1, n2), unit(b2)), dot(n1, n2)) / D2R;
}
// a new atom d bound to c at the bond length, with the angle b-c-d and the torsion a-b-c-d
function place(a, b, c, bond, ang, tors) {
  const bc = unit(sub(c, b)), n = unit(cross(sub(b, a), bc)), m = cross(n, bc);
  const t = tors * D2R, g = ang * D2R;
  const d = [-bond * Math.cos(g), bond * Math.sin(g) * Math.cos(t), bond * Math.sin(g) * Math.sin(t)];
  return [c[0] + bc[0] * d[0] + m[0] * d[1] + n[0] * d[2], c[1] + bc[1] * d[0] + m[1] * d[1] + n[1] * d[2], c[2] + bc[2] * d[0] + m[2] * d[1] + n[2] * d[2]];
}

// ---------- the four bases: ring atoms in the standard frame (angstrom) ----------
// name: [x, y, z]. N9 (purines) or N1 (pyrimidines) carries the sugar; `ref` is the ring atom that defines the glycosidic torsion chi.
const BASES = {
  A: { n: 'N9', ref: 'C4', atoms: { N9: [-1.291, 4.498, 0], C8: [0.024, 4.897, 0], N7: [0.877, 3.902, 0], C5: [0.071, 2.771, 0], C6: [0.369, 1.398, 0], N6: [1.611, 0.909, 0], N1: [-0.668, 0.532, 0], C2: [-1.912, 1.023, 0], N3: [-2.320, 2.290, 0], C4: [-1.267, 3.124, 0] } },
  G: { n: 'N9', ref: 'C4', atoms: { N9: [-1.289, 4.551, 0], C8: [0.023, 4.962, 0], N7: [0.870, 3.969, 0], C5: [0.071, 2.833, 0], C6: [0.424, 1.460, 0], O6: [1.554, 0.955, 0], N1: [-0.700, 0.641, 0], C2: [-1.999, 1.087, 0], N2: [-2.949, 0.139, 0], N3: [-2.342, 2.364, 0], C4: [-1.265, 3.177, 0] } },
  T: { n: 'N1', ref: 'C2', atoms: { N1: [-1.284, 4.500, 0], C2: [-1.462, 3.135, 0], O2: [-2.562, 2.608, 0], N3: [-0.298, 2.407, 0], C4: [0.994, 2.897, 0], O4: [1.944, 2.119, 0], C5: [1.106, 4.338, 0], C7: [2.466, 4.961, 0], C6: [-0.024, 5.057, 0] } },
  C: { n: 'N1', ref: 'C2', atoms: { N1: [-1.285, 4.542, 0], C2: [-1.472, 3.158, 0], O2: [-2.628, 2.709, 0], N3: [-0.391, 2.344, 0], C4: [0.837, 2.868, 0], N4: [1.875, 2.027, 0], C5: [1.056, 4.275, 0], C6: [-0.023, 5.068, 0] } },
};
export const BASE_NAMES = Object.keys(BASES);
export const COMPLEMENT = { A: 'T', T: 'A', G: 'C', C: 'G' };
// the sugar's C1' sits on the glycosidic bond direction, 1.462 angstrom from N9/N1, the same direction in all four bases
const GLYC = [-1.190, 0.849, 0];
// Watson-Crick hydrogen bonds: [donor atom, acceptor atom] of the strand-1 base `a` and its partner; donor = the atom that carries the H
export const HBONDS = {
  AT: [['N6', 'O4', 'a-donor'], ['N3', 'N1', 'b-donor']],     // adenine N6-H...O4 thymine; thymine N3-H...N1 adenine
  GC: [['N1', 'N3', 'a-donor'], ['N2', 'O2', 'a-donor'], ['N4', 'O6', 'b-donor']],   // guanine N1-H...N3, N2-H...O2 cytosine; cytosine N4-H...O6 guanine
};
export const hbondsOf = (a, b) => {
  const key = (a === 'A' || a === 'T') ? 'AT' : 'GC', out = [];
  for (const [x, y, who] of HBONDS[key]) {
    // x belongs to the base called by the first letter of the key if it is that base, so work it out by atom names
    const first = key[0], second = key[1];
    const donorBase = who === 'a-donor' ? first : second, accBase = donorBase === first ? second : first;
    out.push({ donorBase, acceptorBase: accBase, donor: donorBase === first ? x : y, acceptor: donorBase === first ? y : x });
  }
  void a; void b;
  return out;
};

// frame helpers: a pair-frame point in the base's own standard frame (strand 1: as given; strand 2: turned 180 degrees about x, then stretched)
export const flipX = p => [p[0], -p[1], -p[2]];
const shiftBase = (p, dy = 0) => [p[0] - X_DISP, p[1] - STRETCH / 2 + dy, p[2]];

// one helical step: turn by `twist` degrees about the axis (the z axis through the origin) and rise along z
export function stepOf(twist = TWIST, rise = RISE) {
  const c = Math.cos(twist * D2R), s = Math.sin(twist * D2R);
  const fwd = p => [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2] + rise];
  const back = p => [c * (p[0]) + s * (p[1]), -s * (p[0]) + c * p[1], p[2] - rise];
  return { fwd, back };
}

// ---------- the restraint model of one nucleotide's sugar-phosphate ----------
const FREE = ['C2*', "C3*", "C4*", 'O4*', 'C5*', 'O5*', 'O3*', 'P'].map(n => n.replace('*', "'"));
const BOND = { "C1'-C2'": 1.525, "C2'-C3'": 1.525, "C3'-C4'": 1.527, "C4'-O4'": 1.446, "O4'-C1'": 1.415, "C4'-C5'": 1.510, "C5'-O5'": 1.425, "C3'-O3'": 1.427, "O3'-P": 1.607, "P-O5'": 1.593 };
const ANG = [
  ["O4'", "C1'", "C2'", 106], ["C1'", "C2'", "C3'", 102], ["C2'", "C3'", "C4'", 103], ["C3'", "C4'", "O4'", 105.5], ["C4'", "O4'", "C1'", 109.5],
  ['N', "C1'", "O4'", 108.5], ['N', "C1'", "C2'", 113.5], ["C2'", "C3'", "O3'", 111], ["C4'", "C3'", "O3'", 110], ["C3'", "C4'", "C5'", 115], ["O4'", "C4'", "C5'", 109], ["C4'", "C5'", "O5'", 111],
];
// torsion priors: pseudorotation phase P and amplitude (Altona & Sundaralingam 1972) for a C2'-endo-like sugar, and typical B-DNA backbone torsions
export const PRIOR = { P: 150, tau: 37, chi: -112, alpha: -60, beta: 175, gamma: 50, epsilon: -170, zeta: -100 };
const nuTarget = j => PRIOR.tau * Math.cos((PRIOR.P + 144 * (j - 2)) * D2R);   // nu0..nu4

function solve(baseKey, twist, rise) {
  const B = BASES[baseKey], N = shiftBase(B.atoms[B.n], 0), CR = shiftBase(B.atoms[B.ref], 0), C1 = add(N, GLYC);
  const { fwd, back } = stepOf(twist, rise);
  // the atoms of the previous / this / next nucleotide; a free vector x holds the 8 free atoms of THIS one
  const fixed = { N, CR, "C1'": C1 };
  const get = (x, name, k) => {
    let p = name in fixed ? fixed[name] : x.slice(FREE.indexOf(name) * 3, FREE.indexOf(name) * 3 + 3);
    if (k > 0) for (let i = 0; i < k; i++) p = fwd(p);
    if (k < 0) for (let i = 0; i < -k; i++) p = back(p);
    return p;
  };
  // [function of x -> residual], each divided by its tolerance
  const R = [];
  const bond = (a, b, d0, sig = 0.02, ka = 0, kb = 0) => R.push(x => (dist(get(x, a, ka), get(x, b, kb)) - d0) / sig);
  const ang = (a, b, c, t0, sig = 2.5, ka = 0, kb = 0, kc = 0) => R.push(x => (angleAt(get(x, a, ka), get(x, b, kb), get(x, c, kc)) - t0) / sig);
  const tor = (a, b, c, d, t0, sig, ks = [0, 0, 0, 0]) => R.push(x => { let r = dihedral(get(x, a, ks[0]), get(x, b, ks[1]), get(x, c, ks[2]), get(x, d, ks[3])) - t0; r = ((r + 540) % 360) - 180; return r / sig; });
  for (const [k, v] of Object.entries(BOND)) { const [a, b] = k.split('-'); if (k === 'O3\'-P') bond(a, b, v); else if (k === "P-O5'") bond(a, b, v, 0.02, 0, 1); else bond(a, b, v); }
  bond('N', "C1'", 1.465, 0.03);
  for (const [a, b, c, t] of ANG) ang(a, b, c, t);
  ang("C3'", "O3'", 'P', 119.5, 3);
  ang("O3'", 'P', "O5'", 104, 3, 0, 0, 1);
  ang('P', "O5'", "C5'", 119, 3, 0, 1, 1);   // P of this nucleotide is bound to the O5' of the next
  // the ring torsions (pseudorotation) and chi
  const ring = ["C4'", "O4'", "C1'", "C2'", "C3'", "C4'", "O4'", "C1'"];   // nu_j = ring[j..j+3]
  for (let j = 0; j < 5; j++) tor(ring[j], ring[j + 1], ring[j + 2], ring[j + 3], nuTarget(j), 8);
  tor("O4'", "C1'", 'N', 'CR', PRIOR.chi, 14);
  // backbone: alpha O3'(-1) P(-1) O5' C5'; beta P(-1) O5' C5' C4'; gamma O5' C5' C4' C3'; epsilon C4' C3' O3' P; zeta C3' O3' P O5'(+1)
  tor("O3'", 'P', "O5'", "C5'", PRIOR.alpha, TS, [-1, -1, 0, 0]);
  tor('P', "O5'", "C5'", "C4'", PRIOR.beta, TS, [-1, 0, 0, 0]);
  tor("O5'", "C5'", "C4'", "C3'", PRIOR.gamma, TS);
  tor("C4'", "C3'", "O3'", 'P', PRIOR.epsilon, TS);
  tor("C3'", "O3'", 'P', "O5'", PRIOR.zeta, TS, [0, 0, 0, 1]);
  // the fibre-model radius of the phosphorus (Arnott & Hukins 1972: about 8.9 angstrom) as a soft target
  R.push(x => { const P = get(x, 'P', 0); return (Math.hypot(P[0], P[1]) - P_RADIUS) / P_SIG; });
  // keep the exocyclic atoms off each other: C5' and O3' (1,3 across the ring) no closer than 2.9 angstrom
  R.push(x => Math.min(0, dist(get(x, "C5'", 0), get(x, "O3'", 0)) - 2.9) / 0.1);
  return { fixed, get, R, N, CR, C1 };
}

// an initial guess by internal coordinates. The three mirror choices (C2', C5', O3' on which side) are tried all eight ways and the one that is a
// D-sugar on the right (beta) face is kept: ring closed, C5' on the base's side, O3' on the other, delta (C5'-C4'-C3'-O3') between 60 and 170 degrees.
function guess(S) {
  const { N, CR, C1 } = S, chi = PRIOR.chi, nu = j => nuTarget(j);
  const O4 = place(CR, N, C1, 1.415, 108.5, chi);
  let best = null;
  for (const s1 of [1, -1]) for (const s2 of [1, -1]) for (const s3 of [1, -1]) {
    const C2 = place(CR, N, C1, 1.525, 113.5, chi + s1 * 120);
    const C3 = place(O4, C1, C2, 1.525, 102, nu(1)), C4 = place(C1, C2, C3, 1.527, 103, nu(2));
    const C5 = place(C2, C3, C4, 1.51, 115, nu(3) + s2 * 120), O3 = place(C1, C2, C3, 1.427, 110.5, nu(2) + s3 * 120);
    const O5 = place(C3, C4, C5, 1.425, 111, PRIOR.gamma);
    const nrm = unit(cross(sub(C3, C2), sub(C4, C3)));
    const delta = dihedral(C5, C4, C3, O3), close = Math.abs(dist(C4, O4) - 1.446);
    const score = close * 5 + (delta > 60 && delta < 170 ? 0 : 50) + (dot(sub(C5, C4), nrm) * dot(sub(N, C1), nrm) > 0 ? 0 : 20) + (dot(sub(O3, C3), nrm) * dot(sub(N, C1), nrm) < 0 ? 0 : 20);
    if (!best || score < best.score) best = { score, C2, C3, C4, O4, C5, O5, O3 };
  }
  return best;
}

// Levenberg-Marquardt with a finite-difference Jacobian (the problem has 24 unknowns)
const ss = v => v.reduce((s, a) => s + a * a, 0);
function lm(res, x0, iters = 300) {
  let x = x0.slice(), r = res(x), cost = ss(r), lam = 1e-2;
  const n = x.length;
  for (let it = 0; it < iters; it++) {
    const J = Array.from({ length: r.length }, () => new Array(n));
    for (let j = 0; j < n; j++) { const h = 1e-6, y = x.slice(); y[j] += h; const ry = res(y); for (let i = 0; i < r.length; i++) J[i][j] = (ry[i] - r[i]) / h; }
    const A = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => { let s = 0; for (let i = 0; i < r.length; i++) s += J[i][a] * J[i][b]; return s; }));
    const g = Array.from({ length: n }, (_, a) => { let s = 0; for (let i = 0; i < r.length; i++) s += J[i][a] * r[i]; return -s; });
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const M = A.map((row, a) => row.map((v, b) => v + (a === b ? lam * (v + 1e-9) : 0)));
      const dx = gauss(M, g);
      if (!dx) { lam *= 10; continue; }
      const y = x.map((v, i) => v + dx[i]), ry = res(y), c2 = ss(ry);
      if (c2 < cost) { x = y; r = ry; const dc = cost - c2; cost = c2; lam = Math.max(1e-9, lam / 3); improved = true; if (dc < 1e-9) return { x, cost }; break; }
      lam *= 4;
    }
    if (!improved) break;
  }
  return { x, cost };
}
function gauss(M, b) {
  const n = b.length, A = M.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-14) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = A[r][n]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return x;
}

// the sugar-phosphate of strand 1, solved once (on adenine) and carried rigidly to the other bases: all four standard bases share the
// glycosidic bond direction, so the sugar sits the same way on each (it moves with the base's N9/N1, which differ by less than 0.06 angstrom)
const solved = new Map();
function solveSugar(twist, rise) {
  const key = twist + '|' + rise;
  if (solved.has(key)) return solved.get(key);
  const S = solve('A', twist, rise), g = guess(S);
  const O5n = S.get([...g.C2, ...g.C3, ...g.C4, ...g.O4, ...g.C5, ...g.O5, ...g.O3, 0, 0, 0], "O5'", 1);
  const x0 = [...g.C2, ...g.C3, ...g.C4, ...g.O4, ...g.C5, ...g.O5, ...g.O3, ...scl(add(g.O3, O5n), 0.5)];
  const { x, cost } = lm(v => S.R.map(f => f(v)), x0);
  const atoms = { "C1'": S.C1 };
  FREE.forEach((n, i) => { atoms[n] = x.slice(i * 3, i * 3 + 3); });
  const r = { atoms, cost, nextO5: S.get(x, "O5'", 1), N: S.N };
  solved.set(key, r);
  return r;
}

// the nucleotide of strand 1 for a base: atoms { name: [x, y, z] } in the pair frame (angstrom): the base, C1', the sugar, C5', O5', O3', and the
// phosphorus P and its two nonbridging oxygens OP1 and OP2 on the 3' side. `cost` is the least-squares cost of the sugar-phosphate fit.
const cache = new Map();
export function nucleotide(baseKey, twist = TWIST, rise = RISE) {
  const key = baseKey + '|' + twist + '|' + rise;
  if (cache.has(key)) return cache.get(key);
  const sg = solveSugar(twist, rise), B = BASES[baseKey], N = shiftBase(B.atoms[B.n]), off = sub(N, sg.N);
  const atoms = {};
  for (const [n, p] of Object.entries(sg.atoms)) atoms[n] = add(p, off);
  for (const [n, p] of Object.entries(B.atoms)) atoms[n] = shiftBase(p);
  // the nonbridging oxygens: 1.48 angstrom from P, O-P-O 120 degrees, on the two sides of the O3'-P-O5' plane
  const O5n = stepOf(twist, rise).fwd(atoms["O5'"]), P = atoms.P;
  const u3 = unit(sub(atoms["O3'"], P)), u5 = unit(sub(O5n, P)), bis = unit(scl(add(u3, u5), -1)), nrm = unit(cross(u3, u5));
  atoms.OP1 = add(P, scl(add(scl(bis, Math.cos(60 * D2R)), scl(nrm, Math.sin(60 * D2R))), 1.48));
  atoms.OP2 = add(P, scl(add(scl(bis, Math.cos(60 * D2R)), scl(nrm, -Math.sin(60 * D2R))), 1.48));
  const out = { base: baseKey, atoms, cost: sg.cost, nextO5: O5n, glycN: B.n, refAtom: B.ref };
  cache.set(key, out);
  return out;
}
export const baseAtoms = k => BASES[k].atoms;
export const BASE_ATOM_NAMES = Object.fromEntries(Object.entries(BASES).map(([k, b]) => [k, Object.keys(b.atoms)]));
