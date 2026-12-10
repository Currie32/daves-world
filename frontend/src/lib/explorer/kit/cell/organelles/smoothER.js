// Smooth ER: walks through the cell body and long tubes down every branch. Moved unchanged from places/neuronCell.js (k3).
export function placeSmoothER(L, rng, spec, cell, helpers) {
  const SO = spec.organelles, CL = spec.clearances;
  const { sd: cellSd, nucDist, frameAt, BR } = cell;
  const { nrm, inNear, nearGolgi, GOLGI } = helpers;
  // -- smooth ER: branching tubules through the cell body, and long ones running down every branch
  const free = (q) => cellSd(q[0], q[1], q[2]) < -0.4 && nucDist(q[0], q[1], q[2]) > 0.25 && !nearGolgi(q, -0.5) && q[2] < 0.1 &&
    !L.stacks.some(s => Math.hypot(s.c[0] - q[0], s.c[1] - q[1], s.c[2] - q[2]) < s.R * 0.7);
  const walk = (start, dir, steps, step = 0.4) => {
    const pts = [start]; let d = nrm(dir), p = start;
    for (let s = 0; s < steps; s++) {
      let moved = false;
      for (let t = 0; t < 8 && !moved; t++) {
        const u = rng.unit(), nd = nrm([d[0] * 1.5 + u[0] * 0.8, d[1] * 1.5 + u[1] * 0.8, d[2] * 1.5 + u[2] * 0.5]);
        const q = [p[0] + nd[0] * step, p[1] + nd[1] * step, p[2] + nd[2] * step];
        if (free(q)) { p = q; d = nd; pts.push(q); moved = true; }
      }
      if (!moved) break;
    }
    return pts;
  };
  for (let tries = 0; tries < SO.smoothER.tries && L.ser.length < SO.smoothER.walks; tries++) {
    const st = L.stacks[rng.int(0, L.stacks.length - 1)];
    const q = [st.c[0] + rng.range(-1, 1) * st.R, st.c[1] + rng.range(-1, 1) * st.R, st.c[2] + rng.range(-0.5, 0.5)];
    if (!free([q[0], q[1], q[2]])) continue;
    const p = walk(q, rng.unit(), rng.int(...SO.smoothER.steps)); if (p.length > 5) L.ser.push(p);
  }
  for (const sp of BR) for (let k = 0; k < sp.ser; k++) {
    const pts = [], a0 = rng.range(-0.55, 0.55), c0 = rng.range(0.1, 0.6), s0 = rng.range(0, 3), s1 = sp.b.len - rng.range(0, 5);
    for (let s = s0; s <= s1; s += 1) {
      const f = frameAt(sp.b, s), w = Math.sin(s * 0.22 + k * 2) * 0.1, r = f.r;
      const q = [f.p[0] + f.n[0] * (a0 + w) * r + f.w[0] * c0 * r, f.p[1] + f.n[1] * (a0 + w) * r + f.w[1] * c0 * r, f.p[2] + f.n[2] * (a0 + w) * r + f.w[2] * c0 * r];
      if (!inNear(q)) break;
      pts.push(q);
    }
    if (pts.length > 3 && pts.every(q => q[2] < 0.1)) L.ser.push(pts);
  }
}
