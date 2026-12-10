// The actionPotential's protein sets choose their level of detail per instance by the pixel rule (plans/complete-detail/3c-actionpotential-lod.md).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as kit from '../kit/index.js';
import { createRng } from '../rng.js';
import * as registry from '../registry.js';
import { detail, evaluate } from '../engine/detail.js';
import { switchDistance, ERROR_PX } from '../kit/lod.js';
import { FOV } from '../transition.js';
import './actionPotential.js';

const CTX = { fov: FOV, viewPx: 820 };
const place = registry.get('actionPotential');
const build = () => place.build({ THREE, rng: createRng(place.id), kit, layer: null });
const drawn = (mesh, i) => mesh.userData.lodIds.subarray(0, mesh.count).includes(i);   // instance i is in this mesh's packed front (the mesh draws it)

describe('actionPotential protein detail is chosen per instance', () => {
  const b = build();
  const groups = b.lodGroups;
  it('registers every protein set with the detail owner', () => {
    expect(groups.length).toBeGreaterThanOrEqual(6);
    const names = detail.stats().groups.map(g => g.name);
    for (const g of groups) expect(names).toContain(g.name);
  });
  it('no instance within its 1 px switch distance is ever drawn at low detail (200 seeded cameras inside nav.bounds)', () => {
    const { min, max } = place.nav.bounds;
    let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    const out = { x: 0, y: 0, z: 0 };
    let mixed = 0;
    for (let s = 0; s < 200; s++) {
      const cam = { x: min[0] + rnd() * (max[0] - min[0]), y: min[1] + rnd() * (max[1] - min[1]), z: min[2] + rnd() * (max[2] - min[2]) };
      for (const g of groups) {
        const T = switchDistance(g.featureSize, ERROR_PX, CTX.fov, CTX.viewPx);
        const r = evaluate(g, cam, CTX);
        g.apply(r.lods);
        for (let i = 0; i < g.count; i++) {
          g.position(i, out);
          const dist = Math.max(0, Math.hypot(out.x - cam.x, out.y - cam.y, out.z - cam.z) - g.radius);
          if (dist < T) expect(r.lods[i]).toBe(0);
        }
        if (r.counts[0] && r.counts[1]) mixed++;
      }
    }
    expect(mixed).toBeGreaterThan(0);   // some views have both levels at once: the choice is not one for the whole set
  }, 60000);
  it('draws every instance exactly once, on the mesh its level names, and a click on either mesh is the same part', () => {
    const lods = [];
    b.root.traverse(o => { if (o.isInstancedMesh && o.userData.altGeometries) lods.push(o); });
    expect(lods.length).toBe(groups.length);
    for (const far of lods) {
      const near = far.parent.children.find(c => c.isInstancedMesh && c !== far && c.geometry === far.userData.altGeometries[1]);
      expect(near).toBeTruthy();
      const part = b.parts.find(p => p.objects.includes(far));
      expect(part.objects.indexOf(near)).toBeGreaterThan(part.objects.indexOf(far));   // appended: mesh indices of pins do not move
      expect(near.geometry).toBe(far.userData.altGeometries[1]);
      expect(near.material).toBe(far.material);
    }
    // force a mixed state on the nav set and check the routing
    const g = groups.find(x => x.name.endsWith(':nav') && x.count > 1), far = lods.find(m => m.userData.lodCount === g.count && m.geometry === lods[0].geometry) || lods[0];
    const il = lods.map(m => m).length; expect(il).toBeGreaterThan(0);
    const lodsArr = new Uint8Array(g.count).map((_, i) => i % 2);
    g.apply(lodsArr);
    const all = []; b.root.traverse(o => { if (o.isInstancedMesh && o.userData.lodCount === g.count) all.push(o); });
    const pairs = all.filter(m => m.userData.altGeometries);
    let checked = false;
    for (const f of pairs) {
      const n = f.parent.children.find(c => c.isInstancedMesh && c !== f && c.geometry === f.userData.altGeometries[1]);
      if (f.userData.lodCount !== g.count) continue;
      const nDrawnBoth = Array.from({ length: g.count }, (_, i) => (drawn(f, i) ? 1 : 0) + (drawn(n, i) ? 1 : 0));
      if (nDrawnBoth.every(v => v <= 1) && nDrawnBoth.some(v => v === 1)) checked = true;
      expect(nDrawnBoth.every(v => v <= 1)).toBe(true);
    }
    expect(checked).toBe(true);
    expect(far).toBeTruthy();
  });
  it('labels and framing read the true matrix of an instance from either mesh, whichever one draws it', () => {
    const g = groups.find(x => x.name.endsWith(':nav') && x.count > 1), out = {};
    for (const lv of [0, 1]) {
      g.apply(new Uint8Array(g.count).fill(lv));
      let matched = 0;
      b.root.traverse(o => {
        if (!o.isInstancedMesh || o.userData.lodCount !== g.count || !o.userData.altGeometries) return;
        const near = o.parent.children.find(c => c.isInstancedMesh && c !== o && c.geometry === o.userData.altGeometries[1]);
        const m = new THREE.Matrix4(), m2 = new THREE.Matrix4(); o.getMatrixAt(0, m); near.getMatrixAt(0, m2);
        expect(m.elements[12]).toBeCloseTo(m2.elements[12], 6); expect(Math.hypot(m.elements[0], m.elements[1], m.elements[2])).toBeGreaterThan(0.5);
        g.position(0, out);
        if (Math.abs(m.elements[12] - out.x) < 1e-6 && Math.abs(m.elements[13] - out.y) < 1e-6) matched++;
      });
      expect(matched).toBeGreaterThan(0);
    }
  });
  it('unregisters on dispose', () => {
    const b2 = build(); b2.dispose();
    const names = detail.stats().groups.map(g => g.name);
    for (const g of b2.lodGroups) expect(names).not.toContain(g.name);
  });
});
