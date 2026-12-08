import { describe, it, expect } from 'vitest';
import { createTileStore } from './instances.js';
import { handleTileMessage } from './genWorker.js';
import { keyOf } from '../tiles.js';

// a stand-in worker that runs a dummy generator in this thread, one message at a time, answering on the next tick
function dummyWorker(gen, log = []) {
  const w = {
    onmessage: null,
    postMessage(msg) {
      log.push(msg.key);
      handleTileMessage(msg, () => gen).then(({ reply }) => setTimeout(() => w.onmessage && w.onmessage({ data: reply }), 0));
    },
  };
  return w;
}
// a pure tile generator: n points whose positions are a function of the tile and the seed only (what a level's tileGen.js must be)
const gen = ({ tile, size, seed }) => {
  const n = 8, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (tile[k] + ((i * 7 + k * 3 + seed) % 10) / 10) * size;
  return { arrays: { pos, ids: new Uint32Array(n).map((_, i) => i) }, meta: { tile } };
};
const tick = ms => new Promise(r => setTimeout(r, ms));
const until = async fn => { for (let i = 0; i < 200 && !fn(); i++) await tick(2); };

describe('handleTileMessage', () => {
  it('returns typed arrays and their transfer list, the same for the same message (parity with a direct call)', async () => {
    const msg = { id: 1, level: 'x', key: '1,2,3', tile: [1, 2, 3], size: 40, seed: 5 };
    const a = await handleTileMessage(msg, () => gen), b = await handleTileMessage(msg, () => gen);
    expect(a.reply.ok).toBe(true);
    expect(a.reply.arrays.pos).toEqual(b.reply.arrays.pos);
    expect(a.reply.arrays.pos).toEqual(gen(msg).arrays.pos);
    expect(a.reply.bytes).toBe(8 * 3 * 4 + 8 * 4);
    expect(a.transfer.length).toBe(2);
  });
  it('reports a missing generator or a throwing one instead of throwing', async () => {
    const none = await handleTileMessage({ id: 1, level: 'nope', key: '0,0,0', tile: [0, 0, 0], size: 1, seed: 0 }, () => null);
    expect(none.reply.ok).toBe(false); expect(none.reply.error).toMatch(/no tile generator/);
    const bad = await handleTileMessage({ id: 2, level: 'x', key: '0,0,0', tile: [0, 0, 0], size: 1, seed: 0 }, () => () => { throw new Error('boom'); });
    expect(bad.reply.ok).toBe(false); expect(bad.reply.error).toBe('boom');
  });
});

describe('tile store', () => {
  it('builds the wanted tiles, nearest first, at most maxInFlight at once', async () => {
    const log = [];
    const store = createTileStore({ level: 'x', size: 40, seed: 1, maxInFlight: 2, worker: dummyWorker(gen, log) });
    const keys = ['0,0,0', '1,0,0', '2,0,0', '3,0,0'];
    store.want(keys);
    expect(store.stats().pending).toBe(4);
    expect(log).toEqual(['0,0,0', '1,0,0']);   // two out, two waiting
    await until(() => store.stats().ready === 4);
    expect(log).toEqual(keys);                 // in the order asked
    expect(store.ready('2,0,0')).toBe(true);
    expect(store.get('2,0,0').meta.tile).toEqual([2, 0, 0]);
    expect(store.stats().pending).toBe(0);
  });
  it('does not start tiles that are no longer wanted', async () => {
    const log = [];
    const store = createTileStore({ level: 'x', size: 40, maxInFlight: 1, worker: dummyWorker(gen, log) });
    store.want(['0,0,0', '1,0,0', '2,0,0']);
    store.want(['2,0,0']);   // the camera moved
    await until(() => store.ready('2,0,0'));
    await tick(10);
    expect(log).toEqual(['0,0,0', '2,0,0']);   // '0,0,0' was already out; '1,0,0' never started
  });
  it('evicts the least recently used tiles over the byte limit, but never a wanted one', async () => {
    const per = 8 * 3 * 4 + 8 * 4;
    const store = createTileStore({ level: 'x', size: 40, maxBytes: per * 2 + 1, maxInFlight: 8, worker: dummyWorker(gen) });
    store.want(['0,0,0', '1,0,0', '2,0,0']);
    await until(() => store.stats().ready + store.stats().evicted >= 3);
    store.want(['2,0,0']);
    store.want(['3,0,0', '4,0,0']);
    await until(() => store.ready('3,0,0') && store.ready('4,0,0'));
    expect(store.stats().bytes).toBeLessThanOrEqual(per * 2 + 1);
    expect(store.ready('3,0,0') && store.ready('4,0,0')).toBe(true);
    expect(store.stats().evicted).toBeGreaterThan(0);
  });
  it('bounds follow readiness: null at first, a box over completed tiles minus one ring, growing', async () => {
    const store = createTileStore({ level: 'x', size: 10, maxInFlight: 8, worker: dummyWorker(gen) });
    const cube = (a, b) => { const k = []; for (let x = a; x <= b; x++) for (let y = a; y <= b; y++) for (let z = a; z <= b; z++) k.push(keyOf(x, y, z)); return k; };
    const nav = store.followBounds({}, () => '0,0,0', { min: [-1, -1, -1], max: [1, 1, 1] });
    expect(nav.bounds).toEqual({ min: [-1, -1, -1], max: [1, 1, 1] });   // the featured spot until tiles are done
    store.want(cube(-1, 1));
    await until(() => store.stats().ready === 27);
    expect(nav.bounds).toEqual({ min: [0, 0, 0], max: [10, 10, 10] });   // 3 x 3 x 3 minus one ring = the centre tile
    store.want(cube(-2, 2));
    await until(() => store.stats().ready === 125);
    expect(nav.bounds).toEqual({ min: [-10, -10, -10], max: [20, 20, 20] });
  });
  it('a failing tile is counted and not retried', async () => {
    const store = createTileStore({ level: 'x', size: 10, worker: dummyWorker(() => { throw new Error('x'); }) });
    store.want(['0,0,0']);
    await until(() => store.stats().failed === 1);
    store.want(['0,0,0']);
    expect(store.stats().failed).toBe(1);
    expect(store.stats().pending).toBe(0);
  });
});
