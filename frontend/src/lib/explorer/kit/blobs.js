// Organic protein surfaces, in the style of molecular illustration.
//
// A shape is a union of many small spheres ("pseudo-residues") strung along seeded random-walk
// "backbones" that fill an envelope, wrapped in one smooth surface: marching cubes on a summed
// Gaussian field. The result is lumpy and soft, like a molecule, and is generated entirely from
// our own description (no structure files). Sizes are in nanometres; callers scale the geometry.
//
//   const g = blobGeometry({ seed: 1, cell: 0.5, domains: [{ env: ellipsoid([0,0,0],[2,3,2]), r: [0.8, 1.1], color: 0x88aaee }] });
//
// Every build with the same spec gives the same geometry (the walk uses a seeded generator).
// Generate once, then reuse the geometry for every instance (see molecules.js).
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';
import { createRng } from '../rng.js';
import { CUT_PLANES } from './materials.js';

// ---------- envelopes: approximate signed distance (negative inside), plus a bounding box ----------
const env = (sd, min, max) => ({ sd, min, max });
export const ellipsoid = (c, r) => {
  const m = Math.min(r[0], r[1], r[2]);
  return env((x, y, z) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * m,
    [c[0] - r[0], c[1] - r[1], c[2] - r[2]], [c[0] + r[0], c[1] + r[1], c[2] + r[2]]);
};
// vertical cylinder with its axis along y through (x, z), radius r, from y0 to y1
export const cylinderY = ([cx, cz], r, y0, y1) => env((x, y, z) => Math.max(Math.hypot(x - cx, z - cz) - r, y0 - y, y - y1),
  [cx - r, y0, cz - r], [cx + r, y1, cz + r]);
export const box = (c, h) => env((x, y, z) => Math.max(Math.abs(x - c[0]) - h[0], Math.abs(y - c[1]) - h[1], Math.abs(z - c[2]) - h[2]),
  [c[0] - h[0], c[1] - h[1], c[2] - h[2]], [c[0] + h[0], c[1] + h[1], c[2] + h[2]]);
export const union = (...e) => env((x, y, z) => Math.min(...e.map(s => s.sd(x, y, z))),
  [0, 1, 2].map(k => Math.min(...e.map(s => s.min[k]))), [0, 1, 2].map(k => Math.max(...e.map(s => s.max[k]))));
export const subtract = (a, b) => env((x, y, z) => Math.max(a.sd(x, y, z), -b.sd(x, y, z)), a.min, a.max);

// ---------- pseudo-residues ----------
const col = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const V = p => (Array.isArray(p) ? p : [p.x, p.y, p.z]);

// Residues for one spec: { x, y, z, r, c: [r, g, b] } in flat arrays. Domains are of three kinds:
//   fill:    { env, r: [min, max], density?, n?, color }  random-walk backbones filling an envelope
//   path:    { path: [[x,y,z]...], r, spacing?, jitter?, color }  beads along a smooth curve (helices, linkers)
//   spheres: { spheres: [[x,y,z,r]...], color }  placed by hand
export function generateResidues(spec) {
  const rng = createRng(spec.seed ?? 1);
  const out = { x: [], y: [], z: [], r: [], c: [] };
  const push = (x, y, z, r, c) => { out.x.push(x); out.y.push(y); out.z.push(z); out.r.push(r); out.c.push(c); };
  for (const d of spec.domains) {
    const c = col(d.color ?? 0xffffff);
    if (d.spheres) { for (const [x, y, z, r] of d.spheres) push(x, y, z, r, c); continue; }
    if (d.path) {
      const curve = new THREE.CatmullRomCurve3(d.path.map(p => new THREE.Vector3(...V(p))), false, 'catmullrom', 0.5);
      const len = curve.getLength(), step = d.spacing ?? 0.45, n = Math.max(2, Math.round(len / step));
      const rf = typeof d.r === 'function' ? d.r : Array.isArray(d.r) ? (u => d.r[0] + (d.r[1] - d.r[0]) * u) : (() => d.r);
      const j = d.jitter ?? 0.05;
      for (let i = 0; i <= n; i++) {
        const p = curve.getPointAt(i / n);
        push(p.x + rng.gaussian(0, j), p.y + rng.gaussian(0, j), p.z + rng.gaussian(0, j), rf(i / n), c);
      }
      continue;
    }
    // fill: random-walk backbones with excluded volume, inside the envelope
    const E = d.env, [r0, r1] = d.r ?? [0.8, 1.1], rm = (r0 + r1) / 2;
    const dmin = (d.gap ?? 0.8) * rm, stepLen = (d.step ?? 1.0) * rm, margin = (d.margin ?? 0.3) * rm;
    const sd = E.sd;
    let vol;
    if (d.n === undefined) {   // volume of the envelope by sampling
      const h = Math.max(rm * 0.6, 0.3); let cnt = 0;
      for (let x = E.min[0] + h / 2; x < E.max[0]; x += h) for (let y = E.min[1] + h / 2; y < E.max[1]; y += h) for (let z = E.min[2] + h / 2; z < E.max[2]; z += h) if (sd(x, y, z) < -margin) cnt++;
      vol = cnt * h * h * h;
    }
    const n = d.n ?? Math.max(3, Math.round(vol * (d.density ?? 0.75) / (rm * rm * rm)));
    // spatial hash for the excluded volume (shared with earlier domains of the same spec)
    const cs = dmin, key = (i, j, k) => `${i},${j},${k}`;
    const hash = new Map();
    const add = (x, y, z, idx) => { const k = key(Math.floor(x / cs), Math.floor(y / cs), Math.floor(z / cs)); (hash.get(k) || hash.set(k, []).get(k)).push(idx); };
    const free = (x, y, z) => {
      const i0 = Math.floor(x / cs), j0 = Math.floor(y / cs), k0 = Math.floor(z / cs);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let k = k0 - 1; k <= k0 + 1; k++) {
        const l = hash.get(key(i, j, k)); if (!l) continue;
        for (const q of l) if ((pts[q][0] - x) ** 2 + (pts[q][1] - y) ** 2 + (pts[q][2] - z) ** 2 < dmin * dmin) return false;
      }
      return true;
    };
    const pts = [];
    const randIn = () => {
      for (let t = 0; t < 300; t++) {
        const x = rng.range(E.min[0], E.max[0]), y = rng.range(E.min[1], E.max[1]), z = rng.range(E.min[2], E.max[2]);
        if (sd(x, y, z) < -margin && free(x, y, z)) return [x, y, z];
      }
      return null;
    };
    const chainLen = d.chain ?? 28;
    let guard = 0;
    while (pts.length < n && guard++ < n * 40) {
      let p = randIn(); if (!p) break;
      let dir = rng.unit();
      for (let s = 0; s < chainLen && pts.length < n; s++) {
        pts.push(p); add(p[0], p[1], p[2], pts.length - 1);
        let next = null;
        for (let t = 0; t < 14 && !next; t++) {
          const u = rng.unit(), pr = d.persistence ?? 0.9;
          let dx = dir[0] * pr + u[0], dy = dir[1] * pr + u[1], dz = dir[2] * pr + u[2];
          const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
          const q = [p[0] + dx * stepLen, p[1] + dy * stepLen, p[2] + dz * stepLen];
          if (sd(q[0], q[1], q[2]) < -margin && free(q[0], q[1], q[2])) { next = q; dir = [dx, dy, dz]; }
        }
        if (!next) break;
        p = next;
      }
    }
    for (const q of pts) push(q[0], q[1], q[2], rng.range(r0, r1), c);
  }
  return out;
}

// ---------- surface: marching cubes on the summed Gaussian field ----------
// Output: { position, normal, color, index } typed arrays.
export function surfaceFromResidues(res, spec, cell) {
  const sg = spec.sigma ?? 0.6, iso = spec.iso ?? Math.exp(-1 / (2 * sg * sg));
  const n = res.x.length;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const pad = 3 * sg * Math.max(...res.r) + 2 * cell;
  for (let i = 0; i < n; i++) {
    lo = [Math.min(lo[0], res.x[i]), Math.min(lo[1], res.y[i]), Math.min(lo[2], res.z[i])];
    hi = [Math.max(hi[0], res.x[i]), Math.max(hi[1], res.y[i]), Math.max(hi[2], res.z[i])];
  }
  lo = lo.map(v => v - pad); hi = hi.map(v => v + pad);
  const N = lo.map((v, k) => Math.max(4, Math.ceil((hi[k] - v) / cell) + 1));
  const [nx, ny, nz] = N, sx = 1, sy = nx, sz = nx * ny, total = nx * ny * nz;
  if (total > 4_000_000) throw new Error('blob grid too large');
  const F = new Float32Array(total), CR = new Float32Array(total), CG = new Float32Array(total), CB = new Float32Array(total);
  // splat each Gaussian over its cutoff box
  for (let i = 0; i < n; i++) {
    const sig = sg * res.r[i], cut = 3 * sig, inv = 1 / (2 * sig * sig);
    const ix0 = Math.max(0, Math.floor((res.x[i] - cut - lo[0]) / cell)), ix1 = Math.min(nx - 1, Math.ceil((res.x[i] + cut - lo[0]) / cell));
    const iy0 = Math.max(0, Math.floor((res.y[i] - cut - lo[1]) / cell)), iy1 = Math.min(ny - 1, Math.ceil((res.y[i] + cut - lo[1]) / cell));
    const iz0 = Math.max(0, Math.floor((res.z[i] - cut - lo[2]) / cell)), iz1 = Math.min(nz - 1, Math.ceil((res.z[i] + cut - lo[2]) / cell));
    const [cr, cg, cb] = res.c[i];
    for (let z = iz0; z <= iz1; z++) {
      const dz = lo[2] + z * cell - res.z[i];
      for (let y = iy0; y <= iy1; y++) {
        const dy = lo[1] + y * cell - res.y[i], base = y * sy + z * sz, dyz = dy * dy + dz * dz;
        for (let x = ix0; x <= ix1; x++) {
          const dx = lo[0] + x * cell - res.x[i], w = Math.exp(-(dx * dx + dyz) * inv);
          const o = base + x; F[o] += w; CR[o] += w * cr; CG[o] += w * cg; CB[o] += w * cb;
        }
      }
    }
  }
  // a hole (the pore): the field fades to zero inside it, so its wall is smooth
  if (spec.hole) {
    const w = spec.holeSoft ?? 0.5, H = spec.hole;
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const d = H.sd(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
      if (d < w) { const k = Math.max(0, d / w), s = k * k * (3 - 2 * k), o = x + y * sy + z * sz; F[o] *= s; CR[o] *= s; CG[o] *= s; CB[o] *= s; }
    }
  }
  const at = (x, y, z) => x + y * sy + z * sz;
  // gradient at a node (central differences)
  const grad = (x, y, z, out) => {
    const xm = Math.max(0, x - 1), xp = Math.min(nx - 1, x + 1), ym = Math.max(0, y - 1), yp = Math.min(ny - 1, y + 1), zm = Math.max(0, z - 1), zp = Math.min(nz - 1, z + 1);
    out[0] = (F[at(xp, y, z)] - F[at(xm, y, z)]) / ((xp - xm) * cell);
    out[1] = (F[at(x, yp, z)] - F[at(x, ym, z)]) / ((yp - ym) * cell);
    out[2] = (F[at(x, y, zp)] - F[at(x, y, zm)]) / ((zp - zm) * cell);
  };
  // trilinear sample of F at a point (for the soft occlusion term)
  const sample = (px, py, pz) => {
    const fx = (px - lo[0]) / cell, fy = (py - lo[1]) / cell, fz = (pz - lo[2]) / cell;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 0;
    const x = Math.floor(fx), y = Math.floor(fy), z = Math.floor(fz), u = fx - x, v = fy - y, w = fz - z, o = at(x, y, z);
    const a = F[o] * (1 - u) + F[o + sx] * u, b = F[o + sy] * (1 - u) + F[o + sy + sx] * u;
    const c = F[o + sz] * (1 - u) + F[o + sz + sx] * u, d = F[o + sz + sy] * (1 - u) + F[o + sz + sy + sx] * u;
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w;
  };

  // Bourke corner order and edges: each edge is (base corner offset, axis)
  const CO = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const EB = [[0, 0, 0, 0], [1, 0, 0, 1], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0], [1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 1], [0, 0, 0, 2], [1, 0, 0, 2], [1, 1, 0, 2], [0, 1, 0, 2]];
  const EC = [[0, 1], [1, 2], [3, 2], [0, 3], [4, 5], [5, 6], [7, 6], [4, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cache = new Int32Array(total * 3).fill(-1);
  const P = [], NR = [], CL = [], IDX = [];
  const g0 = [0, 0, 0], g1 = [0, 0, 0];
  const cornerVal = new Float32Array(8);
  const vertex = (cx, cy, cz, e) => {
    const [bx, by, bz, ax] = EB[e], x = cx + bx, y = cy + by, z = cz + bz;
    const ck = at(x, y, z) * 3 + ax;
    if (cache[ck] >= 0) return cache[ck];
    const x2 = x + (ax === 0 ? 1 : 0), y2 = y + (ax === 1 ? 1 : 0), z2 = z + (ax === 2 ? 1 : 0);
    const o1 = at(x, y, z), o2 = at(x2, y2, z2), f1 = F[o1], f2 = F[o2];
    const t = Math.abs(f2 - f1) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, (iso - f1) / (f2 - f1)));
    const px = lo[0] + (x + (x2 - x) * t) * cell, py = lo[1] + (y + (y2 - y) * t) * cell, pz = lo[2] + (z + (z2 - z) * t) * cell;
    grad(x, y, z, g0); grad(x2, y2, z2, g1);
    let nx_ = -(g0[0] + (g1[0] - g0[0]) * t), ny_ = -(g0[1] + (g1[1] - g0[1]) * t), nz_ = -(g0[2] + (g1[2] - g0[2]) * t);
    const L = Math.hypot(nx_, ny_, nz_) || 1; nx_ /= L; ny_ /= L; nz_ /= L;
    // colour: field-weighted average of the residue colours; then a soft occlusion term from the field just outside
    const f = f1 + (f2 - f1) * t || 1e-6;
    let cr = (CR[o1] + (CR[o2] - CR[o1]) * t) / f, cg = (CG[o1] + (CG[o2] - CG[o1]) * t) / f, cb = (CB[o1] + (CB[o2] - CB[o1]) * t) / f;
    const dl = spec.aoDist ?? 0.9;
    const s = sample(px + nx_ * dl, py + ny_ * dl, pz + nz_ * dl) / iso;
    const ao = 1 - (spec.ao ?? 0.34) * Math.min(1.3, Math.max(0, s));
    const lit = ao * (spec.lift ?? 1.12);
    cr *= lit; cg *= lit; cb *= lit;
    const id = P.length / 3;
    P.push(px, py, pz); NR.push(nx_, ny_, nz_); CL.push(cr, cg, cb);
    cache[ck] = id;
    return id;
  };
  for (let cz = 0; cz < nz - 1; cz++) for (let cy = 0; cy < ny - 1; cy++) for (let cx = 0; cx < nx - 1; cx++) {
    let ci = 0;
    for (let k = 0; k < 8; k++) {
      const v = F[at(cx + CO[k][0], cy + CO[k][1], cz + CO[k][2])];
      cornerVal[k] = v;
      if (v > iso) ci |= 1 << k;       // inside = high field
    }
    // Bourke's table marks corners below the iso level; our solid is above it, so use the complement
    const idx = 255 ^ ci;
    if (edgeTable[idx] === 0) continue;
    const ev = new Int32Array(12);
    for (let e = 0; e < 12; e++) if (edgeTable[idx] & (1 << e)) ev[e] = vertex(cx, cy, cz, e);
    for (let t = 0; triTable[idx * 16 + t] !== -1; t += 3) {
      const a = ev[triTable[idx * 16 + t]], b = ev[triTable[idx * 16 + t + 1]], c = ev[triTable[idx * 16 + t + 2]];
      if (a === b || b === c || a === c) continue;
      // wind each triangle to agree with the outward gradient normal
      const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
      const bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2];
      const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
      const dot = fx * (NR[a * 3] + NR[b * 3] + NR[c * 3]) + fy * (NR[a * 3 + 1] + NR[b * 3 + 1] + NR[c * 3 + 1]) + fz * (NR[a * 3 + 2] + NR[b * 3 + 2] + NR[c * 3 + 2]);
      if (dot >= 0) IDX.push(a, b, c); else IDX.push(a, c, b);
    }
  }
  return { position: new Float32Array(P), normal: new Float32Array(NR), color: new Float32Array(CL), index: new Uint32Array(IDX) };
}

// A BufferGeometry (indexed; position, normal, colour) for the spec at one grid cell size.
// Pass `res` to reuse the same residues for several levels of detail.
export function blobGeometry(spec, cell = spec.cell ?? 0.5, res = generateResidues(spec)) {
  const s = surfaceFromResidues(res, spec, cell);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(s.color, 3));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  g.computeBoundingSphere();
  return g;
}
export const triangleCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------- material: soft shading with a slight rim light ----------
// A plain MeshStandardMaterial plus a fresnel term, so edges glow faintly (the pastel,
// illustration look). All of them share one shader program.
export function pastelMaterial(color = 0xffffff, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: o.r ?? 0.55, metalness: 0,
    vertexColors: o.vertexColors ?? false,
    transparent: (o.op ?? 1) < 1, opacity: o.op ?? 1, depthWrite: (o.op ?? 1) >= 1,
    side: o.side ?? THREE.FrontSide,
    clippingPlanes: o.clip ? CUT_PLANES : null,
    emissive: o.em ?? 0x000000, emissiveIntensity: o.ei ?? 0,
  });
  const rim = o.rim ?? 0.35;
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      `float rimK = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
       outgoingLight += vec3(1.0, 0.97, 0.94) * rimK * ${rim.toFixed(3)};
       #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `pastel-rim-${rim.toFixed(3)}`;
  return m;
}
