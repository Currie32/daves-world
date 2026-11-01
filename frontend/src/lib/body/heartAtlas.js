// A beating heart built from measured human hearts.
//
// Data: the UK Biobank biventricular atlas (630 healthy adults; Mauger et al.
// 2019, doi:10.1186/s12968-019-0551-6): the mean surface at end-diastole (ED)
// and end-systole (ES) with point correspondence, and its first 20 PCA modes
// (83% of shape variation). Topology: biv-me template (Apache-2.0).
//
// 1. fitToVolumes: the most typical shape (smallest PCA score, in SD units)
//    whose ED and ES left/right cavity volumes equal the model's beat.
//    Gauss–Newton on the four volume constraints, minimum-norm update.
// 2. beatPositions: within the beat, the surface between the fitted ED and ES
//    shapes whose LV cavity volume equals the model's LV volume right now.

const NODES = 5810;
const PHASE = NODES * 3;

const REGIONS = {
  lv: ['LV_ENDOCARDIAL', 'MITRAL_VALVE', 'AORTA_VALVE'],
  rv: ['RV_SEPTUM', 'RV_FREEWALL', 'TRICUSPID_VALVE', 'PULMONARY_VALVE'],
  envelope: ['LV_EPICARDIAL', 'RV_EPICARDIAL', 'MITRAL_VALVE_CUT', 'AORTA_VALVE_CUT', 'TRICUSPID_VALVE_CUT', 'PULMONARY_VALVE__CUT', 'MITRAL_VALVE', 'AORTA_VALVE', 'TRICUSPID_VALVE', 'PULMONARY_VALVE'],
};

function view(buffer, entry) {
  const T = { float32: Float32Array, int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array }[entry.dtype];
  return new T(buffer, entry.offset, entry.count);
}

export function parseAtlas(manifest, buffer) {
  const L = manifest.layout;
  const mu = Float64Array.from(view(buffer, L.mu));
  const q = view(buffer, L.modes);
  const scale = view(buffer, L.modeScale);
  const K = manifest.modes;
  const modes = new Float64Array(K * 2 * PHASE);
  for (let k = 0; k < K; k++) for (let i = 0; i < 2 * PHASE; i++) modes[k * 2 * PHASE + i] = q[k * 2 * PHASE + i] * scale[k];
  const faces = view(buffer, L.faces);
  const mats = view(buffer, L.materials);
  const groups = {};
  for (const [g, names] of Object.entries(REGIONS)) {
    const ids = new Set(names.map(n => manifest.materialNames.indexOf(n)));
    const list = [];
    for (let f = 0; f < mats.length; f++) if (ids.has(mats[f])) list.push(faces[3 * f], faces[3 * f + 1], faces[3 * f + 2]);
    groups[g] = Uint32Array.from(list);
  }
  return { manifest, K, mu, modes, faces, mats, groups };
}

export function meanShape(atlas) {
  return atlas.mu.slice();
}

function shapeFromZ(atlas, z) {
  const S = atlas.mu.slice();
  for (let k = 0; k < atlas.K; k++) {
    if (!z[k]) continue;
    const base = k * 2 * PHASE;
    for (let i = 0; i < 2 * PHASE; i++) S[i] += z[k] * atlas.modes[base + i];
  }
  return S;
}

// Signed volume (mm³) of a closed surface and, optionally, its gradient
// with respect to each node coordinate, for the nodes stored at `off` in P.
function signedVolume(P, off, F, grad) {
  let v = 0;
  for (let i = 0; i < F.length; i += 3) {
    const a = off + 3 * F[i];
    const b = off + 3 * F[i + 1];
    const c = off + 3 * F[i + 2];
    const bxc0 = P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1];
    const bxc1 = P[b + 2] * P[c] - P[b] * P[c + 2];
    const bxc2 = P[b] * P[c + 1] - P[b + 1] * P[c];
    v += P[a] * bxc0 + P[a + 1] * bxc1 + P[a + 2] * bxc2;
    if (grad) {
      const ga = 3 * F[i];
      const gb = 3 * F[i + 1];
      const gc = 3 * F[i + 2];
      grad[ga] += bxc0; grad[ga + 1] += bxc1; grad[ga + 2] += bxc2;
      grad[gb] += P[c + 1] * P[a + 2] - P[c + 2] * P[a + 1];
      grad[gb + 1] += P[c + 2] * P[a] - P[c] * P[a + 2];
      grad[gb + 2] += P[c] * P[a + 1] - P[c + 1] * P[a];
      grad[gc] += P[a + 1] * P[b + 2] - P[a + 2] * P[b + 1];
      grad[gc + 1] += P[a + 2] * P[b] - P[a] * P[b + 2];
      grad[gc + 2] += P[a] * P[b + 1] - P[a + 1] * P[b];
    }
  }
  return v / 6;
}

function phaseVolumes(atlas, P, off) {
  const lv = Math.abs(signedVolume(P, off, atlas.groups.lv)) / 1000;
  const rv = Math.abs(signedVolume(P, off, atlas.groups.rv)) / 1000;
  const env = Math.abs(signedVolume(P, off, atlas.groups.envelope)) / 1000;
  return { lv, rv, myocardium: env - lv - rv };
}

/**
 * Cavity and myocardial volumes (mL). With a full shape S (ED then ES), returns
 * { ed, es }; with a single-phase position array P, returns { lv, rv, myocardium }.
 */
export function volumes(atlas, S, P) {
  if (P) return phaseVolumes(atlas, P, 0);
  return { ed: phaseVolumes(atlas, S, 0), es: phaseVolumes(atlas, S, PHASE) };
}

/**
 * Most typical shape with the given ED/ES volumes (mL). Returns the PCA scores
 * z (SD units), the fitted shape, its volumes, and whether any mode lies
 * beyond 3 SD of healthy variation.
 */
export function fitToVolumes(atlas, { lv_edv, rv_edv, lv_esv, rv_esv }, z0) {
  const K = atlas.K;
  const target = [lv_edv, rv_edv, lv_esv, rv_esv];
  let z = z0 ? z0.slice() : new Array(K).fill(0);
  let S = shapeFromZ(atlas, z);
  for (let iter = 0; iter < 30; iter++) {
    const c = [];
    const J = [];
    for (const [phase, off] of [[0, 0], [1, PHASE]]) {
      for (const g of ['lv', 'rv']) {
        const grad = new Float64Array(PHASE);
        const sv = signedVolume(S, off, atlas.groups[g], grad);
        const sign = Math.sign(sv);
        c.push(Math.abs(sv) / 1000);
        const row = new Array(K).fill(0);
        for (let k = 0; k < K; k++) {
          const base = k * 2 * PHASE + phase * PHASE;
          let acc = 0;
          for (let i = 0; i < PHASE; i++) acc += atlas.modes[base + i] * grad[i];
          row[k] = (sign * acc) / 6000;
        }
        J.push(row);
      }
    }
    const r = target.map((t, i) => t - c[i]);
    if (Math.max(...r.map(Math.abs)) < 1e-5) break;
    // minimum-norm solution of J z_new = r + J z
    const rhs = r.map((ri, i) => ri + J[i].reduce((s, jk, k) => s + jk * z[k], 0));
    const JJt = J.map(a => J.map(b => a.reduce((s, x, k) => s + x * b[k], 0)));
    const y = solve4(JJt, rhs);
    z = new Array(K).fill(0).map((_, k) => J.reduce((s, row, i) => s + row[k] * y[i], 0));
    S = shapeFromZ(atlas, z);
  }
  const vols = volumes(atlas, S);
  return { z, shape: S, volumes: vols, atypical: z.some(v => Math.abs(v) > 3) };
}

function solve4(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * Node positions (mm, atlas frame) on the path from the fitted ED shape to
 * the fitted ES shape where the LV cavity volume equals `v_lv` (mL).
 */
export function beatPositions(atlas, fit, v_lv, out) {
  const S = fit.shape;
  const P = out || new Float64Array(PHASE);
  const at = a => {
    for (let i = 0; i < PHASE; i++) P[i] = S[i] + a * (S[PHASE + i] - S[i]);
    return Math.abs(signedVolume(P, 0, atlas.groups.lv)) / 1000;
  };
  const vEd = fit.volumes.ed.lv;
  const vEs = fit.volumes.es.lv;
  // LV volume is smooth and monotone along the path; secant iteration on α
  let a0 = 0;
  let f0 = vEd - v_lv;
  let a1 = 1;
  let f1 = vEs - v_lv;
  let a = (vEd - v_lv) / (vEd - vEs);
  for (let i = 0; i < 20; i++) {
    const f = at(a) - v_lv;
    if (Math.abs(f) < 1e-4) return P;
    if (Math.sign(f) === Math.sign(f0)) { a0 = a; f0 = f; } else { a1 = a; f1 = f; }
    a = a0 - (f0 * (a1 - a0)) / (f1 - f0);
  }
  at(a);
  return P;
}

/** Atlas frame → BodyParts3D frame (mm), using the stored rigid transform. */
export function toBody(atlas, P, out) {
  const { R, t } = atlas.manifest.toBodyParts3D;
  const Q = out || new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i];
    const y = P[i + 1];
    const z = P[i + 2];
    Q[i] = R[0][0] * x + R[0][1] * y + R[0][2] * z + t[0];
    Q[i + 1] = R[1][0] * x + R[1][1] * y + R[1][2] * z + t[1];
    Q[i + 2] = R[2][0] * x + R[2][1] * y + R[2][2] * z + t[2];
  }
  return Q;
}

const VALVES = { mitral: 'MITRAL_VALVE', aortic: 'AORTA_VALVE', tricuspid: 'TRICUSPID_VALVE', pulmonary: 'PULMONARY_VALVE' };

/**
 * Position, outward normal and equivalent radius (mm) of each valve, from its
 * cap in the template, for single-phase node positions P (atlas frame).
 * The normal points away from the heart's centre.
 */
export function valveGeometry(atlas, P) {
  const n = P.length / 3;
  const heart = [0, 0, 0];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) heart[k] += P[i + k] / n;
  const out = {};
  for (const [name, material] of Object.entries(VALVES)) {
    const id = atlas.manifest.materialNames.indexOf(material);
    const nodes = new Set();
    const normal = [0, 0, 0];
    let area = 0;
    for (let f = 0; f < atlas.mats.length; f++) {
      if (atlas.mats[f] !== id) continue;
      const [a, b, c] = [atlas.faces[3 * f], atlas.faces[3 * f + 1], atlas.faces[3 * f + 2]];
      nodes.add(a); nodes.add(b); nodes.add(c);
      const u = [0, 1, 2].map(k => P[3 * b + k] - P[3 * a + k]);
      const v = [0, 1, 2].map(k => P[3 * c + k] - P[3 * a + k]);
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (let k = 0; k < 3; k++) normal[k] += cr[k];
      area += Math.hypot(...cr) / 2;
    }
    const center = [0, 0, 0];
    for (const i of nodes) for (let k = 0; k < 3; k++) center[k] += P[3 * i + k] / nodes.size;
    const len = Math.hypot(...normal);
    let nrm = normal.map(x => x / len);
    if (nrm.reduce((s, x, k) => s + x * (center[k] - heart[k]), 0) < 0) nrm = nrm.map(x => -x);
    out[name] = { center, normal: nrm, radius: Math.sqrt(area / Math.PI) };
  }
  return out;
}

/**
 * Where a closed surface (triangle index list `tris` into positions P, mm)
 * crosses the plane through `centre` with unit `normal`: line segments as
 * [x0,y0,z0, x1,y1,z1, …], relative to `centre`. Written into `out` (grown
 * as needed); returns the number of floats used.
 */
export function planeContour(P, tris, normal, centre, out) {
  const [nx, ny, nz] = normal;
  const [cx, cy, cz] = centre;
  const d = i => (P[3 * i] - cx) * nx + (P[3 * i + 1] - cy) * ny + (P[3 * i + 2] - cz) * nz;
  let n = 0;
  const push = (i, j, di, dj) => {
    const t = di / (di - dj);
    out[n++] = P[3 * i] - cx + t * (P[3 * j] - P[3 * i]);
    out[n++] = P[3 * i + 1] - cy + t * (P[3 * j + 1] - P[3 * i + 1]);
    out[n++] = P[3 * i + 2] - cz + t * (P[3 * j + 2] - P[3 * i + 2]);
  };
  for (let f = 0; f < tris.length; f += 3) {
    const a = tris[f];
    const b = tris[f + 1];
    const c = tris[f + 2];
    const da = d(a);
    const db = d(b);
    const dc = d(c);
    const sab = (da > 0) !== (db > 0);
    const sbc = (db > 0) !== (dc > 0);
    const sca = (dc > 0) !== (da > 0);
    if (!(sab || sbc || sca)) continue;
    if (n + 6 > out.length) return n;
    if (sab) push(a, b, da, db);
    if (sbc) push(b, c, db, dc);
    if (sca) push(c, a, dc, da);
  }
  return n;
}
