// The explorer engine: plain three.js, knows nothing about React.
// One renderer, one camera, and one scene per place (built lazily, cached, and disposed when
// more than one level away). Moving between levels flies the parent camera to the child's
// anchor, then cross-fades through two render targets (see transition.js for the maths).
//
// This file is the core loop and the public API (`createEngine`, the object it returns, `window.__explorer`). The rest lives in
// engine/, one module per job, all sharing one context object `c` that holds the shared state and the functions they call:
//   engine/camera.js       controls, poses, the guide's flights, clip planes, scale bar, approach triggers
//   engine/instances.js    the scene cache, looks, loading and prefetching packaged levels, shader warm-up
//   engine/transitions.js  startIn, startOut, goTo, the transition frame and the cross-fade
//   engine/overlay.js      markers, step labels, live marks and region labels
//   engine/tour.js         explore mode (the default), the ambient clock, and tours (the guided steps)
//   engine/util.js         V3 and arr
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as registry from './registry.js';
import './places/index.js';
import { Timeline, stateAt } from './timeline.js';
import { baseEmissive } from './kit/materials.js';
import { installFastRaycast } from './kit/raycast.js';
import * as LB from './labels.js';
import { createCamera } from './engine/camera.js';
import { createInstances } from './engine/instances.js';
import { createTransitions } from './engine/transitions.js';
import { createOverlay } from './engine/overlay.js';
import { createTour, hasMotion, ambientT, windowOf, AMBIENT_FPS } from './engine/tour.js';
import { V3, arr } from './engine/util.js';
import { detail } from './engine/detail.js';

installFastRaycast();

const HOVER = new THREE.Color(0xffc690), SELECT = new THREE.Color(0xffffff), STEP = new THREE.Color(0xfff0b8);

export function createEngine(container, opts = {}) {
  // ---------- renderer, camera, controls ----------
  // Browsers cap live WebGL contexts (about 16), and some GPUs refuse 'high-performance' or antialiasing,
  // so fall back to plainer settings before giving up.
  // One renderer (one WebGL context) is kept for the whole page session and reused by every engine:
  // React remounts and hot reloads would otherwise create a new context each time and hit that cap.
  let renderer = window.__bxRenderer;
  if (!renderer || renderer.getContext().isContextLost()) {
    renderer = null;
    for (const o of [{ antialias: true, powerPreference: 'high-performance' }, { antialias: true }, { antialias: false, powerPreference: 'low-power' }]) {
      try { renderer = new THREE.WebGLRenderer(o); break; } catch (e) { if (o.powerPreference === 'low-power') throw e; }
    }
    window.__bxRenderer = renderer;
    // If the GPU resets (driver hiccup, another heavy tab, sleep), ask the browser to give the context
    // back instead of dropping it, and redraw when it returns. Without preventDefault the context is gone.
    renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); window.__bxLost = true; }, false);
    // Release the context the moment the page goes away (reload, navigation, dev-server refresh). Old pages'
    // contexts otherwise linger until garbage collection, and rapid reloads pile up past the browser's cap.
    window.addEventListener('pagehide', () => { try { renderer.forceContextLoss(); } catch { /* already gone */ } window.__bxRenderer = null; }, { once: true });
    renderer.domElement.addEventListener('webglcontextrestored', () => { window.__bxLost = false; window.__explorer?.resize?.(); }, false);
  }
  // auto quality: the render resolution drops when frames are slow and climbs back when there is headroom
  const PR_MAX = Math.min(window.devicePixelRatio || 1, 2), PR_MIN = Math.min(0.75, PR_MAX);
  let pr = PR_MAX;
  renderer.setPixelRatio(pr);
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;';
  canvas.tabIndex = 0;
  container.appendChild(canvas);

  // ---------- the shared context ----------
  // Everything the modules in engine/ share lives on `c`: the renderer and canvas, the state that more than one module reads or
  // writes (the current place, the transition in progress, the camera flight, ...), and every function another module calls.
  // Each module adds its own functions to it in create...(c).
  const c = {
    container, opts, renderer, canvas,
    size: { w: 1, h: 1 },
    current: null,                 // { id, place }
    layer: opts.layer || 'healthy',   // 'healthy' | 'alzheimers' | 'side'
    focus: opts.focus ?? true,        // fade everything except the current step's parts (and the selection)
    timeline: null,
    selectedId: null, hoverId: null,
    tr: null,                      // transition in progress
    queue: [],                     // ids still to visit for a multi-level jump
    hold: 0,                       // seconds to wait at a level between flying out and flying in
    cooldown: 0,
    dirty: true,
    scaleInfo: { px: 80, label: '' },
    userMoved: false,
    fly: null, guideStep: -1, enteredAt: 0,
    manual: false,                 // the chip and edge button only follow the user's own zooming, never the guide's flights
    cache: new Map(),              // `${id}|${variant}` -> instance (engine/instances.js)
    lookById: new Map(),           // the chosen look (e.g. 'stained') of the places that offer looks
    lookChosen: new Set(),         // places whose look the reader picked (a look taken over from the parent does not count)
    loading: null,                 // id of the packaged level being fetched for a move, or null
    ask: 0,                        // counts goTo calls: a move that waited for a load is dropped if the reader asked for something else meanwhile
    disposed: false,
    rtA: null, rtB: null,          // the cross-fade render targets (engine/transitions.js)
  };
  createCamera(c);
  const { camera, controls } = c;
  createOverlay(c);
  const { overlay, tip } = c;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const bgTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
    const g = cv.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#f4f1ec'); grd.addColorStop(1, '#d8d2c8');
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,214,150,1)'); grd.addColorStop(0.18, 'rgba(255,170,90,0.85)'); grd.addColorStop(0.5, 'rgba(240,130,60,0.28)'); grd.addColorStop(1, 'rgba(240,130,60,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  Object.assign(c, { bgTex, envTex, glowTex });
  createInstances(c);
  createTransitions(c);
  createTour(c);

  // ---------- state only the core uses ----------
  let stopAtSteps = opts.stopAtSteps ?? true;   // pause after each step (guided reading)
  // render on demand: draw only while something changes (camera, timeline, flight, transition, fades)
  let want = 2;
  const invalidate = (n = 2) => { want = Math.max(want, n); };
  let lastEmit = 0;
  const listeners = new Set();
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const place = () => registry.get(c.current.id);
  const isSide = () => c.layer === 'side' && !!place().layers;
  const variants = (p = place()) => {
    if (!p.layers) return [['h', 0, 1]];
    if (c.layer === 'side') return [['h', 0, 0.5], ['alzheimers', 0.5, 0.5]];
    return [[c.layer === 'alzheimers' ? 'alzheimers' : 'h', 0, 1]];
  };
  const mainInstance = () => c.getInstance(c.current.id, variants()[0][0]);

  function partInfo(id) {
    const inst = mainInstance();
    const p = inst.parts.get(id);
    return p ? { id: p.id, name: p.name, text: p.text, body: p.body || null, sources: p.sources || [] } : null;
  }

  // optional live panels a place can ask the page to draw (see components/explorer/TracePanel.jsx).
  // A panel is { kind, id, ... static description ..., cursorAt(timelineT) -> number }.
  const panelList = () => { const b = mainInstance().built.panel; return !b ? [] : Array.isArray(b) ? b : [b]; };
  const panelDescs = () => panelList().map(({ cursorAt, ...rest }) => rest);   // eslint-disable-line no-unused-vars

  function snapshot() {
    const p = place();
    const tls = c.timeline ? c.timeline.state() : null;
    return {
      placeId: p.id,
      path: registry.path(p.id).map(id => ({ id, name: registry.get(id).name })),
      place: { id: p.id, name: p.name, text: p.text || '', body: p.body || null, span: p.span, sources: p.sources || [], what: p.what || null, legend: p.legend || null, link: p.link || null },
      children: registry.children(p.id).map(ch => ({ id: ch.id, name: ch.name })),
      layer: c.layer, hasLayers: !!p.layers, focus: c.focus, stopAtSteps,
      mode: c.touring() ? 'tour' : 'explore', paused: c.paused, tourStops: c.stops(),   // tourStops: how many stops the place's tour has (0: no tour)
      looks: p.looks ? p.looks.map(l => ({ id: l.id, label: l.label, note: l.note || null, sources: l.sources || [] })) : null, look: p.looks ? (c.lookById.get(p.id) || p.looks[0].id) : null,
      // a place can limit its looks to some steps (place.looksSteps), e.g. a stain only changes the cut face, not the whole organ
      looksHere: !!p.looks && (!p.looksSteps || !tls || !c.touring() || p.looksSteps.includes(p.timeline.steps[tls.stepIndex].id)),
      selected: c.selectedId ? partInfo(c.selectedId) : null,
      timeline: c.timeline ? {
        t: c.timeline.t, duration: c.timeline.duration, playing: c.timeline.playing, speed: c.timeline.speed,
        stepIndex: tls.stepIndex, u: tls.u,
        title: p.timeline.title || null,
        steps: p.timeline.steps.map(s => ({ id: s.id, title: s.title, text: s.text, ad: s.ad || null, goTo: s.goTo || null, goToLabel: s.goToLabel || null, sources: s.sources || [], t0: s.t0, t1: s.t1, prev: s.prev || null, next: s.next || null, models: s.models || [], status: s.status || null, sourceIds: s.sourceIds || [] })),
      } : null,
      panels: panelDescs(),
      scale: c.scaleInfo, nav: c.navState(),
      transitioning: !!c.tr,
      loading: c.loading, loadingName: c.loading ? registry.get(c.loading).name : null,   // a packaged level is being fetched for a move
    };
  }
  function emit(force) {
    if (force) invalidate(3);
    const now = performance.now();
    if (!force && now - lastEmit < 70) return;
    lastEmit = now; c.dirty = false;
    const s = snapshot();
    listeners.forEach(cb => cb(s));
  }

  // enter a place immediately
  function enter(id, o = {}) {
    c.current = { id, place: registry.get(id) };
    const p = place();
    c.selectedId = null; c.hoverId = null; tip.style.opacity = 0;
    c.resetMode();   // every place opens in explore mode; a tour starts when asked (startTour)
    c.inheritLook(id);
    variants().forEach(([v]) => c.getInstance(id, v));
    c.timeline = p.timeline ? new Timeline(p.timeline) : null;
    if (c.timeline) { c.timeline.setSpeed(0.5); c.timeline.stopAtSteps = stopAtSteps; }   // 1× is fast for a first look
    c.fly = null; c.guideStep = -1; c.enteredAt = performance.now();
    if (c.timeline && (reduced || o.paused)) c.timeline.pause();
    c.applyLimits(p);
    const pose = o.pose || c.defaultPose(p, c.size.w / c.size.h, c.fitAspect());
    c.setCam(pose.pos, pose.target);
    c.userMoved = false;
    c.prune();
    emit(true);
    c.prefetch();
  }

  // ---------- picking ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const visibleChain = LB.visibleChain;
  function pickAt(clientX, clientY) {
    if (c.tr) return null;
    const r = canvas.getBoundingClientRect();
    const px = clientX - r.left, py = clientY - r.top;
    let vsel = variants()[0];
    if (isSide()) vsel = px < r.width / 2 ? variants()[0] : variants()[1];
    const [vname, vx, vw] = vsel;
    const lx = (px - vx * r.width) / (vw * r.width);
    if (lx < 0 || lx > 1) return null;
    ndc.set(lx * 2 - 1, -(py / r.height) * 2 + 1);
    c.updateCameraPlanes(camera);
    camera.aspect = (vw * c.size.w) / c.size.h; camera.updateProjectionMatrix();
    raycaster.setFromCamera(ndc, camera);
    const inst = c.getInstance(c.current.id, vname);
    const hits = raycaster.intersectObjects(inst.pickables, false);
    for (const h of hits) {
      const m = h.object;
      if (!visibleChain(m)) continue;
      const planes = m.material && m.material.clippingPlanes;
      if (planes && planes.some(pl => pl.distanceToPoint(h.point) < 0)) continue;
      return { id: inst.partOf.get(m), variant: vname, px, py };
    }
    return null;
  }

  let pdown = null;
  canvas.addEventListener('pointerdown', e => { pdown = { x: e.clientX, y: e.clientY, t: performance.now() }; c.userMoved = true; c.fly = null; c.manual = true; });
  canvas.addEventListener('wheel', () => { c.fly = null; c.userMoved = true; c.manual = true; }, { passive: true });
  canvas.addEventListener('pointerup', e => {
    if (!pdown || c.tr) return;
    const moved = Math.hypot(e.clientX - pdown.x, e.clientY - pdown.y), dt = performance.now() - pdown.t;
    pdown = null;
    if (moved > 6 || dt > 600) return;
    const hit = pickAt(e.clientX, e.clientY);
    select(hit ? hit.id : null);
  });
  let moveEv = null;
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; moveEv = e; });
  canvas.addEventListener('pointerleave', () => { moveEv = null; setHover(null); });
  function processHover() {
    if (!moveEv || c.tr || (pdown && controls.enabled && (Math.abs(moveEv.clientX - pdown.x) > 3 || Math.abs(moveEv.clientY - pdown.y) > 3))) { return; }
    const e = moveEv; moveEv = null;
    const hit = pickAt(e.clientX, e.clientY);
    setHover(hit ? hit.id : null);
    if (hit) {
      const p = mainInstance().parts.get(hit.id);
      tip.textContent = p.name;
      tip.style.transform = `translate(${Math.min(hit.px + 14, c.size.w - 150)}px, ${Math.max(hit.py - 30, 4)}px)`;
      tip.style.opacity = 1;
    } else tip.style.opacity = 0;
  }
  function setHover(id) {
    if (id === c.hoverId) return;
    c.hoverId = id;
    canvas.style.cursor = id ? 'pointer' : '';
    if (!id) tip.style.opacity = 0;
  }
  function select(id) {
    c.selectedId = id && mainInstance().parts.has(id) ? id : null;
    emit(true);
  }

  // ---------- tints (hover, selection, step highlight) ----------
  function applyTints(inst, t) {
    const step = c.touring() && inst.place.timeline ? stateAt(inst.place.timeline, c.timeline.t).step : null;   // explore mode: no step, so no focus fade for a step
    const stepIds = new Set();
    if (step) { (step.highlight || []).forEach(i => stepIds.add(i)); (step.labels || []).forEach(L => stepIds.add(L.part)); }
    const pulse = c.timeline && c.timeline.playing ? 0.2 + 0.1 * Math.sin(t * 5) : 0.25;
    // focus: parts in the current step (plus the selected one) stay solid; the rest fade so they don't hide them (the rule is shared with the label tools: labels.js)
    const matFocus = LB.keptMaterials(inst.parts, step, c.focus, c.selectedId);
    for (const [mat, kept] of matFocus) {
      const u = mat.userData;
      if (u._op0 === undefined) LB.setFade(mat, 1);
      const goal = LB.fadeGoal(kept);
      u._f = c.snapFades ? goal : u._f + (goal - u._f) * 0.15;
      if (Math.abs(u._f - goal) < 0.005) u._f = goal; else fadesMoving = true;
      LB.setFade(mat, u._f, false);
    }
    for (const [pid, part] of inst.parts) {
      let k = 0, col = STEP;
      if (stepIds.has(pid)) { k = pulse; col = STEP; }
      if (pid === c.selectedId) { k = Math.max(k, 0.32); col = SELECT; }
      if (pid === c.hoverId) { k = Math.max(k, 0.5); col = HOVER; }
      for (const mat of LB.partMats(part)) {
        if (!mat.emissive) continue;
        const b = baseEmissive(mat);
        if (k <= 0 && !mat.userData._tinted && !mat.userData._bkLive) { continue; }
        mat.emissive.copy(b.em).lerp(col, k);
        mat.emissiveIntensity = b.ei + (0.9 - b.ei) * k * (k > 0 ? 1 : 0);
        mat.userData._tinted = k > 0;
        mat.userData._bkLive = true;
      }
    }
  }

  function drawScene(scene, cam, x = 0, y = 0, w = c.size.w, h = c.size.h, target = null) {
    const b = scene.userData.built; if (b && b.view) b.view(cam);   // camera-dependent state (level of detail, minimum line width)
    detail.view(cam, { fov: cam.fov, viewPx: target ? target.height : h * pr, owner: b });   // the pixel-rule level of detail of the groups a level registered (engine/detail.js; none yet)
    renderer.setRenderTarget(target);
    if (!target) { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); }
    renderer.render(scene, cam);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
  }

  Object.assign(c, { invalidate, emit, place, isSide, variants, mainInstance, enter, select, drawScene });

  function renderFrame(now) {
    const t = now / 1000;
    if (c.tr) return c.renderTransition(t);
    const vs = variants();
    const aspect = c.size.w * vs[0][2] / c.size.h;
    camera.aspect = aspect; c.updateCameraPlanes(camera);
    renderer.setClearColor(0xe8e4dc, 1);
    for (const [v, vx, vw] of vs) {
      const inst = c.getInstance(c.current.id, v);
      c.updateMarkers(inst, camera);
      drawScene(inst.scene, camera, Math.round(vx * c.size.w), 0, Math.round(vw * c.size.w), c.size.h);
    }
    c.updateLabels(!(c.focus && c.touring()));   // while a step is guided its labels own the scene; the caption carries the "Zoom in" link
    c.updateStepLabels(c.focus || !c.touring(), true);
  }

  // ---------- main loop ----------
  let raf = 0, last = performance.now(), lastCd = last, running = true;
  controls.addEventListener('change', () => invalidate());
  canvas.addEventListener('pointermove', () => invalidate(), { passive: true });
  canvas.addEventListener('pointerdown', () => invalidate(), { passive: true });
  canvas.addEventListener('wheel', () => invalidate(), { passive: true });
  // frame timing for auto quality (only counts back-to-back frames). Every change re-creates the drawing buffers, which
  // itself costs a frame or more, so the resolution moves between a few fixed levels, only after two slow (or fast)
  // seconds in a row, never during a zoom or camera flight, and not again for three seconds after a change.
  let qFrames = 0, qTime = 0, qLast = 0, qVote = 0, qHoldUntil = 0, fadesMoving = false;
  const PR_LEVELS = [...new Set([0.75, 1, 1.25, 1.5, 2].map(v => Math.min(Math.max(v, PR_MIN), PR_MAX)).concat(PR_MAX))].sort((a, b) => a - b);
  function tuneQuality(now) {
    if (c.tr || c.fly || now < qHoldUntil) { qFrames = 0; qTime = 0; qLast = 0; qVote = 0; return; }
    if (qLast && now - qLast < 100) { qFrames++; qTime += now - qLast; }
    qLast = now;
    if (qTime < 1000) return;
    const fps = qFrames * 1000 / qTime; qFrames = 0; qTime = 0;
    lastFps = fps;
    const vote = fps < 40 ? -1 : fps > 56 ? 1 : 0;
    qVote = vote && Math.sign(qVote) === vote ? qVote + vote : vote;
    if (Math.abs(qVote) < 2) return;
    const i = PR_LEVELS.findIndex(v => v >= pr - 1e-6), next = PR_LEVELS[Math.min(Math.max(i + Math.sign(qVote), 0), PR_LEVELS.length - 1)];
    qVote = 0;
    if (Math.abs(next - pr) < 0.01) return;
    pr = next; renderer.setPixelRatio(pr); renderer.setSize(c.size.w, c.size.h, false);
    qHoldUntil = now + 3000;
  }
  let lastFps = 0, activeWhy = '', busyMs = 0, busyFrames = 0, lastRendered = 0, framesDrawn = 0, framesAt = performance.now(), drawFps = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running) { last = now; return; }
    const dtRaw = Math.max(0, Math.min((now - lastCd) / 1000, 0.1)); lastCd = now;
    c.cooldown = Math.max(0, c.cooldown - dtRaw);
    if (c.hold > 0) { c.hold -= dtRaw; if (c.hold <= 0 && !c.tr) c.nextInQueue(); }
    const touring = c.touring();
    const playing = touring && !!c.timeline.playing;
    if (!c.tr) { if (touring) c.guide(); if (controls.update()) invalidate(); }
    const alive = !touring && !c.tr && hasMotion(c.mainInstance());   // explore mode: the place moves on its own
    const ticking = alive && !c.paused;
    // a place that sets `animated` is mid-way through something that follows the real clock (the cut opening, the signals along fibres);
    // "Pause motion" stops the signals (`pausable`), not a cut that is opening
    const animatedOn = place().animated && !(c.paused && !touring && place().pausable);
    const busy = want > 0 || c.tr || c.fly || playing || fadesMoving || c.hold > 0;   // the reader or a flight needs full rate
    const active = busy || animatedOn || ticking;
    activeWhy = active ? [want > 0 && 'want', c.tr && 'transition', c.fly && 'flight', playing && 'playing', fadesMoving && 'fades', animatedOn && 'animated', ticking && 'ambient'].filter(Boolean).join(',') : 'idle';
    if (!active) { qLast = 0; last = now; if (c.dirty) emit(false); return; }
    // only ambient motion is moving things: draw at most AMBIENT_FPS frames a second (the time since the last drawn frame is kept, so nothing slows down)
    if (!busy && now - lastRendered < 1000 / AMBIENT_FPS - 2) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1)); last = now;
    lastRendered = now;
    const t0 = performance.now();
    want = Math.max(0, want - 1);
    if (!c.tr) {
      c.stepFly(dt);
      if (touring && c.timeline) { const before = c.timeline.t; c.timeline.advance(dt); if (c.timeline.t !== before) c.dirty = true; }
      c.tick(dt);
      processHover();
      const tl = c.timeline ? c.timeline.t : 0;
      fadesMoving = false;
      for (const [v] of variants()) {
        const inst = c.getInstance(c.current.id, v);
        if (touring) {
          inst.built.update(tl, dt, c.timeline.state(), camera);   // the camera lets a place switch to detailed geometry when you are close
          if (inst.built.tourState) { const s = c.timeline.state(); inst.built.tourState(s.step, s.u, s.t); }
        } else c.runAmbient(inst, dt, camera);
        applyTints(inst, now / 1000);
      }
      c.snapFades = false;
      if (!touring) c.checkTriggers();   // a tour changes level only through its own links
      c.scaleFor(place(), camera);
    }
    renderFrame(now);
    if (busy) tuneQuality(now); else qLast = 0;   // frames limited to AMBIENT_FPS must not read as a slow machine
    if (c.dirty) emit(false);
    busyMs += performance.now() - t0; busyFrames++; framesDrawn++;
    if (now - framesAt > 1000) { drawFps = framesDrawn * 1000 / (now - framesAt); framesDrawn = 0; framesAt = now; }
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // keys split by mode: in a tour Space plays or pauses the steps and the arrows move between them; in explore mode Space pauses
    // the motion and the arrows are left to the camera
    if (e.code === 'Space') { if (c.touring()) c.timeline.toggle(); else api.togglePaused(); emit(true); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { if (c.touring()) { c.timeline.next(); emit(true); e.preventDefault(); } }
    else if (e.key === 'ArrowLeft') { if (c.touring()) { c.timeline.prev(); emit(true); e.preventDefault(); } }
    else if (e.key === 'Escape') { if (c.selectedId) select(null); else if (c.touring()) c.endTour(); else c.up(); }
  }
  window.addEventListener('keydown', onKey);

  // ---------- resize ----------
  function resize(force = false) {
    const r = container.getBoundingClientRect(), w = Math.max(2, Math.floor(r.width)), h = Math.max(2, Math.floor(r.height));
    if (!force && c.size.w === w && c.size.h === h) return;   // setSize re-creates the drawing buffer even when nothing changed
    c.size = { w, h };
    renderer.setSize(c.size.w, c.size.h, false);
    camera.aspect = c.size.w / c.size.h; camera.updateProjectionMatrix();
    invalidate(3);
    // a resize only re-frames the default view; once you or the guide have moved the camera it stays put
    if (c.current && !c.userMoved && !c.tr && c.guideStep < 0 && !c.fly) { const pose = c.defaultPose(place(), c.size.w / c.size.h, c.fitAspect()); c.setCam(pose.pos, pose.target); }
    c.dirty = true;
  }
  const ro = new ResizeObserver(() => resize()); ro.observe(container);
  resize(true);

  // stop entirely in a background tab, or when the canvas is scrolled out of view
  let onScreen = true;
  const setRunning = () => { running = !document.hidden && onScreen; last = performance.now(); if (running) invalidate(3); };
  document.addEventListener('visibilitychange', setRunning);
  const io = new IntersectionObserver(es => { onScreen = es.some(e => e.isIntersecting); setRunning(); });
  io.observe(container);

  // ---------- public API ----------
  const api = {
    goTo: c.goTo, up: c.up, select,
    home: c.home, resetView: c.resetView, navInfo: c.navInfo,   // free camera (engine/camera.js)
    detail: () => detail.stats(),   // level-of-detail groups, triangles and budget (engine/detail.js)
    // tint a part as if the pointer were over it (used by the model panel's equation terms); null clears it
    highlight(id) { setHover(id && mainInstance().parts.has(id) ? id : null); emit(true); },
    setTime(t) { if (c.timeline) { c.timeline.setTime(t); emit(true); } },
    play() { if (c.timeline) { c.timeline.play(); emit(true); } },
    pause() { if (c.timeline) { c.timeline.pause(); emit(true); } },
    toggle() { if (c.timeline) { c.timeline.toggle(); emit(true); } },
    setSpeed(s) { if (c.timeline) { c.timeline.setSpeed(s); emit(true); } },
    step(dir) { if (c.timeline) { dir > 0 ? c.timeline.next() : c.timeline.prev(); emit(true); } },
    // { instant: true } (shots, ?still runs): the camera and the focus fades jump to the step with no flight and no easing
    goToStep(i, o = {}) {
      if (!c.timeline) return;
      c.timeline.goToStep(i);
      if (o.instant) { const n = c.timeline.def.steps.length; c.instantStep(c.timeline.state().stepIndex ?? (((i % n) + n) % n)); c.snapFades = true; c.invalidate(3); }
      emit(true);
    },
    // explore mode and tours (engine/tour.js). startTour(i) opens the tour at stop i (0-based) and flies there; endTour() returns to explore mode
    startTour: (i, o) => c.startTour(i, o), endTour: () => c.endTour(),
    // "Pause motion": the ambient clock stands still (explore mode); the camera stays free
    setPaused(on) { c.paused = !!on; invalidate(3); emit(true); },
    togglePaused() { api.setPaused(!c.paused); },
    // set the ambient clock (seconds) and draw that moment: deterministic pictures for screenshots and the label rig
    setClock(t) { c.clock = Math.max(0, +t || 0); invalidate(3); },
    // show an ancestor place for a moment, then fly back down through every level to here
    flyFrom(ancestorId) {
      const target = c.current.id;
      if (!registry.path(target).includes(ancestorId) || ancestorId === target) return;
      c.goTo(ancestorId, { instant: true });
      setTimeout(() => c.goTo(target), 1400);
    },
    setStopAtSteps(on) { stopAtSteps = !!on; if (c.timeline) c.timeline.stopAtSteps = stopAtSteps; emit(true); },
    setFocus(on) { c.focus = !!on; c.guideStep = -1; if (!c.focus) c.fly = null; emit(true); },
    // choose one of the place's looks (place.looks), e.g. a stained rather than a realistic picture
    setLook(id) {
      const p = place(); if (!p.looks || !p.looks.some(l => l.id === id)) return;
      c.lookById.set(p.id, id); c.lookChosen.add(p.id);
      variants().forEach(([v]) => { const b = c.getInstance(p.id, v).built; if (b.setLook) b.setLook(id); });
      invalidate(3); emit(true);
    },
    setLayer(name) {
      if (!['healthy', 'alzheimers', 'side'].includes(name)) return;
      c.layer = name; c.selectedId = null; c.guideStep = -1;   // the guide frames the step again (framing can differ by layer)
      variants().forEach(([v]) => c.getInstance(c.current.id, v));
      c.applyLimits(place());
      if (!c.userMoved) { const pose = c.defaultPose(place(), c.size.w / c.size.h, c.fitAspect()); c.setCam(pose.pos, pose.target); }
      c.prune(); emit(true);
    },
    onState(cb) { listeners.add(cb); cb(snapshot()); return () => listeners.delete(cb); },
    getState: snapshot,
    resize: () => resize(true), setCamera: c.setCamera,
    // test hooks
    // lays the overlay out afresh for the current view, then reports it (used by scripts/check-explorer-labels.mjs)
    labelReport: () => { if (!c.tr) { camera.updateMatrixWorld(); const tl = c.timeline ? c.timeline.t : 0; for (const [v] of variants()) { const inst = c.getInstance(c.current.id, v); if (c.touring()) inst.built.update(tl, 0, c.timeline.state(), camera); else c.runAmbient(inst, 0, camera); } for (const [v] of variants()) c.getInstance(c.current.id, v).scene.updateMatrixWorld(true); c.updateStepLabels(c.focus || !c.touring(), true); } return c.layoutReport().map(r => ({ ...r })); },
    info() { const i = renderer.info; return { view: [c.size.w, c.size.h], why: activeWhy, guideStep: c.guideStep, fps: Math.round(lastFps), pixelRatio: +pr.toFixed(2), mode: c.mode, clock: +c.clock.toFixed(2), paused: c.paused, drawFps: Math.round(drawFps), busyMs: +(busyFrames ? busyMs / busyFrames : 0).toFixed(2), calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, scenes: c.cache.size }; },
    resetStats() { busyMs = 0; busyFrames = 0; framesDrawn = 0; framesAt = performance.now(); drawFps = 0; },   // restarts the info() frame statistics
    isTransitioning: () => !!c.tr,
    partIds: () => [...mainInstance().parts.keys()],
    // live panel data for the page: [{ ...description, cursor }] (cursor from the timeline now)
    getPanels() { const tl = c.touring() ? c.timeline.t : ambientT(windowOf(place()), c.clock); return panelList().map(p => ({ ...p, cursor: p.cursorAt ? p.cursorAt(tl) : null })); },
    cameraPose: () => ({ pos: arr(camera.position), target: arr(controls.target) }),
    dispose() {
      c.disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      ro.disconnect(); io.disconnect(); controls.dispose();
      for (const inst of [...c.cache.values()]) c.disposeInstance(inst);
      c.disposeTransitions();
      bgTex.dispose(); glowTex.dispose(); envTex.dispose(); pmrem.dispose();
      renderer.setRenderTarget(null); renderer.renderLists.dispose();   // keep the context itself for the next engine
      canvas.remove(); overlay.remove();
    },
  };

  const start = opts.start && registry.get(opts.start) ? opts.start : 'brain';
  enter(start, { paused: opts.paused });
  raf = requestAnimationFrame(loop);
  return api;
}
