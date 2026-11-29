// Meshes of the shared mitochondrion model (kit/mitochondrion.js): the parent ("Inside a neuron") builds them at low detail, the child
// ("Inside a mitochondrion", baked) at high detail, from the same model, so they are the same object. Plain three.js geometry,
// indexed, smooth normals. `frame` (optional) turns the model's own frame into the scene's (mitoFrame): the vertices are put there.
//
//   outer    the outer membrane (a closed surface; draw it front-faced)
//   inner    the inner boundary membrane (draw it back-faced: it shows the matrix side)
//   cristae  every crista as a closed double-walled sheet (its outer face), with its junction necks and any tubular cristae
//   lumen    (high detail only) the inside face of the crista membrane: draw it back-faced in the lumen's own colour, where a cut opens it
import * as THREE from 'three';
import { surfacePoint, cristaPoint, MEMB, LUMEN, SHEET } from './mitochondrion.js';

const DETAIL = {
  low: { nu: 16, nphi: 14, outline: 14, flat: [0, 0.6], arc: 2, neck: 5, tube: 5 },
  high: { nu: 80, nphi: 72, outline: 40, allOutline: true, flat: [0, 0.25, 0.5, 0.75, 0.9], arc: 8, neck: 14, tube: 14 },
};

class Builder {
  constructor() { this.P = []; this.I = []; this.n = 0; }
  // rings: an array of rings, each an array of [x, y, z]; the rings are joined, round the ring too when closed
  grid(rings, closed = true, flip = false) {
    const base = this.n, N = rings[0].length;
    for (const r of rings) for (const p of r) this.P.push(p[0], p[1], p[2]);
    this.n += rings.length * N;
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < N; j++) {
      const j1 = closed ? (j + 1) % N : j + 1; if (!closed && j1 >= N) continue;
      const a = base + k * N + j, b = base + k * N + j1, c = base + (k + 1) * N + j, d = base + (k + 1) * N + j1;
      if (flip) this.I.push(a, b, c, b, d, c); else this.I.push(a, c, b, b, c, d);
    }
  }
  geometry(frame) {
    const g = new THREE.BufferGeometry(), P = Float32Array.from(this.P);
    if (frame) for (let i = 0; i < P.length; i += 3) { const q = frame([P[i], P[i + 1], P[i + 2]]); P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? Uint32Array.from(this.I) : Uint16Array.from(this.I), 1));
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// the outer or the inner membrane: a grid of rings along the axis (denser at the ends); outward normals (y x phi points out)
function surface(model, which, d) {
  const B = new Builder(), rings = [];
  for (let i = 0; i <= d.nu; i++) {
    const u = -Math.cos(Math.PI * i / d.nu), ring = [];
    for (let j = 0; j < d.nphi; j++) ring.push(surfacePoint(model, which, Math.max(-1, Math.min(1, u)), (j / d.nphi) * Math.PI * 2));
    rings.push(ring);
  }
  B.grid(rings);
  return B;
}

// one crista as a closed lens: `h` is the half thickness, `shrink` pulls the outline in (for the lumen)
function lens(B, cr, d, h, shrink) {
  const rings = [], c0 = [cr.ca, 0], len = cr.outline.length;
  // the outline points drawn: an even subsample, plus the points of any lobe (the crista junctions on the cut), so a junction always meets its sheet
  const pick = new Set(), no = d.allOutline ? len : Math.min(d.outline, len); for (let j = 0; j < no; j++) pick.add(Math.round(j * len / no) % len);
  for (const j of cr.keep || []) pick.add(((j % len) + len) % len);
  const sel = [...pick].sort((p, q) => p - q), N = sel.length, idx = j => sel[j];
  const dirs = [];
  for (let j = 0; j < N; j++) { const [a, b] = cr.outline[idx(j)], va = a - c0[0], vb = b - c0[1], r = Math.hypot(va, vb) || 1e-9; dirs.push({ ea: va / r, eb: vb / r, r: Math.max(r - shrink, 2 * h) }); }
  const ring = (dist, z) => dirs.map(q => cristaPoint(cr, c0[0] + q.ea * dist(q), q.eb * dist(q), z));
  for (const f of d.flat) rings.push(ring(q => f * (q.r - h), h));
  for (let i = 0; i <= d.arc; i++) { const al = Math.PI * i / d.arc; rings.push(ring(q => q.r - h + h * Math.sin(al), h * Math.cos(al))); }
  for (const f of [...d.flat].reverse()) rings.push(ring(q => f * (q.r - h), -h));
  B.grid(rings, true, false);
}

// a tube along a polyline (parallel-transported rings); `closed`: end the last end with a rounded cap
function tube(B, path, radius, sides, capEnd, capStart = false) {
  const rings = [], T = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...t) || 1;
    T.push([t[0] / l, t[1] / l, t[2] / l]);
  }
  let n0 = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  let u = unit(cross(T[0], n0));
  const ringAt = (c, t, r) => {
    u = unit(cross(t, cross(u, t)));   // keep u perpendicular to the tangent (parallel transport)
    const v = cross(t, u), out = [];
    for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r; out.push([c[0] + u[0] * ca + v[0] * sa, c[1] + u[1] * ca + v[1] * sa, c[2] + u[2] * ca + v[2] * sa]); }
    return out;
  };
  if (capStart) { const t = T[0], c = path[0]; rings.push(Array.from({ length: sides }, () => [c[0] - t[0] * radius * 0.9, c[1] - t[1] * radius * 0.9, c[2] - t[2] * radius * 0.9])); rings.push(ringAt([c[0] - t[0] * radius * 0.5, c[1] - t[1] * radius * 0.5, c[2] - t[2] * radius * 0.5], t, radius * 0.85)); }
  path.forEach((c, i) => rings.push(ringAt(c, T[i], radius)));
  if (capEnd) { const t = T.at(-1), c = path.at(-1); rings.push(ringAt([c[0] + t[0] * radius * 0.5, c[1] + t[1] * radius * 0.5, c[2] + t[2] * radius * 0.5], t, radius * 0.85)); rings.push(Array.from({ length: sides }, () => [c[0] + t[0] * radius * 0.9, c[1] + t[1] * radius * 0.9, c[2] + t[2] * radius * 0.9])); }
  B.grid(rings, true, true);   // the rings turn from u towards t x u, which makes the faces point inwards unless flipped
}

// the junction neck between a crista's rim and the inner boundary membrane (inwards from the rim a little so it is joined to the sheet)
function neck(B, j, radius, sides, back) {
  const dx = j.on[0] - j.rim[0], dy = j.on[1] - j.rim[1], dz = j.on[2] - j.rim[2], l = Math.hypot(dx, dy, dz) || 1, t = [dx / l, dy / l, dz / l];
  const a = [j.rim[0] - t[0] * back, j.rim[1] - t[1] * back, j.rim[2] - t[2] * back], b = j.on;   // the neck ends exactly on the inner boundary membrane (the shared test checks it)
  tube(B, [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], radius, sides, false);
}

// model: from mitoModel; detail: 'low' | 'high'; opts.frame: model -> scene (kit/mitochondrion.js mitoFrame)
// opts.cristae === false: no cristae (a mitochondrion that nothing opens, so nothing shows them)
// opts.split: the junction necks and tubular cristae come as their own meshes (`necks`, `lumenNecks`) instead of inside `cristae` and `lumen`
export function mitoMeshes(model, detail = 'low', opts = {}) {
  const d = DETAIL[detail], frame = opts.frame || null, out = {};
  out.outer = surface(model, 'outer', d).geometry(frame);
  out.inner = surface(model, 'inner', d).geometry(frame);
  if (opts.cristae === false) return out;
  const C = new Builder(), N = opts.split ? new Builder() : C;
  for (const cr of model.cristae) lens(C, cr, d, SHEET / 2, 0);
  for (const cr of model.cristae) for (const j of cr.junctions) neck(N, j, j.opening / 2 + MEMB, d.neck, 0.012);
  for (const t of model.tubes) tube(N, t.path, t.radius, d.tube, true, false);
  out.cristae = C.geometry(frame);
  if (opts.split) out.necks = N.geometry(frame);
  if (detail === 'high') {
    const Lm = new Builder(), LN = opts.split ? new Builder() : Lm;
    for (const cr of model.cristae) lens(Lm, cr, d, LUMEN / 2, MEMB);
    for (const cr of model.cristae) for (const j of cr.junctions) neck(LN, j, j.opening / 2, d.neck, 0.012);
    for (const t of model.tubes) tube(LN, t.path, t.opening / 2, d.tube, true, false);
    out.lumen = Lm.geometry(frame);
    // the middle of the two membranes of a crista: where the cut line is drawn, so the cut shows two thin dark lines with the pale lumen between them
    const Md = new Builder();
    for (const cr of model.cristae) lens(Md, cr, d, (LUMEN + MEMB) / 2, 0);
    out.mid = Md.geometry(frame);
    if (opts.split) out.lumenNecks = LN.geometry(frame);
  }
  return out;
}
