// Cargo vesicles on kinesin motors, riding the microtubules; returns the function that places them at time t. Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import * as THREE from 'three';
import { InstSet } from '../../instances.js';
export function buildCargo(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { mat, COL, BIG, cargoPose } = ctx;
  const { put } = out.u;
  // cargo: a vesicle (80 nm) on a kinesin (stalk and two feet), riding a microtubule
  const motorG = (() => {
    const stalk = new THREE.CylinderGeometry(0.0045, 0.0045, 0.06, 5); stalk.translate(0, 0.03, 0);
    const feet = [-1, 1].map(s => { const f = new THREE.SphereGeometry(0.008, 6, 4); f.translate(s * 0.007, -0.002, 0); return f; });
    const a = [stalk, ...feet].map(x => { const y = x.toNonIndexed(); y.deleteAttribute('uv'); return y; });
    return a.reduce((acc, x) => (acc ? mergeGeo(acc, x) : x), null);
  })();
  function mergeGeo(a, b) {
    const pa = a.attributes.position.array, pb = b.attributes.position.array, na = a.attributes.normal.array, nb = b.attributes.normal.array;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([...pa, ...pb]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from([...na, ...nb]), 3));
    return g;
  }
  const cargoSet = new InstSet(new THREE.IcosahedronGeometry(1, 1), mat(COL.cargo, { r: 0.45 }), layout.cargo.length, BIG);
  const motorSet = new InstSet(motorG, mat(COL.motor, { r: 0.5 }), layout.cargo.length, BIG);
  within.add(cargoSet.mesh, motorSet.mesh);
  function placeCargo(t) {
    layout.cargo.forEach((c, i) => {
      const { at, up } = cargoPose(i, t), r0 = 0.0125;
      put(motorSet, i, [at[0] + up[0] * r0, at[1] + up[1] * r0, at[2] + up[2] * r0], up, 0, 1, 1, 1);
      const d = r0 + 0.06 + c.r;
      cargoSet.set(i, at[0] + up[0] * d, at[1] + up[1] * d, at[2] + up[2] * d, c.r);
    });
    cargoSet.flush(); motorSet.flush();
  }
  placeCargo(0);
  mk('cargo', 'Cargo vesicle on a motor', [cargoSet.mesh, motorSet.mesh], { anchorMinScale: 0 });
  return { placeCargo };
}
