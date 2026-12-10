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
// A script is a list of frames (every 16 ms) carrying the apparent size of one child "a" and whether the camera is at the zoom-out edge.
function runner(extra = {}) {
  const ap = NAV.createApproach();
  let now = 1000;
  const log = [];
  const frame = (apparent, o = {}) => {
    now += o.dt ?? 16;
    const r = ap.update({ now, cands: [{ id: 'a', apparent, score: o.miss ? 0 : apparent }], canOut: true, edge: false, manual: true, wait: false, ...extra, ...o });
    if (r.action) log.push({ t: now, ...r.action });
    return r;
  };
  const ramp = (a, b, ms, o = {}) => { const n = Math.max(1, Math.round(ms / 16)); let r; for (let k = 1; k <= n; k++) r = frame(a + (b - a) * k / n, o); return r; };
  const hold = (ms, o = {}) => { const n = Math.max(1, Math.round(ms / 16)); let r; for (let k = 0; k < n; k++) r = frame(0.1, o); return r; };
  return { ap, frame, ramp, hold, log, now: () => now };
}

describe('approach: levels never change by themselves', () => {
  it('zooming right up to a child (and past it) never returns an action; the chip is offered from 150 ms', () => {
    const R = runner();
    R.ramp(0.1, 0.3, 400);
    const r = R.ramp(0.3, 2, 1500);
    expect(R.log).toEqual([]);
    expect(r.action).toBeUndefined();
    expect(r.chip).toBe('a');
  });
  it('the chip needs 150 ms on the same target, and a flicker never reaches it', () => {
    const R = runner();
    for (let k = 0; k < 8; k++) R.frame(0.5);
    expect(R.frame(0.5).chip).toBe(null);
    for (let k = 0; k < 4; k++) R.frame(0.5);
    expect(R.frame(0.5).chip).toBe('a');
    const F = runner();
    let any = null;
    for (let k = 0; k < 40; k++) any = F.frame(0.5, { miss: k % 6 === 5 }).chip || any;
    expect(any).toBe(null);
  });
  it('a child that is small or off the ray is not offered', () => {
    const R = runner();
    expect(R.ramp(0.05, 0.24, 800).chip).toBe(null);
    expect(R.ramp(0.9, 0.95, 800, { miss: true }).chip).toBe(null);
  });
  it('a cooldown, a load or a guided flight (manual false) still offer the chip', () => {
    for (const o of [{ wait: true }, { manual: false }]) {
      const R = runner(o);
      expect(R.ramp(0.1, 1.1, 800).chip).toBe('a');
      expect(R.log).toEqual([]);
    }
  });
  it('a place without children never offers a chip', () => {
    const ap = NAV.createApproach();
    let r; for (let k = 0; k < 60; k++) r = ap.update({ now: k * 16, cands: [], canOut: true, edge: false, manual: true, wait: false });
    expect(r.chip).toBe(null); expect(r.target).toBe(null);
  });
});

describe('approach: the zoom-out edge button', () => {
  it('shows only after the camera has been held at the edge for 350 ms, and never changes the level itself', () => {
    const R = runner();
    expect(R.hold(300, { edge: true }).edgeUp).toBe(false);
    expect(R.hold(100, { edge: true }).edgeUp).toBe(true);
    expect(R.log).toEqual([]);
  });
  it('goes away when the camera leaves the edge, and a brief touch of the edge does not flash it', () => {
    const R = runner();
    R.hold(500, { edge: true });
    expect(R.hold(16, { edge: false }).edgeUp).toBe(false);
    for (let k = 0; k < 10; k++) { R.hold(160, { edge: true }); R.hold(32, { edge: false }); }
    expect(R.hold(16, { edge: false }).edgeUp).toBe(false);
  });
  it('never shows for the root (canOut false), a guided flight or a load', () => {
    for (const o of [{ canOut: false }, { manual: false }, { wait: true }]) {
      expect(runner(o).hold(1000, { edge: true }).edgeUp).toBe(false);
    }
  });
});

describe('atEdge: the soft bounds', () => {
  it('a sphere: within 3% of the radius or beyond', () => {
    const b = { center: new THREE.Vector3(0, 0, 0), radius: 100 };
    expect(NAV.atEdge(new THREE.Vector3(50, 0, 0), b)).toBe(false);
    expect(NAV.atEdge(new THREE.Vector3(96, 0, 0), b)).toBe(false);
    expect(NAV.atEdge(new THREE.Vector3(98, 0, 0), b)).toBe(true);
    expect(NAV.atEdge(new THREE.Vector3(150, 0, 0), b)).toBe(true);
  });
  it('a box: within 3% of the half-diagonal of a face, or outside', () => {
    const b = { min: new THREE.Vector3(-10, -10, -10), max: new THREE.Vector3(10, 10, 10), radius: 17.32 };
    expect(NAV.atEdge(new THREE.Vector3(0, 0, 0), b)).toBe(false);
    expect(NAV.atEdge(new THREE.Vector3(9.8, 0, 0), b)).toBe(true);
    expect(NAV.atEdge(new THREE.Vector3(0, 12, 0), b)).toBe(true);
  });
});

describe('chip names', () => {
  it('uses a short name, a place\'s own short, or the place name', () => {
    expect(NAV.shortName({ id: 'mitochondrion', name: 'Inside a mitochondrion' })).toBe('Mitochondrion');
    expect(NAV.shortName({ id: 'x', name: 'Thing', short: 'T' })).toBe('T');
    expect(NAV.shortName({ id: 'y', name: 'Other' })).toBe('Other');
  });
});
