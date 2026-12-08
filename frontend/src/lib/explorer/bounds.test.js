import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as registry from './registry.js';
import './places/index.js';
import { loadLevelsForNode } from './levels/node.js';
import * as LB from './labels.js';
import * as NAV from './nav.js';

await loadLevelsForNode();

const ASPECT = 1.6;

function normalizeBounds(p) {
  const b = p.nav && p.nav.bounds;
  if (!b) return null;
  if (b.min && b.max) {
    if (!Array.isArray(b.min) || b.min.length !== 3 || !Array.isArray(b.max) || b.max.length !== 3) return null;
    if (b.min.some(v => typeof v !== 'number' || !Number.isFinite(v)) || b.max.some(v => typeof v !== 'number' || !Number.isFinite(v))) return null;
    const min = new THREE.Vector3(...b.min);
    const max = new THREE.Vector3(...b.max);
    return {
      kind: 'box',
      min,
      max,
      center: min.clone().add(max).multiplyScalar(0.5),
      radius: min.distanceTo(max) / 2,
    };
  }
  if (typeof b.radius === 'number' && Number.isFinite(b.radius)) {
    const center = b.center || p.camera.target;
    if (!Array.isArray(center) || center.length !== 3 || center.some(v => typeof v !== 'number' || !Number.isFinite(v))) return null;
    return {
      kind: 'sphere',
      center: new THREE.Vector3(...center),
      radius: b.radius,
    };
  }
  return null;
}

function defaultRadiusOf(p, aspect = ASPECT) {
  const em = LB.effMax(p, aspect, false);
  return p.parent ? em * 1.2 : em;
}

describe('place nav.bounds', () => {
  it('covers all 16 registered places', () => {
    expect(registry.all().length).toBe(16);
  });

  for (const p of registry.all()) {
    it(`${p.id}: has valid nav.bounds containing default pose and 1.7x zoom-out`, () => {
      expect(p.nav && p.nav.bounds).toBeTruthy();
      const nb = normalizeBounds(p);
      expect(nb).not.toBeNull();
      if (nb.kind === 'box') {
        expect(nb.min.x).toBeLessThan(nb.max.x);
        expect(nb.min.y).toBeLessThan(nb.max.y);
        expect(nb.min.z).toBeLessThan(nb.max.z);
      } else {
        expect(nb.radius).toBeGreaterThan(0);
      }

      const pose = LB.defaultPose(p, ASPECT, ASPECT);
      const d0 = pose.pos.distanceTo(pose.target);
      const rZoom = 1.7 * d0;
      const defR = defaultRadiusOf(p, ASPECT);

      expect(NAV.overshoot(pose.pos, nb).length()).toBeLessThanOrEqual(1e-6);
      expect(NAV.overshoot(pose.target, nb).length()).toBeLessThanOrEqual(1e-6);

      if (nb.kind === 'sphere') {
        expect(pose.target.distanceTo(nb.center) + rZoom).toBeLessThanOrEqual(nb.radius + 1e-6);
      } else {
        const minFace = Math.min(
          pose.target.x - nb.min.x, nb.max.x - pose.target.x,
          pose.target.y - nb.min.y, nb.max.y - pose.target.y,
          pose.target.z - nb.min.z, nb.max.z - pose.target.z,
        );
        const zoomOut = pose.target.clone().add(pose.pos.clone().sub(pose.target).normalize().multiplyScalar(rZoom));
        const containsZoomOut = NAV.overshoot(zoomOut, nb).length() <= 1e-6;
        expect(minFace >= rZoom - 1e-6 || containsZoomOut).toBe(true);
      }

      // Every place stays at or below the default sphere radius (well within the 1.6x ceiling).
      expect(nb.radius).toBeLessThanOrEqual(1.6 * defR + 1e-6);
      expect(nb.radius).toBeLessThanOrEqual(defR + 1e-6);
    });
  }
});
