// Loads packaged levels on demand (browser, and Node for the tests). loadLevel(id): fetch manifest.json, check it against
// levels.json, decode data.bin in a Web Worker (in-process without Worker), import the level's runtime module (a chunk of
// its own), and give the registered place its build(). A code level (no `pkg`) is always ready.
// Spec: SPEC.md "Level packages".
import * as THREE from 'three';
import * as registry from '../registry.js';
import LEVELS from './levels.json';
import { parseManifest, checkManifest, decodeData } from './format.js';

const runtimes = import.meta.glob('./*/runtime.js');
const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const levelUrl = (dir, file) => `${BASE}explorer/levels/${dir}/${file}`;

const loading = new Map();   // id -> promise of the load in progress
const packages = new Map();  // id -> decoded package (kept while the level is built or about to be)
const timings = {};          // id -> { fetch, decode, build } in ms (dev checks)
let source = null;           // Node: { manifest(id) -> text, data(id) -> Uint8Array, inflate, decoder, webp } instead of fetch + worker

export const setLevelSource = s => { source = s; };
export const isReady = id => { const p = registry.get(id); return !!p && typeof p.build === 'function'; };
export const isLoaded = id => packages.has(id);

async function fetchOk(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

// ---------- decoding: the worker (one shared) or, without Worker, here ----------
let worker = null, nextReq = 0;
const waiting = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./decodeWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const w = waiting.get(e.data.reqId);
    if (!w) return;
    waiting.delete(e.data.reqId);
    if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data.buffers);
  };
  worker.onerror = e => {
    const err = new Error(`level decoder failed: ${e.message || 'worker error'}`);
    for (const w of waiting.values()) w.reject(err);
    waiting.clear(); worker.terminate(); worker = null;
  };
  return worker;
}
function decode(id, entry, manifest) {
  if (!source && typeof Worker !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reqId = ++nextReq;
      waiting.set(reqId, { resolve, reject });
      getWorker().postMessage({ reqId, url: new URL(levelUrl(entry.dir, manifest.data.file), self.location.href).href, manifest });
    });
  }
  return (async () => {
    const bytes = source ? await source.data(id) : new Uint8Array(await (await fetchOk(levelUrl(entry.dir, manifest.data.file))).arrayBuffer());
    const decoder = source && source.decoder ? source.decoder : (await import('three/examples/jsm/libs/meshopt_decoder.module.js')).MeshoptDecoder;   // only when there is no Worker
    const webp = source && source.webp ? source.webp : (...a) => import('./webpDecode.js').then(m => m.decodeWebp(...a));
    return decodeData(manifest, bytes, { decoder, webp, ...(source ? { inflate: source.inflate } : {}) });
  })();
}

// ---------- the object the runtime builds from ----------
function makePackage(manifest, buffers) {
  const meshes = new Map(manifest.meshes.map(m => [m.name, m])), textures = new Map(manifest.textures.map(t => [t.name, t]));
  const itemSize = new Map(manifest.buffers.map(b => [b.name, b.itemSize]));
  const get = (map, what, name) => { const r = map.get(name); if (!r) throw new Error(`level ${manifest.id}: no ${what} "${name}"`); return r; };
  return {
    manifest, buffers,
    // a new BufferGeometry on the shared typed arrays (no copies)
    geometry(name) {
      const rec = get(meshes, 'mesh', name), g = new THREE.BufferGeometry();
      for (const [attr, buf] of Object.entries(rec.attributes)) g.setAttribute(attr, new THREE.BufferAttribute(buffers[buf], itemSize.get(buf)));
      if (rec.index) g.setIndex(new THREE.BufferAttribute(buffers[rec.index], 1));
      return g;
    },
    texture(name) { const t = get(textures, 'texture', name); return { data: buffers[t.buffer], width: t.width, height: t.height }; },
    array(name) { if (!(name in manifest.arrays)) throw new Error(`level ${manifest.id}: no array "${name}"`); return buffers[manifest.arrays[name]]; },
  };
}

// ---------- loading ----------
async function load(place) {
  const id = place.id, entry = LEVELS.levels[id];
  if (!entry) throw new Error(`level ${id} is not in levels.json (run npm run bake:levels)`);
  const t = timings[id] = { fetch: 0, decode: 0, build: 0 };
  const t0 = performance.now();
  const text = source ? await source.manifest(id) : await (await fetchOk(levelUrl(entry.dir, 'manifest.json'))).text();
  const manifest = checkManifest(parseManifest(text), { id, hash: entry.hash });
  t.fetch = performance.now() - t0;
  const loadRuntime = runtimes[`./${id}/runtime.js`];
  if (!loadRuntime) throw new Error(`level ${id} has no runtime module (levels/${id}/runtime.js)`);
  const t1 = performance.now();
  const [buffers, runtime] = await Promise.all([decode(id, entry, manifest), loadRuntime()]);   // the runtime chunk downloads while the data decodes
  t.decode = performance.now() - t1;
  const pkg = makePackage(manifest, buffers);
  packages.set(id, pkg);
  place.build = ctx => {
    const b0 = performance.now();
    const built = runtime.build(ctx, pkg, place);
    t.build = performance.now() - b0;
    return built;
  };
}

// -> Promise; resolves when the place can build(). Concurrent calls share one load. Rejects with a clear Error.
export function loadLevel(id) {
  const place = registry.get(id);
  if (!place) return Promise.reject(new Error(`there is no level "${id}"`));
  if (isReady(id)) return Promise.resolve(place);
  if (!place.pkg) return Promise.reject(new Error(`level ${id} has neither a build function nor a package`));
  if (loading.has(id)) return loading.get(id);
  const p = load(place).then(() => place);
  const clear = () => { loading.delete(id); };
  p.then(clear, () => { clear(); packages.delete(id); });
  loading.set(id, p);
  return p;
}

// forget the decoded data of a packaged level and unset its build(); a later loadLevel fetches it again
export function releaseLevel(id) {
  const place = registry.get(id);
  if (!place || !place.pkg) return;
  delete place.build;
  packages.delete(id);
}

// dev checks: window.__levels.timings.hippocampus = { fetch, decode, build } in ms
if (typeof window !== 'undefined' && import.meta.env && import.meta.env.DEV) {
  window.__levels = { get loaded() { return [...packages.keys()]; }, timings };
}
