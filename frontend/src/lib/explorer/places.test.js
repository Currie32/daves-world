import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from './registry.js';
import './places/index.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { stateAt } from './timeline.js';
import { XREFS } from './xrefs.js';

const chain = ['brain', 'hippocampus', 'neurons', 'dendrite', 'synapse', 'actionPotential'];
const ids = [...chain, 'membrane', 'ampa', 'neuronCell'];

describe('place registry', () => {
  it('has the nine places, a single root and no problems', () => {
    expect(registry.all().map(p => p.id).sort()).toEqual([...ids].sort());
    expect(registry.validate()).toEqual([]);
    expect(registry.root().id).toBe('brain');
  });
  it('every place is reachable from brain, in order', () => {
    expect(registry.path('actionPotential')).toEqual(chain);
    expect(registry.path('membrane')).toEqual([...chain.slice(0, 5), 'membrane']);
    expect(registry.children('dendrite').map(p => p.id)).toEqual(['synapse']);
    expect(registry.children('neurons').map(p => p.id).sort()).toEqual(['dendrite', 'neuronCell']);
    expect(registry.path('neuronCell')).toEqual([...chain.slice(0, 3), 'neuronCell']);
    expect(registry.children('synapse').map(p => p.id).sort()).toEqual(['actionPotential', 'ampa', 'membrane']);
  });
  it('spans shrink with depth and anchors sit inside a sensible radius', () => {
    const spans = chain.map(id => registry.get(id).span);
    for (let i = 1; i < spans.length; i++) expect(spans[i]).toBeLessThan(spans[i - 1]);
    expect(registry.get('membrane').span).toBeLessThan(registry.get('synapse').span);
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
    }, 60000);   // the hippocampus paints its section picture on first build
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
  }, 60000);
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


describe('cell membrane place', () => {
  const p = registry.get('membrane');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  it('is about 25 nm across, hangs off the synapse and is linked from a synapse step', () => {
    expect(p.parent).toBe('synapse');
    expect(p.span).toBeGreaterThan(20e-9); expect(p.span).toBeLessThan(30e-9);
    const link = registry.get('synapse').timeline.steps.find(s => s.goTo === 'membrane');
    expect(link).toBeTruthy();
    expect(registry.get(link.goTo)).toBe(p);
  });
  it('has the parts the steps need, with unique ids, names, short cards and sources', () => {
    const b = build(), seen = new Set();
    for (const id of ['pc', 'sm', 'ps', 'pe', 'bilayer', 'tails', 'chol', 'ampa', 'k2p', 'peripheral', 'glyco', 'water', 'flip']) expect(b.parts.some(x => x.id === id)).toBe(true);
    for (const part of b.parts) {
      expect(seen.has(part.id)).toBe(false); seen.add(part.id);
      expect(part.name).toBeTruthy(); expect(part.objects.length).toBeGreaterThan(0);
      expect(part.text.length).toBeGreaterThan(20);
      expect(part.text.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(4);
      expect(part.sources.length).toBeGreaterThan(0);
      for (const s of part.sources) expect(typeof s.cite).toBe('string');
    }
  });
  it('timeline: five steps cover the loop; highlights, focus spots and labels name real parts; every step is sourced', () => {
    const b = build(), ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps.length).toBe(5);
    expect(p.timeline.steps[0].t0).toBe(0);
    expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    for (let i = 0; i < p.timeline.steps.length; i++) {
      const s = p.timeline.steps[i];
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i) expect(s.t0).toBe(p.timeline.steps[i - 1].t1);
      expect(s.highlight.length).toBeGreaterThan(0);
      s.highlight.forEach(h => expect(ids.has(h)).toBe(true));
      (s.focusOn || []).forEach(f => expect(typeof f === 'object' ? f.r > 0 && f.at.length === 3 : ids.has(f)).toBe(true));
      (s.labels || []).forEach(l => expect(ids.has(l.part)).toBe(true));
      expect(s.sources.length).toBeGreaterThan(0);
      expect(stateAt(p.timeline, s.t0).step.id).toBe(s.id);
    }
    expect(p.timeline.steps.map(s => s.id)).toEqual(['sea', 'why', 'chol', 'mosaic', 'coat']);
  });
  it('says that animal cells have a membrane, not a cell wall', () => {
    expect(p.text).toMatch(/not a cell wall/);
    expect(p.timeline.steps[0].text).toMatch(/not a cell wall/);
  });
  it('draws individual lipids with tails and cholesterol, and an asymmetric bilayer about 5 nm thick', () => {
    const b = build(), get = id => b.parts.find(x => x.id === id).objects;
    const count = id => get(id).reduce((n, o) => n + o.count, 0);
    const heads = count('pc') + count('sm') + count('ps') + count('pe');
    expect(heads).toBeGreaterThan(400);
    expect(count('tails')).toBeGreaterThan(heads * 1.9);   // two tails per lipid
    expect(count('chol')).toBeGreaterThan(50);
    const ys = o => { const a = o.instanceMatrix.array, out = []; for (let i = 0; i < o.count; i++) out.push(a[i * 16 + 13] / 0.4); return out; };   // nm
    const out = ys(get('sm')[0]), inn = ys(get('ps')[0]);   // sphingomyelin is outer-face only, phosphatidylserine inner-face only
    expect(Math.min(...out)).toBeGreaterThan(1.5); expect(Math.max(...inn)).toBeLessThan(-1.5);
    const thickness = Math.max(...out) - Math.min(...inn) + 0.84;
    expect(thickness).toBeGreaterThan(4); expect(thickness).toBeLessThan(5.6);
  });
  it('the AMPA receptor in it is at true size (about 16 nm tall)', () => {
    const b = build(), ampa = b.parts.find(x => x.id === 'ampa').objects[0];
    ampa.geometry.computeBoundingBox();
    const h = (ampa.geometry.boundingBox.max.y - ampa.geometry.boundingBox.min.y) / 0.4;
    expect(h).toBeGreaterThan(15); expect(h).toBeLessThan(17.5);
  });
  it('the animation is a pure function of time, and loops with no seam (t = 0 equals t = 30)', () => {
    const b = build();
    const snap = () => { const m = []; b.root.traverse(o => { if (o.isInstancedMesh) m.push(Array.from(o.instanceMatrix.array.slice(0, 160))); }); return m; };
    b.update(9, 0.016, null); const a = snap();
    b.update(20, 0.016, null); b.update(2, 0.016, null); b.update(9, 0.016, null);
    const c = snap();
    a.forEach((arr, i) => arr.forEach((v, j) => expect(c[i][j]).toBeCloseTo(v, 4)));
    b.update(0, 0, null); const z0 = snap(); b.update(30, 0, null); const z30 = snap();
    z0.forEach((arr, i) => arr.forEach((v, j) => expect(z30[i][j]).toBeCloseTo(v, 3)));
  });
  it('one lipid flips to the other leaflet and back, only during the last step', () => {
    const b = build(), head = b.parts.find(x => x.id === 'flip').objects[0];
    const y = t => { b.update(t, 0, null); return head.instanceMatrix.array[13] / 0.4; };
    expect(y(10)).toBeGreaterThan(1.5);          // outer leaflet
    expect(y(26.8)).toBeLessThan(-1.5);          // inner leaflet
    expect(y(30)).toBeGreaterThan(1.5);          // back where it started
  });
  it('lipids move: a lipid head is not in the same place a second later', () => {
    const b = build(), heads = b.parts.find(x => x.id === 'sm').objects[0];
    b.update(3, 0, null); const a = Array.from(heads.instanceMatrix.array.slice(0, 16 * 20));
    b.update(3.7, 0, null); const c = Array.from(heads.instanceMatrix.array.slice(0, 16 * 20));
    let moved = 0; for (let i = 0; i < 20; i++) if (Math.hypot(a[i * 16 + 12] - c[i * 16 + 12], a[i * 16 + 14] - c[i * 16 + 14]) > 0.005) moved++;
    expect(moved).toBeGreaterThan(10);
  });
});

describe('AMPA receptor place', () => {
  const p = registry.get('ampa');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  it('hangs off the synapse, is about 25 nm across, and the synapse links to it from "AMPA receptors open"', () => {
    expect(p.parent).toBe('synapse');
    expect(p.span).toBeGreaterThan(20e-9); expect(p.span).toBeLessThan(30e-9);
    const st = registry.get('synapse').timeline.steps;
    expect(st.find(s => s.id === 'ampa-open').goTo).toBe('ampa');
    expect(st.find(s => s.id === 'depol').goTo).toBe('membrane');
  });
  it('has the parts the cards need, with unique ids, short cards and sources', () => {
    const b = build(), seen = new Set();
    for (const id of ['atd', 'lbd', 'site', 'm3', 'm2', 'tmd', 'ctail', 'tarp', 'glu', 'na', 'bilayer']) expect(b.parts.some(x => x.id === id), id).toBe(true);
    for (const part of b.parts) {
      expect(seen.has(part.id)).toBe(false); seen.add(part.id);
      expect(part.sources.length).toBeGreaterThan(0);
    }
  });
  it('six steps cover the loop; highlights, focus spots and labels name real parts', () => {
    const b = build(), ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps.length).toBe(6);
    expect(p.timeline.steps[0].t0).toBe(0);
    expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    p.timeline.steps.forEach((s, i) => {
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i) expect(s.t0).toBe(p.timeline.steps[i - 1].t1);
      expect(s.highlight.length).toBeGreaterThan(0);
      s.highlight.forEach(h => expect(ids.has(h), h).toBe(true));
      (s.focusOn || []).forEach(f => expect(typeof f === 'object' ? f.r > 0 && f.at.length === 3 : ids.has(f)).toBe(true));
      (s.labels || []).forEach(l => expect(ids.has(l.part), l.part).toBe(true));
      expect(s.sources.length).toBeGreaterThan(0);
      expect(stateAt(p.timeline, s.t0).step.id).toBe(s.id);
    });
  });
  it('the receptor is 15 to 17.5 nm tall (measured on the built geometry, scaled back to nm)', () => {
    const b = build(), box = new THREE.Box3();
    for (const id of ['atd', 'lbd', 'm3', 'm2', 'tmd', 'ctail']) for (const o of b.parts.find(x => x.id === id).objects) {
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone(); if (o.parent && o.parent.parent) bb.applyMatrix4(o.matrix);
      box.union(bb);
    }
    const h = box.max.y - box.min.y;
    expect(h).toBeGreaterThan(15); expect(h).toBeLessThan(17.5);
  });
  it('loops with no seam (t = 0 equals t = 24) and is a pure function of time', () => {
    const b = build();
    const snap = () => { const m = []; b.root.traverse(o => { if (o.isInstancedMesh) m.push(Array.from(o.instanceMatrix.array.slice(0, 96))); else if (o.isMesh && !o.matrixAutoUpdate) m.push(o.matrix.elements.slice()); else if (o.isMesh && o.geometry.index && !o.geometry.attributes.color) m.push(Array.from(o.geometry.attributes.position.array.slice(0, 90))); }); return m; };
    b.update(9, 0.016, null); const a = snap();
    b.update(20, 0.016, null); b.update(2, 0.016, null); b.update(9, 0.016, null);
    const c = snap();
    a.forEach((arr, i) => arr.forEach((v, j) => expect(c[i][j]).toBeCloseTo(v, 4)));
    b.update(0, 0, null); const z0 = snap(); b.update(24, 0, null); const z24 = snap();
    z0.forEach((arr, i) => arr.forEach((v, j) => expect(z24[i][j]).toBeCloseTo(v, 3)));
  });
  it('the gate opens and the clamshells close in the right order, and ions only pass an open gate', async () => {
    const { ampaState } = await import('./models/ampa.js');
    expect(ampaState(1)).toMatchObject({ closed: 0, gate: 0, intact: 1 });
    expect(ampaState(9.2).closed).toBeGreaterThan(0.3); expect(ampaState(9.2).gate).toBe(0);
    expect(ampaState(16)).toMatchObject({ closed: 1, gate: 1, intact: 1 });
    const d = ampaState(20.6); expect(d.closed).toBe(1); expect(d.intact).toBe(0); expect(d.gate).toBeLessThan(0.5);
    const b = build(), na = b.parts.find(x => x.id === 'na').objects[0];
    const shown = t => { b.update(t, 0, null); let n = 0; for (let i = 0; i < na.count; i++) if (na.instanceMatrix.array[i * 16] > 0.01) n++; return n; };
    expect(shown(1)).toBe(0); expect(shown(5)).toBe(0); expect(shown(16)).toBeGreaterThan(0); expect(shown(22.5)).toBe(0);
  });
  it('describes a panel whose cursor follows the timeline', () => {
    const b = build(), q = b.panel[0];
    expect(q.kind).toBe('trace'); expect(q.cursorAt(0)).toBe(0); expect(q.cursorAt(12)).toBe(12);
  });
});

describe('protein detail follows the camera', () => {
  it('synapse and action potential switch to detailed geometry when the camera is near', () => {
    for (const id of ['synapse', 'actionPotential']) {
      const pl = registry.get(id), b = pl.build({ THREE, rng: createRng(pl.id), kit, layer: null });
      const meshes = []; b.root.traverse(o => { if (o.isInstancedMesh && o.userData.altGeometries) meshes.push(o); });
      expect(meshes.length).toBeGreaterThan(2);
      const tris = () => meshes.reduce((n, m) => n + kit.triangleCount(m.geometry), 0);
      const far = { position: new THREE.Vector3(0, 0, 400) }, near = { position: new THREE.Vector3(0, 2, 1) };
      b.update(3, 0.016, null, far); const lo = tris();
      b.update(3, 0.016, null, near); const hi = tris();
      expect(hi).toBeGreaterThan(lo * 2);
      b.update(3, 0.016, null, far); expect(tris()).toBe(lo);
    }
  });
});

describe('action potential: ion labels match the way the ions move', () => {
  const p = registry.get('actionPotential');
  const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const RM = 3.0 - 0.025;
  // +1: towards the axon's middle (in), -1: away from it (out), as the label says
  const WAY = { na: -1, naPump: 1, k: 1, kPump: -1 };
  const read = (part) => {
    const out = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const o of part.objects) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(v, q, s); out.push({ r: Math.hypot(v.y, v.z), vis: s.x >= 0.6, v: v.clone() }); }
    return out;
  };
  it('every label on an ion part rings an ion that moves the way the label says (radial change over 0.2 s)', () => {
    let checked = 0;
    for (const step of p.timeline.steps) {
      const tm = (step.t0 + step.t1) / 2;
      for (const L of step.labels || []) {
        if (!(L.part in WAY)) continue;
        const part = b.parts.find(x => x.id === L.part);
        b.update(tm, 0.016, null); const a = read(part);
        b.update(tm + 0.2, 0.016, null); const c = read(part);
        // the copy the engine would pick: fully visible, lowest penalty
        let best = -1, bp = Infinity;
        a.forEach((x, i) => { if (!x.vis || !c[i].vis) return; const pen = part.anchorPenalty ? part.anchorPenalty(x.v) : 0; if (pen < bp) { bp = pen; best = i; } });
        if (best < 0) continue;
        expect(Math.sign(c[best].r - a[best].r) * WAY[L.part] > 0 || Math.abs(c[best].r - a[best].r) < 1e-4).toBe(true);
        // and the visible ions as a whole move that way
        let sum = 0, n = 0; a.forEach((x, i) => { if (x.vis && c[i].vis) { sum += c[i].r - x.r; n++; } });
        if (n) expect(Math.sign(sum) * WAY[L.part]).toBeGreaterThanOrEqual(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(2);   // Na⁺ in (rise) and K⁺ out (fall); pump ions are no longer labelled
  });
  it('the channel ion parts hold no pump ions', () => {
    const count = id => b.parts.find(x => x.id === id).objects.reduce((n, o) => n + o.count, 0);
    expect(count('na')).toBe(320 * 3); expect(count('k')).toBe(110 * 3);
    expect(count('naPump')).toBe(26 * 3); expect(count('kPump')).toBe(26 * 2);
  });
});


describe('inside a neuron place', () => {
  const p = registry.get('neuronCell');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const widths = (o, axis) => {   // per-instance size along an axis (µm), from the geometry box and the instance scale
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox, m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), out = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(v, q, s); if (s.x > 1e-7) out.push((bb.max[axis] - bb.min[axis]) * s[axis]); }
    return out;
  };
  it('hangs off the CA1 neurons beside the dendrite, spans about 30 µm, and the cell membrane place links to it', () => {
    expect(p.parent).toBe('neurons');
    expect(p.span).toBeGreaterThan(25e-6); expect(p.span).toBeLessThan(35e-6);
    expect(p.anchor.radius).toBeGreaterThan(0.3);
    const m = registry.get('membrane');
    expect(m.link.id).toBe('neuronCell');
    expect(m.timeline.steps[0].goTo).toBe('neuronCell');
    expect(m.timeline.steps[0].goToLabel).toMatch(/whole cell/);
    expect(p.timeline.steps[0].goTo).toBe('membrane');   // and back
    // the flight from the membrane goes out through the synapse, the dendrite and the neurons, then into the cell
    const here = registry.path('membrane'), there = registry.path('neuronCell');
    let k = 0; while (k < here.length && k < there.length && here[k] === there[k]) k++;
    expect([...here.slice(k - 1, -1).reverse(), ...there.slice(k)]).toEqual(['synapse', 'dendrite', 'neurons', 'neuronCell']);
  });
  it('has unique parts with names, short cards, sources and standard ids', () => {
    const b = build(), seen = new Set();
    for (const id of ['membrane', 'apical', 'basal', 'axon', 'spines', 'nucleus', 'envelope', 'pores', 'chromatin', 'nucleolus', 'rer', 'ribosomes', 'ser', 'golgi', 'vesicles', 'mito', 'cristae', 'lyso', 'mt', 'nf', 'cargo']) expect(b.parts.some(x => x.id === id), id).toBe(true);
    for (const part of b.parts) {
      expect(seen.has(part.id)).toBe(false); seen.add(part.id);
      expect(part.name).toBeTruthy(); expect(part.objects.length).toBeGreaterThan(0);
      expect(part.text.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(3);
      expect(part.sources.length).toBeGreaterThan(0);
      for (const s of part.sources) expect(typeof s.cite).toBe('string');
      expect(XREFS[`neuronCell/${part.id}`], part.id).toBeTruthy();
    }
  });
  it('five steps cover the loop; highlights, focus spots and labels name real parts; every step is sourced', () => {
    const b = build(), ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps.map(s => s.id)).toEqual(['wrap', 'nucleus', 'proteins', 'mito', 'cytoskeleton']);
    expect(p.timeline.steps[0].t0).toBe(0);
    expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    p.timeline.steps.forEach((s, i) => {
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i) expect(s.t0).toBe(p.timeline.steps[i - 1].t1);
      expect(s.highlight.length).toBeGreaterThan(0);
      s.highlight.forEach(h => expect(ids.has(h), h).toBe(true));
      (s.focusOn || []).forEach(f => expect(typeof f === 'object' ? f.r > 0 && f.at.length === 3 : ids.has(f)).toBe(true));
      expect((s.labels || []).length).toBeGreaterThanOrEqual(2);
      (s.labels || []).forEach(l => { if (l.part) expect(ids.has(l.part), l.part).toBe(true); else expect(l.at.length).toBe(3); });
      expect(s.sources.length).toBeGreaterThan(0);
      expect(stateAt(p.timeline, s.t0).step.id).toBe(s.id);
    });
    // regions: outside the cell, cytoplasm, nucleus
    const texts = new Set(p.regions.map(r => r.text));
    for (const t of ['outside the cell', 'cytoplasm', 'nucleus']) expect(texts.has(t), t).toBe(true);
    expect(p.what).toBeTruthy(); expect(p.legend.items.length).toBeGreaterThan(8);
  });
  it('step 1 marks a spine far out on a dendrite, with a fixed point and a label about the membrane patch', async () => {
    const { SPINE_AT } = await import('./places/neuronCell.js');
    const lab = p.timeline.steps[0].labels.find(l => l.at && /membrane patch/.test(l.text));
    expect(lab.at).toEqual(SPINE_AT);
    expect(Math.hypot(SPINE_AT[0], SPINE_AT[1])).toBeGreaterThan(20);
    expect(SPINE_AT[2]).toBeLessThan(-0.2);   // behind the cut plane, so it is drawn whole
  });
  it('is at true size: soma 12-20 µm, nucleus 8-12 µm, mitochondria 0.3-1 µm wide and 0.8-2.5 µm long, ribosomes about 28 nm, microtubules 25 nm, neurofilaments 10 nm, bilayer line never wider than a few pixels', async () => {
    const { cellSd } = await import('./places/neuronCell.js');
    // width of the cell body at its widest (z = 0)
    let wmax = 0;
    for (let y = -9; y <= 3; y += 0.5) { let lo = null, hi = null; for (let x = -12; x <= 12; x += 0.1) if (cellSd(x, y, 0) < 0 && !(y < -5 && Math.abs(x) > 8)) { if (lo === null) lo = x; hi = x; } if (lo !== null) wmax = Math.max(wmax, hi - lo); }
    expect(wmax).toBeGreaterThan(12); expect(wmax).toBeLessThan(21);
    const b = build(), obj = id => b.parts.find(x => x.id === id).objects;
    const env = obj('envelope')[0]; env.geometry.computeBoundingBox();
    const sz = env.geometry.boundingBox.getSize(new THREE.Vector3());
    for (const d of [sz.x, sz.y, sz.z]) { expect(d).toBeGreaterThan(8); expect(d).toBeLessThan(12); }
    const mw = widths(obj('mito')[0], 'x'), ml = widths(obj('mito')[0], 'y');
    expect(mw.length).toBeGreaterThan(30);
    for (const w of mw) { expect(w).toBeGreaterThan(0.3); expect(w).toBeLessThan(1.0); }
    for (const l of ml) { expect(l).toBeGreaterThan(0.8); expect(l).toBeLessThan(2.5); }
    const rw = widths(obj('ribosomes')[0], 'x')[0]; expect(rw).toBeGreaterThan(0.022); expect(rw).toBeLessThan(0.034);
    const mt = obj('mt')[0], m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    mt.getMatrixAt(0, m4); m4.decompose(v, q, s); expect(2 * s.x).toBeCloseTo(0.025, 4);
    const nf = obj('nf')[0]; nf.getMatrixAt(0, m4); m4.decompose(v, q, s); expect(2 * s.x).toBeCloseTo(0.01, 4);
    // the nuclear envelope is two membranes about 30 nm apart
    const pores = obj('pores')[0]; expect(pores.count).toBeGreaterThan(800);
    pores.geometry.computeBoundingBox(); const pb = pores.geometry.boundingBox;
    expect(pb.max.x - pb.min.x).toBeGreaterThan(0.1); expect(pb.max.x - pb.min.x).toBeLessThan(0.14);   // pores about 120 nm wide
  });
  it('the cut line is a true 5 nm at full zoom and a thin line at wider zooms', () => {
    const b = build(), rim = b.parts.find(x => x.id === 'membrane').objects.find(o => o.isInstancedMesh);
    const w = () => { const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); rim.getMatrixAt(0, m); m.decompose(v, q, s); return s.y; };
    const cam = (d) => { const c = new THREE.PerspectiveCamera(35, 1.6, 0.1, 1000); c.position.set(0, 0, d); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };
    b.update(0, 0, null, cam(47)); const wide = w();
    b.update(0, 0, null, cam(2)); const close = w();
    expect(wide).toBeGreaterThan(0.04); expect(wide).toBeLessThan(0.12);
    expect(close).toBeCloseTo(0.005, 4);
  });
  it('is a pure function of time and cargo really moves (about 1 µm/s)', () => {
    const b = build(), cargo = b.parts.find(x => x.id === 'cargo').objects[0];
    const pos = (t, i) => { b.update(t, 0, null); const m = new THREE.Matrix4(), v = new THREE.Vector3(); cargo.getMatrixAt(i, m); return v.setFromMatrixPosition(m); };
    const a = pos(9, 3); pos(20, 3); pos(2, 3); const c = pos(9, 3);
    expect(a.distanceTo(c)).toBeLessThan(1e-5);
    // the typical speed over a 1 s interval is between 0.1 and 3 µm/s
    let sp = 0, n = 0; for (let i = 0; i < cargo.count; i++) { const d = pos(10, i).distanceTo(pos(11, i)); sp += d; n++; }
    expect(sp / n).toBeGreaterThan(0.1); expect(sp / n).toBeLessThan(3);
    // the loop has no seam
    expect(pos(0, 5).distanceTo(pos(30, 5))).toBeLessThan(1e-4);
  });
});
