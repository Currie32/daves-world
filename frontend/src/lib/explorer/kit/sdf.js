// Surfaces from signed distance functions, and the cut line where a surface meets the cut-away plane.
//
// sdfGeometry: marching cubes on a signed distance function (negative inside) over a box. Used where
// several shapes must meet in one seamless surface (a cell body flowing into its dendrites). Normals come
// from the field, so the surface is smooth.
// cutSegments: the line along which a mesh crosses the plane z = z0, as short segments. Drawn as a thin
// line, it is the "cut rim" of a membrane in a cut-away picture.
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

// polynomial smooth minimum: a union with rounded inner corners (k = width of the blend, same units as the distances)
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// Distance from a point to a tube around a polyline: P is a flat array of points [x, y, z, ...], R one radius per
// point (linear in between). Negative inside. Segments i0 .. i1 - 1 are used.
export function tubeSd(px, py, pz, P, R, i0 = 0, i1 = R.length - 1) {
  let best = Infinity;
  for (let i = i0; i < i1; i++) {
    const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2];
    const bx = P[i * 3 + 3] - ax, by = P[i * 3 + 4] - ay, bz = P[i * 3 + 5] - az;
    const L2 = bx * bx + by * by + bz * bz || 1e-12;
    let t = ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - (ax + bx * t), dy = py - (ay + by * t), dz = pz - (az + bz * t);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - (R[i] + (R[i + 1] - R[i]) * t);
    if (d < best) best = d;
  }
  return best;
}

// Bourke corner order and edges: each edge is (base corner offset, axis)
const CO = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EB = [[0, 0, 0, 0], [1, 0, 0, 1], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 1], [0, 0, 0, 2], [1, 0, 0, 2], [1, 1, 0, 2], [0, 1, 0, 2]];

// A BufferGeometry (indexed; position, normal) of the zero surface of sd over [min, max] with grid step `cell`.
export function sdfGeometry(sd, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const sy = nx, sz = nx * ny, total = nx * ny * nz;
  if (total > 6_000_000) throw new Error('sdf grid too large');
  const F = new Float32Array(total);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) F[x + y * sy + z * sz] = sd(min[0] + x * cell, min[1] + y * cell, min[2] + z * cell);
  const at = (x, y, z) => x + y * sy + z * sz;
  const grad = (x, y, z, out) => {
    const xm = Math.max(0, x - 1), xp = Math.min(nx - 1, x + 1), ym = Math.max(0, y - 1), yp = Math.min(ny - 1, y + 1), zm = Math.max(0, z - 1), zp = Math.min(nz - 1, z + 1);
    out[0] = (F[at(xp, y, z)] - F[at(xm, y, z)]) / (xp - xm);
    out[1] = (F[at(x, yp, z)] - F[at(x, ym, z)]) / (yp - ym);
    out[2] = (F[at(x, y, zp)] - F[at(x, y, zm)]) / (zp - zm);
  };
  const cache = new Int32Array(total * 3).fill(-1);
  const P = [], NR = [], IDX = [];
  const g0 = [0, 0, 0], g1 = [0, 0, 0];
  const vertex = (cx, cy, cz, e) => {
    const [bx, by, bz, ax] = EB[e], x = cx + bx, y = cy + by, z = cz + bz;
    const ck = at(x, y, z) * 3 + ax;
    if (cache[ck] >= 0) return cache[ck];
    const x2 = x + (ax === 0 ? 1 : 0), y2 = y + (ax === 1 ? 1 : 0), z2 = z + (ax === 2 ? 1 : 0);
    const f1 = F[at(x, y, z)], f2 = F[at(x2, y2, z2)];
    const t = Math.abs(f2 - f1) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, f1 / (f1 - f2)));
    grad(x, y, z, g0); grad(x2, y2, z2, g1);
    let a = g0[0] + (g1[0] - g0[0]) * t, b = g0[1] + (g1[1] - g0[1]) * t, c = g0[2] + (g1[2] - g0[2]) * t;
    const L = Math.hypot(a, b, c) || 1; a /= L; b /= L; c /= L;
    const id = P.length / 3;
    P.push(min[0] + (x + (x2 - x) * t) * cell, min[1] + (y + (y2 - y) * t) * cell, min[2] + (z + (z2 - z) * t) * cell);
    NR.push(a, b, c);
    cache[ck] = id;
    return id;
  };
  const ev = new Int32Array(12);
  for (let cz = 0; cz < nz - 1; cz++) for (let cy = 0; cy < ny - 1; cy++) for (let cx = 0; cx < nx - 1; cx++) {
    let ci = 0;
    for (let k = 0; k < 8; k++) if (F[at(cx + CO[k][0], cy + CO[k][1], cz + CO[k][2])] < 0) ci |= 1 << k;
    if (edgeTable[ci] === 0) continue;
    for (let e = 0; e < 12; e++) if (edgeTable[ci] & (1 << e)) ev[e] = vertex(cx, cy, cz, e);
    for (let t = 0; triTable[ci * 16 + t] !== -1; t += 3) {
      const a = ev[triTable[ci * 16 + t]], b = ev[triTable[ci * 16 + t + 1]], c = ev[triTable[ci * 16 + t + 2]];
      if (a === b || b === c || a === c) continue;
      const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
      const bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2];
      const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
      const dot = fx * (NR[a * 3] + NR[b * 3] + NR[c * 3]) + fy * (NR[a * 3 + 1] + NR[b * 3 + 1] + NR[c * 3 + 1]) + fz * (NR[a * 3 + 2] + NR[b * 3 + 2] + NR[c * 3 + 2]);
      if (dot >= 0) IDX.push(a, b, c); else IDX.push(a, c, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(NR, 3));
  g.setIndex(IDX);
  g.computeBoundingSphere();
  return g;
}

// Multiply the vertex colours of a geometry by a smooth pattern (a gentle mottling), so a large flat surface does not look plastic.
// base: hex colour; amount: how far the pattern swings the brightness; noise: function (x, y, z) -> about -1..1.
export function mottle(g, base, noise, amount = 0.07, freq = 0.5) {
  const P = g.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color(base);
  for (let i = 0; i < P.count; i++) {
    const k = 1 + amount * noise(P.getX(i) * freq, P.getY(i) * freq, P.getZ(i) * freq);
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// The line where a mesh crosses the plane z = z0: a flat array of segments [ax, ay, bx, by, ...] (z is z0).
export function cutSegments(geometry, z0 = 0) {
  const P = geometry.attributes.position, I = geometry.index, out = [];
  const tri = I ? I.count / 3 : P.count / 3;
  const vz = new Float64Array(3), vx = new Float64Array(3), vy = new Float64Array(3);
  for (let t = 0; t < tri; t++) {
    for (let k = 0; k < 3; k++) { const i = I ? I.getX(t * 3 + k) : t * 3 + k; vx[k] = P.getX(i); vy[k] = P.getY(i); vz[k] = P.getZ(i) - z0; }
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const a = k, b = (k + 1) % 3;
      if ((vz[a] < 0) !== (vz[b] < 0)) { const u = vz[a] / (vz[a] - vz[b]); pts.push(vx[a] + (vx[b] - vx[a]) * u, vy[a] + (vy[b] - vy[a]) * u); }
    }
    if (pts.length === 4) out.push(pts[0], pts[1], pts[2], pts[3]);
  }
  return out;
}
