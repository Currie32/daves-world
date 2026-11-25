// The explorer engine: plain three.js, knows nothing about React.
// One renderer, one camera, and one scene per place (built lazily, cached, and disposed when
// more than one level away). Moving between levels flies the parent camera to the child's
// anchor, then cross-fades through two render targets (see transition.js for the maths).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as registry from './registry.js';
import './places/index.js';
import { loadLevel, isReady, releaseLevel } from './levels/loader.js';
import { Timeline, stateAt } from './timeline.js';
import * as TR from './transition.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { baseEmissive } from './kit/materials.js';
import { installFastRaycast } from './kit/raycast.js';

installFastRaycast();

const V3 = a => new THREE.Vector3(a[0], a[1], a[2]);
const arr = v => [v.x, v.y, v.z];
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

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;';
  container.appendChild(overlay);
  const tip = document.createElement('div');
  tip.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;padding:3px 9px;border-radius:6px;background:rgba(26,26,26,0.88);color:#fff;font:500 12px/1.4 var(--font-body,sans-serif);white-space:nowrap;opacity:0;transition:opacity 0.1s;z-index:5;';
  overlay.appendChild(tip);

  const camera = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  const camera2 = new THREE.PerspectiveCamera(TR.FOV, 1, 0.1, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = true;
  controls.zoomSpeed = 1.1;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const bgTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#f4f1ec'); grd.addColorStop(1, '#d8d2c8');
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,214,150,1)'); grd.addColorStop(0.18, 'rgba(255,170,90,0.85)'); grd.addColorStop(0.5, 'rgba(240,130,60,0.28)'); grd.addColorStop(1, 'rgba(240,130,60,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  // ---------- cross-fade resources ----------
  let rtA = null, rtB = null;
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

  // ---------- place instances ----------
  const cache = new Map(); // `${id}|${variant}` -> instance
  const lookById = new Map();   // the chosen look (e.g. 'stained') of the places that offer looks
  const layerFor = v => (v === 'alzheimers' ? 'alzheimers' : null);

  function getInstance(id, variant = 'h') {
    const key = `${id}|${variant}`;
    if (cache.has(key)) return cache.get(key);
    const place = registry.get(id);
    if (typeof place.build !== 'function') throw new Error(`place ${id} is a level package that is not loaded yet`);
    const built = place.build({ THREE, rng: createRng(place.id), kit, layer: layerFor(variant) });
    const scene = new THREE.Scene();
    scene.background = bgTex;
    scene.environment = envTex;
    scene.environmentIntensity = 0.32;
    const key1 = new THREE.DirectionalLight(0xffffff, 1.5); key1.position.set(-3, 5, 6);
    const back = new THREE.DirectionalLight(0xc8d4ff, 0.6); back.position.set(4, 1, -4);
    scene.add(key1, back, new THREE.HemisphereLight(0xfff2f4, 0x6a5a58, 0.4));
    scene.add(built.root);
    scene.userData.built = built;   // lets drawScene hand a place the camera it is about to be drawn with (see built.view)
    if (built.setLook && lookById.has(id)) built.setLook(lookById.get(id));
    const inst = { id, variant, key, place, built, scene, markers: [], partOf: new Map(), parts: new Map(), pickables: [], tintK: new Map() };
    for (const p of built.parts) {
      inst.parts.set(p.id, p);
      for (const o of p.objects) o.traverse(m => { if (m.isMesh) { inst.partOf.set(m, p.id); inst.pickables.push(m); } });
    }
    // glowing markers where child places sit
    for (const child of registry.children(id)) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95, toneMapped: false }));
      sprite.position.set(...child.anchor.at);
      sprite.renderOrder = 20;
      scene.add(sprite);
      inst.markers.push({ child, sprite });
    }
    cache.set(key, inst);
    return inst;
  }
  function disposeInstance(inst) {
    kit.disposeObject(inst.scene);
    for (const m of inst.markers) m.sprite.material.dispose();
    cache.delete(inst.key);
  }
  function prune() {
    const keep = new Set([current.id]);
    const cp = registry.get(current.id);
    if (cp.parent) keep.add(cp.parent);
    for (const c of registry.children(current.id)) keep.add(c.id);
    if (tr) { keep.add(tr.from.id); keep.add(tr.to.id); }
    for (const inst of [...cache.values()]) if (!keep.has(inst.id)) { disposeInstance(inst); if (registry.get(inst.id).pkg) releaseLevel(inst.id); }
    // a packaged level that was loaded ahead of time but is no longer a neighbour
    for (const p of registry.all()) if (p.pkg && isReady(p.id) && !keep.has(p.id) && p.id !== loading) releaseLevel(p.id);
  }

  // ---------- packaged levels: loading on demand, and loading ahead ----------
  // A packaged level (see levels/loader.js) has no build() until its package is fetched and decoded. When a move needs one
  // that is not there, the move waits (the page shows "Loading ..."), then carries on exactly as it was asked. Neighbours
  // of the current place are loaded, built and compiled ahead of time while the page is idle, so a zoom is usually only
  // the animation.
  let loading = null;            // id of the packaged level being fetched for a move, or null
  let ask = 0;                   // counts goTo calls: a move that waited for a load is dropped if the reader asked for something else meanwhile
  let disposed = false;
  function whenReady(id, resume) {
    if (isReady(id)) return true;
    if (loading) return false;   // one at a time; the caller's move is dropped (checkTriggers also waits while loading)
    loading = id;
    const mine = ask;
    emit(true);
    loadLevel(id).then(() => {
      if (disposed) return;
      loading = null; emit(true);
      if (mine === ask) resume();
    }, err => {
      if (disposed) return;
      console.error(`could not load level ${id}:`, err);
      loading = null; queue = []; hold = 0; emit(true);
    });
    return false;
  }
  const idle = fn => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300));
  const neighbours = () => { const p = registry.get(current.id); return [p.parent, ...registry.children(p.id).map(c => c.id)].filter(Boolean); };
  // upload a place's textures now, so the first frame does not stall on it
  function initTextures(inst) {
    inst.scene.traverse(o => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.map && m.map.isTexture) renderer.initTexture(m.map);
    });
  }
  function prefetch() {
    const here = current.id;
    for (const n of neighbours()) {
      if (!registry.get(n).pkg) continue;
      idle(() => {
        if (disposed || current.id !== here) return;
        (isReady(n) ? Promise.resolve() : loadLevel(n)).then(() => {
          if (disposed) return;
          if (!neighbours().includes(n) && n !== current.id) { if (!cache.has(`${n}|h`)) releaseLevel(n); return; }   // we moved on while it loaded
          idle(() => {
            if (disposed || !isReady(n) || tr || loading || !neighbours().includes(n)) return;
            const inst = getInstance(n, 'h');
            warmUp(inst); initTextures(inst);
          });
        }, err => console.warn(`could not load level ${n} ahead of time:`, err));
      });
    }
  }

  // ---------- state ----------
  let current = null;            // { id, place }
  let layer = opts.layer || 'healthy';   // 'healthy' | 'alzheimers' | 'side'
  let focus = opts.focus ?? true;
  let stopAtSteps = opts.stopAtSteps ?? true;   // pause after each step (guided reading)        // fade everything except the current step's parts (and the selection)
  let timeline = null;
  let selectedId = null, hoverId = null;
  let tr = null;                 // transition in progress
  let queue = [];                // ids still to visit for a multi-level jump
  let hold = 0;                  // seconds to wait at a level between flying out and flying in
  let cooldown = 0;
  const savedDir = new Map();    // parent id -> direction we last left it from
  let size = { w: 1, h: 1 };
  // render on demand: draw only while something changes (camera, timeline, flight, transition, fades)
  let want = 2;
  const invalidate = (n = 2) => { want = Math.max(want, n); };
  let dirty = true, lastEmit = 0;
  const listeners = new Set();
  let scaleInfo = { px: 80, label: '' };
  let userMoved = false;
  let fly = null, guideStep = -1, enteredAt = 0;
  let manual = false;   // automatic zoom in/out only follows the user's own zooming, never the guide's flights        // guided camera: fly to each timeline step's parts (when Guide is on)
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const place = () => registry.get(current.id);
  const isSide = () => layer === 'side' && !!place().layers;
  const variants = () => {
    const p = place();
    if (!p.layers) return [['h', 0, 1]];
    if (layer === 'side') return [['h', 0, 0.5], ['alzheimers', 0.5, 0.5]];
    return [[layer === 'alzheimers' ? 'alzheimers' : 'h', 0, 1]];
  };
  const mainInstance = () => getInstance(current.id, variants()[0][0]);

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
    const tls = timeline ? timeline.state() : null;
    return {
      placeId: p.id,
      path: registry.path(p.id).map(id => ({ id, name: registry.get(id).name })),
      place: { id: p.id, name: p.name, text: p.text || '', body: p.body || null, span: p.span, sources: p.sources || [], what: p.what || null, legend: p.legend || null, link: p.link || null },
      children: registry.children(p.id).map(c => ({ id: c.id, name: c.name })),
      layer, hasLayers: !!p.layers, focus, stopAtSteps,
      looks: p.looks ? p.looks.map(l => ({ id: l.id, label: l.label, note: l.note || null, sources: l.sources || [] })) : null, look: p.looks ? (lookById.get(p.id) || p.looks[0].id) : null,
      // a place can limit its looks to some steps (place.looksSteps), e.g. a stain only changes the cut face, not the whole organ
      looksHere: !!p.looks && (!p.looksSteps || !tls || p.looksSteps.includes(p.timeline.steps[tls.stepIndex].id)),
      selected: selectedId ? partInfo(selectedId) : null,
      timeline: timeline ? {
        t: timeline.t, duration: timeline.duration, playing: timeline.playing, speed: timeline.speed,
        stepIndex: tls.stepIndex, u: tls.u,
        title: p.timeline.title || null,
        steps: p.timeline.steps.map(s => ({ id: s.id, title: s.title, text: s.text, ad: s.ad || null, goTo: s.goTo || null, goToLabel: s.goToLabel || null, sources: s.sources || [], t0: s.t0, t1: s.t1, prev: s.prev || null, next: s.next || null, models: s.models || [], status: s.status || null, sourceIds: s.sourceIds || [] })),
      } : null,
      panels: panelDescs(),
      scale: scaleInfo,
      transitioning: !!tr,
      loading, loadingName: loading ? registry.get(loading).name : null,   // a packaged level is being fetched for a move
    };
  }
  function emit(force) {
    if (force) invalidate(3);
    const now = performance.now();
    if (!force && now - lastEmit < 70) return;
    lastEmit = now; dirty = false;
    const s = snapshot();
    listeners.forEach(cb => cb(s));
  }

  // ---------- poses ----------
  function defaultPose(p, aspect = size.w / size.h, fitAspect) {
    const pos = V3(p.camera.pos), target = V3(p.camera.target);
    const off = pos.clone().sub(target), dist = off.length();
    const vh = 2 * dist * Math.tan(TR.FOV * Math.PI / 360);
    const fitW = p.fitWidth || vh * 1.25;
    const need = (fitW / 2) / (Math.tan(TR.FOV * Math.PI / 360) * (fitAspect || aspect));
    const k = Math.max(1, need / dist);
    return { pos: target.clone().add(off.multiplyScalar(k)), target };
  }
  // the farthest the camera may go: the place's maxDist, or more on narrow screens where the fitted default is farther
  function effMax(p) {
    const pose = defaultPose(p, size.w / size.h, size.w / size.h / (isSide() ? 2 : 1));
    return Math.max(p.camera.maxDist, pose.pos.distanceTo(pose.target) * 1.3);
  }
  function applyLimits(p) {
    const lim = p.limits || {};
    controls.minDistance = p.camera.minDist ?? 0.5;
    controls.maxDistance = p.parent ? effMax(p) * 1.2 : effMax(p);
    controls.minAzimuthAngle = lim.minAzimuth ?? -Infinity;
    controls.maxAzimuthAngle = lim.maxAzimuth ?? Infinity;
    controls.minPolarAngle = lim.minPolar ?? 0;
    controls.maxPolarAngle = lim.maxPolar ?? Math.PI;
    controls.zoomToCursor = !isSide();
  }
  function setCam(pos, target) {
    invalidate();
    camera.position.copy(pos); controls.target.copy(target); camera.lookAt(target); controls.update();
  }

  // ---------- where a part is: visible instances only (hidden ones sit at the origin with scale 0) ----------
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sv = new THREE.Vector3(), _pv = new THREE.Vector3();
  function instWorld(o, i, out) {
    o.getMatrixAt(i, _m4); _m4.decompose(out, _q, _sv);
    if (_sv.x < 1e-7) return false;
    out.applyMatrix4(o.matrixWorld); return true;
  }
  function partBox(part, box) {
    box.makeEmpty();
    for (const o of part.objects) {
      o.updateWorldMatrix(true, true);
      if (o.isInstancedMesh) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const r = o.geometry.boundingSphere.radius;
        for (let i = 0; i < o.count; i++) if (instWorld(o, i, _pv)) { box.expandByPoint(_pv.clone().addScalar(r * _sv.x)); box.expandByPoint(_pv.addScalar(-2 * r * _sv.x)); }
      } else { _b2.setFromObject(o); if (!_b2.isEmpty()) box.union(_b2); }
    }
    return box;
  }
  // a point on a part to hang a label on: the centre of the visible body of one instance (not its origin,
  // which can sit off the shape), choosing the copy nearest the middle of the screen and facing the camera
  const _cv = new THREE.Vector3(), _ndc = new THREE.Vector3();
  function anchorPos(a, out) {
    const c = a.o.geometry.boundingSphere.center;
    if (a.i >= 0) {
      a.o.getMatrixAt(a.i, _m4); _m4.decompose(_pv, _q, _sv);
      if (_sv.x < 1e-7) return false;
      out.copy(c).applyMatrix4(_m4).applyMatrix4(a.o.matrixWorld); return true;
    }
    if (!a.o.visible) return false;
    out.copy(c).applyMatrix4(a.o.matrixWorld); return true;
  }
  // where to look for a step: frame its focusOn (or highlighted) parts, keeping the current viewing direction
  const _box = new THREE.Box3(), _b2 = new THREE.Box3();
  function stepPose(step) {
    const inst = getInstance(current.id, variants()[0][0]);
    const ids = step.focusOn || step.highlight || [];
    _box.makeEmpty();
    const _pb = new THREE.Box3();
    for (const id of ids) {
      if (id && typeof id === 'object') { _pb.setFromCenterAndSize(V3(id.at), new THREE.Vector3(1, 1, 1).multiplyScalar(2 * id.r)); _box.union(_pb); continue; }   // a spot: { at: [x, y, z], r }
      const part = inst.parts.get(id); if (part && !partBox(part, _pb).isEmpty()) _box.union(_pb);
    }
    if (_box.isEmpty()) return null;
    const c = _box.getCenter(new THREE.Vector3()), r = Math.max(_box.getSize(new THREE.Vector3()).length() / 2, 1e-6);
    const lim = place().camera || {};
    const fov = THREE.MathUtils.degToRad(camera.fov), aspect = fitAspect();
    const fit = r / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) / 2) * 1.6;
    const d = Math.min(Math.max(fit, (lim.minDist ?? 0) * 1.15), effMax(place()) * 0.85);   // never fly far enough to trigger zoom-out
    const dir = step.viewDir ? V3(step.viewDir).normalize() : camera.position.clone().sub(controls.target).normalize();   // a step may name the side to look from
    return { pos: c.clone().addScaledVector(dir, d), target: c };
  }
  function startFly(pose, dur = 1.1) { manual = false; fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pose.pos, t1: pose.target, u: 0, dur }; }
  function stepFly(dt) {
    if (!fly) return;
    fly.u = Math.min(1, fly.u + dt / fly.dur);
    const e = fly.u < .5 ? 4 * fly.u ** 3 : 1 - (-2 * fly.u + 2) ** 3 / 2;
    camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0, fly.t1, e); camera.lookAt(controls.target);
    dirty = true;
    if (fly.u >= 1) fly = null;
  }
  function guide() {
    if (!focus || !timeline || tr) return;
    if (performance.now() - enteredAt < 1500) return;   // show the whole place for a moment first
    const si = timeline.state().stepIndex;
    if (si === guideStep) return;
    guideStep = si;
    const pose = stepPose(place().timeline.steps[si]);
    if (pose) startFly(pose);
  }
  function setCamera(pos, target) { setCam(V3(pos), V3(target)); userMoved = true; manual = true; dirty = true; }
  function fitAspect() { return isSide() ? size.w / 2 / size.h : size.w / size.h; }

  // enter a place immediately
  function enter(id, o = {}) {
    current = { id, place: registry.get(id) };
    const p = place();
    selectedId = null; hoverId = null; tip.style.opacity = 0;
    variants().forEach(([v]) => getInstance(id, v));
    timeline = p.timeline ? new Timeline(p.timeline) : null;
    if (timeline) { timeline.setSpeed(0.5); timeline.stopAtSteps = stopAtSteps; }   // 1× is fast for a first look
    fly = null; guideStep = -1; enteredAt = performance.now();
    if (timeline && (reduced || o.paused)) timeline.pause();
    applyLimits(p);
    const pose = o.pose || defaultPose(p, size.w / size.h, fitAspect());
    setCam(pose.pos, pose.target);
    userMoved = false;
    prune();
    emit(true);
    prefetch();
  }

  // ---------- transitions ----------
  const clone = pose => ({ pos: pose.pos.clone(), target: pose.target.clone() });
  const lerpPose = (a, b, u) => ({ pos: a.pos.clone().lerp(b.pos, u), target: a.target.clone().lerp(b.target, u) });

  function startIn(childId, speed = 1) {
    if (!whenReady(childId, () => startIn(childId, speed))) return;
    const child = registry.get(childId), from = mainInstance();
    const anchor = child.anchor;
    const childPose = defaultPose(child, size.w / size.h, size.w / size.h);
    const cDef = { pos: V3(child.camera.pos), target: V3(child.camera.target) };
    const vh = TR.viewHeight(arr(cDef.pos), arr(cDef.target));
    const s = TR.childScale(anchor, vh);
    const mapped = TR.poseToParent(anchor, s, { pos: arr(cDef.pos), target: arr(cDef.target) });
    savedDir.set(current.id, arr(camera.position.clone().sub(V3(anchor.at))));
    const to = getInstance(childId, child.layers ? (layer === 'alzheimers' ? 'alzheimers' : 'h') : 'h');
    if (to.built.arrive) to.built.arrive();   // a place that opens or changes on arrival (e.g. the cut in "Inside a neuron") starts from the parent's picture
    tr = {
      kind: 'in', from, to, anchor, s, speed, start: performance.now() / 1000,
      camFrom: clone({ pos: camera.position, target: controls.target }),
      camEnd: { pos: V3(mapped.pos), target: V3(mapped.target) },
      childPose: cDef, childFit: childPose, toId: childId,
    };
    warmUp(to);
    controls.enabled = false; selectedId = null; hoverId = null; tip.style.opacity = 0;
    emit(true);
  }
  // compile a place's shaders without blocking (in parallel where the GPU offers KHR_parallel_shader_compile), both for the
  // cross-fade (drawn into a render target) and for the screen, which need different shader variants; the transition waits
  // at the edge of the new place until they are ready instead of freezing on its first frame
  function warmUp(inst) {
    if (inst.warm) return;
    ensureRT();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rtB); const a = renderer.compileAsync(inst.scene, camera);
    renderer.setRenderTarget(null); const b = renderer.compileAsync(inst.scene, camera);
    renderer.setRenderTarget(prev);
    const done = () => { inst.ready = true; invalidate(); };
    inst.warm = Promise.all([a, b]).then(done, done);
    setTimeout(done, 4000);   // never wait longer than this, even if a driver never reports the shaders ready
  }
  function startOut(speed = 1) {
    if (!whenReady(place().parent, () => startOut(speed))) return;
    const cur = place(), parent = registry.get(cur.parent);
    const from = mainInstance(), to = getInstance(parent.id, 'h');
    const anchor = cur.anchor;
    const cDef = { pos: V3(cur.camera.pos), target: V3(cur.camera.target) };
    const s = TR.childScale(anchor, TR.viewHeight(arr(cDef.pos), arr(cDef.target)));
    const childPose = { pos: arr(camera.position), target: arr(controls.target) };
    const mapped = TR.poseToParent(anchor, s, childPose);
    const dir = savedDir.get(parent.id) || [0, 0.25, 1];
    const land = TR.landingPose(anchor, dir, parent.camera.maxDist);
    tr = {
      kind: 'out', from, to, anchor, s, speed, start: performance.now() / 1000,
      camFrom: clone({ pos: camera.position, target: controls.target }),
      camMapped: { pos: V3(mapped.pos), target: V3(mapped.target) },
      camEnd: { pos: V3(land.pos), target: V3(land.target) }, toId: parent.id,
    };
    warmUp(to);
    controls.enabled = false; selectedId = null; hoverId = null; tip.style.opacity = 0;
    emit(true);
  }
  function finishTransition() {
    const t = tr;
    tr = null;
    controls.enabled = true;
    const id = t.toId;
    if (t.kind === 'in') {
      enter(id);          // the child's default pose (fitted to the screen)
    } else {
      enter(id, { pose: { pos: t.camEnd.pos, target: t.camEnd.target } });
    }
    cooldown = 1.0;
    // flying out and then down another branch (e.g. membrane -> the whole cell): show the level in between for a moment
    if (t.kind === 'out' && queue.length && registry.get(queue[0]).parent === current.id) { hold = 0.8; invalidate(3); }
    else nextInQueue();
  }
  function nextInQueue() {
    if (!queue.length || tr) return;
    const nxt = queue.shift();
    const cp = place();
    if (nxt === current.id) return nextInQueue();
    if (registry.get(nxt).parent === current.id) startIn(nxt, 2);
    else if (cp.parent === nxt) startOut(2);
  }

  function goTo(id, o = {}) {
    if (!registry.get(id)) return;
    ask++;
    if ((o.instant || !current) && !whenReady(id, () => goTo(id, o))) return;
    if (o.instant || !current) { tr = null; controls.enabled = true; queue = []; enter(id, { paused: o.paused }); return; }
    if (tr) { queue = [id]; return; }
    hold = 0;
    if (id === current.id) return;
    const here = registry.path(current.id), there = registry.path(id);
    // common ancestor
    let k = 0; while (k < here.length && k < there.length && here[k] === there[k]) k++;
    queue = [...here.slice(k - 1, -1).reverse(), ...there.slice(k)];
    nextInQueue();
  }
  function up() { if (place().parent) goTo(place().parent); }

  // ---------- picking ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  function pickAt(clientX, clientY) {
    if (tr) return null;
    const r = canvas.getBoundingClientRect();
    const px = clientX - r.left, py = clientY - r.top;
    let vsel = variants()[0];
    if (isSide()) vsel = px < r.width / 2 ? variants()[0] : variants()[1];
    const [vname, vx, vw] = vsel;
    const lx = (px - vx * r.width) / (vw * r.width);
    if (lx < 0 || lx > 1) return null;
    ndc.set(lx * 2 - 1, -(py / r.height) * 2 + 1);
    updateCameraPlanes(camera);
    camera.aspect = (vw * size.w) / size.h; camera.updateProjectionMatrix();
    raycaster.setFromCamera(ndc, camera);
    const inst = getInstance(current.id, vname);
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
  canvas.addEventListener('pointerdown', e => { pdown = { x: e.clientX, y: e.clientY, t: performance.now() }; userMoved = true; fly = null; manual = true; });
  canvas.addEventListener('wheel', () => { fly = null; userMoved = true; manual = true; }, { passive: true });
  canvas.addEventListener('pointerup', e => {
    if (!pdown || tr) return;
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
    if (!moveEv || tr || (pdown && controls.enabled && (Math.abs(moveEv.clientX - pdown.x) > 3 || Math.abs(moveEv.clientY - pdown.y) > 3))) { return; }
    const e = moveEv; moveEv = null;
    const hit = pickAt(e.clientX, e.clientY);
    setHover(hit ? hit.id : null);
    if (hit) {
      const p = mainInstance().parts.get(hit.id);
      tip.textContent = p.name;
      tip.style.transform = `translate(${Math.min(hit.px + 14, size.w - 150)}px, ${Math.max(hit.py - 30, 4)}px)`;
      tip.style.opacity = 1;
    } else tip.style.opacity = 0;
  }
  function setHover(id) {
    if (id === hoverId) return;
    hoverId = id;
    canvas.style.cursor = id ? 'pointer' : '';
    if (!id) tip.style.opacity = 0;
  }
  function select(id) {
    selectedId = id && mainInstance().parts.has(id) ? id : null;
    emit(true);
  }

  // ---------- tints (hover, selection, step highlight) ----------
  function applyTints(inst, t) {
    const stepIds = new Set();
    if (timeline && inst.place.timeline) {
      const st = stateAt(inst.place.timeline, timeline.t);
      (st.step.highlight || []).forEach(i => stepIds.add(i));
      (st.step.labels || []).forEach(L => stepIds.add(L.part));
    }
    const pulse = timeline && timeline.playing ? 0.2 + 0.1 * Math.sin(t * 5) : 0.25;
    // focus: parts in the current step (plus the selected one) stay solid; the rest fade so they don't hide them
    const keep = new Set(stepIds); if (selectedId) keep.add(selectedId);
    const fading = focus && keep.size > 0;
    const matFocus = new Map();
    for (const [pid, part] of inst.parts) {
      if (!part._mats) continue;
      for (const mat of part._mats) matFocus.set(mat, (matFocus.get(mat) || false) || !fading || keep.has(pid) || !!part.noFade);
    }
    for (const [mat, kept] of matFocus) {
      const u = mat.userData;
      if (u._op0 === undefined) { u._op0 = mat.opacity; u._tr0 = mat.transparent; u._dw0 = mat.depthWrite; u._f = 1; }
      const goal = kept ? 1 : 0.16;
      u._f += (goal - u._f) * 0.15;
      if (Math.abs(u._f - goal) < 0.005) u._f = goal; else fadesMoving = true;
      const faded = u._f < 0.999;
      const tr = u._tr0 || faded;
      if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; }
      mat.opacity = u._op0 * u._f;
      mat.depthWrite = faded ? false : u._dw0;
    }
    for (const [pid, part] of inst.parts) {
      let k = 0, col = STEP;
      if (stepIds.has(pid)) { k = pulse; col = STEP; }
      if (pid === selectedId) { k = Math.max(k, 0.32); col = SELECT; }
      if (pid === hoverId) { k = Math.max(k, 0.5); col = HOVER; }
      if (!part._mats) {
        part._mats = [];
        const seen = new Set();
        for (const o of part.objects) o.traverse(m => { if (m.isMesh && !seen.has(m.material)) { seen.add(m.material); part._mats.push(m.material); } });
      }
      for (const mat of part._mats) {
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

  // ---------- rendering ----------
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
  function drawScene(scene, cam, x = 0, y = 0, w = size.w, h = size.h, target = null) {
    const b = scene.userData.built; if (b && b.view) b.view(cam);   // camera-dependent state (level of detail, minimum line width)
    renderer.setRenderTarget(target);
    if (!target) { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); }
    renderer.render(scene, cam);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
  }
  function ensureRT() {
    const pr = renderer.getPixelRatio(), w = Math.max(2, Math.floor(size.w * pr)), h = Math.max(2, Math.floor(size.h * pr));
    if (!rtA || rtA.width !== w || rtA.height !== h) { rtA && rtA.dispose(); rtB && rtB.dispose(); rtA = makeRT(w, h); rtB = makeRT(w, h); }
  }

  const guided = () => !!(focus && timeline && place().timeline);
  function updateMarkers(inst, cam) {
    const dist = cam.position.distanceTo(controls.target);
    for (const m of inst.markers) {
      const r = m.child.anchor.radius;
      let s0 = Math.max(r * 3.4, dist * 0.06);
      if (m.child.anchor.zoomK) s0 = Math.max(Math.min(s0, dist * 0.1), dist * 0.06);   // a child as big as this place's whole view: a small glow on its middle, not a haze over everything
      const s = s0 * (1 + 0.08 * Math.sin(performance.now() / 420));
      m.sprite.scale.set(s, s, 1);
      m.sprite.material.opacity = Math.min(0.95, Math.max(0.22, dist / (r * 14))) * (guided() ? 0.25 : 1);   // while a step is being shown the glow must not hide what it explains
    }
  }
  const labelEls = new Map();
  function updateLabels(show) {
    const inst = mainInstance();
    for (const m of inst.markers) {
      let el = labelEls.get(m.child.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.textContent = `${m.child.name} ›`;
        el.setAttribute('aria-label', `Zoom into ${m.child.name}`);
        el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;border:1px solid rgba(192,98,47,0.55);background:rgba(255,255,255,0.88);color:#7a3410;font:600 12px/1.2 var(--font-body,sans-serif);padding:4px 10px;border-radius:999px;box-shadow:0 1px 6px rgba(0,0,0,0.12);white-space:nowrap;';
        el.addEventListener('click', ev => { ev.stopPropagation(); goTo(m.child.id); });
        overlay.appendChild(el);
        labelEls.set(m.child.id, el);
      }
      m.el = el;
    }
    const placed = [];   // marker labels that would overlap are stacked downwards
    for (const [cid, el] of labelEls) {
      const mk = inst.markers.find(m => m.child.id === cid);
      if (!mk || !show) { el.style.opacity = 0; el.style.pointerEvents = 'none'; continue; }
      const v = mk.sprite.position.clone().project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02;
      const x = (v.x * 0.5 + 0.5) * size.w;
      let y = (-v.y * 0.5 + 0.5) * size.h;
      const w = el.offsetWidth || 120, h = el.offsetHeight || 24;
      for (let k = 0; k < 6 && placed.some(r => x + 14 < r.x + r.w && x + 14 + w > r.x && y - 12 < r.y + r.h && y - 12 + h > r.y); k++) y += h + 4;
      if (vis) placed.push({ x: x + 14, y: y - 12, w, h });
      el.style.transform = `translate(${x + 14}px, ${y - 12}px)`;
      el.style.opacity = vis ? (guided() ? 0.4 : 1) : 0;
      el.style.pointerEvents = vis ? 'auto' : 'none';
    }
  }


  // ---------- overlay text: step labels, live marks and region labels, laid out together ----------
  // Rules, enforced every frame and checked by labelReport():
  //  1. a label's ring sits on geometry that is actually drawn and visible from the camera (raycast);
  //  2. no two text boxes overlap, and none covers the page's own bars, another label's target, or a live
  //     mark's subject;
  //  3. every box stays inside the 3D view.
  // Step labels are placed first, then live marks, then region labels (which are dropped if there is no room).
  const stepLabelSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  stepLabelSvg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
  overlay.appendChild(stepLabelSvg);
  let stepLabels = [], stepLabelKey = null, layoutReport = [];
  const _lp = new THREE.Vector3(), _rp = new THREE.Vector3(), _dir = new THREE.Vector3();
  const rayV = new THREE.Raycaster();
  const LABEL_CSS = 'position:absolute;left:0;top:0;background:rgba(255,255,255,0.94);border:1px solid rgba(0,0,0,0.12);color:#2a2320;font:600 13px/1.25 var(--font-body,sans-serif);padding:4px 9px;border-radius:7px;box-shadow:0 1px 6px rgba(0,0,0,0.14);white-space:pre;opacity:0;';   // no fade: a leader must never show without its box
  function clearStepLabels() { for (const l of stepLabels) { l.el.remove(); l.line.remove(); l.ring.remove(); } stepLabels = []; }
  // the first visible (not faded) surface along the ray from the camera through a world point
  function firstHit(world, skip = null) {
    _dir.copy(world).sub(camera.position); const dist = _dir.length(); _dir.divideScalar(dist);
    rayV.set(camera.position, _dir); rayV.near = camera.near; rayV.far = dist * 1.6;
    const hits = rayV.intersectObjects(mainInstance().pickables, false);
    for (const h of hits) {
      const m = h.object.material; if (!m || (m.userData && m.userData._f !== undefined && m.userData._f < 0.5) || (m.opacity ?? 1) < 0.25 || !visibleChain(h.object)) continue;
      const cp = m.clippingPlanes; if (cp && cp.some(pl => pl.distanceToPoint(h.point) < 0)) continue;   // cut away by the cut-away plane: not drawn, so it hides nothing
      if (skip && skip(h)) continue;
      return { h, dist };
    }
    return null;
  }
  // is this world point on the part, and not hidden behind something else?
  function visibleOn(part, world, inst) {
    const r = firstHit(world); if (!r) return false;
    const ownHit = part.objects.some(o => { let x = r.h.object; while (x) { if (x === o) return true; x = x.parent; } return false; });
    if (!ownHit) return false;
    if (inst !== undefined && inst >= 0 && r.h.instanceId !== undefined && r.h.object.isInstancedMesh) return r.h.instanceId === inst || r.h.distance > r.dist * 0.98;
    return true;
  }
  // choose a copy of the part that is in view and visible; return its anchor. `exclude` holds copies already used by
  // another label of the same part in this step, so two labels never ring the same copy.
  function pickAnchor(part, L, exclude) {
    // a part can hold several meshes (e.g. low and high detail); use one that is actually drawn
    const meshes = []; for (const x of part.objects) x.traverse(m => { if (m.isMesh && visibleChain(m)) meshes.push(m); });
    const o = meshes.find(m => m.isInstancedMesh) || meshes[0];
    if (!o) return null;
    o.updateWorldMatrix(true, true);
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const onPart = h => part.objects.some(q => { let x = h.object; while (x) { if (x === q) return true; x = x.parent; } return false; });
    if (!o.isInstancedMesh) {
      // try the centre, then points across the bounding sphere, until one is visible on the part itself
      const c = o.geometry.boundingSphere.center, rr = o.geometry.boundingSphere.radius;
      const tries = [[0, 0, 0], [0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 0.5], [0.35, 0.35, 0], [-0.35, -0.35, 0], [0.35, -0.35, 0], [-0.35, 0.35, 0]];
      for (const [dx, dy, dz] of tries) {
        _cv.set(c.x + dx * rr, c.y + dy * rr, c.z + dz * rr).applyMatrix4(o.matrixWorld);
        _ndc.copy(_cv).project(camera);
        if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.9 || Math.abs(_ndc.y) > 0.9) continue;
        // snap onto the drawn surface under that screen point
        const r = firstHit(_cv);
        if (r && onPart(r.h)) return { o, i: -1, local: r.h.point.clone() };
      }
      // a shape whose middle is empty (a ring, a hollow shell): look for a vertex of its surface that is in view and drawn
      const P = o.geometry.attributes.position, stride = Math.max(1, Math.floor(P.count / 900));
      let best = null, bs = Infinity;
      for (let k = 0; k < P.count; k += stride) {
        _cv.fromBufferAttribute(P, k).applyMatrix4(o.matrixWorld);
        _ndc.copy(_cv).project(camera);
        if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.85 || Math.abs(_ndc.y) > 0.8) continue;
        const sc = _ndc.x * _ndc.x + _ndc.y * _ndc.y; if (sc >= bs) continue;
        const r = firstHit(_cv);
        if (r && onPart(r.h) && Math.abs(r.h.distance - r.dist) < 0.03 * r.dist) { best = r.h.point.clone(); bs = sc; }
      }
      return best ? { o, i: -1, local: best } : null;
    }
    const cands = [];
    for (let i = 0; i < o.count; i++) {
      if (exclude && exclude.has(i)) continue;
      if (!anchorPos({ o, i }, _cv)) continue;
      if (part.anchorPenalty && _sv.x < (part.anchorMinScale ?? 0.9)) continue;
      if (part.anchorOk && !part.anchorOk(i, L)) continue;   // the copy must match what the label says (e.g. an open channel)
      _ndc.copy(_cv).project(camera);
      if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.8 || Math.abs(_ndc.y) > 0.75) continue;
      cands.push([_ndc.x * _ndc.x + _ndc.y * _ndc.y + 0.6 * _cv.distanceTo(camera.position) / Math.max(camera.position.distanceTo(controls.target), 1e-6) + (part.anchorPenalty ? part.anchorPenalty(_cv) : 0), i]);
    }
    cands.sort((p, q) => p[0] - q[0]);
    for (const [, i] of cands.slice(0, 24)) {
      anchorPos({ o, i }, _cv);
      if (visibleOn(part, _cv, i)) return { o, i, off: null };
      // the copy's centre can be buried (a channel sunk in a membrane): ring a visible bit of the copy's own surface instead,
      // found by casting rays at the copy from the camera, a little to each side of its centre
      camera.updateMatrixWorld();
      const centre = _cv.clone(), rr = Math.max(o.geometry.boundingSphere.radius * _sv.x, 1e-9), E = camera.matrixWorld.elements;
      for (const [dx, dy] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.3, 0.3], [-0.3, -0.3]]) {
        const T = centre.clone().addScaledVector(_dir.set(E[0], E[1], E[2]), dx * rr).addScaledVector(_dir.set(E[4], E[5], E[6]), dy * rr);
        _dir.copy(T).sub(camera.position).normalize(); rayV.set(camera.position, _dir); rayV.near = camera.near; rayV.far = camera.position.distanceTo(T) * 1.6;
        const own = rayV.intersectObject(o, false).find(h => h.instanceId === i);
        if (!own) continue;
        const P = own.point.clone(), r = firstHit(P);
        if (r && onPart(r.h) && r.h.instanceId === i) return { o, i, off: P.sub(centre) };
      }
    }
    return null;
  }
  function anchorWorld(a, out) {
    if (!visibleChain(a.o)) return false;
    if (a.i < 0) { if (a.local) { out.copy(a.local); return true; } return anchorPos(a, out); }
    if (!anchorPos(a, out)) return false;
    if (a.off) out.add(a.off);
    return true;
  }
  // does a label still ring the right thing? (the copy is still in view, still on the part, still matches the wording)
  function anchorStillGood(l) {
    const a = l.a; if (!a || !anchorWorld(a, _lp)) return false;
    if (a.i >= 0 && l.part.anchorOk && !l.part.anchorOk(a.i, l.L)) return false;
    _ndc.copy(_lp).project(camera);
    if (_ndc.z > 1 || Math.abs(_ndc.x) > 0.9 || Math.abs(_ndc.y) > 0.9) return false;
    // a point on a surface stays a good target when small moving particles (instanced) drift in front of it for a moment
    const r = firstHit(_lp, a.i < 0 ? h => { const o = h.object; if (!o.isInstancedMesh || l.part.objects.includes(o)) return false; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.radius / Math.max(h.distance, 1e-9) < 0.012; } : null); if (!r) return false;
    const own = l.part.objects.some(q => { let x = r.h.object; while (x) { if (x === q) return true; x = x.parent; } return false; });
    if (!own) return false;
    if (a.i >= 0 && a.off === null) return visibleOn(l.part, _lp, a.i);
    return a.i < 0 || r.h.instanceId === a.i;
  }
  // screen rectangles of the page's own controls that sit over the 3D view
  function uiRects() {
    const cr = canvas.getBoundingClientRect(), out = [];
    const root = container.closest('.bx-root') || document;
    for (const el of root.querySelectorAll('.bx-crumbs, .bx-layers, .bx-scale, .bx-card.bx-sidehead')) {
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      out.push({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height, kind: 'ui' });
    }
    return out;
  }
  const hit = (a, b, pad = 4) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  // does the line segment [x1, y1, x2, y2] cross the rectangle?
  function segHitsRect(s, r, pad = 2) {
    const [x1, y1, x2, y2] = s, dx = x2 - x1, dy = y2 - y1;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, x1 - (r.x - pad)], [dx, r.x + r.w + pad - x1], [-dy, y1 - (r.y - pad)], [dy, r.y + r.h + pad - y1]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  const toScreen = (w, vw) => { _rp.copy(w).project(camera); return { x: (_rp.x * 0.5 + 0.5) * vw, y: (-_rp.y * 0.5 + 0.5) * size.h, front: _rp.z < 1 }; };
  // place a w x h box near (ax, ay): try offsets in order of preference, return the first free spot (used by live marks)
  function placeBox(ax, ay, w, h, prefs, taken, vw, dists = [56, 90, 135, 190], ok = null) {
    for (const d of dists) for (const [sx, sy] of prefs) {
      const cx = ax + sx * d, cy = ay + sy * d * 0.75;
      const box = { x: sx > 0 ? cx : sx < 0 ? cx - w : cx - w / 2, y: sy > 0 ? cy : sy < 0 ? cy - h : cy - h / 2, w, h };
      if (box.x < 6 || box.y < 6 || box.x + w > vw - 6 || box.y + h > size.h - 6) continue;
      if (taken.some(t => hit(box, t))) continue;
      if (ok && !ok(box)) continue;
      return box;
    }
    return null;
  }
  const PREFS = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]];
  // ---- step labels live in columns along the left and right edges of the view (margin EDGE), each on the side nearer its
  // target; a box that cannot go in a column takes the next free slot along the top or bottom edge, never the middle of the scene ----
  const EDGE = 16, SLOT_GAP = 6;
  // a target's ring is a 28 px circle: a box need only keep 2 px clear of it; anything else keeps SLOT_GAP clear
  const freeAt = (box, taken) => !taken.some(t => t.kind === 'target' ? hit(box, { x: t.x + 2, y: t.y + 2, w: 28, h: 28 }, 2) : hit(box, t, SLOT_GAP));
  function slotInColumn(x, w, h, idealY, taken, vh, ok) {
    const lo = EDGE, hi = vh - EDGE - h; if (hi < lo) return null;
    const cands = [idealY, lo, hi];
    for (const t of taken) if (t.x < x + w + SLOT_GAP && t.x + t.w + SLOT_GAP > x) cands.push(t.y + t.h + SLOT_GAP + 1, t.y - h - SLOT_GAP - 1);
    cands.sort((a, b) => Math.abs(a - idealY) - Math.abs(b - idealY));
    for (const c of cands) { const y = Math.min(hi, Math.max(lo, c)), box = { x, y, w, h }; if (freeAt(box, taken) && (!ok || ok(box))) return box; }
    return null;
  }
  function slotInRow(y, w, h, idealX, taken, vw, ok) {
    const lo = EDGE, hi = vw - EDGE - w; if (hi < lo) return null;
    const cands = [idealX, lo, hi];
    for (const t of taken) if (t.y < y + h + SLOT_GAP && t.y + t.h + SLOT_GAP > y) cands.push(t.x + t.w + SLOT_GAP + 1, t.x - w - SLOT_GAP - 1);
    cands.sort((a, b) => Math.abs(a - idealX) - Math.abs(b - idealX));
    for (const c of cands) { const x = Math.min(hi, Math.max(lo, c)), box = { x, y, w, h }; if (freeAt(box, taken) && (!ok || ok(box))) return box; }
    return null;
  }
  // lay out the step labels whose targets are placed: top to bottom by target height (so leaders do not cross), each keeping its
  // previous slot when that slot is still free
  function layoutColumns(items, taken, vw, vh) {
    const okFor = l => { if (!l.L.above) return null; const ap = toScreen(V3(l.L.above), vw); return b => b.y + b.h < ap.y - 4; };
    // what a label's box must keep clear of: everything placed so far, and every other label's target; its own ring only needs its own small circle kept clear
    const clear = (l, box) => freeAt(box, taken.filter(t => t.owner !== l)) && !hit(box, { x: l.sx - 14, y: l.sy - 14, w: 28, h: 28 }, 2);
    const put = (l, box) => { l.box = box; if (box) { l.prev = { x: box.x, y: box.y }; taken.push({ ...box, kind: 'label' }); } };
    for (const l of items) l.box = null;
    // pass 1: every label whose previous slot is still free keeps it, so a label that has to move never pushes a still one around
    const rest = [];
    for (const l of [...items].sort((a, b) => a.sy - b.sy)) {
      const w = l.el.offsetWidth, h = l.el.offsetHeight, okFn = okFor(l);
      const b = l.prev ? { x: l.prev.x, y: l.prev.y, w, h } : null;
      if (b && b.x >= EDGE - 1 && b.y >= EDGE - 1 && b.x + w <= vw - EDGE + 1 && b.y + h <= vh - EDGE + 1 && clear(l, b) && (!okFn || okFn(b))) put(l, b); else rest.push(l);
    }
    // pass 2: the others, top to bottom by target height (so leaders do not cross), in the edge column nearer the target, else along the top or bottom edge
    for (const l of rest) {
      const w = l.el.offsetWidth, h = l.el.offsetHeight, okFn = okFor(l), ok = b => clear(l, b) && (!okFn || okFn(b));
      let box = null;
      const left = l.sx < vw / 2;
      for (const side of left ? [0, 1] : [1, 0]) if (!box) box = slotInColumn(side ? vw - EDGE - w : EDGE, w, h, l.sy - h / 2, taken.filter(t => t.owner !== l), vh, ok);
      const rowsFirst = l.sy < vh / 2 ? [EDGE, vh - EDGE - h] : [vh - EDGE - h, EDGE];
      for (const y of rowsFirst) if (!box) box = slotInRow(y, w, h, l.sx - w / 2, taken.filter(t => t.owner !== l), vw, ok);
      // last resort: beside its own ring, still as close to the edge as the ring allows (a target that sits right on an edge column)
      if (!box) for (const x of left ? [Math.max(EDGE, l.sx + 20), vw - EDGE - w] : [Math.min(vw - EDGE - w, l.sx - 20 - w), EDGE]) if (!box && x >= EDGE && x + w <= vw - EDGE) box = slotInColumn(x, w, h, l.sy - h / 2, taken.filter(t => t.owner !== l), vh, ok);
      put(l, box);
    }
  }
  let laidKey = null, laidCam = null, laidOk = null, laidSize = '';
  function layoutOverlays(show, showLabels = show) {
    const hasTl = !!(timeline && place().timeline);
    const key = showLabels && hasTl ? `${current.id}:${timeline.state().stepIndex}:${layer}` : showLabels && place().labels ? `${current.id}:place:${layer}` : null;
    if (key !== stepLabelKey) {
      clearStepLabels(); stepLabelKey = key; laidKey = null;
      if (key) {
        const list = hasTl ? place().timeline.steps[timeline.state().stepIndex].labels : place().labels, inst = mainInstance();
        (list || []).forEach(L => {
          const part = L.part ? inst.parts.get(L.part) : null; if (L.part && !part) return;
          const el = document.createElement('div'); el.textContent = L.text || part.name; el.style.cssText = LABEL_CSS; overlay.appendChild(el);
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          line.setAttribute('stroke', 'rgba(40,30,25,0.7)'); line.setAttribute('stroke-width', '1.3'); stepLabelSvg.appendChild(line);
          const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          ring.setAttribute('fill', L.note ? '#c0622f' : 'none'); ring.setAttribute('stroke', '#c0622f'); ring.setAttribute('stroke-width', '2.2'); stepLabelSvg.appendChild(ring);
          stepLabels.push({ L, part, el, line, ring, a: null, checked: 0, prev: null, box: null });
        });
      }
    }
    const vw = variants()[0][2] * size.w, now = performance.now();
    const report = [];
    const taken = show ? uiRects() : [];
    report.push(...taken.map(t => ({ kind: 'ui', box: t })));
    const settled = showLabels && !fly;   // while the guide flies the camera the labels wait; they are placed once, when it has settled
    // 1. resolve every step label's target first, so boxes can keep clear of all of them
    const targets = [], used = new Map();
    for (const l of stepLabels) {   // copies already ringed, so a second label of the same part rings another copy
      if (l.a && l.a.i >= 0) { if (!used.has(l.part)) used.set(l.part, new Set()); used.get(l.part).add(l.a.i); }
    }
    for (const l of stepLabels) {
      l.ok = false;
      if (!settled) continue;
      if (l.L.at) {
        // a fixed point: snap it onto whatever surface is drawn there (the named part, if one is given)
        _lp.set(...l.L.at);
        const r = firstHit(_lp);
        if (r && (!l.part || l.part.objects.some(q => { let x = r.h.object; while (x) { if (x === q) return true; x = x.parent; } return false; }))) { l.world = r.h.point.clone(); l.ok = true; }
      } else {
        // keep ringing the same copy while it stays a good target; look for another only when it is not (checked every 0.4 s)
        if (!l.a || now - l.checked > 400) {
          if (!l.a || !anchorStillGood(l)) {
            if (l.a && l.a.i >= 0 && used.get(l.part)) used.get(l.part).delete(l.a.i);
            const ex = used.get(l.part);
            l.a = pickAnchor(l.part, l.L, ex);
            if (l.a && l.a.i >= 0) { if (!used.has(l.part)) used.set(l.part, new Set()); used.get(l.part).add(l.a.i); }
          }
          l.checked = now;
        }
        if (l.a && anchorWorld(l.a, _lp)) { l.world = _lp.clone(); l.ok = true; }
      }
      if (l.ok) { const sp = toScreen(l.world, vw); l.sx = sp.x; l.sy = sp.y; l.ok = sp.front && sp.x > 4 && sp.x < vw - 4 && sp.y > 4 && sp.y < size.h - 4; }
      if (l.ok) targets.push({ x: l.sx - 16, y: l.sy - 16, w: 32, h: 32, kind: 'target', owner: l });
    }
    taken.push(...targets);
    // 2. step label boxes: laid out once, then kept still. They are laid out again only when the user moves the camera or
    // resizes, a target leaves the view or is hidden, or a target moves under a box; each box keeps its slot if still free.
    const camSig = [camera.position.x, camera.position.y, camera.position.z, controls.target.x, controls.target.y, controls.target.z];
    const sizeSig = `${vw}x${size.h}`;
    const camMoved = !laidCam || camSig.some((v, i) => Math.abs(v - laidCam[i]) > 1e-4 * Math.max(1, camera.position.distanceTo(controls.target)));
    const okSig = stepLabels.map(l => l.ok ? 1 : 0).join('');
    const rings = stepLabels.filter(l => l.ok && !l.L.note).map(l => ({ x: l.sx - 14, y: l.sy - 14, w: 28, h: 28, l }));
    const covered = stepLabels.some(l => l.ok && l.box && (l.box.w !== l.el.offsetWidth || rings.some(r => r.l !== l && r.x + r.w > l.box.x - 2 && r.x < l.box.x + l.box.w + 2 && r.y + r.h > l.box.y - 2 && r.y < l.box.y + l.box.h + 2)));
    const need = settled && (laidKey !== key || camMoved || okSig !== laidOk || sizeSig !== laidSize || covered);
    if (need) {
      const base = taken.filter(t => t.kind === 'ui' || t.kind === 'target');
      const items = stepLabels.filter(l => l.ok);
      if (laidKey !== key) items.forEach(l => { l.prev = null; });
      layoutColumns(items, base, vw, size.h);
      for (const l of stepLabels) if (!l.ok) l.box = null;
      laidKey = key; laidCam = camSig; laidOk = okSig; laidSize = sizeSig;
      // a label (or note) whose box did not fit anywhere stays hidden
      for (const l of items) if (l.box) { l.el.style.transform = `translate(${Math.round(l.box.x)}px, ${Math.round(l.box.y)}px)`; }
    }
    const segs = [];
    for (const l of stepLabels) {
      const box = settled && l.ok ? l.box : null, vis = !!box;
      l.el.style.opacity = vis ? 1 : 0; l.line.setAttribute('opacity', vis ? 1 : 0); l.ring.setAttribute('opacity', vis ? (l.L.note ? 0.9 : 0.9) : 0);
      if (vis) {
        taken.push({ ...box, kind: 'label' });
        const w = box.w, h = box.h;
        const ex = Math.min(Math.max(l.sx, box.x), box.x + w), ey = Math.min(Math.max(l.sy, box.y), box.y + h);
        const rr = l.L.note ? 4 : 12, len = Math.hypot(ex - l.sx, ey - l.sy) || 1, k = (rr + 2) / len;   // the leader starts at the ring, not its centre
        const seg = [l.sx + (ex - l.sx) * k, l.sy + (ey - l.sy) * k, ex, ey];
        l.line.setAttribute('x1', seg[0]); l.line.setAttribute('y1', seg[1]); l.line.setAttribute('x2', seg[2]); l.line.setAttribute('y2', seg[3]);
        segs.push(seg);
        l.ring.setAttribute('cx', l.sx); l.ring.setAttribute('cy', l.sy); l.ring.setAttribute('r', l.L.note ? 3.5 : (12 + 2 * Math.sin(now / 260)).toFixed(1));
      }
      report.push({ kind: l.L.note ? 'note' : 'label', text: l.L.text || l.part?.name, part: l.L.part || null, above: !!l.L.above, shown: vis, targetOk: l.ok, target: l.ok ? [l.sx, l.sy] : null, box: vis ? { x: box.x, y: box.y, w: box.w, h: box.h } : null });
    }
    // 3. live marks: a short note beside its subject; the subject point itself stays uncovered. A mark keeps its box while it
    // is still free and near its subject, so it does not creep with the wave
    const stepId = hasTl ? place().timeline.steps[timeline.state().stepIndex].id : null;
    const live = show ? (mainInstance().built.marks || []).filter(m => !m.steps || m.steps.includes(stepId)) : [];
    while (liveEls.length < live.length) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:0;top:0;max-width:240px;white-space:normal;color:#fff;font:600 12.5px/1.3 var(--font-body,sans-serif);padding:5px 9px;border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,0.18);pointer-events:none;';
      overlay.appendChild(el); liveEls.push(el);
    }
    liveEls.forEach((el, i) => {
      const m = live[i];
      if (!m) { el.style.opacity = 0; el._box = null; return; }
      if (el.textContent !== m.text) { el.textContent = m.text; el._box = null; }
      el.style.background = m.strong ? 'rgba(150,45,20,0.92)' : 'rgba(30,55,120,0.9)';
      const sp = toScreen(V3(m.at), vw);
      const subj = { x: sp.x - 26, y: sp.y - 26, w: 52, h: 52 };
      const w = el.offsetWidth, h = el.offsetHeight, others = [...taken, subj];
      let box = null;
      if (sp.front && el._box && now - (el._boxAt || 0) < 1e9) {
        const b = el._box, cx = b.x + w / 2, cy = b.y + h / 2;
        if (Math.hypot(cx - sp.x, cy - sp.y) < 170 && b.x >= 6 && b.y >= 6 && b.x + w <= vw - 6 && b.y + h <= size.h - 6 && !others.some(t => hit({ x: b.x, y: b.y, w, h }, t)) && !segs.some(s => segHitsRect(s, { x: b.x, y: b.y, w, h }, 2))) box = { x: b.x, y: b.y, w, h };
      }
      if (sp.front && !box) { box = placeBox(sp.x, sp.y, w, h, [[0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0]], others, vw, [40, 80, 130, 190], b => !segs.some(s => segHitsRect(s, b, 2))); if (box) { box.x = Math.round(box.x / 8) * 8; box.y = Math.round(box.y / 8) * 8; if (others.some(t => hit(box, t)) || box.x < 6 || box.x + w > vw - 6) { /* snapping broke it: use the exact spot */ } } }
      el._box = box;
      el.style.opacity = box ? 1 : 0;
      if (box) { el.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`; taken.push({ ...box, kind: 'mark' }, { ...subj, kind: 'subject' }); }
      report.push({ kind: 'mark', text: m.text, shown: !!box, box });
    });
    // 4. region labels sit at their fixed scene points; one that would cover a step label's target, a leader line or another box is dropped
    const curStep = hasTl ? place().timeline.steps[timeline.state().stepIndex].id : null;
    for (const { R, el } of regionEls) {
      const want = show && (!R.steps || R.steps.includes(curStep));
      const sp = toScreen(V3(R.at), vw);
      let box = null;
      if (want && sp.front) {
        const b0 = { x: sp.x - el.offsetWidth / 2, y: sp.y - el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight };
        const inView = b0.x >= 6 && b0.y >= 6 && b0.x + b0.w <= vw - 6 && b0.y + b0.h <= size.h - 6;
        if (inView && !taken.some(t => hit(b0, t)) && !segs.some(s => segHitsRect(s, b0, 3))) box = b0;
      }
      el.style.opacity = box ? 1 : 0;
      if (box) { el.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`; taken.push({ ...box, kind: 'region' }); }
      if (want) report.push({ kind: 'region', text: R.text, shown: !!box, box });
    }
    layoutReport = report;
  }
  // region label elements (built per place)
  let regionEls = [], regionKey = null, liveEls = [];
  function syncRegions(show) {
    const key = show ? `${current.id}` : null;
    if (key === regionKey) return;
    regionEls.forEach(r => r.el.remove()); regionEls = []; regionKey = key;
    liveEls.forEach(el => el.remove()); liveEls = [];
    if (key) for (const R of place().regions || []) {
      const el = document.createElement('div');
      el.textContent = R.text;
      el.style.cssText = 'position:absolute;left:0;top:0;color:rgba(40,30,25,0.8);font:600 12px/1.2 var(--font-body,sans-serif);letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:5px;background:rgba(255,255,255,0.6);white-space:nowrap;pointer-events:none;opacity:0;';
      overlay.appendChild(el); regionEls.push({ R, el });
    }
  }
  function updateStepLabels(showLabels, show = true) { syncRegions(true); layoutOverlays(show, showLabels); }

  function renderFrame(now) {
    const t = now / 1000;
    if (tr) return renderTransition(t);
    const vs = variants();
    const aspect = size.w * vs[0][2] / size.h;
    camera.aspect = aspect; updateCameraPlanes(camera);
    renderer.setClearColor(0xe8e4dc, 1);
    for (const [v, vx, vw] of vs) {
      const inst = getInstance(current.id, v);
      updateMarkers(inst, camera);
      drawScene(inst.scene, camera, Math.round(vx * size.w), 0, Math.round(vw * size.w), size.h);
    }
    updateLabels(!(focus && timeline));   // while a step is guided its labels own the scene; the caption carries the "Zoom in" link
    updateStepLabels(focus || !timeline, true);
  }

  function renderTransition(tNow) {
    let e = tNow - tr.start;
    // hold just before the new place is first drawn until its shaders are compiled (see warmUp)
    if (!tr.to.ready) {
      const hold = tr.kind === 'in' ? TR.FLY / tr.speed - 1e-4 : 0;
      if (e > hold) { tr.start = tNow - hold; e = hold; }
      if (tr.kind === 'out') { drawScene(tr.from.scene, camera); return; }   // zooming out starts with the cross-fade: keep showing this place
    }
    const ph = TR.phaseAt(e, tr.kind, tr.speed);
    if (ph.phase === 'done') return finishTransition();
    const aspect = size.w / size.h;
    updateLabels(false); updateStepLabels(false, false);
    if (tr.kind === 'in') {
      if (ph.phase === 'fly') {
        const pose = lerpPose(tr.camFrom, tr.camEnd, TR.easeInOut(ph.u));
        setCamPose(camera, pose, aspect); camera.position.copy(pose.pos); controls.target.copy(pose.target);
        updateMarkers(tr.from, camera);
        drawScene(tr.from.scene, camera);
      } else {
        ensureRT();
        setCamPose(camera, tr.camEnd, aspect);
        updateMarkers(tr.from, camera);
        drawScene(tr.from.scene, camera, 0, 0, size.w, size.h, rtA);
        const dolly = THREE.MathUtils.lerp(1.18, 1, TR.easeInOut(ph.u));
        const off = tr.childPose.pos.clone().sub(tr.childPose.target).multiplyScalar(dolly);
        setCamPose(camera2, { pos: tr.childPose.target.clone().add(off), target: tr.childPose.target }, aspect);
        drawScene(tr.to.scene, camera2, 0, 0, size.w, size.h, rtB);
        composite(TR.smoothstep(ph.u));
      }
      const late = ph.phase === 'fade' && ph.u > 0.5;
      scaleFor(late ? tr.to.place : tr.from.place, late ? camera2 : camera, late ? tr.childPose.target : controls.target);
    } else {
      if (ph.phase === 'fade') {
        ensureRT();
        const dolly = THREE.MathUtils.lerp(1, 1.18, TR.easeInOut(ph.u));
        const off = tr.camFrom.pos.clone().sub(tr.camFrom.target).multiplyScalar(dolly);
        setCamPose(camera2, { pos: tr.camFrom.target.clone().add(off), target: tr.camFrom.target }, aspect);
        drawScene(tr.from.scene, camera2, 0, 0, size.w, size.h, rtA);
        setCamPose(camera, tr.camMapped, aspect);
        updateMarkers(tr.to, camera);
        drawScene(tr.to.scene, camera, 0, 0, size.w, size.h, rtB);
        composite(TR.smoothstep(ph.u));
        scaleFor(ph.u > 0.5 ? tr.to.place : tr.from.place, ph.u > 0.5 ? camera : camera2, ph.u > 0.5 ? tr.camMapped.target : tr.camFrom.target);
      } else {
        const pose = lerpPose(tr.camMapped, tr.camEnd, TR.easeInOut(ph.u));
        setCamPose(camera, pose, aspect); controls.target.copy(pose.target);
        updateMarkers(tr.to, camera);
        drawScene(tr.to.scene, camera);
        scaleFor(tr.to.place, camera, controls.target);
      }
    }
  }
  function composite(m) {
    comp.material.uniforms.uA.value = rtA.texture;
    comp.material.uniforms.uB.value = rtB.texture;
    comp.material.uniforms.uMix.value = m;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, size.w, size.h);
    renderer.setScissorTest(false);
    renderer.render(compScene, compCam);
  }

  function scaleFor(p, cam, tgt) {
    const target = tgt || controls.target;
    const mpu = TR.metresPerUnit(p);
    const vhM = TR.viewHeight(arr(cam.position), arr(target)) * mpu;
    const s = TR.niceScale(vhM, size.h, Math.min(150, size.w * 0.3));
    if (!scaleInfo || scaleInfo.label !== s.label || Math.abs(scaleInfo.px - s.px) > 0.5) { scaleInfo = { px: s.px, label: s.label }; dirty = true; }
  }

  // ---------- main loop ----------
  let raf = 0, last = performance.now(), running = true;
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
    if (tr || fly || now < qHoldUntil) { qFrames = 0; qTime = 0; qLast = 0; qVote = 0; return; }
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
    pr = next; renderer.setPixelRatio(pr); renderer.setSize(size.w, size.h, false);
    qHoldUntil = now + 3000;
  }
  let lastFps = 0, activeWhy = '';
  const fwd = new THREE.Vector3();
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!running) { last = now; return; }
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1)); last = now;
    cooldown = Math.max(0, cooldown - dt);
    if (hold > 0) { hold -= dt; if (hold <= 0 && !tr) nextInQueue(); }
    const playing = !!(timeline && timeline.playing);
    if (!tr) { guide(); if (controls.update()) invalidate(); }
    const active = want > 0 || tr || fly || playing || fadesMoving || hold > 0 || place().animated;
    activeWhy = active ? [want > 0 && 'want', tr && 'transition', fly && 'flight', playing && 'playing', fadesMoving && 'fades', place().animated && 'animated'].filter(Boolean).join(',') : 'idle';
    if (!active) { qLast = 0; if (dirty) emit(false); return; }
    want = Math.max(0, want - 1);
    if (!tr) {
      stepFly(dt);
      if (timeline) { const before = timeline.t; timeline.advance(dt); if (timeline.t !== before) dirty = true; }
      processHover();
      const tl = timeline ? timeline.t : 0;
      fadesMoving = false;
      for (const [v] of variants()) {
        const inst = getInstance(current.id, v);
        inst.built.update(tl, dt, timeline ? timeline.state() : null, camera);   // the camera lets a place switch to detailed geometry when you are close
        applyTints(inst, now / 1000);
      }
      checkTriggers();
      scaleFor(place(), camera);
    }
    renderFrame(now);
    tuneQuality(now);
    if (dirty) emit(false);
  }
  function checkTriggers() {
    if (tr || cooldown > 0 || !manual || loading) return;
    const p = place();
    camera.getWorldDirection(fwd);
    for (const c of registry.children(p.id)) {
      const a = c.anchor;
      const zk = a.zoomK ?? 1;   // a child that is as big as its parent's whole view needs a tighter trigger
      if (TR.shouldZoomIn(arr(camera.position), arr(fwd), a, 6 * zk, 0.45) || TR.shouldZoomIn(arr(camera.position), arr(fwd), a, 2.5 * zk, 1.0)) { startIn(c.id); return; }
    }
    if (p.parent && TR.shouldZoomOut(camera.position.distanceTo(controls.target), effMax(p))) startOut();
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') { if (timeline) { timeline.toggle(); emit(true); } e.preventDefault(); }
    else if (e.key === 'ArrowRight') { if (timeline) { timeline.next(); emit(true); e.preventDefault(); } }
    else if (e.key === 'ArrowLeft') { if (timeline) { timeline.prev(); emit(true); e.preventDefault(); } }
    else if (e.key === 'Escape') { if (selectedId) select(null); else up(); }
  }
  window.addEventListener('keydown', onKey);

  // ---------- resize ----------
  function resize(force = false) {
    const r = container.getBoundingClientRect(), w = Math.max(2, Math.floor(r.width)), h = Math.max(2, Math.floor(r.height));
    if (!force && size.w === w && size.h === h) return;   // setSize re-creates the drawing buffer even when nothing changed
    size = { w, h };
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
    invalidate(3);
    // a resize only re-frames the default view; once you or the guide have moved the camera it stays put
    if (current && !userMoved && !tr && guideStep < 0 && !fly) { const pose = defaultPose(place(), size.w / size.h, fitAspect()); setCam(pose.pos, pose.target); }
    dirty = true;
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
    goTo, up, select,
    // tint a part as if the pointer were over it (used by the model panel's equation terms); null clears it
    highlight(id) { setHover(id && mainInstance().parts.has(id) ? id : null); emit(true); },
    setTime(t) { if (timeline) { timeline.setTime(t); emit(true); } },
    play() { if (timeline) { timeline.play(); emit(true); } },
    pause() { if (timeline) { timeline.pause(); emit(true); } },
    toggle() { if (timeline) { timeline.toggle(); emit(true); } },
    setSpeed(s) { if (timeline) { timeline.setSpeed(s); emit(true); } },
    step(dir) { if (timeline) { dir > 0 ? timeline.next() : timeline.prev(); emit(true); } },
    goToStep(i) { if (timeline) { timeline.goToStep(i); emit(true); } },
    // show an ancestor place for a moment, then fly back down through every level to here
    flyFrom(ancestorId) {
      const target = current.id;
      if (!registry.path(target).includes(ancestorId) || ancestorId === target) return;
      goTo(ancestorId, { instant: true });
      setTimeout(() => goTo(target), 1400);
    },
    setStopAtSteps(on) { stopAtSteps = !!on; if (timeline) timeline.stopAtSteps = stopAtSteps; emit(true); },
    setFocus(on) { focus = !!on; guideStep = -1; if (!focus) fly = null; emit(true); },
    // choose one of the place's looks (place.looks), e.g. a stained rather than a realistic picture
    setLook(id) {
      const p = place(); if (!p.looks || !p.looks.some(l => l.id === id)) return;
      lookById.set(p.id, id);
      variants().forEach(([v]) => { const b = getInstance(p.id, v).built; if (b.setLook) b.setLook(id); });
      invalidate(3); emit(true);
    },
    setLayer(name) {
      if (!['healthy', 'alzheimers', 'side'].includes(name)) return;
      layer = name; selectedId = null;
      variants().forEach(([v]) => getInstance(current.id, v));
      applyLimits(place());
      if (!userMoved) { const pose = defaultPose(place(), size.w / size.h, fitAspect()); setCam(pose.pos, pose.target); }
      prune(); emit(true);
    },
    onState(cb) { listeners.add(cb); cb(snapshot()); return () => listeners.delete(cb); },
    getState: snapshot,
    resize: () => resize(true), setCamera,
    // test hooks
    // lays the overlay out afresh for the current view, then reports it (used by scripts/check-explorer-labels.mjs)
    labelReport: () => { if (!tr) { camera.updateMatrixWorld(); const tl = timeline ? timeline.t : 0; for (const [v] of variants()) getInstance(current.id, v).built.update(tl, 0, timeline ? timeline.state() : null, camera); for (const [v] of variants()) getInstance(current.id, v).scene.updateMatrixWorld(true); updateStepLabels(focus || !timeline, true); } return layoutReport.map(r => ({ ...r })); },
    info() { const i = renderer.info; return { why: activeWhy, guideStep, fps: Math.round(lastFps), pixelRatio: +pr.toFixed(2), calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, scenes: cache.size }; },
    isTransitioning: () => !!tr,
    partIds: () => [...mainInstance().parts.keys()],
    // live panel data for the page: [{ ...description, cursor }] (cursor from the timeline now)
    getPanels() { const tl = timeline ? timeline.t : 0; return panelList().map(p => ({ ...p, cursor: p.cursorAt ? p.cursorAt(tl) : null })); },
    cameraPose: () => ({ pos: arr(camera.position), target: arr(controls.target) }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      ro.disconnect(); io.disconnect(); controls.dispose();
      for (const inst of [...cache.values()]) disposeInstance(inst);
      rtA && rtA.dispose(); rtB && rtB.dispose();
      comp.geometry.dispose(); comp.material.dispose();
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
