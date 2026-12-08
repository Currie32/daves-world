import { describe, it, expect } from 'vitest';
import { makeTemplate, variation, tailPhases, copyPose, crowding, buildInstances, applyPose, IDENTITY, WOBBLE_ROT, WOBBLE_SHIFT, SHADE_MIN } from './template.js';
import { createRng } from '../rng.js';

const parts = Array.from({ length: 20 }, (_, i) => ({ p: [Math.cos(i) * 4, Math.sin(i) * 4, i * 0.3], r: 0.4, color: [0.8, 0.5, 0.3] }));
const T = makeTemplate({ id: 'nuc', parts, tails: 8, marks: 4 });
const hash = a => { let h = 2166136261; for (const v of a) { h ^= Math.round(v * 1e5) | 0; h = Math.imul(h, 16777619); } return h >>> 0; };
// copies on a jittered grid, with random turns
function field(n, seed = 3) {
  const rng = createRng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const pose = Array.from(IDENTITY); pose[9] = (i % 10) * 11 + rng.range(-2, 2); pose[10] = (Math.floor(i / 10) % 10) * 11 + rng.range(-2, 2); pose[11] = Math.floor(i / 100) * 11 + rng.range(-2, 2);
    out.push({ id: i, pose });
  }
  return out;
}

describe('template', () => {
  it('the same id gives the same output twice', () => {
    expect(variation('nuc', 7, 4)).toEqual(variation('nuc', 7, 4));
    const a = buildInstances(T, field(50)), b = buildInstances(T, field(50));
    for (const k of ['poses', 'positions', 'colors', 'shade', 'tailSeed', 'mark', 'phase']) expect(Array.from(a[k])).toEqual(Array.from(b[k]));
    expect(variation('nuc', 7, 4)).not.toEqual(variation('other', 7, 4));
  });
  it('two neighbouring copies differ in tail seed and shade', () => {
    const inst = buildInstances(T, field(200));
    let sameTail = 0, sameShade = 0;
    for (let i = 0; i < 199; i++) { if (inst.tailSeed[i] === inst.tailSeed[i + 1]) sameTail++; if (inst.shade[i] === inst.shade[i + 1]) sameShade++; }
    expect(sameTail).toBe(0);
    expect(sameShade).toBeLessThan(100);   // equal only where both are fully uncrowded
    expect(new Set(Array.from(inst.shade)).size).toBeGreaterThan(50);
  });
  it('across 1,000 copies the tail arrays have many distinct hashes', () => {
    const hashes = new Set(), marks = new Set();
    for (let i = 0; i < 1000; i++) { const v = variation('nuc', i, 4); hashes.add(hash(tailPhases(v.tailSeed, 8))); marks.add(v.mark); }
    expect(hashes.size).toBeGreaterThan(990);
    expect(marks.size).toBe(4);
  });
  it('the wobble stays inside its bound', () => {
    const base = [0, 1, 0, -1, 0, 0, 0, 0, 1, 5, 6, 7];   // a quarter turn about z
    for (let s = 0; s < 2000; s++) {
      const q = copyPose(base, s * 7919);
      // angle between rotations: trace of R0^T R1
      let tr = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tr += base[i * 3 + j] * q[i * 3 + j];
      expect(Math.acos(Math.min(1, Math.max(-1, (tr - 1) / 2)))).toBeLessThanOrEqual(WOBBLE_ROT + 1e-5);
      for (let k = 9; k < 12; k++) expect(Math.abs(q[k] - base[k])).toBeLessThanOrEqual(WOBBLE_SHIFT + 1e-6);
      // still a rotation: rows orthonormal
      expect(Math.hypot(q[0], q[1], q[2])).toBeCloseTo(1, 5);
      expect(q[0] * q[3] + q[1] * q[4] + q[2] * q[5]).toBeCloseTo(0, 5);
    }
  });
  it('poses round-trip: a part placed by its pose equals the template part transformed', () => {
    const copies = field(5).map(c => ({ ...c, pose: [0, -1, 0, 1, 0, 0, 0, 0, 1, c.pose[9], c.pose[10], c.pose[11]] }));
    for (const wobble of [false, true]) {
      const inst = buildInstances(T, copies, { wobble });
      copies.forEach((c, i) => {
        const pose = Array.from(inst.poses.slice(i * 12, i * 12 + 12));
        if (!wobble) pose.forEach((v, k) => expect(v).toBeCloseTo(c.pose[k], 5));
        parts.forEach((q, a) => {
          const e = applyPose(pose, q.p), d = (i * parts.length + a) * 3;
          for (let k = 0; k < 3; k++) expect(inst.positions[d + k]).toBeCloseTo(e[k], 3);
        });
      });
    }
    expect(applyPose([0, -1, 0, 1, 0, 0, 0, 0, 1, 1, 2, 3], [1, 0, 0])).toEqual([1, 3, 3]);
  });
  it('crowding: a lone copy is 1, tightly packed copies are darker, shade stays in range', () => {
    expect(crowding(new Float32Array(IDENTITY))[0]).toBe(1);
    const tight = [], loose = [];
    for (let i = 0; i < 27; i++) { const p = [(i % 3), Math.floor(i / 3) % 3, Math.floor(i / 9)]; tight.push(...IDENTITY.slice(0, 9), p[0] * 4, p[1] * 4, p[2] * 4); loose.push(...IDENTITY.slice(0, 9), p[0] * 40, p[1] * 40, p[2] * 40); }
    const a = crowding(new Float32Array(tight)), b = crowding(new Float32Array(loose));
    expect(a[13]).toBeLessThan(b[13]);
    expect(b[13]).toBe(1);
    for (const v of a) { expect(v).toBeGreaterThanOrEqual(SHADE_MIN - 1e-6); expect(v).toBeLessThanOrEqual(1); }
  });
  it('crowding agrees with a brute-force search', () => {
    const f = field(120, 9), poses = new Float32Array(120 * 12); f.forEach((c, i) => poses.set(c.pose, i * 12));
    const got = crowding(poses, { spacing: 10 });
    for (let c = 0; c < 120; c += 17) {
      const d = []; for (let o = 0; o < 120; o++) if (o !== c) d.push(Math.hypot(poses[c * 12 + 9] - poses[o * 12 + 9], poses[c * 12 + 10] - poses[o * 12 + 10], poses[c * 12 + 11] - poses[o * 12 + 11]));
      d.sort((x, y) => x - y);
      const m = d.slice(0, 8).reduce((s, v) => s + v, 0) / 8;
      expect(got[c]).toBeCloseTo(1 - (1 - SHADE_MIN) * Math.min(1, Math.max(0, (10 - m) / 5)), 5);
    }
  });
});
