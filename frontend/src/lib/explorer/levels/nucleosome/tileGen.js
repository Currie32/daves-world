// The nucleosome level's tile generator (PLAN-complete-detail.md S5 and 5.1, step 2c1): hands out the chain by tile, so that the chain can go on wherever the camera flies.
// levels/genWorker.js loads this file by glob and calls the default export for one tile of `size` units (a tile is the cube [ix, iy, iz] * size, this level's frame and units,
// 1 unit = 0.1 nm, origin at the +1 nucleosome's middle; tiles.js has the keys). Nothing is drawn differently yet: step 2c2 draws what this returns.
//
// Where the chain comes from: NOT from the chain generator (11 s or more) and not from the chromatin package (its poses are in another frame, its shades are the chromatin level's own,
// its links are cut to corners without ids). The nucleosome package carries three small tables of the whole chain (levels/nucleosome/bake.js chainTable: poses and crowding shades,
// links as corner points), about 0.4 MB packed; this file reads them (fetched once, in the worker, then kept) and cuts out the tile. The tables are the bake's own numbers, so a
// tile gives exactly what the bake gives for the same nucleosome (the package's 16-bit float quantisation aside).
//
// Returns { arrays, meta }:
//   nuc:id    Uint32 x n      the chain's nucleosome id (its instance id for the variation too)
//   nuc:rot   Float32 x 9n    pose relative to the +1 nucleosome's (as nb:rot), nuc:t Float32 x 3n (units), nuc:shade Float32 x n
//   link:rec  Uint32 x 7m     per run of a link inside the tile: link id, from + 1, to + 1 (0 = free end), index of the run's first point inside the tile, number of points inside,
//                             offset of the run's first stored point in link:pts, number stored (the inside points plus one more each side where the link goes on: the tube can
//                             run on into the next tile without a gap)
//   link:pts  Float32 x 3k    the stored points (units)
// A nucleosome belongs to the tile that holds its centre, a link point to the tile that holds the point, so nothing is in two tiles. The +1 nucleosome itself is not returned (the
// package's own scene is that nucleosome). `meta` = { tile, nucleosomes, runs, plus1 }.
//
// Time (Node, one tile of 40 nm = 400 units, tables already loaded): see "Measured (step 2c1)" in PLAN-complete-detail.md section 5.1.
import LEVELS from '../levels.json';
import { parseManifest, decodeData } from '../format.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';   // static: the tile worker is one file

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
let tables = null, source = null;

// tests (and any host without fetch) give the arrays: { get(name) -> typed array, plus1 } or a function returning it
export function setChainSource(s) { source = s; tables = null; }

async function loadTables() {
  if (tables) return tables;
  if (source) { const s = typeof source === 'function' ? await source() : source; return tables = prepare(s.get('chain:pose'), s.get('chain:link'), s.get('chain:corner'), s.plus1); }
  const entry = LEVELS.levels.nucleosome, dir = `${BASE}explorer/levels/${entry.dir}/`;
  const text = await (await fetch(new URL(dir + 'manifest.json', self.location.href))).text();
  const manifest = parseManifest(text);
  const bytes = new Uint8Array(await (await fetch(new URL(dir + manifest.data.file, self.location.href))).arrayBuffer());
  const buffers = await decodeData(manifest, bytes, { decoder: MeshoptDecoder });
  return tables = prepare(buffers[manifest.arrays['chain:pose']], buffers[manifest.arrays['chain:link']], buffers[manifest.arrays['chain:corner']], manifest.extra.chain.field.plus1);
}

// the box of every link (the corners hold its extremes: the other points lie on straight lines between them) so that a tile looks at the links that can touch it
function prepare(pose, link, corner, plus1) {
  const m = link.length / 4, box = new Float32Array(m * 6), first = new Uint32Array(m);
  for (let l = 0, c0 = 0; l < m; l++) {
    const nc = link[l * 4 + 3]; first[l] = c0; c0 += nc;
    const b = box.subarray(l * 6, l * 6 + 6);
    b.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let c = first[l]; c < first[l] + nc; c++) for (let k = 0; k < 3; k++) { const v = corner[c * 4 + 1 + k]; if (v < b[k]) b[k] = v; if (v > b[3 + k]) b[3 + k] = v; }
  }
  return { pose, link, corner, box, first, plus1, n: pose.length / 13, m };
}

// a link's points, the straight pieces put back evenly by index
function linkPoints(T, l) {
  const nPts = T.link[l * 4 + 2], c0 = T.first[l], nc = T.link[l * 4 + 3], out = new Float32Array(nPts * 3), C = T.corner;
  for (let c = 0; c < nc; c++) {
    const i0 = C[(c0 + c) * 4];
    out.set(C.subarray((c0 + c) * 4 + 1, (c0 + c) * 4 + 4), i0 * 3);
    if (c + 1 < nc) {
      const i1 = C[(c0 + c + 1) * 4];
      for (let i = i0 + 1; i < i1; i++) { const t = (i - i0) / (i1 - i0); for (let k = 0; k < 3; k++) out[i * 3 + k] = C[(c0 + c) * 4 + 1 + k] + (C[(c0 + c + 1) * 4 + 1 + k] - C[(c0 + c) * 4 + 1 + k]) * t; }
    }
  }
  return out;
}

// the pure part: one tile from the tables (used by the default export and by the tests)
export function cutTile(T, tile, size) {
  const lo = [tile[0] * size, tile[1] * size, tile[2] * size], hi = [lo[0] + size, lo[1] + size, lo[2] + size];
  const inside = (x, y, z) => x >= lo[0] && x < hi[0] && y >= lo[1] && y < hi[1] && z >= lo[2] && z < hi[2];
  const ids = [];
  for (let i = 0; i < T.n; i++) if (i !== T.plus1 && inside(T.pose[i * 13 + 9], T.pose[i * 13 + 10], T.pose[i * 13 + 11])) ids.push(i);
  const id = Uint32Array.from(ids), rot = new Float32Array(ids.length * 9), t = new Float32Array(ids.length * 3), shade = new Float32Array(ids.length);
  ids.forEach((i, k) => { rot.set(T.pose.subarray(i * 13, i * 13 + 9), k * 9); t.set(T.pose.subarray(i * 13 + 9, i * 13 + 12), k * 3); shade[k] = T.pose[i * 13 + 12]; });
  const rec = [], pts = [];
  for (let l = 0; l < T.m; l++) {
    const B = T.box.subarray(l * 6, l * 6 + 6);
    if (B[0] >= hi[0] || B[3] < lo[0] || B[1] >= hi[1] || B[4] < lo[1] || B[2] >= hi[2] || B[5] < lo[2]) continue;
    const P = linkPoints(T, l), n = P.length / 3;
    let i = 0;
    while (i < n) {
      if (!inside(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) { i++; continue; }
      let j = i;
      while (j < n && inside(P[j * 3], P[j * 3 + 1], P[j * 3 + 2])) j++;
      const a = i > 0 ? i - 1 : i, e = j < n ? j + 1 : j;
      rec.push(l, T.link[l * 4], T.link[l * 4 + 1], i, j - i, pts.length / 3, e - a);
      for (let q = a; q < e; q++) pts.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]);
      i = j;
    }
  }
  return { arrays: { 'nuc:id': id, 'nuc:rot': rot, 'nuc:t': t, 'nuc:shade': shade, 'link:rec': Uint32Array.from(rec), 'link:pts': Float32Array.from(pts) }, meta: { tile, nucleosomes: ids.length, runs: rec.length / 7, plus1: T.plus1 } };
}

export default async function generate({ tile, size }) {
  return cutTile(await loadTables(), tile, size);
}
