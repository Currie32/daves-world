import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as NAV from './nav.js';
import { FOV } from './transition.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// places span 1 cm down to 0.1 nm: the maths must not care what the unit is
const SCALES = [1e-2, 1e-3, 1e-5, 1e-7, 1e-9, 1e-10];

function cam(pos, target, aspect = 1.6) {
  const c = new THREE.PerspectiveCamera(FOV, aspect, 1e-14, 1e6);
  c.position.copy(pos); c.lookAt(target); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
}
const ndcOf = (c, p) => p.clone().project(c);

describe('dolly toward the point under the cursor', () => {
  for (const s of SCALES) {
    it(`keeps the point at the same screen position, at scale ${s}`, () => {
      const pos = V(0.3 * s, 0.2 * s, 5 * s), target = V(0, 0, 0);
      const c0 = cam(pos, target);
      // a point under an off-centre cursor, 3 scale-units away along that ray
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(0.55, -0.4), c0);
      const point = ray.ray.at(3 * s, new THREE.Vector3());
      let p = pos.clone();
      const before = ndcOf(c0, point);
      for (let n = 0; n < 12; n++) p = NAV.dollyLog(p, point, NAV.wheelToLog(-100), 0);   // 12 notches in
      const after = ndcOf(cam(p, p.clone().add(target.clone().sub(pos))), point);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
      // 15% of the distance per notch, exponentially
      expect(p.distanceTo(point) / pos.distanceTo(point)).toBeCloseTo(Math.pow(0.85, 12), 9);
    });
    it(`stops short of the surface and zooms out without limit, at scale ${s}`, () => {
      const point = V(0, 0, 0), pos = V(0, 0, 4 * s);
      let p = pos.clone();
      for (let n = 0; n < 200; n++) p = NAV.dollyLog(p, point, NAV.wheelToLog(-100), 0.5 * s);
      expect(p.distanceTo(point)).toBeCloseTo(0.5 * s, 12);
      for (let n = 0; n < 60; n++) p = NAV.dollyLog(p, point, NAV.wheelToLog(100), 0.5 * s);
      expect(p.distanceTo(point)).toBeGreaterThan(1000 * s);
    });
  }
  it('a notch out undoes a notch in', () => {
    const point = V(1, 2, 3), pos = V(5, 6, 9);
    const q = NAV.dollyLog(NAV.dollyLog(pos, point, NAV.wheelToLog(-100)), point, NAV.wheelToLog(100));
    expect(q.distanceTo(pos)).toBeLessThan(1e-12);
  });
  it('a pinch is stronger per pixel than a wheel', () => {
    expect(NAV.wheelToLog(-10, true)).toBeGreaterThan(NAV.wheelToLog(-10, false));
  });
});

describe('orbit and pan', () => {
  for (const s of SCALES) {
    it(`orbiting about a point keeps it where it is on screen, at scale ${s}`, () => {
      const pos = V(2 * s, 1 * s, 6 * s), target = V(0, 0, 0);
      const c0 = cam(pos, target);
      const pivot = new THREE.Raycaster(); pivot.setFromCamera(new THREE.Vector2(-0.3, 0.45), c0);
      const P = pivot.ray.at(4 * s, new THREE.Vector3());
      const before = ndcOf(c0, P);
      const o = NAV.orbit(pos, target, P, 0.9, -0.4);
      const after = ndcOf(cam(o.pos, o.target), P);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
      expect(o.pos.distanceTo(P)).toBeCloseTo(pos.distanceTo(P), 12 + Math.round(-Math.log10(s)) * 0);
    });
    it(`panning moves the point under the pointer with the pointer, at scale ${s}`, () => {
      const pos = V(0, 0, 8 * s), target = V(0, 0, 0), W = 900;
      const c0 = cam(pos, target, 1);
      const P = V(0.7 * s, -0.2 * s, 0);
      const depth = pos.z - P.z;
      const n0 = ndcOf(c0, P);
      const r = NAV.pan(pos, target, 120, -40, depth, W);
      const n1 = ndcOf(cam(r.pos, r.target, 1), P);
      expect((n1.x - n0.x) * W / 2).toBeCloseTo(120, 3);          // 120 px right
      expect((n1.y - n0.y) * W / 2).toBeCloseTo(40, 3);           // 40 px up on screen (positive ndc y is up)
    });
  }
  it('dragging down moves the camera up and drag right turns the scene right', () => {
    const pos = V(0, 0, 10), target = V(0, 0, 0), P = V(0, 0, 0);
    const down = NAV.orbit(pos, target, P, 0, 0.3);
    expect(down.pos.y).toBeGreaterThan(0);
    const right = NAV.orbit(pos, target, P, -0.3, 0);   // yaw is negative for a drag to the right
    expect(right.pos.x).toBeLessThan(0);
  });
  it('the view never goes past the poles', () => {
    let pos = V(0, 0, 10), target = V(0, 0, 0);
    for (let k = 0; k < 40; k++) { const o = NAV.orbit(pos, target, target, 0.1, 0.3); pos = o.pos; target = o.target; }
    expect(Math.abs(NAV.pitchOf(pos, target))).toBeLessThanOrEqual(NAV.ELEV_MAX + 1e-9);
    expect(Number.isFinite(pos.x + pos.y + pos.z)).toBe(true);
  });
});

describe('scale-adaptive speed and clip planes', () => {
  it('flies in proportion to the distance to the nearest surface', () => {
    for (const s of SCALES) {
      expect(NAV.flySpeed(200 * s, 1000 * s) / NAV.flySpeed(100 * s, 1000 * s)).toBeCloseTo(2, 9);
      expect(NAV.flySpeed(100 * s, 1000 * s, true) / NAV.flySpeed(100 * s, 1000 * s)).toBeCloseTo(3, 9);
    }
  });
  it('has a floor and a ceiling', () => {
    expect(NAV.flySpeed(0, 100)).toBeGreaterThan(0);
    expect(NAV.flySpeed(1e9, 100)).toBeLessThanOrEqual(80);
  });
  it('flyStep moves along the view direction', () => {
    const t = NAV.flyStep(V(0, 0, 5), V(0, 0, 0), { f: 1, r: 0, u: 0 }, 2, 0.5);
    expect(t.z).toBeCloseTo(-1, 12);
    expect(Math.abs(t.x) + Math.abs(t.y)).toBeLessThan(1e-12);
  });
  it('near follows the nearest surface and far keeps a usable depth ratio', () => {
    for (const s of SCALES) {
      const a = NAV.clipPlanes(1 * s, 40 * s, 135 * s), b = NAV.clipPlanes(1e-4 * s, 40 * s, 135 * s);
      expect(a.near / (0.05 * s)).toBeCloseTo(1, 9);
      expect(b.near).toBeLessThan(a.near);
      expect(b.far / b.near).toBeLessThanOrEqual(NAV.MAX_RATIO * 1.0000001);
      expect(a.far).toBeGreaterThan(a.near * 10);
    }
  });
});

describe('soft bounds', () => {
  it('is zero inside and points back inside outside (sphere and box)', () => {
    const sph = { center: V(0, 0, 0), radius: 10 };
    expect(NAV.overshoot(V(3, 0, 0), sph).length()).toBe(0);
    const o = NAV.overshoot(V(15, 0, 0), sph);
    expect(o.x).toBeCloseTo(-5, 12);
    const box = { min: V(-1, -1, -1), max: V(1, 1, 1) };
    expect(NAV.overshoot(V(3, 0, 0.5), box).x).toBeCloseTo(-2, 12);
    expect(NAV.overshoot(V(0.5, 0.5, 0.5), box).length()).toBe(0);
  });
  it('the spring returns about 95% in a second, never overshooting', () => {
    const sph = { center: V(0, 0, 0), radius: 10 };
    let p = V(40, 0, 0);
    for (let k = 0; k < 60; k++) p.add(NAV.springBack(NAV.overshoot(p, sph), 1 / 60));
    expect(p.x).toBeGreaterThanOrEqual(10);
    expect(p.x).toBeLessThan(10 + 30 * 0.06);
  });
  it('pushes out of a solid in about 0.3 s and not at all outside it', () => {
    const p = V(0, -1, 0);   // a solid below the plane y = 0 (signed distance = y), the camera one unit inside
    for (let k = 0; k < 18; k++) p.add(NAV.pushOut(p.y, V(0, 1, 0), 1 / 60));   // 0.3 s
    expect(p.y).toBeGreaterThan(-0.05);
    expect(p.y).toBeLessThan(0.2);
    expect(NAV.pushOut(0.5, V(0, 1, 0), 0.016).length()).toBe(0);
  });
});

describe('seeing a child', () => {
  it('apparent size grows as the camera approaches and is a fraction of the view height', () => {
    const far = NAV.apparentSize(20, 1), near = NAV.apparentSize(4, 1);
    expect(near).toBeGreaterThan(far);
    expect(NAV.apparentSize(0.5, 1)).toBe(2);
    // a sphere of radius d*tan(fov/2) fills the view height
    const r = Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
    expect(NAV.apparentSize(1, r)).toBeGreaterThan(0.9);
  });
  it('is scale free', () => {
    for (const s of SCALES) expect(NAV.apparentSize(5 * s, 1 * s)).toBeCloseTo(NAV.apparentSize(5, 1), 9);
  });
  it('centrality: the ray must hit the sphere; the middle scores higher than the edge', () => {
    const o = V(0, 0, 10), c = V(0, 0, 0);
    const mid = NAV.raySphere(o, V(0, 0, -1), c, 1);
    const edgeDir = V(Math.sin(Math.asin(0.09)), 0, -Math.cos(Math.asin(0.09))).normalize();
    const edge = NAV.raySphere(o, edgeDir, c, 1);
    const miss = NAV.raySphere(o, V(0.5, 0, -1).normalize(), c, 1);
    expect(mid.hit && edge.hit).toBe(true);
    expect(miss.hit).toBe(false);
    expect(NAV.scoreOf(0.5, mid)).toBeGreaterThan(NAV.scoreOf(0.5, edge));
    expect(NAV.scoreOf(0.5, miss)).toBe(0);
  });
});

// ---------- the state machine, scripted ----------
// A script is a list of frames (every 16 ms unless told) carrying the apparent size of one child "a" and the view-height ratio.
function runner(extra = {}) {
  const ap = NAV.createApproach();
  let now = 1000;
  const log = [];
  const frame = (apparent, ratio = 1, o = {}) => {
    now += o.dt ?? 16;
    const r = ap.update({ now, cands: [{ id: 'a', apparent, score: o.miss ? 0 : apparent }], ratio, canOut: true, auto: true, manual: true, keys: false, wait: false, ...extra, ...o });
    if (r.action) log.push({ t: now, ...r.action });
    return r;
  };
  // move the apparent size from a to b in `ms`
  const ramp = (a, b, ms, ratio = 1, o = {}) => { const n = Math.max(1, Math.round(ms / 16)); let r; for (let k = 1; k <= n; k++) r = frame(a + (b - a) * k / n, ratio, o); return r; };
  const rampRatio = (a, b, ms, ap0 = 0.1, o = {}) => { const n = Math.max(1, Math.round(ms / 16)); let r; for (let k = 1; k <= n; k++) r = frame(ap0, a + (b - a) * k / n, o); return r; };
  return { ap, frame, ramp, rampRatio, log, now: () => now };
}

describe('approach: zooming in', () => {
  it('does not trigger below 0.9, then triggers once at 0.9 or more while moving in', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 800);     // arms below 0.6
    R.ramp(0.55, 0.88, 800);
    expect(R.log).toEqual([]);
    R.ramp(0.88, 0.95, 400);
    expect(R.log.map(a => a.kind)).toEqual(['in']);
    expect(R.log[0].id).toBe('a');
  });
  it('jiggling the wheel at the band edge does not flip levels', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 600);
    R.ramp(0.55, 0.87, 600);
    // in and out around 0.9 (0.86 to 0.93), many times, each swing about 200 ms
    for (let k = 0; k < 20; k++) { R.ramp(0.86, 0.93, 200); R.ramp(0.93, 0.86, 200); }
    expect(R.log.filter(a => a.kind === 'in').length).toBeLessThanOrEqual(1);
    expect(R.log.filter(a => a.kind === 'out').length).toBe(0);
  });
  it('after a zoom in the same child is not re-armed until it drops below 0.6', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 600); R.ramp(0.55, 0.95, 600);
    expect(R.log.length).toBe(1);
    // hover between 0.65 and 1.2 with the host not moving levels (e.g. still loading): nothing more fires
    for (let k = 0; k < 10; k++) { R.ramp(0.65, 1.2, 150); R.ramp(1.2, 0.65, 150); }
    expect(R.log.length).toBe(1);
    // now drop under 0.6 and come back in: it fires again
    R.ramp(0.65, 0.5, 300); R.ramp(0.5, 0.95, 500);
    expect(R.log.length).toBe(2);
  });
  it('does not trigger when the camera is moving away (outward) even if it is big', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 600);
    R.ramp(0.55, 0.95, 600);   // fires
    const n = R.log.length;
    R.ramp(0.95, 0.4, 600); R.ramp(0.4, 0.55, 300);
    // still armed below 0.6: moving in again, but only from 0.55 up to 0.85 (below the band)
    R.ramp(0.55, 0.85, 300);
    expect(R.log.length).toBe(n);
  });
  it('needs the child to stay approached for 150 ms', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 600, 1, { miss: true });   // armed (it was small), but off the ray
    R.frame(0.8, 1, { miss: true }); R.frame(0.9, 1, { miss: true });
    for (let k = 0; k < 8; k++) R.frame(0.93 + 0.003 * k, 1);   // on the ray now: 128 ms
    expect(R.log).toEqual([]);
    for (let k = 0; k < 4; k++) R.frame(0.96 + 0.003 * k, 1);
    expect(R.log.length).toBe(1);
  });
  it('a target that flickers on and off never reaches the hold', () => {
    const R = runner();
    R.ramp(0.1, 0.55, 600, 1, { miss: true });
    for (let k = 0; k < 40; k++) R.frame(0.9 + 0.002 * k, 1, { miss: k % 6 === 5 });   // misses every 6th frame: held at most 80 ms
    expect(R.log).toEqual([]);
  });
  it('flying keys need 400 ms on the same target', () => {
    const R = runner({ keys: true });
    R.ramp(0.1, 0.55, 600, 1, { miss: true });
    R.frame(0.85, 1, { miss: true });
    const t0 = R.now();
    let firedAt = null;
    for (let k = 0; k < 60 && firedAt === null; k++) { R.frame(0.9 + 0.001 * k, 1); if (R.log.length) firedAt = R.now(); }
    expect(firedAt - t0).toBeGreaterThanOrEqual(400);
    expect(firedAt - t0).toBeLessThan(450);
  });
  it('keys: a target that changes restarts the 400 ms clock', () => {
    const ap = NAV.createApproach();
    let now = 0; const fired = [];
    const f = (cands, ratio = 1) => { now += 16; const r = ap.update({ now, cands, ratio, canOut: false, auto: true, manual: true, keys: true, wait: false }); if (r.action) fired.push({ now, ...r.action }); };
    for (let k = 0; k < 40; k++) f([{ id: 'a', apparent: 0.3, score: 0.3 }, { id: 'b', apparent: 0.2, score: 0.01 }]);   // arm both
    for (let k = 0; k < 30; k++) f([{ id: 'a', apparent: 0.4, score: 0.01 }, { id: 'b', apparent: 0.4, score: 0.4 }]);
    // alternate the winner every 100 ms with both over 0.9 and growing: never held 400 ms
    for (let k = 0; k < 60; k++) {
      const a = Math.floor(k / 6) % 2 === 0;
      f([{ id: 'a', apparent: 0.3 + 0.012 * (k % 6) + 0.6, score: a ? 2 : 0.1 }, { id: 'b', apparent: 0.3 + 0.012 * (k % 6) + 0.6, score: a ? 0.1 : 2 }]);
    }
    // both are armed and both sit above 0.9 and growing: only the 400 ms hold stops them
    expect(fired.length).toBeLessThanOrEqual(0);
  });
  it('auto off, a cooldown or a guided flight (manual false) never trigger, but the chip still shows', () => {
    for (const o of [{ auto: false }, { wait: true }, { manual: false }]) {
      const R = runner(o);
      R.ramp(0.1, 0.55, 600); const r = R.ramp(0.55, 1.1, 800);
      expect(R.log).toEqual([]);
      expect(r.chip).toBe('a');
    }
  });
});

describe('approach: zooming out', () => {
  it('fires above 1.6 x the default view height, moving outward, when armed', () => {
    const R = runner();
    R.rampRatio(0.8, 1.2, 400);
    R.rampRatio(1.2, 1.55, 400);
    expect(R.log).toEqual([]);
    R.rampRatio(1.55, 1.7, 300);
    expect(R.log.map(a => a.kind)).toEqual(['out']);
  });
  it('arriving by a zoom in disarms the way out until the view is under 1.2', () => {
    const ap = NAV.createApproach(); ap.reset('in');
    let now = 0; const fired = [];
    const f = ratio => { now += 16; const r = ap.update({ now, cands: [], ratio, canOut: true, auto: true, manual: true, keys: false, wait: false }); if (r.action) fired.push(r.action); };
    for (let k = 0; k < 60; k++) f(1.3 + k * 0.01);   // straight out from 1.3 to 1.9: never armed
    expect(fired).toEqual([]);
    for (let k = 0; k < 30; k++) f(1.1);               // under 1.2: armed
    for (let k = 0; k < 60; k++) f(1.1 + k * 0.01);
    expect(fired.map(a => a.kind)).toEqual(['out']);
  });
  it('jiggling around 1.6 fires at most once, and only after re-arming', () => {
    const R = runner();
    R.rampRatio(1.0, 1.5, 400);
    for (let k = 0; k < 20; k++) { R.rampRatio(1.5, 1.7, 200); R.rampRatio(1.7, 1.5, 200); }
    expect(R.log.filter(a => a.kind === 'out').length).toBe(1);
    R.rampRatio(1.5, 1.1, 400);    // back under 1.2: re-armed
    R.rampRatio(1.1, 1.8, 600);
    expect(R.log.filter(a => a.kind === 'out').length).toBe(2);
  });
  it('works at 3 frames a second too (the trend compares with the previous frame)', () => {
    const R = runner();
    for (let k = 0; k < 6; k++) R.frame(0.1, 1.0 + 0.1 * k, { dt: 330 });           // out to 1.5
    for (let k = 1; k <= 6; k++) R.frame(0.1, 1.5 + 0.08 * k, { dt: 330 });         // on past 1.6
    expect(R.log.map(a => a.kind)).toEqual(['out']);
    const I = runner();
    for (let k = 0; k < 8; k++) I.frame(0.1 + 0.06 * k, 1, { dt: 330 });            // armed (small), growing to 0.52
    for (let k = 1; k <= 8; k++) I.frame(0.52 + 0.06 * k, 1, { dt: 330 });          // up through 0.9
    expect(I.log.map(a => a.kind)).toEqual(['in']);
  });
  it('is off for a place without a parent', () => {
    const R = runner({ canOut: false });
    R.rampRatio(1, 2.5, 800);
    expect(R.log).toEqual([]);
  });
  it('flying keys need 400 ms past the band', () => {
    const R = runner({ keys: true });
    R.rampRatio(1.0, 1.58, 400);
    const t0 = R.now();
    let firedAt = null;
    for (let k = 0; k < 60 && firedAt === null; k++) { R.frame(0.1, 1.6 + 0.004 * k); if (R.log.length) firedAt = R.now(); }
    expect(firedAt - t0).toBeGreaterThanOrEqual(400);
  });
});

describe('chip names', () => {
  it('uses a short name, a place\'s own short, or the place name', () => {
    expect(NAV.shortName({ id: 'mitochondrion', name: 'Inside a mitochondrion' })).toBe('Mitochondrion');
    expect(NAV.shortName({ id: 'x', name: 'Thing', short: 'T' })).toBe('T');
    expect(NAV.shortName({ id: 'y', name: 'Other' })).toBe('Other');
  });
});
