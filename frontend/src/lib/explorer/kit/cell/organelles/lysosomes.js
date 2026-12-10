// Lysosomes: in the cell body and along three branches. Moved unchanged from places/neuronCell.js (k3).
export function placeLysosomes(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { sd: cellSd, nucDist, frameAt, BR, trunk, obliques, prims } = cell;
  const { nearStack, nearGolgi, GOLGI } = helpers;
  // -- lysosomes: in the cell body and a few along the apical dendrite (all behind the cut plane, so they show whole)
  for (let tries = 0; tries < SO.lysosomes.body.tries && L.lyso.length < SO.lysosomes.body.count; tries++) {
    const r = rng.range(...SO.lysosomes.radius), p = [rng.range(-7, 7), rng.range(-8, 8.5), -rng.range(r + 0.15, 4)];
    if (cellSd(p[0], p[1], p[2]) > -(r + 0.5) || nucDist(p[0], p[1], p[2]) < r + 0.5 || nearStack(p, r + 0.4) || nearGolgi(p, r + 0.3)) continue;
    if (L.mitos.some(m => Math.hypot(m.p[0] - p[0], m.p[1] - p[1], m.p[2] - p[2]) < m.L / 2 + r + 0.3)) continue;
    if (L.lyso.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < 1.8)) continue;
    L.lyso.push({ p, r });
  }
  for (const [b, ss] of [[trunk, SO.lysosomes.branchAt.apical], [obliques[0], SO.lysosomes.branchAt.oblique], [prims[0], SO.lysosomes.branchAt.basal]]) for (const s of ss) {
    const f = frameAt(b, s), r = SO.lysosomes.branchRadius, o = Math.min(0.45, f.r - r - 0.15);   // behind the axis, and wholly inside a thin branch
    L.lyso.push({ p: [f.p[0] + f.w[0] * o, f.p[1] + f.w[1] * o, f.p[2] + f.w[2] * o], r });
  }
}
