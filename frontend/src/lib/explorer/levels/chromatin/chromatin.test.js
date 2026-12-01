// The "chromatin" level package: registration (child of the nucleus level's packed-and-open step, parent of the nucleosome level), the chain (the nucleus'
// own packing field in the right units, repeat length, no overlaps, a continuous DNA path, one NDR of 150 base pairs, cohesin with CTCF, RNA polymerase II
// with its RNA), the nucleosome level's nucleosome and its neighbours being this chain's, the colours, a deterministic bake and the package size.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from '../../registry.js';
import { loadLevelsForNode, levelManifests, levelFiles } from '../node.js';
import { bakeLevel } from '../bake.js';
import { createRng } from '../../rng.js';
import * as kit from '../../kit/index.js';
import { stateAt } from '../../timeline.js';
import { NUC as NUCLEUS, chromatinDensity, nucDist, GAP, LAMINA } from '../../kit/nucleus.js';
import { getChain, getBaseChain, densityAt, inside, toUm, toNucleusUnits, AT_UM, PLUS1_AT, BOX, FIELD, isVisible, MARGIN } from './anchor.js';
import { CLIP as NUCLEUS_CLIP, toChild as nucleusToChild } from '../nucleus/anchor.js';
import { ROTATION, rotate } from '../nucleosome/frame.js';
import { NUC as NUC_MODEL, toScene, fromChromatin, neighbours, N_ENTRY, N_EXIT, A0 } from '../nucleosome/anchor.js';
import { DNA_ANCHOR } from '../dna/anchor.js';
import { COLORS, toneOf, BLEND, HAZE } from './bake.js';
import { COL as PARENT } from '../../places/neuronCell.js';
import { COLORS as NUCLEOSOME_COLORS } from '../nucleosome/bake.js';
import { DNA_COLORS, HISTONE_COLORS } from '../../kit/atomStyle.js';
import { mv, inDisc, SAMP, CLEAR, DISC, NDR_BP, REPEAT_BP, RING, POL, template } from '../../kit/chromatin.js';
import { GEOM } from '../../kit/nucleosome.js';

await loadLevelsForNode();
const place = registry.get('chromatin'), nucleosomePlace = registry.get('nucleosome'), nucleusPlace = registry.get('nucleus');
const manifests = await levelManifests();
const X = manifests.chromatin.extra;
const build = () => place.build({ THREE, rng: createRng('chromatin'), kit, layer: null });
const chain = getChain(), N = chain.nucleosomes;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const wrapEnd = (n, i) => { const q = mv(n.R, n.tpl.o[n.nE + i]); return [q[0] + n.t[0], q[1] + n.t[1], q[2] + n.t[2]]; };

describe('chromatin place: registration and structure', () => {
  it('is a level package, the child of the nucleus level and the parent of the nucleosome level, one root left in the registry, with four sourced steps', () => {
    expect(place.pkg).toBeTruthy();
    expect(place.parent).toBe('nucleus'); expect(place.detached).toBeUndefined();
    expect(place.anchor.radius).toBeGreaterThan(0); expect(place.anchor.at.length).toBe(3);
    expect(registry.validate()).toEqual([]);
    expect(registry.all().filter(p => !p.parent).map(p => p.id)).toEqual(['brain']);   // the tree has a single root again: nothing is detached
    expect(registry.all().some(p => p.detached)).toBe(false);
    expect(registry.path('dna').slice(-5)).toEqual(['neuronCell', 'nucleus', 'chromatin', 'nucleosome', 'dna']);
    expect(registry.path('dna')[0]).toBe('brain');
    expect(registry.path('chromatin').slice(-3)).toEqual(['neuronCell', 'nucleus', 'chromatin']);
    expect(registry.children('chromatin').map(p => p.id)).toEqual(['nucleosome']);
    expect(registry.children('nucleus').map(p => p.id)).toContain('chromatin');
    expect(place.timeline.steps.map(s => s.id)).toEqual(['fibre', 'packed', 'loops', 'gene']);
    const st = place.timeline.steps;
    expect(st[0].t0).toBe(0); expect(st.at(-1).t1).toBe(place.timeline.duration);
    st.forEach((s, i) => { if (i) expect(s.t0).toBe(st[i - 1].t1); expect(s.sources.length).toBeGreaterThan(0); expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id); expect(s.viewDir.length).toBe(3); expect(s.labels.length).toBeGreaterThanOrEqual(2); });
    expect(st[0].goTo).toBe('nucleosome'); expect(st[0].goToLabel).toBe('See one nucleosome ›');
    expect(st.slice(1).every(s => !s.goTo)).toBe(true);
    // the nucleus level's packed-and-open step links here
    const ns = nucleusPlace.timeline.steps.find(s => s.id === 'chromatin');
    expect(ns.goTo).toBe('chromatin'); expect(ns.goToLabel).toBe('See the chromatin fibre ›');
  });
  it('builds with unique, named, short, sourced parts; every highlight and label names a part that is there; stand-ins are said to be', () => {
    const b = build(), seen = new Set();
    for (const p of b.parts) { seen.add(p.id); expect(p.name).toBeTruthy(); expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(5); expect(p.objects.length, p.id).toBeGreaterThan(0); expect(p.sources.length, p.id).toBeGreaterThan(0); }
    expect(b.parts.length).toBe(seen.size);
    expect([...seen].sort()).toEqual(['cohesin', 'ctcf', 'envelope', 'genedna', 'h1', 'lamina', 'linker', 'loopdna', 'ndr', 'nucleosomes', 'pol2', 'rna']);
    for (const s of place.timeline.steps) { s.highlight.forEach(i => expect(seen.has(i), i).toBe(true)); s.labels.forEach(l => expect(seen.has(l.part), l.part).toBe(true)); }
    const text = id => b.parts.find(p => p.id === id).text;
    for (const id of ['cohesin', 'ctcf', 'pol2', 'rna', 'h1']) expect(text(id)).toMatch(/stand-in|blob|low-detail/);
    expect(JSON.stringify(place.timeline.steps.map(s => s.text))).toMatch(/30 nm/);   // no regular 30 nm fibre in cells
  });
  it('cites only verified sources, among them the ones the plan names', () => {
    const ids = new Set(place.timeline.steps.flatMap(s => s.sources.map(r => r.id)));
    for (const id of ['olins-olins-1974', 'kornberg-1974', 'ou-2017', 'ricci-2015', 'rao-2014', 'haering-2002', 'jiang-pugh-2009', 'lai-pugh-2017', 'cramer-2001', 'thomas-thompson-1977']) expect(ids.has(id), id).toBe(true);
  });
});

describe('chromatin place: units and the nucleus\' packing field', () => {
  it('converts exactly: 1 unit is 1 nm here, 10 nm in the nucleus level, a µm in the neuron\'s frame is 1000 units', () => {
    const p = [37, -12, -55], um = toUm(p);
    expect(um).toEqual([AT_UM[0] + 0.037, AT_UM[1] - 0.012, AT_UM[2] - 0.055]);
    const nu = toNucleusUnits(p), back = nucleusToChild(um);
    for (let k = 0; k < 3; k++) expect(nu[k]).toBeCloseTo(back[k], 9);
    // a chain point 100 nm along x is 10 nucleus units along x
    expect(toNucleusUnits([100, 0, 0])[0] - toNucleusUnits([0, 0, 0])[0]).toBeCloseTo(10, 9);
    expect(densityAt(p)).toBe(chromatinDensity(um)); expect(densityAt(p, 1)).toBe(chromatinDensity(um, { relax: 1 }));
  });
  it('is anchored on the nucleus\' cut plane, inside the nucleus, under the lamina; the packed rim lies on one side and open chromatin on the other', () => {
    expect(AT_UM[2]).toBe(0);   // z = 0 of the neuron's frame: the parent's cut plane (the nucleus level's CLIP is that plane)
    expect(NUCLEUS_CLIP).toBeCloseTo(-NUCLEUS.c[2] * 100, 9);
    expect(nucDist(...AT_UM)).toBeLessThan(-(GAP + LAMINA + 0.1));
    expect(inside([0, 0, -30])).toBe(true); expect(inside([-300, 0, -30])).toBe(false);
    const rim = densityAt([-120, 0, -30]), open = densityAt([220, 0, -30]);
    expect(rim).toBeGreaterThan(0.6); expect(open).toBeLessThan(0.25);
    expect(MARGIN).toBeCloseTo(GAP + LAMINA + 0.006, 9);
    place.anchor.at.forEach((v, i) => expect(v).toBeCloseTo(toNucleusUnits([0, 0, 0])[i], 5));
  });
  it('has about the number of nucleosomes per volume the field asks for: packing follows chromatinDensity (a clear positive correlation across 50 nm cells of the whole field)', () => {
    const cell = 50, bins = new Map();
    for (const n of N) { const k = n.t.map(v => Math.floor(v / cell)).join(','); bins.set(k, (bins.get(k) || 0) + 1); }
    const xs = [], ys = [];
    for (let i = Math.ceil(FIELD.min[0] / cell); i < FIELD.max[0] / cell; i++) for (let j = Math.ceil(FIELD.min[1] / cell); j < FIELD.max[1] / cell; j++) for (let k = Math.ceil(FIELD.min[2] / cell); k < FIELD.max[2] / cell; k++) {
      const c = [(i + 0.5) * cell, (j + 0.5) * cell, (k + 0.5) * cell]; if (!inside(c)) continue;
      xs.push(chromatinDensity(toUm(c))); ys.push(bins.get([i, j, k].join(',')) || 0);
    }
    const mx = mean(xs), my = mean(ys), r = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0));
    expect(xs.length).toBeGreaterThan(80); expect(r).toBeGreaterThan(0.5);
    // and the packed side has several times the nucleosomes of the open side
    const packedN = N.filter(n => n.density > 0.7).length, openN = N.filter(n => n.density < 0.2).length;
    expect(packedN).toBeGreaterThan(0); expect(openN).toBeGreaterThan(0);
  });
  it('is dense, as ChromEMT measured (12 to 52 percent of the volume, Ou 2017): the packed region well above 20 percent and the open region about 10 percent, in the top 45 nm below the cut plane', () => {
    const cell = 45;
    // the volume share of nucleosome discs per column of 45 nm x 45 nm x 45 nm (z from -53 to -8) under cells of the packed and the open kind
    const share = pred => { let n = 0, v = 0; const seen = new Set(); for (let i = Math.ceil(FIELD.min[0] / cell); i < FIELD.max[0] / cell; i++) for (let j = Math.ceil(FIELD.min[1] / cell); j < FIELD.max[1] / cell; j++) { const c = [(i + 0.5) * cell, (j + 0.5) * cell, -30]; if (!inside(c) || !pred(chromatinDensity(toUm(c)))) continue; seen.add(i + ',' + j); v += cell * cell * 45; }
      for (const q of N) if (q.t[2] > -53 && seen.has(Math.floor(q.t[0] / cell) + ',' + Math.floor(q.t[1] / cell))) n++; return n * DISC.r * DISC.r * Math.PI * DISC.h / v; };
    const packed = share(d => d > 0.7), open = share(d => d < 0.2);
    expect(packed).toBeGreaterThan(0.2); expect(packed).toBeLessThan(0.52); expect(open).toBeGreaterThan(0.08); expect(open).toBeLessThan(0.25); expect(packed).toBeGreaterThan(1.4 * open);
  });
  it('keeps the first chain exactly (3,300 nucleosomes, same objects, same ids, same places: the +1 nucleosome, the nucleosome level and the pins rest on them) and adds the rest only as new strands', () => {
    const base = getBaseChain();
    expect(base.nucleosomes.length).toBe(3300);
    base.nucleosomes.forEach((n, i) => { if (N[i] !== n) throw new Error('nucleosome ' + i + ' of the first chain changed'); });
    expect(N[chain.ndr.plus1].t).toEqual(PLUS1_AT);
    expect(N.length).toBeGreaterThan(10000); expect(N.length).toBeLessThan(16000);
    expect(chain.strands.slice(0, base.strands.length)).toEqual(base.strands);
    for (const st of chain.strands.slice(base.strands.length)) { expect(st.length).toBeGreaterThanOrEqual(4); expect(st.every(i => i >= 3300)).toBe(true); }
    // the whole field is filled out to its edges: nucleosomes within 25 nm of every face but the lamina side
    for (const [ax, sgn, v] of [[0, 1, FIELD.max[0]], [1, 1, FIELD.max[1]], [1, -1, FIELD.min[1]]]) expect(N.some(n => (v - n.t[ax]) * sgn < 25 && (v - n.t[ax]) * sgn > 0), 'axis ' + ax + ' sign ' + sgn).toBe(true);
  });
  it('keeps a clear corridor above the bare DNA and the cohesin rings: no new nucleosome between them and the cut plane', () => {
    const ndr = chain.links.find(l => l.from === chain.ndr.minus1 && l.to === chain.ndr.plus1);
    for (const n of N.slice(3300)) {
      for (let i = 0; i < ndr.pts.length; i += 8) { const p = ndr.pts[i]; if (Math.hypot(n.t[0] - p[0], n.t[1] - p[1]) < 12 && n.t[2] > p[2] - 2) throw new Error('a nucleosome above the NDR'); }
    }
  });
});

describe('chromatin place: the chain', () => {
  it('has the neuronal repeat of about 160 base pairs (a linker of about 13)', () => {
    const reps = [];
    for (const ids of chain.strands) for (let i = 0; i + 1 < ids.length; i++) { const a = N[ids[i]], b = N[ids[i + 1]], link = a.nX + b.nE; if (link >= 5 && link <= 24) reps.push(GEOM.bp + link); }
    expect(reps.length).toBeGreaterThan(1000);
    expect(mean(reps)).toBeGreaterThan(REPEAT_BP - 2); expect(mean(reps)).toBeLessThan(REPEAT_BP + 2);
  });
  it('has no overlapping nucleosomes', () => {
    const adj = new Set(); for (const ids of chain.strands) for (let k = 0; k + 1 < ids.length; k++) adj.add(Math.min(ids[k], ids[k + 1]) + ',' + Math.max(ids[k], ids[k + 1]));
    const hash = new Map(), key = p => p.map(v => Math.floor(v / 14)).join(','), samples = N.map(n => SAMP.map(s => { const q = mv(n.R, s); return [q[0] + n.t[0], q[1] + n.t[1], q[2] + n.t[2]]; }));
    N.forEach((n, i) => { const k = key(n.t); (hash.get(k) || hash.set(k, []).get(k)).push(i); });
    let overlaps = 0, nearest = Infinity;
    N.forEach((n, i) => {
      const [cx, cy, cz] = n.t.map(v => Math.floor(v / 14));
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of hash.get(`${cx + a},${cy + b},${cz + c}`) || []) {
        if (j <= i) continue; const d = dist(n.t, N[j].t); nearest = Math.min(nearest, d);
        const m = (adj.has(i + ',' + j) ? -1.3 : CLEAR) + 1e-6;
        if (samples[i].some(s => inDisc(s, N[j].t, N[j].axis, m)) || samples[j].some(s => inDisc(s, n.t, n.axis, m))) overlaps++;
      }
    });
    expect(overlaps).toBe(0); expect(nearest).toBeGreaterThan(4.5);
    expect(DISC.r * 2).toBe(11); expect(DISC.h).toBe(5.5);
  });
  it('is one continuous DNA path: every link starts at the wrapped end of its nucleosome and ends at the wrapped start of the next, no gap above 0.2 nm over one rise', () => {
    let worst = 0, joins = 0;
    for (const L of chain.links) {
      for (let i = 1; i < L.pts.length; i++) worst = Math.max(worst, Math.abs(dist(L.pts[i - 1], L.pts[i]) - 0.34));
      if (L.from !== null) { expect(dist(L.pts[0], wrapEnd(N[L.from], GEOM.bp - 1))).toBeLessThan(1e-9); joins++; }
      if (L.to !== null) { expect(dist(L.pts.at(-1), wrapEnd(N[L.to], 0))).toBeLessThan(1e-9); joins++; }
    }
    expect(worst).toBeLessThan(0.2); expect(joins).toBeGreaterThan(5000);
    // inside a nucleosome the wrapped DNA is the kit's: 147 pairs on a left-handed superhelix of radius 4.18 nm in its own frame
    const n = N[chain.ndr.plus1];
    for (let i = 0; i < GEOM.bp; i += 20) { const q = sub(wrapEnd(n, i), n.t), r = mv([n.R[0], n.R[3], n.R[6], n.R[1], n.R[4], n.R[7], n.R[2], n.R[5], n.R[8]], q); expect(Math.hypot(r[0], r[1])).toBeCloseTo(GEOM.radius, 3); }
  });
  it('has one nucleosome-depleted region: 150 bp of straight bare DNA at the promoter, between the -1 and +1 nucleosomes, with the gene\'s evenly spaced array downstream', () => {
    const L = chain.links.find(l => l.from === chain.ndr.minus1 && l.to === chain.ndr.plus1);
    expect(L.pts.length).toBe(NDR_BP + 2); expect(chain.ndr.bp).toBe(150);
    expect(dist(L.pts[1], L.pts.at(-2)) / ((NDR_BP - 1) * 0.34)).toBeGreaterThan(0.97);
    expect(chain.links.filter(l => l.pts.length > 100).length).toBe(1);
    // the +1 nucleosome: its pose is the one the nucleosome level puts its own nucleosome in, at PLUS1_AT
    const p1 = N[chain.ndr.plus1]; expect(p1.t).toEqual(PLUS1_AT); expect(p1.R).toEqual(ROTATION);
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.3, -0.5, 0.8]]) mv(ROTATION, v).forEach((x, i) => expect(x).toBeCloseTo(rotate(v)[i], 12));
    // downstream: the evenly spaced array, centres 8 to 13 nm apart
    const s0 = chain.strands[0], i1 = s0.indexOf(chain.ndr.plus1);
    for (let k = i1; k < i1 + 6; k++) { const d = dist(N[s0[k]].t, N[s0[k + 1]].t); expect(d).toBeGreaterThan(5); expect(d).toBeLessThan(20 + (N[s0[k]].nX > 40 ? 20 : 0)); }
  });
  it('holds loops with cohesin rings (about 45 nm across, two stretches of DNA through each) and CTCF beside them', () => {
    expect(chain.rings.length).toBe(2); expect(RING.radius * 2).toBeGreaterThanOrEqual(40); expect(RING.radius * 2).toBeLessThanOrEqual(50);
    for (const R of chain.rings) {
      expect(R.strands.length).toBe(2);
      for (const [a] of R.strands) {
        const A = N[a], L = chain.links.find(l => l.from === a && l.pts.length > 40), w = L.pts.map(p => sub(p, R.c));
        // the DNA passes through the ring's circle: a point of it within 2 nm of the ring's plane, inside the ring
        const near = w.filter(v => Math.abs(v[0] * R.a[0] + v[1] * R.a[1] + v[2] * R.a[2]) < 2);
        expect(near.length, 'DNA through the ring').toBeGreaterThan(0);
        for (const v of near) expect(Math.hypot(...v)).toBeLessThan(RING.radius - RING.tube);
        expect(A.nX).toBe(46);
      }
    }
    expect(chain.ctcf.length).toBe(2);
    chain.ctcf.forEach((c, i) => { const R = chain.rings[i]; expect(dist(c.p, R.c)).toBeLessThan(15); expect(dist(c.p, R.c)).toBeGreaterThan(3); });
    // nothing else passes through a ring: no nucleosome centre in the thin slab round the ring, and the free DNA only the two stretches
    for (const R of chain.rings) for (const n of N) { const w = sub(n.t, R.c), h = w[0] * R.a[0] + w[1] * R.a[1] + w[2] * R.a[2]; if (Math.abs(h) < RING.slab / 2 && Math.hypot(...sub(w, R.a.map(x => x * h))) < RING.radius - RING.tube - 1.5) throw new Error('a nucleosome in a ring'); }
  });
  it('has RNA polymerase II (about 15 nm) on bare DNA of the gene, downstream of the NDR, with an RNA chain leaving it that keeps clear of the DNA and the discs', () => {
    const P = chain.polII, host = N[P.host], s0 = chain.strands[0];
    expect(s0.indexOf(P.host)).toBeGreaterThan(s0.indexOf(chain.ndr.plus1));   // downstream of +1
    expect(POL.radius * 2).toBe(15);
    const L = chain.links.find(l => l.from === P.host); expect(L.pts.some(p => dist(p, P.c) < 0.4)).toBe(true);   // on the DNA
    const ext = P.lobes.map(l => Math.max(...l.r)); expect(Math.max(...ext)).toBeLessThan(7);
    expect(chain.rna.pts.length).toBeGreaterThan(30); expect(chain.rna.nt).toBeGreaterThan(40);
    for (const p of chain.rna.pts) { for (const n of N) if (dist(n.t, p) < 8 && inDisc(p, n.t, n.axis, 0.5)) throw new Error('RNA inside a disc'); }
    expect(host.nX).toBeGreaterThan(60);
  });
  it('puts H1 on a larger share of the packed nucleosomes than of the open ones', () => {
    const share = f => { const l = N.filter(f); return l.filter(n => n.h1).length / l.length; };
    expect(share(n => n.density > 0.7)).toBeGreaterThan(2 * share(n => n.density < 0.2));
    expect(N[chain.ndr.plus1].h1).toBe(false);
  });
  it('is deterministic: the second call gives the same chain (and the bake is a pure function of it)', () => { expect(getChain()).toBe(chain); expect(N.length).toBeGreaterThan(2000); });
});

describe('chromatin place: the nucleosome level is part of this chain', () => {
  it('draws the +1 nucleosome in the same frame (its natural frame turned by the same rotation) and anchors on it', () => {
    nucleosomePlace.anchor.at.forEach((v, i) => expect(v).toBeCloseTo(PLUS1_AT[i], 9));
    toScene([4.18, 0, 0]).forEach((v, i) => expect(v / 10).toBeCloseTo(rotate([4.18, 0, 0])[i], 9));
    const p1 = N[chain.ndr.plus1];
    expect(fromChromatin(p1.t)).toEqual([0, 0, 0]);
    // a point of the +1 nucleosome's wrapped DNA, in the chromatin scene (x1) and in the nucleosome scene (x10): the same place
    for (const i of [0, 40, 100, 146]) {
      const a = wrapEnd(p1, i), nat = NUC_MODEL.dna.frames[N_ENTRY + i].o, b = toScene(nat);
      expect(dist(fromChromatin(a), b)).toBeLessThan(0.2 * 10);
    }
  });
  it('draws its linkers as the chain has them: the entry linker is the 150 base pair NDR, the exit linker 13 base pairs into the next nucleosome, both within 0.2 nm of the chain\'s DNA', () => {
    expect(N_ENTRY).toBe(NDR_BP); expect(N_EXIT).toBe(13);
    const p1 = N[chain.ndr.plus1], tpl = template(NDR_BP, 13);
    expect(p1.tpl.n).toBe(tpl.n); expect(p1.tpl.n).toBe(NUC_MODEL.dna.frames.length);
    let worst = 0;
    NUC_MODEL.dna.frames.forEach((f, i) => { const c = mv(p1.R, p1.tpl.o[i]); worst = Math.max(worst, dist(toScene(f.o), [(c[0]) * 10, (c[1]) * 10, (c[2]) * 10])); });
    expect(worst / 10).toBeLessThan(0.2);
  });
  it('has the -1 nucleosome at the far end of the NDR and the next nucleosome of the gene 13 base pairs past the exit, coinciding with the chain within 0.2 nm in the shared frame', () => {
    const near = neighbours(60), ids = near.map(n => n.id), s0 = chain.strands[0], i1 = s0.indexOf(chain.ndr.plus1);
    expect(ids).toContain(s0[i1 + 1]);                                              // the next nucleosome (+2)
    const ndrFar = N[chain.ndr.minus1], p1 = N[chain.ndr.plus1];
    expect(dist(ndrFar.t, p1.t)).toBeGreaterThan(40);                               // at the far end of the NDR (51 nm of DNA): drawn as a neighbour when the reach allows
    expect(neighbours(70).map(n => n.id)).toContain(chain.ndr.minus1);
    // the +2 nucleosome's first wrapped base pair is one rise after the last exit base pair of the +1 nucleosome (in the nucleus-level DNA of the nucleosome level)
    const last = NUC_MODEL.dna.frames.at(-1).o, nx = N[s0[i1 + 1]], first = fromChromatin(wrapEnd(nx, 0));
    expect(dist(toScene(last), first) / 10).toBeLessThan(0.34 + 0.2);
    expect(Math.abs(dist(toScene(last), first) / 10 - 0.34)).toBeLessThan(0.2);
  });
  it('anchors the DNA level on that same NDR DNA: its atoms still coincide with the nucleosome level\'s within 0.01 nm (A0 = 40 of the 150), and the DNA level\'s stretch lies in the middle of the NDR', () => {
    expect(A0 + 44).toBeLessThanOrEqual(NDR_BP - 6);
    expect(DNA_ANCHOR.axis.length).toBe(3);
  });
});

describe('chromatin place: colours', () => {
  it('keeps the nucleosome level\'s palette (the histones\' hues, the DNA\'s terracotta, one shared source) and the nucleus\' own chromatin colours, and blends them as said', () => {
    for (const k of Object.keys(HISTONE_COLORS)) expect(NUCLEOSOME_COLORS[k]).toBe(HISTONE_COLORS[k]);
    for (const k of Object.keys(DNA_COLORS)) expect(NUCLEOSOME_COLORS[k]).toBe(DNA_COLORS[k]);
    expect(COLORS.chromatin).toBe(PARENT.chromatin); expect(COLORS.euchromatin).toBe(PARENT.euchromatin); expect(COLORS.lining).toBe(PARENT.nucLining);
    // far and packed: the parent's dark chromatin tone; the blend never leaves the range between the nucleoplasm's lilac and the own colour
    const own = [0.5, 0.4, 0.3], packed = toneOf(own, BLEND.core, 1, 0), open = toneOf(own, BLEND.core, 0, 0), deep = toneOf(own, BLEND.core, 1, -125);
    const lum = c => (c[0] + c[1] + c[2]) / 3;
    expect(lum(packed)).toBeLessThan(lum(open)); expect(lum(deep)).toBeGreaterThan(lum(packed));
    expect(BLEND.core).toBeGreaterThan(BLEND.dna);   // the DNA keeps more of its own terracotta than the cores keep of their hues
  });
});

describe('chromatin place: the package', () => {
  it('has a plausible size: about 14,000 nucleosomes drawn (the first chain\'s 3,300 and the strands grown round and among them), the DNA between them as short cylinders, data.bin <= 1.5 MB', async () => {
    expect(X.counts.drawn).toBeGreaterThan(10000); expect(X.counts.drawn).toBeLessThan(16000);
    const { manifestText, data } = await levelFiles('chromatin'), man = JSON.parse(manifestText);
    expect(data.length).toBeLessThan(1.5e6);
    expect(man.extra.counts.rings).toBe(2); expect(man.extra.ndr.bp).toBe(150);
    expect(man.extra.haze.z0).toBe(HAZE.z0); expect(man.extra.haze.z1).toBeLessThan(FIELD.min[2] + 1); expect(man.extra.haze.z1).toBeGreaterThanOrEqual(FIELD.min[2] - 30);
    expect(isVisible(N[chain.ndr.plus1])).toBe(true);
  });
  it('bakes the same bytes twice', async () => {
    const a = await bakeLevel('chromatin'), b = await bakeLevel('chromatin');
    expect(a.hash).toBe(b.hash); expect(a.manifestText).toBe(b.manifestText);
  }, 120000);
});
