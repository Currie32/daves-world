// The hippocampus level in the browser: builds the three.js objects from the decoded package (levels/hippocampus/bake.js
// made the buffers) and keeps the animation. build(ctx, pkg, place) has the same shape as every place's build():
// it returns { root, parts, update, setLook, look, info }. Nothing here generates geometry: it must not import the kit's
// hippocampus generators, tube.js or rng.js (the bundle check in the build looks for them).
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of
// the level, so nothing here may change them.
//
// The solid turns in step 1 (about a vertical axis through the CA1 anchor, which stays put) to show it from the side and
// above; steps 2 to 5 turn it back to face the camera, with the posterior half cut away.
import * as THREE from 'three';
import { phys } from '../../kit/materials.js';
import { InstSet } from '../../kit/instances.js';

// set a part's material opacity in a way the engine's own fading keeps (it rewrites opacity from userData._op0 every frame)
function setFade(mat, o) {
  const u = mat.userData; u._op0 = o; u._tr0 = o < 0.999; u._dw0 = o >= 0.999;
  if (u._f === undefined) u._f = 1;   // the engine starts its fade from 1; without this it would work from NaN
  mat.opacity = o; mat.transparent = o < 0.999; mat.depthWrite = o >= 0.999;
}

// highlight overlay material: invisible until the engine tints it (hover, selection, step highlight), then it glows in its own colour
function glow(color, k = 1) {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, transparent: true, opacity: 0, depthWrite: false, envMapIntensity: 0 });
  const tint = new THREE.Color(color);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTint = { value: tint };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 uTint;\nvoid main() {').replace('#include <opaque_fragment>', `
      float glw = dot(totalEmissiveRadiance, vec3(0.3333)) * ${(k * 6).toFixed(2)};
      vec3 gc_ = totalEmissiveRadiance / max(1e-4, max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), totalEmissiveRadiance.b));
      gl_FragColor = vec4(mix(gc_, uTint, 0.6), clamp(glw, 0.0, 0.42));`);
  };
  return m;
}

// the colour of each highlight overlay (the shapes are in the package)
const OVER_COLOURS = {
  alveus: 0xb8ae92, so: 0x9d7fd0, sr: 0xe6b84a, slm: 0x4aa8c8, sub: 0xf0a24a, ca1: 0xe8606a, ca2: 0xe0904a, ca3: 0xc84a96,
  dml: 0x4aa88a, gcl: 0x2f8a6c, hilus: 0x7ec8a8, entorhinal: 0x2f9c8c, sulcus: 0xe0a0b0, fimbria: 0xb8ae92,
};

// step 1 turns the solid: yaw about the vertical (head to the left), then pitch (top towards the camera)
const YAW = 1.4, PITCH = 0.3;

export function build(ctx, pkg, place) {
  const { z: Z, cellKinds, cellTone, fibres, pulseOrder } = pkg.manifest.extra;
  const root = new THREE.Group();
  const S = new THREE.Group();       // everything that turns in step 1
  root.add(S);
  const byName = new Map();          // package object name -> three.js object (the parts' `objects` are resolved from here)
  const mesh = (name, geo, mat) => { const m = new THREE.Mesh(geo, mat); byName.set(name, m); return m; };
  const tex = (name, aniso) => {
    const t = pkg.texture(name);
    const x = new THREE.DataTexture(t.data, t.width, t.height, THREE.RGBAFormat);
    x.colorSpace = THREE.SRGBColorSpace; x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true;
    if (aniso) x.anisotropy = aniso;
    x.needsUpdate = true;
    return x;
  };

  // ----- the solid organ -----
  const organMat = phys(0xffffff, { r: 0.46, cc: 0.62 });
  organMat.vertexColors = true; organMat.clearcoatRoughness = 0.28;
  const fimMat = phys(0xf2ece0, { r: 0.4, cc: 0.65 }); fimMat.clearcoatRoughness = 0.3;
  const ant = new THREE.Group(), post = new THREE.Group();
  for (const rec of pkg.manifest.meshes) {
    if (!rec.name.startsWith('organ:')) continue;
    const m = mesh(rec.name, pkg.geometry(rec.name), organMat.clone());
    m.userData = { ...rec.userData };
    ((m.userData.seg === 'bodyP' || m.userData.seg === 'tail') ? post : ant).add(m);
  }
  const fimAnt = mesh('fimbria:ant', pkg.geometry('fimbria:ant'), fimMat.clone()), fimPost = mesh('fimbria:post', pkg.geometry('fimbria:post'), fimMat.clone());
  ant.add(fimAnt); post.add(fimPost);
  S.add(ant, post);
  const postMats = [];
  post.traverse(o => { if (o.isMesh) postMats.push(o.material); });

  // ----- the cut face: the painted section, unlit like a slide under a microscope. The natural look is the base;
  // the stained look lies over it and fades in. -----
  const matNat = new THREE.MeshBasicMaterial({ map: tex('face:natural', 4), side: THREE.DoubleSide });
  const matNis = new THREE.MeshBasicMaterial({ map: tex('face:nissl', 4), side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
  S.add(mesh('face:nat', pkg.geometry('face:nat'), matNat), mesh('face:nis', pkg.geometry('face:nis'), matNis), mesh('oval:nat', pkg.geometry('oval:nat'), matNat), mesh('oval:nis', pkg.geometry('oval:nis'), matNis));
  // moist sheen for the natural look: a black layer that adds only its specular reflection
  const sheenMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.22, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.4 });
  S.add(mesh('sheen', pkg.geometry('sheen'), sheenMat));

  // ----- cell bodies (instanced sprites): the package holds [x, y, size, rotation, shade] per cell -----
  const quad = new THREE.PlaneGeometry(1, 1);
  const cellSets = {};
  for (const k of cellKinds) {
    const a = pkg.array(`cells:${k}`), n = a.length / 5;
    const mat = new THREE.MeshBasicMaterial({ map: tex(`sprite:${k}`), alphaTest: 0.02, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xffffff });
    const set = new InstSet(quad, mat, n, 14);
    for (let i = 0; i < n; i++) { const s = a[i * 5 + 2]; set.set(i, a[i * 5], a[i * 5 + 1], Z.cell + (k === 'glia' ? -0.001 : 0), s, s * (k === 'pyr' ? 1.15 : 1), 1, 0, 0, a[i * 5 + 3]); }
    set.flush(); S.add(set.mesh);
    set.mesh.raycast = () => {};   // tens of thousands of instances: ray tests (hover, labels) would cost far too much; the overlays and the cut face take the clicks
    cellSets[k] = { set, a, n };
    byName.set(`cells:${k}`, set.mesh);
  }
  const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color();
  let toned = -1;
  function toneCells(mix) {   // 0 natural .. 1 stained (quantised, so a fade does not rewrite every cell on every frame)
    const q = Math.round(mix * 12) / 12;
    if (q === toned) return;
    toned = q;
    for (const [k, { set, a, n }] of Object.entries(cellSets)) {
      cA.set(cellTone.natural[k]); cB.set(cellTone.nissl[k]); cC.copy(cA).lerp(cB, q);
      for (let i = 0; i < n; i++) set.mesh.setColorAt(i, cA.copy(cC).multiplyScalar(a[i * 5 + 4]));
      set.flush();
    }
  }
  toneCells(1);

  // ----- highlight overlays (invisible until highlighted; they carry the parts' names and clicks) -----
  for (const [key, color] of Object.entries(OVER_COLOURS)) S.add(mesh(`over:${key}`, pkg.geometry(`over:${key}`), glow(color)));

  // ----- fibre pathways -----
  const fibreData = {}, color = {};
  for (const f of fibres) {
    const mat = new THREE.MeshStandardMaterial({ color: f.color, emissive: f.color, emissiveIntensity: 0.55, roughness: 0.6, transparent: true, opacity: 0.8, depthWrite: false });
    const m = mesh(`fibre:${f.id}`, pkg.geometry(`fibre:${f.id}`), mat); m.visible = false; S.add(m);
    const a = pkg.array(`fibreSamples:${f.id}`), list = [];
    for (let i = 0; i < f.count; i++) { const pts = []; for (let j = 0; j < f.points; j++) { const o = (i * f.points + j) * 3; pts.push({ x: a[o], y: a[o + 1] }); } list.push(pts); }
    fibreData[f.id] = list; color[f.id] = f.color;
  }
  // signals running along the fibres (instanced beads)
  const NP = 22;
  const beads = new InstSet(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }), NP * pulseOrder.length, 14);
  pulseOrder.forEach((id, k) => { for (let j = 0; j < NP; j++) beads.color(k * NP + j, new THREE.Color(color[id]).lerp(new THREE.Color(0xffffff), 0.55).getHex()); });
  beads.flush(); S.add(beads.mesh);
  const beadPick = pulseOrder.map(id => Array.from({ length: NP }, (_, j) => ({ f: (j * 5 + 3) % fibreData[id].length, d: (j / NP) * 1.1 })));

  // ----- the slice marker (visible while the organ is whole) -----
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8a838, transparent: true, opacity: 0, depthTest: true });
  const ring = mesh('ring', pkg.geometry('ring'), ringMat); ring.visible = false; S.add(ring);

  // ----- parts: the package lists the objects of each, in the order a click must try them -----
  const parts = pkg.manifest.parts.map(p => {
    const part = { id: p.id, name: p.name };
    if (p.body) part.body = p.body;
    part.sources = p.sources; part.text = p.text;
    part.objects = p.objects.map(n => { const o = byName.get(n); if (!o) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${n} that is not in the package`); return o; });
    if (p.noFade) part.noFade = true;
    return part;
  });

  // ----- the look: stained or natural -----
  // In the first moments of step 2 the cut face is shown as it looks fresh, then it is stained (a fade). A place that
  // offers `looks` can be set by hand; that overrides the sequence.
  let stain = 1, stainGoal = 1, manualLook = false;
  function setLook(name) {
    if (name !== 'nissl' && name !== 'natural') return;
    manualLook = true; stainGoal = stain = name === 'nissl' ? 1 : 0; applyStain();
  }
  function applyStain() {
    setFade(matNis, stain);
    sheenMat.opacity = 1 - stain;
    sheenMat.visible = stain < 0.99;
    toneCells(stain);
  }
  applyStain();

  // ----- animation -----
  let po = 0, fibreOp = 0, turn = 0, born = -1, stepSeen = -1, stepAt = 0, wall = 0, lastClock = -1;
  const approach = (v, goal, d) => (v < goal ? Math.min(goal, v + d) : Math.max(goal, v - d));
  const qTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(PITCH, YAW, 0, 'XYZ')), qId = new THREE.Quaternion();
  const pivot = new THREE.Vector3(place.points.ca1Anchor[0], place.points.ca1Anchor[1], 0);
  const ease = x => x * x * (3 - 2 * x);
  function update(t, dt, state) {
    const si = state ? state.stepIndex : 0;
    // animations follow the real clock (not the frame time), so they take the same time on a slow screen
    const clock = typeof performance !== 'undefined' ? performance.now() / 1000 : wall;
    const d = lastClock < 0 ? 0 : Math.min(0.5, Math.max(0, clock - lastClock));
    lastClock = clock;
    wall += d;
    if (si !== stepSeen) { stepSeen = si; stepAt = wall; }
    // the first moments in the place show the slice head-on (as the zoom in from the brain arrives); then the solid turns and is whole
    const live = wall - (born < 0 ? (born = wall, 0) : born) > 1.4 || si !== 0;
    const whole = si === 0 && live;
    po = approach(po, whole ? 1 : 0, d * 0.9);
    turn = approach(turn, whole ? 1 : 0, d * 0.9);
    S.quaternion.copy(qId).slerp(qTurn, ease(turn));
    S.position.copy(pivot).sub(pivot.clone().applyQuaternion(S.quaternion));
    S.updateMatrixWorld(true);
    post.visible = po > 0.01;
    for (const m of postMats) setFade(m, po);
    ring.visible = po > 0.4 && si === 0; ringMat.opacity = ring.visible ? Math.min(1, (po - 0.4) * 2) : 0;
    // staining: in step 2 the fresh cut face first, then the stain; every other step shows the stained section
    if (!manualLook) {
      stainGoal = si === 1 ? (wall - stepAt > 2.2 ? 1 : 0) : 1;
      const was = stain;
      stain = approach(stain, stainGoal, d * 0.7);
      if (stain !== was) applyStain();
    }
    // the fibres appear in the circuit step (and stay faint in the last one)
    const fGoal = si === 3 ? 1 : si === 4 ? 0.4 : 0;
    fibreOp = approach(fibreOp, fGoal, d * 1.2);
    for (const id of pulseOrder) { const m = byName.get(`fibre:${id}`); m.visible = fibreOp > 0.01; setFade(m.material, 0.82 * fibreOp); }
    // beads: four waves in turn (perforant, mossy, Schaffer, CA1 to subiculum) in an 8 s loop, only in the circuit step
    const running = si === 3 && fibreOp > 0.5;
    const cyc = (wall * 0.8) % 8;
    pulseOrder.forEach((id, k) => {
      const smp = fibreData[id];
      for (let j = 0; j < NP; j++) {
        const i = k * NP + j;
        if (!running) { beads.hide(i); continue; }
        const b = beadPick[k][j], pr = (cyc - 2 * k - b.d * 0.6) / 1.7;
        if (pr < 0 || pr > 1) { beads.hide(i); continue; }
        const pts = smp[b.f], q = pr * (pts.length - 1), a = Math.floor(q), c = Math.min(pts.length - 1, a + 1), w = q - a;
        const s = 0.8 + 0.5 * Math.sin(Math.PI * pr);
        beads.set(i, pts[a].x + (pts[c].x - pts[a].x) * w, pts[a].y + (pts[c].y - pts[a].y) * w, Z.fibre + 0.01, s, s, s);
      }
    });
    beads.flush();
    // keep drawing while something moves or is about to
    const settling = Math.abs(po - (whole ? 1 : 0)) > 0.004 || Math.abs(fibreOp - fGoal) > 0.004 || (!manualLook && Math.abs(stain - stainGoal) > 0.004) || (si === 0 && !live) || (si === 1 && wall - stepAt < 2.4 && !manualLook);
    if (place) { place.animated = settling || running; place.pausable = running && !settling; }   // pausable: only the signals along the fibres move, and "Pause motion" may stop them
  }
  const api = { root, parts, update, setLook, get look() { return stain > 0.5 ? 'nissl' : 'natural'; }, info: { manifest: pkg.manifest } };
  if (typeof window !== 'undefined' && import.meta.env && import.meta.env.DEV) window.__hippocampus = api;   // a hook for the browser checks
  return api;
}
