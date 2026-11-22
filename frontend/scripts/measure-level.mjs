// what one level generates (buffers, textures) and how well deflate and meshopt+deflate compress it.
// Run: npx vite-node scripts/measure-level.mjs [placeId]
import * as THREE from 'three';
import { deflateRawSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import * as registry from '../src/lib/explorer/registry.js';
import '../src/lib/explorer/places/index.js';
import { createRng } from '../src/lib/explorer/rng.js';
import * as kit from '../src/lib/explorer/kit/index.js';

const id = process.argv[2] || 'hippocampus';
const p = registry.get(id);
let t = performance.now();
const built = p.build({ THREE, rng: createRng(p.id), kit, layer: null });
console.log(`build ${id}: ${(performance.now() - t).toFixed(0)} ms`);
await MeshoptEncoder.ready;
const geos = new Set(), texs = new Set(); let inst = 0, instBytes = 0;
built.root.traverse(o => {
  if (o.geometry) geos.add(o.geometry);
  if (o.isInstancedMesh) { inst += o.count; instBytes += o.instanceMatrix.array.byteLength + (o.instanceColor ? o.instanceColor.array.byteLength : 0); }
  const m = o.material; if (m) for (const mm of [].concat(m)) for (const k of ['map']) if (mm[k]) texs.add(mm[k]);
});
let raw = 0, defl = 0, mo = 0, tris = 0, verts = 0;
for (const g of geos) {
  const n = g.attributes.position.count; verts += n; tris += (g.index ? g.index.count : n) / 3;
  for (const a of Object.values(g.attributes)) {
    const b = Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength);
    raw += b.length; defl += deflateRawSync(b, { level: 9 }).length;
    const stride = a.itemSize * a.array.BYTES_PER_ELEMENT;
    const enc = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(b), n, stride % 4 ? stride : stride);
    mo += deflateRawSync(Buffer.from(enc), { level: 9 }).length;
  }
  if (g.index) {
    const ia = g.index.array, b = Buffer.from(ia.buffer, ia.byteOffset, ia.byteLength);
    raw += b.length; defl += deflateRawSync(b, { level: 9 }).length;
    const u32 = ia instanceof Uint32Array ? ia : new Uint32Array(ia);
    const enc = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(u32.buffer), u32.length, 4);
    mo += deflateRawSync(Buffer.from(enc), { level: 9 }).length;
  }
}
const kb = x => (x / 1024).toFixed(0) + ' KB';
console.log(`${geos.size} geometries, ${verts} vertices, ${tris} triangles; ${inst} instances (${kb(instBytes)} matrices+colours)`);
console.log(`geometry raw ${kb(raw)}, deflate ${kb(defl)}, meshopt+deflate ${kb(mo)}`);
for (const tx of texs) {
  const im = tx.image; if (!im || !im.data) continue;
  const d = Buffer.from(im.data.buffer, im.data.byteOffset, im.data.byteLength);
  // PNG-style "Sub" filter per row (each byte minus the same channel of the pixel to its left), then deflate
  const f = Buffer.alloc(d.length);
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width * 4; x++) { const i = y * im.width * 4 + x; f[i] = (d[i] - (x >= 4 ? d[i - 4] : 0)) & 255; }
  // "Up" filter
  const u = Buffer.alloc(d.length);
  for (let i = 0; i < d.length; i++) u[i] = (d[i] - (i >= im.width * 4 ? d[i - im.width * 4] : 0)) & 255;
  console.log(`texture ${im.width}x${im.height}: raw ${kb(d.length)}, deflate ${kb(deflateRawSync(d, { level: 9 }).length)}, sub+deflate ${kb(deflateRawSync(f, { level: 9 }).length)}, up+deflate ${kb(deflateRawSync(u, { level: 9 }).length)}`);
}
// lossy-but-invisible variant: positions keep 16 mantissa bits (exp filter), normals 12-bit octahedral, colours 8-bit
let q = 0;
for (const g of geos) {
  const n = g.attributes.position.count;
  for (const [name, a] of Object.entries(g.attributes)) {
    let enc;
    if (a.itemSize === 3 && name === 'normal') { const src = new Float32Array(n * 4); for (let i = 0; i < n; i++) { src[i*4]=a.array[i*3]; src[i*4+1]=a.array[i*3+1]; src[i*4+2]=a.array[i*3+2]; } const f = MeshoptEncoder.encodeFilterOct(src, n, 8, 12); enc = MeshoptEncoder.encodeVertexBuffer(f, n, 8); }
    else if (name === 'color') { const src = new Float32Array(n * 4); for (let i = 0; i < n; i++) { src[i*4]=a.array[i*3]; src[i*4+1]=a.array[i*3+1]; src[i*4+2]=a.array[i*3+2]; src[i*4+3]=1; } const f = MeshoptEncoder.encodeFilterColor(src, n, 4, 8); enc = MeshoptEncoder.encodeVertexBuffer(f, n, 4); }
    else if (a.array instanceof Float32Array) { const f = MeshoptEncoder.encodeFilterExp(a.array, n, a.itemSize * 4, 16, 'SharedVector'); enc = MeshoptEncoder.encodeVertexBuffer(f, n, a.itemSize * 4); }
    else enc = new Uint8Array(a.array.buffer);
    q += deflateRawSync(Buffer.from(enc), { level: 9 }).length;
  }
  if (g.index) { const u32 = new Uint32Array(g.index.array); q += deflateRawSync(Buffer.from(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(u32.buffer), u32.length, 4)), { level: 9 }).length; }
}
console.log(`geometry quantised (pos 16-bit mantissa, normal oct12, colour 8-bit) meshopt+deflate ${kb(q)}`);
