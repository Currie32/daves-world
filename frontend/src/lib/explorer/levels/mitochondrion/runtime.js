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
// Level of detail (step 2e2, plans/complete-detail/2e2-mitochondrion-budget.md). The biggest sets have two forms, chosen per instance from the real camera by the
// pixel rule (kit/instancedLod.js InstancedLod, engine/detail.js, kit/lod.js): the ATP synthase heads and rotors and the supercomplexes (the same residues meshed on a
// larger grid cell; the baked low forms are 'syn:static:lo', 'syn:rotor:lo' and 'sc:lo'), and the rods and balls of the cut line (a 4-sided rod and a 20-triangle
// ball instead of the 8-sided rod and the 7 x 5 ball). A low form is allowed only farther from the camera than the distance at which the largest difference from
// the full form is under 1 pixel. That difference was measured when the package was baked (extra.lod[name].featureNm, in nm; bake.js formDeviationNm). For the cut
// line the difference is a fraction of the line's radius (ROD_ERR, BALL_ERR below, checked by the tests), and the line is never thinner than 7 nm (the membrane),
// so its smallest radius, 3.5 nm, sets the distance. Measured (plans/PLAN-complete-detail.md section 5.4, "Measured (step 2e2)"): the default view drew 3.64 M triangles
// with one form each and draws 762 k now (every instance is beyond its switch distance, 139 to 152 units at 820 px); anywhere within about 150 units of the middle all
// molecules are inside their switch distance and 3.27 M are drawn (known discrepancy against the 3 M target, the 5 M hard limit holds). Every instance is drawn once, by one of its two meshes, so the counts of molecules do not change.
//
// Time. update(t) gets the timeline time (picture seconds). The ATP synthase rotors turn once in six picture seconds (the picture is slowed several hundred
// times, said in the text); each releases three ATP per turn. The pink tint of the crista lumen and the intermembrane space grows during the step
// "the respiratory chain pumps protons" and stays: protons are far below a pixel, so the tint stands for them.
import * as THREE from 'three';
import { AMB_SPEED } from '../../timeline.js';
import { phys, grain, MATRIX_GRAIN, OUTER_GRAIN } from '../../kit/materials.js';
import { InstancedLod } from '../../kit/instancedLod.js';
import { detail } from '../../engine/detail.js';

const PI2 = Math.PI * 2;
const U = 0.1;                         // scene units per nm
export const RIM_LOD = { minRadius: 0.35, rod: 0.3, ball: 0.26 };   // the cut line is never thinner than 7 nm (0.7 units); the largest difference of the low rod and the low ball from the full ones, as a fraction of the radius (a test checks it)
const ROD_ERR = RIM_LOD.rod, BALL_ERR = RIM_LOD.ball;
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

let builtN = 0;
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
  // Both forms of each are made here from three.js primitives (not generators). The full forms are the ones the cut line has always had; the ball is only at the
  // end points that are not shared (one ball at each point where two pieces meet, not one per end of each piece: the pieces of a polyline share their ends).
  const roundGeo = g => { g.deleteAttribute('uv'); g.computeBoundingSphere(); return g; };
  const rodGeo = roundGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true).rotateZ(Math.PI / 2)), ballGeo = roundGeo(new THREE.SphereGeometry(0.5, 7, 5));
  const rodLo = roundGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, true).rotateZ(Math.PI / 2)), ballLo = roundGeo(new THREE.SphereGeometry(0.5, 5, 3));
  const mkRim = (geo, n) => { const m = new THREE.InstancedMesh(geo, rimMat, Math.max(1, n)); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400); m.userData.noPick = true; return m; };
  const ang = new Float32Array(nSeg), len = new Float32Array(nSeg), ends = new Map();
  for (let i = 0; i < nSeg; i++) {
    const dx = segs[i * 4 + 2] - segs[i * 4], dy = segs[i * 4 + 3] - segs[i * 4 + 1]; ang[i] = Math.atan2(dy, dx); len[i] = Math.hypot(dx, dy);
    for (let k = 0; k < 2; k++) { const x = segs[i * 4 + k * 2], y = segs[i * 4 + k * 2 + 1], key = Math.round(x * 1000) + ',' + Math.round(y * 1000); if (!ends.has(key)) ends.set(key, [x, y]); }
  }
  const joints = [...ends.values()], nBall = joints.length;
  const rim = mkRim(rodLo, nSeg), balls = mkRim(ballLo, nBall);
  const rimSet = { mesh: rim, flush() { rim.instanceMatrix.needsUpdate = true; } }, ballSet = { mesh: balls, flush() { balls.instanceMatrix.needsUpdate = true; } };
  const rodRadius = new Float32Array(nSeg), ballRadius = new Float32Array(nBall);   // per instance, for the distance to its surface (detail.js `radius`)
  let rimW = 0;
  const writeRim = w => {
    for (let i = 0; i < nSeg; i++) {
      Q1.setFromAxisAngle(V3(0, 0, 1), ang[i]);
      M4.compose(P1.set((segs[i * 4] + segs[i * 4 + 2]) / 2, (segs[i * 4 + 1] + segs[i * 4 + 3]) / 2, E.clip), Q1, S1.set(len[i], w, w));
      rim.setMatrixAt(i, M4); rodRadius[i] = len[i] / 2 + w / 2;
    }
    for (let j = 0; j < nBall; j++) { M4.compose(P1.set(joints[j][0], joints[j][1], E.clip), Q2.identity(), S1.set(w, w, w)); balls.setMatrixAt(j, M4); ballRadius[j] = w / 2; }
    rimSet.flush(); ballSet.flush(); rimW = w;
  };
  writeRim(0.7);
  root.add(rim, balls);
  const lodSets = [];   // every InstancedLod of this build
  const addLod = (set, geos, feature, radius) => { const il = new InstancedLod(set, geos, feature); if (radius) il.radiusOf = radius; il.near.userData.noPick = set.mesh.userData.noPick; lodSets.push(il); return il; };
  addLod(rimSet, { lo: rodLo, hi: rodGeo }, ROD_ERR * RIM_LOD.minRadius, rodRadius);
  addLod(ballSet, { lo: ballLo, hi: ballGeo }, BALL_ERR * RIM_LOD.minRadius, ballRadius);

  // ----- molecules -----
  const place = (m, i, pos, quat, scale = 1) => { P1.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); M4.compose(P1, quat, S1.set(scale, scale, scale)); m.setMatrixAt(i, M4); };
  const quatAt = (arr, i, q = Q1) => q.set(arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2], arr[i * 4 + 3]);
  // lod: the molecule's name in extra.lod. Its mesh is built on the low form; the full form is the second mesh of the InstancedLod (attached after the parts exist)
  const lodGeos = geoName => { const lo = pkg.geometry(geoName + ':lo'), hi = pkg.geometry(geoName); for (const g of [lo, hi]) if (!g.boundingSphere) g.computeBoundingSphere(); return { lo, hi }; };
  const placeAll = (name, geoName, color, o = {}) => {
    const pos = pkg.array(name + ':pos' + (o.noSfx ? '' : sfx)), quat = pkg.array(name + ':quat' + (o.noSfx ? '' : sfx)), n = pos.length / 3;
    const geos = o.lod ? lodGeos(geoName) : null;
    const m = reg(o.id || geoName, instanced(geos ? geos.lo : pkg.geometry(geoName), o.mat || mat(color, { r: 0.55 }), n));
    for (let i = 0; i < n; i++) place(m, i, pos, quatAt(quat, i));
    m.instanceMatrix.needsUpdate = true;
    const set = { mesh: m }; if (geos) addLod(set, geos, E.lod[geoName].featureNm * U);
    return { m, pos, quat, n, set };
  };
  placeAll('porin', 'porin', C.porin, { noSfx: true });
  const synS = placeAll('syn', 'syn:static', C.synthase, { lod: true });
  // the rotors turn: one instance each, set again every frame
  const rotorGeos = lodGeos('syn:rotor'), rotor = reg('syn:rotor', instanced(rotorGeos.lo, mat(C.rotor, { r: 0.5 }), synS.n)), rotorSet = { mesh: rotor };
  addLod(rotorSet, rotorGeos, E.lod['syn:rotor'].featureNm * U);
  const phase = pkg.array('syn:phase' + sfx);
  placeAll('sc', 'sc', C.complex, { id: 'sc', lod: true });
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

  // ----- level of detail: the second mesh of each set goes beside the first (and last in each part that holds it), and every set is a detail group of this scene -----
  for (const il of lodSets) il.attach(parts);
  const groupNames = [];
  const built = { root, parts, update, ambient, tourState, setLayer() {}, info: { manifest: pkg.manifest }, lodGroups: [], dispose() { for (const n of groupNames) detail.unregister(n); } };
  lodSets.forEach((il, k) => {
    const g = il.group(`mitochondrion:${ad ? 'ad' : 'h'}:${++builtN}:${k}`);
    if (il.radiusOf) g.radius = il.radiusOf;
    built.lodGroups.push(g); groupNames.push(g.name); detail.register(g, built);
  });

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
    rotorSet.flush();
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
  return built;
}
