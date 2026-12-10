// Small geometry helpers the cell layout's organelle modules share. Moved unchanged from places/neuronCell.js (k3). The ones that need the
// layout so far close over L, so they are made per call by `layoutHelpers` (no module-level state).
export const SP = 0.5;                                  // spacing of the points along filaments and ER tubes (µm)
export const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function segDist(p, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], L2 = bx * bx + by * by + bz * bz || 1e-9;
  let t = ((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / L2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - bx * t, p[1] - a[1] - by * t, p[2] - a[2] - bz * t);
}
// is the ball (q, m) in the volume of the Golgi and its budding vesicles? (a flat cylinder along the stack axis)
export const nearGolgiVolOf = (GOLGI) => (q, m) => {
  const d = [q[0] - GOLGI.c[0], q[1] - GOLGI.c[1], q[2] - GOLGI.c[2]], h = d[0] * GOLGI.axis[0] + d[1] * GOLGI.axis[1] + d[2] * GOLGI.axis[2];
  return Math.hypot(d[0] - GOLGI.axis[0] * h, d[1] - GOLGI.axis[1] * h, d[2] - GOLGI.axis[2] * h) < 1.9 + m && h > -0.4 - m && h < 1.05 + m;
};
export function layoutHelpers(L, spec, cell) {
  const SO = spec.organelles, CL = spec.clearances, NEAR = spec.shape.near, GOLGI = SO.golgi;
  const { sd: cellSd, nucDist } = cell;
  const inNear = p => Math.abs(p[0]) < NEAR.x && Math.abs(p[1]) < NEAR.y && Math.abs(p[2]) < NEAR.z;
  const nearStack = (p, r) => L.stacks.some(s => Math.hypot(s.c[0] - p[0], s.c[1] - p[1], s.c[2] - p[2]) < s.R + r);
  const nearGolgi = (p, r) => Math.hypot(GOLGI.c[0] - p[0], GOLGI.c[1] - p[1], GOLGI.c[2] - p[2]) < 1.5 + r;
  const addMito = (p, dir, w, len, roll) => L.mitos.push({ p, dir: nrm(dir), w, L: len, roll });
  const endsOk = (p, dir, len, m) => [-1, 0, 1].every(s => { const q = [p[0] + dir[0] * len / 2 * s, p[1] + dir[1] * len / 2 * s, p[2] + dir[2] * len / 2 * s]; return cellSd(q[0], q[1], q[2]) < -m && nucDist(q[0], q[1], q[2]) > CL.mitoNucleus; });
  const clash = (p, len) => L.mitos.some(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) < (o.L + len) / 2 * 0.72 + 0.4);
  return { nrm, inNear, nearStack, nearGolgi, addMito, endsOk, clash, segDist, GOLGI, nearGolgiVol: nearGolgiVolOf(GOLGI) };
}
