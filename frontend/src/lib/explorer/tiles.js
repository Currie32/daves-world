// Tiles round the camera (pure, no three.js): which cubes of a level must be built for the camera to look at full detail where it is and where it
// is going. PLAN-complete-detail.md S5. A tile is a cube of `size` level units; its key is "ix,iy,iz" (integer grid, tile ix covers
// [ix * size, (ix + 1) * size)). The levels' own generators (levels/<id>/tileGen.js, run by levels/genWorker.js) decide what is in a tile.

export const keyOf = (ix, iy, iz) => `${ix},${iy},${iz}`;
export function parseKey(key) { const [ix, iy, iz] = key.split(',').map(Number); return [ix, iy, iz]; }
export const tileOf = (p, size) => [Math.floor(p[0] / size), Math.floor(p[1] / size), Math.floor(p[2] / size)];
export const tileBox = (key, size) => { const [ix, iy, iz] = parseKey(key); return { min: [ix * size, iy * size, iz * size], max: [(ix + 1) * size, (iy + 1) * size, (iz + 1) * size] }; };
export const tileCentre = (key, size) => { const [ix, iy, iz] = parseKey(key); return [(ix + 0.5) * size, (iy + 0.5) * size, (iz + 0.5) * size]; };

// distance from a point to the cube of a tile (0 inside)
function distToTile(p, ix, iy, iz, size) {
  const dx = Math.max(ix * size - p[0], 0, p[0] - (ix + 1) * size), dy = Math.max(iy * size - p[1], 0, p[1] - (iy + 1) * size), dz = Math.max(iz * size - p[2], 0, p[2] - (iz + 1) * size);
  return Math.hypot(dx, dy, dz);
}

// The tiles whose cube is within `radius` of the camera, or within `radius` of where it will be in `lookAhead` seconds at its present velocity
// (velocity in units a second; the look-ahead sphere is the same size, shifted along the velocity). Sorted nearest first, so a request queue
// built from the list serves what the camera needs first. `bounds` ({min, max}) drops tiles that do not touch the box the camera may reach.
export function tilesNeeded({ pos, radius, size, velocity = [0, 0, 0], lookAhead = 1, bounds = null }) {
  const ahead = [pos[0] + velocity[0] * lookAhead, pos[1] + velocity[1] * lookAhead, pos[2] + velocity[2] * lookAhead];
  const moving = velocity[0] !== 0 || velocity[1] !== 0 || velocity[2] !== 0;
  const centres = moving ? [pos, ahead] : [pos];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const c of centres) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k] - radius); hi[k] = Math.max(hi[k], c[k] + radius); }
  const a = tileOf(lo, size), b = tileOf(hi, size);
  const out = [];
  for (let ix = a[0]; ix <= b[0]; ix++) for (let iy = a[1]; iy <= b[1]; iy++) for (let iz = a[2]; iz <= b[2]; iz++) {
    if (bounds) {
      const bx = [bounds.min, bounds.max];
      if ((ix + 1) * size <= bx[0][0] || ix * size >= bx[1][0] || (iy + 1) * size <= bx[0][1] || iy * size >= bx[1][1] || (iz + 1) * size <= bx[0][2] || iz * size >= bx[1][2]) continue;
    }
    let d = Infinity;
    for (const c of centres) d = Math.min(d, distToTile(c, ix, iy, iz, size));
    if (d <= radius) out.push({ key: keyOf(ix, iy, iz), d });
  }
  out.sort((p, q) => p.d - q.d || (p.key < q.key ? -1 : 1));
  return out.map(o => o.key);
}

// The box the camera may reach when only some tiles are built: the largest box of completed tiles that grows from the tile the camera is in,
// minus `margin` tiles (default one ring) on every side, so that the camera never reaches a tile that is not built. Returns { min, max } in
// level units (the format of place.nav.bounds), or null while there is no such box (then the caller keeps the camera where it is).
//   ready   a Set of tile keys that are complete
//   from    the key of the tile the camera is in (it must be ready)
//   limit   optional { min, max } in tile indices (inclusive) that the box may never leave (the level's own extent)
export function boundsFromReady(ready, size, from, { margin = 1, limit = null } = {}) {
  if (!ready.has(from)) return null;
  const c = parseKey(from);
  const lo = [...c], hi = [...c];
  const slabReady = (axis, idx) => {
    const ax = [0, 1, 2].filter(k => k !== axis);
    for (let i = lo[ax[0]]; i <= hi[ax[0]]; i++) for (let j = lo[ax[1]]; j <= hi[ax[1]]; j++) {
      const t = [0, 0, 0]; t[axis] = idx; t[ax[0]] = i; t[ax[1]] = j;
      if (!ready.has(keyOf(t[0], t[1], t[2]))) return false;
    }
    return true;
  };
  let grew = true;
  while (grew) {
    grew = false;
    for (let axis = 0; axis < 3; axis++) {
      if ((!limit || hi[axis] + 1 <= limit.max[axis]) && slabReady(axis, hi[axis] + 1)) { hi[axis]++; grew = true; }
      if ((!limit || lo[axis] - 1 >= limit.min[axis]) && slabReady(axis, lo[axis] - 1)) { lo[axis]--; grew = true; }
    }
  }
  // a side that runs into the level's own limit has no unbuilt tile beyond it, so it needs no margin
  const min = [], max = [];
  for (let k = 0; k < 3; k++) {
    const atLo = limit && lo[k] <= limit.min[k], atHi = limit && hi[k] >= limit.max[k];
    const l = lo[k] + (atLo ? 0 : margin), h = hi[k] - (atHi ? 0 : margin);
    if (h < l) return null;
    min.push(l * size); max.push((h + 1) * size);
  }
  return { min, max };
}
