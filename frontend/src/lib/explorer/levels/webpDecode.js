// The WebP decoder for the page (and its decode worker): @jsquash/webp's own WASM decoder (Apache-2.0; libwebp is BSD),
// never createImageBitmap or a canvas, which premultiply alpha and so zero the colour under alpha 0 (the section edge
// reads it through linear filtering). Started lazily, once, only when a package has a webp buffer.
import decode, { init } from '@jsquash/webp/decode.js';
import wasmUrl from '@jsquash/webp/codec/dec/webp_dec.wasm?url';

let ready = null;
async function start() {
  // the wasm URL is given explicitly: Vite's dependency optimiser breaks the package's own lookup
  let mod;
  try { mod = await WebAssembly.compileStreaming(fetch(wasmUrl)); } catch { mod = await WebAssembly.compile(await (await fetch(wasmUrl)).arrayBuffer()); }   // a server that does not send application/wasm
  await init(mod);
}

// bytes (a .webp file) -> RGBA8 Uint8Array that owns its buffer
export async function decodeWebp(bytes) {
  if (!ready) ready = start().catch(e => { ready = null; throw e; });
  await ready;
  const img = await decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return new Uint8Array(img.data);
}
