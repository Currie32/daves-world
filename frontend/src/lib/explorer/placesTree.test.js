import { describe, it, expect } from 'vitest';
import * as registry from './registry.js';
import './places/index.js';
import { loadLevelsForNode } from './levels/node.js';
import { buildPlacesTree, formatSpan, blurbOf, pathIds } from './placesTree.js';

await loadLevelsForNode();

const flat = tree => tree.flatMap(n => [n, ...flat(n.children)]);

describe('placesTree', () => {
  it('nests by parent and keeps registration order', () => {
    const t = buildPlacesTree([
      { id: 'a', name: 'A', span: 0.15, text: 'Alpha. More.', timeline: {} },
      { id: 'c', name: 'C', parent: 'a', span: 1e-3 },
      { id: 'b', name: 'B', parent: 'a', span: 1e-6, layers: {} },
      { id: 'd', name: 'D', parent: 'b', span: 2.5e-8 },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].children.map(c => c.id)).toEqual(['c', 'b']);
    expect(t[0].children[1].children[0].id).toBe('d');
    expect(t[0].hasTimeline).toBe(true);
    expect(t[0].children[1].hasLayers).toBe(true);
    expect(t[0].blurb).toBe('Alpha.');
    expect(pathIds(t, 'd')).toEqual(['a', 'b', 'd']);
  });
  it('formats sizes like the scale bar', () => {
    expect(formatSpan(0.15)).toBe('15 cm');
    expect(formatSpan(0.01)).toBe('1 cm');
    expect(formatSpan(3e-4)).toBe('300 µm');
    expect(formatSpan(1.2e-6)).toBe('1.2 µm');
    expect(formatSpan(2.5e-8)).toBe('25 nm');
    expect(formatSpan(0)).toBe('');
  });
  it('caps a long first sentence', () => {
    const b = blurbOf('word '.repeat(60));
    expect(b.length).toBeLessThanOrEqual(110);
    expect(b.endsWith('…')).toBe(true);
    expect(blurbOf('')).toBe('');
  });
  it('survives orphans, cycles, self-parents and duplicates', () => {
    const t = buildPlacesTree([
      { id: 'r', name: 'R' },
      { id: 'o', name: 'O', parent: 'missing' },
      { id: 'x', name: 'X', parent: 'y' },
      { id: 'y', name: 'Y', parent: 'x' },
      { id: 's', name: 'S', parent: 's' },
      { id: 'r', name: 'R again' },
    ]);
    const ids = flat(t).map(n => n.id).sort();
    expect(ids).toEqual(['o', 'r', 's', 'x', 'y']);
    expect(buildPlacesTree(null)).toEqual([]);
  });
  it('lists every real place exactly once, brain at the root', () => {
    const t = buildPlacesTree(registry.all());
    const ids = flat(t).map(n => n.id);
    expect(ids.sort()).toEqual(registry.all().map(p => p.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
    expect(t.map(n => n.id)).toEqual(['brain']);
    for (const n of flat(t)) expect(n.sizeLabel).not.toBe('');
  });
});
