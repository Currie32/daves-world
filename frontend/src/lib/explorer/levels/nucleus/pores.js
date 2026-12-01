// The nuclear pore complex of "Inside the nucleus", pure geometry, in two levels of detail, and the maths for the pores at the cut rim.
//
// Units: 1 unit = 10 nm. A pore's own frame: y out of the nucleus (towards the cytoplasm), the origin half way between the two membranes, which
// lie at y = +H (outer) and y = -H (inner), H = 15 nm. Sizes: the scaffold is about 120 nm across and the whole complex about 90 nm tall
// without its filaments (Beck & Hurt 2017); the two membranes fuse round the pore (the pore membrane), leaving an opening that we draw 90 nm
// across (drawn without a verified figure). Drawn as our own shapes, not a structure: three rings of eight beads (cytoplasmic, spoke, nuclear:
// the eight-fold symmetry), the central channel with a plug, eight short filaments on the cytoplasmic face and the nuclear basket (eight
// filaments meeting in a distal ring). The filament and basket lengths are stand-ins (about 50 nm and 60 nm).
//
//   farPore()   a flat ring dimple and a dark pit, 32 + 16 triangles: what a pore looks like when it is a few pixels across
//   nearPore()  the complex itself, about a thousand triangles: used for the pores that are big on the screen
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAP, PORE_RADIUS } from '../../kit/nucleus.js';

export const UM = 100;
export const H = (GAP / 2) * UM;               // 1.5: half the gap
export const R = PORE_RADIUS * UM;             // 6.2: the scaffold's radius
export const HOLE = 4.5;                       // the opening of the membranes (radius, 45 nm)
export const SEGMENTS = 16;                    // round the axis (a multiple of 8)
export const NEAR_MAX = 140;                   // at most this many pores are drawn at full detail at once (the nearest ones)
export const NEAR_PIXELS = 11;                 // a pore at least this many pixels across is drawn in full
export const SCAFFOLD_HEIGHT = 2 * (3.0 + 1.5);    // the three rings of beads: 90 nm from the outer face of the cytoplasmic ring to the nuclear ring (units)
export const EXCLUDE = { radius: 8.5, length: 22 };   // the zone under the pore that the packed chromatin keeps out of (units)

// merge geometries into one with per-vertex shade (a grey that multiplies the material's colour) and flat-shaded normals computed from the merge
export function merge(list) {
  const pos = [], col = [], idx = [];
  for (const { g, shade } of list) {
    const gg = mergeVertices(g, 1e-4);
    const base = pos.length / 3, P = gg.attributes.position;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); col.push(shade, shade, shade); }
    if (gg.index) for (let i = 0; i < gg.index.count; i++) idx.push(base + gg.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(Uint16Array.from(idx), 1));
  out.computeVertexNormals();
  return out;
}
const strip = g => { g.deleteAttribute('uv'); if (g.attributes.normal) g.deleteAttribute('normal'); return g; };
const bead = (x, y, z, r, s = 1) => { const g = strip(new THREE.OctahedronGeometry(r, 0)); g.scale(s, 1, s); g.translate(x, y, z); return g; };
const torus = (y, r, t, radial = 4, tubular = SEGMENTS) => { const g = strip(new THREE.TorusGeometry(r, t, radial, tubular)); g.rotateX(Math.PI / 2); g.translate(0, y, 0); return g; };
const rod = (a, b, r) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
  const g = strip(new THREE.CylinderGeometry(r, r, L, 3, 1, true));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
};

// the fused membranes round the opening: a half doughnut of tube radius H whose inner edge is the opening (radius HOLE)
function collar() {
  const pts = []; for (let k = 0; k <= 6; k++) { const f = Math.PI / 2 + (k / 6) * Math.PI; pts.push(new THREE.Vector2(HOLE + H + H * Math.cos(f), H * Math.sin(f))); }
  const g = strip(new THREE.LatheGeometry(pts, SEGMENTS));
  return g;
}

export function nearPore() {
  const L = [];
  const ringR = 5.0, y1 = 3.0, y0 = 0;                          // bead rings: cytoplasmic (y1), spoke ring (in the membrane plane), nuclear (-y1)
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8, cx = Math.cos(a), sz = Math.sin(a);
    L.push({ g: bead(cx * ringR, y1, sz * ringR, 1.5, 1.0), shade: 0.95 });
    L.push({ g: bead(cx * (ringR - 0.8), -y1, sz * (ringR - 0.8), 1.5, 1.0), shade: 0.9 });
    L.push({ g: bead(cx * (ringR - 1.2), y0, sz * (ringR - 1.2), 1.2, 1.0), shade: 1.0 });
    // the cytoplasmic filaments: out and a little in
    L.push({ g: rod([cx * (ringR - 0.6), y1 + 1.0, sz * (ringR - 0.6)], [cx * (ringR - 2.4), y1 + 5.2, sz * (ringR - 2.4)], 0.28), shade: 0.8 });
    // the basket: eight filaments from the nuclear ring to a distal ring
    const a2 = a + Math.PI / 8 * 0;
    L.push({ g: rod([cx * (ringR - 0.8), -y1 - 1.0, sz * (ringR - 0.8)], [Math.cos(a2) * 2.3, -y1 - 6.8, Math.sin(a2) * 2.3], 0.28), shade: 0.8 });
  }
  L.push({ g: torus(y1, ringR, 0.55, 4), shade: 0.85 }, { g: torus(-y1, ringR - 0.8, 0.55, 4), shade: 0.8 });
  L.push({ g: torus(-y1 - 6.8, 2.3, 0.4, 4, 8), shade: 0.75 });
  // the central channel: a pit (dark) with a plug (paler: the transporting cargo and its carriers that pores show in EM)
  const pit = strip(new THREE.CircleGeometry(2.8, 8)); pit.rotateX(-Math.PI / 2); pit.translate(0, -0.8, 0);
  const plug = bead(0, -0.4, 0, 1.3);
  L.push({ g: pit, shade: 0.25 }, { g: plug, shade: 1.3 });
  L.push({ g: collar(), shade: 1.0 });
  return merge(L);
}
export function farPore() {
  const L = [], y = -H;                                         // lies on the inner membrane (the side seen from inside)
  const ring = strip(new THREE.RingGeometry(3.1, R, SEGMENTS, 1)); ring.rotateX(-Math.PI / 2); ring.translate(0, y + 0.15, 0);
  const pit = strip(new THREE.CircleGeometry(3.1, SEGMENTS)); pit.rotateX(-Math.PI / 2); pit.translate(0, y + 0.1, 0);
  L.push({ g: ring, shade: 0.9 }, { g: pit, shade: 0.62 });
  return merge(L);
}
export const triangles = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------- the cut rim ----------
// Where the cut plane z = clip runs through a pore, the two membranes do not run on: they bend into each other round the opening. Given the
// cut segments of one shell ([x1, y1, x2, y2, ...]) and the pores near the plane ([{ o: [x, y, z], y: [nx, ny, nz] }], the centre and the outward
// axis), cut the pieces that lie inside the opening out, and return the new free ends of the line so the caller can join the outer and inner
// ones. The distance of a point of the plane from a pore's axis is exact; the segment is cut where it crosses the cylinder of radius HOLE.
export function clipSegments(segs, pores, clip, hole = HOLE) {
  const out = [], ends = [];
  const near = pores.filter(q => Math.abs(q.o[2] - clip) < hole + 4 && Math.abs(q.y[2]) < 0.98);
  for (let i = 0; i < segs.length; i += 4) {
    let pieces = [[0, 1]];
    for (const q of near) {
      const ax = segs[i], ay = segs[i + 1], dx = segs[i + 2] - ax, dy = segs[i + 3] - ay;
      // |(p - o) - ((p - o).n) n|^2 = hole^2, with p = a + t d (z = clip), a quadratic in t
      const n = q.y, z = clip - q.o[2];
      const w0 = [ax - q.o[0], ay - q.o[1]], d = [dx, dy];
      // components of p - o = (w0 + t d, z); the part perpendicular to n
      const A = [w0[0], w0[1], z], B = [d[0], d[1], 0];
      const dotAn = A[0] * n[0] + A[1] * n[1] + A[2] * n[2], dotBn = B[0] * n[0] + B[1] * n[1];
      const P0 = [A[0] - dotAn * n[0], A[1] - dotAn * n[1], A[2] - dotAn * n[2]], P1 = [B[0] - dotBn * n[0], B[1] - dotBn * n[1], -dotBn * n[2]];
      const a = P1[0] ** 2 + P1[1] ** 2 + P1[2] ** 2, b = 2 * (P0[0] * P1[0] + P0[1] * P1[1] + P0[2] * P1[2]), c = P0[0] ** 2 + P0[1] ** 2 + P0[2] ** 2 - hole * hole;
      if (a < 1e-12) continue;
      const disc = b * b - 4 * a * c; if (disc <= 0) continue;
      const s = Math.sqrt(disc), t0 = (-b - s) / (2 * a), t1 = (-b + s) / (2 * a);
      if (t1 <= 0 || t0 >= 1) continue;
      const next = [];
      for (const [u, v] of pieces) {
        if (t1 <= u || t0 >= v) { next.push([u, v]); continue; }
        if (t0 > u) { next.push([u, t0]); ends.push({ p: [ax + dx * t0, ay + dy * t0], q }); }
        if (t1 < v) { next.push([t1, v]); ends.push({ p: [ax + dx * t1, ay + dy * t1], q }); }
      }
      pieces = next;
    }
    for (const [u, v] of pieces) if (v - u > 1e-6) out.push(segs[i] + (segs[i + 2] - segs[i]) * u, segs[i + 1] + (segs[i + 3] - segs[i + 1]) * u, segs[i] + (segs[i + 2] - segs[i]) * v, segs[i + 1] + (segs[i + 3] - segs[i + 1]) * v);
  }
  return { segs: out, ends };
}
// join the free ends of the outer and inner membranes of one pore with a half circle that bends towards the opening (the pore membrane)
export function joinEnds(outerEnds, innerEnds, steps = 7) {
  const out = [], used = new Set();
  for (const e of outerEnds) {
    let best = null, bd = 1e9;
    innerEnds.forEach((f, j) => { if (f.q !== e.q || used.has(j)) return; const d = Math.hypot(f.p[0] - e.p[0], f.p[1] - e.p[1]); if (d < bd) { bd = d; best = j; } });
    if (best === null || bd > 2.5 * H + 3) continue;
    used.add(best);
    const f = innerEnds[best], m = [(e.p[0] + f.p[0]) / 2, (e.p[1] + f.p[1]) / 2], h = [(f.p[0] - e.p[0]) / 2, (f.p[1] - e.p[1]) / 2], rho = Math.hypot(h[0], h[1]) || 1e-6;
    // the bulge points towards the pore's centre line (the opening), as seen in the plane
    let bx = e.q.o[0] - m[0], by = e.q.o[1] - m[1]; const proj = (bx * h[0] + by * h[1]) / (rho * rho); bx -= proj * h[0]; by -= proj * h[1];
    const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
    let prev = e.p;
    for (let k = 1; k <= steps; k++) {
      const th = (k / steps) * Math.PI, p = [m[0] - h[0] * Math.cos(th) + bx * rho * Math.sin(th), m[1] - h[1] * Math.cos(th) + by * rho * Math.sin(th)];
      out.push(prev[0], prev[1], p[0], p[1]); prev = p;
    }
  }
  return out;
}
