// Web Worker: downloads a level's data.bin, inflates it, decodes every buffer (meshopt) and hands the typed arrays back
// without copying (each owns its ArrayBuffer, which goes in the transfer list). Keeps the page responsive while a level
// of a few MB is decoded. Message in: { reqId, url, manifest }. Message out: { reqId, buffers } or { reqId, error }.
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { decodeData } from './format.js';
import { decodeWebp } from './webpDecode.js';

self.onmessage = async e => {
  const { reqId, url, manifest } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const buffers = await decodeData(manifest, new Uint8Array(await res.arrayBuffer()), { decoder: MeshoptDecoder, webp: decodeWebp });
    self.postMessage({ reqId, buffers }, Object.values(buffers).map(a => a.buffer));
  } catch (err) {
    self.postMessage({ reqId, error: (err && err.message) || String(err) });
  }
};
