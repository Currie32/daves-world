// Label targets and framing, as pure functions: no DOM, no engine state. The engine calls them with a context, and
// the pin tool and the fast label check (labels.test.js) call them in Node with a context they build themselves.
//
// ctx = {
//   camera,            THREE.PerspectiveCamera (position, matrixWorld, fov, near)
//   target,            the orbit target (Vector3)
//   pickables,         every mesh of the place (the raycast set)
//   parts,             Map id -> part                       (stepPose only)
//   place,             the registered place                 (stepPose only)
//   aspect, side,      view width / height, and whether the side-by-side layer is on (stepPose, effMax)
//   isFaded(material), true for a material that is faded away (so it hides nothing); the engine tests the live fade, Node uses fadeFor
//   partOf?,           Map mesh -> part id, only used to name what hides a target in a problem report
// }
import * as THREE from 'three';
import * as TR from './transition.js';

const V3 = a => new THREE.Vector3(a[0], a[1], a[2]);

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3();
const _cv = new THREE.Vector3(), _ndc = new THREE.Vector3(), _dir = new THREE.Vector3(), _lp = new THREE.Vector3();
const _box = new THREE.Box3(), _b2 = new THREE.Box3();
const rayV = new THREE.Raycaster();

export function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
const onPart = (part, obj) => part.objects.some(q => { let x = obj; while (x) { if (x === q) return true; x = x.parent; } return false; });

// ---------- fading (focus mode) ----------
// The materials of a part, in a stable order (cached on the part).
export function partMats(part) {
  if (!part._mats) {
    part._mats = [];
    const seen = new Set();
    for (const o of part.objects) o.traverse(m => { if (m.isMesh && !seen.has(m.material)) { seen.add(m.material); part._mats.push(m.material); } });
  }
  return part._mats;
}
// Focus mode: the parts a step names (highlight and label parts) and the selected one stay solid, the rest fade.
// -> Map material -> true when it stays solid. One rule, used by the engine's applyTints and by fadeFor.
export function keptMaterials(parts, step, focus = true, selectedId = null) {
  const stepIds = new Set();
  if (step) { (step.highlight || []).forEach(i => stepIds.add(i)); (step.labels || []).forEach(L => stepIds.add(L.part)); }
  const keep = new Set(stepIds); if (selectedId) keep.add(selectedId);
  const fading = focus && keep.size > 0;
  const matFocus = new Map();
  for (const [pid, part] of parts) for (const mat of partMats(part)) matFocus.set(mat, (matFocus.get(mat) || false) || !fading || keep.has(pid) || !!part.noFade);
  return matFocus;
}
// How faded a material is: goal 1 (kept) or FADE_OPACITY, eased by the engine; fade state lives in material.userData
// (_op0/_tr0/_dw0 = the material's own opacity/transparent/depthWrite, _f = current factor). One place for the rule, used by
// applyTints (per frame) and snapFade (a place about to be drawn for the first time).
export const FADE_OPACITY = 0.16;
export const fadeGoal = kept => (kept ? 1 : FADE_OPACITY);
// write fade factor f onto a material; returns true when it needed a shader recompile (transparent flipped)
export function setFade(mat, f, init = true) {
  const u = mat.userData;
  if (u._op0 === undefined) { u._op0 = mat.opacity; u._tr0 = mat.transparent; u._dw0 = mat.depthWrite; u._f = 1; }
  if (init) u._f = f;
  const faded = u._f < 0.999;
  const tr = u._tr0 || faded;
  let changed = false;
  if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; changed = true; }
  mat.opacity = u._op0 * u._f;
  mat.depthWrite = faded ? false : u._dw0;
  return changed;
}
// put every material straight at the fade goal of this step (no easing), so a place that arrives in a cross-fade is drawn
// with the picture its first step will show instead of easing down from fully opaque
export function snapFade(parts, step, focus = true, selectedId = null) {
  for (const [mat, kept] of keptMaterials(parts, step, focus, selectedId)) setFade(mat, fadeGoal(kept));
}
// the materials the engine fades to almost nothing while it shows this step
export function fadeFor(place, step, built, focus = true) {
  const parts = new Map(built.parts.map(p => [p.id, p]));
  const faded = new Set();
  for (const [mat, kept] of keptMaterials(parts, step, focus)) if (!kept) faded.add(mat);
  return faded;
}
// the engine's live test: a material that is (nearly) faded, or one that is see-through anyway
export const liveFaded = m => (m.userData && m.userData._f !== undefined && m.userData._f < 0.5) || (m.opacity ?? 1) < 0.25;
export const fadedIn = set => m => set.has(m) || (m.opacity ?? 1) < 0.25;

// ---------- where a part is: visible instances only (hidden ones sit at the origin with scale 0) ----------
// three's Matrix4.decompose() reports a zero-scale matrix as scale (1,1,1), so "hidden" is read from the length of the x column
export const matrixHidden = m => Math.hypot(m.elements[0], m.elements[1], m.elements[2]) < 1e-7;
// how many instances a mesh holds (an InstancedLod mesh draws only its own `count` of them; kit/instancedLod.js keeps the total in userData)
export const instCount = o => o.userData.lodCount ?? o.count;
export function instHidden(o, i) { o.getMatrixAt(i, _m4); return matrixHidden(_m4); }
export function instWorld(o, i, out) {
  o.getMatrixAt(i, _m4);
  if (matrixHidden(_m4)) return false;
  _m4.decompose(out, _q, _sv);
  out.applyMatrix4(o.matrixWorld); return true;
}
export function partBox(part, box) {
  box.makeEmpty();
  for (const o of part.objects) {
    o.updateWorldMatrix(true, true);
    if (o.isInstancedMesh) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere.radius;
      for (let i = 0; i < instCount(o); i++) if (instWorld(o, i, _pv)) { box.expandByPoint(_pv.clone().addScalar(r * _sv.x)); box.expandByPoint(_pv.addScalar(-2 * r * _sv.x)); }
    } else { _b2.setFromObject(o); if (!_b2.isEmpty()) box.union(_b2); }
  }
  return box;
}
// a point on a part to hang a label on: the centre of the visible body of one instance (not its origin,
// which can sit off the shape)
export function anchorPos(a, out) {
  const c = a.o.geometry.boundingSphere.center;
  if (a.i >= 0) {
    a.o.getMatrixAt(a.i, _m4);
    if (matrixHidden(_m4)) return false;
    _m4.decompose(_pv, _q, _sv);
    out.copy(c).applyMatrix4(_m4).applyMatrix4(a.o.matrixWorld); return true;
  }
  if (!a.o.visible) return false;
  out.copy(c).applyMatrix4(a.o.matrixWorld); return true;
}

// ---------- poses ----------
export function defaultPose(p, aspect, fitAspect) {
  const pos = V3(p.camera.pos), target = V3(p.camera.target);
  const off = pos.clone().sub(target), dist = off.length();
  const vh = 2 * dist * Math.tan(TR.FOV * Math.PI / 360);
  const fitW = p.fitWidth || vh * 1.25;
  const need = (fitW / 2) / (Math.tan(TR.FOV * Math.PI / 360) * (fitAspect || aspect));
  const k = Math.max(1, need / dist);
  return { pos: target.clone().add(off.multiplyScalar(k)), target };
}
// the farthest the camera may go: the place's maxDist, or more on narrow screens where the fitted default is farther
export function effMax(p, aspect, side) {
  const pose = defaultPose(p, aspect, aspect / (side ? 2 : 1));
  return Math.max(p.camera.maxDist, pose.pos.distanceTo(pose.target) * 1.3);
}
export const fitAspectOf = ctx => (ctx.side ? ctx.aspect / 2 : ctx.aspect);
// where to look for a step: frame its focusOn (or highlighted) parts, keeping the current viewing direction
export function stepPose(ctx, step) {
  // a step may frame another spot in the Alzheimer's layer (`focusOnAd`): its picture differs
  const ids = (ctx.layer === 'alzheimers' && step.focusOnAd) || step.focusOn || step.highlight || [];
  _box.makeEmpty();
  const _pb = new THREE.Box3();
  for (const id of ids) {
    if (id && typeof id === 'object') { _pb.setFromCenterAndSize(V3(id.at), new THREE.Vector3(1, 1, 1).multiplyScalar(2 * id.r)); _box.union(_pb); continue; }   // a spot: { at: [x, y, z], r }
    const part = ctx.parts.get(id); if (part && !partBox(part, _pb).isEmpty()) _box.union(_pb);
  }
  if (_box.isEmpty()) return null;
  const c = _box.getCenter(new THREE.Vector3()), r = Math.max(_box.getSize(new THREE.Vector3()).length() / 2, 1e-6);
  const lim = ctx.place.camera || {};
  const fov = THREE.MathUtils.degToRad(ctx.camera.fov), aspect = fitAspectOf(ctx);
  const fit = r / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) / 2) * 1.6;
  const d = Math.min(Math.max(fit, (lim.minDist ?? 0) * 1.15), effMax(ctx.place, ctx.aspect, ctx.side) * 0.85);   // never fly far enough to trigger zoom-out
  const dir = step.viewDir ? V3(step.viewDir).normalize() : ctx.camera.position.clone().sub(ctx.target).normalize();   // a step may name the side to look from
  return { pos: c.clone().addScaledVector(dir, d), target: c };
}
// What the orbit controls do to a pose the guide has flown to (distance and angle limits of the place; see the engine's applyLimits).
// Used where there are no controls (Node).
export function clampPose(p, pose, aspect, side) {
  const lim = p.limits || {}, off = pose.pos.clone().sub(pose.target), s = new THREE.Spherical().setFromVector3(off);
  s.theta = Math.max(lim.minAzimuth ?? -Infinity, Math.min(lim.maxAzimuth ?? Infinity, s.theta));
  s.phi = Math.max(lim.minPolar ?? 0, Math.min(lim.maxPolar ?? Math.PI, s.phi));
  s.makeSafe();
  const em = effMax(p, aspect, side);
  s.radius = Math.max(p.camera.minDist ?? 0.5, Math.min(p.parent ? em * 1.2 : em, s.radius));
  return { pos: pose.target.clone().add(new THREE.Vector3().setFromSpherical(s)), target: pose.target.clone() };
}

// ---------- seeing a point ----------
// the first visible (not faded) surface along the ray from the camera through a world point
export function firstHit(ctx, world, skip = null) {
  const { camera } = ctx;
  _dir.copy(world).sub(camera.position); const dist = _dir.length(); _dir.divideScalar(dist);
  rayV.set(camera.position, _dir); rayV.near = camera.near; rayV.far = dist * 1.6;
  const hits = rayV.intersectObjects(ctx.pickables, false);
  for (const h of hits) {
    const m = h.object.material; if (!m || ctx.isFaded(m) || !visibleChain(h.object)) continue;
    const cp = m.clippingPlanes; if (cp && cp.some(pl => pl.distanceToPoint(h.point) < 0)) continue;   // cut away by the cut-away plane: not drawn, so it hides nothing
    if (skip && skip(h)) continue;
    return { h, dist };
  }
  return null;
}
// is this world point on the part, and not hidden behind something else?
export function visibleOn(ctx, part, world, inst) {
  const r = firstHit(ctx, world); if (!r) return false;
  if (!onPart(part, r.h.object)) return false;
  if (inst !== undefined && inst >= 0 && r.h.instanceId !== undefined && r.h.object.isInstancedMesh) return r.h.instanceId === inst || r.h.distance > r.dist * 0.98;
  return true;
}
// the meshes of a part in a fixed order (objects traversed in order): a pin names its mesh by index in this list
export function meshesOf(part) { const out = []; for (const x of part.objects) x.traverse(m => { if (m.isMesh) out.push(m); }); return out; }

// Every good anchor for a label, best first: a copy of the part that is in view and visible. `exclude` holds copies already used by
// another label of the same part in this step, so two labels never ring the same copy. pickAnchor takes the first.
export function* anchorCandidates(ctx, part, L, exclude) {
  const { camera, target } = ctx;
  // a part can hold several meshes (e.g. low and high detail); use one that is actually drawn
  const meshes = []; for (const x of part.objects) x.traverse(m => { if (m.isMesh && visibleChain(m)) meshes.push(m); });
  const o = meshes.find(m => m.isInstancedMesh) || meshes[0];
  if (!o) return;
  o.updateWorldMatrix(true, true);
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const isOn = h => onPart(part, h.object);
  if (!o.isInstancedMesh) {
    // try the centre, then points across the bounding sphere, until one is visible on the part itself
    const c = o.geometry.boundingSphere.center, rr = o.geometry.boundingSphere.radius;
    const tries = [[0, 0, 0], [0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 0.5], [0.35, 0.35, 0], [-0.35, -0.35, 0], [0.35, -0.35, 0], [-0.35, 0.35, 0]];
    for (const [dx, dy, dz] of tries) {
      _cv.set(c.x + dx * rr, c.y + dy * rr, c.z + dz * rr).applyMatrix4(o.matrixWorld);
      _ndc.copy(_cv).project(camera);
      if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.9 || Math.abs(_ndc.y) > 0.9) continue;
      // snap onto the drawn surface under that screen point
      const r = firstHit(ctx, _cv);
      if (r && isOn(r.h)) yield { o, i: -1, local: r.h.point.clone() };
    }
    // a shape whose middle is empty (a ring, a hollow shell): look for a vertex of its surface that is in view and drawn
    const P = o.geometry.attributes.position, stride = Math.max(1, Math.floor(P.count / 900));
    let best = null, bs = Infinity;
    for (let k = 0; k < P.count; k += stride) {
      _cv.fromBufferAttribute(P, k).applyMatrix4(o.matrixWorld);
      _ndc.copy(_cv).project(camera);
      if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.85 || Math.abs(_ndc.y) > 0.8) continue;
      const sc = _ndc.x * _ndc.x + _ndc.y * _ndc.y; if (sc >= bs) continue;
      const r = firstHit(ctx, _cv);
      if (r && isOn(r.h) && Math.abs(r.h.distance - r.dist) < 0.03 * r.dist) { best = r.h.point.clone(); bs = sc; }
    }
    if (best) yield { o, i: -1, local: best };
    return;
  }
  const cands = [];
  for (let i = 0; i < instCount(o); i++) {
    if (exclude && exclude.has(i)) continue;
    if (!anchorPos({ o, i }, _cv)) continue;
    if (part.anchorPenalty && _sv.x < (part.anchorMinScale ?? 0.9)) continue;
    if (part.anchorOk && !part.anchorOk(i, L)) continue;   // the copy must match what the label says (e.g. an open channel)
    _ndc.copy(_cv).project(camera);
    if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.8 || Math.abs(_ndc.y) > 0.75) continue;
    cands.push([_ndc.x * _ndc.x + _ndc.y * _ndc.y + 0.6 * _cv.distanceTo(camera.position) / Math.max(camera.position.distanceTo(target), 1e-6) + (part.anchorPenalty ? part.anchorPenalty(_cv) : 0), i]);
  }
  cands.sort((p, q) => p[0] - q[0]);
  for (const [, i] of cands.slice(0, 24)) {
    anchorPos({ o, i }, _cv);
    if (visibleOn(ctx, part, _cv, i)) { yield { o, i, off: null }; continue; }
    // the copy's centre can be buried (a channel sunk in a membrane): ring a visible bit of the copy's own surface instead,
    // found by casting rays at the copy from the camera, a little to each side of its centre
    camera.updateMatrixWorld();
    const centre = _cv.clone(), rr = Math.max(o.geometry.boundingSphere.radius * _sv.x, 1e-9), E = camera.matrixWorld.elements;
    for (const [dx, dy] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.3, 0.3], [-0.3, -0.3]]) {
      const T = centre.clone().addScaledVector(_dir.set(E[0], E[1], E[2]), dx * rr).addScaledVector(_dir.set(E[4], E[5], E[6]), dy * rr);
      _dir.copy(T).sub(camera.position).normalize(); rayV.set(camera.position, _dir); rayV.near = camera.near; rayV.far = camera.position.distanceTo(T) * 1.6;
      const own = rayV.intersectObject(o, false).find(h => h.instanceId === i);
      if (!own) continue;
      const P = own.point.clone(), r = firstHit(ctx, P);
      if (r && isOn(r.h) && r.h.instanceId === i) { yield { o, i, off: P.sub(centre) }; break; }
    }
  }
}
export function pickAnchor(ctx, part, L, exclude) {
  const n = anchorCandidates(ctx, part, L, exclude).next();
  return n.done ? null : n.value;
}

// the world position of an anchor (false when it is not drawn now). An anchor is one of
//   { o, i, off }   a copy of an instanced part (off: a surface point of the copy, relative to its centre, or null for the centre)
//   { o, i: -1, local }   a world point on a plain mesh found by the search
//   { o, i, pin }   a pin: a point in the mesh's local frame (the instance's local frame when i >= 0), so it moves with the thing it is on
export function anchorWorld(a, out) {
  if (!visibleChain(a.o)) return false;
  if (a.pin) {
    if (a.i >= 0) { a.o.getMatrixAt(a.i, _m4); if (matrixHidden(_m4)) return false; out.set(a.pin[0], a.pin[1], a.pin[2]).applyMatrix4(_m4).applyMatrix4(a.o.matrixWorld); return true; }
    out.set(a.pin[0], a.pin[1], a.pin[2]).applyMatrix4(a.o.matrixWorld); return true;
  }
  if (a.i < 0) { if (a.local) { out.copy(a.local); return true; } return anchorPos(a, out); }
  if (!anchorPos(a, out)) return false;
  if (a.off) out.add(a.off);
  return true;
}
// Is a label's anchor still right? -> null when it is, else why not (a short phrase naming what hides it, where known).
// l = { a, part, L }
export function anchorProblem(ctx, l) {
  const a = l.a; if (!a || !anchorWorld(a, _lp)) return 'not drawn at this moment';
  if (a.i >= 0 && l.part.anchorOk && !l.part.anchorOk(a.i, l.L)) return 'its copy does not match the wording of the label';
  _ndc.copy(_lp).project(ctx.camera);
  if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.9 || Math.abs(_ndc.y) > 0.9) return 'out of view';
  // a point on a surface stays a good target when small moving particles (instanced) drift in front of it for a moment
  const r = firstHit(ctx, _lp, a.i < 0 ? h => { const o = h.object; if (!o.isInstancedMesh || l.part.objects.includes(o)) return false; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.radius / Math.max(h.distance, 1e-9) < 0.012; } : null);
  if (!r) return 'nothing is drawn there';
  if (!onPart(l.part, r.h.object)) return `hidden behind ${ctx.partOf?.get(r.h.object) ?? 'another object'}`;
  if (a.i >= 0 && (a.off === null || a.pin)) return visibleOn(ctx, l.part, _lp, a.i) ? null : 'hidden behind another copy of its own part';
  return a.i < 0 || r.h.instanceId === a.i ? null : 'hidden behind another copy of its own part';
}
export const anchorStillGood = (ctx, l) => anchorProblem(ctx, l) === null;

// ---------- pins ----------
// An anchor found by the search -> a pin: { part, mesh, instance, at } with `at` in the mesh's (or instance's) local frame.
const round = v => Number(v.toPrecision(7));
export function anchorToPin(part, a) {
  const w = new THREE.Vector3();
  if (!anchorWorld(a, w)) return null;
  const mesh = meshesOf(part).indexOf(a.o); if (mesh < 0) return null;
  const M = a.o.matrixWorld.clone();
  if (a.i >= 0) { a.o.getMatrixAt(a.i, _m4); M.multiply(_m4); }
  w.applyMatrix4(M.invert());
  const pin = { part: part.id, mesh, at: [round(w.x), round(w.y), round(w.z)] };
  if (a.i >= 0) pin.instance = a.i;
  return pin;
}
// a stored pin -> an anchor the functions above understand, or null when the mesh or instance does not exist
export function pinAnchor(part, pin) {
  const o = meshesOf(part)[pin.mesh]; if (!o) return null;
  const i = pin.instance ?? -1;
  if (i >= 0 && (!o.isInstancedMesh || i >= instCount(o))) return null;
  return { o, i, pin: pin.at };
}
