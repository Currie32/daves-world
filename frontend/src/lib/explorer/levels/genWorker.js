// The module worker that builds tiles for the levels (PLAN-complete-detail.md S5, PLAN-free-exploration.md A3). It runs a level's pure
// tile generator, `levels/<id>/tileGen.js`, which default-exports `generate({ key, tile: [ix, iy, iz], size, seed, params }) -> { arrays, meta }`
// where `arrays` maps names to typed arrays. The arrays go back to the page as transferables (no copy).
// No level has a tile generator yet; the plumbing is unit-tested with a dummy generator (levels/instances.test.js).
//
// Messages in:  { id, level, key, tile, size, seed, params }
// Messages out: { id, level, key, ok: true, arrays, meta, bytes }   or   { id, level, key, ok: false, error }
// eager: the worker is built as one file (the default worker format cannot split chunks, and vite.config.js is not ours to change), so the generators are imported statically
const generators = import.meta.glob('./*/tileGen.js', { eager: true });

// pure, used by the worker and by the tests: `load(level)` returns the generator module (or a function)
export async function handleTileMessage(msg, load = level => generators[`./${level}/tileGen.js`] || null) {
  const { id, level, key } = msg;
  try {
    const mod = await load(level);
    const gen = typeof mod === 'function' ? mod : mod && mod.default;
    if (typeof gen !== 'function') throw new Error(`level ${level} has no tile generator`);
    const r = await gen({ key, tile: msg.tile, size: msg.size, seed: msg.seed, params: msg.params });
    const arrays = r.arrays || {};
    let bytes = 0;
    const transfer = [];
    for (const a of Object.values(arrays)) { bytes += a.byteLength; if (a.buffer && !transfer.includes(a.buffer)) transfer.push(a.buffer); }
    return { reply: { id, level, key, ok: true, arrays, meta: r.meta || null, bytes }, transfer };
  } catch (e) {
    return { reply: { id, level, key, ok: false, error: String(e && e.message || e) }, transfer: [] };
  }
}

/* global WorkerGlobalScope */
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async e => { const { reply, transfer } = await handleTileMessage(e.data); self.postMessage(reply, transfer); };
}
