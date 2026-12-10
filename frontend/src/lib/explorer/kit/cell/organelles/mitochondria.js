// Mitochondria: the cluster, the cell body, then the branches. Moved unchanged from places/neuronCell.js (k3).
export function placeMitochondria(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { frameAt, BR } = cell;
  const { nrm, inNear, nearStack, nearGolgi, addMito, endsOk, clash, GOLGI } = helpers;
  const C4 = SO.mitochondria.cluster.centre;
  for (let tries = 0; tries < SO.mitochondria.cluster.tries && L.mitos.length < SO.mitochondria.cluster.count; tries++) {
    const len = rng.range(...SO.mitochondria.length), w = rng.range(...SO.mitochondria.width), a = rng.range(0, Math.PI), dir = [Math.cos(a), Math.sin(a), rng.range(-0.18, 0.18)];
    const p = [C4[0] + rng.range(-1.9, 1.9), C4[1] + rng.range(-1.3, 1.3), C4[2] + rng.range(-0.7, 0.6)];
    if (L.mitos.length < 3) p[2] = rng.range(-0.1, 0.1);   // the first few lie across the cut plane, so their insides show
    if (!endsOk(p, nrm(dir), len, CL.mitoWall) || clash(p, len) || nearStack(p, 0.5)) continue;
    addMito(p, dir, w, len, rng.range(0, 6.28));
  }
  for (let tries = 0; tries < SO.mitochondria.body.tries && L.mitos.length < SO.mitochondria.body.count; tries++) {
    const len = rng.range(...SO.mitochondria.length), w = rng.range(...SO.mitochondria.width), a = rng.range(0, Math.PI), dir = [Math.cos(a), Math.sin(a), rng.range(-0.25, 0.25)];
    const p = [rng.range(...spec.shape.body.x), rng.range(...spec.shape.body.y), rng.chance(0.65) ? rng.range(-2.6, 0.2) : rng.range(-5, -2.6)];
    if (!endsOk(p, nrm(dir), len, CL.mitoWall) || clash(p, len) || nearStack(p, 0.5) || nearGolgi(p, len / 2)) continue;
    addMito(p, dir, w, len, rng.range(0, 6.28));
  }
  for (const sp of BR) {
    for (let j = 0, tries = 0; j < sp.mito && tries < 400; tries++) {
      const hi = Math.min(sp.b.len - 3, sp.sM[1]), s = rng.range(sp.sM[0], Math.max(sp.sM[0] + 1, hi)), f = frameAt(sp.b, s);
      const len = rng.range(1.0, 1.9), w = Math.min(rng.range(0.4, 0.55), 1.5 * f.r), off = rng.range(-0.25, 0.25) * f.r, dz = rng.range(-0.1, 0.1) + 0.05;
      const p = [f.p[0] + f.n[0] * off + f.w[0] * dz, f.p[1] + f.n[1] * off + f.w[1] * dz, f.p[2] + f.n[2] * off + f.w[2] * dz];
      const dir = [f.t[0], f.t[1], f.t[2] + rng.range(-0.05, 0.05)];
      if (!inNear(p) || clash(p, len)) continue;
      addMito(p, dir, w, len, rng.range(0, 6.28)); j++;
    }
  }
}
