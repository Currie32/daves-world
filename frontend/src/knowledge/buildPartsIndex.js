// Builds the index of places and parts that the knowledge graph needs, from the explorer's own place files
// (each place is built once, so the part list is always what the 3D scene really contains) and from xrefs.js.
// A packaged level builds only after levels/node.js `await loadLevelsForNode()` (callers do that first).
// Used by scripts/build-parts-index.mjs (writes src/knowledge/parts-index.json) and by knowledge.test.js
// (fails if the committed file is out of date). Never edit parts-index.json by hand.
import * as THREE from 'three';
import * as registry from '../lib/explorer/registry.js';
import '../lib/explorer/places/index.js';
import { createRng } from '../lib/explorer/rng.js';
import * as kit from '../lib/explorer/kit/index.js';
import { xrefsFor } from '../lib/explorer/xrefs.js';

// { index: { places, parts }, cites: [{ where, cite }] }  (cites: every citation the place files carry, for the checker)
export function buildAll() {
  const places = [], parts = [], cites = [];
  for (const p of registry.all()) {
    places.push({ id: p.id, name: p.name, parent: p.parent || null, body: p.body || null, xrefs: xrefsFor(p.id).map(([id, label]) => [id, label]) });
    for (const c of p.sources || []) cites.push({ where: `place ${p.id}`, cite: c });
    for (const s of p.timeline?.steps || []) for (const c of s.sources || []) cites.push({ where: `step ${p.id}/${s.id}`, cite: c });
    if (typeof p.build !== 'function') throw new Error(`place ${p.id} is a level package that is not loaded: await loadLevelsForNode() (lib/explorer/levels/node.js) first`);
    const built = p.build({ THREE, rng: createRng(p.id), kit, layer: p.layers ? 'alzheimers' : null });
    for (const part of built.parts) {
      parts.push({ place: p.id, id: part.id, name: part.name, body: part.body || null, xrefs: xrefsFor(p.id, part.id).map(([id, label]) => [id, label]) });
      for (const c of part.sources || []) cites.push({ where: `part ${p.id}/${part.id}`, cite: c });
    }
  }
  return { index: { places, parts }, cites };
}

export const buildPartsIndex = () => buildAll().index;
