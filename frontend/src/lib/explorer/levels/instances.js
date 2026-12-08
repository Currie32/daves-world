// Tile requests for a level (PLAN-complete-detail.md S5): asks the generator worker for the tiles the camera needs, keeps the finished ones
// in a cache limited by bytes (least recently used goes first), says which are ready, and gives the box the camera may reach (it follows
// the tiles that are complete). Not the scene cache: that is engine/instances.js.
//
//   const store = createTileStore({ level, size, seed, maxBytes, worker?, limit?, margin? })
//   store.want(keys)         the tiles needed now, nearest first (from tiles.js tilesNeeded); starts missing ones, marks present ones as used
//   store.get(key)           the tile's { arrays, meta, bytes } or null
//   store.ready(key)         true when built;  store.readyKeys() the Set;  store.pending() the keys in flight
//   store.bounds(from)       the nav.bounds box over completed tiles minus one ring (tiles.js boundsFromReady); null until there is one
//   store.followBounds(nav, getFrom, fallback)   makes `nav.bounds` a getter that follows readiness (engine/freecam.js reads it every time)
//   store.stats()            { ready, pending, failed, bytes, maxBytes, evicted } for window.__explorer.detail()
//   store.onReady(fn)        called with a key each time a tile completes
//   store.dispose()
// `worker` is any object with postMessage(msg) and a settable onmessage (a Worker, or a stand-in in tests); by default the module worker
// levels/genWorker.js is made on the first request. At most `maxInFlight` tiles are out at once.
import { boundsFromReady } from '../tiles.js';

export function createTileStore({ level, size, seed = 0, params = null, maxBytes = 64e6, maxInFlight = 4, worker = null, limit = null, margin = 1 }) {
  const cache = new Map();     // key -> { arrays, meta, bytes } in least-recently-used order (Map keeps insertion order; we re-insert on use)
  const inFlight = new Map();  // key -> id
  const queue = [];            // keys waiting for a worker slot, nearest first
  const failed = new Set();
  const listeners = new Set();
  let w = worker, nextId = 1, bytes = 0, evicted = 0, wantSet = new Set();

  function ensureWorker() {
    if (w) return w;
    w = new Worker(new URL('./genWorker.js', import.meta.url), { type: 'module' });
    w.onmessage = e => done(e.data);
    return w;
  }
  if (w) w.onmessage = e => done(e.data);

  function pump() {
    while (inFlight.size < maxInFlight && queue.length) {
      const key = queue.shift();
      if (cache.has(key) || inFlight.has(key) || !wantSet.has(key)) continue;   // no longer wanted: not started
      const id = nextId++;
      inFlight.set(key, id);
      const [ix, iy, iz] = key.split(',').map(Number);
      ensureWorker().postMessage({ id, level, key, tile: [ix, iy, iz], size, seed, params });
    }
  }
  function evict() {
    // never evict a tile that is wanted right now
    for (const [key, t] of cache) {
      if (bytes <= maxBytes) break;
      if (wantSet.has(key)) continue;
      cache.delete(key); bytes -= t.bytes; evicted++;
    }
  }
  function done(m) {
    if (!inFlight.has(m.key) || inFlight.get(m.key) !== m.id) return;
    inFlight.delete(m.key);
    if (m.ok) {
      cache.set(m.key, { arrays: m.arrays, meta: m.meta, bytes: m.bytes });
      bytes += m.bytes; evict();
      for (const fn of listeners) fn(m.key);
    } else failed.add(m.key);
    pump();
  }

  const store = {
    want(keys) {
      wantSet = new Set(keys);
      for (const key of keys) {
        const t = cache.get(key);
        if (t) { cache.delete(key); cache.set(key, t); continue; }   // used: now the most recent
        if (!inFlight.has(key) && !failed.has(key) && !queue.includes(key)) queue.push(key);
      }
      // the queue follows the new order (nearest first) and drops what is no longer wanted
      const order = new Map(keys.map((k, i) => [k, i]));
      queue.splice(0, queue.length, ...queue.filter(k => order.has(k)).sort((a, b) => order.get(a) - order.get(b)));
      pump();
    },
    get(key) { const t = cache.get(key); if (!t) return null; cache.delete(key); cache.set(key, t); return t; },
    ready: key => cache.has(key),
    readyKeys: () => new Set(cache.keys()),
    pending: () => [...inFlight.keys(), ...queue],
    bounds(from) { return boundsFromReady(new Set(cache.keys()), size, from, { margin, limit }); },
    // `getFrom()` gives the key of the tile the camera is in; `fallback` is the box used until there is one (the box of the featured spot).
    followBounds(nav, getFrom, fallback = null) {
      let last = fallback;
      Object.defineProperty(nav, 'bounds', { enumerable: true, configurable: true, get() { const b = store.bounds(getFrom()); if (b) last = b; return last; } });
      return nav;
    },
    onReady(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    stats: () => ({ ready: cache.size, pending: inFlight.size + queue.length, failed: failed.size, bytes, maxBytes, evicted }),
    dispose() { if (w && w.terminate && !worker) w.terminate(); w = null; cache.clear(); queue.length = 0; inFlight.clear(); listeners.clear(); bytes = 0; },
  };
  return store;
}
