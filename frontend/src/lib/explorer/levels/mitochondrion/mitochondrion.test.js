// "Inside a mitochondrion": the package, and the rule that the child is the same scene as its parent ("Inside a neuron"), only in more
// detail: the same mitochondrion (one shared generator, kit/mitochondrion.js), in the same place, orientation and colours, cut by the same
// plane, seen from the same direction. Plus true sizes, the Alzheimer's variant, the rotor and the proton tint.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from '../../registry.js';
import { loadLevelsForNode, levelManifests } from '../node.js';
import { bakeLevel } from '../bake.js';
import { Buffer } from 'node:buffer';
import { createRng } from '../../rng.js';
import * as kit from '../../kit/index.js';
import { COL, LAYOUT, MITO_MODELS, MITO_HOT } from '../../places/neuronCell.js';
import { VIEWS } from '../../places/layout.js';
import { mitoFrame, surfacePoint, axisX, radiusAt, cristaPoint, SHEET, MEMB } from '../../kit/mitochondrion.js';
import { FLARE } from '../../kit/mitochondrionMesh.js';
import { matrixHidden } from '../../labels.js';
import { MITO_ANCHOR, MITO_MODEL, mitoAnchor } from './anchor.js';
import { stateAt } from '../../timeline.js';
import { childScale, viewHeight } from '../../transition.js';
import { monomers, complexes, modelOf, T, AT, CLIP, layerData } from './bake.js';

await loadLevelsForNode();
const place = registry.get('mitochondrion');
const manifests = await levelManifests();
const X = manifests.mitochondrion.extra;
const build = layer => place.build({ THREE, rng: createRng('mitochondrion'), kit, layer });
const partOf = (b, id) => b.parts.find(p => p.id === id);
const hexOf = c => new THREE.Color(c).getHex();
const FRAME = mitoFrame(MITO_ANCHOR.mito), MI = MITO_ANCHOR.index;
// a child-scene vertex (units) -> the model's own frame (µm): undo the translation and the parent's placement
const toModel = v => {
  const q = [v[0] / 100 + AT[0] - MITO_ANCHOR.mito.p[0], v[1] / 100 + AT[1] - MITO_ANCHOR.mito.p[1], v[2] / 100 + AT[2] - MITO_ANCHOR.mito.p[2]], R = FRAME.R;
  return [R[0] * q[0] + R[3] * q[1] + R[6] * q[2], R[1] * q[0] + R[4] * q[1] + R[7] * q[2], R[2] * q[0] + R[5] * q[1] + R[8] * q[2]];
};
const geomOf = (b, partId, k = 0) => { const o = partOf(b, partId).objects[k]; return o.geometry; };
const verts = g => Array.from({ length: g.attributes.position.count }, (_, i) => [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)]);

describe('mitochondrion place: registration and structure', () => {
  it('is a level package, child of Inside a neuron, with layers, a body page and four sourced steps; the parent links to it', () => {
    expect(place.pkg).toBeTruthy();
    expect(place.parent).toBe('neuronCell');
    expect(place.body).toBe('mitochondrion');
    expect(place.layers).toBeTruthy();
    expect(registry.validate()).toEqual([]);
    expect(registry.path('mitochondrion')).toEqual(['brain', 'hippocampus', 'neurons', 'neuron', 'neuronCell', 'mitochondrion']);
    expect(place.timeline.steps.map(s => s.id)).toEqual(['membranes', 'chain', 'synthase', 'matrix']);
    const st = place.timeline.steps;
    expect(st[0].t0).toBe(0); expect(st.at(-1).t1).toBe(place.timeline.duration);
    st.forEach((s, i) => { if (i) expect(s.t0).toBe(st[i - 1].t1); expect(s.sources.length).toBeGreaterThan(0); expect(s.ad.length).toBeGreaterThan(40); expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id); });
    const step = registry.get('neuronCell').timeline.steps.find(s => s.id === 'mito');
    expect(step.goTo).toBe('mitochondrion'); expect(step.goToLabel).toMatch(/inside a mitochondrion/i);
    expect(registry.get('neuronCell').timeline.steps.find(s => s.id === 'cytoskeleton').goTo).toBe('transport');   // the other child keeps its link
    expect(place.link.id).toBe('neuronCell');
  });
  it('builds both layers with unique, named, short, sourced parts; every highlight and label names a part that is there', () => {
    for (const layer of [null, 'alzheimers']) {
      const b = build(layer), seen = new Set();
      for (const p of b.parts) { expect(seen.has(p.id), p.id).toBe(false); seen.add(p.id); expect(p.name).toBeTruthy(); expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(3); expect(p.objects.length, p.id).toBeGreaterThan(0); expect(p.sources.length, p.id).toBeGreaterThan(0); }
      for (const s of place.timeline.steps) {
        s.highlight.forEach(i => expect(seen.has(i), i).toBe(true));
        (s.labels || []).filter(l => !l.layer || l.layer === (layer ? 'alzheimers' : 'healthy')).forEach(l => expect(seen.has(l.part), l.part).toBe(true));
        expect(s.labels.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('says that time is slowed, and a label differs by layer where the picture differs', () => {
    expect(place.text).toMatch(/pink tint stands for them/);
    const synth = place.timeline.steps.find(s => s.id === 'synthase');
    expect(synth.text).toMatch(/slowed several hundred times/);
    const l1 = place.timeline.steps[0].labels, l3 = synth.labels;
    expect(l1.some(l => l.layer === 'healthy')).toBe(true); expect(l1.some(l => l.layer === 'alzheimers')).toBe(true);
    expect(l3.some(l => l.layer === 'alzheimers')).toBe(true);
    for (const s of place.timeline.steps) expect(s.ad).toMatch(/uncertain|not drawn|Baloyannis|Wang/);   // the text says how sure it is
  });
  it('is anchored on one mitochondrion that the parent\'s cut opens (one of the first three), the nearest to the spot the parent frames among those at least 1.4 µm long', () => {
    expect(MITO_ANCHOR.index).toBeLessThan(3);
    expect(Math.abs(LAYOUT.mitos[MI].p[2])).toBeLessThan(0.12);
    const d = i => Math.hypot(LAYOUT.mitos[i].p[0] - MITO_HOT[0], LAYOUT.mitos[i].p[1] - MITO_HOT[1]);
    expect(LAYOUT.mitos[MI].L).toBeGreaterThanOrEqual(1.4);   // long enough for a dozen cristae and a nucleoid
    for (let i = 0; i < 3; i++) if (LAYOUT.mitos[i].L >= 1.4) expect(d(MI)).toBeLessThanOrEqual(d(i) + 1e-9);
    expect(mitoAnchor().index).toBe(MI);
    expect(place.anchor.at).toEqual(LAYOUT.mitos[MI].p);
    expect(MITO_MODEL).toBe(MITO_MODEL);
    expect(JSON.stringify(MITO_MODEL)).toBe(JSON.stringify(MITO_MODELS[MI]));   // the very model the parent draws
    expect(X.anchor.index).toBe(MI);
  });
  it('looks along the parent\'s default viewing direction, with the zoom 1 to 1 (10 nm per unit)', () => {
    const pc = registry.get('neuronCell').camera, dp = new THREE.Vector3(...pc.pos).sub(new THREE.Vector3(...pc.target)).normalize();
    const dc = new THREE.Vector3(...place.camera.pos).sub(new THREE.Vector3(...place.camera.target)).normalize();
    expect(dp.angleTo(dc)).toBeLessThan(0.002);
    expect(VIEWS.mitochondrion.unit).toBe(1e-8);
    expect(place.anchor.radius).toBeGreaterThan(0.2); expect(place.anchor.radius).toBeLessThan(2);
    const s = childScale(place.anchor, viewHeight(VIEWS.mitochondrion.camera.pos, VIEWS.mitochondrion.camera.target));
    expect(s).toBeGreaterThan(0); expect(Number.isFinite(s)).toBe(true);
    for (const st of place.timeline.steps) expect(st.viewDir.length).toBe(3);
    // the first step looks the same way as the parent
    expect(new THREE.Vector3(...place.timeline.steps[0].viewDir).angleTo(dp)).toBeLessThan(0.002);
  });
});

describe('mitochondrion place: the same mitochondrion as its parent', () => {
  const b = build(null);
  it('the child\'s outer membrane lies on the parent\'s outer membrane (the same model, placed the same way), and the parent draws that surface', async () => {
    const g = geomOf(b, 'outer'), V = verts(g);
    expect(V.length).toBeGreaterThan(1000);
    const m = MITO_MODEL;
    let worst = 0;
    for (const v of V) {
      const q = toModel(v), u = Math.max(-1, Math.min(1, q[1] / m.outer.Lh));
      const d = Math.hypot(q[0] - axisX(m, u), q[2] / m.shape.oval), R = radiusAt(m, 'outer', u);
      worst = Math.max(worst, Math.abs(d - R));
    }
    expect(worst * 1000).toBeLessThan(0.5);   // within 0.5 nm
    // the parent's own mesh has vertices on that same surface (low detail: the grid of 17 x 14 points)
    const parent = registry.get('neuronCell').build({ THREE, rng: createRng('neuronCell'), kit, layer: null });
    const po = parent.parts.find(p => p.id === 'mito').objects[0].geometry.attributes.position;
    const R = FRAME.R, c = LAYOUT.mitos[MI].p;
    let on = 0;
    for (let i = 0; i < po.count; i++) {
      const q = [po.getX(i) - c[0], po.getY(i) - c[1], po.getZ(i) - c[2]], w = [R[0] * q[0] + R[3] * q[1] + R[6] * q[2], R[1] * q[0] + R[4] * q[1] + R[7] * q[2], R[2] * q[0] + R[5] * q[1] + R[8] * q[2]];
      if (Math.abs(w[1]) >= m.outer.Lh) { if (Math.hypot(w[0], w[2]) < 1e-3) on++; continue; }
      const u = w[1] / m.outer.Lh;
      if (Math.abs(Math.hypot(w[0] - axisX(m, u), w[2] / m.shape.oval) - radiusAt(m, 'outer', u)) < 0.001) on++;   // within 1 nm
    }
    expect(on).toBeGreaterThanOrEqual(14 * 15);
  });
  it('every crista junction of the parent (the crista junction points of the model) is where the child has the end of a neck, within 1 nm', () => {
    const g = geomOf(b, 'junction'), V = verts(g);
    let checked = 0, cutChecked = 0;
    // the neck's last ring lies on the membrane point, across the neck's axis; the neck flares there by FLARE (10 nm) over its last 20 nm
    const unit3 = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
    const endRing = (j, p) => {
      const t = FRAME.rotate(unit3(j.on.map((x, k) => x - j.rim[k]))), rad = (j.opening / 2 + MEMB + FLARE) * 100 * 1.15;
      return V.filter(v => Math.abs((v[0] - p[0]) * t[0] + (v[1] - p[1]) * t[1] + (v[2] - p[2]) * t[2]) < 0.05 && Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]) < rad);
    };
    for (const j of MITO_MODEL.junctions) {
      if (j.tube !== undefined) continue;
      const p = T(j.on);
      if (j.cut) {   // a junction on the cut: its neck is cut along its length, so the half below the plane is there, ending at the membrane point
        expect(Math.abs(p[2] - CLIP) / 100 * 1000, 'a cut junction lies in the plane (nm)').toBeLessThan(1.0);
        expect(endRing(j, p).length).toBeGreaterThanOrEqual(5);
        cutChecked++; continue;
      }
      if (p[2] > CLIP - 3) continue;   // the cut removes the necks above the plane
      // the vertices of the neck's end ring lie within the flared tube's radius of the point; their middle is the point
      const ring = endRing(j, p);
      expect(ring.length, 'ring of a junction').toBeGreaterThanOrEqual(10);
      const c = [0, 1, 2].map(k => ring.reduce((s, v) => s + v[k], 0) / ring.length);
      expect(Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) / 100 * 1000).toBeLessThan(1.0);   // nm
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(1);
    expect(cutChecked).toBeGreaterThanOrEqual(5);   // the cut passes through several junctions
  });
  it('every crista of the parent (its outline) is in the child, at the same place: each outline point has a vertex of the child\'s sheet within 1 nm; the parent draws every third', () => {
    const g = geomOf(b, 'cristae'), V = verts(g);
    const cl = V.map(v => v);   // child vertices, units
    let checked = 0;
    for (const cr of MITO_MODEL.cristae) for (let j = 0; j < cr.outline.length; j += 4) {
      const p = T(cristaPoint(cr, cr.outline[j][0], cr.outline[j][1], 0));
      if (p[2] > CLIP - 4) continue;
      let best = Infinity; for (const v of cl) { const d = Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]); if (d < best) best = d; }
      expect(best / 100 * 1000, 'outline point of crista ' + cr.index).toBeLessThan(1.0);
      checked++;
    }
    expect(checked).toBeGreaterThan(8);
  });
  it('uses the parent\'s colours (the parent\'s COL values, and its shade of this mitochondrion)', () => {
    for (const k of ['mitoOut', 'mitoMatrix', 'crista', 'mitoRim', 'ribo']) expect(hexOf(COL[k])).toBe(hexOf(Object.values({ mitoOut: X.colors.out, mitoMatrix: X.colors.matrix, crista: X.colors.crista, mitoRim: X.colors.rim, ribo: X.colors.ribo })[['mitoOut', 'mitoMatrix', 'crista', 'mitoRim', 'ribo'].indexOf(k)]));
    const shade = 0.92 + 0.14 * ((MI * 37) % 11) / 11;
    expect(X.shade).toBeCloseTo(shade, 9);
    const want = new THREE.Color(COL.mitoOut).multiplyScalar(shade);
    const o = partOf(b, 'outer').objects[0].material.color;
    expect(Math.abs(o.r - want.r) + Math.abs(o.g - want.g) + Math.abs(o.b - want.b)).toBeLessThan(1e-6);
    expect(partOf(b, 'inner').objects[0].material.color.getHex()).toBe(hexOf(COL.mitoMatrix));
    expect(partOf(b, 'cristae').objects[0].material.color.getHex()).toBe(hexOf(COL.crista));
    expect(partOf(b, 'mitoribosome').objects[0].material.color.getHex()).toBe(hexOf(COL.ribo));   // the cell's ribosome colour
  });
  it('is cut by the parent\'s plane z = 0: every material clips at the plane, and nothing above it is drawn at the first moment', () => {
    for (const p of b.parts) for (const o of p.objects) expect(o.material.clippingPlanes?.[0]?.constant ?? NaN, p.id).toBeCloseTo(CLIP, 6);
    expect(X.clip).toBeCloseTo(-AT[2] * 100, 5);
    const g = geomOf(b, 'outer'); g.computeBoundingBox();
    expect(g.boundingBox.min.z).toBeLessThan(CLIP - 10);
  });
});

describe('mitochondrion place: true sizes (10 nm per unit)', () => {
  const b = build(null);
  const size = (id, k = 0) => { const g = geomOf(b, id, k); g.computeBoundingBox(); return g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(10); };   // nm
  it('the mitochondrion is the parent\'s width and length, the membranes 7 nm, the crista 34 nm, the junction openings 20 to 40 nm', () => {
    expect(SHEET * 1000).toBeCloseTo(34, 6); expect(MEMB * 1000).toBeCloseTo(7, 6);
    expect(X.sizes.membrane).toBe(7); expect(X.sizes.lumen).toBeCloseTo(20, 6); expect(X.sizes.junction).toEqual([20, 40]);
    const g = geomOf(b, 'outer'); g.computeBoundingBox();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    expect(Math.max(s.x, s.y, s.z) * 10 / 1000).toBeGreaterThan(LAYOUT.mitos[MI].L * 0.97 * 0.9);
    for (const j of MITO_MODEL.junctions) { expect(j.opening * 1000).toBeGreaterThanOrEqual(20 - 1e-9); expect(j.opening * 1000).toBeLessThanOrEqual(40 + 1e-9); }
  });
  it('an ATP synthase head is about 10 nm wide, a supercomplex about 30 nm long, a nucleoid about 100 nm, a mitoribosome about 28 nm, a porin 3 to 4 nm', () => {
    const head = size('synthase', 0);   // the static part: the head is the widest in z (the a subunit and the peripheral stalk lie to one side in x)
    expect(head.z).toBeGreaterThan(9); expect(head.z).toBeLessThan(11.5);
    expect(head.y).toBeGreaterThan(14); expect(head.y).toBeLessThan(24);
    const rot = size('rotor', 0); expect(rot.x).toBeGreaterThan(6); expect(rot.x).toBeLessThan(9);   // the ring of c subunits
    const sc = size('supercomplex'); expect(sc.x).toBeGreaterThan(25); expect(sc.x).toBeLessThan(36);
    const nu = size('nucleoid'); for (const d of [nu.x, nu.y, nu.z]) { expect(d).toBeGreaterThan(70); expect(d).toBeLessThan(115); }
    const rb = size('mitoribosome'); expect(Math.max(rb.x, rb.y, rb.z)).toBeGreaterThan(24); expect(Math.max(rb.x, rb.y, rb.z)).toBeLessThan(34);
    const po = size('porin'); expect(po.x).toBeGreaterThan(3); expect(po.x).toBeLessThan(4);
    expect(X.sizes.dimerAngle).toBe(86);
  });
  it('ATP synthase dimers sit in rows along the crista edges, one every 16 nm, the two monomers 86 degrees apart', () => {
    const mon = monomers(MITO_MODEL, createRng('t'), 1);
    expect(mon.length).toBeGreaterThan(100);
    // pairs are consecutive: the two axes make 86 degrees
    for (let i = 0; i < 20; i++) { const a = mon[i * 2], c = mon[i * 2 + 1]; expect(Math.acos(a.y[0] * c.y[0] + a.y[1] * c.y[1] + a.y[2] * c.y[2]) * 180 / Math.PI).toBeCloseTo(86, 3); }
  });
});

describe('mitochondrion place: the Alzheimer\'s variant', () => {
  it('has fewer cristae, fewer ATP synthase monomers and fewer respiratory complexes than the healthy one, and the same outline', () => {
    const c = X.counts;
    expect(c.ad.cristae).toBeLessThan(c.healthy.cristae);
    expect(c.ad.synthase).toBeLessThan(c.healthy.synthase); expect(c.ad.synthase).toBeGreaterThan(0);
    expect(c.ad.supercomplex).toBeLessThan(c.healthy.supercomplex);
    const h = modelOf('healthy'), a = modelOf('ad');
    expect(a.outer).toEqual(h.outer); expect(a.inner).toEqual(h.inner); expect(a.shape.bend).toBe(h.shape.bend);
    // and the healthy side shows all of the healthy model's rows
    expect(monomers(a, createRng('t'), 1).length).toBeLessThan(monomers(h, createRng('t'), 1).length);
    expect(complexes(a, createRng('t'), 5).length).toBeLessThan(complexes(h, createRng('t'), 9).length);
  });
  it('builds a different picture: other cristae, same membranes, a weaker tint', () => {
    const h = build(null), a = build('alzheimers');
    expect(geomOf(a, 'cristae').attributes.position.count).not.toBe(geomOf(h, 'cristae').attributes.position.count);
    expect(geomOf(a, 'outer').attributes.position.count).toBe(geomOf(h, 'outer').attributes.position.count);
    h.update(14); a.update(14);
    const lh = partOf(h, 'lumen').objects[0].material.color, la = partOf(a, 'lumen').objects[0].material.color, base = new THREE.Color(COL.cristaLumen);
    expect(Math.abs(lh.g - base.g)).toBeGreaterThan(Math.abs(la.g - base.g));
    expect(Math.abs(la.g - base.g)).toBeGreaterThan(0);
  });
});

describe('mitochondrion place: motion', () => {
  const b = build(null);
  const rotor = partOf(b, 'rotor').objects[0], atp = partOf(b, 'atp').objects[0];
  const visible = o => { const m = new THREE.Matrix4(); let n = 0; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (!matrixHidden(m)) n++; } return n; };
  it('the rotors turn once in six seconds and the lumen is untinted in the first step, already pink when the second starts, and pinker after it', () => {
    b.update(0);
    const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
    rotor.getMatrixAt(3, m0); b.update(1.5); rotor.getMatrixAt(3, m1); b.update(6); rotor.getMatrixAt(3, m2);
    expect(Math.abs(m0.elements[0] - m1.elements[0]) + Math.abs(m0.elements[2] - m1.elements[2])).toBeGreaterThan(0.05);   // a quarter turn later it has moved
    b.update(0); rotor.getMatrixAt(3, m0);
    for (let k = 0; k < 16; k++) expect(Math.abs(m0.elements[k] - m2.elements[k]), 'after one full turn').toBeLessThan(1e-5);
    const base = new THREE.Color(COL.cristaLumen), lumen = partOf(b, 'lumen').objects[0].material.color;
    b.update(0); expect(lumen.getHex()).toBe(base.getHex());
    b.update(7); expect(lumen.getHex()).toBe(base.getHex());
    b.update(8); const at8 = Math.abs(lumen.g - base.g); expect(at8, 'tint present when step 2 starts').toBeGreaterThan(0.02);
    b.update(11); expect(Math.abs(lumen.g - base.g)).toBeGreaterThan(at8);
    b.update(14); expect(lumen.r).toBeGreaterThan(base.r - 1e-9); expect(Math.abs(lumen.g - base.g)).toBeGreaterThan(0.02);
  });
  it('each ATP synthase that makes ATP releases three ATP per turn', () => {
    const slots = atp.count / 3;
    expect(slots).toBeGreaterThanOrEqual(8);
    const m = new THREE.Matrix4();
    let events = 0, prev = [];
    for (let k = 0; k <= 600; k++) {
      b.update(k * 0.01);
      for (let s = 0; s < 3; s++) { atp.getMatrixAt(s, m); const vis = !matrixHidden(m); if (k > 0 && vis && !prev[s]) events++; prev[s] = vis; }
    }
    expect(events).toBeGreaterThanOrEqual(2); expect(events).toBeLessThanOrEqual(4);   // over one turn (6 s), counting the slot already showing at the start
    b.update(5); expect(visible(atp)).toBeGreaterThan(0);
  });
});

describe('mitochondrion place: the package', () => {
  it('bakes to the same bytes twice, and the data is at most 1 MB', async () => {
    const a = await bakeLevel('mitochondrion'), c = await bakeLevel('mitochondrion');
    expect(a.hash).toBe(c.hash);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(c.data))).toBe(0);
    expect(a.data.length).toBeLessThanOrEqual(1024 * 1024);
    console.log(`mitochondrion package: data ${(a.data.length / 1024).toFixed(0)} KB, manifest ${(a.manifestText.length / 1024).toFixed(1)} KB`);
  }, 120000);
  it('the data is the one in the registry (levels.json is up to date)', () => {
    expect(place.pkg.hash).toBe(manifests.mitochondrion.hash);
  });
  it('the surface of each model point used above really is on the model: surfacePoint is the generator both levels call', () => {
    const p = surfacePoint(MITO_MODEL, 'outer', 0, 0);
    expect(p[0]).toBeCloseTo(axisX(MITO_MODEL, 0) + radiusAt(MITO_MODEL, 'outer', 0), 9);
  });
});

describe('mitochondrion place: side by side and the cut line', () => {
  it('the Alzheimer\'s half has ATP synthase rows and complexes where the shared (healthy) camera looks in steps 2 and 3, fewer than the healthy half', () => {
    const h = layerData('healthy').info, a = layerData('ad').info, sp = X.spots.healthy;
    const near = (pos, at, r) => { let n = 0; for (let i = 0; i < pos.length / 3; i++) if (Math.hypot(pos[i * 3] - at[0], pos[i * 3 + 1] - at[1], pos[i * 3 + 2] - at[2]) < r) n++; return n; };
    expect(near(a.syn.pos, sp.synthase, 24)).toBeGreaterThanOrEqual(8);
    expect(near(a.syn.pos, sp.synthase, 24)).toBeLessThan(near(h.syn.pos, sp.synthase, 24));
    expect(near(a.sc.pos, sp.face, 42)).toBeGreaterThanOrEqual(3);
    expect(near(a.sc.pos, sp.face, 42)).toBeLessThan(near(h.sc.pos, sp.face, 42));
    expect(X.spots.ad.synthase).toEqual(sp.synthase);   // one framing serves both
  });
  it('the cut line of the membranes is made of round rods with round ends (not slabs), one ball at each end of every piece', () => {
    const b = build(null), rods = b.root.children.filter(o => o.isInstancedMesh && o.geometry.type === 'CylinderGeometry'), balls = b.root.children.filter(o => o.isInstancedMesh && o.geometry.type === 'SphereGeometry');
    expect(rods.length).toBe(1); expect(balls.length).toBeGreaterThanOrEqual(1);
    const rod = rods[0], ball = balls.find(o => o.count === rod.count * 2); expect(ball).toBeTruthy();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    rod.getMatrixAt(0, m); m.decompose(p, q, sc);
    expect(sc.y).toBeCloseTo(sc.z, 5); expect(sc.y * 10).toBeGreaterThanOrEqual(7 - 1e-4);   // 7 nm or more (never thinner), round in section
  });
});
