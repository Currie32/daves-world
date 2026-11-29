// The crowd in the cytoplasm: free ribosomes, many of them strung along one messenger RNA (polysomes), and a faint grain that stands for
// the thousands of small proteins. Pure functions (no three.js, no DOM), micrometres, so a later bake can reuse them.
//
// True size: a ribosome is about 25 to 30 nm across (RIBO_R is the radius of the icosahedron the place draws, 14 nm), and ribosomes on
// one mRNA sit about 30 to 40 nm apart (centre to centre; they cannot be closer than their own width). A polysome is a curved chain of
// 4 to 12. The caller says what is free space (`free(p, r)`: is a ball of radius r around p clear of everything else) and where to
// start chains (`seed()`); this module keeps the ribosomes from overlapping each other.

export const RIBO_R = 0.014;            // µm: the ribosome the place draws (IcosahedronGeometry(0.014), 28 nm across)
export const POLY_SPACING = 0.036;      // µm between neighbouring ribosomes on one mRNA (30-40 nm)

// A hash grid of balls, to ask "does a ball of radius r at p touch any of them" in constant time.
export function ballGrid(cell = 0.06) {
  const map = new Map(), P = [], key = (i, j, k) => i * 73856093 ^ j * 19349663 ^ k * 83492791;
  const at = (x, y, z) => [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)];
  return {
    add(x, y, z, r) {
      const [i, j, k] = at(x, y, z), id = P.length; P.push(x, y, z, r);
      const h = key(i, j, k); (map.get(h) || map.set(h, []).get(h)).push(id);
    },
    // true if a ball (p, r) comes closer than `gap` to any ball in the grid, ignoring the ball with index `skip`
    hits(x, y, z, r, gap = 0, skip = -1) {
      const reach = Math.ceil((r + 0.05 + gap) / cell), [i, j, k] = at(x, y, z);
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) {
        const l = map.get(key(i + a, j + b, k + c)); if (!l) continue;
        for (const id of l) {
          if (id === skip) continue;
          const d = Math.hypot(P[id * 4] - x, P[id * 4 + 1] - y, P[id * 4 + 2] - z);
          if (d < P[id * 4 + 3] + r + gap) return true;
        }
      }
      return false;
    },
    get count() { return P.length / 4; },
  };
}

// Grow polysomes until `total` ribosomes are placed (or `tries` chain starts are used up).
//   rng      the seeded generator (range, int, chance, unit, next)
//   seed()   a start point [x, y, z] (any, the caller's zones)
//   free(p, r)  true if a ball of radius r at p is in the cytoplasm and clear of every other thing
//   single   share of ribosomes that float alone (not on an mRNA)
// Returns { p: Float32Array of x, y, z per ribosome, chains: [first index, count] per chain (a free ribosome is a chain of 1) }.
export function growPolysomes({ rng, seed, free, total, single = 0.12, chain = [4, 12], spacing = POLY_SPACING, r = RIBO_R, tries = 40000 }) {
  const grid = ballGrid(), out = [], chains = [];
  const place = (p) => { grid.add(p[0], p[1], p[2], r); out.push(p[0], p[1], p[2]); };
  const clear = (p) => free(p, r) && !grid.hits(p[0], p[1], p[2], r, 0.003);
  for (let t = 0; t < tries && out.length / 3 < total; t++) {
    const start = seed();
    if (!clear(start)) continue;
    const first = out.length / 3;
    place(start);
    if (rng.chance(single)) { chains.push([first, 1]); continue; }
    const want = rng.int(chain[0], chain[1]);
    let d = rng.unit(), cur = start, n = 1;
    // the mRNA bends gently as it goes (a persistent random walk), so a chain is a curve, not a rod
    while (n < want) {
      let moved = false;
      for (let k = 0; k < 6 && !moved; k++) {
        const u = rng.unit(), nd = [d[0] + u[0] * 0.45, d[1] + u[1] * 0.45, d[2] + u[2] * 0.45], l = Math.hypot(...nd) || 1;
        const q = [cur[0] + nd[0] / l * spacing, cur[1] + nd[1] / l * spacing, cur[2] + nd[2] / l * spacing];
        if (clear(q)) { place(q); d = [nd[0] / l, nd[1] / l, nd[2] / l]; cur = q; n++; moved = true; }
      }
      if (!moved) break;
    }
    chains.push([first, n]);
  }
  return { p: Float32Array.from(out), chains };
}

// The grain: n points of cytoplasm, drawn faint and not at true position of any molecule (the small proteins are 3 to 8 nm, far below a
// pixel at these scales). `box` is [x0, x1, y0, y1, z0, z1]; `free(p)` keeps them out of organelles and the nucleus.
export function grainPoints({ rng, n, box, free, tries = n * 6 }) {
  const out = [];
  for (let t = 0; t < tries && out.length < n * 3; t++) {
    const p = [rng.range(box[0], box[1]), rng.range(box[2], box[3]), rng.range(box[4], box[5])];
    if (free(p)) out.push(p[0], p[1], p[2]);
  }
  return Float32Array.from(out);
}

// A hash grid of line segments (filaments, tubes), to ask "is p closer than d to any of them". Segments are given as polylines (arrays of
// [x, y, z]); a segment is put into every cell it passes, so a query only looks at its own 3 x 3 x 3 cells when d <= cell.
export function segmentGrid(cell = 0.6) {
  const map = new Map(), S = [], mark = [], key = (i, j, k) => i * 73856093 ^ j * 19349663 ^ k * 83492791;
  let qid = 0;
  const cellOf = v => Math.floor(v / cell);
  return {
    addPolyline(pts, r = 0) {
      for (let q = 0; q < pts.length - 1; q++) {
        const a = pts[q], b = pts[q + 1], id = S.length / 3; S.push(a, b, r);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(L / (cell * 0.5))), seen = new Set();
        for (let s = 0; s <= n; s++) {
          const t = s / n, h = key(cellOf(a[0] + (b[0] - a[0]) * t), cellOf(a[1] + (b[1] - a[1]) * t), cellOf(a[2] + (b[2] - a[2]) * t));
          if (!seen.has(h)) { seen.add(h); (map.get(h) || map.set(h, []).get(h)).push(id); }
        }
      }
    },
    // the smallest gap between the ball (p, r) and the surface of any segment (each with its own radius), looking only at nearby cells; Infinity if none near
    gap(x, y, z, r = 0) {
      const i = cellOf(x), j = cellOf(y), k = cellOf(z); let best = Infinity; qid++;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const l = map.get(key(i + a, j + b, k + c)); if (!l) continue;
        for (const id of l) {
          if (mark[id] === qid) continue; mark[id] = qid;
          const A = S[id * 3], B = S[id * 3 + 1], bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], L2 = bx * bx + by * by + bz * bz || 1e-12;
          let t = ((x - A[0]) * bx + (y - A[1]) * by + (z - A[2]) * bz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(x - A[0] - bx * t, y - A[1] - by * t, z - A[2] - bz * t) - S[id * 3 + 2] - r;
          if (d < best) best = d;
        }
      }
      return best;
    },
  };
}
