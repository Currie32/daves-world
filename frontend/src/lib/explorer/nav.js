// Pure maths for the free camera (no DOM, no scene): how a drag, a wheel notch or a key moves the camera, how near and far planes
// follow the distance to the nearest surface, the soft bounds, and the state machine that decides when approaching a child
// place changes level (approach bands with hysteresis, holds, cooldown). The event wiring and rays live in engine/freecam.js and
// engine/camera.js; the spec is the "Free camera" section of SPEC.md and plans/PLAN-free-exploration.md (B1 to B3).
//
// Units are the current place's own units, whatever they are (1 cm to 0.1 nm of real size): nothing here has a fixed length.
import * as THREE from 'three';
import { FOV } from './transition.js';

export const NOTCH = 0.15;            // a wheel notch moves 15% of the distance to the point under the cursor
export const WHEEL_PX = 100;          // one mouse-wheel notch is about 100 pixels of deltaY
export const ELEV_MAX = THREE.MathUtils.degToRad(86);   // the view never looks straight up or down (no gimbal flip)

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion();

// ---------- the camera frame ----------
export function forwardOf(pos, target, out = new THREE.Vector3()) { return out.subVectors(target, pos).normalize(); }
// right and up of a camera that looks from pos to target with world up (0,1,0)
export function basisOf(pos, target, right = new THREE.Vector3(), up = new THREE.Vector3()) {
  const f = forwardOf(pos, target, _c);
  right.crossVectors(f, UP);
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0); else right.normalize();
  up.crossVectors(right, f).normalize();
  return { right, up, f };
}
export const pitchOf = (pos, target) => Math.asin(THREE.MathUtils.clamp(forwardOf(pos, target, _a).y, -1, 1));

// ---------- dolly ----------
// Distance multiplier for `notches` wheel notches (positive = in): exponential, so a notch feels the same at 1 cm and at 1 nm.
export const notchFactor = notches => Math.pow(1 - NOTCH, notches);
// wheel deltaY (pixels) to a log-distance change (positive = in). A trackpad pinch arrives as ctrl+wheel with small deltas.
export const wheelToLog = (deltaY, pinch = false) => pinch ? -deltaY * 0.01 : -deltaY / WHEEL_PX * -Math.log(1 - NOTCH);
// Move the camera along the ray to `point` so the distance to it is multiplied by exp(-dlog). Going in never ends closer than
// `stop` (a stop short of the surface); going out is unlimited. The camera does not turn, so the point keeps its screen position.
export function dollyLog(pos, point, dlog, stop = 0) {
  _a.subVectors(pos, point);
  const d = _a.length();
  if (d < 1e-300) return pos.clone();
  let nd = d * Math.exp(-dlog);
  if (dlog > 0) nd = Math.max(nd, Math.min(d, stop));
  return point.clone().addScaledVector(_a, nd / d);
}

// ---------- orbit and pan ----------
// Turn the whole camera (position and target) about `pivot`: yaw about world up, then elevation about the camera's right axis.
// dElev > 0 moves the camera up and looks down. Elevation of the view direction is clamped to +-ELEV_MAX. The pivot keeps its
// place on screen because the camera turns as a rigid body about it and stays level.
export function orbit(pos, target, pivot, dYaw, dElev, maxElev = ELEV_MAX) {
  const p = pos.clone().sub(pivot), t = target.clone().sub(pivot);
  if (dYaw) { _q.setFromAxisAngle(UP, dYaw); p.applyQuaternion(_q); t.applyQuaternion(_q); }
  if (dElev) {
    const f = _b.subVectors(t, p).normalize();
    const cur = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1));
    const next = THREE.MathUtils.clamp(cur - dElev, -maxElev, maxElev);
    const th = next - cur;
    if (th) {
      const right = _a.crossVectors(f, UP);
      if (right.lengthSq() > 1e-12) { right.normalize(); _q.setFromAxisAngle(right, th); p.applyQuaternion(_q); t.applyQuaternion(_q); }
    }
  }
  return { pos: p.add(pivot), target: t.add(pivot) };
}
// Slide the camera in its screen plane so that the point at `depth` in front of it follows the pointer by (dx, dy) pixels.
export function pan(pos, target, dx, dy, depth, viewHeightPx, fovDeg = FOV) {
  const k = 2 * depth * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) / viewHeightPx;
  const { right, up } = basisOf(pos, target);
  const off = right.multiplyScalar(-dx * k).addScaledVector(up, dy * k);
  return { pos: pos.clone().add(off), target: target.clone().add(off) };
}
// Fly: input is { f, r, u } in -1..1 (forward, right, world up). Returns the translation for `dt` seconds at `speed` units a second.
export function flyStep(pos, target, input, speed, dt, out = new THREE.Vector3()) {
  const { right, f } = basisOf(pos, target);
  out.set(0, 0, 0).addScaledVector(f, input.f).addScaledVector(right, input.r).addScaledVector(UP, input.u);
  return out.multiplyScalar(speed * dt);
}
// Fly speed from the distance to the nearest surface: proportional to it (so the same feel at every scale), never zero, never
// faster than the place's bounds allow.
export function flySpeed(dNear, boundsR, shift = false) {
  const v = Math.min(Math.max(dNear * 2, boundsR * 0.003), boundsR * 0.8);
  return shift ? v * 3 : v;
}

// ---------- clip planes ----------
// near follows the nearest surface (there is no orbit target when flying); far reaches the far side of the place's bounds, and never
// more than `MAX_RATIO` times near, so the depth buffer keeps its precision when the camera is very close to something.
export const MAX_RATIO = 3e5;
export function clipPlanes(dNear, distToCentre, boundsR) {
  const near = Math.max(dNear * 0.05, 1e-30);
  let far = distToCentre + boundsR * 1.5 + 60;
  far = Math.min(Math.max(far, near * 10), near * MAX_RATIO);
  return { near, far };
}

// ---------- soft bounds ----------
// How far outside the bounds the camera is: a sphere { center, radius } or a box { min, max } (Vector3). 0 when inside; otherwise the
// vector from the camera to the nearest point inside.
export function overshoot(pos, b, out = new THREE.Vector3()) {
  if (b.min && b.max) { _a.copy(pos).clamp(b.min, b.max); return out.subVectors(_a, pos); }
  _a.subVectors(pos, b.center);
  const d = _a.length();
  if (d <= b.radius) return out.set(0, 0, 0);
  return out.copy(_a).multiplyScalar(-(d - b.radius) / d);
}
// the spring: each second the camera comes back by (1 - exp(-rate)) of its overshoot
export const springBack = (over, dt, rate = 3) => over.clone().multiplyScalar(1 - Math.exp(-rate * dt));
// push out of a solid: `sd` is the signed distance at the camera (negative inside) and `grad` its direction out of the solid; the
// camera is cleared in about 0.3 s
export function pushOut(sd, grad, dt, time = 0.3) {
  if (!(sd < 0)) return new THREE.Vector3();
  const k = 1 - Math.exp(-dt * 3.6 / time);   // clears about 98% in `time`
  return grad.clone().normalize().multiplyScalar(-sd * k * 1.1);
}

// ---------- seeing a child ----------
// Apparent size of a sphere of `radius` at `dist`, as a fraction of the view's height (angular diameter over the field of view).
export function apparentSize(dist, radius, fovDeg = FOV) {
  if (dist <= radius) return 2;
  return 2 * Math.asin(Math.min(1, radius / dist)) / THREE.MathUtils.degToRad(fovDeg);
}
// Does the ray from `origin` along unit `dir` pass through the sphere? Returns { hit, angle (to the sphere's centre), maxAngle }.
export function raySphere(origin, dir, center, radius) {
  _a.subVectors(center, origin);
  const d = _a.length();
  if (d <= radius) return { hit: true, angle: 0, maxAngle: Math.PI / 2 };
  const angle = Math.acos(THREE.MathUtils.clamp(_a.dot(dir) / d, -1, 1)), maxAngle = Math.asin(radius / d);
  return { hit: angle <= maxAngle, angle, maxAngle };
}
// apparent size times centrality (1 on the ray's axis, 0.5 at the edge of the sphere); 0 when the ray misses
export const scoreOf = (apparent, ray) => !ray.hit ? 0 : apparent * (1 - 0.5 * (ray.maxAngle > 0 ? ray.angle / ray.maxAngle : 0));

// ---------- the approach state machine ----------
// Pure and scripted by the tests. The camera module calls update() every frame with what it sees; the answer says which child is
// being approached (for the ring and chip) and whether to change level now.
export const BANDS = {
  show: 0.25,        // a child this big on screen, and on the ray, becomes the approached one
  zoomIn: 0.9,       // zoom in at this apparent size or more, only while moving inward
  rearmIn: 0.6,      // after a zoom in, the same child is armed again only below this
  zoomOutK: 1.6,     // zoom out when the view height passes this many times the place's default view height, moving outward
  rearmOutK: 1.2,    // armed again only under this
  hold: 150,         // ms a child must stay approached before the chip shows or it may be entered
  keyHold: 400,      // ms, when only flying keys are moving the camera
  trend: 200,        // ms window that says whether the camera is moving inward or outward
};
export function createApproach(bands = BANDS) {
  let s;
  const reset = (how = 'jump') => {
    // after a zoom in the way out is disarmed until the camera is back under rearmOutK; every child starts disarmed and is armed by
    // its apparent size in the first frames (so arriving by a zoom out never flips straight back in)
    s = { target: null, since: 0, armedIn: new Map(), armedOut: how !== 'in', outSince: 0, hist: [] };
  };
  reset();
  // input: { now (ms), cands [{ id, apparent, score }], ratio (view height / default view height), canOut, auto, manual, keys, wait (cooldown or a load), outIsZoom }
  function update(i) {
    const B = bands, now = i.now;
    s.hist.push({ t: now, ratio: i.ratio, ap: Object.fromEntries(i.cands.map(c => [c.id, c.apparent])) });
    while (s.hist.length > 2 && s.hist[1].t < now - B.trend - 100) s.hist.shift();
    for (const c of i.cands) if (c.apparent < B.rearmIn) s.armedIn.set(c.id, true);
    if (i.ratio < B.rearmOutK) s.armedOut = true;
    // the approached child: the best score among those on the ray and big enough
    let best = null;
    for (const c of i.cands) if (c.score > 0 && c.apparent >= B.show && (!best || c.score > best.score)) best = c;
    if ((best ? best.id : null) !== s.target) { s.target = best ? best.id : null; s.since = now; }
    const held = s.target ? now - s.since : 0;
    // direction of travel over the last `trend` ms (the oldest sample inside the window)
    // (on a slow machine the previous frame can be older than the window: compare with it then, never with this frame itself)
    const prev = s.hist.slice(0, -1);
    const old = prev.find(h => h.t >= now - B.trend - 60) || prev[prev.length - 1] || s.hist[0];
    const inward = !!best && old.ap[best.id] !== undefined && best.apparent > old.ap[best.id] * 1.01;
    const outward = i.ratio > old.ratio * 1.005;
    if (i.ratio > B.zoomOutK && outward) { if (!s.outSince) s.outSince = now; } else if (i.ratio <= B.zoomOutK) s.outSince = 0;
    let action = null;
    const free = i.auto && i.manual && !i.wait;
    if (free && best && held >= B.hold && best.apparent >= B.zoomIn && s.armedIn.get(best.id) && inward && (!i.keys || held >= B.keyHold)) {
      action = { kind: 'in', id: best.id };
      s.armedIn.set(best.id, false);
    } else if (free && i.canOut && s.armedOut && i.ratio > B.zoomOutK && outward && (!i.keys || (s.outSince && now - s.outSince >= B.keyHold))) {
      action = { kind: 'out' };
      s.armedOut = false;
    }
    return { target: s.target, held, chip: held >= B.hold ? s.target : null, inward, outward, action };
  }
  return { reset, update, state: () => s };
}

// Short names for the approach chip ("Mitochondrion >"); a place may also set `short`. Falls back to the place's name.
export const SHORT_NAMES = { mitochondrion: 'Mitochondrion', nucleus: 'Nucleus', transport: 'Microtubule transport', neuronCell: 'Inside the neuron', chromatin: 'Chromatin', nucleosome: 'Nucleosome', neuron: 'Neuron', synapse: 'Synapse', dendrite: 'Dendrite', membrane: 'Cell membrane', ampa: 'AMPA receptor', actionPotential: 'Action potential' };
export const shortName = p => p.short || SHORT_NAMES[p.id] || p.name;
