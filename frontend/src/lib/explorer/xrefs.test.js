import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { XREFS, xrefUrl } from './xrefs.js';
import * as registry from './registry.js';
import './places/index.js';
import { createRng } from './rng.js';
import * as kit from './kit/index.js';
import { loadLevelsForNode } from './levels/node.js';

await loadLevelsForNode();

const FORMAT = /^(UBERON|CL|GO|CHEBI|MONDO|PR):\d+$/;

describe('standard identifiers', () => {
  it('every id is well formed, has a label, and resolves to a URL', () => {
    for (const [key, list] of Object.entries(XREFS)) {
      expect(list.length, key).toBeGreaterThan(0);
      for (const [id, label] of list) {
        expect(id, key).toMatch(FORMAT);
        expect(label, key).toBeTruthy();
        expect(xrefUrl(id)).toMatch(/^http:\/\/purl\.obolibrary\.org\/obo\/[A-Z]+_\d+$/);
      }
    }
  });
  it('an id always carries the same label', () => {
    const seen = new Map();
    for (const list of Object.values(XREFS)) for (const [id, label] of list) {
      if (seen.has(id)) expect(label).toBe(seen.get(id)); else seen.set(id, label);
    }
  });
  it('every key names a real place or part (places not built yet are skipped)', () => {
    const parts = new Map();
    for (const p of registry.all()) {
      const b = p.build({ THREE, rng: createRng(p.id), kit, layer: p.layers ? 'alzheimers' : null });
      parts.set(p.id, new Set(b.parts.map(x => x.id)));
    }
    for (const key of Object.keys(XREFS)) {
      const [place, part] = key.split('/');
      if (place === 'layer' || place === 'process') continue;
      if (!parts.has(place)) { expect(place, key).toBe('membrane'); continue; }   // in progress
      if (part) expect(parts.get(place).has(part), key).toBe(true);
    }
  }, 60000);
});
