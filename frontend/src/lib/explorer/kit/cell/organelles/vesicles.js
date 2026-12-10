// Vesicles: budding off the Golgi, and free ones. Moved unchanged from places/neuronCell.js (k3).
export function placeVesicles(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { sd: cellSd, nucDist, BR } = cell;
  const { nrm, nearGolgi, segDist, GOLGI } = helpers;
  // -- vesicles in the Golgi region (budding off the rims and the far face) and a few free ones
  const gp = (i, th, rr, dy) => {
    const a = GOLGI.axis, u = nrm([a[1], -a[0], 0]), w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    const R = GOLGI.radii[i] * rr, h = i * GOLGI.step + dy;
    return [GOLGI.c[0] + a[0] * h + (u[0] * Math.cos(th) + w[0] * Math.sin(th)) * R, GOLGI.c[1] + a[1] * h + (u[1] * Math.cos(th) + w[1] * Math.sin(th)) * R, GOLGI.c[2] + a[2] * h + (u[2] * Math.cos(th) + w[2] * Math.sin(th)) * R];
  };
  for (let k = 0; k < SO.vesicles.golgiAttempts; k++) {
    const i = rng.int(0, 4), p = gp(i, rng.range(0, 6.28), rng.range(0.98, 1.3) * (k % 4 === 0 ? 0.6 : 1), rng.range(-0.05, 0.3) + (k % 4 === 0 ? 0.18 : 0));
    if (p[2] > -0.1 || cellSd(p[0], p[1], p[2]) > -0.35 || nucDist(p[0], p[1], p[2]) < 0.3) continue;
    L.golgiVes.push({ p, r: rng.range(...SO.vesicles.golgiRadius), kind: k % 7 === 0 ? 'coated' : 'plain' });
  }
  for (let tries = 0; tries < SO.vesicles.freeTries && L.vesicles.length < SO.vesicles.free; tries++) {
    const p = [rng.range(...spec.shape.body.x), rng.range(...spec.shape.body.y), -rng.range(0.1, 4.5)], r = rng.range(...SO.vesicles.freeRadius);
    if (cellSd(p[0], p[1], p[2]) > -0.5 || nucDist(p[0], p[1], p[2]) < 0.4 || nearGolgi(p, 0)) continue;
    if (L.mitos.some(m => { const a = [m.p[0] - m.dir[0] * m.L / 2, m.p[1] - m.dir[1] * m.L / 2, m.p[2] - m.dir[2] * m.L / 2], b = [m.p[0] + m.dir[0] * m.L / 2, m.p[1] + m.dir[1] * m.L / 2, m.p[2] + m.dir[2] * m.L / 2]; return segDist(p, a, b) < m.w / 2 + 0.1; })) continue;
    if (L.lyso.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < o.r + 0.1)) continue;
    L.vesicles.push({ p, r });
  }
}
