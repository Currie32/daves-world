// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as registry from '../src/lib/explorer/registry.js';
import '../src/lib/explorer/places/index.js';
import { stalePlaces, affects, depsOf, ALL_PLACES, PACKAGED, SHOOT_VERSION } from './baseline-lib.mjs';
import { scanTree, specifiers, resolveSpec, buildGraph, closure } from './import-graph.mjs';

const EX = 'frontend/src/lib/explorer/';
const size = '1100x820';
const fresh = id => ({ commit: 'aaa', hash: 'h-' + id, size, shootVersion: SHOOT_VERSION });
const stored = Object.fromEntries(ALL_PLACES.map(id => [id, fresh(id)]));
const hashes = Object.fromEntries(PACKAGED.map(id => ['' + id, 'h-' + id]));
// the real import graph of src/ (what baseline.mjs uses)
const deps = depsOf(scanTree(join(dirname(fileURLToPath(import.meta.url)), '..', 'src')));
// two fake commits: 'aaa' (the stored one) and the code in hand; the file list is what changed between them
const run = (files, over = {}) => stalePlaces({ places: ALL_PLACES, stored, hashes, size, deps, changedSince: c => (c === 'aaa' ? files : null), ...over });

describe('import scanner', () => {
  it('reads static, side-effect, re-export and dynamic imports with literal relative paths', () => {
    const t = `import a from './a.js'; import * as b from "../b.js"; import { c,\n d } from './c'; import './side.js'; export * from './e.js'; export { f } from './f.js';
      const m = await import('./dyn.js'); import THREE from 'three'; import x from 'three/examples/x.js';`;
    expect(specifiers(t).sort()).toEqual(['../b.js', './a.js', './c', './dyn.js', './e.js', './f.js', './side.js']);
  });
  it('resolves .js, .jsx, index.js and .json against the known files', () => {
    const known = new Set(['x/a.js', 'x/b/index.js', 'x/c.jsx', 'x/d.json', 'y.js']);
    expect(resolveSpec('x/m.js', './a.js', known)).toBe('x/a.js');
    expect(resolveSpec('x/m.js', './a', known)).toBe('x/a.js');
    expect(resolveSpec('x/m.js', './b', known)).toBe('x/b/index.js');
    expect(resolveSpec('x/m.js', './c', known)).toBe('x/c.jsx');
    expect(resolveSpec('x/m.js', './d.json', known)).toBe('x/d.json');
    expect(resolveSpec('x/m.js', '../y.js', known)).toBe('y.js');
    expect(resolveSpec('x/m.js', './nope.js', known)).toBe(null);
  });
  it('follows imports transitively and survives cycles', () => {
    const g = buildGraph(new Map([['a.js', "import './b.js'"], ['b.js', "import './c.js'; import './a.js'"], ['c.js', ''], ['d.js', "import './a.js'"]]));
    expect([...closure(g, ['a.js'])].sort()).toEqual(['a.js', 'b.js', 'c.js']);
  });
});

describe('baseline staleness', () => {
  it('knows exactly the places the registry has', () => { expect(registry.all().map(p => p.id).sort()).toEqual(ALL_PLACES); });
  it('no change makes nothing stale', () => { expect(run([])).toEqual({}); });
  it('docs, plans, tests, the tracker and the scripts change no picture', () => {
    expect(run([EX + 'docs/CHECKS.md', EX + 'plans/v1/x.md', EX + 'kit/dna.test.js', EX + 'tracker.json', 'frontend/scripts/baseline.mjs', EX + 'SPEC.md'])).toEqual({});
  });
  it('a level change makes that place stale and no other', () => {
    const r = run([EX + 'levels/dna/runtime.js']);
    expect(Object.keys(r)).toEqual(['dna']);
    expect(r.dna).toMatch(/place code changed/);
  });
  it('a level package bake script does not stale the place (the package hash does)', () => {
    expect(run([EX + 'levels/dna/bake.js'])).toEqual({});
  });
  it('a place file change makes that place stale and no other (what imports it follows)', () => {
    expect(Object.keys(run([EX + 'places/synapse.js'])).sort()).toEqual(['ampa', 'membrane', 'synapse']);   // ampa and membrane import synapse
    expect(Object.keys(run([EX + 'places/brain.js']))).toEqual(['brain']);
  });
  it('kit/instancedLod.js stales exactly the places that import it, through what they import', () => {
    expect(Object.keys(run([EX + 'kit/instancedLod.js'])).sort()).toEqual(['actionPotential', 'ampa', 'membrane', 'mitochondrion', 'synapse']);   // membrane through kit/proteins.js
  });
  it('kit/dna.js stales the DNA places only', () => {
    expect(Object.keys(run([EX + 'kit/dna.js'])).sort()).toEqual(['chromatin', 'dna', 'nucleosome']);
  });
  it('the engine and the code every place goes through make every place stale', () => {
    for (const f of [EX + 'kit/materials.js', EX + 'engine/tour.js', EX + 'engine.js', EX + 'levels/loader.js', EX + 'labels.js', EX + 'places/index.js'])
      expect(Object.keys(run([f])).length, f).toBe(ALL_PLACES.length);
    expect(run([EX + 'kit/materials.js']).brain).toMatch(/shared code changed/);
  });
  it('a components/explorer/, page or css change stales nothing (shots show the 3D view only)', () => {
    expect(run(['frontend/src/components/explorer/Timeline.jsx', 'frontend/src/pages/BodyExplorer.jsx', 'frontend/src/index.css', 'frontend/src/components/explorer/Labels.jsx'])).toEqual({});
  });
  it('package.json, vite.config.js and scripts/shoot-steps.mjs stale everything', () => {
    for (const f of ['frontend/package.json', 'frontend/vite.config.js', 'frontend/scripts/shoot-steps.mjs']) expect(Object.keys(run([f])).length, f).toBe(ALL_PLACES.length);
  });
  it('a file the graph does not know (deleted or renamed away) stales everything, as a precaution', () => {
    expect(Object.keys(run([EX + 'kit/gone.js'])).length).toBe(ALL_PLACES.length);
  });
  it('a changed package hash makes that place stale, even with no file in the list', () => {
    const r = run([], { hashes: { ...hashes, nucleus: 'new' } });
    expect(Object.keys(r)).toEqual(['nucleus']);
    expect(r.nucleus).toMatch(/package hash/);
  });
  it('a place with no baseline, another size, another script version or an unknown commit is stale', () => {
    expect(run([], { stored: { ...stored, brain: null } }).brain).toBe('no baseline');
    expect(run([], { stored: { ...stored, brain: { ...fresh('brain'), size: '1440x900' } } }).brain).toMatch(/1440x900/);
    expect(run([], { stored: { ...stored, brain: { ...fresh('brain'), shootVersion: 0 } } }).brain).toMatch(/version/);
    expect(run([], { stored: { ...stored, brain: { ...fresh('brain'), commit: 'zzz' } } }).brain).toMatch(/unknown/);
  });
  it('affects() answers all, a list of places, or null', () => {
    expect(affects(EX + 'kit/materials.js', deps)).toBe('all');
    expect(affects(EX + 'levels/transport/runtime.js', deps)).toEqual(['transport']);
    expect(affects(EX + 'places/ampa.js', deps)).toEqual(['ampa']);
    expect(affects('frontend/src/other.js', deps)).toBe(null);
  });
});
