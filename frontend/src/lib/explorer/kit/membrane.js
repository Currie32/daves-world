// Membranes: a lathe surface with a thin gap for the lipid bilayer and a darker rim
// where the cut-away passes through it (like a section under the microscope).
import * as THREE from 'three';
import { phys } from './materials.js';
import { mergeGeos, tubeGeometry } from './tube.js';

export const smooth = (ctrl, n = 60) =>
  new THREE.SplineCurve(ctrl.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(n).map(v => [v.x, v.y]);

// gentle organic wobble on a surface of revolution
export function wobbleGeo(g, a, f = 3, ph = 0) {
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const n = 1 + a * Math.sin(x * f + 1.3 + ph) * Math.sin(y * f * 0.8) * Math.sin(z * f + 0.7);
    P.setXYZ(i, x * n, y, z * n);
  }
  g.computeVertexNormals();
  return g;
}

// Rim tube geometry for the cut face of a profile (both sides of the axis).
export function rimGeometry(profile, rad = 0.03, inset = 0.022) {
  const parts = [];
  for (const sgn of [1, -1]) {
    const pts = profile.map(([r, y]) => new THREE.Vector3(sgn * Math.max(r - inset, 0), y, 0));
    parts.push(tubeGeometry(pts, rad, 8, false));
  }
  return mergeGeos(parts);
}

// profile: [[r, y]...] from the axis outward. Returns { outer, inner, rim } meshes.
export function lathePair(profile, o = {}) {
  const segs = o.segs ?? 96, thick = o.thick ?? 0.045;
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const ptsIn = profile.map(([r, y]) => new THREE.Vector2(Math.max(r - thick, 0.001), y));
  const phi = o.phiLength ?? Math.PI * 2, phiStart = o.phiStart ?? 0;
  const outerG = wobbleGeo(new THREE.LatheGeometry(pts, segs, phiStart, phi), o.wobble ?? 0.02, 3, o.phase ?? 0);
  const innerG = wobbleGeo(new THREE.LatheGeometry(ptsIn, segs, phiStart, phi), o.wobble ?? 0.02, 3, o.phase ?? 0);
  const outer = new THREE.Mesh(outerG, phys(o.color, { clip: true, side: THREE.DoubleSide, r: 0.5, cc: 0.35, sh: 0.3, em: o.em, ei: o.ei }));
  const inner = new THREE.Mesh(innerG, phys(o.inside, { clip: true, side: THREE.BackSide, r: 0.8, cc: 0, sh: 0 }));
  const rim = new THREE.Mesh(rimGeometry(profile, o.rimRadius ?? 0.03), phys(o.rim ?? 0xa3557f, { r: 0.5, cc: 0.3 }));
  return { outer, inner, rim };
}
