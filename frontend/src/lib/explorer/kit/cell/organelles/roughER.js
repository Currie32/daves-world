// Rough ER stacks (Nissl substance) around the nucleus: moved unchanged from places/neuronCell.js (k3).
import { NUC } from '../../nucleus.js';
export function placeRoughER(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { sd: cellSd, nucDist, nucPoint, BR } = cell;
  const { nrm, GOLGI } = helpers;
  // -- rough ER stacks (Nissl substance) around the nucleus
  const nC = NUC.c;
  for (let tries = 0; tries < SO.roughER.tries && L.stacks.length < SO.roughER.stacks; tries++) {
    const th = rng.range(-Math.PI, Math.PI), dir = [Math.cos(th), Math.sin(th), 0];
    const nSh = rng.int(...SO.roughER.sheets), gap = SO.roughER.gap;
    const pt = nucPoint(dir[0], dir[1], 0), sR = Math.hypot(pt[0] - nC[0], pt[1] - nC[1]);
    const off = sR + 0.55 + (nSh - 1) * gap / 2, zc = -rng.range(0.1, 2.4);
    const c = [nC[0] + dir[0] * off, nC[1] + dir[1] * off, zc];
    let R = rng.range(...SO.roughER.radius), ok = false;
    const tan = [-dir[1], dir[0], 0];
    for (let k = 0; k < 4 && !ok; k++, R *= 0.88) {
      const pts = [c, [c[0] + tan[0] * R, c[1] + tan[1] * R, c[2]], [c[0] - tan[0] * R, c[1] - tan[1] * R, c[2]], [c[0], c[1], c[2] + R * 0.8], [c[0], c[1], c[2] - R]];
      ok = pts.every(q => cellSd(q[0], q[1], q[2]) < -CL.stackWall && nucDist(q[0], q[1], q[2]) > CL.stackNucleus);
    }
    if (!ok || L.stacks.some(s => Math.hypot(s.c[0] - c[0], s.c[1] - c[1], s.c[2] - c[2]) < CL.stackApart)) continue;
    if (Math.hypot(c[0] - GOLGI.c[0], c[1] - GOLGI.c[1]) < CL.stackGolgi) continue;
    let n = nrm([dir[0], dir[1], 0]);
    if (rng.chance(0.3)) n = nrm([dir[0], dir[1], rng.range(-1, 1) * 0.8]);   // a few sheets lean out of the plane
    const rot = rng.range(-0.3, 0.3); n = [n[0] * Math.cos(rot) - n[1] * Math.sin(rot), n[0] * Math.sin(rot) + n[1] * Math.cos(rot), n[2]];
    L.stacks.push({ c, n: nrm(n), nSh, gap, R, sheets: Array.from({ length: nSh }, () => ({ asp: rng.range(0.72, 1), roll: rng.range(0, 6.28), ph: rng.range(0, 6.28), k: rng.range(0.9, 1.08) })) });
  }
}
