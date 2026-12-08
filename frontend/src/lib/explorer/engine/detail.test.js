import { describe, it, expect, vi } from 'vitest';
import { createDetail, evaluate } from './detail.js';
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

describe('bounds contract', () => {
  // Task 3 adds nav.bounds to every place (PLAN-complete-detail.md S6, rule 5) and turns this on: every registered place declares
  // `nav.bounds` (a { min, max } box or a { radius } sphere in its own units) with a comment where its built extent ends, and the bounds
  // are not larger than the built extent plus the tile margin. Until then no place declares one, so this stays a todo.
  it.todo('every place declares nav.bounds (Task 3 turns this on)');
  it.todo('every place\'s bounds are inside its built extent plus a tile margin (Task 3)');
});
