// Red blood cell shape: the biconcave disc measured by Evans & Fung (1972).
// Half-thickness z at radius r for a cell of diameter D0:
//   z(r) = D0 · √(1 − 4r²/D0²) · (a0 + a1 r²/D0² + a2 r⁴/D0⁴)
// (coefficients as commonly quoted from that paper; first version).

export const RBC = { D0: 7.82, a0: 0.0518, a1: 2.0026, a2: -4.491 }; // µm

export function rbcHalfThickness(r, { D0, a0, a1, a2 } = RBC) {
  const u = (r * r) / (D0 * D0);
  if (4 * u >= 1) return 0;
  return D0 * Math.sqrt(1 - 4 * u) * (a0 + a1 * u + a2 * u * u);
}

/** Profile points [r, z] (µm) from the rim over the top to the centre, for a lathe. */
export function rbcProfile(n = 24) {
  const R = RBC.D0 / 2;
  const top = [];
  for (let i = 0; i <= n; i++) {
    const r = R * Math.cos((i / n) * (Math.PI / 2)); // denser near the rim
    top.push([r, rbcHalfThickness(r)]);
  }
  // bottom centre → rim → top centre (a lathe profile)
  const bottom = top.slice().reverse().map(([r, z]) => [r, -z]);
  return [...bottom, ...top.slice(1)];
}
