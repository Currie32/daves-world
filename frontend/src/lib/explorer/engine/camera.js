// The camera: the OrbitControls, the poses a place can be viewed from (default, limits, a timeline step's framing), the guide's
// flights, the clip planes, the scale bar's reading, and the approach chip and edge button (levels change only by a button)
// or leaves its place. Shares its state through the engine context `c` (see ../engine.js).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as registry from '../registry.js';
import * as TR from '../transition.js';
import * as LB from '../labels.js';
import * as NAV from '../nav.js';
import { createFreeCam } from './freecam.js';
import { V3, arr } from './util.js';

export function createCamera(c) {
  const { canvas } = c;
  const camera = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  const camera2 = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  // free flying (engine/freecam.js, maths in ../nav.js) is the default; `?nav=orbit` (opts.nav) keeps the OrbitControls and the
  // fixed-anchor triggers exactly as they were
  const free = c.opts.nav !== 'orbit';
  let controls;
  if (free) controls = createFreeCam(c, camera);
  else {
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.zoomToCursor = true;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 1.1;
  }
  const approachState = NAV.createApproach();

  // ---------- poses ----------
  const defaultPose = (p, aspect = c.size.w / c.size.h, fitAspect) => LB.defaultPose(p, aspect, fitAspect);
  // the farthest the camera may go: the place's maxDist, or more on narrow screens where the fitted default is farther
  const effMax = p => LB.effMax(p, c.size.w / c.size.h, c.isSide());
  function applyLimits(p) {
    if (free) {   // a new place: the approach bands start over (arriving by zooming in disarms the way out, and so on)
      approachState.reset(c.arrival || 'jump'); c.arrival = null; lastApproach = null;
      return;   // the place's azimuth and polar limits belong to the guided steps; free flying has soft bounds instead (freecam.js)
    }
    const lim = p.limits || {};
    controls.minDistance = p.camera.minDist ?? 0.5;
    controls.maxDistance = p.parent ? effMax(p) * 1.2 : effMax(p);
    controls.minAzimuthAngle = lim.minAzimuth ?? -Infinity;
    controls.maxAzimuthAngle = lim.maxAzimuth ?? Infinity;
    controls.minPolarAngle = lim.minPolar ?? 0;
    controls.maxPolarAngle = lim.maxPolar ?? Math.PI;
    controls.zoomToCursor = !c.isSide();
  }
  function setCam(pos, target) {
    c.invalidate();
    camera.position.copy(pos); controls.target.copy(target); camera.lookAt(target);
    if (free) controls.reposition(); else controls.update();
  }

  // what the label functions (labels.js) read from the engine
  const labelCtx = { camera, target: controls.target, isFaded: LB.liveFaded };
  function lctx() {
    const inst = c.mainInstance();
    labelCtx.pickables = inst.pickables; labelCtx.parts = inst.parts; labelCtx.partOf = inst.partOf; labelCtx.place = c.place();
    labelCtx.aspect = c.size.w / c.size.h; labelCtx.side = c.isSide(); labelCtx.layer = c.variants()[0][0] === 'h' ? 'healthy' : 'alzheimers';
    return labelCtx;
  }
  const stepPose = step => LB.stepPose(lctx(), step);
  function startFly(pose, dur = 1.1) { c.manual = false; c.fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pose.pos, t1: pose.target, u: 0, dur }; }
  function stepFly(dt) {
    if (!c.fly) return;
    c.fly.u = Math.min(1, c.fly.u + dt / c.fly.dur);
    const e = c.fly.u < .5 ? 4 * c.fly.u ** 3 : 1 - (-2 * c.fly.u + 2) ** 3 / 2;
    camera.position.lerpVectors(c.fly.p0, c.fly.p1, e); controls.target.lerpVectors(c.fly.t0, c.fly.t1, e); camera.lookAt(controls.target);
    c.dirty = true;
    if (c.fly.u >= 1) c.fly = null;
  }
  function guide() {
    if (!c.focus || !c.timeline || c.tr) return;
    if (performance.now() - c.enteredAt < 1500) return;   // show the whole place for a moment first
    const si = c.timeline.state().stepIndex;
    if (si === c.guideStep) return;
    c.guideStep = si;
    const pose = stepPose(c.place().timeline.steps[si]);
    if (pose) startFly(pose);
  }
  // jump the camera to a step's framing with no flight (the baseline shots): the guide then sees the step as already framed
  function instantStep(si) {
    c.guideStep = si; c.fly = null;
    const pose = c.focus && c.timeline && c.place().timeline ? stepPose(c.place().timeline.steps[si]) : null;
    if (pose) { setCam(pose.pos, pose.target); c.manual = false; c.dirty = true; }
  }
  function setCamera(pos, target) { setCam(V3(pos), V3(target)); c.userMoved = true; c.manual = true; c.dirty = true; }
  function fitAspect() { return c.isSide() ? c.size.w / 2 / c.size.h : c.size.w / c.size.h; }

  function updateCameraPlanes(cam, dist) {
    if (free && dist === undefined) {   // no orbit target when flying: near follows the nearest surface
      const b = controls.bounds(), pl = NAV.clipPlanes(controls.info.dNear, cam.position.distanceTo(b.center), b.radius);
      cam.near = pl.near; cam.far = pl.far; cam.updateProjectionMatrix();
      return;
    }
    const d = dist ?? cam.position.distanceTo(controls.target);
    cam.near = Math.max(d * 0.02, 1e-5); cam.far = d * 120 + 60;
    cam.updateProjectionMatrix();
  }
  function setCamPose(cam, pose, aspect) {
    cam.position.copy(pose.pos); cam.lookAt(pose.target);
    cam.aspect = aspect; updateCameraPlanes(cam, pose.pos.distanceTo(pose.target));
    cam.updateMatrixWorld();
  }

  function scaleFor(p, cam, tgt) {
    const target = tgt || controls.target;
    const mpu = TR.metresPerUnit(p);
    const vhM = TR.viewHeight(arr(cam.position), arr(target)) * mpu;
    const s = TR.niceScale(vhM, c.size.h, Math.min(150, c.size.w * 0.3));
    if (!c.scaleInfo || c.scaleInfo.label !== s.label || Math.abs(c.scaleInfo.px - s.px) > 0.5) { c.scaleInfo = { px: s.px, label: s.label }; c.dirty = true; }
  }

  const fwd = new THREE.Vector3();
  function checkTriggers() {
    if (c.tr || c.cooldown > 0 || !c.manual || c.loading) return;
    const p = c.place();
    camera.getWorldDirection(fwd);
    for (const child of registry.children(p.id)) {
      const a = child.anchor;
      const zk = a.zoomK ?? 1;   // a child that is as big as its parent's whole view needs a tighter trigger
      if (TR.shouldZoomIn(arr(camera.position), arr(fwd), a, 6 * zk, 0.45) || TR.shouldZoomIn(arr(camera.position), arr(fwd), a, 2.5 * zk, 1.0)) { c.startIn(child.id); return; }
    }
    if (p.parent && TR.shouldZoomOut(camera.position.distanceTo(controls.target), effMax(p))) c.startOut();
  }

  // ---------- free mode: approaching a child offers the chip; levels change only by a button (replaces checkTriggers) ----------
  // Candidates are today's child anchors, each a one-instance set (Phase 4 adds more instances). Score = apparent size times
  // centrality; the state machine in nav.js holds, arms and disarms (bands with hysteresis).
  let lastApproach = null, ring = null, chip = null, chipFor = null, chipKey = '';
  const origin = new THREE.Vector3(), dirV = new THREE.Vector3(), atV = new THREE.Vector3();
  function candidates() {
    const p = c.place(), out = [];
    camera.getWorldDirection(fwd);
    const wheel = controls.wheeling() && controls.info.wheelRay;
    origin.copy(wheel ? controls.info.wheelRay.origin : camera.position); dirV.copy(wheel ? controls.info.wheelRay.direction : fwd);
    for (const child of registry.children(p.id)) {
      const a = child.anchor, r = a.radius * (a.zoomK ?? 1);   // a child as big as its parent's whole view needs a tighter trigger
      atV.set(a.at[0], a.at[1], a.at[2]);
      const apparent = NAV.apparentSize(camera.position.distanceTo(atV), r);
      out.push({ id: child.id, apparent, score: NAV.scoreOf(apparent, NAV.raySphere(origin, dirV, atV, r)), r, at: [a.at[0], a.at[1], a.at[2]] });
    }
    return out;
  }
  function approach() {
    if (pendingHome && !c.tr && !c.queue.length && c.hold <= 0 && !c.place().parent) { pendingHome = false; resetView(); }
    if (c.tr || c.queue.length) { drawUp(null); return; }
    const p = c.place(), now = performance.now();
    const cands = candidates();
    const res = approachState.update({
      now, cands, canOut: !!p.parent, edge: !!p.parent && NAV.atEdge(camera.position, controls.bounds()),
      manual: c.manual && !c.fly, wait: c.cooldown > 0 || !!c.loading,
    });
    lastApproach = res;
    drawChip(res.chip && !c.fly && c.manual ? cands.find(k => k.id === res.chip) : null, res.chip);
    drawUp(res.edgeUp && !c.tr && !c.queue.length ? p : null);
  }
  // the edge button: while the camera is held at the zoom-out edge, "‹ Up to the <parent>" at the bottom centre of the view, above the play controls
  let upBtn = null, upKey = '';
  function drawUp(p) {
    if (!upBtn && !p) return;
    if (!upBtn) {
      if (!c.overlay) return;
      upBtn = document.createElement('button');
      upBtn.type = 'button'; upBtn.dataset.bx = 'edge-up';
      upBtn.style.cssText = 'position:absolute;left:50%;bottom:62px;transform:translateX(-50%);pointer-events:auto;cursor:pointer;border:1px solid var(--color-border,#e8e2da);background:rgba(255,255,255,0.95);color:var(--color-text,#1a1a1a);font:600 13px/1.2 var(--font-body,sans-serif);padding:7px 14px;border-radius:999px;box-shadow:0 1px 6px rgba(0,0,0,0.15);white-space:nowrap;opacity:0;transition:opacity .15s;';
      upBtn.addEventListener('click', e => { e.stopPropagation(); c.startOut(1, { here: true }); });
      c.overlay.appendChild(upBtn);
    }
    if (!p) { upBtn.style.opacity = 0; upBtn.style.pointerEvents = 'none'; upKey = ''; return; }
    if (upKey !== p.id) {
      const par = registry.get(p.parent), nm = par ? NAV.shortName(par) : 'level above';
      upBtn.textContent = `\u2039 Up to the ${/^[A-Z][a-z]/.test(nm) ? nm.charAt(0).toLowerCase() + nm.slice(1) : nm}`;
      upBtn.setAttribute('aria-label', `Up a level to ${nm}`); upBtn.title = 'Up a level (U)'; upKey = p.id;
    }
    upBtn.style.opacity = 1; upBtn.style.pointerEvents = 'auto';
  }
  function ensureChip() {
    if (ring || !c.overlay) return;
    ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;border:2px solid rgba(192,98,47,0.85);border-radius:50%;box-shadow:0 0 0 1px rgba(255,255,255,0.6),0 0 14px rgba(192,98,47,0.35);opacity:0;transition:opacity .15s;';
    chip = document.createElement('button');
    chip.type = 'button';
    chip.style.cssText = 'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;border:1px solid rgba(192,98,47,0.7);background:rgba(255,255,255,0.95);color:#7a3410;font:600 12px/1.2 var(--font-body,sans-serif);padding:4px 10px;border-radius:999px;box-shadow:0 1px 6px rgba(0,0,0,0.15);white-space:nowrap;opacity:0;transition:opacity .15s;';
    chip.addEventListener('click', e => { e.stopPropagation(); if (chipFor) c.startIn(chipFor, 1, { here: true }); });
    c.overlay.appendChild(ring); c.overlay.appendChild(chip);
  }
  function drawChip(cand, id) {
    ensureChip();
    if (!ring) return;
    if (!cand) { ring.style.opacity = 0; chip.style.opacity = 0; chip.style.pointerEvents = 'none'; chipFor = null; c.approachedId = null; return; }
    chipFor = id; c.approachedId = id;
    const child = registry.get(id), tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const v = atV.set(cand.at[0], cand.at[1], cand.at[2]).clone().project(camera);
    const d = Math.max(camera.position.distanceTo(atV), 1e-12);
    const rpx = Math.min(cand.r / (d * tan) * (c.size.h / 2), c.size.h * 0.8);
    const x = (v.x * 0.5 + 0.5) * c.size.w, y = (-v.y * 0.5 + 0.5) * c.size.h;
    const showRing = v.z < 1 && rpx > 10 && cand.apparent < 1.15;
    ring.style.width = ring.style.height = `${2 * rpx}px`;
    ring.style.transform = `translate(${x - rpx}px, ${y - rpx}px)`;
    ring.style.opacity = showRing ? 1 : 0;
    const key = child.id;
    const nm = NAV.shortName(child);
    if (key !== chipKey) { chip.textContent = `${nm} \u203a`; chip.setAttribute('aria-label', `Zoom into ${nm} (Enter)`); chip.title = 'Zoom in (Enter)'; chipKey = key; }
    const w = chip.offsetWidth || 120, h = chip.offsetHeight || 24;
    // the chip takes the first spot round the ring (below, above, right, left) that keeps clear of the labels and page controls
    const obst = (c.layoutReport ? c.layoutReport() : []).filter(r => r.box && r.kind !== 'ui' ? r.shown !== false : !!r.box).map(r => r.box);
    const clampX = v => Math.min(Math.max(v, 8), c.size.w - w - 8), clampY = v => Math.min(Math.max(v, 8), c.size.h - h - 8);
    const rr = showRing ? rpx + 8 : 0;
    const spots = showRing
      ? [[x - w / 2, y + rr], [x - w / 2, y - rr - h], [x + rr, y - h / 2], [x - rr - w, y - h / 2]]
      : [[x - w / 2, c.size.h - h - 70], [x - w / 2, c.size.h - h - 110], [x - w / 2, 70]];
    let cx = clampX(spots[0][0]), cy = clampY(spots[0][1]);
    for (const [sx, sy] of spots) {
      const bx = clampX(sx), by = clampY(sy);
      if (!obst.some(b => bx < b.x + b.w + 4 && bx + w + 4 > b.x && by < b.y + b.h + 4 && by + h + 4 > b.y)) { cx = bx; cy = by; break; }
    }
    chip.style.transform = `translate(${cx}px, ${cy}px)`;
    chip.style.opacity = 1; chip.style.pointerEvents = 'auto';
  }
  function enterApproached() {
    if (!lastApproach || !lastApproach.chip || c.tr) return false;
    c.startIn(lastApproach.chip, 1, { here: true });
    return true;
  }
  // double-click: zoom into a child under the pointer, else fly to frame the part (or the spot) under it
  function frameAt(cx, cy) {
    const u = controls.pointUnder(cx, cy);
    if (!u) return;
    const inst = c.mainInstance();
    for (const k of candidates()) {
      const rs = NAV.raySphere(u.ray.origin, u.ray.direction, atV.set(k.at[0], k.at[1], k.at[2]), k.r);
      if (rs.hit && k.apparent > 0.25) { c.startIn(k.id, 1, { here: true }); return; }
    }
    let pose = null;
    if (u.hit) {
      const pid = inst.partOf.get(u.hit.object);
      if (pid) pose = LB.stepPose(lctx(), { focusOn: [pid] });
    }
    if (!pose) {
      const np = camera.position.clone().lerp(u.point, 0.55);
      pose = { pos: np, target: u.point.clone() };
    }
    startFly(pose, 0.9);
  }
  let pendingHome = false;
  function resetView() { startFly(defaultPose(c.place(), c.size.w / c.size.h, c.fitAspect()), 0.9); c.manual = false; }
  // Home flies up through the levels as Up does, then frames the root's default view
  function home() { if (c.place().parent) { pendingHome = true; c.goTo(registry.root().id); } else resetView(); }
  const navState = () => ({ mode: free ? 'free' : 'orbit', canUp: !!c.place().parent, isRoot: !c.place().parent });
  const navInfo = () => ({ free, dNear: controls.info ? controls.info.dNear : null, hit: controls.info ? controls.info.hit : null, still: controls.stillMs ? controls.stillMs() : null, approach: lastApproach ? { target: lastApproach.target, chip: lastApproach.chip, held: lastApproach.held } : null, edgeUp: !!(lastApproach && lastApproach.edgeUp), near: camera.near, far: camera.far });

  Object.assign(c, { camera, camera2, controls, defaultPose, effMax, applyLimits, setCam, lctx, stepFly, guide, instantStep, setCamera, fitAspect, updateCameraPlanes, setCamPose, scaleFor, checkTriggers: free ? approach : checkTriggers, resetView, home, frameAt, enterApproached, navState, navInfo, freeNav: free });
}
