import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from './registry.js';
import './places/index.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { stateAt } from './timeline.js';

const ids = ['brain', 'hippocampus', 'neurons', 'dendrite', 'synapse', 'actionPotential'];

describe('place registry', () => {
  it('has the six levels, a single root and no problems', () => {
    expect(registry.all().map(p => p.id).sort()).toEqual([...ids].sort());
    expect(registry.validate()).toEqual([]);
    expect(registry.root().id).toBe('brain');
  });
  it('every place is reachable from brain, in order', () => {
    expect(registry.path('actionPotential')).toEqual(ids);
    expect(registry.children('dendrite').map(p => p.id)).toEqual(['synapse']);
    expect(registry.children('synapse').map(p => p.id)).toEqual(['actionPotential']);
  });
  it('spans shrink with depth and anchors sit inside a sensible radius', () => {
    const spans = ids.map(id => registry.get(id).span);
    for (let i = 1; i < spans.length; i++) expect(spans[i]).toBeLessThan(spans[i - 1]);
    for (const id of ids.slice(1)) expect(registry.get(id).anchor.radius).toBeGreaterThan(0.03);
  });
});

describe('places build', () => {
  for (const id of ids) {
    it(`${id}: builds, parts have unique ids, names, text and objects`, () => {
      const p = registry.get(id);
      const variants = p.layers ? [null, 'alzheimers'] : [null];
      for (const layer of variants) {
        const b = p.build({ THREE, rng: createRng(p.id), kit, layer });
        expect(b.parts.length).toBeGreaterThan(3);
        const seen = new Set();
        for (const part of b.parts) {
          expect(seen.has(part.id)).toBe(false);
          seen.add(part.id);
          expect(part.name).toBeTruthy();
          expect(part.text.length).toBeGreaterThan(20);
          expect(part.objects.length).toBeGreaterThan(0);
          // plain text: no more than three sentences
          expect(part.text.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(4);
        }
        b.update(0, 0.016, null);
        b.update(5, 0.016, null);
      }
    });
  }
  it('building twice gives the same geometry (seeded)', () => {
    const p = registry.get('dendrite');
    const sum = () => {
      const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
      let n = 0; b.root.traverse(o => { if (o.geometry) n += o.geometry.attributes.position.array.reduce((s, v) => s + v, 0); });
      return n;
    };
    expect(sum()).toBeCloseTo(sum(), 6);
  });
  it('synapse timeline covers the cycle and its highlights name real parts', () => {
    const p = registry.get('synapse');
    const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
    const ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps[0].t0).toBe(0);
    expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    for (const s of p.timeline.steps) {
      expect(s.t1).toBeGreaterThan(s.t0);
      s.highlight.forEach(h => expect(ids.has(h)).toBe(true));
      expect(stateAt(p.timeline, s.t0).step.id).toBe(s.id);
    }
  });
  it('the synapse animation is a pure function of time (state at t=0 equals state at t=12)', () => {
    const p = registry.get('synapse');
    const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
    const snap = () => { const m = []; b.root.traverse(o => { if (o.isInstancedMesh) m.push(Array.from(o.instanceMatrix.array.slice(0, 48))); }); return m; };
    b.update(0, 0, null); const a = snap();
    b.update(12, 0, null); const c = snap();
    a.forEach((arr, i) => arr.forEach((v, j) => expect(c[i][j]).toBeCloseTo(v, 3)));
  });
  it('sources are well formed where present', () => {
    for (const id of ids) {
      const p = registry.get(id);
      const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
      for (const part of b.parts) for (const s of part.sources || []) expect(typeof s.cite).toBe('string');
    }
  });
});

describe('action potential place', () => {
  const p = registry.get('actionPotential');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  it('timeline steps cover the cycle and name real parts (highlight, focus, labels)', () => {
    const b = build();
    const ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps[0].t0).toBe(0);
    expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    for (let i = 0; i < p.timeline.steps.length; i++) {
      const s = p.timeline.steps[i];
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i) expect(s.t0).toBe(p.timeline.steps[i - 1].t1);
      s.highlight.forEach(h => expect(ids.has(h)).toBe(true));
      (s.focusOn || []).forEach(f => expect(typeof f === 'object' ? f.r > 0 && f.at.length === 3 : ids.has(f)).toBe(true));
      (s.labels || []).forEach(l => expect(ids.has(l.part)).toBe(true));
      expect(s.sources.length).toBeGreaterThan(0);
    }
  });
  it('is reachable from the synapse, which links to it from step 1', () => {
    expect(registry.get('synapse').timeline.steps[0].goTo).toBe('actionPotential');
    expect(registry.get(registry.get('synapse').timeline.steps[0].goTo)).toBe(p);
  });
  it('describes live panels with a cursor that follows the timeline', () => {
    const b = build();
    const panels = Array.isArray(b.panel) ? b.panel : [b.panel];
    expect(panels.length).toBeGreaterThan(0);
    for (const q of panels) {
      expect(q.kind).toBe('trace');
      expect(q.series.length).toBeGreaterThan(0);
      expect(q.cursorAt(0)).toBeCloseTo(0, 6);
      expect(q.cursorAt(p.timeline.duration)).toBeLessThanOrEqual(q.xRange[1] + 1e-6);
      expect(q.cursorAt(10)).toBeGreaterThan(q.cursorAt(5));
    }
  });
  it('the animation is a pure function of time (same state for the same t, in any order)', () => {
    const b = build();
    const snap = () => { const m = []; b.root.traverse(o => { if (o.isInstancedMesh) m.push(Array.from(o.instanceMatrix.array.slice(0, 64)), o.instanceColor ? Array.from(o.instanceColor.array.slice(0, 30)) : []); }); return m; };
    b.update(9, 0.016, null); const a = snap();
    b.update(20, 0.016, null); b.update(2, 0.016, null); b.update(9, 0.016, null);
    const c = snap();
    a.forEach((arr, i) => arr.forEach((v, j) => expect(c[i][j]).toBeCloseTo(v, 5)));
  });
  it('Na+ channels open at the spike and the membrane colours by voltage', () => {
    const b = build();
    const ball = b.parts.find(x => x.id === 'ball').objects[0], nav = b.parts.find(x => x.id === 'nav').objects[0];
    const open = () => { let n = 0; const ic = nav.instanceColor.array; for (let i = 0; i < nav.count; i++) if (ic[i * 3 + 1] - ic[i * 3] > 0.3) n++; return n; };   // the open colour is teal (green well above red)
    b.update(0.5, 0.016, null); const rest = open();
    b.update(10, 0.016, null); const spike = open();
    expect(spike).toBeGreaterThan(rest + 10);
    expect(ball.count).toBe(nav.count);
  });
});

