// The free camera controller: drop-in for OrbitControls when `opts.nav` is 'free' (the default; `?nav=orbit` keeps OrbitControls).
// It owns the pointer, wheel, touch and key input and turns it into camera moves with the maths in ../nav.js. It exposes what the
// rest of the engine reads from controls: `target` (a point `focus` in front of the camera, where the centre of the view meets
// a surface), `enabled`, `update()` (returns true when the camera moved), `dispose()` and 'change' events.
// Shares the engine context `c` (see ../engine.js); the approach (level change) logic that uses it is in camera.js.
import * as THREE from 'three';
import * as NAV from '../nav.js';
import * as LB from '../labels.js';

const FLY_KEYS = { KeyW: 'f+', ArrowUp: 'f+', KeyS: 'f-', ArrowDown: 'f-', KeyD: 'r+', ArrowRight: 'r+', KeyA: 'r-', ArrowLeft: 'r-', KeyE: 'u+', PageUp: 'u+', KeyQ: 'u-', PageDown: 'u-' };

export function createFreeCam(c, camera) {
  const { canvas } = c;
  const target = new THREE.Vector3();
  const listeners = new Set();
  const ctl = {
    target, enabled: true, free: true,
    addEventListener(t, fn) { if (t === 'change') listeners.add(fn); },
    removeEventListener(t, fn) { listeners.delete(fn); },
  };
  // ---------- what the camera knows about its surroundings ----------
  const info = {
    dNear: 1,            // distance to the nearest surface (speed and near plane)
    hit: null,           // distance to the surface at the centre of the view, if any
    lastMoveAt: 0,       // performance.now() of the last camera change (labels wait for 300 ms of stillness)
    wheelUntil: 0, wheelRay: null,   // while wheeling, the approach uses the ray under the cursor
    keyAt: 0,            // last time a flying key moved the camera
  };
  let dirty = false, last = performance.now(), probeAt = 0, sigP = null, sigT = null;
  const keys = new Set();
  const vel = new THREE.Vector3();
  let pending = 0, wheelPoint = null, wheelClient = null;   // wheel notches still to apply (log distance), toward wheelPoint
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3();

  const place = () => c.place();
  const focus = () => camera.position.distanceTo(target);
  // the bounds of the current place: a sphere round its default target (nav.bounds can override it with a sphere or a box)
  function bounds() {
    const p = place();
    if (p.nav && p.nav.bounds) {
      const b = p.nav.bounds;
      if (b.min && b.max) return { min: new THREE.Vector3(...b.min), max: new THREE.Vector3(...b.max), center: new THREE.Vector3(...b.min).add(new THREE.Vector3(...b.max)).multiplyScalar(0.5), radius: new THREE.Vector3(...b.min).distanceTo(new THREE.Vector3(...b.max)) / 2 };
      return { center: new THREE.Vector3(...(b.center || p.camera.target)), radius: b.radius };
    }
    return { center: new THREE.Vector3(...p.camera.target), radius: p.parent ? c.effMax(p) * 1.2 : c.effMax(p) };
  }
  // the smallest distance the camera may keep to a surface it is dollying toward (a stop short of it)
  function stopDistance() {
    const p = place(), d0 = defaultDist();
    return Math.min(d0 * 0.02, p.camera.minDist ?? d0 * 0.02);
  }
  let d0Cache = { id: null, aspect: 0, v: 1 };
  function defaultDist() {
    const p = place(), aspect = c.size.w / c.size.h;
    if (d0Cache.id !== p.id || d0Cache.aspect !== aspect) { const pose = c.defaultPose(p, aspect, c.fitAspect()); d0Cache = { id: p.id, aspect, v: pose.pos.distanceTo(pose.target) }; }
    return d0Cache.v;
  }

  // ---------- rays ----------
  function visibleHit(hits) {
    for (const h of hits) {
      const m = h.object;
      if (!LB.visibleChain(m)) continue;
      const planes = m.material && m.material.clippingPlanes;
      if (planes && planes.some(pl => pl.distanceToPoint(h.point) < 0)) continue;
      if (m.material && LB.liveFaded(m.material)) continue;
      return h;
    }
    return null;
  }
  // a ray through a client position (the Layers 'side by side' view shows the left half's healthy scene to the pointer on that half)
  function rayThrough(cx, cy) {
    const r = canvas.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
    const vs = c.variants(); let v = vs[0];
    if (c.isSide() && px >= r.width / 2) v = vs[1];
    const [, vx, vw] = v;
    const lx = (px - vx * r.width) / (vw * r.width);
    if (lx < 0 || lx > 1) return null;
    camera.aspect = (vw * c.size.w) / c.size.h; c.updateCameraPlanes(camera);
    camera.updateMatrixWorld();
    ndc.set(lx * 2 - 1, -(py / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return { ray: raycaster.ray.clone(), v };
  }
  function castFirst(ray) {
    raycaster.ray.copy(ray); raycaster.near = 0; raycaster.far = Infinity;
    const inst = c.getInstance(c.current.id, 'h');
    c.mainInstance().scene.updateMatrixWorld();
    return visibleHit(raycaster.intersectObjects(inst.pickables, false));
  }
  // the world point under a client position: the surface if there is one, else a point at the focus depth along the ray
  function pointUnder(cx, cy) {
    const rt = rayThrough(cx, cy);
    if (!rt) return null;
    const h = castFirst(rt.ray);
    if (h) return { point: h.point.clone(), ray: rt.ray, hit: h, dist: h.distance };
    camera.getWorldDirection(_f);
    const t = focus() / Math.max(0.2, rt.ray.direction.dot(_f));
    return { point: rt.ray.at(t, new THREE.Vector3()), ray: rt.ray, hit: null, dist: t };
  }

  // distance to the nearest surface, and to the one at the centre of the view; a few cached rays, or the place's own `nav.distance`
  function probe(force = false) {
    const now = performance.now();
    if (!force && now - probeAt < 100) return;
    probeAt = now;
    if (!c.current || c.tr) return;
    camera.updateMatrixWorld();
    const p = place();
    if (p.nav && p.nav.distance) {
      const sd = p.nav.distance(camera.position);
      info.dNear = Math.max(Math.abs(sd), 1e-12);
    }
    const inst = c.mainInstance();
    if (!inst) return;
    inst.scene.updateMatrixWorld();
    const vh = THREE.MathUtils.degToRad(camera.fov) / 2, ah = Math.atan(Math.tan(vh) * camera.aspect);
    let best = Infinity, centre = null;
    camera.getWorldDirection(_f);
    const right = new THREE.Vector3().crossVectors(_f, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, _f).normalize();
    for (const [i, [sx, sy]] of [[0, 0], [-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].entries()) {
      _d.copy(_f).addScaledVector(right, Math.tan(ah) * sx).addScaledVector(up, Math.tan(vh) * sy).normalize();
      raycaster.set(camera.position, _d); raycaster.near = 0; raycaster.far = Infinity;
      const h = visibleHit(raycaster.intersectObjects(inst.pickables, false));
      if (h) { best = Math.min(best, h.distance); if (i === 0) centre = h.distance; }
    }
    info.hit = centre;
    if (!(p.nav && p.nav.distance)) {
      if (best < Infinity) info.dNear = best;
      else { const b = bounds(); info.dNear = Math.max(0.5 * camera.position.distanceTo(b.center), stopDistance()); }
    }
    // the target sits on the surface at the centre of the view (so the scale bar and the labels measure what you look at)
    if (centre !== null && !c.fly && !pointerActive()) retarget(centre);
  }
  function retarget(dist) {
    if (Math.abs(dist - focus()) < 1e-4 * dist) return;   // no churn from rounding or from tiny wobbles of the surface
    camera.getWorldDirection(_f);
    target.copy(camera.position).addScaledVector(_f, Math.max(dist, 1e-12));
  }

  // ---------- applying moves ----------
  function sync() { camera.lookAt(target); }
  function moveTo(pos, tgt) { camera.position.copy(pos); target.copy(tgt); sync(); dirty = true; }
  function translate(v) { camera.position.add(v); target.add(v); dirty = true; }

  // ---------- pointer input ----------
  const pointers = new Map();
  let gesture = null;
  const pointerActive = () => pointers.size > 0;
  const H = () => canvas.getBoundingClientRect().height || 1;
  function startGesture(e, fromPinch = false) {
    const ptr = [...pointers.values()];
    if (ptr.length >= 2) {
      const [a, b] = ptr, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const u = pointUnder(mx, my);
      gesture = { kind: 'pinch', mx, my, dist: Math.hypot(a.x - b.x, a.y - b.y), point: u ? u.point : target.clone(), depth: u ? Math.max(1e-12, u.point.clone().sub(camera.position).dot(camera.getWorldDirection(_f))) : focus() };
      return;
    }
    const a = ptr[0]; if (!a) { gesture = null; return; }
    const touch = e && e.pointerType === 'touch';
    const kind = touch ? 'orbit' : a.button === 0 && !a.shift ? 'orbit' : 'pan';
    const u = pointUnder(a.x, a.y);
    const pivot = u ? u.point : target.clone();
    camera.getWorldDirection(_f);
    gesture = { kind, pivot, depth: Math.max(1e-12, pivot.clone().sub(camera.position).dot(_f)) };
    void fromPinch;
  }
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (!ctl.enabled || c.tr) return;
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey });
    pending = 0;
    startGesture(e);
  });
  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p || !gesture || !ctl.enabled || c.tr) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (gesture.kind === 'pinch') {
      const [a, b] = [...pointers.values()];
      if (!b) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      // two fingers: pan with the midpoint, dolly toward the point under it as they spread or close
      const r = NAV.pan(camera.position, target, mx - gesture.mx, my - gesture.my, gesture.depth, H());
      moveTo(r.pos, r.target);
      const np = NAV.dollyLog(camera.position, gesture.point, Math.log(dist / gesture.dist), stopDistance());
      translate(np.sub(camera.position));
      gesture.mx = mx; gesture.my = my; gesture.dist = dist;
      return;
    }
    if (!dx && !dy) return;
    if (gesture.kind === 'orbit') {
      const k = 2 * Math.PI / H();
      const o = NAV.orbit(camera.position, target, gesture.pivot, -dx * k, dy * k);
      moveTo(o.pos, o.target);
    } else {
      const r = NAV.pan(camera.position, target, dx, dy, gesture.depth, H());
      moveTo(r.pos, r.target);
    }
  });
  const endPointer = e => {
    if (!pointers.delete(e.pointerId)) return;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    gesture = null;
    if (pointers.size) startGesture(null);   // one finger left of a pinch: carry on orbiting from where it is
    else probe(true);
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (!ctl.enabled || c.tr) return;
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const dy = Math.max(-300, Math.min(300, e.deltaY * unit));
    const now = performance.now();
    // the point to dolly toward is re-chosen when the burst of notches is over or the pointer moved
    if (!wheelPoint || now > info.wheelUntil || !wheelClient || Math.hypot(e.clientX - wheelClient.x, e.clientY - wheelClient.y) > 4) {
      const u = pointUnder(e.clientX, e.clientY);
      if (!u) return;
      wheelPoint = u.point; wheelClient = { x: e.clientX, y: e.clientY }; info.wheelRay = u.ray;
    }
    info.wheelUntil = now + 350;
    pending += NAV.wheelToLog(dy, e.ctrlKey);
    pending = Math.max(-3, Math.min(3, pending));
  }, { passive: false });

  canvas.addEventListener('dblclick', e => {
    if (!ctl.enabled || c.tr) return;
    c.frameAt(e.clientX, e.clientY);
  });

  // ---------- keys ----------
  const typing = e => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  // in a guided step the left and right arrows step through the timeline (engine.js onKey), so they do not fly
  const guided = () => !!(c.timeline && c.focus);
  function onKeyDown(e) {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !ctl.enabled) return;
    const k = FLY_KEYS[e.code];
    if (k && !(guided() && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))) {
      keys.add(e.code); e.preventDefault(); e.stopImmediatePropagation();
      c.fly = null; c.userMoved = true; c.manual = true; pending = 0;
      return;
    }
    if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract') {
      const inward = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
      camera.getWorldDirection(_f);
      wheelPoint = camera.position.clone().addScaledVector(_f, focus()); wheelClient = null; info.wheelUntil = 0; info.wheelRay = null;
      c.fly = null; c.manual = true; c.userMoved = true;
      pending = Math.max(-3, Math.min(3, pending + NAV.wheelToLog(inward ? -100 : 100)));
      e.preventDefault();
    } else if (e.code === 'Home') { e.preventDefault(); c.resetView(); }
    else if (e.code === 'KeyU' || e.code === 'Backspace') { e.preventDefault(); c.up(); }
    else if (e.code === 'Enter') { if (c.enterApproached && c.enterApproached()) e.preventDefault(); }
  }
  const onKeyUp = e => { keys.delete(e.code); };
  const onBlur = () => keys.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---------- the frame ----------
  function update() {
    const now = performance.now(), dt = Math.max(0, Math.min((now - last) / 1000, 0.1)); last = now;
    if (c.tr || !c.current) return false;
    let moved = dirty; dirty = false;
    const flying = !!c.fly;
    if (!flying && ctl.enabled) {
      // wheel and +/-: the pending notches ease in, toward the point they were aimed at
      if (Math.abs(pending) > 1e-5 && wheelPoint) {
        const take = Math.abs(pending) < 2e-3 ? pending : pending * (1 - Math.exp(-dt * 16));
        pending -= take;
        const np = NAV.dollyLog(camera.position, wheelPoint, take, stopDistance());
        if (np.distanceToSquared(camera.position) > 0) { translate(np.sub(camera.position)); moved = true; }
        else if (take > 0) pending = 0;   // at the stop: the rest of the notches would only be wasted
      }
      // flying keys
      let f = 0, r = 0, u = 0, shift = false;
      for (const code of keys) { const k = FLY_KEYS[code]; if (k[0] === 'f') f += k[1] === '+' ? 1 : -1; else if (k[0] === 'r') r += k[1] === '+' ? 1 : -1; else u += k[1] === '+' ? 1 : -1; }
      shift = keysShift;
      const b = bounds();
      const want = NAV.flyStep(camera.position, target, { f, r, u }, NAV.flySpeed(info.dNear, b.radius, shift), 1, new THREE.Vector3());   // units a second
      vel.lerp(want, 1 - Math.exp(-dt * 8));
      const idle = !(f || r || u);
      if (idle && vel.length() < b.radius * 1e-6) vel.set(0, 0, 0);
      else if (vel.lengthSq() > 0) { translate(vel.clone().multiplyScalar(dt)); moved = true; if (!idle) info.keyAt = now; }
      // soft bounds and solids
      const over = NAV.overshoot(camera.position, b);
      if (over.lengthSq() > 0) { translate(NAV.springBack(over, dt)); moved = true; }
      const p = place();
      if (p.nav && p.nav.distance && c.mainInstance()) {
        const sd = p.nav.distance(camera.position);
        if (sd < 0 && p.nav.pushOut !== false) {
          const e1 = Math.max(info.dNear * 0.1, 1e-9), g = new THREE.Vector3(p.nav.distance(_p.copy(camera.position).add(new THREE.Vector3(e1, 0, 0))) - sd, p.nav.distance(_p.copy(camera.position).add(new THREE.Vector3(0, e1, 0))) - sd, p.nav.distance(_p.copy(camera.position).add(new THREE.Vector3(0, 0, e1))) - sd);
          if (g.lengthSq() > 0) { translate(NAV.pushOut(sd, g, dt)); moved = true; }
        }
      }
    }
    if (moved) sync();
    // keep the camera's own signature to know when it has really changed (guide flights and transitions move it too)
    const fd = Math.max(focus(), 1e-300);
    if (!sigP || sigP.distanceTo(camera.position) > 1e-7 * fd || sigT.distanceTo(target) > 1e-7 * fd) { sigP = camera.position.clone(); sigT = target.clone(); info.lastMoveAt = now; moved = true; }
    // a few rays, while the camera is moving or now and then
    if (moved) probe(); else if (now - probeAt > 1500) probe(true);
    // labels come back 300 ms after the camera stops: ask for one more frame at that moment (the loop is otherwise idle)
    if (moved) stillSent = false;
    else if (!stillSent && now - info.lastMoveAt >= 300) { stillSent = true; moved = true; }
    if (moved) listeners.forEach(fn => fn({ type: 'change' }));
    return moved;
  }
  let keysShift = false, stillSent = true;
  const shiftTrack = e => { keysShift = e.shiftKey; };
  window.addEventListener('keydown', shiftTrack); window.addEventListener('keyup', shiftTrack);

  ctl.update = update;
  ctl.info = info;
  ctl.stillMs = () => performance.now() - info.lastMoveAt;
  ctl.keysDown = () => keys.size > 0 || performance.now() - info.keyAt < 300;
  ctl.wheeling = () => performance.now() < info.wheelUntil;
  ctl.probe = probe;
  ctl.bounds = bounds;
  ctl.stopDistance = stopDistance;
  ctl.defaultDist = defaultDist;
  ctl.pointUnder = pointUnder;
  ctl.castFirst = castFirst;
  ctl.rayThrough = rayThrough;
  // the camera was put somewhere by the engine (entering a place, a guide flight): forget what we measured
  ctl.reposition = () => { info.dNear = Math.max(camera.position.distanceTo(target) * 0.5, 1e-12); info.hit = null; probeAt = 0; pending = 0; vel.set(0, 0, 0); dirty = true; };
  ctl.dispose = () => {
    window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
    window.removeEventListener('keydown', shiftTrack); window.removeEventListener('keyup', shiftTrack);
    listeners.clear();
  };
  return ctl;
}
