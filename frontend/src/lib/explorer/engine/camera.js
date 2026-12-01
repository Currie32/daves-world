// The camera: the OrbitControls, the poses a place can be viewed from (default, limits, a timeline step's framing), the guide's
// flights, the clip planes, the scale bar's reading, and the automatic zoom in and out when the camera nears a child's anchor
// or leaves its place. Shares its state through the engine context `c` (see ../engine.js).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as registry from '../registry.js';
import * as TR from '../transition.js';
import * as LB from '../labels.js';
import { V3, arr } from './util.js';

export function createCamera(c) {
  const { canvas } = c;
  const camera = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  const camera2 = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = true;
  controls.zoomSpeed = 1.1;

  // ---------- poses ----------
  const defaultPose = (p, aspect = c.size.w / c.size.h, fitAspect) => LB.defaultPose(p, aspect, fitAspect);
  // the farthest the camera may go: the place's maxDist, or more on narrow screens where the fitted default is farther
  const effMax = p => LB.effMax(p, c.size.w / c.size.h, c.isSide());
  function applyLimits(p) {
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
    camera.position.copy(pos); controls.target.copy(target); camera.lookAt(target); controls.update();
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
  function setCamera(pos, target) { setCam(V3(pos), V3(target)); c.userMoved = true; c.manual = true; c.dirty = true; }
  function fitAspect() { return c.isSide() ? c.size.w / 2 / c.size.h : c.size.w / c.size.h; }

  function updateCameraPlanes(cam, dist) {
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

  Object.assign(c, { camera, camera2, controls, defaultPose, effMax, applyLimits, setCam, lctx, stepFly, guide, setCamera, fitAspect, updateCameraPlanes, setCamPose, scaleFor, checkTriggers });
}
