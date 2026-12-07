// Moving between levels: flying the parent camera to the child's anchor (or back), then cross-fading through two render targets
// (maths in ../transition.js); multi-level jumps (goTo) and the draw of a transition frame. Shares its state through the engine
// context `c` (see ../engine.js).
import * as THREE from 'three';
import * as registry from '../registry.js';
import * as TR from '../transition.js';
import { V3, arr } from './util.js';

export function createTransitions(c) {
  const { renderer, camera, camera2, controls, tip } = c;
  const savedDir = new Map();    // parent id -> direction we last left it from
  // ---------- cross-fade resources ----------
  const comp = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uA: { value: null }, uB: { value: null }, uMix: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D uA; uniform sampler2D uB; uniform float uMix; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(uA, vUv), texture2D(uB, vUv), uMix); \n#include <colorspace_fragment>\n }',
    depthTest: false, depthWrite: false,
  }));
  comp.frustumCulled = false;
  const compScene = new THREE.Scene(); compScene.add(comp);
  const compCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const makeRT = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });

  // ---------- ensure the cross-fade render targets ----------
  function ensureRT() {
    const pr = renderer.getPixelRatio(), w = Math.max(2, Math.floor(c.size.w * pr)), h = Math.max(2, Math.floor(c.size.h * pr));
    if (!c.rtA || c.rtA.width !== w || c.rtA.height !== h) { c.rtA && c.rtA.dispose(); c.rtB && c.rtB.dispose(); c.rtA = makeRT(w, h); c.rtB = makeRT(w, h); }
  }

  // ---------- transitions ----------
  const clone = pose => ({ pos: pose.pos.clone(), target: pose.target.clone() });
  const lerpPose = (a, b, u) => ({ pos: a.pos.clone().lerp(b.pos, u), target: a.target.clone().lerp(b.target, u) });

  function startIn(childId, speed = 1) {
    if (!c.whenReady(childId, () => startIn(childId, speed))) return;
    const child = registry.get(childId), from = c.mainInstance();
    const anchor = child.anchor;
    const childPose = c.defaultPose(child, c.size.w / c.size.h, c.size.w / c.size.h);
    const cDef = { pos: V3(child.camera.pos), target: V3(child.camera.target) };
    const vh = TR.viewHeight(arr(cDef.pos), arr(cDef.target));
    const s = TR.childScale(anchor, vh);
    const mapped = TR.poseToParent(anchor, s, { pos: arr(cDef.pos), target: arr(cDef.target) });
    savedDir.set(c.current.id, arr(camera.position.clone().sub(V3(anchor.at))));
    c.inheritLook(childId);
    const to = c.getInstance(childId, child.layers ? (c.layer === 'alzheimers' ? 'alzheimers' : 'h') : 'h');
    c.snapArrival(childId);
    if (to.built.arrive) to.built.arrive();   // a place that opens or changes on arrival (e.g. the cut in "Inside a neuron") starts from the parent's picture
    c.tr = {
      kind: 'in', from, to, anchor, s, speed, start: performance.now() / 1000,
      camFrom: clone({ pos: camera.position, target: controls.target }),
      camEnd: { pos: V3(mapped.pos), target: V3(mapped.target) },
      childPose: cDef, childFit: childPose, toId: childId,
    };
    c.warmUp(to);
    controls.enabled = false; c.selectedId = null; c.hoverId = null; tip.style.opacity = 0;
    c.emit(true);
  }
  function startOut(speed = 1) {
    if (!c.whenReady(c.place().parent, () => startOut(speed))) return;
    const cur = c.place(), parent = registry.get(cur.parent);
    const from = c.mainInstance(), to = c.getInstance(parent.id, 'h');
    c.snapArrival(parent.id);
    const anchor = cur.anchor;
    const cDef = { pos: V3(cur.camera.pos), target: V3(cur.camera.target) };
    const s = TR.childScale(anchor, TR.viewHeight(arr(cDef.pos), arr(cDef.target)));
    const childPose = { pos: arr(camera.position), target: arr(controls.target) };
    const mapped = TR.poseToParent(anchor, s, childPose);
    const dir = savedDir.get(parent.id) || [0, 0.25, 1];
    const land = TR.landingPose(anchor, dir, parent.camera.maxDist);
    c.tr = {
      kind: 'out', from, to, anchor, s, speed, start: performance.now() / 1000,
      camFrom: clone({ pos: camera.position, target: controls.target }),
      camMapped: { pos: V3(mapped.pos), target: V3(mapped.target) },
      camEnd: { pos: V3(land.pos), target: V3(land.target) }, toId: parent.id,
    };
    c.warmUp(to);
    controls.enabled = false; c.selectedId = null; c.hoverId = null; tip.style.opacity = 0;
    c.emit(true);
  }
  function finishTransition() {
    const t = c.tr;
    c.tr = null;
    controls.enabled = true;
    const id = t.toId;
    if (t.kind === 'in') {
      c.enter(id);          // the child's default pose (fitted to the screen)
    } else {
      c.enter(id, { pose: { pos: t.camEnd.pos, target: t.camEnd.target } });
    }
    c.cooldown = 1.0;
    // flying out and then down another branch (e.g. membrane -> the whole cell): show the level in between for a moment
    if (t.kind === 'out' && c.queue.length && registry.get(c.queue[0]).parent === c.current.id) { c.hold = 0.8; c.invalidate(3); }
    else nextInQueue();
  }
  function nextInQueue() {
    if (!c.queue.length || c.tr) return;
    const nxt = c.queue.shift();
    const cp = c.place();
    if (nxt === c.current.id) return nextInQueue();
    if (registry.get(nxt).parent === c.current.id) startIn(nxt, 2);
    else if (cp.parent === nxt) startOut(2);
  }

  function goTo(id, o = {}) {
    if (!registry.get(id)) return;
    c.ask++;
    if ((o.instant || !c.current) && !c.whenReady(id, () => goTo(id, o))) return;
    if (o.instant || !c.current) { c.tr = null; controls.enabled = true; c.queue = []; c.enter(id, { paused: o.paused }); return; }
    if (c.tr) { c.queue = [id]; return; }
    c.hold = 0;
    if (id === c.current.id) return;
    const here = registry.path(c.current.id), there = registry.path(id);
    // common ancestor
    let k = 0; while (k < here.length && k < there.length && here[k] === there[k]) k++;
    if (k === 0) return goTo(id, { instant: true });   // no common ancestor (a detached place): jump there
    c.queue = [...here.slice(k - 1, -1).reverse(), ...there.slice(k)];
    nextInQueue();
  }
  function up() { if (c.place().parent) goTo(c.place().parent); }

  function renderTransition(tNow) {
    let e = tNow - c.tr.start;
    // hold just before the new place is first drawn until its shaders are compiled (see warmUp)
    if (!c.tr.to.ready) {
      const holdAt = c.tr.kind === 'in' ? TR.FLY / c.tr.speed - 1e-4 : 0;
      if (e > holdAt) { c.tr.start = tNow - holdAt; e = holdAt; }
      if (c.tr.kind === 'out') { c.drawScene(c.tr.from.scene, camera); return; }   // zooming out starts with the cross-fade: keep showing this place
    }
    const ph = TR.phaseAt(e, c.tr.kind, c.tr.speed);
    if (ph.phase === 'done') return finishTransition();
    const aspect = c.size.w / c.size.h;
    c.updateLabels(false); c.updateStepLabels(false, false);
    if (c.tr.kind === 'in') {
      if (ph.phase === 'fly') {
        const pose = lerpPose(c.tr.camFrom, c.tr.camEnd, TR.easeInOut(ph.u));
        c.setCamPose(camera, pose, aspect); camera.position.copy(pose.pos); controls.target.copy(pose.target);
        c.updateMarkers(c.tr.from, camera);
        c.drawScene(c.tr.from.scene, camera);
      } else {
        ensureRT();
        c.setCamPose(camera, c.tr.camEnd, aspect);
        c.updateMarkers(c.tr.from, camera);
        c.drawScene(c.tr.from.scene, camera, 0, 0, c.size.w, c.size.h, c.rtA);
        const dolly = THREE.MathUtils.lerp(1.18, 1, TR.easeInOut(ph.u));
        const off = c.tr.childPose.pos.clone().sub(c.tr.childPose.target).multiplyScalar(dolly);
        c.setCamPose(camera2, { pos: c.tr.childPose.target.clone().add(off), target: c.tr.childPose.target }, aspect);
        c.drawScene(c.tr.to.scene, camera2, 0, 0, c.size.w, c.size.h, c.rtB);
        composite(TR.smoothstep(ph.u));
      }
      const late = ph.phase === 'fade' && ph.u > 0.5;
      c.scaleFor(late ? c.tr.to.place : c.tr.from.place, late ? camera2 : camera, late ? c.tr.childPose.target : controls.target);
    } else {
      if (ph.phase === 'fade') {
        ensureRT();
        const dolly = THREE.MathUtils.lerp(1, 1.18, TR.easeInOut(ph.u));
        const off = c.tr.camFrom.pos.clone().sub(c.tr.camFrom.target).multiplyScalar(dolly);
        c.setCamPose(camera2, { pos: c.tr.camFrom.target.clone().add(off), target: c.tr.camFrom.target }, aspect);
        c.drawScene(c.tr.from.scene, camera2, 0, 0, c.size.w, c.size.h, c.rtA);
        c.setCamPose(camera, c.tr.camMapped, aspect);
        c.updateMarkers(c.tr.to, camera);
        c.drawScene(c.tr.to.scene, camera, 0, 0, c.size.w, c.size.h, c.rtB);
        composite(TR.smoothstep(ph.u));
        c.scaleFor(ph.u > 0.5 ? c.tr.to.place : c.tr.from.place, ph.u > 0.5 ? camera : camera2, ph.u > 0.5 ? c.tr.camMapped.target : c.tr.camFrom.target);
      } else {
        const pose = lerpPose(c.tr.camMapped, c.tr.camEnd, TR.easeInOut(ph.u));
        c.setCamPose(camera, pose, aspect); controls.target.copy(pose.target);
        c.updateMarkers(c.tr.to, camera);
        c.drawScene(c.tr.to.scene, camera);
        c.scaleFor(c.tr.to.place, camera, controls.target);
      }
    }
  }
  function composite(m) {
    comp.material.uniforms.uA.value = c.rtA.texture;
    comp.material.uniforms.uB.value = c.rtB.texture;
    comp.material.uniforms.uMix.value = m;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, c.size.w, c.size.h);
    renderer.setScissorTest(false);
    renderer.render(compScene, compCam);
  }

  function disposeTransitions() {
    c.rtA && c.rtA.dispose(); c.rtB && c.rtB.dispose();
    comp.geometry.dispose(); comp.material.dispose();
  }

  Object.assign(c, { startIn, startOut, nextInQueue, goTo, up, renderTransition, ensureRT, disposeTransitions });
}
