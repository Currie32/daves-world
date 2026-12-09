import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import * as registry from '../registry.js';
import '../places/index.js';
import { loadLevelsForNode } from '../levels/node.js';
import { createRng } from '../rng.js';
import * as kit from '../kit/index.js';
import { createDetail, evaluate, budgetFromUrl, LAPTOP_BUDGET, SOFTWARE_BUDGET } from './detail.js';
import { switchDistance, DITHER, HYSTERESIS } from '../kit/lod.js';

const CTX = { fov: 35, viewPx: 900 };
// a line of 100 instances along x, 10 units apart, each 2 units across
const line = (extra = {}) => ({ name: 'line', count: 100, positions: Float32Array.from({ length: 300 }, (_, i) => (i % 3 === 0 ? (i / 3) * 10 : 0)), thresholds: (fov, px) => [switchDistance(2, 1, fov, px)], triangles: [250, 100], featureSize: 2, ...extra });

describe('detail: the pixel rule per instance', () => {
  it('every instance nearer than the switch distance is at full detail, from any camera position', () => {
    const g = line(), T = switchDistance(2, 1, CTX.fov, CTX.viewPx);
    let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let s = 0; s < 200; s++) {
      const cam = { x: rnd() * 1200 - 100, y: (rnd() - 0.5) * 2 * T, z: (rnd() - 0.5) * 2 * T };
      const r = evaluate(g, cam, CTX);
      for (let i = 0; i < g.count; i++) if (Math.hypot(i * 10 - cam.x, cam.y, cam.z) < T) expect(r.lods[i]).toBe(0);
      if (r.nearestSimplified !== null) expect(r.nearestSimplified).toBeGreaterThanOrEqual(T);
    }
  });
  it('is per instance: standing next to one far from the middle gives full detail there and simplified elsewhere', () => {
    const g = line({ thresholds: [30] });
    const r = evaluate(g, { x: 800, y: 0, z: 5 }, CTX);
    expect(r.lods[80]).toBe(0);
    expect(r.lods[0]).toBe(1);
    expect(r.counts[0] + r.counts[1]).toBe(100);
    expect(r.triangles).toBe(r.counts[0] * 250 + r.counts[1] * 100);
    expect(r.nearestSimplified).toBeGreaterThanOrEqual(30);
  });
  it('radius counts: the distance is to the surface', () => {
    const g = { name: 'big', count: 1, positions: Float32Array.of(100, 0, 0), radius: 80, thresholds: [30], triangles: [10, 1] };
    expect(evaluate(g, { x: 0, y: 0, z: 0 }, CTX).lods[0]).toBe(0);    // 20 from the surface
    expect(evaluate(g, { x: -60, y: 0, z: 0 }, CTX).lods[0]).toBe(1);  // 80 from the surface
  });
  it('hysteresis and dither: no flicker at the threshold', () => {
    const g = line({ thresholds: [100] });
    let prev = null; const flips = [];
    for (let x = 0; x < 400; x += 0.25) {   // the camera slides out and back along x past instance 0 (at the origin)
      for (const dir of [1]) { const r = evaluate({ ...g, count: 1 }, { x: dir * x, y: 0, z: 0 }, CTX, prev); if (prev && r.lods[0] !== prev[0]) flips.push(x); prev = r.lods; }
    }
    expect(flips.length).toBe(1);                               // one switch going out
    expect(flips[0]).toBeGreaterThanOrEqual(100);
    expect(flips[0]).toBeLessThanOrEqual(100 * (1 + DITHER) * (1 + HYSTERESIS) + 0.5);
    for (let x = 400; x > 0; x -= 0.25) { const r = evaluate({ ...g, count: 1 }, { x, y: 0, z: 0 }, CTX, prev); if (r.lods[0] !== prev[0]) flips.push(x); prev = r.lods; }
    expect(flips.length).toBe(2);                               // and one back, exactly at the threshold
    expect(flips[1]).toBeLessThanOrEqual(100.25);
    expect(flips[1]).toBeGreaterThanOrEqual(99.75);
  });
  it('a lower render height moves the thresholds nearer (the quality tuner)', () => {
    const g = line();
    const far = evaluate(g, { x: -2000, y: 0, z: 0 }, { fov: 35, viewPx: 900 }), low = evaluate(g, { x: -2000, y: 0, z: 0 }, { fov: 35, viewPx: 450 });
    expect(far.counts[1]).toBe(0);
    expect(low.counts[1]).toBe(100);
    expect(low.nearestSimplified).toBeGreaterThanOrEqual(switchDistance(2, 1, 35, 450));
  });
  it('reports how many pixels the nearest simplified feature spans (about the error allowed, at the switch)', () => {
    const g = line({ count: 1, positions: Float32Array.of(0, 0, 0) });
    const T = switchDistance(2, 1, 35, 900);
    const r = evaluate(g, { x: T * 1.5, y: 0, z: 0 }, CTX);
    expect(r.nearestSimplifiedPx).toBeLessThan(1);
    expect(r.nearestSimplifiedPx).toBeGreaterThan(0.5);
  });
});

describe('detail: the per-frame owner', () => {
  const cam = (x = 0) => ({ position: { x, y: 0, z: 0 } });
  it('with nothing registered view() does nothing and stats() is empty', () => {
    const d = createDetail();
    d.view(cam(), { ...CTX, owner: null });
    expect(d.stats().groups).toEqual([]);
    expect(d.stats().triangles).toBe(0);
    expect(d.overBudget).toBe(false);
  });
  it('calls apply only when something changed, and totals the triangles', () => {
    const d = createDetail(), apply = vi.fn();
    d.register(line({ thresholds: [100], apply }));
    d.view(cam(0), CTX); d.view(cam(0), CTX);
    expect(apply).toHaveBeenCalledTimes(1);   // the first frame moved some from the default level 0
    d.view(cam(0.001), CTX);
    expect(apply).toHaveBeenCalledTimes(1);
    d.view(cam(1000), CTX);
    expect(apply).toHaveBeenCalledTimes(2);
    const s = d.stats();
    expect(s.groups[0].perLod[0] + s.groups[0].perLod[1]).toBe(100);
    expect(s.triangles).toBe(s.groups[0].perLod[0] * 250 + s.groups[0].perLod[1] * 100);
  });
  it('sets overBudget, tells the tuner once, and never drops full detail near the camera', () => {
    const d = createDetail(), over = vi.fn();
    d.setBudget({ triangles: 1000 });
    d.onOverBudget(over);
    d.register(line({ thresholds: [20] }));
    d.view(cam(0), CTX); d.view(cam(1), CTX); d.view(cam(2), CTX);
    expect(d.overBudget).toBe(true);
    expect(over).toHaveBeenCalledTimes(1);
    expect(d.stats().groups[0].perLod[0]).toBeGreaterThan(0);   // the instances within 20 of the camera are still full
    d.setBudget({ triangles: 1e9 });
    d.view(cam(3), CTX);
    expect(d.overBudget).toBe(false);
  });
  it('a group with an owner is evaluated only for that owner\'s scene', () => {
    const d = createDetail(), a = {}, b = {}, apply = vi.fn();
    d.register(line({ apply, thresholds: [100] }), a);
    d.view(cam(2000), { ...CTX, owner: b });
    expect(apply).not.toHaveBeenCalled();
    d.view(cam(2000), { ...CTX, owner: a });
    expect(apply).toHaveBeenCalled();
  });
  it('probes appear in stats (tiles ready and pending)', () => {
    const d = createDetail();
    d.addProbe('tiles', () => ({ ready: 3, pending: 1 }));
    d.addProbe('broken', () => { throw new Error('x'); });
    expect(d.stats().probes.tiles).toEqual({ ready: 3, pending: 1 });
    expect(d.stats().probes.broken.error).toBe('x');
  });
  it('rejects a group that cannot work', () => {
    const d = createDetail();
    expect(() => d.register({ name: 'a', count: 1, thresholds: [1] })).toThrow();
    expect(() => d.register({ count: 1 })).toThrow();
  });
});

// the box of what a place draws at build time (meshes, and the drawn instances of instanced meshes; flat backdrop quads are left out)
function builtExtent(p) {
  const built = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  try { built.update(0, 0, null, null); } catch { /* a place that needs a camera is measured as built */ }
  built.root.updateMatrixWorld(true);
  const ext = new THREE.Box3(), box = new THREE.Box3(), m = new THREE.Matrix4();
  const shown = o => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
  built.root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !shown(o)) return;
    if (!o.isInstancedMesh && o.userData && o.userData.noPick && (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) <= 36) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (!o.isInstancedMesh) { ext.union(box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); return; }
    const a = o.instanceMatrix.array, n = Math.min(o.count, a.length / 16);
    for (let i = 0; i < n; i++) {
      const e = i * 16;
      if (!(a[e] || a[e + 1] || a[e + 2]) && !(a[e + 4] || a[e + 5] || a[e + 6])) continue;   // a hidden instance
      m.fromArray(a, e).premultiply(o.matrixWorld);
      ext.union(box.copy(o.geometry.boundingBox).applyMatrix4(m));
    }
  });
  if (built.dispose) built.dispose();
  return ext.isEmpty() ? null : ext;
}
// nav.bounds as a box: a { min, max } box, or a { radius } sphere round `center` (default: the place's own target)
function boundsBox(p) {
  const b = p.nav && p.nav.bounds;
  if (b.min && b.max) return new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
  const c = new THREE.Vector3(...(b.center || p.camera.target));
  return new THREE.Box3(c.clone().subScalar(b.radius), c.clone().addScalar(b.radius));
}
// Places whose bounds run past what they build, measured by this test (bounds vs built, in the place's own units). Most are the camera side
// (+z, in front of a cut-open place): the bounds are the camera's reach, which the built geometry has to grow to (the "continued geometry" steps
// of PLAN-complete-detail.md section 5, step 11 and the per-level continued-geometry steps). Each is listed so a fix removes it: a place that
// passes while listed here fails the test, so the list cannot go stale. Never loosen the 25% margin.
const KNOWN_EXCEPTIONS = {
  brain: 'z: bounds 0.0..31.0, built -0.2..2.9',
  chromatin: 'z: bounds -156.0..860.0, built -155.0..4.2',
  dna: 'x: -240..240 vs built -77.5..74.1; y: -58..58 vs -28.5..28.8; z: -205..205 vs -22.4..22.1',
  hippocampus: 'x: -30.3..29.7 vs -7.8..5.8; y: -30.6..29.4 vs -6.8..5.0; z: -30..30 vs -18.4..0.0',
  mitochondrion: 'x: -395..395 vs -26.4..27.2; y: -395..395 vs -73.9..73.6; z: -395..395 vs -27.0..0.1',
  nucleosome: 'z: -640..640 vs -652.4..173.3',
  nucleus: 'x: -3250..3250 vs -549.7..504.1; y: -3250..3250 vs -532.8..538.1; z: -3250..3250 vs -489.6..64.6',
  neurons: 'z: -4.0..44.0 vs -3.4..3.1',
  neuron: 'z: -250..2250 vs -214.7..140.9',
  dendrite: 'z: -3.3..28.0 vs -2.8..2.9',
  synapse: 'z: -5.7..22.0 vs -4.9..3.8',
  actionPotential: 'z: -3.5..12.0 vs -3.0..0.0',
  membrane: 'z: -5.6..27.0 vs -4.8..2.5',
  ampa: 'x: -8.0..14.5 vs -6.9..6.7; z: -5.2..34.0 vs -4.5..2.4',
};

describe('bounds contract', () => {
  // Every registered place declares `nav.bounds` (a { min, max } box or a { radius } sphere in its own units) with a comment where its
  // built extent ends, and the bounds lie inside the built extent plus a margin of 25% of the bounds' size.
  beforeAll(async () => { await loadLevelsForNode(); }, 600000);
  it('every place declares nav.bounds', () => {
    const all = registry.all();
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      const b = p.nav && p.nav.bounds;
      expect(b, p.id).toBeTruthy();
      expect(!!(b.min && b.max) || b.radius > 0, p.id).toBe(true);
    }
  });
  it('every place\'s bounds are inside its built extent plus a margin of 25% of the bounds size', () => {
    const bad = [];
    for (const p of registry.all()) {
      const ext = builtExtent(p); if (!ext) { bad.push(`${p.id}: nothing built`); continue; }
      const bb = boundsBox(p), size = bb.getSize(new THREE.Vector3()), line = [];
      for (const [k, a] of [['x', 'x'], ['y', 'y'], ['z', 'z']]) {
        const slack = 0.25 * size[a];
        const lo = ext.min[a] - slack - bb.min[a], hi = bb.max[a] - (ext.max[a] + slack);   // positive = past the allowed
        if (lo > 1e-6 || hi > 1e-6) line.push(`${k}: bounds ${bb.min[a].toFixed(1)}..${bb.max[a].toFixed(1)}, built ${ext.min[a].toFixed(1)}..${ext.max[a].toFixed(1)}`);
      }
      if (line.length && !KNOWN_EXCEPTIONS[p.id]) bad.push(`${p.id} (${line.join('; ')})`);
      if (!line.length && KNOWN_EXCEPTIONS[p.id]) bad.push(`${p.id} now passes: remove it from KNOWN_EXCEPTIONS`);
    }
    expect(bad).toEqual([]);
  }, 600000);
});

describe('detail: the software-check switch', () => {
  it('budgetFromUrl gives the software budget for ?detail=low only', () => {
    expect(budgetFromUrl('?detail=low')).toEqual({ triangles: 4e5, drawCalls: 100 });
    expect(budgetFromUrl('?nav=x&detail=low#brain')).toEqual(SOFTWARE_BUDGET);
    expect(budgetFromUrl('')).toBeNull();
    expect(budgetFromUrl(undefined)).toBeNull();
    expect(budgetFromUrl('?detail=lowish')).toBeNull();
    expect(budgetFromUrl('?detail=full')).toBeNull();
  });
  it('createDetail defaults to the laptop budget with no location', () => {
    expect(createDetail().getBudget()).toEqual(LAPTOP_BUDGET);
  });
});
