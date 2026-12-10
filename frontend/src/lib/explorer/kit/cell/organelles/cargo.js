// Cargo vesicles carried along some microtubules. Moved unchanged from places/neuronCell.js (k3).
import { SP } from '../geom.js';
export function placeCargo(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { BR } = cell;
  const { GOLGI } = helpers;
  // cargo: vesicles carried along some of the microtubules (position at time t: start + amplitude * sin)
  const long = L.mts.map((m, i) => [m, i]).filter(([m]) => m.branch !== 'soma' && m.pts.length > 40 && m.c > -0.4);   // cargo rides microtubules on the near side of the branch, so other filaments do not hide it
  const apicalLong = long.filter(([q]) => q.branch === 'apical');
  for (let k = 0; k < SO.cargo.count && long.length; k++) {
    const [m, i] = k < SO.cargo.onApical && apicalLong.length ? apicalLong[rng.int(0, apicalLong.length - 1)] : long[rng.int(0, long.length - 1)];
    const len = (m.pts.length - 1) * SP;
    L.cargo.push({ mt: i, s0: rng.range(4, Math.max(5, len - 5)), amp: rng.range(2.5, 4.5), cycles: rng.pick([1, 1, 2]), ph: rng.range(0, 6.28), psi: rng.range(0, 1.2), side: rng.chance(0.5) ? 1 : -1, r: rng.range(0.032, 0.048) });
  }
}
