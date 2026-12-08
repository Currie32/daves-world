// "Inside a mitochondrion" in the browser: builds the three.js objects from the decoded package (levels/mitochondrion/bake.js made the
// buffers) and keeps the animation. build(ctx, pkg, place) has the same shape as every place's build(): it returns
// { root, parts, update, setLayer }. Nothing here generates geometry: it must not import a generator (blobs.js, the kit's shapes),
// tube.js or rng.js (the bundle check in the build looks for them). The only maths is placing instances.
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level,
// so nothing here may change them.
//
// Layers. ctx.layer === 'alzheimers' builds the Alzheimer's version: the same mitochondrion (same outline, same membranes) with fewer and
// disorganised cristae, fewer ATP synthase dimers and respiratory complexes, and a weaker proton tint. It is a separate build, as at the synapse.
//
// Time. update(t) gets the timeline time (picture seconds). The ATP synthase rotors turn once in six picture seconds (the picture is slowed several hundred
// times, said in the text); each releases three ATP per turn. The pink tint of the crista lumen and the intermembrane space grows during the step
// "the respiratory chain pumps protons" and stays: protons are far below a pixel, so the tint stands for them.
import * as THREE from 'three';
import { AMB_SPEED } from '../../timeline.js';
import { phys, grain, MATRIX_GRAIN, OUTER_GRAIN } from '../../kit/materials.js';

const PI2 = Math.PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), UPY = V3(0, 1, 0);
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

// an InstancedMesh with a bounding sphere for picking (no frustum culling: the instances can be anywhere in the scene)
function instanced(geo, mat, count, bounds = 200) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), bounds);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);   // a scale of 0 (labels.js matrixHidden reads it from the matrix column length)
  for (let i = 0; i < m.count; i++) m.setMatrixAt(i, hidden);
  m.userData.hidden = hidden;
  return m;
}

export function build(ctx, pkg) {
  const E = pkg.manifest.extra, C = E.colors, ad = ctx.layer === 'alzheimers', sfx = ad ? ':ad' : '';
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); root.add(obj); return obj; };
  // the parent's cut: everything above the plane z = clip is gone (the parent draws nothing in front of z = 0)
  const cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), E.clip);
  const mat = (color, o = {}) => { const m = phys(color, { r: 0.6, ...o }); m.clippingPlanes = [cut]; return m; };

  const outerColor = new THREE.Color(C.out).multiplyScalar(E.shade), cristaColor = new THREE.Color(C.lumen), protonColor = new THREE.Color(C.proton);
  // ----- the membranes: the outer one seen from outside, and from inside (the intermembrane space), the inner one seen from the matrix -----
  const outerGeo = pkg.geometry('outer');
  // the parent's grain: the same noise at the same place (this scene is the parent's cell frame in units of 10 nm, shifted by the anchor)
  const gOff = E.anchor.at.map(v => v * 100), gOpt = (g) => ({ freq: g.freq / 100, amount: g.amount, offset: gOff });
  const outerMat = grain(mat(outerColor, { r: 0.9, op: E.outerOp, depthWrite: false }), gOpt(OUTER_GRAIN)); outerMat.color.copy(outerColor); outerMat.side = THREE.FrontSide;
  reg('outer', new THREE.Mesh(outerGeo, outerMat));
  const imsMat = grain(mat(outerColor, { r: 0.9, side: THREE.BackSide }), gOpt(OUTER_GRAIN));
  reg('ims', new THREE.Mesh(outerGeo, imsMat));
  reg('inner', new THREE.Mesh(pkg.geometry('inner'), grain(mat(C.matrix, { r: 0.95, side: THREE.BackSide }), gOpt(MATRIX_GRAIN))));   // the same grain as the parent's, in this level's units
  // ----- the cristae: the closed sheets seen from outside, and the lumen seen from inside where the cut opens them -----
  const cristaMat = mat(C.crista, { r: 0.8 });
  reg('cristae', new THREE.Mesh(pkg.geometry('cristae' + sfx), cristaMat));
  reg('necks', new THREE.Mesh(pkg.geometry('necks' + sfx), cristaMat));
  const lumenMat = mat(C.lumen, { r: 0.85, side: THREE.BackSide });
  reg('lumen', new THREE.Mesh(pkg.geometry('lumen' + sfx), lumenMat));
  reg('lumenNecks', new THREE.Mesh(pkg.geometry('lumenNecks' + sfx), lumenMat));

  // ----- the cut line: a thin dark line where the plane meets the membranes (true width 7 nm, never thinner than about 1.4 pixels) -----
  const segs = pkg.array('cut' + sfx), nSeg = segs.length / 4;
  const rimMat = phys(C.rim, { r: 0.6 });
  // each piece of the line is a round rod (a cylinder along x) with a small ball at both ends, so the membrane's cut edge is thin and rounded,
  // not a slab with square ends
  const rodGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true).rotateZ(Math.PI / 2), ballGeo = new THREE.SphereGeometry(0.5, 7, 5);
  rodGeo.deleteAttribute('uv'); ballGeo.deleteAttribute('uv');
  const mkRim = (geo, n) => { const m = new THREE.InstancedMesh(geo, rimMat, Math.max(1, n)); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400); m.userData.noPick = true; return m; };
  const rim = mkRim(rodGeo, nSeg), balls = mkRim(ballGeo, nSeg * 2);
  const ang = new Float32Array(nSeg), len = new Float32Array(nSeg);
  for (let i = 0; i < nSeg; i++) { const dx = segs[i * 4 + 2] - segs[i * 4], dy = segs[i * 4 + 3] - segs[i * 4 + 1]; ang[i] = Math.atan2(dy, dx); len[i] = Math.hypot(dx, dy); }
  let rimW = 0;
  const writeRim = w => {
    for (let i = 0; i < nSeg; i++) {
      Q1.setFromAxisAngle(V3(0, 0, 1), ang[i]);
      M4.compose(P1.set((segs[i * 4] + segs[i * 4 + 2]) / 2, (segs[i * 4 + 1] + segs[i * 4 + 3]) / 2, E.clip), Q1, S1.set(len[i], w, w));
      rim.setMatrixAt(i, M4);
      for (let k = 0; k < 2; k++) { M4.compose(P1.set(segs[i * 4 + k * 2], segs[i * 4 + k * 2 + 1], E.clip), Q2.identity(), S1.set(w, w, w)); balls.setMatrixAt(i * 2 + k, M4); }
    }
    rim.instanceMatrix.needsUpdate = true; balls.instanceMatrix.needsUpdate = true; rimW = w;
  };
  writeRim(0.7);
  root.add(rim, balls);

  // ----- molecules -----
  const place = (m, i, pos, quat, scale = 1) => { P1.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); M4.compose(P1, quat, S1.set(scale, scale, scale)); m.setMatrixAt(i, M4); };
  const quatAt = (arr, i, q = Q1) => q.set(arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2], arr[i * 4 + 3]);
  const placeAll = (name, geoName, color, o = {}) => {
    const pos = pkg.array(name + ':pos' + (o.noSfx ? '' : sfx)), quat = pkg.array(name + ':quat' + (o.noSfx ? '' : sfx)), n = pos.length / 3;
    const m = reg(o.id || geoName, instanced(pkg.geometry(geoName), o.mat || mat(color, { r: 0.55 }), n));
    for (let i = 0; i < n; i++) place(m, i, pos, quatAt(quat, i));
    m.instanceMatrix.needsUpdate = true;
    return { m, pos, quat, n };
  };
  placeAll('porin', 'porin', C.porin, { noSfx: true });
  const synS = placeAll('syn', 'syn:static', C.synthase);
  // the rotors turn: one instance each, set again every frame
  const rotor = reg('syn:rotor', instanced(pkg.geometry('syn:rotor'), mat(C.rotor, { r: 0.5 }), synS.n));
  const phase = pkg.array('syn:phase' + sfx);
  placeAll('sc', 'sc', C.complex, { id: 'sc' });
  placeAll('nuc', 'nucleoid', C.nucleoid, { id: 'nucleoid' });
  placeAll('rib', 'mitoribosome', C.ribo, { id: 'mitoribosome' });
  // ATP: three slots on each of the synthases that make ATP in the picture
  const active = pkg.array('atp:active' + sfx), adir = pkg.array('atp:dir' + sfx), nAct = active.length;
  const atpMat = phys(C.atp, { r: 0.35 }); atpMat.clippingPlanes = [cut];
  const atp = reg('atp', instanced(pkg.geometry('atp'), atpMat, nAct * E.atp.slots));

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
  const HEAD = 1.15;   // the height of the F1 head's middle above the membrane (11.5 nm, in units)
  const ATP_R = 0.8 * 0.1, rate = E.rot;
  let tint = -1, lastW = 0;
  function setTint(k) {
    if (Math.abs(k - tint) < 0.002) return;
    tint = k;
    lumenMat.color.copy(cristaColor).lerp(protonColor, 0.75 * k);
    imsMat.color.copy(outerColor).lerp(protonColor, 0.75 * k);
  }
  const place3 = (m, i, pos, q, s) => { P1.set(pos.x, pos.y, pos.z); M4.compose(P1, q, S1.set(s, s, s)); m.setMatrixAt(i, M4); };
  const ap = V3(), bq = new THREE.Quaternion();
  // what only the tour shows: the proton tint is already half there when the second step starts (it comes up in the last 0.6 s of the first),
  // grows during the second and fades at the end of the loop. (update() still calls this, so a tool that drives update(t) alone sees the same picture.)
  function tourState(step, u, t) {
    const tp = t || 0, T = E.tint;
    setTint((ad ? T.ad : 1) * smooth((tp - T.start) / T.lead) * (T.base + (1 - T.base) * smooth((tp - T.from) / (T.full - T.from))) * (1 - smooth((tp - (E.duration - 1.5)) / 1.5)));
  }
  // explore mode: the protons are held at a steady level, the rotors turn and the synthases keep making ATP
  const STEADY = 0.8;
  function ambient(clock, dt, camera) {
    setTint((ad ? E.tint.ad : 1) * STEADY);
    motors(clock * AMB_SPEED, camera);
  }
  function update(t, dt, state, camera) {
    tourState(null, 0, t);
    motors(t || 0, camera);
  }
  function motors(tp, camera) {
    // the rotors
    for (let i = 0; i < synS.n; i++) {
      Q2.setFromAxisAngle(UPY, phase[i] + rate * tp);
      quatAt(synS.quat, i, bq); bq.multiply(Q2);
      P1.set(synS.pos[i * 3], synS.pos[i * 3 + 1], synS.pos[i * 3 + 2]); M4.compose(P1, bq, S1.set(1, 1, 1)); rotor.setMatrixAt(i, M4);
    }
    rotor.instanceMatrix.needsUpdate = true;
    // ATP: slot k of a synthase is released when its rotor has turned a third of a turn further than slot k - 1
    for (let a = 0; a < nAct; a++) {
      const i = active[a];
      quatAt(synS.quat, i, bq);
      for (let s = 0; s < E.atp.slots; s++) {
        const turn = (phase[i] + rate * tp - s * PI2 / 3) / PI2, f = turn - Math.floor(turn), q = f / 0.4, slot = a * E.atp.slots + s;
        if (f >= 0.4) { atp.setMatrixAt(slot, atp.userData.hidden); continue; }
        const grow = Math.min(1, q * 10) * (1 - smooth((q - 0.75) / 0.25));
        ap.set(adir[a * 3] * (0.4 + 2.6 * q), HEAD + adir[a * 3 + 1] * (0.5 + 2.4 * q) + 0.2, adir[a * 3 + 2] * (0.4 + 2.6 * q)).applyQuaternion(bq);
        ap.x += synS.pos[i * 3]; ap.y += synS.pos[i * 3 + 1]; ap.z += synS.pos[i * 3 + 2];
        place3(atp, slot, ap, Q1.identity(), ATP_R * grow);
      }
    }
    atp.instanceMatrix.needsUpdate = true;
    // the cut line keeps its width on the screen
    if (camera && camera.getWorldDirection) {
      const d = camera.position.distanceTo(V3(0, 0, E.clip)), unitPerPx = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 800;
      const w = Math.max(0.7, 1.4 * unitPerPx);
      if (Math.abs(w / (lastW || rimW) - 1) > 0.05) { writeRim(w); lastW = w; }
    }
  }
  update(0);
  return { root, parts, update, ambient, tourState, setLayer() {}, info: { manifest: pkg.manifest } };
}
