import { describe, it, expect } from 'vitest';
import * as registry from './registry.js';
import './places/index.js';
import { loadLevelsForNode } from './levels/node.js';
import { buildPlacesTree, layoutPlacesGraph } from './placesTree.js';

await loadLevelsForNode();

const flat = tree => tree.flatMap(n => [n, ...flat(n.children)]);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function checkLayout(g, ids) {
  expect(g.nodes.map(n => n.id).sort()).toEqual([...ids].sort());
  for (let i = 0; i < g.nodes.length; i++) for (let j = i + 1; j < g.nodes.length; j++) expect(overlap(g.nodes[i], g.nodes[j])).toBe(false);
  const at = new Map(g.nodes.map((n, i) => [n.id, i]));
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  for (const e of g.edges) {
    expect(at.get(e.from)).toBeLessThan(at.get(e.to));
    expect(byId.get(e.from).y).toBeLessThan(byId.get(e.to).y);
  }
  for (const n of g.nodes) { expect(n.x).toBeGreaterThanOrEqual(0); expect(n.x + n.w).toBeLessThanOrEqual(g.width); expect(n.y + n.h).toBeLessThanOrEqual(g.height); }
}

describe('placesTree', () => {
  it('nests by parent and keeps registration order', () => {
    const t = buildPlacesTree([
      { id: 'a', name: 'A' }, { id: 'c', name: 'C', parent: 'a' }, { id: 'b', name: 'B', parent: 'a' }, { id: 'd', name: 'D', parent: 'b' },
    ]);
    expect(t).toHaveLength(1);
    expect(t[0].children.map(c => c.id)).toEqual(['c', 'b']);
    expect(t[0].children[1].children[0].id).toBe('d');
  });
  it('survives orphans, cycles, self-parents and duplicates', () => {
    const t = buildPlacesTree([
      { id: 'r', name: 'R' }, { id: 'o', name: 'O', parent: 'missing' }, { id: 'x', name: 'X', parent: 'y' },
      { id: 'y', name: 'Y', parent: 'x' }, { id: 's', name: 'S', parent: 's' }, { id: 'r', name: 'R again' },
    ]);
    expect(flat(t).map(n => n.id).sort()).toEqual(['o', 'r', 's', 'x', 'y']);
    expect(buildPlacesTree(null)).toEqual([]);
    checkLayout(layoutPlacesGraph(t), ['o', 'r', 's', 'x', 'y']);
  });
  it('lays out a fake tree without overlaps, parent centred over its children', () => {
    const t = buildPlacesTree([
      { id: 'a', name: 'Root' }, { id: 'b', name: 'A very long place name', parent: 'a' }, { id: 'c', name: 'C', parent: 'a' },
      { id: 'd', name: 'D', parent: 'b' }, { id: 'e', name: 'E', parent: 'b' }, { id: 'f', name: 'F', parent: 'c' },
    ]);
    const g = layoutPlacesGraph(t);
    checkLayout(g, ['a', 'b', 'c', 'd', 'e', 'f']);
    const m = new Map(g.nodes.map(n => [n.id, n]));
    const cx = n => n.x + n.w / 2;
    expect(cx(m.get('b'))).toBeCloseTo((cx(m.get('d')) + cx(m.get('e'))) / 2);
    expect(g.edges).toHaveLength(5);
  });
  it('lists every real place exactly once, brain at the root (and the detached nucleosome place beside it, with DNA below it), and lays them out', () => {
    const t = buildPlacesTree(registry.all());
    const ids = flat(t).map(n => n.id);
    expect([...ids].sort()).toEqual(registry.all().map(p => p.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
    expect(t.map(n => n.id)).toEqual(['brain', 'nucleosome']);   // the nucleosome place has no parent yet (chromatin, phase 2B): a root of its own; DNA hangs on it
    checkLayout(layoutPlacesGraph(t), ids);
  });
});
