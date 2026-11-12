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
