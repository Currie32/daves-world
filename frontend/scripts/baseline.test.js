// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as registry from '../src/lib/explorer/registry.js';
import '../src/lib/explorer/places/index.js';
import { stalePlaces, classify, ALL_PLACES, PACKAGED, SHOOT_VERSION } from './baseline-lib.mjs';

const EX = 'frontend/src/lib/explorer/';
const size = '1100x820';
const fresh = id => ({ commit: 'aaa', hash: 'h-' + id, size, shootVersion: SHOOT_VERSION });
const stored = Object.fromEntries(ALL_PLACES.map(id => [id, fresh(id)]));
const hashes = Object.fromEntries(PACKAGED.map(id => ['' + id, 'h-' + id]));
// two fake commits: 'aaa' (the stored one) and the code in hand; the file list is what changed between them
const run = (files, over = {}) => stalePlaces({ places: ALL_PLACES, stored, hashes, size, changedSince: c => (c === 'aaa' ? files : null), ...over });

describe('baseline staleness', () => {
  it('knows exactly the places the registry has', () => { expect(registry.all().map(p => p.id).sort()).toEqual(ALL_PLACES); });
  it('no change makes nothing stale', () => { expect(run([])).toEqual({}); });
  it('docs, plans, tests, the tracker and the scripts change no picture', () => {
    expect(run([EX + 'docs/CHECKS.md', EX + 'plans/v1/x.md', EX + 'kit/dna.test.js', EX + 'tracker.json', 'frontend/scripts/baseline.mjs', EX + 'SPEC.md'])).toEqual({});
  });
  it('a level change makes that place stale and no other', () => {
    const r = run([EX + 'levels/dna/build.js']);
    expect(Object.keys(r)).toEqual(['dna']);
    expect(r.dna).toMatch(/place code changed/);
  });
  it('a place file change makes that place stale and no other', () => {
    expect(Object.keys(run([EX + 'places/synapse.js']))).toEqual(['synapse']);
  });
  it('a kit change makes every place stale', () => {
    const r = run([EX + 'kit/materials.js']);
    expect(Object.keys(r).sort()).toEqual(ALL_PLACES);
    expect(r.brain).toMatch(/shared code changed/);
  });
  it('an engine, page or panel change makes every place stale', () => {
    for (const f of [EX + 'engine/tour.js', EX + 'engine.js', 'frontend/src/pages/BodyExplorer.jsx', 'frontend/src/components/explorer/Timeline.jsx', EX + 'levels/loader.js', EX + 'places/layout.js'])
      expect(Object.keys(run([f])).length).toBe(ALL_PLACES.length);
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
  it('classifies the shared folders and the per-place ones', () => {
    expect(classify(EX + 'kit/dna.js')).toBe('shared');
    expect(classify(EX + 'levels/transport/x.js')).toBe('transport');
    expect(classify(EX + 'places/ampa.js')).toBe('ampa');
    expect(classify('frontend/src/other.js')).toBe(null);
  });
});
