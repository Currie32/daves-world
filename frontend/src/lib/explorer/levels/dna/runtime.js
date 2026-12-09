// "DNA" in the browser: builds the three.js objects from the decoded package (levels/dna/bake.js made the arrays) and keeps the animation.
// build(ctx, pkg, place) has the same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here generates
// geometry from a model: the atoms, bonds and hydrogen bonds are kit/dna.js's, baked; the only shapes made here are the impostor quads (two
// triangles per atom, kit/impostor.js), the unit cylinder every stick is an instance of, and the unit sphere of the faint water and ions
// (transparent, which an impostor cannot be). It must not import a generator (the build checks the bundle for them).
//
// Triangles at the default view, measured by mesh before step 2e1 (scripts/explorer-detail-audit.mjs --only=dna, 1.48 M in all):
//   main atoms 453 k (1798 spheres of 252 triangles), main bonds 56 k, faded extension atoms 744 k (2952 spheres), extension bonds 93 k,
//   hydrogen-bond dashes 16 k, water 106 k, ions 10 k.
// After: every atom (main and extension) is an impostor: 4.7k x 2 = 9.5 k. The bonds stay 7-sided cylinders (149 k; they fit the budget, so their sides are not cut), the dashes, water and ions stay meshes. About 290 k in all.
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level,
// so nothing here may change them.
//
// Time. update(t) gets the timeline time (picture seconds). Two things move, both slowly and smoothly:
//  - the atoms wobble by a few tenths of an angstrom (a stand-in for thermal motion, slowed about ten billion times, said in the text);
//  (each change is finished by the start of its step, so that jumping to a step shows its picture at once)
//  - the atoms are space-filling (their van der Waals radius) in steps 1, 3 and 4 and shrink to a ball-and-stick size in step 2, so the
//    hydrogen bonds can be seen between the bases (the dashes appear then).
import * as THREE from 'three';
import { std } from '../../kit/materials.js';
import { createImpostorSpheres } from '../../kit/impostor.js';

const ROUGH = 0.88;   // matte (kit/atomStyle.js ROUGHNESS)
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0), D1 = new THREE.Vector3();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);   // a scale of 0 (labels.js matrixHidden reads it from the matrix column length)

// atoms as ray-cast sphere impostors (kit/impostor.js); colours are the baked linear rgb; a radius of 0 hides a sphere
function atomSpheres(n, colors) {
  const cols = new Array(n);
  for (let i = 0; i < n; i++) cols[i] = new THREE.Color().fromArray(colors, i * 3);
  return createImpostorSpheres({ count: n, positions: new Float32Array(n * 3), radii: 0, colors: cols, roughness: ROUGH });
}

function instanced(geo, mat, count, colors) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDDEN);
  if (colors) { for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color().fromArray(colors, i * 3)); m.instanceColor.needsUpdate = true; }
  return m;
}

export function build(ctx, pkg) {
  const E = pkg.manifest.extra, C = E.colors;
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { obj.name = name; byName.set(name, obj); root.add(obj); return obj; };

  const apos = pkg.array('atoms:pos'), arad = pkg.array('atoms:r'), acol = pkg.array('atoms:col'), agrp = pkg.array('atoms:grp');
  const bij = pkg.array('bonds:ijg'), bcol = pkg.array('bonds:col'), hb = pkg.array('hbonds:da');
  const wpos = pkg.array('water:pos'), ipos = pkg.array('ions:pos');
  const nA = arad.length, nB = bij.length / 3, nH = hb.length / 2, nW = wpos.length / 3, nI = ipos.length / 3;
  const G = E.groups.length;

  // atoms of each group (the instance k of group g's mesh is atom atomsOf[g][k]); the colours were shaded by element and baked with occlusion
  const atomsOf = Array.from({ length: G }, () => []);
  for (let i = 0; i < nA; i++) atomsOf[agrp[i]].push(i);
  const bondsOf = Array.from({ length: G }, () => []);
  for (let k = 0; k < nB; k++) bondsOf[bij[k * 3 + 2]].push(k);
  const sphere = new THREE.SphereGeometry(1, 14, 10), stick = new THREE.CylinderGeometry(1, 1, 1, 7, 1, false);
  sphere.deleteAttribute('uv'); stick.deleteAttribute('uv');
  const atomSph = [], bondMesh = [];
  for (let g = 0; g < G; g++) {
    const aCols = new Float32Array(atomsOf[g].length * 3), bCols = new Float32Array(bondsOf[g].length * 3);
    atomsOf[g].forEach((i, k) => aCols.set(acol.subarray(i * 3, i * 3 + 3), k * 3));
    bondsOf[g].forEach((b, k) => bCols.set(bcol.subarray(b * 3, b * 3 + 3), k * 3));
    const as = atomSpheres(atomsOf[g].length, aCols); reg('atoms:' + g, as.mesh); atomSph.push(as);
    bondMesh.push(reg('bonds:' + g, instanced(stick, std(0xffffff, { r: ROUGH }), bondsOf[g].length, bCols)));
  }
  // the faded continuation (step 4): more of the same straight helix on both sides, baked with its colours already faded
  const epos = pkg.array('ext:pos'), erad = pkg.array('ext:r'), ecol = pkg.array('ext:col'), eij = pkg.array('ext:ij');
  const nE = erad.length, nEB = eij.length / 2;
  const extAtoms = atomSpheres(nE, ecol); reg('ext:atoms', extAtoms.mesh);
  const extBonds = reg('ext:bonds', instanced(stick, std(0xffffff, { r: ROUGH }), nEB, (() => { const c = new Float32Array(nEB * 3); for (let k = 0; k < nEB; k++) for (let j = 0; j < 3; j++) c[k * 3 + j] = (ecol[eij[k * 2] * 3 + j] + ecol[eij[k * 2 + 1] * 3 + j]) / 2; return c; })()));
  // hydrogen bonds: dashes along the line from the donor to the acceptor (a stand-in)
  const dashMat = std(C.hbond, { r: 0.5, em: C.hbond, ei: 0.25 });
  const dashes = reg('hbond', instanced(stick, dashMat, nH * E.dashes));
  // the shell: water (oxygen atoms only, van der Waals radius 1.4 angstrom) and sodium ions (radius 1.0), faint stand-ins
  const waterMat = std(C.water, { r: 0.4, op: 0.12 });
  const water = reg('water', instanced(sphere, waterMat, nW));
  const ionMat = std(C.ion, { r: 0.4, op: 0.5 });
  const ions = reg('ions', instanced(sphere, ionMat, nI));
  // (the shell is drawn last: transparent things after the opaque ones)
  water.renderOrder = 2; ions.renderOrder = 2;

  // ----- parts -----
  const parts = [];
  for (const p of pkg.manifest.parts) {
    const part = { id: p.id, name: p.name };
    if (p.body) part.body = p.body;
    part.sources = p.sources; part.text = p.text;
    part.objects = p.objects.map(n => { const o = byName.get(n); if (!o) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${n} that is not built`); return o; });
    if (p.noFade) part.noFade = true;
    parts.push(part);
  }

  // ----- time -----
  const [p0] = E.steps.pairs, [g0] = E.steps.grooves, [l0] = E.steps.length;
  const radiusK = t => 1 - (1 - E.ball) * smooth((t - (p0 - 2.5)) / 2.5) * (1 - smooth((t - (g0 - 2.5)) / 2.5));
  const hideK = t => smooth((t - (p0 - 2.5)) / 2.5) * (1 - smooth((t - (g0 - 2.5)) / 2.5));   // 1 in step 2: the backbones are hidden
  const shellK = t => 1 - smooth((t - (p0 - 2.5)) / 2.5) * (1 - smooth((t - (l0 - 2.5)) / 2.5));   // the water and ions show in steps 1 and 4 only
  const kx = (Math.PI * 2) / E.wave, w = (Math.PI * 2) / 9;
  const wob = (p, t, out) => {   // the wobble: smooth in space (wavelength 5 nm) and in time (a period of 9 s), a few tenths of an angstrom
    const x = p[0] * 0.92 + p[1] * 0.4;
    return out.set(p[0] + E.amp * Math.sin(kx * x + w * t), p[1] + E.amp * Math.sin(kx * 1.3 * x + 1.3 * w * t + 1.7), p[2] + E.amp * Math.sin(kx * 0.7 * x + 0.8 * w * t + 3.1));
  };
  const ecur = Array.from({ length: nE }, () => new THREE.Vector3());
  const extK = t => smooth((t - (l0 - 2.5)) / 2.5);   // 0 until step 4, solid by its start
  const cur = Array.from({ length: nA }, () => new THREE.Vector3());
  const B1 = new THREE.Vector3(), B2 = new THREE.Vector3();
  const STICK_R = 0.25, DASH_R = 0.09;
  const raw = i => [apos[i * 3], apos[i * 3 + 1], apos[i * 3 + 2]];
  let lastT = NaN;
  function update(t) {
    const tp = t || 0;
    if (tp === lastT) return;
    lastT = tp;
    const k = radiusK(tp), ek = extK(tp), q = tp, hide = 1 - hideK(tp), sk = shellK(tp);
    for (let i = 0; i < nA; i++) wob(raw(i), q, cur[i]);
    for (let g = 0; g < G; g++) {
      const am = atomSph[g], list = atomsOf[g];
      for (let j = 0; j < list.length; j++) { const i = list[j], c = cur[i]; am.setSphere(j, c.x, c.y, c.z, g < 2 && hide < 0.02 ? 0 : arad[i] * k * (g < 2 ? hide : 1)); }
      am.update();
      const bm = bondMesh[g], bl = bondsOf[g];
      for (let j = 0; j < bl.length; j++) {
        const b = bl[j], a = cur[bij[b * 3]], c = cur[bij[b * 3 + 1]];
        D1.subVectors(c, a); const l = D1.length();
        Q1.setFromUnitVectors(UPY, D1.multiplyScalar(1 / l));
        if (g < 2 && hide < 0.02) { bm.setMatrixAt(j, HIDDEN); continue; }
        const sr = STICK_R * (g < 2 ? hide : 1);
        M4.compose(P1.addVectors(a, c).multiplyScalar(0.5), Q1, S1.set(sr, l, sr)); bm.setMatrixAt(j, M4);
      }
      bm.instanceMatrix.needsUpdate = true;
    }
    // the dashes: shown only while the atoms are small
    const s = smooth((0.75 - k) / 0.3);
    for (let h = 0; h < nH; h++) {
      const a = cur[hb[h * 2]], c = cur[hb[h * 2 + 1]];
      D1.subVectors(c, a); const l = D1.length(), dir = D1.clone().multiplyScalar(1 / l);
      Q1.setFromUnitVectors(UPY, dir);
      for (let d = 0; d < E.dashes; d++) {
        const f = 0.2 + 0.6 * (d + 0.5) / E.dashes, idx = h * E.dashes + d;
        if (s <= 0.001) { dashes.setMatrixAt(idx, HIDDEN); continue; }
        M4.compose(P1.copy(a).addScaledVector(dir, l * f), Q1, S1.set(DASH_R * s, 0.17 * s, DASH_R * s)); dashes.setMatrixAt(idx, M4);
      }
    }
    dashes.instanceMatrix.needsUpdate = true;
    // the continuation: shown (and wobbling like the rest) only in step 4
    for (let i = 0; i < nE; i++) {
      const c = wob([epos[i * 3], epos[i * 3 + 1], epos[i * 3 + 2]], q, ecur[i]);
      extAtoms.setSphere(i, c.x, c.y, c.z, ek < 0.02 ? 0 : erad[i] * ek);
    }
    extAtoms.update();
    for (let k = 0; k < nEB; k++) {
      const a = ecur[eij[k * 2]], c = ecur[eij[k * 2 + 1]];
      D1.subVectors(c, a); const l = D1.length();
      if (ek < 0.02) { extBonds.setMatrixAt(k, HIDDEN); continue; }
      Q1.setFromUnitVectors(UPY, D1.multiplyScalar(1 / l));
      M4.compose(P1.addVectors(a, c).multiplyScalar(0.5), Q1, S1.set(STICK_R * ek, l, STICK_R * ek)); extBonds.setMatrixAt(k, M4);
    }
    extBonds.instanceMatrix.needsUpdate = true;
    // water and ions drift a little more than the DNA
    for (let i = 0; i < nW; i++) {
      const ph = i * 2.399963;
      P1.set(wpos[i * 3] + 0.55 * Math.sin(w * q * 1.3 + ph), wpos[i * 3 + 1] + 0.55 * Math.sin(w * q * 1.1 + ph * 1.7), wpos[i * 3 + 2] + 0.55 * Math.sin(w * q * 1.5 + ph * 0.6));
      if (sk < 0.02) { water.setMatrixAt(i, HIDDEN); continue; }
      M4.compose(P1, Q1.identity(), S1.setScalar(1.4 * sk)); water.setMatrixAt(i, M4);
    }
    water.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < nI; i++) { P1.set(ipos[i * 3], ipos[i * 3 + 1], ipos[i * 3 + 2]); if (sk < 0.02) { ions.setMatrixAt(i, HIDDEN); continue; } M4.compose(P1, Q1.identity(), S1.setScalar(1.0 * sk)); ions.setMatrixAt(i, M4); }
    ions.instanceMatrix.needsUpdate = true;
    void B1; void B2;
  }
  update(0);
  return { root, parts, update, setLayer() {}, info: { manifest: pkg.manifest } };
}
