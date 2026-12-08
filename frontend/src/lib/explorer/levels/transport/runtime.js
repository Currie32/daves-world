// "Transport on a microtubule" in the browser: builds the three.js objects from the decoded package (levels/transport/bake.js made the
// buffers) and keeps the animation. build(ctx, pkg, place) has the same shape as every place's build(): it returns
// { root, parts, update, setLayer }. Nothing here generates geometry: it must not import a generator (blobs.js, the kit's shapes),
// tube.js or rng.js (the bundle check in the build looks for them). The only maths is placing instances.
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level,
// so nothing here may change them.
//
// Layers. ctx.layer === 'alzheimers' builds the Alzheimer's version: the same microtubule and motors, but tau mostly off the track
// (phosphorylated tau and a paired helical filament instead), and both motors with long pauses. It is a separate build, as at the synapse.
//
// Time. update(t) gets the timeline time (picture seconds). The motors' walks are pure functions of REAL time (models/kinesin.js),
// and the picture runs SLOW (100) times slower: real time = t / SLOW. Positions along the microtubule are in nm while placing, units in the scene.
import * as THREE from 'three';
import { phys } from '../../kit/materials.js';
import { kinesinAt, dyneinAt, SLOW } from '../../models/kinesin.js';
import { AMB_SPEED } from '../../timeline.js';

const U = 0.1;                                  // scene units per nm
const PI2 = Math.PI * 2;
const NPF = 13, RISE = 12 / 13;
const phiOf = k => (PI2 * k) / NPF;
const pfShift = k => RISE * k;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);

const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), COL = new THREE.Color();

// an InstancedMesh whose instances move: no frustum culling (picking uses the sphere), all hidden until placed
function instanced(geo, mat, count, bounds = 40) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), bounds);
  // hidden: a scale of 0 (the label code reads it from the matrix column length, see labels.js matrixHidden)
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < m.count; i++) m.setMatrixAt(i, hidden);
  m.userData.hidden = hidden;
  return m;
}
const hide = (m, i) => m.setMatrixAt(i, m.userData.hidden);
// place instance i at pos (nm, frame coordinates) with a rotation and a scale
function put(m, i, pos, quat, sx = 1, sy = sx, sz = sx) {
  P1.set(pos.x * U, pos.y * U, pos.z * U); S1.set(sx, sy, sz);
  M4.compose(P1, quat, S1); m.setMatrixAt(i, M4);
}
// a rod (a unit with its base at the origin along +y) from a to b, both in nm; `len` is the unit's own length in nm; `w` scales its width
const _d = new THREE.Vector3();
function rod(m, i, a, b, len, w = 1) {
  _d.subVectors(b, a); const l = _d.length();
  if (l < 1e-6) { hide(m, i); return; }
  Q1.setFromUnitVectors(UP, _d.multiplyScalar(1 / l));
  put(m, i, a, Q1, w, l / len, w);
}
// a chain of n rods from a to b
function chain(m, first, n, a, b, len, w) {
  for (let k = 0; k < n; k++) rod(m, first + k, V3().lerpVectors(a, b, k / n), V3().lerpVectors(a, b, (k + 1) / n), len, w);
}
const basisQuat = (ex, ey, ez) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, ey, ez));
const radial = phi => V3(Math.cos(phi), 0, Math.sin(phi));
const tangent = phi => V3(-Math.sin(phi), 0, Math.cos(phi));

export function build(ctx, pkg) {
  const E = pkg.manifest.extra, C = E.colors;
  const ad = ctx.layer === 'alzheimers';
  const root = new THREE.Group();
  const F = new THREE.Group();   // the scene's frame: y along the microtubule (plus end), x towards the kinesin vesicle, z towards the viewer
  F.matrixAutoUpdate = false;
  F.matrix.makeBasis(V3(...E.frame[0]), V3(...E.frame[1]), V3(...E.frame[2]));
  F.matrixWorldNeedsUpdate = true;
  root.add(F);
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); F.add(obj); return obj; };

  const blobMat = (hex, r = 0.5) => { const m = phys(hex, { r }); m.vertexColors = true; return m; };
  const plainMat = (hex, r = 0.5) => phys(hex, { r });
  const mats = {
    mtA: blobMat(C.alpha), mtB: blobMat(C.beta),
    kin: blobMat(C.motor), atp: plainMat(0xffffff, 0.35), ves: plainMat(C.cargo, 0.45), vesD: plainMat(C.cargo, 0.45),
    dyn: blobMat(C.dynein), dynactin: blobMat(C.dynactin), tauB: blobMat(C.tau, 0.55), tauS: plainMat(C.tau, 0.55),
    ptauS: plainMat(C.tau, 0.55), phos: plainMat(C.phos, 0.4), phf: blobMat(C.phf, 0.5), nf: plainMat(C.nf, 0.5),
  };

  // ----- the axon's wall: the inside of the far half, the parent's cut (everything in front of its plane z = 0) applied -----
  const cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), E.wall.clip);
  const wallMat = new THREE.MeshStandardMaterial({ color: E.wall.color, roughness: 0.85, metalness: 0, side: THREE.BackSide, clippingPlanes: [cut] });
  reg('axon:wall', new THREE.Mesh(pkg.geometry('axon:wall'), wallMat));

  // ----- the microtubule: 13 protofilaments of alpha and beta tubulin, from the package's lattice -----
  for (const [key, mat] of [['a', mats.mtA], ['b', mats.mtB]]) {
    const arr = pkg.array(`tub:${key}`), n = arr.length / 5;
    const m = instanced(pkg.geometry(`tub:${key}`), mat, n, 40);
    for (let i = 0; i < n; i++) {
      const phi = arr[i * 5 + 3];
      Q1.setFromRotationMatrix(M4.makeBasis(tangent(phi), radial(phi), UP));
      P1.set(arr[i * 5], arr[i * 5 + 1], arr[i * 5 + 2]); S1.set(1, 1, 1);
      M4.compose(P1, Q1, S1); m.setMatrixAt(i, M4);
      const sh = arr[i * 5 + 4]; m.setColorAt(i, COL.setRGB(sh, sh, sh));
    }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    reg(`tub:${key}`, m);
  }

  // ----- kinesin and its vesicle -----
  const K = E.kin;
  const ccGeo = pkg.geometry('kin:cc');
  const CC_LEN = 5;   // nm: the length of one coiled-coil unit
  const NSTALK = 12;
  const kinHead = reg('kin:head', instanced(pkg.geometry('kin:head'), mats.kin, 2, 40));
  const kinNeck = reg('kin:neck', instanced(ccGeo, mats.kin, 2, 40));
  const kinStalk = reg('kin:stalk', instanced(ccGeo, mats.kin, NSTALK, 40));
  const kinTail = reg('kin:tail', instanced(pkg.geometry('kin:tail'), mats.kin, 1, 40));
  const vesicle = reg('vesicle', new THREE.Mesh(pkg.geometry('vesicle'), mats.ves));
  const atp = reg('atp', instanced(pkg.geometry('atp'), mats.atp, 3, 40));
  for (let i = 0; i < 3; i++) atp.setColorAt(i, COL.set(C.atp));
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // ----- dynein, dynactin and the second vesicle -----
  const D = E.dyn;
  const dynRing = reg('dyn:ring', instanced(pkg.geometry('dyn:ring'), mats.dyn, 2, 40));
  const dynMtbd = reg('dyn:mtbd', instanced(pkg.geometry('dyn:mtbd'), mats.dyn, 2, 40));
  const dynStalk = reg('dyn:stalk', instanced(ccGeo, mats.dyn, 6, 40));
  const dynTail = reg('dyn:tail', instanced(ccGeo, mats.dyn, 10, 40));
  const dynactin = reg('dynactin', new THREE.Mesh(pkg.geometry('dynactin'), mats.dynactin));
  const vesicleD = reg('vesicleD', new THREE.Mesh(pkg.geometry('vesicle'), mats.vesD));
  vesicle.scale.setScalar(K.vesicleRadius * U);
  vesicleD.scale.setScalar(D.vesicleRadius * U);

  // ----- tau: bound strands, and the free parts as chains of beads that wave -----
  const NB = E.tau.beads, NT = E.tau.count;
  const tauIdx = ad ? E.tau.ad : Array.from({ length: NT }, (_, i) => i);
  const tauC = pkg.array('tau:bound'), tauBd = pkg.array('tau:beads');
  const tauBound = reg('tau:bound', instanced(pkg.geometry('tau:bound'), mats.tauB, tauIdx.length, 40));
  const tauBeads = reg('tau:beads', instanced(pkg.geometry('sph'), mats.tauS, tauIdx.length * NB, 40));
  tauIdx.forEach((mi, k) => { P1.set(tauC[mi * 4], tauC[mi * 4 + 1], tauC[mi * 4 + 2]); M4.compose(P1, Q2.identity(), S1.set(1, 1, 1)); tauBound.setMatrixAt(k, M4); });
  tauBound.instanceMatrix.needsUpdate = true;
  const BEAD = 0.7 * U;   // bead radius (units): 0.7 nm
  const wave = (arr, idx, tp, i, amp) => {
    const ph = arr[idx * 5 + 3], w = PI2 / 30;
    const a = arr[idx * 5 + 4] * amp;
    return P1.set(arr[idx * 5] + a * Math.sin(w * (3 + (i % 3)) * tp + ph), arr[idx * 5 + 1] + a * Math.sin(w * 5 * tp + ph * 1.3), arr[idx * 5 + 2] + a * Math.sin(w * (4 + (i % 2)) * tp + ph * 0.7));
  };
  function placeTau(tp) {
    tauIdx.forEach((mi, k) => {
      for (let b = 0; b < NB; b++) {
        wave(tauBd, mi * NB + b, tp, b, 1);
        M4.compose(P1, Q2.identity(), S1.set(BEAD, BEAD, BEAD)); tauBeads.setMatrixAt(k * NB + b, M4);
      }
    });
    tauBeads.instanceMatrix.needsUpdate = true;
  }

  // ----- Alzheimer's layer: phosphorylated tau free in the cytoplasm, and a paired helical filament -----
  let ptauBeads = null, ptauPhos = null, phf = null, pBd = null, pDots = null;
  const PB = E.ptau.beads, NPT = E.ptau.chains;
  if (ad) {
    pBd = pkg.array('ptau:beads'); pDots = pkg.array('ptau:phos');
    ptauBeads = reg('ptau:beads', instanced(pkg.geometry('sph'), mats.ptauS, NPT * PB, 40));
    ptauPhos = reg('ptau:phos', instanced(pkg.geometry('sph'), mats.phos, pDots.length / 4, 40));
    phf = reg('phf', new THREE.Mesh(pkg.geometry('phf'), mats.phf));
    phf.position.set(...E.phf.at);
  }
  const PHOS = 0.28 * U;   // a phosphate group: about 0.5 nm across
  function placePtau(tp) {
    if (!ad) return;
    for (let i = 0; i < NPT * PB; i++) {
      wave(pBd, i, tp, i, 1.0);
      M4.compose(P1, Q2.identity(), S1.set(BEAD, BEAD, BEAD)); ptauBeads.setMatrixAt(i, M4);
    }
    for (let d = 0; d < pDots.length / 4; d++) {
      const bi = pDots[d * 4];
      wave(pBd, bi, tp, bi, 1.0);
      P1.x += pDots[d * 4 + 1]; P1.y += pDots[d * 4 + 2]; P1.z += pDots[d * 4 + 3];
      M4.compose(P1, Q2.identity(), S1.set(PHOS, PHOS, PHOS)); ptauPhos.setMatrixAt(d, M4);
    }
    ptauBeads.instanceMatrix.needsUpdate = true; ptauPhos.instanceMatrix.needsUpdate = true;
    phf.position.set(E.phf.at[0] + 0.015 * Math.sin(tp * 0.7), E.phf.at[1] + 0.02 * Math.sin(tp * 0.4), E.phf.at[2] + 0.015 * Math.cos(tp * 0.5));
  }

  // ----- neurofilaments: the parent's own, as 10 nm rods -----
  const nfData = pkg.array('nf:rods'), nfN = nfData.length / 6;
  const nf = reg('nf', instanced(pkg.geometry('nf:rod'), mats.nf, nfN, 60));
  for (let i = 0; i < nfN; i++) {
    const a = V3(nfData[i * 6] / U, nfData[i * 6 + 1] / U, nfData[i * 6 + 2] / U), b = V3(nfData[i * 6 + 3] / U, nfData[i * 6 + 4] / U, nfData[i * 6 + 5] / U);
    _d.subVectors(b, a); const l = _d.length();
    Q1.setFromUnitVectors(UP, _d.clone().multiplyScalar(1 / l));
    put(nf, i, a, Q1, E.nf.radius * U, l * U * 1.04, E.nf.radius * U);   // the rod geometry is one unit long
  }
  nf.instanceMatrix.needsUpdate = true;

  // ----- parts -----
  const parts = [];
  for (const p of pkg.manifest.parts) {
    if (!ad && E.adOnly.includes(p.id)) continue;
    const part = { id: p.id, name: p.name };
    if (p.body) part.body = p.body;
    part.sources = p.sources; part.text = p.text;
    part.objects = p.objects.map(n => { const o = byName.get(n); if (!o) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${n} that is not built`); return o; });
    if (p.noFade) part.noFade = true;
    parts.push(part);
  }

  // ----- the motors, placed for one time -----
  const kinOpts = ad ? { stall: true, startSite: E.kinOpts.startSite } : E.kinOpts;
  // explore mode: the kinesin never meets the tau patch of the tour (it is not let go), it just keeps walking; both motors loop over the timeline's length
  const kinAmb = ad ? kinOpts : { startSite: E.kinOpts.startSite };
  const dynOpts = ad ? { stall: true, startSite: E.dynOpts.startSite } : E.dynOpts;
  const eX = V3(1, 0, 0), eZ = V3(0, 0, 1);
  const hq = new THREE.Quaternion(), tilt = new THREE.Quaternion();
  const J = V3(), Cv = V3(), A = V3(), Sd = V3(), Ta = V3(), N0 = V3(), N1 = V3();
  const headPos = [V3(), V3()], headUp = [V3(), V3()];

  function placeKinesin(tp, opts = kinOpts) {
    const s = kinesinAt(tp / SLOW, opts);
    const det = s.detached ? s.detached.u : 0;
    // after letting go the whole motor with its vesicle drifts off the microtubule, sideways and a little back
    const dr = V3(det * 30, det * 4, det * 10);
    const jit = V3(Math.sin(tp * 5.1) * 0.5 + Math.sin(tp * 12.7) * 0.25, Math.sin(tp * 4.3 + 1) * 0.5, Math.sin(tp * 6.1 + 2) * 0.5);   // about 0.5 nm of jostling
    for (let h = 0; h < 2; h++) {
      const hd = s.heads[h], other = s.heads[1 - h], front = hd.y > other.y || (hd.y === other.y && h === 1);
      const sw = hd.swing, side = (h === 0 ? 1 : -1) * 3.6 * Math.sin(Math.PI * sw);
      const tl = s.swinging === h ? (-0.25 + 0.5 * sw) + 0.7 * Math.sin(Math.PI * sw) : (front ? 0.22 : -0.22);
      const centre = V3(K.headRadial + 5.5 * hd.lift, hd.y, side).add(dr);
      headPos[h].copy(centre);
      tilt.setFromAxisAngle(eZ, tl);
      hq.copy(basisQuat(eZ, eX, UP)).premultiply(tilt);
      put(kinHead, h, centre, hq);
      headUp[h].set(Math.cos(tl), Math.sin(tl), 0);
    }
    J.set(K.junctionRadial, s.centre, 0).add(dr);
    Cv.set(K.vesicleCentre, s.centre - K.lean, 0).add(dr).add(jit);
    Sd.subVectors(Cv, J); const dist = Sd.length(); Sd.multiplyScalar(1 / dist);
    A.copy(Cv).addScaledVector(Sd, -K.vesicleRadius);
    Ta.copy(A).addScaledVector(Sd, -K.tail);
    // necks: from the top of each head to the junction
    for (let h = 0; h < 2; h++) { N0.copy(headPos[h]).addScaledVector(headUp[h], 2.6); rod(kinNeck, h, N0, J, CC_LEN, 0.8); }
    chain(kinStalk, 0, NSTALK, J, Ta, CC_LEN, 1);
    Q1.setFromUnitVectors(UP, Sd); put(kinTail, 0, Ta, Q1);
    vesicle.position.set(Cv.x * U, Cv.y * U, Cv.z * U);
    for (const m of [kinHead, kinNeck, kinStalk, kinTail]) m.instanceMatrix.needsUpdate = true;
    // ATP: one molecule per step, drifting in, held by the front head, and (as ADP) let go at the next step
    for (let i = 0; i < 3; i++) hide(atp, i);
    // slot 0 is always the newest molecule (so a label can ring one fixed instance), slot 1 the one before it, which is on its way out
    const atps = s.atps.slice().sort((p, q) => q.step - p.step);
    atps.forEach((a, slot) => {
      const h = headPos[a.head], up = headUp[a.head];
      const pocket = V3().copy(h).addScaledVector(up, 1.3).addScaledVector(UP, 1.1);
      const dirs = [hash(a.step * 3 + 1) - 0.5, hash(a.step * 3 + 2) - 0.5, hash(a.step * 3 + 3) - 0.5];
      const away = V3(dirs[0] + 0.6, dirs[1] * 1.2, dirs[2] * 2).normalize();
      let pos = pocket, rad = 0.75;
      if (a.phase === 'approach') { const k = 1 - a.u; pos = V3().copy(pocket).addScaledVector(away, 9 * k * k + 0.6 * Math.sin(tp * 20 + a.step) * k); }
      else if (a.phase === 'leave') { pos = V3().copy(pocket).addScaledVector(away, 1 + 12 * a.u); rad = 0.65; }
      else if (a.phase === 'used') rad = 0.65;
      put(atp, slot, pos, Q2.identity(), rad * U);
      atp.setColorAt(slot, COL.set(a.phase === 'used' || a.phase === 'leave' ? C.adp : C.atp));   // the material is white: the instance colour is ATP's, or the darker ADP's
    });
    atp.instanceMatrix.needsUpdate = true;
    if (atp.instanceColor) atp.instanceColor.needsUpdate = true;
  }

  const rD = radial(phiOf(D.pf));
  const ringQ = new THREE.Quaternion();
  const _a = V3(), _b = V3(), _ring = V3();
  function placeDynein(tp) {
    const s = dyneinAt(tp / SLOW, dynOpts);
    let cAx = 0;
    const tails = [];
    for (let h = 0; h < 2; h++) {
      const hd = s.heads[h], kk = D.pf + hd.side, phi = phiOf(kk), r = radial(phi), t = tangent(phi);
      const ax = hd.y + pfShift(kk); cAx += ax / 2;
      const mtbd = _a.copy(r).multiplyScalar(D.mtbdRadial).addScaledVector(UP, ax);
      const tl = (D.stalkTilt + 20 * hd.lift) * Math.PI / 180;
      const end = _b.copy(mtbd).addScaledVector(r, Math.cos(tl) * D.stalkLen + 6 * hd.lift).addScaledVector(UP, Math.sin(tl) * D.stalkLen);
      const ring = _ring.copy(end).addScaledVector(r, D.ringRadius).addScaledVector(UP, 1.5);
      // the ring's axis (its z) is the tangent: the ring faces the viewer when the protofilament is on the dynein side
      ringQ.copy(basisQuat(UP, r, V3().copy(t).negate()));
      put(dynRing, h, ring, ringQ);
      Q1.copy(Q2.identity()); put(dynMtbd, h, mtbd, Q1);
      chain(dynStalk, h * 3, 3, mtbd, end, CC_LEN, 0.8);
      tails.push({ from: V3().copy(ring).addScaledVector(r, D.ringRadius), h });
    }
    const dyn = V3().copy(rD).multiplyScalar(D.dynactinRadial).addScaledVector(UP, cAx);
    dynactin.position.set(dyn.x * U, dyn.y * U, dyn.z * U);
    const ves = V3().copy(rD).multiplyScalar(D.vesicleCentre).addScaledVector(UP, cAx);
    vesicleD.position.set(ves.x * U, ves.y * U, ves.z * U);
    for (const { from, h } of tails) {
      const to = V3().copy(dyn).addScaledVector(UP, h === 0 ? -8 : 8).addScaledVector(rD, -4);
      chain(dynTail, h * 5, 5, from, to, CC_LEN, 0.9);
    }
    for (const m of [dynRing, dynMtbd, dynStalk, dynTail]) m.instanceMatrix.needsUpdate = true;
  }

  function update(t) {
    const tp = t || 0;
    placeKinesin(tp); placeDynein(tp); placeTau(tp); placePtau(tp);
  }
  const LOOP = 30;   // the timeline's length (picture seconds): the motors start again after this
  // explore mode: the motors on the free-running clock (the walk is in picture time, slowed SLOW times, at the tour's default pace)
  function ambient(clock) {
    const tp = (clock * AMB_SPEED) % LOOP;
    placeKinesin(tp, kinAmb); placeDynein(tp); placeTau(tp); placePtau(tp);
  }
  update(0);
  return { root, parts, update, ambient, setLayer() {}, info: { manifest: pkg.manifest } };
}
