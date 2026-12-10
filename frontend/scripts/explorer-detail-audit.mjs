// Measures how much detail every explorer place draws at its default pose, and how far the free camera can go compared with what is built.
// Task 0 of plans/PLAN-complete-detail.md: it replaces the "est." figures in section 6 of that plan.
// READ-ONLY: it builds each place in memory (the level packages come from public/explorer/levels/ or are baked in memory) and writes nothing.
// Run with vite-node (the generators import three.js and the level bake imports Vite's glob):
//   npx vite-node scripts/explorer-detail-audit.mjs [--only=id,id] [--view=1440x900] [--json]
// Step w6: it runs the detail pass first (engine/detail.js view, as engine.js drawScene does, until the choice settles) and reports three
// numbers: drawn (after the pass: only the form each instance uses, only live instances; quote this) and built (before it: today's old figure).
//   options: --detail=low|full (budget, default low), --pr=1 (pixel ratio the rule sees)
// For each place it prints: build time, draw calls, instances, triangles drawn (the number three.js would report: whole meshes that
// are inside the view, every live instance of them), triangles by level of detail, the nearest simplified thing (distance, real size of
// the distance, and how many pixels that thing is across), the reach of the free camera against the extent of what is built.
//
// What "simplified" means here is read from the three places in the code that have a level of detail, by their structure:
//   - kit/proteins.js LodSwitch: a mesh with userData.altGeometries whose current geometry is the first (low) one
//   - kit/neuronMesh.js spines: the group of nine instanced meshes (3 high, 3 middle, 1 low) and the points; middle and low are simplified
//   - levels/nucleus/runtime.js pores: the 48-triangle flat dimple instances (the full complex has 816 triangles)
//   - levels/chromatin/runtime.js: the camera more than 550 nm above the cut plane swaps every octamer and DNA turn for the low form
// A place with none of these has one form only ("no LOD"): then there is nothing simplified to measure at that pose. The script says
// when it finds no such structure rather than guess.
import * as THREE from 'three';
import { performance } from 'node:perf_hooks';
import * as registry from '../src/lib/explorer/registry.js';
import { loadLevelsForNode } from '../src/lib/explorer/levels/node.js';
import { createRng } from '../src/lib/explorer/rng.js';
import * as kit from '../src/lib/explorer/kit/index.js';
import * as LB from '../src/lib/explorer/labels.js';
import { FOV } from '../src/lib/explorer/transition.js';
import { VIEWS } from '../src/lib/explorer/places/layout.js';
import { pixelSize } from '../src/lib/explorer/kit/lod.js';
import { LAPTOP_BUDGET, SOFTWARE_BUDGET, detail } from '../src/lib/explorer/engine/detail.js';
import { trisOf, shown, isDrawn, instancesOf, totals, settle } from './explorer-detail-count.js';

const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1];
const [VW, VH] = (arg('view') || '1440x900').split('x').map(Number);
const only = arg('only') ? arg('only').split(',') : null;
const asJson = process.argv.includes('--json');
const detailMode = arg('detail') || 'low';
const PR = Number(arg('pr') || 1);   // pixel ratio: the detail rule reads the canvas height times this (the browser checks run at 1)
if (detailMode !== 'low' && detailMode !== 'full') throw new Error('--detail must be low or full');
const BUDGET = detailMode === 'low' ? SOFTWARE_BUDGET : LAPTOP_BUDGET;

await loadLevelsForNode();
const ORDER = ['brain', 'hippocampus', 'neurons', 'neuron', 'dendrite', 'synapse', 'actionPotential', 'membrane', 'ampa', 'neuronCell', 'transport', 'mitochondrion', 'nucleus', 'chromatin', 'nucleosome', 'dna'];
const ids = (only || ORDER).filter(id => registry.get(id));

const fmt = x => (x >= 1e6 ? `${(x / 1e6).toFixed(2)} M` : x >= 1e3 ? `${(x / 1e3).toFixed(1)} k` : `${Math.round(x)}`);
// a length in metres, in a readable unit
const real = m => {
  if (!(m > 0)) return '-';
  const [f, u] = m < 1e-6 ? [1e-9, 'nm'] : m < 1e-3 ? [1e-6, 'µm'] : m < 1e-1 ? [1e-3, 'mm'] : m < 1 ? [1e-2, 'cm'] : [1, 'm'];
  return `${(m / f).toPrecision(3)} ${u}`;
};

async function measure(id) {
  const p = registry.get(id);
  const unit = VIEWS[id] ? VIEWS[id].unit : NaN;
  const aspect = VW / VH;
  const t0 = performance.now();
  const built = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const buildMs = performance.now() - t0;
  const scene = new THREE.Scene(); scene.add(built.root);
  const pose = LB.defaultPose(p, aspect, aspect), d0 = pose.pos.distanceTo(pose.target);
  const cam = new THREE.PerspectiveCamera(FOV, aspect, d0 * 1e-4, d0 * 1e4);
  cam.position.copy(pose.pos); cam.lookAt(pose.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  // one frame the way the engine does it: update with the camera, then view; then the numbers as built (no detail choice yet: today's old figure)
  try { built.update(0, 0, null, cam); } catch (e) { console.error(`${id}: update failed: ${e.message}`); }
  if (built.view) built.view(cam);
  scene.updateMatrixWorld(true);
  const mkFrustum = () => { cam.updateMatrixWorld(); return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); };
  let frustum = mkFrustum();
  const builtTotals = totals(built.root, frustum, false);
  // then the detail pass, as engine.js drawScene does it, until the choice settles; the budget of the chosen detail mode applies
  detail.setBudget(BUDGET);
  await new Promise(r => setTimeout(r, 400));   // let a level's on-demand chunks arrive (nucleosome link atoms import their generator), as the browser has by its first drawn frame
  let passes = 0;
  try { passes = settle(detail, built, cam, { fov: FOV, viewPx: VH * PR }); } catch (e) { console.error(`${id}: detail pass failed: ${e.message}`); }
  scene.updateMatrixWorld(true);
  frustum = mkFrustum();
  const submittedTotals = totals(built.root, frustum, false);   // after the pass, scale-0 instances included: what three.js's renderer.info counts

  const res = { id, unit, buildMs, passes, built: builtTotals, submitted: submittedTotals, overBudget: detail.overBudget, calls: 0, instances: 0, tris: 0, byLod: {}, simp: null, notes: [] };
  const addLod = (k, n) => { res.byLod[k] = (res.byLod[k] || 0) + n; };
  const ext = new THREE.Box3(), extI = new THREE.Box3(), box = new THREE.Box3(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  const bs = new THREE.Sphere();
  // nearest simplified thing: distance from the camera to the centre, minus nothing (the pixel size uses the centre distance)
  const simp = { dist: Infinity, sizeUnits: 0, what: '' };
  const noteSimplified = (what, pos, sizeUnits) => { const d = pos.distanceTo(cam.position); if (d < simp.dist) { simp.dist = d; simp.sizeUnits = sizeUnits; simp.what = what; } };
  // instance matrices that are drawn (the first `count`, scale not zero)
  const eachInstance = (m, fn) => {
    const a = m.instanceMatrix.array, n = Math.min(m.count, a.length / 16);
    for (let i = 0; i < n; i++) {
      _m.fromArray(a, i * 16);
      _m.decompose(_p, _q, _s);
      if (_s.x * _s.y * _s.z === 0) continue;
      fn(i, _p, _s);
    }
  };
  const world = m => m.matrixWorld;
  // spine group: nine instanced meshes plus the points
  let spineGroup = null;
  built.root.traverse(o => { if (o.isGroup && o.children.length === 10 && o.children.slice(0, 9).every(c => c.isInstancedMesh) && o.children[9].isPoints) spineGroup = o; });
  const spineRole = new Map();
  if (spineGroup) spineGroup.children.slice(0, 9).forEach((m, i) => spineRole.set(m, i < 3 ? 'spine high' : i < 6 ? 'spine middle' : 'spine low'));

  built.root.traverse(o => {
    if (!isDrawn(o, frustum)) return;
    const per = trisOf(o.geometry);
    const inst = instancesOf(o, true);
    if (o.isInstancedMesh && inst === 0) return;
    res.calls++; res.instances += o.isInstancedMesh ? inst : 0;
    const t = per * inst; res.tris += t;
    // extent of what is built (flat backdrop quads are not part of a level's geometry)
    const flatBackdrop = !o.isInstancedMesh && o.userData && o.userData.noPick && per <= 12;
    if (!flatBackdrop && o.geometry.attributes.position) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.isInstancedMesh) {
        eachInstance(o, (i, pos, sc) => { bs.copy(o.geometry.boundingSphere); const r = bs.radius * Math.max(sc.x, sc.y, sc.z); _p.applyMatrix4(world(o)); for (const e of [ext, extI]) { e.expandByPoint(_s.copy(_p).addScalar(r)); e.expandByPoint(_s.copy(_p).addScalar(-r)); } });
      } else ext.union(box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    }
    // level of detail
    const alt = o.userData && o.userData.altGeometries;
    if (alt) {
      const low = o.geometry === alt[0];
      addLod(low ? 'simplified' : 'full', t);
      if (low) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const r = o.geometry.boundingSphere.radius; if (o.isInstancedMesh) eachInstance(o, (i, pos, sc) => noteSimplified('LodSwitch protein', _p.copy(pos).applyMatrix4(world(o)), 2 * r * Math.max(sc.x, sc.y, sc.z))); else noteSimplified('LodSwitch protein', _p.setFromMatrixPosition(o.matrixWorld), 2 * r); }
      return;
    }
    if (spineRole.has(o)) {
      const role = spineRole.get(o); addLod(role === 'spine high' ? 'full' : 'simplified', t);
      if (role !== 'spine high') { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const r = o.geometry.boundingSphere.radius; eachInstance(o, (i, pos, sc) => noteSimplified(role, pos, 2 * r * Math.max(sc.x, sc.y, sc.z))); }
      return;
    }
    if (id === 'nucleus' && o.isInstancedMesh && per === 48) {   // the flat pore dimples
      addLod('simplified', t); const r = o.geometry.boundingSphere.radius;
      eachInstance(o, (i, pos) => noteSimplified('pore dimple', pos, 2 * r));
      return;
    }
    if (id === 'nucleus' && o.isInstancedMesh && per === 816) { addLod('full', t); return; }   // the pore complex
    addLod('one form', t);
  });
  if (id === 'chromatin') {
    // the octamer / DNA-turn swap is by camera height above the cut plane (see the header); every nucleosome is simplified relative to the nucleosome level either way
    res.notes.push(`low form of the octamer and DNA turns ${cam.position.z > 550 ? 'IS' : 'is not'} used at the default pose (camera z = ${cam.position.z.toFixed(0)} nm, switch above 550)`);
  }
  // reach of the free camera: engine/freecam.js bounds(): nav.bounds, else a sphere round the default target
  const eff = LB.effMax(p, aspect, false);
  let reachR, reachKind;
  if (p.nav && p.nav.bounds) {
    const b = p.nav.bounds;
    if (b.min && b.max) { reachR = new THREE.Vector3(...b.min).distanceTo(new THREE.Vector3(...b.max)) / 2; reachKind = 'nav.bounds box'; }
    else { reachR = b.radius; reachKind = 'nav.bounds sphere'; }
  } else { reachR = p.parent ? eff * 1.2 : eff; reachKind = p.parent ? 'default 1.2 x effMax' : 'default effMax'; }
  const tgt = new THREE.Vector3(...p.camera.target);
  const half = ext.isEmpty() ? new THREE.Vector3() : ext.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  // how far the built geometry reaches from the default target in the worst direction, and its largest half side
  const far = ext.isEmpty() ? 0 : Math.max(...[ext.min, ext.max].flatMap(v => [0, 1, 2].map(k => Math.abs(v.getComponent(k) - tgt.getComponent(k)))));
  res.reach = { r: reachR, kind: reachKind, effMax: eff, d0 };
  const halfI = extI.isEmpty() ? new THREE.Vector3() : extI.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  res.extent = { half: Math.max(half.x, half.y, half.z), halfInst: Math.max(halfI.x, halfI.y, halfI.z), far, size: ext.isEmpty() ? [0, 0, 0] : ext.getSize(new THREE.Vector3()).toArray() };
  if (simp.dist < Infinity) {
    const px = simp.sizeUnits / pixelSize(simp.dist, FOV, VH);
    res.simp = { what: simp.what, dist: simp.dist, distM: simp.dist * unit, px, sizePx: px };
  }
  res.cam = { d0, unit };
  // dispose what we built (the next place needs the memory)
  built.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  detail.clear();
  return res;
}

const out = [];
for (const id of ids) {
  const r = await measure(id);
  out.push(r);
  console.error(`done ${id} (${r.buildMs.toFixed(0)} ms)`);
}
for (const r of out) r.drawn = { calls: r.calls, instances: r.instances, tris: r.tris };   // the budget comparison uses drawn
if (asJson) { console.log(JSON.stringify(out, null, 1)); process.exit(0); }

const lodCell = r => Object.entries(r.byLod).map(([k, v]) => `${k} ${fmt(v)}`).join(', ');
console.log(`Detail audit at the default pose, ${VW}x${VH}, fov ${FOV} degrees (three.js counting: whole meshes inside the view, every instance of them).\n`);
console.log(`detail: ${detailMode} (${detailMode === 'low' ? 'software' : 'laptop'} budget ${BUDGET.triangles / 1e3}k triangles, ${BUDGET.drawCalls} draw calls)\n`);
console.log('drawn = after the detail pass (what the browser draws; the figure to quote); submitted = after the pass but counting instances hidden by scale 0 (what renderer.info (so __explorer.info()) reports); built = before the pass (the old figure, every form of every instance).\n');
console.log('| place | build | draw calls (drawn / built) | instances (drawn / built) | triangles drawn | triangles submitted | triangles built | vs budget (drawn) | by level of detail | nearest simplified (distance, apparent size) |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const r of out) {
  const s = r.simp ? `${real(r.simp.distM)} (${r.simp.dist.toPrecision(3)} units), ${r.simp.what} ${r.simp.px.toFixed(0)} px across` : 'none found';
  console.log(`| ${r.id} | ${(r.buildMs / 1000).toFixed(1)} s | ${r.calls} / ${r.built.calls} | ${fmt(r.instances)} / ${fmt(r.built.instances)} | ${fmt(r.tris)} | ${fmt(r.submitted.tris)} | ${fmt(r.built.tris)} | ${r.tris > BUDGET.triangles || r.calls > BUDGET.drawCalls ? 'OVER' : 'ok'} (${(100 * r.tris / BUDGET.triangles).toFixed(0)}% tris, ${(100 * r.calls / BUDGET.drawCalls).toFixed(0)}% calls) | ${lodCell(r)} | ${s} |`);
}
console.log('\n| place | unit | camera reach (radius) | kind | built extent (largest half side), all meshes | same, instanced molecules only | farthest built point from the default target | reach / extent |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of out) {
  const e = r.extent.half, rr = r.reach.r;
  console.log(`| ${r.id} | ${r.unit} m | ${real(rr * r.unit)} (${rr.toPrecision(3)} u) | ${r.reach.kind} | ${real(e * r.unit)} (${e.toPrecision(3)} u) | ${r.extent.halfInst > 0 ? real(r.extent.halfInst * r.unit) : '-'} | ${real(r.extent.far * r.unit)} | ${e > 0 ? (rr / e).toFixed(1) : '-'} |`);
}
for (const r of out) if (r.overBudget) console.log(`\nnote ${r.id}: the detail groups' demand is over the ${detailMode} budget (detail.overBudget)`);
for (const r of out) for (const n of r.notes) console.log(`\nnote ${r.id}: ${n}`);
process.exit(0);
