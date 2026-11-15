// The whole hippocampal formation as a solid: the outline of the transverse section (hippoSection.js) swept along
// the curved long axis, getting smaller towards the tail, with the digitations of the head, the toothed margin of
// the dentate gyrus, the white fimbria that gathers along the medial edge and leaves the tail as the crus of the fornix.
// 1 unit = 1.2 mm. The organ is cut at one ring (the slice): that ring lies exactly in the plane z = 0 and has the
// same outline as the section picture, so the cut face and the solid match. The long axis runs along z at the cut,
// with the head at -z (anterior) and the tail at +z (posterior), curving up (+y).
import * as THREE from 'three';
import { makeNoise3 } from './noise.js';
import { OUTLINE, CENTRE, FIMBRIA } from './hippoSection.js';

const LENGTH = 35.5;       // organ length along its curved axis, units: 42.6 mm (the human hippocampus is about 4 to 4.5 cm)
export const S_CUT = 0.52; // where the slice is, as a fraction of the length (the body, behind the head)
const CRUS = 14;           // length of the crus of the fornix that is drawn, units
const SPACING = 0.17;

// control points of the long axis (head to tail, then the crus), in a rough frame; rescaled and re-oriented below
const AXIS = [[-2.4, -1.6, -20.0], [-1.6, -1.2, -14.5], [-0.8, -0.5, -7.5], [0, 0, 0], [0.0, 0.4, 6.5], [-0.7, 2.2, 11.5], [-2.0, 5.2, 13.5], [-3.4, 8.4, 14.0],
  // the crus of the fornix: up from the tail, then forwards over the thalamus
  [-4.6, 11.4, 13.4], [-5.6, 14.6, 10.6], [-5.4, 17.0, 5.6], [-4.4, 18.0, -0.5]];
const TAIL_INDEX = 7;

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// radius factor of the section along the organ (s = fraction of the length): a big rounded head, the body, a thin tail
function radiusAt(s) {
  let f = 1;
  f += 0.32 * smoothstep(0.02, 0.12, 0.34 - s) * smoothstep(0.0, 0.1, s);      // head: wider
  f -= 0.42 * smoothstep(0.62, 0.95, s);                                       // tail: narrower
  const eh = 0.15, et = 0.08;                                                   // rounded ends
  if (s < eh) f *= Math.sqrt(Math.max(0, 1 - ((eh - s) / eh) ** 2));
  if (s > 1 - et) f *= Math.sqrt(Math.max(0, 1 - ((s - (1 - et)) / et) ** 2));
  return Math.max(0, f);
}

// ---------- the long axis, with frames that do not twist ----------
function makeSpine() {
  const pts = AXIS.map(p => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // arc length of the organ (up to the tail control point) to rescale to LENGTH
  const dense = curve.getSpacedPoints(2000), total = curve.getLength();
  let iTail = 0, bd = 1e9;
  for (let i = 0; i < dense.length; i++) { const d = dense[i].distanceTo(pts[TAIL_INDEX]); if (d < bd) { bd = d; iTail = i; } }
  const organLen = total * iTail / (dense.length - 1);
  const k = LENGTH / organLen;
  const scaled = new THREE.CatmullRomCurve3(pts.map(p => p.clone().multiplyScalar(k)), false, 'centripetal');
  const n = Math.round((LENGTH + CRUS) / SPACING);
  const P = scaled.getSpacedPoints(n), T = [];
  // spaced points: the first LENGTH worth are the organ (approximately; recompute the tail by arc length of the scaled curve)
  const sTotal = scaled.getLength(), dense2 = scaled.getSpacedPoints(4000);
  let iT2 = 0, bd2 = 1e9;
  for (let i = 0; i < dense2.length; i++) { const d = dense2[i].distanceTo(pts[TAIL_INDEX].clone().multiplyScalar(k)); if (d < bd2) { bd2 = d; iT2 = i; } }
  const organU = iT2 / (dense2.length - 1);       // fraction of the total curve where the tail ends
  const organRings = Math.round(organU * n);
  for (let i = 0; i <= n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)];
    T.push(b.clone().sub(a).normalize());
  }
  // frames by parallel transport, started at the cut
  const iCut = Math.round(S_CUT * organRings);
  const E1 = new Array(n + 1), E2 = new Array(n + 1);
  const up = new THREE.Vector3(0, 1, 0);
  const e2c = up.clone().addScaledVector(T[iCut], -up.dot(T[iCut])).normalize();
  E2[iCut] = e2c; E1[iCut] = new THREE.Vector3().crossVectors(e2c, T[iCut]).normalize();   // e2 x t = e1 (x to the right when t is +z)
  const step = (i, j) => {
    // rotate frame i onto tangent j with the minimal rotation
    const q = new THREE.Quaternion().setFromUnitVectors(T[i], T[j]);
    E1[j] = E1[i].clone().applyQuaternion(q).normalize(); E2[j] = E2[i].clone().applyQuaternion(q).normalize();
  };
  for (let i = iCut; i < n; i++) step(i, i + 1);
  for (let i = iCut; i > 0; i--) step(i, i - 1);
  void sTotal;
  // rigid motion: the cut ring to the plane z = 0 at the centre of the section, tangent to +z, e2 to +y, e1 to +x
  const basis = new THREE.Matrix4().makeBasis(E1[iCut], E2[iCut], T[iCut]);   // local -> world; we want the inverse
  const inv = basis.clone().invert();
  const toWorld = new THREE.Matrix4().makeTranslation(CENTRE[0], CENTRE[1], 0).multiply(inv).multiply(new THREE.Matrix4().makeTranslation(-P[iCut].x, -P[iCut].y, -P[iCut].z));
  const rot = new THREE.Matrix3().setFromMatrix4(inv);
  const Pw = P.map(p => p.clone().applyMatrix4(toWorld));
  const Tw = T.map(v => v.clone().applyMatrix3(rot));
  const E1w = E1.map(v => v.clone().applyMatrix3(rot)), E2w = E2.map(v => v.clone().applyMatrix3(rot));
  return { n, organRings, iCut, P: Pw, T: Tw, E1: E1w, E2: E2w };
}

// 2D geometry of the outline: arc-length position, outward normals, and which arc each vertex is on
function outlineInfo() {
  const n = OUTLINE.length, nx = [], ny = [], arc = [], len = [0];
  for (let i = 0; i < n; i++) {
    const a = OUTLINE[(i - 1 + n) % n], b = OUTLINE[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    // the outline runs clockwise (top, then right, bottom, left): the outward normal is (ty, -tx) rotated; check with area sign below
    nx.push(ty / l); ny.push(-tx / l);
    const [x, y] = OUTLINE[i];
    arc.push(y < -2.1 && x > -0.6 && x < 3.6 ? 'dg' : x < -0.6 && y < -1.85 ? 'ph' : 'alveus');
    if (i) len.push(len[i - 1] + Math.hypot(OUTLINE[i][0] - OUTLINE[i - 1][0], OUTLINE[i][1] - OUTLINE[i - 1][1]));
  }
  // make the normals point outward
  let area = 0;
  for (let i = 0; i < n; i++) { const [x0, y0] = OUTLINE[i], [x1, y1] = OUTLINE[(i + 1) % n]; area += x0 * y1 - x1 * y0; }
  if (area > 0) for (let i = 0; i < n; i++) { nx[i] = -nx[i]; ny[i] = -ny[i]; }
  return { n, nx, ny, arc, len };
}

const COLOURS = {
  alveus: [0.90, 0.85, 0.75], dg: [0.74, 0.62, 0.58], ph: [0.78, 0.63, 0.59], fimbria: [0.96, 0.93, 0.86],
};

// Build the solid. Returns meshes grouped for the place: anterior (kept when cut) and posterior (removed by the cut).
export function buildOrgan(mat, matFim) {
  const noise = makeNoise3(23);
  const sp = makeSpine(), oi = outlineInfo();
  const nPts = oi.n, nRings = sp.organRings + 1;
  const cx = CENTRE[0], cy = CENTRE[1];
  const pos = new Float32Array(nRings * nPts * 3), col = new Float32Array(nRings * nPts * 3), nrm = new Float32Array(nRings * nPts * 3);
  const idx = (r, i) => r * nPts + i;
  for (let r = 0; r < nRings; r++) {
    const s = r / sp.organRings, f = radiusAt(s);
    const P = sp.P[r], E1 = sp.E1[r], E2 = sp.E2[r];
    const head = smoothstep(0.34, 0.14, s) * smoothstep(0.03, 0.12, s);
    for (let i = 0; i < nPts; i++) {
      const ox = OUTLINE[i][0] - cx, oy = OUTLINE[i][1] - cy;
      const a = oi.arc[i];
      let disp = 0;
      // digitations of the pes hippocampi: transverse ridges on the ventricular surface of the head
      if (a === 'alveus') {
        const top = 0.35 + 0.65 * smoothstep(-0.6, 0.4, oi.ny[i] - 0.3 * oi.nx[i]);
        const ridge = Math.pow(Math.max(0, Math.sin((sp.P[r].z / 3.4) * Math.PI * 2 + noise(r * 0.05, i * 0.03, 1) * 1.5)), 0.7);
        disp += 0.62 * head * top * ridge * f + 0.05 * noise.fbm(i * 0.08, r * 0.1, 3, 2);
      } else if (a === 'dg') {
        disp += 0.07 * (0.5 + 0.5 * Math.sin((sp.P[r].z / 0.95) * Math.PI * 2 + noise(i * 0.1, 4, 1))) * f + 0.03 * noise.fbm(i * 0.1, r * 0.08, 6, 2);   // the toothed margin
      } else {
        disp += 0.14 * noise.fbm(i * 0.07, r * 0.07, 9, 3) * f;   // gyral lumps
      }
      const lx = ox * f + oi.nx[i] * disp * 1, ly = oy * f + oi.ny[i] * disp * 1;
      const k = idx(r, i) * 3;
      pos[k] = P.x + E1.x * lx + E2.x * ly; pos[k + 1] = P.y + E1.y * lx + E2.y * ly; pos[k + 2] = P.z + E1.z * lx + E2.z * ly;
      const c = COLOURS[a], v = 0.9 + 0.12 * noise.fbm(i * 0.2, r * 0.15, 2, 2) + (a === 'alveus' ? (disp > 0.2 ? 0.07 : -0.05 * (1 - head)) : 0);
      col[k] = c[0] * v; col[k + 1] = c[1] * v; col[k + 2] = c[2] * v;
    }
  }
  // normals from the full grid (so the seams between meshes do not show)
  const tri = (a, b, c) => [a, b, c];
  const faces = [];
  for (let r = 0; r < nRings - 1; r++) for (let i = 0; i < nPts; i++) {
    const i2 = (i + 1) % nPts, a = idx(r, i), b = idx(r, i2), c = idx(r + 1, i), d = idx(r + 1, i2);
    faces.push(tri(a, b, c), tri(b, d, c));
  }
  const full = new THREE.BufferGeometry();
  full.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  full.setIndex(faces.flat());
  full.computeVertexNormals();
  nrm.set(full.attributes.normal.array);
  // orientation check: the normals must point out of the solid (away from the axis)
  let flipped = false;
  { const r = Math.floor(nRings * 0.45), i = 20, k = idx(r, i) * 3, P = sp.P[r];
    const out = (pos[k] - P.x) * nrm[k] + (pos[k + 1] - P.y) * nrm[k + 1] + (pos[k + 2] - P.z) * nrm[k + 2];
    if (out < 0) { flipped = true; for (let q = 0; q < nrm.length; q++) nrm[q] = -nrm[q]; } }
  full.dispose();

  // pieces: [ring range] x [arc]
  const cut = sp.iCut;
  const segs = { head: [0, Math.round(0.3 * sp.organRings)], bodyA: [Math.round(0.3 * sp.organRings), cut], bodyP: [cut, Math.round(0.76 * sp.organRings)], tail: [Math.round(0.76 * sp.organRings), sp.organRings] };
  const arcs = ['alveus', 'dg', 'ph'];
  const pieces = {};
  for (const [sn, [r0, r1]] of Object.entries(segs)) for (const an of arcs) {
    const cols = [];
    for (let i = 0; i < nPts; i++) if (oi.arc[i] === an) cols.push(i);
    if (!cols.length) continue;
    // contiguous run (the outline starts inside the alveus arc, so this arc may wrap round the start: handle by index order)
    const i0 = cols[0], i1 = cols[cols.length - 1];
    const ncol = i1 - i0 + 1, nr = r1 - r0 + 1;
    const p = new Float32Array(nr * ncol * 3), n = new Float32Array(nr * ncol * 3), c = new Float32Array(nr * ncol * 3), ind = [];
    for (let r = 0; r < nr; r++) for (let j = 0; j < ncol; j++) {
      const src = idx(r0 + r, i0 + j) * 3, dst = (r * ncol + j) * 3;
      for (let q = 0; q < 3; q++) { p[dst + q] = pos[src + q]; n[dst + q] = nrm[src + q]; c[dst + q] = col[src + q]; }
    }
    for (let r = 0; r < nr - 1; r++) for (let j = 0; j < ncol - 1; j++) {
      const a = r * ncol + j, b = a + 1, cc = a + ncol, d = cc + 1;
      ind.push(a, b, cc, b, d, cc);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setIndex(ind);
    if (flipped) { const ai = g.index.array; for (let q = 0; q < ai.length; q += 3) { const t = ai[q + 1]; ai[q + 1] = ai[q + 2]; ai[q + 2] = t; } }
    const m = new THREE.Mesh(g, mat.clone());
    m.userData = { seg: sn, arc: an };
    pieces[`${sn}:${an}`] = m;
  }
  return { sp, oi, pieces, segs, mat, matFim, nRings, cx, cy };
}

// The fimbria and the crus of the fornix: an oval bundle that rides along the medial edge from the body to the tail
// and then leaves it, rising and turning forwards. Returns { ant, post } meshes (split at the cut).
export function buildFimbria(organ, mat) {
  const { sp } = organ;
  const rings = sp.n + 1, nA = 28;
  const f = FIMBRIA, cx = CENTRE[0], cy = CENTRE[1];
  const ox = f.c[0] - cx, oy = f.c[1] - cy;
  const start = Math.round(0.14 * sp.organRings), cut = sp.iCut;
  const grow = r => {   // size of the oval relative to the section's oval
    const s = r / sp.organRings;
    const up = smoothstep(0.14, S_CUT, s);                                                 // thin at its beginning, full size at the cut
    const tail = 1 + 0.18 * smoothstep(S_CUT, 0.95, s);                                    // thicker towards the tail
    const crus = r > sp.organRings ? 1 - 0.3 * smoothstep(sp.organRings, rings - 1, r) : 1;
    return Math.max(0.02, up) * tail * crus;
  };
  const detach = r => (r <= sp.organRings ? 1 : 1 - smoothstep(sp.organRings, sp.organRings + 36, r));   // where the bundle leaves the tail's edge
  const noise = makeNoise3(31);
  const cos = Math.cos(f.rot), sin = Math.sin(f.rot);
  const nr = rings - start;
  const pos = new Float32Array(nr * nA * 3);
  for (let r = start; r < rings; r++) {
    const g = grow(r), d = detach(r), P = sp.P[r], E1 = sp.E1[r], E2 = sp.E2[r];
    const mx = ox * d, my = oy * d;
    const cxw = P.x + E1.x * mx + E2.x * my, cyw = P.y + E1.y * mx + E2.y * my, czw = P.z + E1.z * mx + E2.z * my;
    for (let a = 0; a < nA; a++) {
      const t = (a / nA) * Math.PI * 2;
      const ex = Math.cos(t) * f.rx * g, ey = Math.sin(t) * f.ry * g;
      const lx = ex * cos - ey * sin, ly = ex * sin + ey * cos;
      const wob = 1 + 0.05 * noise(r * 0.08, a * 0.5, 2);
      const k = ((r - start) * nA + a) * 3;
      pos[k] = cxw + (E1.x * lx + E2.x * ly) * wob; pos[k + 1] = cyw + (E1.y * lx + E2.y * ly) * wob; pos[k + 2] = czw + (E1.z * lx + E2.z * ly) * wob;
    }
  }
  const make = (r0, r1, capEnd) => {
    const n = r1 - r0 + 1, p = new Float32Array(n * nA * 3), ind = [];
    for (let r = 0; r < n; r++) for (let a = 0; a < nA; a++) { const s = ((r0 - start + r) * nA + a) * 3, d = (r * nA + a) * 3; p[d] = pos[s]; p[d + 1] = pos[s + 1]; p[d + 2] = pos[s + 2]; }
    for (let r = 0; r < n - 1; r++) for (let a = 0; a < nA; a++) {
      const a2 = (a + 1) % nA, A = r * nA + a, B = r * nA + a2, C = (r + 1) * nA + a, D = (r + 1) * nA + a2;
      ind.push(A, C, B, B, C, D);
    }
    if (capEnd) { // flat cap at the cut end of the fornix
      const c0 = p.length / 3; const cap = new Float32Array(p.length + 3);
      cap.set(p); let sx = 0, sy = 0, sz = 0; const base = (n - 1) * nA;
      for (let a = 0; a < nA; a++) { sx += p[(base + a) * 3]; sy += p[(base + a) * 3 + 1]; sz += p[(base + a) * 3 + 2]; }
      cap[c0 * 3] = sx / nA; cap[c0 * 3 + 1] = sy / nA; cap[c0 * 3 + 2] = sz / nA;
      for (let a = 0; a < nA; a++) ind.push(c0, base + a, base + (a + 1) % nA);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(cap, 3)); g.setIndex(ind); g.computeVertexNormals(); return g;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ind); g.computeVertexNormals(); return g;
  };
  const gAnt = make(start, cut, false), gPost = make(cut, rings - 1, true);
  // outward check against the oval centre line of the first ring
  for (const g of [gAnt, gPost]) {
    const pa = g.attributes.position, na = g.attributes.normal, k = Math.floor(pa.count / 3) * 1;
    // centre of the ring that contains vertex k
    const ringStart = Math.floor(k / nA) * nA; let sx = 0, sy = 0, sz = 0;
    for (let a = 0; a < nA; a++) { sx += pa.getX(ringStart + a); sy += pa.getY(ringStart + a); sz += pa.getZ(ringStart + a); }
    sx /= nA; sy /= nA; sz /= nA;
    const out = (pa.getX(k) - sx) * na.getX(k) + (pa.getY(k) - sy) * na.getY(k) + (pa.getZ(k) - sz) * na.getZ(k);
    if (out < 0) { const ia = g.index.array; for (let q = 0; q < ia.length; q += 3) { const t = ia[q + 1]; ia[q + 1] = ia[q + 2]; ia[q + 2] = t; } g.computeVertexNormals(); }
  }
  return { ant: new THREE.Mesh(gAnt, mat.clone()), post: new THREE.Mesh(gPost, mat.clone()) };
}
