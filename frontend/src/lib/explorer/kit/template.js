// kit/template.js: many copies of one molecule or complex (pure maths, no three.js; units are the caller's, nm for molecules).
//
//   const t = makeTemplate({ id: 'nucleosome', parts, tails: 8, marks: 4 });   // parts: [{ p: [x, y, z], r, color: [r, g, b] }] in the template's own frame
//   variation(t.id, instanceId)         // what differs per copy, a pure function of the two ids: { seed, tailSeed, mark, phase }
//   copyPose(pose12, seed)              // the pose with a small bounded rigid wobble (rotation up to WOBBLE_ROT, shift up to WOBBLE_SHIFT)
//   crowding(poses, opts)               // per copy shade in [SHADE_MIN, 1] from the 8 nearest copies (a cheap stand-in for AO between copies)
//   buildInstances(t, copies)           // typed arrays ready for instancing (and for the impostors of kit/impostor.js)
//
// A pose is 12 floats, the same layout as the chromatin level's `nuc:pose`: a 3 x 3 rotation, row by row (9), then the shift (3).
// A part at p sits at R p + t. Variation depends only on (templateId, instanceId): a copy looks the same on every visit, and in the
// label and pin rigs. The template's parts are shared by every copy; only the pose and the small values below differ.

import { hashSeed, mulberry32 } from '../rng.js';

export const WOBBLE_ROT = 0.07;      // rad (4 degrees): the most a copy is turned from its pose
export const WOBBLE_SHIFT = 0.15;    // nm: the most a copy is moved from its pose, per axis
export const SHADE_MIN = 0.78;       // the darkest crowding shade (a copy hemmed in on every side)
export const NEIGHBOURS = 8;         // copies that set the crowding shade

// ---------- templates ----------
// parts: atoms, beads or blob centres in the template's own frame. tails: how many flexible tails get a phase (nucleosome: 8). marks: how many
// sites could carry a mark (nucleosome: 4); a copy carries one of them.
export function makeTemplate({ id, parts, tails = 0, marks = 1 }) {
  if (!id) throw new Error('template needs an id');
  const n = parts.length, positions = new Float32Array(n * 3), radii = new Float32Array(n), colors = new Float32Array(n * 3);
  let cx = 0, cy = 0, cz = 0;
  parts.forEach((q, i) => {
    positions.set(q.p, i * 3); radii[i] = q.r ?? 0; colors.set(q.color ?? [1, 1, 1], i * 3);
    cx += q.p[0]; cy += q.p[1]; cz += q.p[2];
  });
  const centre = n ? [cx / n, cy / n, cz / n] : [0, 0, 0];
  let radius = 0;
  for (let i = 0; i < n; i++) radius = Math.max(radius, Math.hypot(positions[i * 3] - centre[0], positions[i * 3 + 1] - centre[1], positions[i * 3 + 2] - centre[2]) + radii[i]);
  return { id, count: n, positions, radii, colors, centre, radius, tails, marks };
}

// ---------- poses ----------
export const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
export const applyPose = (pose, p) => [
  pose[0] * p[0] + pose[1] * p[1] + pose[2] * p[2] + pose[9],
  pose[3] * p[0] + pose[4] * p[1] + pose[5] * p[2] + pose[10],
  pose[6] * p[0] + pose[7] * p[1] + pose[8] * p[2] + pose[11]];

// rotation matrix (row-major 9) for an angle about a unit axis (Rodrigues)
function axisAngle(ax, ay, az, a) {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + ax * ax * k, ax * ay * k - az * s, ax * az * k + ay * s,
    ay * ax * k + az * s, c + ay * ay * k, ay * az * k - ax * s,
    az * ax * k - ay * s, az * ay * k + ax * s, c + az * az * k];
}

// ---------- per-copy variation ----------
const seedOf = (templateId, instanceId) => hashSeed(`${templateId}#${instanceId}`);

// What differs between copies, from (templateId, instanceId) alone:
//   seed       32-bit seed of the copy (feeds copyPose and tailPhases)
//   tailSeed   32-bit seed of the tail shapes
//   mark       which marked residue carries the mark (0 to marks - 1)
//   phase      breathing phase in [0, 2 pi)
export function variation(templateId, instanceId, marks = 1) {
  const seed = seedOf(templateId, instanceId), r = mulberry32(seed);
  const tailSeed = (r() * 4294967296) >>> 0, mark = Math.min(marks - 1, Math.floor(r() * marks)), phase = r() * Math.PI * 2;
  return { seed, tailSeed, mark, phase };
}

// one phase in [0, 2 pi) per tail of a copy, from its tail seed (the tails of a copy differ from one another and from other copies')
export function tailPhases(tailSeed, n) {
  const r = mulberry32(tailSeed ^ 0x5bd1e995), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r() * Math.PI * 2;
  return out;
}

// The pose of a copy: the given pose, turned by at most WOBBLE_ROT about a random axis through the template origin and moved by at most
// WOBBLE_SHIFT along each axis. Pure in (pose, seed).
export function copyPose(pose12, seed) {
  const r = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  let x = r() * 2 - 1, y = r() * 2 - 1, z = r() * 2 - 1;
  const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
  const W = axisAngle(x, y, z, r() * WOBBLE_ROT), out = new Float32Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = pose12[i * 3] * W[j] + pose12[i * 3 + 1] * W[3 + j] + pose12[i * 3 + 2] * W[6 + j];   // R W
  out[9] = pose12[9] + (r() * 2 - 1) * WOBBLE_SHIFT; out[10] = pose12[10] + (r() * 2 - 1) * WOBBLE_SHIFT; out[11] = pose12[11] + (r() * 2 - 1) * WOBBLE_SHIFT;
  return out;
}

// ---------- crowding ----------
// Shade per copy in [SHADE_MIN, 1]: 1 for a copy with room, darker the closer its NEIGHBOURS nearest copies are. `spacing` is the
// distance of an uncrowded neighbour (default: 2.5 template radii: copies touching with a small gap); the shade falls linearly as the
// mean distance to the neighbours drops from spacing to 0.5 spacing. Fewer than 8 other copies: the ones there are, and a lone copy is 1.
export function crowding(poses, { spacing = 10, neighbours = NEIGHBOURS } = {}) {
  const n = poses.length / 12, out = new Float32Array(n).fill(1);
  if (n < 2) return out;
  // a hash grid with cells of one spacing; each copy looks in growing shells until its k nearest are certain
  const cell = spacing, cells = new Map(), key = (i, j, k) => `${i},${j},${k}`;
  const at = i => [poses[i * 12 + 9], poses[i * 12 + 10], poses[i * 12 + 11]];
  for (let c = 0; c < n; c++) {
    const p = at(c), kk = key(Math.floor(p[0] / cell), Math.floor(p[1] / cell), Math.floor(p[2] / cell));
    (cells.get(kk) || cells.set(kk, []).get(kk)).push(c);
  }
  const k = Math.min(neighbours, n - 1);
  for (let c = 0; c < n; c++) {
    const p = at(c), ci = Math.floor(p[0] / cell), cj = Math.floor(p[1] / cell), ck = Math.floor(p[2] / cell), found = [];
    for (let s = 0; s < 400; s++) {
      for (let i = ci - s; i <= ci + s; i++) for (let j = cj - s; j <= cj + s; j++) for (let l = ck - s; l <= ck + s; l++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(l - ck)) !== s) continue;
        for (const o of cells.get(key(i, j, l)) || []) if (o !== c) { const q = at(o); found.push(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); }
      }
      found.sort((a, b) => a - b);
      if (found.length >= k && found[k - 1] <= s * cell) break;   // every unseen copy is farther than s cells
    }
    let m = 0; for (let i = 0; i < k; i++) m += found[i]; m /= k;
    const crowd = Math.min(1, Math.max(0, (spacing - m) / (0.5 * spacing)));
    out[c] = 1 - (1 - SHADE_MIN) * crowd;
  }
  return out;
}

// ---------- instances ----------
// copies: [{ id, pose }] (pose of 12 numbers). Options: wobble (default true), spacing (crowding), shade (default true).
// Returns, for n copies and A template parts:
//   poses      Float32Array(n * 12)  the copies' poses after wobble
//   positions  Float32Array(n * A * 3)  every part of every copy in place (copy-major: the instance id of part a of copy c is c * A + a)
//   colors     Float32Array(n * A * 3)  the part colours with the copy's shade applied
//   shade      Float32Array(n)   crowding shade per copy
//   tailSeed   Uint32Array(n), mark Uint8Array(n), phase Float32Array(n), seed Uint32Array(n)   per-copy variation
export function buildInstances(template, copies, { wobble = true, shade: useShade = true, spacing } = {}) {
  const n = copies.length, A = template.count;
  const poses = new Float32Array(n * 12), tailSeed = new Uint32Array(n), mark = new Uint8Array(n), phase = new Float32Array(n), seed = new Uint32Array(n);
  copies.forEach((c, i) => {
    const v = variation(template.id, c.id, template.marks);
    seed[i] = v.seed; tailSeed[i] = v.tailSeed; mark[i] = v.mark; phase[i] = v.phase;
    poses.set(wobble ? copyPose(c.pose, v.seed) : c.pose, i * 12);
  });
  const shade = useShade ? crowding(poses, { spacing: spacing ?? template.radius * 2.5 }) : new Float32Array(n).fill(1);
  const positions = new Float32Array(n * A * 3), colors = new Float32Array(n * A * 3), P = template.positions, C = template.colors;
  for (let c = 0; c < n; c++) {
    const o = c * 12, R = poses, s = shade[c];
    for (let a = 0; a < A; a++) {
      const x = P[a * 3], y = P[a * 3 + 1], z = P[a * 3 + 2], d = (c * A + a) * 3;
      positions[d] = R[o] * x + R[o + 1] * y + R[o + 2] * z + R[o + 9];
      positions[d + 1] = R[o + 3] * x + R[o + 4] * y + R[o + 5] * z + R[o + 10];
      positions[d + 2] = R[o + 6] * x + R[o + 7] * y + R[o + 8] * z + R[o + 11];
      colors[d] = C[a * 3] * s; colors[d + 1] = C[a * 3 + 1] * s; colors[d + 2] = C[a * 3 + 2] * s;
    }
  }
  return { count: n, parts: A, poses, positions, colors, shade, tailSeed, mark, phase, seed };
}
