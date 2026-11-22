// Level packages for Node (the tests and the knowledge scripts; never imported by the browser): reads the baked files
// from public/explorer/levels/, or bakes in memory when they are not there (a fresh checkout that has not run
// npm run bake:levels yet).
import { readFileSync, existsSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import decodeWebpImage, { init as initWebpDecoder } from '@jsquash/webp/decode.js';
import { join } from 'node:path';
import '../places/index.js';   // registers every place (the packaged levels at their place in the order)
import LEVELS from './levels.json';
import { PUBLIC_LEVELS, bakeLevel } from './bake.js';
import { setLevelSource, loadLevel } from './loader.js';

const baked = new Map();

// Node's WebP decoder: the same WASM decoder the page uses, started from the package's file
let webpReady = null;
async function decodeWebp(bytes) {
  if (!webpReady) {
    const dir = createRequire(import.meta.url).resolve('@jsquash/webp/package.json').replace(/package\.json$/, '');
    webpReady = WebAssembly.compile(readFileSync(`${dir}codec/dec/webp_dec.wasm`)).then(m => initWebpDecoder(m));
  }
  await webpReady;
  return new Uint8Array((await decodeWebpImage(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))).data);
}
export { decodeWebp };

// -> { manifestText, data: Uint8Array }
export async function levelFiles(id) {
  const entry = LEVELS.levels[id];
  if (!entry) throw new Error(`there is no level package "${id}" in levels.json (run npm run bake:levels)`);
  const dir = join(PUBLIC_LEVELS, entry.dir);
  if (existsSync(join(dir, 'manifest.json')) && existsSync(join(dir, 'data.bin'))) {
    return { manifestText: readFileSync(join(dir, 'manifest.json'), 'utf8'), data: new Uint8Array(readFileSync(join(dir, 'data.bin'))) };
  }
  if (!baked.has(id)) baked.set(id, bakeLevel(id).then(r => ({ manifestText: r.manifestText, data: new Uint8Array(r.data) })));
  return baked.get(id);
}

// the manifests of every packaged level: { id: manifest }
export async function levelManifests() {
  const out = {};
  for (const id of Object.keys(LEVELS.levels)) out[id] = JSON.parse((await levelFiles(id)).manifestText);
  return out;
}

// Gives every packaged place its build(): the loader reads the files here instead of fetching them, and decodes in this
// thread. Call (await) it before building every place in a test or script.
export async function loadLevelsForNode() {
  setLevelSource({
    manifest: async id => (await levelFiles(id)).manifestText,
    data: async id => (await levelFiles(id)).data,
    inflate: bytes => new Uint8Array(inflateRawSync(bytes)),
    decoder: MeshoptDecoder,
    webp: decodeWebp,
  });
  for (const id of Object.keys(LEVELS.levels)) await loadLevel(id);
}
