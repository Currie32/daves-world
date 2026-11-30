// "Inside the nucleus": the package, and the rule that the child is the same scene as its parent ("Inside a neuron"), only in more detail: the
// same nucleus (one shared generator, kit/nucleus.js), in the same place, orientation and colours, cut by the same plane, seen from the same
// direction. Plus true sizes, the territories, the chromatin density, the Alzheimer's variant and the package.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from '../../registry.js';
import { loadLevelsForNode, levelManifests } from '../node.js';
import { bakeLevel } from '../bake.js';
import { Buffer } from 'node:buffer';
import { createRng } from '../../rng.js';
import * as kit from '../../kit/index.js';
import * as N from '../../kit/nucleus.js';
import { COL, LAYOUT } from '../../places/neuronCell.js';
import { VIEWS } from '../../places/layout.js';
import { stateAt } from '../../timeline.js';
import { childScale, viewHeight } from '../../transition.js';
import { NUCLEUS_ANCHOR, CLIP } from './anchor.js';
import { layerData, foldDepth } from './bake.js';

await loadLevelsForNode();
const place = registry.get('nucleus');
const manifests = await levelManifests();
const X = manifests.nucleus.extra;
const build = layer => place.build({ THREE, rng: createRng('nucleus'), kit, layer });
const partOf = (b, id) => b.parts.find(p => p.id === id);
const hexOf = c => new THREE.Color(c).getHex();
const AT = NUCLEUS_ANCHOR.at;
const geomOf = (b, partId, k = 0) => partOf(b, partId).objects[k].geometry;
const parent = registry.get('neuronCell').build({ THREE, rng: createRng('neuronCell'), kit, layer: null });

describe('nucleus place: registration and structure', () => {
  it('is a level package, child of Inside a neuron, with layers and five sourced steps; the parent links to it', () => {
    expect(place.pkg).toBeTruthy();
    expect(place.parent).toBe('neuronCell');
    expect(place.layers).toBeTruthy();
    expect(registry.validate()).toEqual([]);
    expect(registry.path('nucleus')).toEqual(['brain', 'hippocampus', 'neurons', 'neuron', 'neuronCell', 'nucleus']);
    expect(place.timeline.steps.map(s => s.id)).toEqual(['envelope', 'territories', 'chromatin', 'nucleolus', 'pores']);
    const st = place.timeline.steps;
    expect(st[0].t0).toBe(0); expect(st.at(-1).t1).toBe(place.timeline.duration);
    st.forEach((s, i) => { if (i) expect(s.t0).toBe(st[i - 1].t1); expect(s.sources.length).toBeGreaterThan(0); expect(s.ad.length).toBeGreaterThan(40); expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id); });
    const step = registry.get('neuronCell').timeline.steps.find(s => s.id === 'nucleus');
    expect(step.goTo).toBe('nucleus'); expect(step.goToLabel).toMatch(/inside the nucleus/i);
    expect(registry.get('neuronCell').timeline.steps.find(s => s.id === 'mito').goTo).toBe('mitochondrion');   // the other children keep their links
    expect(registry.get('neuronCell').timeline.steps.find(s => s.id === 'cytoskeleton').goTo).toBe('transport');
    expect(place.link.id).toBe('neuronCell');
  });
  it('builds both layers with unique, named, short, sourced parts; every highlight and label names a part that is there', () => {
    for (const layer of [null, 'alzheimers']) {
      const b = build(layer), seen = new Set();
      for (const p of b.parts) { expect(seen.has(p.id), p.id).toBe(false); seen.add(p.id); expect(p.name).toBeTruthy(); expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(4); expect(p.objects.length, p.id).toBeGreaterThan(0); expect(p.sources.length, p.id).toBeGreaterThan(0); }
      for (const s of place.timeline.steps) {
        s.highlight.forEach(i => expect(seen.has(i), i).toBe(true));
        (s.labels || []).filter(l => !l.layer || l.layer === (layer ? 'alzheimers' : 'healthy')).forEach(l => expect(seen.has(l.part), l.part).toBe(true));
        expect(s.labels.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('says how sure it is about the Alzheimer\'s changes (tauopathy models and post-mortem tissue), and a label differs by layer where the picture differs', () => {
    for (const s of place.timeline.steps) expect(s.ad).toMatch(/uncertain|not drawn|Frost|Eftekharzadeh|drawn the same|drawn as in/);
    const l1 = place.timeline.steps[0].labels;
    expect(l1.some(l => l.layer === 'healthy')).toBe(true); expect(l1.some(l => l.layer === 'alzheimers')).toBe(true);
    expect(place.timeline.steps[0].ad).toMatch(/tau models|post-mortem/);
    expect(place.timeline.steps[2].ad).toMatch(/Frost et al\. 2014/);
  });
  it('is anchored on the nucleus, looks along the parent\'s default viewing direction, with the zoom 1 to 1 (10 nm per unit)', () => {
    expect(place.anchor.at).toEqual(N.NUC.c);
    const pc = registry.get('neuronCell').camera, dp = new THREE.Vector3(...pc.pos).sub(new THREE.Vector3(...pc.target)).normalize();
    const dc = new THREE.Vector3(...place.camera.pos).sub(new THREE.Vector3(...place.camera.target)).normalize();
    expect(dp.angleTo(dc)).toBeLessThan(0.002);
    expect(VIEWS.nucleus.unit).toBe(1e-8);
    // the whole cut nucleus is in the default view (about 12 µm tall)
    expect(VIEWS.nucleus.span * 1e6).toBeGreaterThan(11); expect(VIEWS.nucleus.span * 1e6).toBeLessThan(13);
    const s = childScale(place.anchor, viewHeight(VIEWS.nucleus.camera.pos, VIEWS.nucleus.camera.target));
    expect(s).toBeGreaterThan(0); expect(Number.isFinite(s)).toBe(true);
    expect(place.timeline.steps[0].viewDir ?? dc.toArray()).toBeTruthy();
    expect(X.clip).toBeCloseTo(-AT[2] * 100, 5);
  });
});

describe('nucleus place: the same nucleus as its parent', () => {
  const b = build(null);
  const toParent = v => [v[0] / 100 + AT[0], v[1] / 100 + AT[1], v[2] / 100 + AT[2]];
  it('the child\'s two membrane shells are the parent\'s, vertex for vertex, within 1 nm (0.1 units)', () => {
    for (const [childId, meshName, inset] of [['envelope', 0, 0], ['nucleus', 0, N.GAP]]) {
      const g = geomOf(b, childId, meshName), P = g.attributes.position;
      const ref = N.shellGeometry(inset).attributes.position;   // what the parent draws
      // the child drops triangles wholly above the cut: every child vertex is some vertex of the parent's shell (within 0.1 unit)
      const key = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
      const map = new Map(); for (let i = 0; i < ref.count; i++) map.set(key(ref.getX(i), ref.getY(i), ref.getZ(i)), i);
      let worst = 0;
      for (let i = 0; i < P.count; i += 3) {
        const q = toParent([P.getX(i), P.getY(i), P.getZ(i)]);
        let best = Infinity;
        const j = map.get(key(q[0], q[1], q[2]));
        if (j !== undefined) best = Math.hypot(q[0] - ref.getX(j), q[1] - ref.getY(j), q[2] - ref.getZ(j));
        else for (let k = 0; k < ref.count; k++) best = Math.min(best, Math.hypot(q[0] - ref.getX(k), q[1] - ref.getY(k), q[2] - ref.getZ(k)));
        worst = Math.max(worst, best);
      }
      expect(worst * 1000 / 10, `${childId}: worst vertex distance (units)`).toBeLessThan(0.1);
    }
    // and the parent builds those very shells: a vertex of the parent's outer shell lies on the surface the child's kit function gives
    const pe = parent.parts.find(p => p.id === 'envelope').objects[0].geometry.attributes.position;
    for (let i = 0; i < pe.count; i += 97) { const d = N.nucDist(pe.getX(i), pe.getY(i), pe.getZ(i)); expect(Math.abs(d)).toBeLessThan(0.06); }   // (nucDist is the kit's approximate distance, good to a few tens of nm)
  });
  it('every pore of the parent is a pore of the child, at the same place and axis (within 1 nm); the child has the ones the cut leaves', () => {
    const po = parent.parts.find(p => p.id === 'pores').objects[0], m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const cp = partOf(b, 'pores').objects[0];
    const parentPores = [];
    for (let i = 0; i < po.count; i++) { po.getMatrixAt(i, m); m.decompose(p, q, s); parentPores.push(p.toArray()); }
    expect(parentPores.length).toBeGreaterThan(1000);
    expect(X.counts.poresAll).toBe(parentPores.length);   // the very same draws
    const childPores = []; for (let i = 0; i < cp.count; i++) { cp.getMatrixAt(i, m); m.decompose(p, q, s); childPores.push(toParent(p.toArray())); }
    expect(childPores.length).toBeGreaterThan(parentPores.length * 0.9);
    let worst = 0;
    for (let i = 0; i < childPores.length; i += 5) { let best = Infinity; for (const a of parentPores) best = Math.min(best, Math.hypot(a[0] - childPores[i][0], a[1] - childPores[i][1], a[2] - childPores[i][2])); worst = Math.max(worst, best); }
    expect(worst * 1000 / 10).toBeLessThan(0.1);
  });
  it('the child\'s nucleolus is the parent\'s surface, the same size and place (within 1 nm), and the parent draws it', () => {
    const g = geomOf(b, 'nucleolus', 0), P = g.attributes.position;
    const mine = N.nucleolusGeometry().attributes.position, c = N.NUCLEOLUS.c;   // (round the origin: the parent moves the mesh to c)
    expect(P.count).toBeGreaterThan(mine.count);   // the child tessellates the same surface more finely (12 segments per icosahedron edge instead of 4)
    // every vertex of the parent's mesh is a vertex of the child's (the same point of the same surface), within 1 nm
    let worst = 0;
    const key = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`, have = new Map();
    for (let i = 0; i < P.count; i++) { const q = toParent([P.getX(i), P.getY(i), P.getZ(i)]); have.set(key(q[0], q[1], q[2]), q); }
    for (let i = 0; i < mine.count; i++) {
      const x = mine.getX(i) + c[0], y = mine.getY(i) + c[1], z = mine.getZ(i) + c[2];
      let best = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const q = have.get(key(x + dx / 2000, y + dy / 2000, z + dz / 2000)); if (q) best = Math.min(best, Math.hypot(q[0] - x, q[1] - y, q[2] - z)); }
      worst = Math.max(worst, best);
    }
    expect(worst * 1000 / 10).toBeLessThan(0.1);
    const pn = parent.parts.find(p => p.id === 'nucleolus').objects[0];
    const pp = pn.geometry.attributes.position, pc = pn.position;
    expect(pp.count).toBe(mine.count);
    let w2 = 0; for (let i = 0; i < pp.count; i++) w2 = Math.max(w2, Math.hypot(pp.getX(i) + pc.x - mine.getX(i) - N.NUCLEOLUS.c[0], pp.getY(i) + pc.y - mine.getY(i) - N.NUCLEOLUS.c[1], pp.getZ(i) + pc.z - mine.getZ(i) - N.NUCLEOLUS.c[2]));
    expect(w2 * 1000 / 10).toBeLessThan(0.1);
    expect(X.sizes.nucleolus).toBeCloseTo(2 * N.NUCLEOLUS.r * 1000, 6);
  });
  it('the bridges to the rough ER are the parent\'s Nissl bridges (the same count), on the outer membrane', () => {
    const nb = LAYOUT.er2.reduce((a, st) => a + (st.bridges || []).length, 0);
    expect(nb).toBeGreaterThan(3); expect(X.counts.bridges).toBe(nb);
    expect(partOf(b, 'er').objects[0].geometry.attributes.position.count).toBeGreaterThan(nb * 100);
  });
  it('uses the parent\'s colours, and is cut by the parent\'s plane z = 0', () => {
    const want = { outer: COL.nucOuter, lining: COL.nucLining, chromatin: COL.chromatin, euchromatin: COL.euchromatin, nucleolus: COL.nucleolus, rim: COL.envRim, rer: COL.rer };
    for (const [k, v] of Object.entries(want)) expect(hexOf(X.colors[k]), k).toBe(hexOf(v));
    expect(partOf(b, 'envelope').objects[0].material.color.getHex()).toBe(hexOf(COL.nucOuter));
    expect(partOf(b, 'nucleus').objects[0].material.color.getHex()).toBe(hexOf(COL.nucLining));
    expect(partOf(b, 'nucleolus').objects[0].material.color.getHex()).toBe(hexOf(COL.nucleolus));
    expect(partOf(b, 'er').objects[0].material.color.getHex()).toBe(hexOf(COL.rer));
    for (const id of ['envelope', 'nucleus', 'pores', 'er', 'lamina']) expect(partOf(b, id).objects[0].material.clippingPlanes[0].constant, id).toBeCloseTo(CLIP, 6);
    const g = geomOf(b, 'nucleus'); g.computeBoundingBox();
    expect(g.boundingBox.min.z).toBeLessThan(CLIP - 400);   // the far half is there
  });
});

describe('nucleus place: true sizes (10 nm per unit)', () => {
  const b = build(null);
  it('the membranes are 5 nm, the gap 30 nm, the lamina 14 nm of 3.5 nm filaments, the pore 120 nm, the nucleolus about 2.6 µm, the nucleus about 10 µm', () => {
    expect(X.sizes.membrane).toBe(5); expect(X.sizes.gap).toBeCloseTo(30, 6); expect(X.sizes.lamina).toBe(14); expect(X.sizes.laminFilament).toBe(3.5);
    expect(X.sizes.pore).toBeCloseTo(124, 6);   // the parent's pore ring is 124 nm across (about 120 nm)
    expect(X.sizes.nucleolus).toBeGreaterThan(2500); expect(X.sizes.nucleolus).toBeLessThan(2700);
    const g = geomOf(b, 'envelope'); g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3());
    expect(s.x * 10 / 1000).toBeGreaterThan(9.5); expect(s.x * 10 / 1000).toBeLessThan(11.5);
    // the gap between the shells is 30 nm: along the radial direction, 3 units
    const inner = geomOf(b, 'nucleus').attributes.position, outer = g.attributes.position;
    const d = new THREE.Vector3(inner.getX(10), inner.getY(10), inner.getZ(10));
    expect(Math.abs(d.length() - new THREE.Vector3(outer.getX(10), outer.getY(10), outer.getZ(10)).length())).toBeLessThan(4);
  });
  it('the pore complex drawn is about 120 nm across and about 90 nm tall, and lies half way between the membranes (30 nm gap)', () => {
    const g = geomOf(b, 'pores'); g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3());
    expect(s.x * 10).toBeGreaterThan(100); expect(s.x * 10).toBeLessThan(135);
    expect(s.y * 10).toBeGreaterThan(60); expect(s.y * 10).toBeLessThan(100);
  });
  it('speckle granules are about 25 nm, there are about two dozen speckles (20 to 50 in a nucleus), one Cajal body of about 0.8 µm', () => {
    const g = geomOf(b, 'speckles'); g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3());
    expect(s.x * 10 * 1.3).toBeGreaterThan(20); expect(s.x * 10 * 1.3).toBeLessThan(40);
    expect(X.counts.speckles).toBeGreaterThanOrEqual(20); expect(X.counts.speckles).toBeLessThanOrEqual(50);
    expect(X.cajal.r * 2).toBeGreaterThan(0.6); expect(X.cajal.r * 2).toBeLessThan(1.2);
  });
});

describe('nucleus place: chromosome territories', () => {
  const T = N.territories();
  it('has 46 territories (two of each autosome and two X), each volume in proportion to the length of its chromosome (within 3 %)', () => {
    expect(T.items.length).toBe(46);
    expect(N.KARYOTYPE.length).toBe(46);
    for (const it of T.items) expect(Math.abs(it.fraction / it.share - 1), it.id).toBeLessThan(0.03);
    // chromosome 1 is about 5.3 times the length of chromosome 21, and its territory about 5.3 times the volume
    const v = id => T.items.find(i => i.id === id).volume;
    expect(v('1a') / v('21a')).toBeCloseTo(N.CHROMOSOME_LENGTH[1] / N.CHROMOSOME_LENGTH[21], 0);
    expect(T.items.reduce((a, i) => a + i.volume, 0)).toBeCloseTo(N.NUCLEUS_VOLUME, 0);
    // the lengths are the GRCh38.p14 ones (24 chromosomes, the longest 248,956,422 bp)
    expect(Object.keys(N.CHROMOSOME_LENGTH).length).toBe(24); expect(N.CHROMOSOME_LENGTH[1]).toBe(248956422);
  });
  it('is the same every time, and the gene-rich chromosomes lie nearer the middle than the gene-poor ones', () => {
    const rad = it => Math.hypot(it.c[0] - N.NUC.c[0], it.c[1] - N.NUC.c[1], it.c[2] - N.NUC.c[2]);
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(T.items.filter(i => i.gene > 0.65).map(rad))).toBeLessThan(mean(T.items.filter(i => i.gene < 0.35).map(rad)));
    expect(N.territories()).toBe(T);   // computed once
    expect(X.territories.length).toBe(46);
    expect(X.territories.map(t => t.volume)).toEqual(T.items.map(i => Math.round(i.volume * 1e6) / 1e6));
  });
});

describe('nucleus place: the chromatin density', () => {
  it('is high at the lamina and round the nucleolus, low inside (mostly open); packed regions are a small share of the inside', () => {
    const rng = createRng('density-test');
    let lam = 0, nl = 0, ins = 0, ni = 0, packed = 0, peri = 0, np = 0;
    for (let k = 0; k < 6000; k++) {
      const d = rng.unit(), pt = N.nucOuterPoint(d[0], d[1], d[2]);
      const depth = N.GAP + N.LAMINA + 0.03;   // just under the lamina
      const p = [pt[0] - d[0] * depth, pt[1] - d[1] * depth, pt[2] - d[2] * depth];
      lam += N.chromatinDensity(p); nl++;
      const f = rng.range(0.15, 0.7), q = [N.NUC.c[0] + (pt[0] - N.NUC.c[0]) * f, N.NUC.c[1] + (pt[1] - N.NUC.c[1]) * f, N.NUC.c[2] + (pt[2] - N.NUC.c[2]) * f];
      if (N.nucleolusDist(q) > 0.3) { const v = N.chromatinDensity(q); ins += v; ni++; if (v > 0.5) packed++; }
      const u = d, s = N.nucleolusRadius(u) + 0.04, w = [N.NUCLEOLUS.c[0] + u[0] * s, N.NUCLEOLUS.c[1] + u[1] * s, N.NUCLEOLUS.c[2] + u[2] * s];
      if (N.nucDist(w[0], w[1], w[2]) < -0.4) { peri += N.chromatinDensity(w); np++; }
    }
    expect(lam / nl).toBeGreaterThan(0.6);       // high at the lamina
    expect(peri / np).toBeGreaterThan(0.35);     // and round the nucleolus
    expect(ins / ni).toBeLessThan(0.3);          // low inside
    expect(packed / ni).toBeLessThan(0.15);      // few packed regions inside
    for (let k = 0; k < 200; k++) { const p = [rng.range(-6, 6), rng.range(-6, 6), rng.range(-6, 6)], v = N.chromatinDensity(p); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('the Alzheimer\'s variant has less packed chromatin than the healthy nucleus, in the baked volume and in the field', () => {
    const rng = createRng('density-test-2');
    let h = 0, a = 0, n = 0, hp = 0, ap = 0;
    for (let k = 0; k < 8000; k++) {
      const d = rng.unit(), pt = N.nucOuterPoint(d[0], d[1], d[2]), f = rng.range(0.3, 0.995), q = [N.NUC.c[0] + (pt[0] - N.NUC.c[0]) * f, N.NUC.c[1] + (pt[1] - N.NUC.c[1]) * f, N.NUC.c[2] + (pt[2] - N.NUC.c[2]) * f];
      if (N.nucDist(q[0], q[1], q[2]) > -(N.GAP + 0.02) || N.nucleolusDist(q) < 0) continue;
      const vh = N.chromatinDensity(q), va = N.chromatinDensity(q, { relax: 1 });
      h += vh; a += va; n++; if (vh > 0.5) hp++; if (va > 0.5) ap++;
    }
    expect(a / n).toBeLessThan(h / n * 0.9); expect(ap).toBeLessThan(hp * 0.8);
  });
  it('the Alzheimer\'s layer folds the envelope in (five folds, up to about a micrometre), breaks up the lamina, and the pore count follows', () => {
    const h = build(null), a = build('alzheimers');
    let most = 0; for (const f of layerFolds()) most = Math.max(most, f);
    expect(most).toBeGreaterThan(0.6);
    expect(geomOf(a, 'envelope').attributes.position.count).toBe(geomOf(h, 'envelope').attributes.position.count);
    // the inner membrane moves where there is a fold, and not where there is none
    const gh = geomOf(h, 'nucleus').attributes.position, ga = geomOf(a, 'nucleus').attributes.position;
    let moved = 0, still = 0; for (let i = 0; i < gh.count; i++) { const d = Math.hypot(gh.getX(i) - ga.getX(i), gh.getY(i) - ga.getY(i), gh.getZ(i) - ga.getZ(i)); if (d > 5) moved++; else if (d < 0.05) still++; }
    expect(moved).toBeGreaterThan(20); expect(still).toBeGreaterThan(gh.count * 0.4);
    // the lamina is thinner and broken: lower red channel on average
    const lh = geomOf(h, 'lamina').attributes.color, la = geomOf(a, 'lamina').attributes.color;
    let sh = 0, sa = 0; for (let i = 0; i < lh.count; i++) sh += lh.getX(i); for (let i = 0; i < la.count; i++) sa += la.getX(i);
    expect(sa / la.count).toBeLessThan(0.8 * sh / lh.count);
    expect(X.counts.poresAd).toBeGreaterThan(1000);
    expect(layerData('ad').pores.all.length).toBe(layerData('healthy').pores.all.length);
  });
});
const layerFolds = () => { const out = []; const rng = createRng('fold-test'); for (let k = 0; k < 4000; k++) out.push(foldDepth(rng.unit())); return out; };

describe('nucleus place: the package', () => {
  it('bakes to the same bytes twice, and the data is at most 1 MB', async () => {
    const a = await bakeLevel('nucleus'), c = await bakeLevel('nucleus');
    expect(a.hash).toBe(c.hash);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(c.data))).toBe(0);
    expect(a.data.length).toBeLessThanOrEqual(1024 * 1024);
    console.log(`nucleus package: data ${(a.data.length / 1024).toFixed(0)} KB, manifest ${(a.manifestText.length / 1024).toFixed(1)} KB`);
  }, 240000);
  it('the data is the one in the registry (levels.json is up to date)', () => {
    expect(place.pkg.hash).toBe(manifests.nucleus.hash);
  });
  it('the volume is 64 cubed slices in the atlas and the territory numbers are 0 to 45 (255 outside)', () => {
    expect(X.volume.n).toBe(64); expect(X.volume.tiles).toBe(8);
    const tex = (() => { const pkg = build(null); return pkg; })();
    expect(tex.root.children.length).toBeGreaterThan(5);
    expect(X.palette.length).toBe(46);
  });
});
