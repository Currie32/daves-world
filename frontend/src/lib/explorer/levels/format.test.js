import { describe, it, expect } from 'vitest';
import { inflateRawSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { encodePackage } from './bake.js';
import { decodeWebp } from './node.js';
import { FORMAT, checkMagic, parseManifest, checkManifest, decodeData, decodeBuffer, unfilterImage } from './format.js';

const inflate = bytes => new Uint8Array(inflateRawSync(bytes));
const opts = { inflate, decoder: MeshoptDecoder, webp: decodeWebp };
const roundTrip = async pkg => {
  const enc = await encodePackage({ id: 'test', ...pkg });
  return { ...enc, buffers: await decodeData(enc.manifest, enc.data, opts) };
};
// a small deterministic generator (no Math.random: the tests must repeat)
const lcg = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

describe('level package format: codecs', () => {
  it('attr-exp keeps every value within 2^-15 of itself, small ones too (z offsets such as 0.0006)', async () => {
    const r = lcg(1), n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = (r() - 0.5) * 2 * 10 ** (Math.floor(r() * 6) - 4);   // from 1e-4 to 10, both signs
    pos[0] = 0;                                                                                        // an exact zero stays zero
    const { buffers, manifest } = await roundTrip({ meshes: [{ name: 'm', position: pos }] });
    const out = buffers['m.position'];
    expect(out).toBeInstanceOf(Float32Array);
    expect(out.length).toBe(pos.length);
    expect(out[0]).toBe(0);
    for (let i = 1; i < pos.length; i++) expect(Math.abs(out[i] - pos[i]), `value ${i}`).toBeLessThanOrEqual(Math.abs(pos[i]) * 2 ** -15);
    expect(manifest.buffers[0]).toMatchObject({ codec: 'attr-exp', type: 'float32', count: n, itemSize: 3 });
  });

  it('attr-oct keeps a normal within 0.05 degrees and its length at 1', async () => {
    const r = lcg(2), n = 800, nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const z = r() * 2 - 1, t = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
      nor.set([s * Math.cos(t), s * Math.sin(t), z], i * 3);
    }
    nor.set([0, 0, 1], 0); nor.set([0, -1, 0], 3);
    const { buffers } = await roundTrip({ meshes: [{ name: 'm', position: new Float32Array(n * 3), normal: nor }] });
    const out = buffers['m.normal'];
    expect(out.length).toBe(nor.length);
    for (let i = 0; i < n; i++) {
      const a = [...nor.subarray(i * 3, i * 3 + 3)], b = [...out.subarray(i * 3, i * 3 + 3)];
      const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = Math.hypot(...b);
      expect(len, `length ${i}`).toBeCloseTo(1, 5);
      expect(Math.acos(Math.min(1, dot)) * 180 / Math.PI, `angle ${i}`).toBeLessThan(0.05);
    }
  });

  it('attr-color keeps a colour within 1/2000, including one brighter than 1', async () => {
    const r = lcg(3), n = 600, col = new Float32Array(n * 3);
    for (let i = 0; i < col.length; i++) col[i] = r() * 1.05;
    const { buffers, manifest } = await roundTrip({ meshes: [{ name: 'm', position: new Float32Array(n * 3), color: col }] });
    const out = buffers['m.color'];
    expect(out.length).toBe(col.length);
    for (let i = 0; i < col.length; i++) expect(Math.abs(out[i] - col[i]), `value ${i}`).toBeLessThan(1 / 2000);
    expect(manifest.buffers.find(b => b.name === 'm.color').scale).toBeGreaterThan(1);
  });

  it('index keeps every triangle, in order and with its winding (the codec may start a triangle at another corner)', async () => {
    const nc = 30, nr = 40, ind = [];
    for (let r = 0; r < nr - 1; r++) for (let j = 0; j < nc - 1; j++) { const a = r * nc + j, b = a + 1, c = a + nc, d = c + 1; ind.push(a, b, c, b, d, c); }
    const pos = new Float32Array(nc * nr * 3);
    for (const Type of [Uint16Array, Uint32Array]) {
      const idx = new Type(ind);
      const { buffers } = await roundTrip({ meshes: [{ name: 'm', position: pos, index: idx }] });
      const out = buffers['m.index'];
      expect(out).toBeInstanceOf(Type);
      expect(out.length).toBe(idx.length);
      const cyc = (a, b, c) => [[a, b, c], [b, c, a], [c, a, b]].map(t => t.join(',')).sort()[0];
      for (let t = 0; t < idx.length; t += 3) expect(cyc(out[t], out[t + 1], out[t + 2]), `triangle ${t / 3}`).toBe(cyc(idx[t], idx[t + 1], idx[t + 2]));
    }
  });

  it('image and raw are exact', async () => {
    const w = 37, h = 23, px = new Uint8Array(w * h * 4);
    const r = lcg(4);
    for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : Math.floor(r() * 256);
    const { buffers } = await roundTrip({ textures: [{ name: 't', width: w, height: h, data: px }] });
    expect(buffers['tex:t']).toEqual(px);
    expect(unfilterImage(new Uint8Array(8), 2, 1)).toEqual(new Uint8Array(8));
    const raw = decodeBuffer({ name: 'x', codec: 'raw', type: 'uint16', count: 3, itemSize: 1 }, new Uint8Array([1, 0, 2, 0, 3, 0, 9, 9]), MeshoptDecoder);
    expect([...raw]).toEqual([1, 2, 3]);
  });

  it('webp keeps alpha exact, the colour under alpha 0 kept (mean error under 3), and the mean colour error under 3/255', async () => {
    const w = 64, h = 48, px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, edge = x < 10 || (x + y) % 11 === 0;
      px[o] = 40 + x * 3; px[o + 1] = 90 + y * 2; px[o + 2] = 160 - x - y;   // smooth colour, also under alpha 0
      px[o + 3] = edge ? 0 : (x > 50 ? 128 : 255);
    }
    const { buffers, manifest } = await roundTrip({ textures: [{ name: 't', width: w, height: h, data: px, codec: 'webp', quality: 90 }] });
    const out = buffers['tex:t'];
    expect(manifest.buffers[0]).toMatchObject({ codec: 'webp', type: 'uint8', width: w, height: h });
    expect(manifest.buffers[0].length).toBeLessThan(px.length / 4);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(out.length).toBe(px.length);
    expect(out.byteLength).toBe(out.buffer.byteLength);
    let sum = 0, sumClear = 0, nClear = 0;
    for (let i = 0; i < w * h; i++) {
      expect(out[i * 4 + 3], `alpha ${i}`).toBe(px[i * 4 + 3]);
      for (let c = 0; c < 3; c++) { const e = Math.abs(out[i * 4 + c] - px[i * 4 + c]); sum += e; if (px[i * 4 + 3] === 0) { sumClear += e; nClear++; } }
    }
    expect(sum / (w * h * 3)).toBeLessThan(3);
    expect(sumClear / (nClear * 3), 'colour under alpha 0 (a zeroed colour would be about 100)').toBeLessThan(3);
    const again = await encodePackage({ id: 'test', textures: [{ name: 't', width: w, height: h, data: px, codec: 'webp', quality: 90 }] });
    expect(again.hash).toBe(manifest.hash);   // same input, same bytes
    await expect(decodeData(manifest, (await encodePackage({ id: 'test', textures: [{ name: 't', width: w, height: h, data: px, codec: 'webp' }] })).data, { inflate, decoder: MeshoptDecoder })).rejects.toThrow();
  });

  it('every decoded buffer owns its own ArrayBuffer (a worker can transfer it)', async () => {
    const { buffers } = await roundTrip({ meshes: [{ name: 'a', position: new Float32Array(30), normal: new Float32Array(30) }], arrays: [{ name: 'b', data: new Float32Array(20), itemSize: 5 }] });
    for (const arr of Object.values(buffers)) { expect(arr.byteOffset).toBe(0); expect(arr.byteLength).toBe(arr.buffer.byteLength); }
    expect(new Set(Object.values(buffers).map(a => a.buffer)).size).toBe(Object.keys(buffers).length);
  });
});

describe('level package format: safety checks', () => {
  it('a web page is never decoded as a package', () => {
    expect(() => checkMagic(new TextEncoder().encode('<!doctype html><html></html>'))).toThrow(/web page/);
    expect(() => checkMagic(new TextEncoder().encode('  <HTML><body>'))).toThrow(/web page/);
    expect(() => parseManifest('<!doctype html><html>')).toThrow(/web page/);
    expect(() => parseManifest('{ not json')).toThrow(/not valid JSON/);
    expect(() => checkMagic(new Uint8Array(0))).toThrow(/empty/);
    expect(parseManifest('{"format":1}').format).toBe(1);
  });

  it('a manifest of another format, level or hash is refused', () => {
    const m = { format: FORMAT, id: 'hippocampus', hash: 'abc' };
    expect(checkManifest(m, { id: 'hippocampus', hash: 'abc' })).toBe(m);
    expect(() => checkManifest({ ...m, format: 99 })).toThrow(/format 99/);
    expect(() => checkManifest(m, { id: 'brain' })).toThrow(/expected "brain"/);
    expect(() => checkManifest(m, { hash: 'zzz' })).toThrow(/out of date/);
  });

  it('data.bin that is cut short, swapped or a web page is refused', async () => {
    const { manifest, data } = await encodePackage({ id: 'test', meshes: [{ name: 'm', position: new Float32Array(90).map((_, i) => i) }] });
    await expect(decodeData(manifest, data.subarray(0, data.length - 3), opts)).rejects.toThrow(/manifest says/);
    const other = data.slice(); other[other.length - 1] ^= 1;
    await expect(decodeData(manifest, other, opts)).rejects.toThrow(/does not match/);
    await expect(decodeData(manifest, new TextEncoder().encode('<!doctype html><html>'), opts)).rejects.toThrow(/web page/);
    await expect(decodeData(manifest, data, { inflate })).rejects.toThrow(/needs opts.decoder/);
  });
});
