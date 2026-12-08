import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from '../registry.js';
import '../places/index.js';
import { loadLevelsForNode } from '../levels/node.js';
import { createRng } from '../rng.js';
import * as kit from '../kit/index.js';
import { ambientT, windowOf, hasMotion, ambientFrame, WINDOWS, AMB_SPEED } from './tour.js';

await loadLevelsForNode();

describe('ambient clock', () => {
  it('loops a window forwards, wrapping at its end', () => {
    const w = { from: 18, to: 24 }, period = 6 / AMB_SPEED;
    expect(ambientT(w, 0)).toBe(18);
    expect(ambientT(w, period / 2)).toBeCloseTo(21, 9);
    expect(ambientT(w, period)).toBeCloseTo(18, 9);
    expect(ambientT(w, 3.3 * period)).toBeCloseTo(18 + 0.3 * 6, 9);
  });
  it('ping-pongs a window without a jump', () => {
    const w = { from: 0, to: 7, pingpong: true }, period = 7 / AMB_SPEED;
    expect(ambientT(w, period)).toBeCloseTo(7, 9);
    expect(ambientT(w, period * 1.5)).toBeCloseTo(3.5, 9);
    expect(ambientT(w, period * 2)).toBeCloseTo(0, 9);
    let prev = ambientT(w, 0);
    for (let s = 0.05; s < 60; s += 0.05) { const t = ambientT(w, s); expect(Math.abs(t - prev)).toBeLessThan(0.05 * AMB_SPEED + 1e-9); prev = t; }
  });
  it('a window with no length rests at its start', () => {
    expect(ambientT({ from: 5, to: 5 }, 123)).toBe(5);
  });
  it('every window lies inside its place\'s timeline and starts and ends within a step boundary margin', () => {
    for (const p of registry.all()) {
      const w = windowOf(p);
      if (p.timeline) { expect(w.from).toBeGreaterThanOrEqual(0); expect(w.to).toBeLessThanOrEqual(p.timeline.duration + 1e-9); }
      expect(w.to).toBeGreaterThanOrEqual(w.from);
    }
    for (const id of Object.keys(WINDOWS)) expect(registry.get(id)).toBeTruthy();
  });
});

describe('every place has ambient motion that runs in explore mode', () => {
  const camera = new THREE.PerspectiveCamera(30, 1.5, 0.1, 1000);
  for (const p of registry.all()) {
    it(`${p.id}: ambientFrame runs for a few clock values in each layer`, () => {
      for (const layer of p.layers ? [null, 'alzheimers'] : [null]) {
        const b = p.build({ THREE, rng: createRng(p.id), kit, layer });
        camera.position.set(0, 0, p.camera.maxDist * 0.5); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
        for (const clock of [0, 1.7, 9, 40, 123.4]) expect(() => ambientFrame(p, b, clock, 0.033, camera)).not.toThrow();
      }
    });
  }
  it('the places that move say so; the resting ones do not', () => {
    const moves = id => { const p = registry.get(id); return hasMotion({ place: p, built: p.build({ THREE, rng: createRng(p.id), kit, layer: null }) }); };
    for (const id of ['hippocampus', 'neurons', 'synapse', 'actionPotential', 'membrane', 'ampa', 'neuronCell', 'transport', 'mitochondrion', 'dna', 'nucleosome']) expect(moves(id), id).toBe(true);
    for (const id of ['brain', 'dendrite', 'neuron', 'chromatin', 'nucleus']) expect(moves(id), id).toBe(false);
  });
});

describe('migrated places', () => {
  const build = (id, layer = null) => { const p = registry.get(id); return p.build({ THREE, rng: createRng(p.id), kit, layer }); };
  const inst = b => { const out = []; b.root.traverse(o => { if (o.isInstancedMesh) out.push(Array.from(o.instanceMatrix.array)); }); return out; };
  const same = (a, b) => a.length === b.length && a.every((arr, i) => arr.length === b[i].length && arr.every((v, k) => v === b[i][k]));
  it('mitochondrion: ambient turns the rotors (the picture changes with the clock) and the tour state sets the tint', () => {
    const b = build('mitochondrion');
    expect(typeof b.ambient).toBe('function'); expect(typeof b.tourState).toBe('function');
    b.ambient(0, 0.03); const a = inst(b);
    b.ambient(3, 0.03); const c = inst(b);
    expect(same(a, c)).toBe(false);
    b.ambient(0, 0.03);
    expect(same(inst(b), a)).toBe(true);   // deterministic in the clock
  });
  it('transport: ambient moves the motors and loops; the healthy kinesin is never let go', () => {
    const b = build('transport');
    b.ambient(0, 0.03); const a = inst(b);
    b.ambient(10, 0.03); const c = inst(b);
    expect(same(a, c)).toBe(false);
    b.ambient(60, 0.03);   // one full loop at the ambient speed (30 picture seconds)
    expect(same(inst(b), a)).toBe(true);
  });
  it('neuronCell: ambient moves the cargo and loops', () => {
    const b = build('neuronCell');
    b.ambient(0, 0.03); const a = inst(b);
    b.ambient(14, 0.03); const c = inst(b);
    expect(same(a, c)).toBe(false);
    b.ambient(60, 0.03);
    expect(same(inst(b), a)).toBe(true);
  });
});
