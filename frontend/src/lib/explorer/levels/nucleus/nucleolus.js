// The fibrillar centres of the nucleolus' cut: several small pale spheres, each in a thin dark shell of dense fibrillar component, set in the granular
// component (Boisvert et al. 2007 name the three zones). Sizes: a neuron's fibrillar centres are small, about 0.2 to 0.5 µm across (drawn without a
// verified figure), the dense shell about 30 nm thick. Our own seed, so the parent's nucleolus is untouched.
import { createRng } from '../../rng.js';
import * as N from '../../kit/nucleus.js';

export const FC = { rMin: 0.1, rMax: 0.25, shell: 0.03, onPlane: 15, other: 10 };

// cutZ: the z (µm, parent's frame) of the plane through the nucleolus' middle; returns [{ c: [x, y, z] µm, rf, rd }] (radii in µm)
export function fibrillarCentres(cutZ = N.NUCLEOLUS.c[2]) {
  const rng = createRng('nucleus-nucleolus-fc'), out = [], nc = N.NUCLEOLUS.c;
  const want = FC.onPlane + FC.other;
  for (let tries = 0; tries < 60000 && out.length < want; tries++) {
    const rf = FC.rMin + (FC.rMax - FC.rMin) * Math.pow(rng.next(), 1.5), rd = rf + FC.shell;
    let c;
    if (out.length < FC.onPlane) {
      // the cut meets it: its centre is within 0.8 of its radius of the plane
      const a = rng.range(0, 6.2832), rho = Math.sqrt(rng.next()) * N.NUCLEOLUS.r * 0.95;
      c = [nc[0] + Math.cos(a) * rho, nc[1] + Math.sin(a) * rho, cutZ + rng.range(-0.8, 0.8) * rd];
    } else {
      const u = rng.unit(), s = N.nucleolusRadius(u), f = rng.range(0.1, 0.8);
      c = [nc[0] + u[0] * s * f, nc[1] + u[1] * s * f, nc[2] + u[2] * s * f];
    }
    if (N.nucleolusDist(c) > -(rd + 0.1)) continue;
    if (out.some(o => Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]) < o.rd + rd + 0.06)) continue;
    out.push({ c, rf, rd });
  }
  return out;
}
