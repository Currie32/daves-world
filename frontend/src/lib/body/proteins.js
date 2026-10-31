// Published protein structures for the Proteins level (C-alpha traces exported
// by science/reference/proteins/export_structures.py from the RCSB PDB).

export function parseStructureSet(doc) {
  return {
    title: doc.title,
    reference: doc.reference,
    source: doc.source,
    states: doc.states.map(s => ({
      label: s.label,
      id: s.id,
      method: s.method,
      resolution: s.resolution_A,
      aligned: s.aligned,
      chains: s.chains.map(c => ({ ...c, xyz: Float32Array.from(c.xyz) })),
    })),
  };
}

const residues = c => {
  const m = new Map();
  c.res.forEach((r, i) => m.set(r, [c.xyz[3 * i], c.xyz[3 * i + 1], c.xyz[3 * i + 2]]));
  return m;
};

// Pairs of matching C-alpha positions (same chain, same residue) in two states.
function pairs(a, b, keep) {
  const out = [];
  const bc = new Map(b.chains.map(c => [c.chain, c]));
  for (const c of a.chains) {
    if (!keep(c) || !bc.has(c.chain)) continue;
    const rb = residues(bc.get(c.chain));
    for (const [r, p] of residues(c)) if (rb.has(r)) out.push([p, rb.get(r)]);
  }
  return out;
}

export function alignmentRmsd(a, b, kind) {
  const ps = pairs(a, b, c => c.kind === kind);
  const s = ps.reduce((acc, [p, q]) => acc + (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2, 0);
  return Math.sqrt(s / ps.length);
}

// Filament axis: centroid and principal direction of the actin C-alphas.
export function filamentAxis(state) {
  const pts = [];
  for (const c of state.chains) if (c.kind === 'actin') for (let i = 0; i < c.xyz.length; i += 3) pts.push([c.xyz[i], c.xyz[i + 1], c.xyz[i + 2]]);
  const centre = [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += (p[i] - centre[i]) * (p[j] - centre[j]);
  // power iteration for the dominant eigenvector
  let v = [0, 0, 1];
  for (let it = 0; it < 100; it++) {
    const w = C.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
    const n = Math.hypot(...w);
    v = w.map(x => x / n);
  }
  return { centre, direction: v };
}

// Arc length (Å) each residue of `chain` moves around the filament axis.
export function azimuthalShift(a, b, chain, axis) {
  const { centre, direction: d } = axis;
  const radial = p => {
    const v = p.map((x, k) => x - centre[k]);
    const along = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
    return v.map((x, k) => x - along * d[k]);
  };
  return pairs(a, b, c => c.chain === chain).map(([p, q]) => {
    const u = radial(p);
    const w = radial(q);
    const ru = Math.hypot(...u);
    const cos = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (ru * Math.hypot(...w));
    return ru * Math.acos(Math.min(1, Math.max(-1, cos)));
  });
}

// Display rule only: the circulation model has no calcium. Its activation
// curve (0 at rest, 1 at peak contraction) times the switch between the two
// published structures.
export const CALCIUM_DISPLAY_THRESHOLD = 0.5;
export const calciumState = activation => (activation >= CALCIUM_DISPLAY_THRESHOLD ? 'high-calcium' : 'low-calcium');
