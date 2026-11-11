// Direction cues for flows that must read in a still frame: a comet tail behind a moving particle
// (wide at the particle, tapering to a point behind it), so the tail says where it came from. One instanced mesh; the caller sets each arrow every frame.
import * as THREE from 'three';
import { std } from './materials.js';
import { InstSet } from './instances.js';

export class FlowArrows {
  // length: arrow length at scale 1 (scene units); colour/emissive in hex
  constructor(count, { color = 0xffffff, em = color, length = 0.24, radius = 0.032, op = 0.7, bounds = 14 } = {}) {
    const g = new THREE.ConeGeometry(radius, length, 6); g.translate(0, length / 2, 0);   // wide end at the origin, point along +y
    this.length = length;
    this.set_ = new InstSet(g, std(color, { op, em, ei: 0.9, r: 0.5 }), count, bounds);
    this.mesh = this.set_.mesh;
  }
  // a tail for a particle at (x, y, z) moving along (dx, dy, dz); s = size (0 hides it)
  set(i, x, y, z, dx, dy, dz, s) {
    if (s <= 0.01) { this.set_.hide(i); return; }
    this.set_.setDir(i, x, y, z, -dx, -dy, -dz, s, s, s);
  }
  hide(i) { this.set_.hide(i); }
  flush() { this.set_.flush(); }
}
