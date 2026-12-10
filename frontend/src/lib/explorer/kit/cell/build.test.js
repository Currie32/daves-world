import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import * as kit from '../index.js';
import { createRng } from '../../rng.js';
import * as registry from '../../registry.js';
import '../../places/neuronCell.js';

// buildCell (reached through the place's build, which hands it the colours, cut lines and label data) keeps no module-level state:
// two builds in a row give the same meshes (names, counts, hashes of positions, instance matrices and colours) and the same parts.
const sha = a => createHash('sha256').update(Array.from(a, x => Math.round(x * 1e6) / 1e6).join(',')).digest('hex').slice(0, 16);
function rows() {
  const place = registry.get('neuronCell');
  const b = place.build({ THREE, rng: createRng(place.id), kit, layer: null });
  const ms = [];
  b.root.traverse(o => { if (o.isMesh || o.isPoints) ms.push(o); });
  return {
    meshes: ms.map(o => ({
      name: o.name, instances: o.isInstancedMesh ? o.count : 0, vertices: o.geometry.attributes.position.count, pos: sha(o.geometry.attributes.position.array),
      mat: o.isInstancedMesh ? sha(o.instanceMatrix.array.slice(0, o.count * 16)) : null, ic: o.instanceColor ? sha(o.instanceColor.array) : null,
      color: o.material.color ? o.material.color.getHex() : null,
    })),
    parts: b.parts.map(p => [p.id, p.name, p.text, p.objects.length]),
  };
}

describe('buildCell', () => {
  it('twice gives equal mesh rows and parts (no module-level state)', () => {
    const a = rows(), b = rows();
    expect(a.meshes.length).toBe(55);
    expect(b).toEqual(a);
  }, 120000);
});
