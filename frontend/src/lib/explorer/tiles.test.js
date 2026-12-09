import { describe, it, expect } from 'vitest';
import { keyOf, parseKey, tileOf, tileBox, tilesNeeded, boundsFromReady } from './tiles.js';

describe('tile keys', () => {
  it('round-trip and cover the point they were made from, also for negative coordinates', () => {
    for (const p of [[0, 0, 0], [39.9, 40, -0.1], [-120, 55, 1e3]]) {
      const key = keyOf(...tileOf(p, 40)), b = tileBox(key, 40);
      expect(parseKey(key)).toEqual(tileOf(p, 40));
      for (let k = 0; k < 3; k++) { expect(p[k]).toBeGreaterThanOrEqual(b.min[k]); expect(p[k]).toBeLessThan(b.max[k]); }
    }
  });
});

describe('tilesNeeded', () => {
  const base = { pos: [20, 20, 20], radius: 30, size: 40 };
  it('starts with the tile the camera is in and is sorted nearest first', () => {
    const keys = tilesNeeded(base);
    expect(keys[0]).toBe('0,0,0');
    // every tile is within the radius and none within the radius is missing (brute force)
    const need = new Set(keys);
    for (let ix = -3; ix <= 3; ix++) for (let iy = -3; iy <= 3; iy++) for (let iz = -3; iz <= 3; iz++) {
      const b = tileBox(keyOf(ix, iy, iz), 40);
      const d = Math.hypot(...[0, 1, 2].map(k => Math.max(b.min[k] - base.pos[k], 0, base.pos[k] - b.max[k])));
      expect(need.has(keyOf(ix, iy, iz))).toBe(d <= base.radius);
    }
  });
  it('adds the tiles ahead along the velocity, still nearest first', () => {
    const still = new Set(tilesNeeded(base)), moving = tilesNeeded({ ...base, velocity: [100, 0, 0], lookAhead: 1 });
    for (const k of still) expect(moving).toContain(k);
    expect(moving.length).toBeGreaterThan(still.size);
    expect(moving).toContain('2,0,0');   // x = 120 is in tile 3? the look-ahead sphere reaches 90..150: tiles 2 and 3
    expect(moving).toContain('3,0,0');
    expect(moving.indexOf('0,0,0')).toBe(0);
  });
  it('the look-ahead adds tiles only on the side the camera moves to, none behind it', () => {
    const still = new Set(tilesNeeded(base));
    const added = tilesNeeded({ ...base, velocity: [100, 0, 0], lookAhead: 1 }).filter(k => !still.has(k));
    expect(added.length).toBeGreaterThan(0);
    for (const k of added) expect(k.split(',').map(Number)[0]).toBeGreaterThan(0);
  });
  it('is deterministic and respects the bounds box', () => {
    expect(tilesNeeded(base)).toEqual(tilesNeeded(base));
    const keys = tilesNeeded({ ...base, bounds: { min: [0, 0, 0], max: [40, 40, 40] } });
    expect(keys).toEqual(['0,0,0']);
  });
});

describe('boundsFromReady', () => {
  const cube = (a, b) => { const s = new Set(); for (let x = a; x <= b; x++) for (let y = a; y <= b; y++) for (let z = a; z <= b; z++) s.add(keyOf(x, y, z)); return s; };
  it('is null while the camera tile is not ready, and while the ready box is thinner than the margin', () => {
    expect(boundsFromReady(new Set(), 40, '0,0,0')).toBeNull();
    expect(boundsFromReady(cube(0, 0), 40, '0,0,0')).toBeNull();     // one tile minus one ring on each side: nothing left
    expect(boundsFromReady(cube(0, 1), 40, '0,0,0')).toBeNull();
  });
  it('is the complete box minus one ring of tiles', () => {
    const b = boundsFromReady(cube(-2, 2), 40, '0,0,0');
    expect(b).toEqual({ min: [-40, -40, -40], max: [80, 80, 80] });   // tiles -1..1 inside the 5 x 5 x 5 block
  });
  it('never includes a tile that is not ready, and grows as tiles complete', () => {
    const ready = cube(-2, 2); ready.delete(keyOf(2, 2, 2));
    const b = boundsFromReady(ready, 40, '0,0,0');
    // the box must be built entirely from ready tiles plus the ring it gave up
    const [ix0, iy0, iz0] = b.min.map(v => v / 40 - 1), [ix1, iy1, iz1] = b.max.map(v => v / 40);
    for (let x = ix0; x <= ix1; x++) for (let y = iy0; y <= iy1; y++) for (let z = iz0; z <= iz1; z++) expect(ready.has(keyOf(x, y, z))).toBe(true);
    const bigger = boundsFromReady(cube(-3, 3), 40, '0,0,0');
    expect(bigger.max[0] - bigger.min[0]).toBeGreaterThan(b.max[0] - b.min[0]);
  });
  it('needs no margin on a side that meets the level limit', () => {
    const b = boundsFromReady(cube(0, 2), 40, '0,0,0', { limit: { min: [0, 0, 0], max: [2, 2, 2] } });
    expect(b).toEqual({ min: [0, 0, 0], max: [120, 120, 120] });
  });
  it('is not larger than the ready tiles for random ready sets (property)', () => {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let trial = 0; trial < 50; trial++) {
      const ready = new Set(); for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) for (let z = -3; z <= 3; z++) if (rnd() < 0.85) ready.add(keyOf(x, y, z));
      ready.add('0,0,0');
      const b = boundsFromReady(ready, 10, '0,0,0');
      if (!b) continue;
      const lo = b.min.map(v => v / 10 - 1), hi = b.max.map(v => v / 10);   // include the ring: all of it is ready
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) expect(ready.has(keyOf(x, y, z))).toBe(true);
    }
  });
});
