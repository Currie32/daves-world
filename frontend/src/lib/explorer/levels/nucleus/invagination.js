// The Alzheimer's layer's envelope folds: narrow, branching tubes of the envelope pushed into the nucleus, lined by the lamina (Frost et al. 2016 saw
// invaginations of the nuclear envelope and a disrupted lamina in a tau fly model and in post-mortem Alzheimer's brain; the paper does not give a size,
// so the width, length and number here are drawn: a lumen of 45 to 75 nm that flares to the wall, 1 to 2 µm long, about two thirds with one side branch).
// Pure geometry in the parent's frame (µm). A tube is: the cytoplasm inside (the lumen), the outer membrane, the 30 nm gap, the inner membrane, then
// the lamina on the nucleoplasm side; the level draws the inner membrane and the lamina, which are the layers you see from the nucleus.
import * as THREE from 'three';
import { createRng } from '../../rng.js';
import * as N from '../../kit/nucleus.js';

const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const FOLDS = 5;
export const MAX_Z = -0.5;                      // µm: every tube stays at least this far behind the parent's cut plane (z = 0)
let memo = null;

// the sites and the paths: [{ d, mouth, normal, paths: [{ pts: [[x, y, z], ...], r: [...] }] }]
export function invaginations() {
  if (memo) return memo;
  const rng = createRng('nucleus-invaginations'), out = [];
  for (let tries = 0; tries < 800 && out.length < FOLDS; tries++) {
    const d = nrm(rng.unit());
    if (d[2] > -0.15 || d[2] < -0.95) continue;                    // on the far half, not at the very back
    if (out.some(o => o.d[0] * d[0] + o.d[1] * d[1] + o.d[2] * d[2] > 0.82)) continue;
    const mouth = N.nucOuterPoint(d[0], d[1], d[2]);
    const normal = nrm([(mouth[0] - N.NUC.c[0]) / N.NUC.r[0] ** 2, (mouth[1] - N.NUC.c[1]) / N.NUC.r[1] ** 2, (mouth[2] - N.NUC.c[2]) / N.NUC.r[2] ** 2]);
    const lumen = rng.range(0.045, 0.075), step = 0.1;
    const walk = (start, dir0, n, r0, flare) => {
      const pts = [start.slice()], r = [r0 + (flare ? 0.075 : 0)];
      let dir = dir0.slice(), p = start.slice();
      for (let i = 1; i <= n; i++) {
        const u = rng.unit();
        dir = nrm([dir[0] + 0.32 * u[0], dir[1] + 0.32 * u[1], dir[2] + 0.32 * u[2]]);
        if (p[2] > -1.0) dir = nrm([dir[0], dir[1], dir[2] - 0.5]);             // away from the cut plane
        const nd = N.nucleolusDist(p);
        if (nd < 0.55) { const away = nrm([p[0] - N.NUCLEOLUS.c[0], p[1] - N.NUCLEOLUS.c[1], p[2] - N.NUCLEOLUS.c[2]]); dir = nrm([dir[0] + away[0] * 0.7, dir[1] + away[1] * 0.7, dir[2] + away[2] * 0.7]); }
        if (N.nucDist(p[0], p[1], p[2]) > -(N.GAP + 0.25) && i > 2) dir = nrm([dir[0] - normal[0] * 0.6, dir[1] - normal[1] * 0.6, dir[2] - normal[2] * 0.6]);
        p = [p[0] + dir[0] * step, p[1] + dir[1] * step, p[2] + dir[2] * step];
        pts.push(p.slice());
        const t = i * step, taper = i > n - 2 ? (i === n ? 0.15 : 0.6) : 1;
        r.push((r0 * (0.9 + 0.2 * rng.next()) + (flare ? 0.075 * Math.exp(-t / 0.22) : 0)) * taper);
      }
      return { pts, r };
    };
    const n = Math.round(rng.range(10, 20));
    const main = walk([mouth[0] + normal[0] * 0.02, mouth[1] + normal[1] * 0.02, mouth[2] + normal[2] * 0.02], [-normal[0], -normal[1], -normal[2]], n, lumen, true);
    const paths = [main];
    if (rng.next() < 0.7 && n > 9) {
      const k = Math.round(n * rng.range(0.35, 0.6)), a = main.pts[k], b = main.pts[k + 1];
      const t = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), w = nrm(rng.unit()), perp = nrm([w[0] - t[0] * (w[0] * t[0] + w[1] * t[1] + w[2] * t[2]), w[1] - t[1] * (w[0] * t[0] + w[1] * t[1] + w[2] * t[2]), w[2] - t[2] * (w[0] * t[0] + w[1] * t[1] + w[2] * t[2])]);
      const ang = rng.range(0.6, 1.0), dirB = nrm([t[0] * Math.cos(ang) + perp[0] * Math.sin(ang), t[1] * Math.cos(ang) + perp[1] * Math.sin(ang), t[2] * Math.cos(ang) + perp[2] * Math.sin(ang)]);
      const br = walk(a, dirB, Math.round(rng.range(4, 8)), lumen * 0.85, false); br.r[0] = main.r[k]; paths.push(br);
    }
    // keep every tube behind the plane and inside the nucleus (the walk steers away from both; the test checks)
    out.push({ d, mouth, normal, paths });
  }
  memo = out;
  return out;
}
// how close (0..1) a direction from the nucleus centre is to a fold's mouth: the lamina is most disturbed there (about 0.8 µm along the surface)
export function foldProximity(d) {
  let s = 0;
  for (const f of invaginations()) {
    const ang = Math.acos(Math.min(1, d[0] * f.d[0] + d[1] * f.d[1] + d[2] * f.d[2])) * 5.1;
    s = Math.max(s, Math.exp(-Math.pow(ang / 0.9, 2)));
  }
  return s;
}

// a tube along a polyline with a radius per point (parallel transport frames), closed at the end; `add` widens it (µm). Returns a THREE geometry.
export function tubeGeometry(pts, radii, add = 0, seg = 12) {
  const n = pts.length, pos = [], idx = [];
  const T = pts.map((p, i) => nrm(i === 0 ? [pts[1][0] - p[0], pts[1][1] - p[1], pts[1][2] - p[2]] : i === n - 1 ? [p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]] : [pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1], pts[i + 1][2] - pts[i - 1][2]]));
  let nn = Math.abs(T[0][0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i < n; i++) {
    const t = T[i], dp = nn[0] * t[0] + nn[1] * t[1] + nn[2] * t[2];
    nn = nrm([nn[0] - t[0] * dp, nn[1] - t[1] * dp, nn[2] - t[2] * dp]);
    const bb = cross(t, nn), rr = Math.max(0.002, radii[i] + add * (radii[i] > 0.003 ? 1 : 0.2));
    for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a) * rr, s = Math.sin(a) * rr; pos.push(pts[i][0] + nn[0] * c + bb[0] * s, pts[i][1] + nn[1] * c + bb[1] * s, pts[i][2] + nn[2] * c + bb[2] * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg, c = (i + 1) * seg + k, d = (i + 1) * seg + (k + 1) % seg; idx.push(a, c, b, b, c, d); }
  const tip = pos.length / 3, e = pts[n - 1], tt = T[n - 1], rt = Math.max(0.002, radii[n - 1] + add * 0.2);
  pos.push(e[0] + tt[0] * rt, e[1] + tt[1] * rt, e[2] + tt[2] * rt);
  for (let k = 0; k < seg; k++) idx.push((n - 1) * seg + k, tip, (n - 1) * seg + (k + 1) % seg);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
