// Tubes with a radius that changes along their length, and geometry merging.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = p => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]));

// Smooth a list of points with a Catmull-Rom spline.
export function smoothPoints(points, n = 40, closed = false, tension = 0.5) {
  const curve = new THREE.CatmullRomCurve3(points.map(V), closed, 'catmullrom', tension);
  return curve.getPoints(n);
}

// radii: a number, an array (one per point) or a function of u in 0..1.
export function tubeGeometry(points, radii = 0.05, radial = 8, caps = true) {
  const P = points.map(V);
  const n = P.length;
  const rad = i => (typeof radii === 'number' ? radii : Array.isArray(radii) ? radii[i] : radii(n > 1 ? i / (n - 1) : 0));
  const pos = [], nor = [], idx = [];
  const tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), prevT = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i === 0) tan.subVectors(P[1] || P[0], P[0]);
    else if (i === n - 1) tan.subVectors(P[i], P[i - 1]);
    else tan.subVectors(P[i + 1], P[i - 1]);
    if (tan.lengthSq() < 1e-14) tan.copy(prevT.lengthSq() ? prevT : new THREE.Vector3(0, 1, 0));
    tan.normalize();
    if (i === 0) {
      nrm.set(0, 0, 1);
      if (Math.abs(tan.dot(nrm)) > 0.9) nrm.set(1, 0, 0);
    }
    nrm.addScaledVector(tan, -nrm.dot(tan)).normalize();
    bin.crossVectors(tan, nrm);
    const r = rad(i);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = nrm.x * c + bin.x * s, ny = nrm.y * c + bin.y * s, nz = nrm.z * c + bin.z * s;
      pos.push(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r);
      nor.push(nx, ny, nz);
    }
    prevT.copy(tan);
  }
  const ring = radial + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * ring + j, b = a + ring;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  if (caps && n > 1) {
    for (const [i, flip] of [[0, true], [n - 1, false]]) {
      const c = pos.length / 3;
      const tgt = new THREE.Vector3().subVectors(i === 0 ? P[0] : P[n - 1], i === 0 ? P[1] : P[n - 2]).normalize();
      pos.push(P[i].x, P[i].y, P[i].z); nor.push(tgt.x, tgt.y, tgt.z);
      for (let j = 0; j < radial; j++) {
        const a = i * ring + j;
        // cap vertices reuse ring normals (slightly soft, fine for small ends)
        if (flip) idx.push(c, a + 1, a); else idx.push(c, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// Merge geometries into one (so one draw call). Only position and normal are kept.
export function mergeGeos(list) {
  const clean = list.map(g => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k);
    if (!c.attributes.normal) c.computeVertexNormals();
    return c;
  });
  const merged = mergeGeometries(clean, false);
  clean.forEach(c => c.dispose());
  return merged;
}

// Apply a matrix to a geometry copy
export function xform(geo, m) {
  const g = geo.clone();
  g.applyMatrix4(m);
  return g;
}
export function at(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  return xform(geo, m);
}
