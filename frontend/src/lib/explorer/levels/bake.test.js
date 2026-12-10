import { describe, it, expect, beforeAll } from 'vitest';
import { Buffer } from 'node:buffer';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bakeLevel, joinParts, inputHash, inputFiles, indexEntry, levelIds, isUpToDate, readHashCache } from './bake.js';
import { decodeData } from './format.js';
import { generate } from './hippocampus/bake.js';
import { decodeWebp } from './node.js';
import LEVELS from './levels.json';
import GRAPH from '../../../knowledge/parts/hippocampus.json';

const inflate = bytes => new Uint8Array(inflateRawSync(bytes));
let first, second, decoded, gen;
beforeAll(async () => {
  first = await bakeLevel('hippocampus');
  second = await bakeLevel('hippocampus');
  decoded = await decodeData(first.manifest, first.data, { inflate, decoder: MeshoptDecoder, webp: decodeWebp });
  gen = generate();
}, 120000);

describe('the hippocampus bake', () => {
  it('is reproducible: two bakes give the same bytes and the same hash', () => {
    expect(second.hash).toBe(first.hash);
    expect(second.manifestText).toBe(first.manifestText);
    expect(Buffer.from(second.data).equals(Buffer.from(first.data))).toBe(true);
    expect(first.manifest.hash).toMatch(/^[0-9a-f]{10}$/);
  });

  it('is fresh: levels.json holds what a bake gives now (run npm run bake:levels)', () => {
    expect(LEVELS.levels.hippocampus).toEqual(JSON.parse(JSON.stringify(indexEntry(first))));
    expect(LEVELS.levels.hippocampus.inputHash).toBeUndefined();   // input hashes are in the git-ignored cache, not in the committed index
  });

  it('an unchanged input skips the bake; a changed input, another directory, a missing package or a missing cache does not', () => {
    const old = { dir: 'x.0123456789' }, ih = 'abc';
    const cache = { levels: { x: { inputHash: ih, dir: old.dir } } };
    const root = mkdtempSync(join(tmpdir(), 'bake-test-'));   // under TMPDIR (the repo rules point it at the checks folder)
    try {
      expect(isUpToDate(cache, old, 'x', ih, root), 'package files missing').toBe(false);
      mkdirSync(join(root, old.dir)); writeFileSync(join(root, old.dir, 'manifest.json'), '{}'); writeFileSync(join(root, old.dir, 'data.bin'), 'x');
      expect(isUpToDate(cache, old, 'x', ih, root)).toBe(true);
      expect(isUpToDate(cache, old, 'x', 'other', root), 'input changed').toBe(false);
      expect(isUpToDate(cache, { dir: 'x.ffffffffff' }, 'x', ih, root), 'index points elsewhere').toBe(false);
      expect(isUpToDate({ levels: {} }, old, 'x', ih, root), 'no cache entry').toBe(false);
      expect(isUpToDate(cache, undefined, 'x', ih, root), 'not in the index').toBe(false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('a missing or damaged cache reads as empty (a re-check), not as a failure', () => {
    expect(readHashCache(join(tmpdir(), 'no-such-dir-xyz', 'c.json'))).toEqual({ levels: {} });
    const root = mkdtempSync(join(tmpdir(), 'bake-test-'));
    try { writeFileSync(join(root, 'c.json'), '{not json'); expect(readHashCache(join(root, 'c.json'))).toEqual({ levels: {} }); } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('every level that has a generator is in levels.json', () => {
    expect(Object.keys(LEVELS.levels).sort()).toEqual(levelIds());
  });

  it('the input hash covers the generator, the kit it imports, the layout, the graph files and the format', () => {
    const files = inputFiles('hippocampus').map(f => f.replace(/^.*\/src\//, 'src/'));
    for (const f of ['src/lib/explorer/levels/hippocampus/bake.js', 'src/lib/explorer/levels/format.js', 'src/lib/explorer/levels/bake.js', 'src/lib/explorer/kit/hippoSection.js', 'src/lib/explorer/kit/hippoOrgan.js', 'src/lib/explorer/kit/tube.js', 'src/lib/explorer/kit/noise.js', 'src/lib/explorer/rng.js', 'src/lib/explorer/places/layout.js', 'src/lib/explorer/transition.js', 'src/knowledge/sources.json', 'src/knowledge/steps/hippocampus.json', 'src/knowledge/parts/hippocampus.json']) expect(files, f).toContain(f);
  });

  it('the input hash changes when a file it covers changes, and only then', () => {
    const base = inputHash('hippocampus');
    const read = (edit) => p => { const t = readFileSync(p, 'utf8'); return p.endsWith(edit) ? t + '\n// changed' : t; };
    expect(inputHash('hippocampus', read('nothing.js'))).toBe(base);
    for (const f of ['levels/hippocampus/bake.js', 'kit/hippoSection.js', 'kit/tube.js', 'levels/format.js', 'knowledge/parts/hippocampus.json']) expect(inputHash('hippocampus', read(f)), f).not.toBe(base);
  });

  it('every part has the name, text, body, sources and standard ids of its node in parts/hippocampus.json', () => {
    const nodes = new Map(GRAPH.parts.map(n => [n.id, n]));
    expect(first.manifest.parts.map(p => p.id)).toEqual(GRAPH.parts.map(n => n.id));
    for (const p of first.manifest.parts) {
      const n = nodes.get(p.id);
      expect(p.name, p.id).toBe(n.name); expect(p.text, p.id).toBe(n.text); expect(p.body ?? null, p.id).toBe(n.body ?? null);
      expect(p.sources.map(s => s.id), p.id).toEqual(n.sources); expect(p.xrefs, p.id).toEqual(n.xrefs);
      for (const s of p.sources) { expect(s.cite).toBeTruthy(); expect(s.note).toBeTruthy(); }
      expect(p.objects.length, p.id).toBeGreaterThan(0);
    }
  });

  it('every object a part names is a mesh or an instanced cell set of the package', () => {
    const names = new Set([...first.manifest.meshes.map(m => m.name), ...Object.keys(first.manifest.arrays).filter(a => a.startsWith('cells:'))]);
    for (const p of first.manifest.parts) for (const o of p.objects) expect(names.has(o), `${p.id}: ${o}`).toBe(true);
  });

  it('the place descriptor carries the steps with their sources, links and the CA1 anchor', () => {
    const place = first.place;
    expect(place.points.ca1Anchor).toHaveLength(3);
    expect(place.timeline.steps).toHaveLength(5);
    for (const s of place.timeline.steps) { expect(s.sources.length, s.id).toBeGreaterThan(0); expect(s.sources.map(x => x.id), s.id).toEqual(s.sourceIds); }
    expect(place.timeline.steps[0].next).toBe('hippocampus/layers');
    expect(place.pkg).toBeUndefined();
  });
});

describe('decoded geometry matches what the generators make', () => {
  const rel = 2 ** -15;
  it('has a buffer for every mesh, texture and array', () => {
    expect(first.manifest.meshes.map(m => m.name)).toEqual(gen.meshes.map(m => m.name));
    expect(first.manifest.textures.map(t => t.name)).toEqual(gen.textures.map(t => t.name));
    expect(Object.keys(first.manifest.arrays)).toEqual(gen.arrays.map(a => a.name));
  });
  it('positions, uvs and arrays are within 2^-15 of their values; normals within 0.05 degrees; colours within 1/2000; triangles the same', () => {
    const close = (name, a, b, tol) => { expect(b.length, name).toBe(a.length); let worst = 0; for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]) - tol(a[i])); expect(worst, name).toBeLessThanOrEqual(0); };
    for (const m of gen.meshes) {
      const rec = first.manifest.meshes.find(x => x.name === m.name);
      close(`${m.name}.position`, m.position, decoded[rec.attributes.position], v => Math.abs(v) * rel);
      expect(Object.keys(rec.attributes).sort(), m.name).toEqual(['position', m.normal && 'normal', m.color && 'color', m.uv && 'uv'].filter(Boolean).sort());
      if (m.uv) close(`${m.name}.uv`, m.uv, decoded[rec.attributes.uv], v => Math.abs(v) * rel);
      if (m.color) close(`${m.name}.color`, m.color, decoded[rec.attributes.color], () => 1 / 2000);
      if (m.normal) {
        const out = decoded[rec.attributes.normal];
        expect(out.length, m.name).toBe(m.normal.length);
        let worst = 0;
        for (let i = 0; i < m.normal.length; i += 3) {
          const l = Math.hypot(m.normal[i], m.normal[i + 1], m.normal[i + 2]) || 1;
          const dot = (m.normal[i] * out[i] + m.normal[i + 1] * out[i + 1] + m.normal[i + 2] * out[i + 2]) / l;
          worst = Math.max(worst, Math.acos(Math.min(1, dot)) * 180 / Math.PI);
        }
        expect(worst, `${m.name}.normal`).toBeLessThan(0.05);
      }
      if (m.index) {
        const out = decoded[rec.index];
        expect(out.constructor, m.name).toBe(m.index.constructor);
        expect(out.length, m.name).toBe(m.index.length);
        const cyc = (a, b, c) => (a <= b && a <= c ? [a, b, c] : b <= c ? [b, c, a] : [c, a, b]).join(',');
        for (let t = 0; t < m.index.length; t += 3) if (cyc(out[t], out[t + 1], out[t + 2]) !== cyc(m.index[t], m.index[t + 1], m.index[t + 2])) expect.fail(`${m.name}: triangle ${t / 3} differs`);
      } else expect(rec.index, m.name).toBeUndefined();
      expect(rec.userData ?? null, m.name).toEqual(m.userData ?? null);
    }
    for (const a of gen.arrays) close(`array ${a.name}`, a.data, decoded[first.manifest.arrays[a.name]], v => Math.abs(v) * rel);
  });
  it('the cell sprites are exact; the two cut faces are WebP with exact alpha and a mean colour error under 3/255', () => {
    const faces = gen.textures.filter(t => t.codec === 'webp');
    expect(faces.map(t => t.name)).toEqual(['face:natural', 'face:nissl']);
    for (const t of gen.textures) {
      const rec = first.manifest.textures.find(x => x.name === t.name);
      expect([rec.width, rec.height]).toEqual([t.width, t.height]);
      const out = decoded[rec.buffer];
      expect(first.manifest.buffers.find(x => x.name === rec.buffer).codec, t.name).toBe(t.codec === 'webp' ? 'webp' : 'image');
      if (t.codec !== 'webp') { expect(Buffer.from(out).equals(Buffer.from(t.data)), t.name).toBe(true); continue; }
      let sum = 0, bad = 0;
      for (let i = 0; i < t.width * t.height; i++) { if (out[i * 4 + 3] !== t.data[i * 4 + 3]) bad++; for (let c = 0; c < 3; c++) sum += Math.abs(out[i * 4 + c] - t.data[i * 4 + c]); }
      expect(bad, `${t.name}: pixels whose alpha differs`).toBe(0);
      expect(sum / (t.width * t.height * 3), t.name).toBeLessThan(3);
    }
  });
});

describe('the graph join', () => {
  const node = (id, extra = {}) => ({ id, name: id.toUpperCase(), text: `text of ${id}`, sources: ['amaral-witter-1989'], xrefs: [['UBERON:0002421', 'hippocampal formation']], status: 'draft', ...extra });
  const graph = { place: 'fake', parts: [node('a', { body: 'hippocampus' }), node('b')] };
  it('takes name, text, body, sources and standard ids from the node, and the objects from the binding', () => {
    const out = joinParts('fake', [{ id: 'a', objects: ['x'] }, { id: 'b', objects: ['y'], noFade: true }], graph);
    expect(out.map(p => p.id)).toEqual(['a', 'b']);
    expect(out[0]).toMatchObject({ name: 'A', text: 'text of a', body: 'hippocampus', objects: ['x'], status: 'draft' });
    expect(out[0].sources[0]).toMatchObject({ id: 'amaral-witter-1989', cite: 'Amaral & Witter 1989' });
    expect(out[0].noFade).toBeUndefined(); expect(out[1].noFade).toBe(true); expect('body' in out[1]).toBe(false);
  });
  it('fails when a part has no node, a node has no part, an id repeats, the place differs or a source is unknown', () => {
    expect(() => joinParts('fake', [{ id: 'a', objects: [] }, { id: 'c', objects: [] }], graph)).toThrow(/part "c" has no node/);
    expect(() => joinParts('fake', [{ id: 'a', objects: [] }], graph)).toThrow(/node "b".*not a part/);
    expect(() => joinParts('fake', [{ id: 'a', objects: [] }, { id: 'a', objects: [] }], graph)).toThrow(/twice/);
    expect(() => joinParts('fake', [{ id: 'a', objects: [] }, { id: 'b', objects: [] }], { ...graph, place: 'other' })).toThrow(/says place "other"/);
    expect(() => joinParts('fake', [], undefined)).toThrow(/no part file/);
    expect(() => joinParts('fake', [{ id: 'a', objects: [] }], { place: 'fake', parts: [node('a', { sources: ['nobody-1900'] })] })).toThrow(/nobody-1900/);
  });
});
