// The AMPA receptor's protein meshes choose their detail one by one by the pixel rule (plans/complete-detail/3d-ampa-lod.md).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as kit from '../kit/index.js';
import { createRng } from '../rng.js';
import * as registry from '../registry.js';
import { detail, evaluate } from '../engine/detail.js';
import { switchDistance, ERROR_PX } from '../kit/lod.js';
import { FOV } from '../transition.js';
import './ampa.js';

const CTX = { fov: FOV, viewPx: 820 };
const place = registry.get('ampa');
const build = () => place.build({ THREE, rng: createRng(place.id), kit, layer: null });
const isLow = m => m.geometry === m.userData.altGeometries[0];

describe('ampa protein detail is chosen per mesh', () => {
  const b = build();
  b.root.updateMatrixWorld(true);
  const g = b.lodGroups[0];
  const meshes = b.lodMeshes;
  it('registers one detail group with every protein mesh as an instance', () => {
    expect(b.lodGroups.length).toBe(1);
    expect(g.count).toBe(meshes.length);
    expect(meshes.length).toBeGreaterThan(20);
    expect(detail.stats().groups.map(x => x.name)).toContain(g.name);
    for (const m of meshes) expect(isLow(m)).toBe(false);   // starts at full detail
  });
  it('no mesh within its 1 px switch distance is at low detail (200 seeded cameras inside nav.bounds, and 200 further out)', () => {
    const { min, max } = place.nav.bounds;
    let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    const T = switchDistance(g.featureSize, ERROR_PX, CTX.fov, CTX.viewPx), out = { x: 0, y: 0, z: 0 };
    for (let s = 0; s < 400; s++) {
      const k = s < 200 ? 1 : 25;   // the second half: boxes 25 times larger, so cameras reach past the switch distance
      const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      const cam = {}; ['x', 'y', 'z'].forEach((a, j) => { cam[a] = c[j] + (rnd() - 0.5) * (max[j] - min[j]) * k; });
      const r = evaluate(g, cam, CTX);
      g.apply(r.lods);
      for (let i = 0; i < g.count; i++) {
        g.position(i, out);
        const dist = Math.max(0, Math.hypot(out.x - cam.x, out.y - cam.y, out.z - cam.z) - g.radius[i]);
        if (dist < T) expect(r.lods[i]).toBe(0);
        expect(isLow(meshes[i])).toBe(r.lods[i] === 1);
      }
    }
  }, 60000);
  it('some views mix both levels (the choice is per mesh, not one for the whole receptor)', () => {
    let mixed = 0;
    for (let d = 200; d < 330; d += 1) {
      const r = evaluate(g, { x: 5, y: 3, z: d }, CTX);
      if (r.counts[0] && r.counts[1]) mixed++;
    }
    expect(mixed).toBeGreaterThan(0);
  });
  it('the detail owner drives the meshes: far away all low, near all high', () => {
    detail.view({ position: new THREE.Vector3(0, 0, 3000) }, { ...CTX, owner: b });
    expect(meshes.every(isLow)).toBe(true);
    detail.view({ position: new THREE.Vector3(0, 3, 30) }, { ...CTX, owner: b });
    expect(meshes.some(isLow)).toBe(false);
  });
  it('unregisters on dispose', () => {
    const b2 = build(); b2.dispose();
    expect(detail.stats().groups.map(x => x.name)).not.toContain(b2.lodGroups[0].name);
  });
});
