// Geometry for cell organelles, in micrometres, at true size. Everything is generated here; nothing is imported.
// Each builder returns plain geometry that a place instances (position, orientation, scale per copy).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A flat sac (an ER cisterna or a Golgi plate) of radius 1: a pancake with a rounded edge. h is the half-thickness
// in micrometres (so the sheet keeps its true thickness whatever its radius), bend lifts the edge into a shallow bowl,
// bulge swells the rim (Golgi cisternae have swollen rims), wob makes the outline irregular.
export function sheetGeometry({ h = 0.04, bend = 0, bulge = 0, wob = 0.12, segs = 40, phase = 0 } = {}) {
  const U = [0, 0.3, 0.6, 0.8, 0.88, 0.93, 0.97, 0.995, 1];
  const half = u => {
    const edge = u < 0.88 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.88) / 0.12) ** 2));
    const swell = bulge * Math.exp(-(((u - 0.9) / 0.07) ** 2));
    return h * (1 + swell) * edge;
  };
  const prof = [];   // [u, y] from the top centre, over the edge, to the bottom centre
  for (const u of U) prof.push([u, half(u) + bend * u * u]);
  for (let i = U.length - 2; i >= 0; i--) prof.push([U[i], -half(U[i]) + bend * U[i] * U[i]]);
  const P = [], idx = [];
  for (const [u, y] of prof) {
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2, r = 1 + wob * (0.6 * Math.sin(3 * a + 0.7 + phase) + 0.35 * Math.sin(5 * a + 2.1 + phase * 1.3) + 0.2 * Math.sin(8 * a + phase)) / 1.15;
      P.push(Math.cos(a) * r * u, y, Math.sin(a) * r * u);
    }
  }
  for (let k = 0; k < prof.length - 1; k++) for (let j = 0; j < segs; j++) {
    const a = k * segs + j, b = k * segs + (j + 1) % segs, c = (k + 1) * segs + j, d = (k + 1) * segs + (j + 1) % segs;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make the outside face outward: the top should face +y
  const N = g.attributes.normal;
  if (N.getY(segs * 3) < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.computeVertexNormals(); }
  g.computeBoundingSphere();
  return g;
}

// A nuclear pore complex: a short ring (outer width about 120 nm, channel about 45 nm) that spans the double envelope, narrower at the
// waist, with a bigger ring on each face. Axis along +y, centred on the middle of the envelope; about 80 nm tall.
export function poreGeometry(segs = 10) {
  const prof = [[0.023, -0.04], [0.062, -0.04], [0.05, 0], [0.062, 0.04], [0.023, 0.04], [0.023, -0.04]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  // the label anchor is the middle of the bounding sphere: put it on the ring wall (not in the empty channel), so a ray aimed at it hits the pore
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.043, 0, 0), 0.1);
  return g;
}

// A mitochondrion in unit coordinates (an ellipsoid of radius 1 that the instance stretches to about 0.5 x 1.5 micrometres):
// the outer membrane, the inner membrane just inside it, and the cristae, plate-like folds of the inner membrane
// that reach in from alternate sides (lamellar cristae).
export function mitoGeometries(nCristae = 9) {
  // rounded sausage rather than a pointed ellipsoid: radius at height y is (1 - |y|^3)^(1/3)
  const rad = y => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y)), 3)), 1 / 3);
  const shell = k => {
    const g = new THREE.SphereGeometry(1, 22, 14);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    const m = mergeVertices(g, 1e-5); g.dispose();
    const P = m.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r2 = Math.hypot(x, z);
      if (r2 > 1e-6) { const f = k * rad(y) / r2; P.setXYZ(i, x * f, y * k, z * f); } else P.setXYZ(i, 0, y * k, 0);
    }
    m.computeVertexNormals(); m.computeBoundingSphere();
    return m;
  };
  const outer = shell(1), inner = shell(0.92);
  const plates = [];
  for (let k = 0; k < nCristae; k++) {
    const y = -0.74 + 1.48 * k / (nCristae - 1), s = rad(y / 0.92) * 0.92, side = k % 2 ? 1 : -1;
    const g = new THREE.CylinderGeometry(0.72 * s, 0.72 * s, 0.03, 14);
    g.translate(side * 0.24 * s, y, 0);
    plates.push(g);
  }
  const cristae = mergeGeometries(plates);
  plates.forEach(p => p.dispose());
  return { outer, inner, cristae };
}

// A unit-length rod along +y from the origin (radius 1), to be scaled per instance: a piece of a filament, a tubule or a membrane line.
export function rodGeometry(sides = 5) {
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, 1, true);
  g.translate(0, 0.5, 0);
  return g;
}

// A dendritic spine drawn along +y from the surface of the dendrite (micrometres, true size: a mushroom spine is about 1.2 long, head about 0.5 wide).
export function spineGeometry(kind) {
  const spl = ctrl => new THREE.SplineCurve(ctrl.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(12);
  let prof;
  if (kind === 'mushroom') prof = spl([[0.0, -0.1], [0.17, -0.1], [0.11, 0.1], [0.085, 0.4], [0.09, 0.7], [0.2, 0.78], [0.27, 0.9], [0.26, 1.08], [0.15, 1.19], [0.0, 1.2]]);
  else if (kind === 'thin') prof = spl([[0.0, -0.1], [0.14, -0.1], [0.08, 0.15], [0.055, 0.6], [0.05, 1.0], [0.1, 1.1], [0.15, 1.2], [0.14, 1.32], [0.07, 1.4], [0.0, 1.4]]);
  else prof = spl([[0.0, -0.1], [0.3, -0.1], [0.24, 0.1], [0.2, 0.3], [0.17, 0.5], [0.0, 0.55]]);
  const g = new THREE.LatheGeometry(prof.map(v => new THREE.Vector2(Math.max(0, v.x), v.y)), 10);
  g.computeBoundingSphere();
  return g;
}

// A knobbly ball (a lysosome, a nucleolus, a clump of chromatin): an icosphere pushed in and out by a noise function. noise(x, y, z) is about -1..1.
export function lumpGeometry(radius, noise, { detail = 2, amount = 0.14, freq = 1.4 } = {}) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) / radius, y = P.getY(i) / radius, z = P.getZ(i) / radius;
    const k = 1 + amount * noise(x * freq + 3.1, y * freq - 1.7, z * freq + 0.4);
    P.setXYZ(i, x * radius * k, y * radius * k, z * radius * k);
  }
  g.deleteAttribute('uv');
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', P.clone());
  g.dispose();
  // indexed, smooth normals
  const merged = mergeVerticesFlat(m);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
function mergeVerticesFlat(g) {
  const P = g.attributes.position, map = new Map(), idx = [], pos = [];
  for (let i = 0; i < P.count; i++) {
    const key = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`;
    let id = map.get(key);
    if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(P.getX(i), P.getY(i), P.getZ(i)); }
    idx.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}

// ---------- the Nissl look: a bridge from the outer nuclear membrane to a rough ER sheet; a Golgi plate with holes ----------

// The radius of a sheet's outline at angle a (the same wobble that sheetGeometry uses), as a multiple of the sheet's radius.
export function sheetRadius(a, wob = 0.12, phase = 0) {
  return 1 + wob * (0.6 * Math.sin(3 * a + 0.7 + phase) + 0.35 * Math.sin(5 * a + 2.1 + phase * 1.3) + 0.2 * Math.sin(8 * a + phase)) / 1.15;
}

// A flared bridge: the outer nuclear membrane peels away from the nucleus and carries on as an ER cisterna, so the space between the
// two nuclear membranes and the inside of the ER are one space. The bridge is a tapering oval tube from `p0` (a point ON the outer
// membrane) to `p1` (just inside the rim of the sheet). Across the tube it is `a` wide (half-width, along `side`) and `b` thick (half,
// along `thick`): as thin as the sheet at the sheet end (a0, b0) and flaring out to a1, b1 at the nucleus, like a funnel.
// `snap(p)` puts a point of the nuclear end back onto the outer membrane, so the whole mouth lies on it, not just the middle.
// Returns { geometry, mouth: the ring of points on the nucleus } (world coordinates, micrometres).
export function bridgeGeometry({ p0, p1, side, thick, a0 = 0.3, b0 = 0.032, a1 = 0.46, b1 = 0.085, snap = p => p, around = 18, along = 10 }) {
  const ax = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const P = [], idx = [], mouth = [];
  const ring = (t) => {
    const e = Math.pow(1 - t, 2.6), a = a0 + (a1 - a0) * e, b = b0 + (b1 - b0) * Math.pow(1 - t, 3.2);
    const c = [p0[0] + ax[0] * t, p0[1] + ax[1] * t, p0[2] + ax[2] * t], pts = [];
    for (let j = 0; j < around; j++) {
      const th = (j / around) * Math.PI * 2, ca = Math.cos(th), sa = Math.sin(th);
      // a superellipse: flat-sided, like the cut edge of a cisterna, not a round pipe
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.6), sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.6);
      pts.push([c[0] + side[0] * a * sx + thick[0] * b * sy, c[1] + side[1] * a * sx + thick[1] * b * sy, c[2] + side[2] * a * sx + thick[2] * b * sy]);
    }
    return pts;
  };
  for (let i = 0; i <= along; i++) {
    let pts = ring(i / along);
    if (i === 0) { pts = pts.map(snap); mouth.push(...pts); }
    for (const q of pts) P.push(q[0], q[1], q[2]);
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + (j + 1) % around, c = (i + 1) * around + j, d = (i + 1) * around + (j + 1) % around;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geometry: g, mouth };
}

// A Golgi plate: a sheet of radius 1 (like sheetGeometry) with FENESTRAE, round holes through it (a Golgi cisterna is a lace of
// plate and holes, most of all towards the rim; Farquhar & Palade 1998), cut from a fine grid. `holes` is [[x, z, radius], ...] in the
// plate's own unit-disc coordinates; keep the middle (radius 0.2) solid. The hole's edge is closed with a short wall, so the plate keeps
// its true thickness all round each hole.
export function golgiPlateGeometry({ h = 0.017, bend = 0.3, bulge = 1.3, wob = 0.1, segs = 72, phase = 0, holes = [] } = {}) {
  const U = [0]; for (let k = 1; k <= 21; k++) U.push(k * 0.04); U.push(0.88, 0.93, 0.97, 0.995, 1);   // fine over the flat part, where the holes are
  const n = U.length, rows = 2 * n - 1, flat = 22;   // rows 0..flat are the flat top (u up to 0.84 and 0.88)
  const half = u => {
    const edge = u < 0.88 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.88) / 0.12) ** 2));
    return h * (1 + bulge * Math.exp(-(((u - 0.9) / 0.07) ** 2))) * edge;
  };
  const uOf = r => U[r < n ? r : 2 * n - 2 - r], sgn = r => (r < n ? 1 : -1);
  const pos = [];
  for (let r = 0; r < rows; r++) {
    const u = uOf(r);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2, rr = sheetRadius(a, wob, phase);
      pos.push(Math.cos(a) * rr * u, sgn(r) * half(u) + bend * u * u, Math.sin(a) * rr * u);
    }
  }
  const V = (r, j) => r * segs + ((j % segs) + segs) % segs;
  // which top quads (rows k, k+1; segment j) fall inside a hole
  const gone = new Set(), key = (k, j) => k * segs + ((j % segs) + segs) % segs;
  for (let k = 3; k < flat - 1; k++) for (let j = 0; j < segs; j++) {
    const u = (U[k] + U[k + 1]) / 2, a = ((j + 0.5) / segs) * Math.PI * 2, x = Math.cos(a) * u, z = Math.sin(a) * u;
    if (holes.some(([cx, cz, rad]) => Math.hypot(x - cx, z - cz) < rad)) gone.add(key(k, j));
  }
  // snap the vertices on a hole's edge onto the circle (round holes, not stair-stepped)
  const edgeV = new Set();
  for (const q of gone) {
    const k = Math.floor(q / segs), j = q % segs;
    const nb = [[k - 1, j], [k + 1, j], [k, j - 1], [k, j + 1]].filter(([kk, jj]) => !gone.has(key(kk, jj)));
    for (const [kk, jj] of nb) {
      const corners = kk === k - 1 ? [[k, j], [k, j + 1]] : kk === k + 1 ? [[k + 1, j], [k + 1, j + 1]] : jj === j - 1 ? [[k, j], [k + 1, j]] : [[k, j + 1], [k + 1, j + 1]];
      for (const [r, jv] of corners) edgeV.add(V(r, jv));
    }
  }
  for (const v of edgeV) {
    const r = Math.floor(v / segs), j = v % segs, u = U[r], a = (j / segs) * Math.PI * 2, rr = sheetRadius(a, wob, phase);
    const x = Math.cos(a) * rr * u, z = Math.sin(a) * rr * u;
    let best = null, bd = 1e9; for (const hh of holes) { const d = Math.hypot(x - hh[0], z - hh[1]); if (d < bd) { bd = d; best = hh; } }
    if (!best || bd > best[2] + 0.07) continue;
    const dx = (x - best[0]) / (bd || 1), dz = (z - best[1]) / (bd || 1), nx = best[0] + dx * best[2], nz = best[1] + dz * best[2];
    for (const rv of [r, 2 * n - 2 - r]) { pos[V(rv, j) * 3] = nx; pos[V(rv, j) * 3 + 2] = nz; }
  }
  const idx = [];
  // which way round the triangles must go for the top face to look up (+y)
  const tri = (a, b, c) => { const A = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], B = [pos[b * 3] - A[0], pos[b * 3 + 1] - A[1], pos[b * 3 + 2] - A[2]], C = [pos[c * 3] - A[0], pos[c * 3 + 1] - A[1], pos[c * 3 + 2] - A[2]]; return B[2] * C[0] - B[0] * C[2]; };
  const flip = tri(V(5, 0), V(6, 0), V(5, 1)) < 0;   // (a, c, b) of the top quad at row 5 has this y-component of its normal: negative means turn it over
  for (let k = 0; k < rows - 1; k++) for (let j = 0; j < segs; j++) {
    const kt = k < n - 1 ? k : 2 * n - 3 - k;   // the top quad this one mirrors
    if (kt >= 3 && kt < flat - 1 && gone.has(key(kt, j))) continue;
    const a = V(k, j), b = V(k, j + 1), c = V(k + 1, j), d = V(k + 1, j + 1);
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  // the walls round each hole: along every edge between a missing quad and a quad that is still there
  const px = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (const q of gone) {
    const k = Math.floor(q / segs), j = q % segs, ctr = [(U[k] + U[k + 1]) / 2 * Math.cos(((j + 0.5) / segs) * Math.PI * 2), (U[k] + U[k + 1]) / 2 * Math.sin(((j + 0.5) / segs) * Math.PI * 2)];
    for (const [kk, jj, e0, e1] of [[k - 1, j, [k, j], [k, j + 1]], [k + 1, j, [k + 1, j], [k + 1, j + 1]], [k, j - 1, [k, j], [k + 1, j]], [k, j + 1, [k, j + 1], [k + 1, j + 1]]]) {
      if (gone.has(key(kk, jj))) continue;
      const a = V(e0[0], e0[1]), b = V(e1[0], e1[1]), a2 = V(2 * n - 2 - e0[0], e0[1]), b2 = V(2 * n - 2 - e1[0], e1[1]);
      const A = px(a), B = px(b), A2 = px(a2), em = [(A[0] + B[0]) / 2, (A[2] + B[2]) / 2];
      const t1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], t2 = [A2[0] - A[0], A2[1] - A[1], A2[2] - A[2]];
      const nx = t1[1] * t2[2] - t1[2] * t2[1], nz = t1[0] * t2[1] - t1[1] * t2[0];
      // the wall must face into the hole (towards the missing quad), in the plane of the plate
      const into = (ctr[0] - em[0]) * nx + (ctr[1] - em[1]) * nz;
      if (into > 0) idx.push(a, b, b2, a, b2, a2); else idx.push(a, b2, b, a, a2, b2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
