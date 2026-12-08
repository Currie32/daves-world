// Place instances: one built scene per place and variant (healthy / Alzheimer's), cached and disposed when more than one level
// away; the look a place is in; loading packaged levels on demand and ahead of time; compiling a place's shaders without
// blocking. Shares its state through the engine context `c` (see ../engine.js).
import * as THREE from 'three';
import * as registry from '../registry.js';
import { loadLevel, isReady, releaseLevel } from '../levels/loader.js';
import { createRng } from '../rng.js';
import * as kit from '../kit/index.js';
import * as LB from '../labels.js';

export function createInstances(c) {
  const { renderer, camera, bgTex, envTex, glowTex } = c;
  // ---------- place instances ----------
  // A child starts in the look its parent is in, if it offers a look of the same id (zooming in must not change the picture), unless the
  // reader chose a look in the child. A child that does not offer the parent's look is in its first look.
  function inheritLook(id) {
    const p = registry.get(id);
    if (!p || !p.looks || c.lookChosen.has(id)) return;
    const pl = p.parent && c.lookById.get(p.parent), want = pl && p.looks.some(l => l.id === pl) ? pl : p.looks[0].id;
    if ((c.lookById.get(id) || p.looks[0].id) === want) return;
    c.lookById.set(id, want);
    for (const inst of c.cache.values()) if (inst.id === id && inst.built.setLook) inst.built.setLook(want);
  }
  const layerFor = v => (v === 'alzheimers' ? 'alzheimers' : null);

  function getInstance(id, variant = 'h') {
    const key = `${id}|${variant}`;
    if (c.cache.has(key)) return c.cache.get(key);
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
    if (built.setLook && c.lookById.has(id)) built.setLook(c.lookById.get(id));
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
    c.cache.set(key, inst);
    return inst;
  }
  function disposeInstance(inst) {
    if (inst.built.dispose) inst.built.dispose();   // e.g. unregisters the place's level-of-detail groups
    kit.disposeObject(inst.scene);
    for (const m of inst.markers) m.sprite.material.dispose();
    c.cache.delete(inst.key);
  }
  function prune() {
    const keep = new Set([c.current.id]);
    const cp = registry.get(c.current.id);
    if (cp.parent) keep.add(cp.parent);
    for (const ch of registry.children(c.current.id)) keep.add(ch.id);
    if (c.tr) { keep.add(c.tr.from.id); keep.add(c.tr.to.id); }
    for (const inst of [...c.cache.values()]) if (!keep.has(inst.id)) { disposeInstance(inst); if (registry.get(inst.id).pkg) releaseLevel(inst.id); }
    // a packaged level that was loaded ahead of time but is no longer a neighbour
    for (const p of registry.all()) if (p.pkg && isReady(p.id) && !keep.has(p.id) && p.id !== c.loading) releaseLevel(p.id);
  }

  // ---------- packaged levels: loading on demand, and loading ahead ----------
  // A packaged level (see levels/loader.js) has no build() until its package is fetched and decoded. When a move needs one
  // that is not there, the move waits (the page shows "Loading ..."), then carries on exactly as it was asked. Neighbours
  // of the current place are loaded, built and compiled ahead of time while the page is idle, so a zoom is usually only
  // the animation.
  function whenReady(id, resume) {
    if (isReady(id)) return true;
    if (c.loading) return false;   // one at a time; the caller's move is dropped (checkTriggers also waits while loading)
    c.loading = id;
    const mine = c.ask;
    c.emit(true);
    loadLevel(id).then(() => {
      if (c.disposed) return;
      c.loading = null; c.emit(true);
      if (mine === c.ask) resume();
    }, err => {
      if (c.disposed) return;
      console.error(`could not load level ${id}:`, err);
      c.loading = null; c.queue = []; c.hold = 0; c.emit(true);
    });
    return false;
  }
  const idle = fn => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300));
  const neighbours = () => { const p = registry.get(c.current.id); return [p.parent, ...registry.children(p.id).map(ch => ch.id)].filter(Boolean); };
  // upload a place's textures now, so the first frame does not stall on it
  function initTextures(inst) {
    inst.scene.traverse(o => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.map && m.map.isTexture) renderer.initTexture(m.map);
    });
  }
  function prefetch() {
    const here = c.current.id;
    for (const n of neighbours()) {
      if (!registry.get(n).pkg) continue;
      idle(() => {
        if (c.disposed || c.current.id !== here) return;
        (isReady(n) ? Promise.resolve() : loadLevel(n)).then(() => {
          if (c.disposed) return;
          if (!neighbours().includes(n) && n !== c.current.id) { if (!c.cache.has(`${n}|h`)) releaseLevel(n); return; }   // we moved on while it loaded
          idle(() => {
            if (c.disposed || !isReady(n) || c.tr || c.loading || !neighbours().includes(n)) return;
            const inst = getInstance(n, 'h');
            warmUp(inst); initTextures(inst);
          });
        }, err => console.warn(`could not load level ${n} ahead of time:`, err));
      });
    }
  }

  // the fade state a place shows on arrival (its timeline starts at 0, nothing selected), set before it is first drawn or compiled
  function snapArrival(id) {
    const p = registry.get(id);
    const step = null;   // every place opens in explore mode: nothing is faded for a step (a tour fades the rest in when it starts)
    c.variants(p).forEach(([v]) => LB.snapFade(getInstance(id, v).parts, step, c.focus, null));
  }
  // compile a place's shaders without blocking (in parallel where the GPU offers KHR_parallel_shader_compile), both for the
  // cross-fade (drawn into a render target) and for the screen, which need different shader variants; the transition waits
  // at the edge of the new place until they are ready instead of freezing on its first frame
  function warmUp(inst) {
    if (inst.warm) return;
    c.ensureRT();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(c.rtB); const a = renderer.compileAsync(inst.scene, camera);
    renderer.setRenderTarget(null); const b = renderer.compileAsync(inst.scene, camera);
    renderer.setRenderTarget(prev);
    const done = () => { inst.ready = true; c.invalidate(); };
    inst.warm = Promise.all([a, b]).then(done, done);
    setTimeout(done, 4000);   // never wait longer than this, even if a driver never reports the shaders ready
  }

  Object.assign(c, { inheritLook, getInstance, disposeInstance, prune, whenReady, prefetch, warmUp, snapArrival });
}
