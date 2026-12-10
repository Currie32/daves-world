import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import * as registry from './registry.js';
import './places/index.js';
import { loadLevelsForNode } from './levels/node.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { stateAt } from './timeline.js';
import { XREFS } from './xrefs.js';
import { glutamateGeometry } from './kit/ampaParts.js';
import * as TR from './transition.js';
import { ca1 } from './kit/pyramidal.js';
import { detail } from './engine/detail.js';
import { PAL, somaGeometry, dendriteGeometries, somaSd } from './kit/neuronMesh.js';
import { tubeSd } from './kit/sdf.js';

await loadLevelsForNode();   // the hippocampus is a level package: it builds from its baked files

const chain = ['brain', 'hippocampus', 'neurons', 'neuron', 'dendrite', 'synapse', 'actionPotential'];
const ids = [...chain, 'membrane', 'ampa', 'neuronCell', 'transport', 'mitochondrion', 'nucleus'];

describe('place registry', () => {
  it('has the sixteen places (the chain nucleus, chromatin, nucleosome, DNA below the neuron cell), a single root and no problems', () => {
    expect(registry.all().map(p => p.id).sort()).toEqual([...ids, 'chromatin', 'nucleosome', 'dna'].sort());
    expect(registry.validate()).toEqual([]);
    expect(registry.root().id).toBe('brain');
  });
  it('every place is reachable from brain, in order', () => {
    expect(registry.path('actionPotential')).toEqual(chain);
    expect(registry.path('membrane')).toEqual([...chain.slice(0, 6), 'membrane']);
    expect(registry.children('dendrite').map(p => p.id)).toEqual(['synapse']);
    expect(registry.children('neurons').map(p => p.id)).toEqual(['neuron']);
    expect(registry.children('neuron').map(p => p.id).sort()).toEqual(['dendrite', 'neuronCell']);
    expect(registry.path('neuronCell')).toEqual([...chain.slice(0, 4), 'neuronCell']);
    expect(registry.children('neuronCell').map(p => p.id).sort()).toEqual(['mitochondrion', 'nucleus', 'transport']);
    expect(registry.path('mitochondrion')).toEqual([...chain.slice(0, 4), 'neuronCell', 'mitochondrion']);
    expect(registry.path('transport')).toEqual([...chain.slice(0, 4), 'neuronCell', 'transport']);
    expect(registry.path('nucleus')).toEqual([...chain.slice(0, 4), 'neuronCell', 'nucleus']);
    expect(registry.children('synapse').map(p => p.id).sort()).toEqual(['actionPotential', 'ampa', 'membrane']);
  });
  it('spans shrink with depth and anchors sit inside a sensible radius', () => {
    const spans = chain.map(id => registry.get(id).span);
    // every level is smaller than the one above, except that one whole neuron (about 0.8 mm across its default view, true size) is
    // bigger than the patch of tissue drawn above it, whose neurons are shortened to fit (see the CA1 neurons place)
    for (let i = 1; i < spans.length; i++) if (chain[i] !== 'neuron') expect(spans[i]).toBeLessThan(spans[i - 1]);
    expect(spans[chain.indexOf('neuron')]).toBeLessThan(2 * spans[chain.indexOf('neurons')]);
    expect(spans[chain.indexOf('dendrite')]).toBeLessThan(spans[chain.indexOf('neuron')]);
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
    }, 60000);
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
    const navNear = nav.parent.children.find(c => c.isInstancedMesh && c !== nav && c.geometry === nav.userData.altGeometries?.[1]);
    const open = () => { let n = 0; for (const m of [nav, navNear].filter(Boolean)) { const ic = m.instanceColor.array; for (let i = 0; i < m.count; i++) if (ic[i * 3 + 1] - ic[i * 3] > 0.3) n++; } return n; };   // packed meshes: both forms, each holds only its own instances   // the open colour is teal (green well above red)
    b.update(0.5, 0.016, null); const rest = open();
    b.update(10, 0.016, null); const spike = open();
    expect(spike).toBeGreaterThan(rest + 10);
    expect(ball.userData.lodCount ?? ball.count).toBe(nav.userData.lodCount ?? nav.count);   // instance counts (mesh.count is the drawn number)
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
      // both places choose per instance through the detail owner (engine/detail.js)
      const tris = () => meshes.reduce((n, m) => n + kit.triangleCount(m.geometry), 0) + meshes.reduce((n, m) => n + m.parent.children.filter(c => c.isInstancedMesh && c !== m && c.geometry === m.userData.altGeometries[1]).reduce((k, c) => k + kit.triangleCount(c.geometry) * c.count, 0), 0);
      const far = { position: new THREE.Vector3(0, 0, 400) }, near = { position: new THREE.Vector3(0, 2, 1) };
      const drive = cam => { b.update(3, 0.016, null, cam); detail.view(cam, { fov: 35, viewPx: 820, owner: b }); };
      drive(far); const lo = tris();
      drive(near); const hi = tris();
      expect(hi).toBeGreaterThan(lo * 2);
      drive(far); expect(tris()).toBe(lo);
    }
  });
});

describe('action potential: ion labels match the way the ions move', () => {
  const p = registry.get('actionPotential');
  const b = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const RM = 3.0 - 0.025;
  // the sign of the change in radius as the ions move: -1 towards the axon's middle (in), +1 away from it (out)
  const WAY = { na: -1, naPump: 1, k: 1, kPump: -1 };
  const read = (part) => {
    const out = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const o of part.objects) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(v, q, s); out.push({ r: Math.hypot(v.y, v.z), vis: Math.hypot(m.elements[0], m.elements[1], m.elements[2]) >= 0.6, v: v.clone() }); }
    return out;
  };
  it('every label that says which way ions flow matches the way those ions move (radial change over 0.2 s)', () => {
    // labels ring the channel the ions stream through ("open K⁺ channel: K⁺ flows out ↑"); a single ion soon passes behind the
    // membrane, so it is never the target. Check the words against the ions themselves.
    let checked = 0;
    for (const step of p.timeline.steps) {
      const tm = (step.t0 + step.t1) / 2;
      for (const L of step.labels || []) {
        const m = /(Na⁺|K⁺) flows? (in|out)/.exec(L.text || '');
        if (!m) continue;
        const id = m[1] === 'Na⁺' ? 'na' : 'k', way = m[2] === 'in' ? 1 : -1;
        expect(WAY[id], L.text).toBe(-way);   // "in" means the radius shrinks (WAY -1)
        const part = b.parts.find(x => x.id === id);
        b.update(tm, 0.016, null); const a = read(part);
        b.update(tm + 0.2, 0.016, null); const c = read(part);
        // the visible ions as a whole move that way
        let sum = 0, n = 0; a.forEach((x, i) => { if (x.vis && c[i].vis) { sum += c[i].r - x.r; n++; } });
        expect(n, L.text).toBeGreaterThan(0);
        expect(Math.sign(sum) * WAY[id], L.text).toBeGreaterThan(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(2);   // Na⁺ in (rise) and K⁺ out (fall)
  });
  it('the channel ion parts hold no pump ions', () => {
    const count = id => b.parts.find(x => x.id === id).objects.reduce((n, o) => n + o.count, 0);
    expect(count("na")).toBe(320 * 6); expect(count("k")).toBe(110 * 6);
    expect(count('naPump')).toBe(26 * 3); expect(count('kPump')).toBe(26 * 2);
  });
});


describe('inside a neuron place', () => {
  const p = registry.get('neuronCell');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const widths = (o, axis) => {   // per-instance size along an axis (µm), from the geometry box and the instance scale
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox, m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), out = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.decompose(v, q, s); if (Math.hypot(m.elements[0], m.elements[1], m.elements[2]) > 1e-7) out.push((bb.max[axis] - bb.min[axis]) * s[axis]); }
    return out;
  };
  it('hangs off the whole neuron, on its cell body, beside the dendrite, spans about 30 µm, and the cell membrane place links to it', () => {
    expect(p.parent).toBe('neuron');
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
    expect([...here.slice(k - 1, -1).reverse(), ...there.slice(k)]).toEqual(['synapse', 'dendrite', 'neuron', 'neuronCell']);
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
    // every mitochondrion is drawn from its own model at the layout's width and length: 0.3-1 µm wide, 0.8-2.5 µm long, and the merged mesh spans them
    const { LAYOUT } = await import('./places/neuronCell.js');
    expect(LAYOUT.mitos.length).toBeGreaterThan(30);
    for (const m of LAYOUT.mitos) { expect(m.w).toBeGreaterThan(0.3); expect(m.w).toBeLessThan(1.0); expect(m.L).toBeGreaterThan(0.8); expect(m.L).toBeLessThan(2.5); }
    const mo = obj('mito')[0]; mo.geometry.computeBoundingBox();
    const mb = mo.geometry.boundingBox;
    expect(mb.max.x - mb.min.x).toBeGreaterThan(8); expect(mb.max.y - mb.min.y).toBeGreaterThan(8);   // spread over the cell body and the branches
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


describe('inside a neuron is the same cell as the whole neuron, cut open', () => {
  const p = registry.get('neuronCell');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const part = (b, id) => b.parts.find(x => x.id === id);
  const cell = ca1();
  const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  afterEach(() => { vi.restoreAllMocks(); });
  it('the soma surface has exactly the vertices of the whole neuron soma', () => {
    const b = build(), outer = part(b, 'membrane').objects[0], ref = somaGeometry(cell).attributes.position.array, got = outer.geometry.attributes.position.array;
    expect(got.length).toBe(ref.length);
    for (let i = 0; i < ref.length; i++) if (got[i] !== ref[i]) { expect(got[i]).toBe(ref[i]); break; }
    expect(outer.geometry.index.count).toBeLessThan(somaGeometry(cell).index.count);   // only the domes that would close the branches off are left out
    expect(outer.geometry.index.count).toBeGreaterThan(0.9 * somaGeometry(cell).index.count);
  });
  it('every vertex of every branch tube is a vertex of the whole neuron tubes, and the centrelines used are the cell\'s own branches', async () => {
    const b = build(), parent = dendriteGeometries(cell);
    // find the child's tube meshes through the parts: each outer (front-side) mesh of the apical / basal parts
    const mine = [...part(b, 'apical').objects, ...part(b, 'basal').objects].filter(o => o.material.side === THREE.FrontSide);
    expect(mine.length).toBe(4);
    const all = new Set(); for (const k of ['apical', 'oblique', 'tuft', 'basal']) { const pa = parent[k].attributes.position; for (let i = 0; i < pa.count; i++) all.add(key(pa.getX(i), pa.getY(i), pa.getZ(i))); }
    for (const m of mine) { const pa = m.geometry.attributes.position; expect(pa.count).toBeGreaterThan(100); for (let i = 0; i < pa.count; i++) if (!all.has(key(pa.getX(i), pa.getY(i), pa.getZ(i)))) { expect(key(pa.getX(i), pa.getY(i), pa.getZ(i))).toBe('in the parent'); break; } }
    const { CONTENT_BRANCHES } = await import('./places/neuronCell.js');
    expect(CONTENT_BRANCHES.length).toBeGreaterThan(8);
    for (const br of CONTENT_BRANCHES) expect(cell.branches.includes(br)).toBe(true);
  });
  it('the spines drawn are the cell\'s own spines, in the whole neuron\'s material', () => {
    const b = build(), sp = part(b, 'spines');
    const cam = new THREE.PerspectiveCamera(35, 1.6, 0.1, 1e4); cam.position.set(-27, -16, 20); cam.lookAt(-27, -16, 0); cam.updateMatrixWorld();
    b.update(0, 0, null, cam);
    const S = cell.spines, pos = new Set(); for (let i = 0; i < S.n; i++) pos.add(key(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]));
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3(); let n = 0;
    for (const o of sp.objects) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); expect(pos.has(key(v.x, v.y, v.z))).toBe(true); n++; }
    expect(n).toBeGreaterThan(5);
    expect(sp.objects[0].material.userData.pal).toBe(PAL.spines);
  });
  it('the outside uses the whole neuron\'s palette entries (the same objects)', () => {
    const b = build(), pal = id => part(b, id).objects.filter(o => o.material.side !== THREE.BackSide).map(o => o.material.userData.pal);
    expect(pal('membrane')[0]).toBe(PAL.soma);
    for (const x of pal('apical')) expect([PAL.apical, PAL.oblique, PAL.tuft]).toContain(x);
    expect(pal('basal')).toEqual([PAL.basal]);
    expect(pal('axon')).toEqual([PAL.ais, PAL.axon]);
    // the inner face is a lighter tone of the same colours
    const lin = part(b, 'membrane').objects[1].material.userData.pal.real, out = PAL.soma.real, lum = c => new THREE.Color(c).getHSL({}).l;
    lin.forEach((c, i) => expect(lum(c)).toBeGreaterThan(lum(out[i])));
  });
  it('a zoom from the whole neuron into the cell body keeps the scale: the child maps onto the parent 1 to 1', () => {
    const vh = TR.viewHeight(p.camera.pos, p.camera.target);
    expect(TR.childScale(p.anchor, vh)).toBeGreaterThan(0.99); expect(TR.childScale(p.anchor, vh)).toBeLessThan(1.01);
    expect(p.anchor.at).toEqual([0, 0, 0]);
  });
  it('the cut starts with nothing cut and nothing inside drawn, sweeps to z = 0 after arrival, and then the inside shows', () => {
    const b = build(), org = part(b, 'mito').objects[0], rim = part(b, 'membrane').objects.find(o => o.isInstancedMesh);
    let now = 1000; vi.spyOn(performance, 'now').mockImplementation(() => now);
    expect(b.cut).toBe(0);   // built open: the finished picture for everything that does not come from a zoom
    b.arrive();
    expect(b.cutPlane.constant).toBeGreaterThanOrEqual(25);
    const hidden = o => { for (let q = o; q; q = q.parent) if (!q.visible) return true; return false; };
    b.root.updateMatrixWorld(true);
    expect(hidden(org)).toBe(true); expect(hidden(rim)).toBe(true);
    for (const o of part(b, 'membrane').objects.filter(x => x.isMesh && !x.isInstancedMesh)) expect(o.material.clippingPlanes).toEqual([b.cutPlane]);
    expect(org.material.clippingPlanes).toEqual([b.cutPlane]);   // organelles use the same plane
    const cam = new THREE.PerspectiveCamera(35, 1.6, 0.1, 1e4); cam.position.set(...p.camera.pos); cam.lookAt(...p.camera.target); cam.updateMatrixWorld();
    b.update(0, 0, null, cam); expect(b.cutPlane.constant).toBeGreaterThanOrEqual(25); expect(hidden(org)).toBe(true);
    let last = b.cutPlane.constant;
    for (let k = 0; k < 40; k++) { now += 100; b.update(0, 0, null, cam); expect(b.cutPlane.constant).toBeLessThanOrEqual(last + 1e-9); last = b.cutPlane.constant; }
    expect(b.cutPlane.constant).toBe(0);
    expect(hidden(org)).toBe(false); expect(hidden(rim)).toBe(false);
    expect(p.animated).toBe(false);
  });
  it('after the cut every organelle, filament and cargo path lies inside the cell body or a branch tube', async () => {
    const { LAYOUT, cellSd, CONTENT_BRANCHES } = await import('./places/neuronCell.js');
    expect(cellSd(0, 0, 0)).toBeLessThan(0); expect(somaSd(cell)(0, 0, 0)).toBe(cellSd(0, 0, 0));
    const inside = (q, m = 0) => cellSd(q[0], q[1], q[2]) < -m || CONTENT_BRANCHES.some(br => tubeSd(q[0], q[1], q[2], br.P, br.R, 0, br.n - 1) < -m);
    const bad = [];
    const chk = (what, q, m) => { if (!inside(q, m)) bad.push(what + ' ' + q.map(v => v.toFixed(2))); };
    for (const m of LAYOUT.mitos) for (const sgn of [-1, 0, 1]) chk('mito', [m.p[0] + m.dir[0] * m.L / 2 * sgn, m.p[1] + m.dir[1] * m.L / 2 * sgn, m.p[2] + m.dir[2] * m.L / 2 * sgn], 0.1);
    for (const l of LAYOUT.lyso) chk('lyso', l.p, l.r * 0.5);
    for (const v of LAYOUT.vesicles) chk('vesicle', v.p, 0.1);
    for (const v of LAYOUT.golgiVes) chk('golgi vesicle', v.p, 0.1);
    for (const st of LAYOUT.stacks) chk('stack', st.c, 0.3);
    for (const t of LAYOUT.ser) for (const q of t) chk('ser', q, 0.02);
    for (const f of [...LAYOUT.mts, ...LAYOUT.nfs]) for (const q of f.pts) chk(f.branch + ' filament', q, 0.02);
    expect(bad.slice(0, 5)).toEqual([]);
    expect(LAYOUT.mts.length).toBeGreaterThan(80); expect(LAYOUT.mitos.length).toBeGreaterThan(45); expect(LAYOUT.mitos.length).toBeLessThan(65);
  });
  it('the fixed points of step 1 (dendrites, axon) hit drawn surface from the step camera, also where the centre line itself is cut away', () => {
    const b = build(), cam = new THREE.PerspectiveCamera(35, 1.6, 0.1, 1e4); cam.position.set(6, 8, 103); cam.lookAt(6, 8, -1); cam.updateMatrixWorld();
    b.update(0, 0, null, cam); b.root.updateMatrixWorld(true);
    const pick = []; for (const q of b.parts) for (const o of q.objects) o.traverse(m => { if (m.isMesh) pick.push(m); });
    const ray = new THREE.Raycaster(), v = new THREE.Vector3();
    for (const l of p.timeline.steps[0].labels.filter(x => x.at && !x.part)) {
      const dir = new THREE.Vector3(...l.at).sub(cam.position).normalize(), dist = cam.position.distanceTo(v.set(...l.at));
      ray.set(cam.position, dir); ray.near = 0.1; ray.far = dist * 1.6;
      const hit = ray.intersectObjects(pick, false).find(h => !(h.object.material.clippingPlanes || []).some(pl => pl.distanceToPoint(h.point) < 0));
      expect(hit, l.text).toBeTruthy();
      expect(Math.abs(v.set(...l.at).project(cam).y), l.text + ' is inside the picture').toBeLessThan(0.9);
    }
  });
  it('the inner face is pink (the outside\'s hue, a little lighter), not white', () => {
    const b = build(), lin = part(b, 'membrane').objects[1].material.userData.pal.real, hsl = c => new THREE.Color(c).getHSL({});
    lin.forEach((c, i) => {
      const a = hsl(c), o = hsl(PAL.soma.real[i]);
      expect(Math.abs(a.h - o.h) * 360).toBeLessThan(6);
      expect(a.l).toBeGreaterThan(o.l); expect(a.l).toBeLessThan(0.8); expect(a.s).toBeGreaterThan(0.3);
    });
  });
  it('has the whole neuron\'s two looks; in the stained look the membrane surfaces take the stain palette and the organelles keep their colours', () => {
    expect(p.looks.map(l => l.id)).toEqual(['realistic', 'stained']);
    expect(p.looks[1].note).toMatch(/organelles/);
    const b = build(), skin = [...part(b, 'membrane').objects, ...part(b, 'apical').objects, ...part(b, 'basal').objects, ...part(b, 'axon').objects, ...part(b, 'spines').objects].filter(o => o.material.userData.pal);
    expect(skin.length).toBeGreaterThan(8);
    const org = part(b, 'mito').objects[0].material.color.getHex();
    b.setLook('stained'); expect(b.getLook()).toBe('stained');
    for (const o of skin) { const u = o.material.userData; expect(u.uThick.value.getHex()).toBe(new THREE.Color(u.pal.stain[1]).getHex()); }
    expect(part(b, 'mito').objects[0].material.color.getHex()).toBe(org);
    b.setLook('realistic');
    for (const o of skin) { const u = o.material.userData; expect(u.uThick.value.getHex()).toBe(new THREE.Color(u.pal.real[1]).getHex()); }
  });
  it('the marked spine is one of the cell\'s own spines, a mushroom spine behind the cut plane that faces sideways', async () => {
    const { MARKED, SPINE_AT } = await import('./places/neuronCell.js');
    expect(cell.spines.kind[MARKED.index]).toBe(0);
    expect(cell.branches[cell.spines.branch[MARKED.index]].kind).toBe('basal');
    expect(Math.hypot(...SPINE_AT.slice(0, 2))).toBeGreaterThan(20);
    expect(SPINE_AT[2]).toBeLessThan(-0.2);
  });
});


describe('a whole neuron place', () => {
  const p = registry.get('neuron');
  const build = () => p.build({ THREE, rng: createRng(p.id), kit, layer: null });
  const tris = o => { let n = 0; o.traverse(m => { if (m.isInstancedMesh) n += m.count * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; else if (m.isMesh && m.visible) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return n; };
  const cam = (pos, target) => { const c = new THREE.PerspectiveCamera(35, 1.6, 0.1, 1e5); c.position.set(...pos); c.lookAt(...target); c.updateMatrixWorld(); return c; };
  it('is the level between the CA1 tissue and the cell body, the dendrite and everything below', async () => {
    expect(p.parent).toBe('neurons');
    expect(p.name).toBe('A whole neuron');
    expect(registry.children('neuron').map(x => x.id).sort()).toEqual(['dendrite', 'neuronCell']);
    expect(registry.path('dendrite')).toEqual(['brain', 'hippocampus', 'neurons', 'neuron', 'dendrite']);
    expect(registry.path('synapse').slice(0, 5)).toEqual(['brain', 'hippocampus', 'neurons', 'neuron', 'dendrite']);
    // true size: the view is about 0.8 mm across, one scene unit is a micrometre
    expect(p.span).toBeGreaterThan(0.5e-3); expect(p.span).toBeLessThan(1.2e-3);
    // the cell body of the "Inside a neuron" place and the dendrite place hang on this cell, at the same scale (1 unit = 1 µm)
    const { SOMA_ANCHOR, OBLIQUE_ANCHOR } = await import('./places/neuron.js');
    expect(registry.get('neuronCell').anchor.at).toEqual(SOMA_ANCHOR);
    expect(registry.get('dendrite').anchor.at).toEqual(OBLIQUE_ANCHOR);
    expect(registry.get('neuronCell').anchor.radius).toBeCloseTo(registry.get('neuronCell').span / 2 / 1e-6, 3);
    expect(registry.get('dendrite').anchor.radius).toBeCloseTo(registry.get('dendrite').span / 2 / 1e-6, 3);
    // the big child needs a tighter zoom trigger than the default, so it does not open as soon as the tissue is nudged
    expect(p.anchor.zoomK).toBeLessThan(0.5);
    expect(p.anchor.radius).toBeCloseTo(p.span / 2 / 30e-6, 3);
  });
  it('the anchored dendrite runs along x like the dendrite place, about 1 µm thick, in the middle of a spiny oblique branch', async () => {
    const { ca1 } = await import('./kit/pyramidal.js');
    const cell = ca1(), a = cell.anchors.oblique, b = cell.branches[a.branch];
    expect(b.kind).toBe('oblique');
    const i = a.index, d = [b.P[i * 3 + 3] - b.P[i * 3 - 3], b.P[i * 3 + 4] - b.P[i * 3 - 2], b.P[i * 3 + 5] - b.P[i * 3 - 1]], L = Math.hypot(...d);
    expect(Math.abs(d[0]) / L).toBeGreaterThan(0.95);
    expect(2 * b.R[i]).toBeGreaterThan(0.85); expect(2 * b.R[i]).toBeLessThan(1.25);
    expect(cell.spines.branch.reduce((n, x) => n + (x === a.branch ? 1 : 0), 0)).toBeGreaterThan(40);
  });
  it('has unique parts with names, short cards, sources and standard ids', () => {
    const b = build(), seen = new Set();
    for (const id of ['soma', 'nucleus', 'apical', 'oblique', 'tuft', 'basal', 'spines', 'ais', 'axon']) expect(b.parts.some(x => x.id === id), id).toBe(true);
    for (const part of b.parts) {
      expect(seen.has(part.id)).toBe(false); seen.add(part.id);
      expect(part.name).toBeTruthy(); expect(part.objects.length).toBeGreaterThan(0);
      expect(part.text.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(3);
      expect(part.sources.length).toBeGreaterThan(0);
      expect(XREFS[`neuron/${part.id}`], part.id).toBeTruthy();
    }
    expect(XREFS.neuron.map(x => x[0])).toEqual(expect.arrayContaining(['CL:0000598', 'UBERON:0005371', 'UBERON:0002313', 'UBERON:0005372', 'UBERON:0007640']));
  });
  it('is true to published proportions: height, soma, trunk, basal skirt, dendrite length, axon', async () => {
    const { ca1, SOMA_DIMS, growCA1 } = await import('./kit/pyramidal.js');
    const { stats: s, branches, trunk, AIS } = ca1();
    expect(s.height).toBeGreaterThan(400); expect(s.height).toBeLessThan(600);                    // µm, tip of the tuft to the end of the basal dendrites
    expect(SOMA_DIMS.width).toBeGreaterThan(15); expect(SOMA_DIMS.width).toBeLessThan(20);
    expect(SOMA_DIMS.height).toBeGreaterThan(15); expect(SOMA_DIMS.height).toBeLessThan(20);
    expect(s.trunkLength).toBeGreaterThan(280); expect(s.trunkLength).toBeLessThan(420);
    expect(2 * trunk.R[10]).toBeGreaterThan(2.6); expect(2 * trunk.R[10]).toBeLessThan(4);        // about 3 µm across near the cell body
    expect(2 * trunk.R[trunk.n - 1]).toBeGreaterThan(0.8); expect(2 * trunk.R[trunk.n - 1]).toBeLessThan(1.5);   // about 1 µm across at the tuft
    expect(s.primaryBasal).toBeGreaterThanOrEqual(4); expect(s.primaryBasal).toBeLessThanOrEqual(8);
    const basalW = s.basalBox.max[0] - s.basalBox.min[0]; expect(basalW).toBeGreaterThan(150); expect(basalW).toBeLessThan(260);
    expect(s.dendriteLength).toBeGreaterThan(10000); expect(s.dendriteLength).toBeLessThan(15000);   // 10-15 mm
    expect(s.obliques).toBeGreaterThanOrEqual(15);
    expect(branches.filter(b => b.kind === 'tuft').length).toBeGreaterThan(8);
    // axon: the initial segment is 30-40 µm, the axon thin (0.5-1 µm across) and long, with a few collaterals
    expect(AIS.s1 - AIS.s0).toBeGreaterThanOrEqual(30); expect(AIS.s1 - AIS.s0).toBeLessThanOrEqual(40);
    const ax = branches.find(b => b.kind === 'axon');
    for (let i = Math.round(AIS.s1 / 2); i < ax.n; i += 20) { expect(2 * ax.R[i]).toBeGreaterThan(0.5); expect(2 * ax.R[i]).toBeLessThan(1.05); }
    expect(branches.filter(b => b.kind === 'collateral').length).toBeGreaterThanOrEqual(3);
    expect(s.axonLength).toBeGreaterThan(800);
    // the same seed always grows the same cell
    const again = growCA1();
    expect(again.stats.dendriteLength).toBe(s.dendriteLength); expect(again.spines.n).toBe(s.spines);
  });
  it('has about 25,000 spines (20,000 to 30,000), 1-3 per µm on obliques and basal dendrites, fewer on the trunk and tuft, of three shapes', async () => {
    const { ca1 } = await import('./kit/pyramidal.js');
    const { spines, branches } = ca1();
    expect(spines.n).toBeGreaterThan(20000); expect(spines.n).toBeLessThan(30000);
    const len = {}, cnt = {};
    for (const b of branches) len[b.kind] = (len[b.kind] || 0) + b.len;
    for (let i = 0; i < spines.n; i++) { const k = branches[spines.branch[i]].kind; cnt[k] = (cnt[k] || 0) + 1; }
    for (const k of ['oblique', 'basal']) { const d = cnt[k] / len[k]; expect(d, k).toBeGreaterThan(1.0); expect(d, k).toBeLessThan(3.0); }
    expect(cnt.tuft / len.tuft).toBeLessThan(cnt.oblique / len.oblique);
    expect(cnt.apical / len.apical).toBeLessThan(0.6);
    expect(new Set(spines.kind)).toEqual(new Set([0, 1, 2]));
  });
  it('spine shapes are true size: 0.5 to 1.5 µm long, heads 0.2 to 0.35 µm in radius', async () => {
    const { spineGeometries } = await import('./kit/neuronMesh.js');
    const { high, mid, low } = spineGeometries();
    for (const [k, [lo, hi]] of Object.entries({ 0: [1.1, 1.3], 1: [1.3, 1.5], 2: [0.5, 0.7] })) {
      for (const g of [high[k], mid[k]]) { g.computeBoundingBox(); const bb = g.boundingBox; expect(bb.max.y).toBeGreaterThan(lo); expect(bb.max.y).toBeLessThan(hi); expect(bb.max.x).toBeLessThan(0.36); expect(bb.max.x).toBeGreaterThan(0.1); }
    }
    low.computeBoundingBox(); expect(low.boundingBox.max.y).toBeLessThan(1.3);
  });
  it('builds, and keeps the triangle count in budget at the default view and close up', () => {
    const b = build();
    const root = b.root, def = cam([40, 200, 1310], [10, 185, 0]);
    b.update(0, 0.016, null, def); b.update(5, 0.016, null, def);
    const far = tris(root);
    expect(far).toBeGreaterThan(50000); expect(far).toBeLessThan(400000);
    expect(b.stats.hi + b.stats.mid + b.stats.low).toBe(0);                       // too small to resolve: the spines are one point each
    // close to a dendrite: spines appear, in full shape near and simple shapes farther away, never more than the cap
    b.view(cam([35, 128, 24], [31, 128, 0]));
    expect(b.stats.hi).toBeGreaterThan(20); expect(b.stats.hi).toBeLessThanOrEqual(1500);
    expect(tris(root)).toBeLessThan(900000);
    b.view(cam([0, 0, 60], [0, 0, 0]));          // the cell body from 60 µm
    expect(tris(root)).toBeLessThan(900000);
    let meshes = 0; root.traverse(m => { if ((m.isMesh || m.isPoints) && m.visible && (!m.isInstancedMesh || m.count > 0)) meshes++; });
    expect(meshes).toBeLessThan(40);
  });
  it('thin branches can still be picked at the default view', () => {
    const b = build();
    b.view(cam([40, 200, 1310], [10, 185, 0]));
    const mesh = b.parts.find(x => x.id === 'oblique').objects[0];
    const A = [31, 128, 0];   // the anchored oblique branch
    const rc = new THREE.Raycaster(new THREE.Vector3(A[0], A[1], 100), new THREE.Vector3(0, 0, -1));
    const hits = []; mesh.raycast(rc, hits);
    expect(hits.length).toBe(1);
    expect(hits[0].point.z).toBeCloseTo(0, 0);
  });
  it('offers a realistic and a stained (Golgi) look', () => {
    expect(p.looks.map(l => l.id)).toEqual(['realistic', 'stained']);
    expect(p.looks[1].note).toMatch(/silver chromate/);
    const b = build(), soma = b.parts.find(x => x.id === 'soma').objects[0], nuc = b.parts.find(x => x.id === 'nucleus').objects[0];
    const thick = () => soma.material.userData.uThick.value.getHex();
    const real = thick(); b.setLook('stained'); const stained = thick();
    expect(stained).not.toBe(real);
    expect(new THREE.Color(stained).getHSL({}).l).toBeLessThan(0.1);
    expect(nuc.visible).toBe(false);
    b.setLook('realistic'); expect(thick()).toBe(real); expect(nuc.visible).toBe(true);
    b.setLook('nonsense'); expect(b.getLook()).toBe('realistic');
  });
  it('five steps; highlights, focus spots and labels name real parts; every step is sourced; step 4 links to the action potential', () => {
    const b = build(), ids = new Set(b.parts.map(x => x.id));
    expect(p.timeline.steps.map(s => s.id)).toEqual(['whole', 'dendrites', 'soma', 'ais', 'axon']);
    expect(p.timeline.steps[0].t0).toBe(0); expect(p.timeline.steps.at(-1).t1).toBe(p.timeline.duration);
    p.timeline.steps.forEach((s, i) => {
      expect(s.t1).toBeGreaterThan(s.t0);
      if (i) expect(s.t0).toBe(p.timeline.steps[i - 1].t1);
      expect(s.highlight.length).toBeGreaterThan(0);
      s.highlight.forEach(h => expect(ids.has(h), h).toBe(true));
      (s.focusOn || []).forEach(f => expect(typeof f === 'object' ? f.r > 0 && f.at.length === 3 : ids.has(f)).toBe(true));
      expect((s.labels || []).length).toBeGreaterThanOrEqual(2);
      (s.labels || []).forEach(l => { if (l.part) expect(ids.has(l.part), l.part).toBe(true); expect(l.at || l.part).toBeTruthy(); if (l.at) expect(l.at.length).toBe(3); });
      expect(s.sources.length).toBeGreaterThan(0);
      expect(s.text.split(/\s+/).length).toBeLessThan(70);
      expect(stateAt(p.timeline, s.t0).step.id).toBe(s.id);
    });
    const step = id => p.timeline.steps.find(s => s.id === id);
    expect(step('ais').goTo).toBe('actionPotential'); expect(registry.get('actionPotential')).toBeTruthy();
    expect(step('dendrites').goTo).toBe('dendrite'); expect(step('soma').goTo).toBe('neuronCell');
    // the steps are linked in the knowledge graph, and the last one leads on to the synapse
    expect(step('whole').prev).toBe(null); expect(step('whole').next).toBe('neuron/dendrites');
    expect(step('ais').prev).toBe('neuron/soma'); expect(step('axon').next).toBe('synapse/ap');
    expect(registry.get('synapse').timeline.steps.find(s => s.id === 'ap').prev).toBe('neuron/axon');
    // regions name the four hippocampal layers, and one edge note says the axon goes on
    const texts = p.regions.map(r => r.text);
    for (const t of ['stratum oriens', 'stratum pyramidale', 'stratum radiatum', 'stratum lacunosum-moleculare']) expect(texts, t).toContain(t);
    expect(texts.some(t => /continues several mm/.test(t))).toBe(true);
    expect(p.what).toBeTruthy(); expect(p.legend.items.length).toBeGreaterThanOrEqual(5);
  });
  it('every label point lies on the part it names', async () => {
    const { ca1 } = await import('./kit/pyramidal.js');
    const cell = ca1();
    const nearBranch = (pt, kinds) => cell.branches.filter(x => kinds.includes(x.kind)).some(x => { for (let i = 0; i < x.n; i++) if (Math.hypot(x.P[i * 3] - pt[0], x.P[i * 3 + 1] - pt[1], x.P[i * 3 + 2] - pt[2]) < Math.max(x.R[i], 0.6) + 1.2) return true; return false; });
    const kinds = { apical: ['apical'], oblique: ['oblique'], tuft: ['tuft'], basal: ['basal'], ais: ['axon'], axon: ['axon', 'collateral'] };
    for (const s of p.timeline.steps) for (const l of s.labels) {
      if (!l.part || !l.at || l.part === 'spines') continue;
      if (l.part === 'soma') { expect(Math.hypot(l.at[0], l.at[1] + 2, l.at[2]), l.text).toBeLessThan(9); continue; }
      expect(nearBranch(l.at, kinds[l.part]), `${s.id}: ${l.text}`).toBe(true);
    }
  });
});

describe('true size: nothing is enlarged', () => {
  const buildOf = id => { const p = registry.get(id); return p.build({ THREE, rng: createRng(p.id), kit, layer: null }); };
  // radius of a part's first mesh, in nm (units: the place's metres per scene unit)
  const radiusNm = (b, id, unitNm) => { const g = b.parts.find(x => x.id === id).objects[0].geometry; g.computeBoundingSphere(); return g.boundingSphere.radius * unitNm; };
  const within = (v, want) => { expect(v).toBeGreaterThan(want * 0.75); expect(v).toBeLessThan(want * 1.25); };
  it('hydrated ions are about 0.4 nm across (radius 0.2 nm) in the action potential, synapse and AMPA receptor places', () => {
    const ap = buildOf('actionPotential'), syn = buildOf('synapse'), am = buildOf('ampa');
    for (const id of ['na', 'k', 'naPump', 'kPump']) within(radiusNm(ap, id, 100), 0.2);
    for (const id of ['ca', 'caSp', 'na', 'mg']) within(radiusNm(syn, id, 150), 0.2);
    for (const id of ['na', 'k']) within(radiusNm(am, id, 1) , 0.2);   // the AMPA geometry is written in nm
  });
  it('glutamate is about 0.7 nm long in the synapse and AMPA places', () => {
    const syn = buildOf('synapse');
    within(radiusNm(syn, 'glu', 150) * 2, 0.7);       // a sphere of the molecule's size
    const g = glutamateGeometry(); g.computeBoundingBox(); const s = new THREE.Vector3(); g.boundingBox.getSize(s);   // written in nm, drawn at scale 1
    within(Math.max(s.x, s.y, s.z) - 0.2, 0.7);   // minus one atom diameter: the length between the end atoms' centres
  });
  it('channels and pumps in the action potential place are drawn at 1 times life size', () => {
    const ap = buildOf('actionPotential');
    const g = ap.parts.find(x => x.id === 'nav').objects[0].geometry; g.computeBoundingBox();
    const s = new THREE.Vector3(); g.boundingBox.getSize(s);
    within(Math.max(s.x, s.y, s.z) * 100, 10);   // a Na+ channel is about 10 nm
  });
});
