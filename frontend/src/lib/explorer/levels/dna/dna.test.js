// The "DNA" level package: registration (a place with no parent yet, still reachable), the rule that the drawn atoms are the kit's atoms
// (kit/dna.js is the only geometry source), true sizes, the stand-ins, the motion, a deterministic bake and the package size.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import * as registry from '../../registry.js';
import { buildPlacesTree } from '../../placesTree.js';
import { loadLevelsForNode, levelManifests, levelFiles } from '../node.js';
import { bakeLevel } from '../bake.js';
import { decodeData, parseManifest } from '../format.js';
import { inflateRawSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createRng } from '../../rng.js';
import * as kit from '../../kit/index.js';
import { VIEWS } from '../../places/layout.js';
import { stateAt } from '../../timeline.js';
import { dnaAnchor, DEFAULT_FRAME, DNA_ANCHOR, N_PAIRS, CENTRE_PAIR } from './anchor.js';
import { LINKER_FRAME } from '../nucleosome/anchor.js';
import { model, sequence, DODECAMER, build as bakeScene } from './bake.js';
import { grooveWidths } from '../../kit/dna.js';

await loadLevelsForNode();
const place = registry.get('dna');
const manifests = await levelManifests();
const X = manifests.dna.extra;
const build = () => place.build({ THREE, rng: createRng('dna'), kit, layer: null });
const hex = c => new THREE.Color(c).getHex();
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// the package's arrays, decoded
async function arrays() {
  const { manifestText, data } = await levelFiles('dna');
  const m = parseManifest(manifestText), buffers = await decodeData(m, data, { decoder: MeshoptDecoder, inflate: b => new Uint8Array(inflateRawSync(b)) });
  return n => buffers[m.arrays[n]];
}

describe('dna place: registration and structure', () => {
  it('is a level package, the child of the nucleosome level (itself the child of chromatin), reachable from All places and by its link, with four sourced steps', () => {
    expect(place.pkg).toBeTruthy();
    expect(place.parent).toBe('nucleosome');
    expect(place.detached).toBeUndefined();
    expect(place.anchor.radius).toBeGreaterThan(0); expect(place.anchor.at.length).toBe(3);
    expect(registry.validate()).toEqual([]);
    expect(registry.root().id).toBe('brain');
    expect(registry.path('dna').slice(-5)).toEqual(['neuronCell', 'nucleus', 'chromatin', 'nucleosome', 'dna']);
    expect(registry.children('dna')).toEqual([]);
    expect(registry.children('nucleosome')).toEqual([place]);
    // "All places" lists it below the nucleosome, and the deep link #dna finds it
    const tree = buildPlacesTree(registry.all());
    const flat = ns => ns.flatMap(n => [n, ...flat(n.children || [])]);
    expect(flat(tree).find(n => n.id === 'nucleosome').children.map(n => n.id)).toEqual(['dna']);
    expect(registry.get('dna').name).toBe('DNA');
    expect(place.timeline.steps.map(s => s.id)).toEqual(['helix', 'pairs', 'grooves', 'length']);
    const st = place.timeline.steps;
    expect(st[0].t0).toBe(0); expect(st.at(-1).t1).toBe(place.timeline.duration);
    st.forEach((s, i) => { if (i) expect(s.t0).toBe(st[i - 1].t1); expect(s.sources.length).toBeGreaterThan(0); expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id); expect(s.viewDir.length).toBe(3); expect(s.labels.length).toBeGreaterThanOrEqual(2); });
    expect(place.link).toBeUndefined();
  });
  it('builds with unique, named, short, sourced parts; every highlight and label names a part that is there', () => {
    const b = build(), seen = new Set();
    for (const p of b.parts) { expect(seen.has(p.id), p.id).toBe(false); seen.add(p.id); expect(p.name).toBeTruthy(); expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(4); expect(p.objects.length, p.id).toBeGreaterThan(0); expect(p.sources.length, p.id).toBeGreaterThan(0); }
    expect([...seen].sort()).toEqual(['adenine', 'continuation', 'cytosine', 'guanine', 'hbond', 'ions', 'strand1', 'strand2', 'thymine', 'water']);
    for (const s of place.timeline.steps) { s.highlight.forEach(i => expect(seen.has(i), i).toBe(true)); s.labels.forEach(l => expect(seen.has(l.part), l.part).toBe(true)); }
  });
  it('says what is a stand-in, and that time is slowed', () => {
    const b = build();
    for (const id of ['hbond', 'water', 'ions']) expect(b.parts.find(p => p.id === id).text).toMatch(/stand-in/);
    expect(place.text).toMatch(/stand-ins/);
    expect(place.timeline.steps[1].text).toMatch(/stand-ins/);
    expect(place.timeline.steps[3].text).toMatch(/levels above/);   // points back up the chain
    expect(place.timeline.steps[3].text).toMatch(/3\.05 billion/); expect(place.timeline.steps[3].text).toMatch(/2 m/);
  });
  it('the anchor takes a parent frame: another origin, axis and phase move and turn the whole scene; the DNA level\'s own frame is the nucleosome\'s entry linker', () => {
    const f = { origin: [10, 20, 30], axis: [0, 0, 1], phase: 40 }, a = dnaAnchor(f);
    expect(a.origin).toEqual([10, 20, 30]);
    expect(Math.hypot(...a.axis)).toBeCloseTo(1, 9); expect(a.up[0] * a.axis[0] + a.up[1] * a.axis[1] + a.up[2] * a.axis[2]).toBeCloseTo(0, 9);
    expect(DNA_ANCHOR.origin).toEqual([0, 0, 0]);
    expect(DNA_ANCHOR.axis).toEqual(dnaAnchor(LINKER_FRAME).axis);
    expect(DNA_ANCHOR.phase).toBe(LINKER_FRAME.phase);
    expect(Math.hypot(...DNA_ANCHOR.axis.map((v, i) => v - DEFAULT_FRAME.axis[i]))).toBeLessThan(1e-9);   // the nucleosome scene is turned so that its linker runs along the old default axis
    const d = model();   // the centre pair sits on the origin
    const c = d.frames[CENTRE_PAIR].o;
    expect(Math.hypot(...c.map(v => v * 10))).toBeLessThan(1e-9);
  });
});

describe('dna place: the drawn atoms are the kit\'s atoms', () => {
  it('the atom positions, radii and bonds in the package are kit/dna.js\'s (x10: one unit is 0.1 nm), and nothing else makes the geometry', async () => {
    const get = await arrays(), pos = get('atoms:pos'), rad = get('atoms:r'), D = model().atoms();
    expect(pos.length / 3).toBe(D.atoms.length);
    let worst = 0;
    D.atoms.forEach((a, i) => { for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(pos[i * 3 + k] - a.p[k] * 10)); expect(rad[i]).toBeCloseTo(a.r * 10, 3); });
    expect(worst).toBeLessThan(0.02);   // the package's 16-bit float quantisation, in units (0.002 nm)
    expect(get('bonds:ijg').length / 3).toBe(D.bonds.length);
    expect(get('hbonds:da').length / 2).toBe(D.hbonds.length);
    // the runtime makes shapes only for a unit sphere and a unit cylinder, and imports no generator
    const src = readFileSync(fileURLToPath(new URL('./runtime.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/from\s+['"][^'"]*(kit\/dna|dnaModel|blobs|tube|rng)/);
  });
  it('is 44 base pairs with the first B-DNA crystal structure\'s 12 in the middle, A paired with T and G with C', () => {
    expect(N_PAIRS).toBe(44);
    const s = sequence();
    expect(s.length).toBe(44);
    expect(s.slice(CENTRE_PAIR - 6, CENTRE_PAIR + 6)).toBe(DODECAMER);
    expect(DODECAMER).toBe('CGCGAATTCGCG');
    expect(X.seq).toBe(s);
    expect(X.counts.at + X.counts.gc).toBe(44);
    expect(X.counts.hbonds).toBe(2 * X.counts.at + 3 * X.counts.gc);
  });
});

describe('dna place: true sizes', () => {
  it('1 unit is 0.1 nm: the default view is about 6 nm tall, the helix about 2 nm across and 3.6 nm per turn, 15 nm long', async () => {
    expect(VIEWS.dna.unit).toBe(1e-10);
    expect(place.span).toBeGreaterThan(5.5e-9); expect(place.span).toBeLessThan(6.5e-9);
    expect(X.sizes.turnNm).toBeCloseTo(3.57, 2); expect(X.sizes.lengthNm).toBeCloseTo(14.96, 2);
    const get = await arrays(), pos = get('atoms:pos'), rad = get('atoms:r'), a = X.anchor.axis, o = X.anchor.origin;
    // radial extent (centre of atom + its radius) of the middle turns, from the helix axis
    let far = 0;
    for (let i = 0; i < rad.length; i++) {
      const q = [pos[i * 3] - o[0], pos[i * 3 + 1] - o[1], pos[i * 3 + 2] - o[2]], t = q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
      if (Math.abs(t) > 40) continue;
      far = Math.max(far, Math.hypot(q[0] - t * a[0], q[1] - t * a[1], q[2] - t * a[2]) + rad[i]);
    }
    expect(far).toBeGreaterThan(9.5); expect(far).toBeLessThan(13);   // a radius of about 1 to 1.3 nm: a diameter of about 2 nm (2.0 to 2.6 with the outermost oxygens)
    expect(X.sizes.pRadius).toBeGreaterThan(0.86); expect(X.sizes.pRadius).toBeLessThan(0.93);
    expect(X.sizes.groove.minor).toBeGreaterThan(0.5); expect(X.sizes.groove.minor).toBeLessThan(0.75);
    expect(X.sizes.groove.major).toBeGreaterThan(1.05); expect(X.sizes.groove.major).toBeLessThan(1.3);
    expect(grooveWidths(model()).major).toBeCloseTo(X.sizes.groove.major, 4);
    // van der Waals radii (nm): C 0.17, N 0.155, O 0.152, P 0.18
    expect(Math.min(...rad)).toBeCloseTo(1.52, 2); expect(Math.max(...rad)).toBeCloseTo(1.8, 2);
  });
  it('the shell is faint and honest: no water or ion overlaps an atom, and the counts are small', async () => {
    const get = await arrays(), pos = get('atoms:pos'), rad = get('atoms:r'), w = get('water:pos'), io = get('ions:pos');
    expect(w.length / 3).toBeGreaterThan(200); expect(w.length / 3).toBeLessThanOrEqual(420); expect(io.length / 3).toBeGreaterThan(10);
    const worst = (arr, r) => { let m = Infinity; for (let k = 0; k < arr.length / 3; k += 3) for (let i = 0; i < rad.length; i++) m = Math.min(m, Math.hypot(arr[k * 3] - pos[i * 3], arr[k * 3 + 1] - pos[i * 3 + 1], arr[k * 3 + 2] - pos[i * 3 + 2]) - rad[i] - r); return m; };
    expect(worst(w, 1.4)).toBeGreaterThan(-0.01); expect(worst(io, 1.0)).toBeGreaterThan(-0.01);
  });
  it('the colours are muted, each base and the backbone distinct', () => {
    const C = X.colors, hsl = c => { const o = {}; new THREE.Color(c).getHSL(o); return o; };
    for (const k of ['sugar1', 'phosphate1', 'sugar2', 'phosphate2', 'A', 'T', 'G', 'C']) { const c = new THREE.Color(C[k]); expect(Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b), k).toBeLessThan(0.5); }   // muted: a small spread between the channels, no neon
    const hue = k => hsl(C[k]).h * 360, d = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    const bases = ['A', 'T', 'G', 'C'];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(d(hue(bases[i]), hue(bases[j])), bases[i] + bases[j]).toBeGreaterThan(30);
    for (const b of bases) expect(d(hue(b), hue('phosphate1'))).toBeGreaterThan(20);
    expect(place.legend.items.length).toBeGreaterThanOrEqual(8);
    expect(hex(C.A)).not.toBe(hex(C.T));
  });
});

describe('dna place: motion', () => {
  const b = build();
  const part = id => b.parts.find(p => p.id === id);
  const first = id => part(id).objects[0];
  const at = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return { p: new THREE.Vector3().setFromMatrixPosition(m), s: new THREE.Vector3().setFromMatrixScale(m) }; };
  it('atoms are space-filling in steps 1, 3 and 4 and shrink to ball-and-stick in step 2, where the hydrogen-bond dashes appear', () => {
    const [s1, s2, s3, s4] = place.timeline.steps, mid = s => (s.t0 + s.t1) / 2;
    const sc = t => { b.update(t, 0.016, {}); return at(first('adenine'), 0).s.x; };
    const full = sc(mid(s1)), ball = sc(mid(s2)), back = sc(mid(s3));
    expect(ball).toBeLessThan(full * 0.35); expect(back).toBeCloseTo(full, 3); expect(sc(mid(s4))).toBeCloseTo(full, 3);
    expect(full).toBeGreaterThan(1.5); expect(full).toBeLessThan(1.85);   // an atom's van der Waals radius in units (C 1.7, N 1.55, O 1.52, P 1.8)
    const dash = part('hbond').objects[0];
    b.update(mid(s1), 0.016, {}); expect(at(dash, 0).s.x).toBe(0);
    b.update(mid(s2), 0.016, {}); expect(at(dash, 0).s.x).toBeGreaterThan(0);
    b.update(mid(s3), 0.016, {}); expect(at(dash, 0).s.x).toBe(0);
  });
  it('the wobble is a few tenths of an angstrom and smooth in time; the same time gives the same picture', () => {
    const m = first('strand1');
    b.update(2, 0.016, {}); const p0 = at(m, 5).p.clone();
    b.update(2.05, 0.016, {}); const p1 = at(m, 5).p.clone();
    b.update(6, 0.016, {}); const p2 = at(m, 5).p.clone();
    expect(p0.distanceTo(p1)).toBeLessThan(0.05);   // smooth: 0.05 units in 0.05 s
    expect(p0.distanceTo(p2)).toBeLessThan(0.87);   // at most twice the amplitude of 0.25 on each of the three axes: 2 x 0.25 x sqrt(3)
    b.update(2, 0.016, {}); expect(at(m, 5).p.distanceTo(p0)).toBe(0);
  });
  it('keeps every covalent bond within 5 percent of its length while it wobbles', async () => {
    const get = await arrays(), ijg = get('bonds:ijg'), pos = get('atoms:pos'), grp = get('atoms:grp');
    const where = new Map(), cnt = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < grp.length; i++) where.set(i, [grp[i], cnt[grp[i]]++]);
    const meshes = ['strand1', 'strand2', 'adenine', 'thymine', 'guanine', 'cytosine'].map(id => first(id));
    let worst = 0;
    for (const t of [3, 6.3, 25, 34]) {   // (not in step 2, where the backbones are hidden)
      b.update(t, 0.016, {});
      const P = i => { const [g, j] = where.get(i); return at(meshes[g], j).p; };
      for (let k = 0; k < ijg.length / 3; k += 2) {
        const a = ijg[k * 3], c = ijg[k * 3 + 1], l0 = Math.hypot(pos[a * 3] - pos[c * 3], pos[a * 3 + 1] - pos[c * 3 + 1], pos[a * 3 + 2] - pos[c * 3 + 2]);
        worst = Math.max(worst, Math.abs(P(a).distanceTo(P(c)) / l0 - 1));
      }
    }
    expect(worst).toBeLessThan(0.05);
  });
});

describe('dna place: the package', () => {
  it('bakes the same bytes twice and stays small (data.bin <= 1 MB)', { timeout: 120000 }, async () => {
    const a = await bakeLevel('dna'), c = await bakeLevel('dna');
    expect(a.hash).toBe(c.hash);
    expect(Buffer.from(a.data).equals(Buffer.from(c.data))).toBe(true);
    expect(a.manifestText).toBe(c.manifestText);
    expect(a.data.length).toBeLessThanOrEqual(1024 * 1024);
    console.log(`dna package: data ${(a.data.length / 1024).toFixed(0)} KB, manifest ${(a.manifestText.length / 1024).toFixed(1)} KB, ${X.counts.atoms} atoms, ${X.counts.bonds} bonds, ${X.counts.water} water, ${X.counts.ions} ions`);
  });
  it('the scene generator returns the kit\'s atoms in the group order the runtime reads', () => {
    const s = bakeScene();
    expect(s.atoms.length).toBe(X.counts.atoms);
    expect(mean(s.hbonds.map(h => h.length))).toBeGreaterThan(0.27); expect(mean(s.hbonds.map(h => h.length))).toBeLessThan(0.30);
  }, 120000);   // (the first call builds the chromatin level's chain, about 40 s, which the DNA level's anchor needs)
});

describe('dna place: atoms are sphere impostors (step 2e1)', () => {
  const b = build();
  const tri = o => (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
  it('every atom, main and faded extension, is one impostor quad with the baked radius and colour; picking is exact', async () => {
    const get = await arrays(), pos = get('atoms:pos'), rad = get('atoms:r'), col = get('atoms:col'), grp = get('atoms:grp');
    b.update(1, 0.016, {});   // step 1: space-filling, backbones shown
    const m = new THREE.Matrix4(), c = new THREE.Color(), sc = new THREE.Vector3();
    let seen = 0;
    for (let i = 0; i < grp.length; i += 7) {
      const g = grp[i]; let j = 0; for (let q = 0; q < i; q++) if (grp[q] === g) j++;
      const o = b.root.getObjectByName('atoms:' + g);
      expect(o.geometry.index.count / 3).toBe(2);
      o.getMatrixAt(j, m); sc.setFromMatrixScale(m);
      expect(sc.x).toBeCloseTo(rad[i], 3);   // (the wobble moves the centre a few tenths of an angstrom, not the radius)
      o.getColorAt(j, c); expect(c.r).toBeCloseTo(col[i * 3], 5); expect(c.b).toBeCloseTo(col[i * 3 + 2], 5);
      expect(Math.hypot(m.elements[12] - pos[i * 3], m.elements[13] - pos[i * 3 + 1], m.elements[14] - pos[i * 3 + 2])).toBeLessThan(0.9);
      seen++;
    }
    expect(seen).toBeGreaterThan(50);
    for (const n of ['ext:atoms', ...[0, 1, 2, 3, 4, 5].map(g => 'atoms:' + g)]) {
      const o = b.root.getObjectByName(n);
      expect(o.geometry.index.count / 3).toBe(2);
      expect(o.raycast).not.toBe(THREE.InstancedMesh.prototype.raycast);
    }
  });
  it('the default view draws at most 400 k triangles in all (it was 1.48 M)', () => {
    let total = 0; b.root.traverse(o => { if (o.isMesh) total += tri(o); });
    console.log(`dna triangles at the default view: ${total}`);
    expect(total).toBeLessThanOrEqual(400000);
    const impostorAtoms = ['ext:atoms', ...[0, 1, 2, 3, 4, 5].map(g => 'atoms:' + g)].reduce((s, n) => s + tri(b.root.getObjectByName(n)), 0);
    expect(impostorAtoms).toBe(2 * (X.counts.atoms + X.ext.atoms));
  });
  it('the faded continuation grows in at step 4 through the impostor path, and hidden backbones have radius 0 in step 2', () => {
    const [, s2, , s4] = place.timeline.steps, at = (n, i) => { const m = new THREE.Matrix4(); b.root.getObjectByName(n).getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixScale(m).x; };
    b.update(0.5, 0.016, {}); expect(at('ext:atoms', 10)).toBe(0);
    b.update((s4.t0 + s4.t1) / 2, 0.016, {}); expect(at('ext:atoms', 10)).toBeGreaterThan(1.2);
    b.update((s2.t0 + s2.t1) / 2, 0.016, {}); expect(at('atoms:0', 3)).toBe(0); expect(at('atoms:2', 3)).toBeGreaterThan(0);
  });
});
