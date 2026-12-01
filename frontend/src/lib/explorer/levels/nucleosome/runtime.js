// "The nucleosome" in the browser: builds the three.js objects from the decoded package (levels/nucleosome/bake.js made the arrays) and keeps the
// animation. build(ctx, pkg, place) has the same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here makes
// geometry from a model: the atoms, beads, tails, arginines, marks, H1 and the breathing poses are the kit's, baked; the only shape made here is one
// unit sphere every atom and bead is an instance of. It must not import a generator (the build checks the bundle for them).
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level,
// so nothing here may change them.
//
// Time. update(t) gets the timeline time (picture seconds). Two things move, both smoothly:
//  - the tails sway (amplitude and phase per bead are baked; the sway is slowed enormously and only a hint of how freely a tail moves), and the
//    marks ride on their tail beads;
//  - in the last step the exit end of the DNA unwraps and rewraps (breathing): the baked poses (the same dnaAlong with a blended path) are
//    interpolated. The schedule is E.breath, key times since the start of that step, so jumping to the step shows its first picture at once.
import * as THREE from 'three';
import { std } from '../../kit/materials.js';

const ROUGH = 0.88;   // matte (kit/atomStyle.js ROUGHNESS)
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion().identity(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3();

function instanced(geo, mat, count, colors) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 600);
  if (colors) { for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color().fromArray(colors, i * 3)); m.instanceColor.needsUpdate = true; }
  return m;
}
// all instances of a mesh placed at once from flat arrays (positions xyz, radii)
function placeAll(m, pos, rad, k = 1) {
  for (let i = 0; i < pos.length / 3; i++) { P1.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); M4.compose(P1, Q1, S1.setScalar((typeof rad === 'number' ? rad : rad[i]) * k)); m.setMatrixAt(i, M4); }
  m.instanceMatrix.needsUpdate = true;
}

export function build(ctx, pkg) {
  const E = pkg.manifest.extra, A = n => pkg.array(n);
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); root.add(obj); return obj; };
  const sphereHi = new THREE.SphereGeometry(1, 14, 10), sphereLo = new THREE.SphereGeometry(1, 9, 7);
  sphereHi.deleteAttribute('uv'); sphereLo.deleteAttribute('uv');
  const mat = () => std(0xffffff, { r: ROUGH });

  // the DNA: entry linker, wrapped part, exit linker (atoms at van der Waals radii)
  const dna = {};
  for (const nm of ['entry', 'core', 'exit']) {
    const pos = A(`dna:${nm}:pos`), rad = A(`dna:${nm}:r`), col = A(`dna:${nm}:col`);
    const m = reg(`dna:${nm}`, instanced(sphereLo, mat(), rad.length, col));
    placeAll(m, pos, rad);
    dna[nm] = { m, pos, rad };
  }
  // the histones: one bead per amino acid
  for (const h of E.histones) {
    const pos = A(`hist:${h}:pos`), col = A(`hist:${h}:col`), n = pos.length / 3;
    placeAll(reg(`hist:${h}`, instanced(sphereHi, mat(), n, col)), pos, E.beadRadius);
  }
  // the tails (sway), the marks (ride on the tails), the arginines and H1 (still)
  const tpos = A('tails:pos'), tcol = A('tails:col'), tf = A('tails:f'), tph = A('tails:ph'), nT = tpos.length / 3;
  const tails = reg('tails', instanced(sphereHi, mat(), nT, tcol));
  const mref = A('marks:ref'), moff = A('marks:off'), mrad = A('marks:r'), mcol = A('marks:col'), nM = mref.length;
  const marks = reg('marks', instanced(sphereHi, mat(), nM, mcol));
  const apos = A('arg:pos'), arad = A('arg:r'), acol = A('arg:col');
  placeAll(reg('arg', instanced(sphereHi, mat(), arad.length, acol)), apos, arad);
  const hpos = A('h1:pos'), hcol = A('h1:col');
  placeAll(reg('h1', instanced(sphereHi, mat(), hpos.length / 3, hcol)), hpos, E.beadRadius);

  // the parent's chain round this nucleosome (the chromatin level's own nucleosomes and linkers, a little paler): instances of the chromatin level's shapes,
  // in nm, scaled by 10 to this scene's units
  {
    const pose = A('nb:pose'), n = pose.length / 12, ncol = A('nb:core'), dcol = A('nb:dna');
    const inst = (name, col) => {
      const m = new THREE.InstancedMesh(pkg.geometry(name), std(0xffffff, { r: 0.82 }), Math.max(1, n));
      m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2000);
      m.setColorAt(0, new THREE.Color());
      for (let i = 0; i < n; i++) {
        const p = i * 12;
        M4.set(pose[p] * 10, pose[p + 1] * 10, pose[p + 2] * 10, pose[p + 9], pose[p + 3] * 10, pose[p + 4] * 10, pose[p + 5] * 10, pose[p + 10], pose[p + 6] * 10, pose[p + 7] * 10, pose[p + 8] * 10, pose[p + 11], 0, 0, 0, 1);
        m.setMatrixAt(i, M4); m.setColorAt(i, new THREE.Color().fromArray(col, i * 3));
      }
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
      return m;
    };
    const nbc = reg('nbcore', inst('nbcore', ncol)); nbc.material.vertexColors = true; reg('nbwrap', inst('nbwrap', dcol));
    const lm = std(0xffffff, { r: 0.82 }); lm.vertexColors = true;
    reg('nblinkers', new THREE.Mesh(pkg.geometry('nblinkers'), lm));
  }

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
  const [b0] = E.steps.breath, BR = E.breath, bref = A('breath:ref'), bpos = A('breath:pos'), nB = bref.length / 2, K = E.poses;
  const wAt = u => {
    if (u <= BR[0][0]) return BR[0][1];
    for (let k = 1; k < BR.length; k++) if (u <= BR[k][0]) return BR[k - 1][1] + (BR[k][1] - BR[k - 1][1]) * smooth((u - BR[k - 1][0]) / (BR[k][0] - BR[k - 1][0]));
    return BR[BR.length - 1][1];
  };
  const cur = new Float32Array(nT * 3);
  let lastT = NaN, lastW = NaN;
  function update(t) {
    const tp = t || 0;
    if (tp === lastT) return;
    lastT = tp;
    // tails: a smooth sway that grows towards the free end (formula as kit/nucleosome.js tailOffset, in the scene's own axes)
    for (let i = 0; i < nT; i++) {
      const f = tf[i], ph = tph[i], x = tpos[i * 3] + f * Math.sin(0.9 * tp + ph), y = tpos[i * 3 + 1] + f * Math.sin(0.7 * tp + ph * 1.7 + 1), z = tpos[i * 3 + 2] + f * Math.sin(0.8 * tp + ph * 0.6 + 2);
      cur[i * 3] = x; cur[i * 3 + 1] = y; cur[i * 3 + 2] = z;
      P1.set(x, y, z); M4.compose(P1, Q1, S1.setScalar(E.tailRadius)); tails.setMatrixAt(i, M4);
    }
    tails.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < nM; k++) {
      const b = mref[k]; P1.set(cur[b * 3] + moff[k * 3], cur[b * 3 + 1] + moff[k * 3 + 1], cur[b * 3 + 2] + moff[k * 3 + 2]);
      M4.compose(P1, Q1, S1.setScalar(mrad[k])); marks.setMatrixAt(k, M4);
    }
    marks.instanceMatrix.needsUpdate = true;
    // breathing: only in the last step; w from the schedule, the pose by linear interpolation between the two nearest baked poses
    const w = tp >= b0 ? wAt(tp - b0) : 0;
    if (w !== lastW) {
      lastW = w;
      const x = w * (K - 1), k0 = Math.min(K - 2, Math.floor(x)), f = x - k0;
      for (let j = 0; j < nB; j++) {
        const o0 = (k0 * nB + j) * 3, o1 = ((k0 + 1) * nB + j) * 3, g = bref[j * 2], idx = bref[j * 2 + 1], d = g === 0 ? dna.entry : g === 1 ? dna.core : dna.exit;
        P1.set(bpos[o0] + (bpos[o1] - bpos[o0]) * f, bpos[o0 + 1] + (bpos[o1 + 1] - bpos[o0 + 1]) * f, bpos[o0 + 2] + (bpos[o1 + 2] - bpos[o0 + 2]) * f);
        M4.compose(P1, Q1, S1.setScalar(d.rad[idx])); d.m.setMatrixAt(idx, M4);
      }
      dna.core.m.instanceMatrix.needsUpdate = true; dna.exit.m.instanceMatrix.needsUpdate = true; dna.entry.m.instanceMatrix.needsUpdate = true;
    }
  }
  update(0);
  return { root, parts, update, setLayer() {}, info: { manifest: pkg.manifest } };
}
