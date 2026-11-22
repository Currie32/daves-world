import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from './registry.js';
import './places/index.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { stateAt } from './timeline.js';
import { XREFS } from './xrefs.js';
import { CA, DG, KIND, classify, at, CA_LAYERS, DG_LAYERS, UNIT, OUTLINE, makeCells, pathways, srEnd, slmEnd, insideOutline } from './kit/hippoSection.js';
import { buildOrgan } from './kit/hippoOrgan.js';
import { CA1_ANCHOR } from './levels/hippocampus/bake.js';
import { loadLevelsForNode } from './levels/node.js';

await loadLevelsForNode();   // the place is a level package: it builds from its baked files, the generators are tested below
const organ = () => buildOrgan(new THREE.MeshBasicMaterial());   // the generator, run directly

const place = registry.get('hippocampus');
const build = () => place.build({ THREE, rng: createRng(place.id), kit, layer: null });

describe('hippocampus place', () => {
  it('builds with unique part ids, names, short text and sources', () => {
    const b = build();
    const seen = new Set();
    for (const p of b.parts) {
      expect(seen.has(p.id), p.id).toBe(false); seen.add(p.id);
      expect(p.name).toBeTruthy();
      expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(4);
      expect(p.objects.length, p.id).toBeGreaterThan(0);
      expect((p.sources || []).length, p.id).toBeGreaterThan(0);
    }
    for (const id of ['head', 'body', 'tail', 'fimbria', 'ca1', 'ca3', 'dentate', 'entorhinal', 'sr', 'sp', 'perforant']) expect(seen.has(id), id).toBe(true);
    b.update(0, 0.016, stateAt(place.timeline, 0));
    b.update(20, 0.016, stateAt(place.timeline, 20));
  }, 60000);

  it('five steps cover the loop; highlights, labels and focus name real parts; every step is sourced', () => {
    const ids = new Set(build().parts.map(p => p.id));
    const steps = place.timeline.steps;
    expect(steps).toHaveLength(5);
    expect(steps[0].t0).toBe(0); expect(steps.at(-1).t1).toBe(place.timeline.duration);
    steps.forEach((s, i) => {
      if (i) expect(s.t0).toBe(steps[i - 1].t1);
      s.highlight.forEach(h => expect(ids.has(h), h).toBe(true));
      (s.labels || []).forEach(l => { if (l.part) expect(ids.has(l.part), l.part).toBe(true); else expect(l.at.length).toBe(3); expect(l.text.length).toBeGreaterThan(2); });
      (s.focusOn || []).forEach(f => expect(f.r > 0 && f.at.length === 3).toBe(true));
      expect(s.sources.length).toBeGreaterThan(0);
      expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id);
    });
    expect(steps[0].prev ?? null).toBe(null); expect(steps[4].next ?? null).toBe(null);
  });

  it('is life size: the organ is 35 to 50 mm along its axis; the section 8 to 15 mm wide', () => {
    const { sp } = organ();
    let len = 0;
    for (let i = 1; i <= sp.organRings; i++) len += sp.P[i].distanceTo(sp.P[i - 1]);
    expect(len * UNIT * 1000).toBeGreaterThan(35); expect(len * UNIT * 1000).toBeLessThan(50);
    const xs = OUTLINE.map(p => p[0]);
    const w = (Math.max(...xs) - Math.min(...xs)) * UNIT * 1000;
    expect(w).toBeGreaterThan(8); expect(w).toBeLessThan(15);
  });

  it('the cut ring lies in the plane z = 0 and has the section outline', () => {
    const { sp, pieces } = organ();
    expect(Math.abs(sp.P[sp.iCut].z)).toBeLessThan(1e-6);
    expect(sp.T[sp.iCut].z).toBeCloseTo(1, 6);
    const m = pieces['bodyP:alveus'].geometry.attributes.position;
    let maxz = 0; for (let i = 0; i < Math.min(40, m.count); i++) maxz = Math.max(maxz, Math.abs(m.getZ(i)));
    expect(maxz).toBeLessThan(1e-4);   // the first ring of the posterior half is the cut ring
  });

  it('layers come in the right order across CA: alveus, oriens, pyramidale, radiatum, lacunosum-moleculare, then the sulcus', () => {
    const L = CA_LAYERS, order = ['alveus', 'so', 'sp', 'sr', 'slm'];
    for (let i = 1; i < order.length; i++) expect(L[order[i]][0]).toBeCloseTo(L[order[i - 1]][1], 6);
    const u = 0.3, k = {};
    const kinds = [-0.7, -0.35, 0, 0.5, 1.1].map(d => { const [x, y] = at(CA, u, d); return classify(x, y, k).kind; });
    expect(kinds).toEqual([KIND.alveus, KIND.so, KIND.sp, KIND.sr, KIND.slm]);
    expect(slmEnd(u)).toBeGreaterThan(srEnd(u));
    // dentate gyrus: hilus, granule cell layer, molecular layer going outwards
    const dk = [-0.4, 0, 0.3].map(e => { const [x, y] = at(DG, 0.3, e); return classify(x, y, k).kind; });
    expect(dk).toEqual([KIND.hilus, KIND.gcl, KIND.ml]);
    expect(DG_LAYERS.hilus[1]).toBeLessThan(DG_LAYERS.gcl[1]);
  });

  it('true layer thicknesses (mm): alveus 0.2-0.5, oriens 0.3-0.7, pyramidale 0.15-0.35, radiatum 0.7-1.3, molecular layer 0.4-0.8, granule layer 0.1-0.3', () => {
    const mm = ([a, b]) => (b - a) * UNIT * 1000;
    const L = CA_LAYERS;
    expect(mm(L.alveus)).toBeGreaterThan(0.2); expect(mm(L.alveus)).toBeLessThan(0.5);
    expect(mm(L.so)).toBeGreaterThan(0.3); expect(mm(L.so)).toBeLessThan(0.7);
    expect(mm(L.sp)).toBeGreaterThan(0.15); expect(mm(L.sp)).toBeLessThan(0.35);
    expect(mm(L.sr)).toBeGreaterThan(0.7); expect(mm(L.sr)).toBeLessThan(1.3);
    expect(mm(DG_LAYERS.ml)).toBeGreaterThan(0.4); expect(mm(DG_LAYERS.ml)).toBeLessThan(0.8);
    expect(mm(DG_LAYERS.gcl)).toBeGreaterThan(0.1); expect(mm(DG_LAYERS.gcl)).toBeLessThan(0.3);
  });

  it('the child place hangs in CA1 stratum radiatum, on the cut face, inside the outline', () => {
    const k = {};
    expect(CA1_ANCHOR[2]).toBe(0);
    expect(classify(CA1_ANCHOR[0], CA1_ANCHOR[1], k).kind).toBe(KIND.sr);
    expect(k.u).toBeGreaterThan(0.12); expect(k.u).toBeLessThan(0.5);   // inside CA1
    expect(insideOutline(CA1_ANCHOR[0], CA1_ANCHOR[1])).toBe(true);
    expect(registry.get('neurons').anchor.at).toEqual(CA1_ANCHOR);
    expect(registry.get('neurons').parent).toBe('hippocampus');
  });

  it('cells are real-sized (8 to 40 µm), the layers are dense, and the sample is seeded', () => {
    const c = makeCells();
    for (const [k, list] of Object.entries(c)) for (const cell of list.slice(0, 200)) {
      const um = cell.s * UNIT * 1e6;
      expect(um, k).toBeGreaterThan(8); expect(um, k).toBeLessThan(40);
    }
    expect(c.pyr.length).toBeGreaterThan(6000); expect(c.gran.length).toBeGreaterThan(6000);
    expect(makeCells().pyr[100].x).toBe(c.pyr[100].x);
  });

  it('every pathway starts and ends where the anatomy says', () => {
    const P = pathways(), k = {};
    const kindAt = ([x, y]) => classify(x, y, k).kind;
    // perforant path: begins in the entorhinal cortex (parahippocampal cortex), ends in the dentate molecular layer
    expect([KIND.phII, KIND.phIII, KIND.phI, KIND.phIV, KIND.phV]).toContain(kindAt(P.perforant.routes[0][0]));
    expect(kindAt(P.perforant.routes[0].at(-1))).toBe(KIND.ml);
    // mossy fibres: start in the granule layer, end along CA3
    expect(kindAt(P.mossy.routes[0][0])).toBe(KIND.gcl);
    k.u = 0; classify(...P.mossy.routes[0].at(-1), k); expect(k.u).toBeGreaterThan(0.58);
    // Schaffer collaterals: from CA3 into CA1 stratum radiatum
    k.u = 0; classify(...P.schaffer.routes[0][0], k); expect(k.u).toBeGreaterThan(0.58);
    classify(...P.schaffer.routes[0].at(-1), k); expect(k.kind).toBe(KIND.sr); expect(k.u).toBeLessThan(0.3);
  });

  it('standard ids exist for the parts that have one, with labels', () => {
    for (const id of ['fimbria', 'alveus', 'so', 'sp', 'sr', 'slm', 'sulcus', 'ca2', 'ca3', 'dml', 'gcl', 'hilus', 'entorhinal', 'perforant', 'mossy']) expect(XREFS[`hippocampus/${id}`], id).toBeTruthy();
  });
});
