// Snapshot of "Inside a neuron" (step k1 of the cell kit, plans/v1/kit-k1.md): what the place places and builds, recorded to
// __snapshots__/neuronCell.layout.json. It is the referee while the cell code moves into kit/cell/ (k2 to k4): nothing may move by more
// than 1e-6 µm and no count may change. Floats are rounded to 1e-6, long point sets are stored as a count and a sha256 of the rounded
// coordinates, order is kept wherever it is an index (pins, instances). To accept an intended change: UPDATE_SNAPSHOT=1 npx vitest run <this file>.
import { describe, it, expect } from 'vitest';
/* global process */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import * as kit from '../kit/index.js';
import { createRng } from '../rng.js';
import * as registry from '../registry.js';
import { vesicleStartY } from '../levels/transport/anchorMath.js';
import { LAYOUT, MITO_HOT, REF, MARKED, SPINE_AT, CROWD_N, TRANSPORT_CARGO, TRANSPORT_T, CONTENT_BRANCHES } from './neuronCell.js';

const FIXTURE = new URL('./__snapshots__/neuronCell.layout.json', import.meta.url);
const r6 = x => { const v = Math.round(x * 1e6) / 1e6; return Object.is(v, -0) ? 0 : v; };
const sha = nums => createHash('sha256').update(Array.from(nums, r6).join(',')).digest('hex').slice(0, 16);
const isNumArray = a => a.length > 0 && a.every(v => typeof v === 'number');
const flat = a => (Array.isArray(a) && a.length && Array.isArray(a[0]) ? a.flat(Infinity) : a);

// A plain-data copy with every float rounded; typed arrays, flat number arrays longer than 12 and point lists (arrays of [x, y, z]) over 12 points become { n, sha }.
function canon(v) {
  if (v === null || v === undefined) return v ?? null;
  if (typeof v === 'number') return r6(v);
  if (typeof v === 'string' || typeof v === 'boolean') return v;
  if (ArrayBuffer.isView(v)) return { n: v.length, sha: sha(v) };
  if (Array.isArray(v)) {
    if (isNumArray(v)) return v.length > 12 ? { n: v.length, sha: sha(v) } : v.map(r6);
    if (v.length > 12 && v.every(q => Array.isArray(q) && isNumArray(q))) return { points: v.length, sha: sha(flat(v)), lengths: sha(v.map(q => q.length)) };
    return v.map(canon);
  }
  if (typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) if (typeof v[k] !== 'function') o[k] = canon(v[k]);
    return o;
  }
  return undefined;
}

// the build: every mesh in the order of the scene, with its parts
function meshInfo(o) {
  const g = o.geometry, pos = g.attributes.position;
  const info = { name: o.name || null, kind: o.isInstancedMesh ? 'instanced' : o.isPoints ? 'points' : 'mesh', vertices: pos ? pos.count : 0, triangles: g.index ? g.index.count / 3 : pos ? pos.count / 3 : 0 };
  if (o.isPoints) info.triangles = 0;
  if (pos) info.positionHash = sha(pos.array);
  if (g.index) info.indexHash = createHash('sha256').update(Array.from(g.index.array).join(',')).digest('hex').slice(0, 16);
  if (o.isInstancedMesh) { info.instances = o.count; info.matrixHash = sha(o.instanceMatrix.array.slice(0, o.count * 16)); if (o.instanceColor) info.instanceColorHash = sha(o.instanceColor.array.slice(0, o.count * 3)); }
  if (g.attributes.color) info.vertexColorHash = sha(g.attributes.color.array);
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (m) info.material = { color: m.color ? '#' + m.color.getHexString() : null, opacity: r6(m.opacity), transparent: !!m.transparent };
  info.trianglesDrawn = info.triangles * (o.isInstancedMesh ? o.count : 1);
  return info;
}

function snapshot() {
  const place = registry.get('neuronCell');
  const b = place.build({ THREE, rng: createRng(place.id), kit, layer: null });
  const meshes = [];
  b.root.updateMatrixWorld(true);
  b.root.traverse(o => { if (o.isMesh || o.isPoints) meshes.push(o); });
  const rows = meshes.map(meshInfo);
  const parts = b.parts.map(p => {
    const ms = []; for (const o of p.objects) o.traverse(m => { if (m.isMesh || m.isPoints) ms.push(meshes.indexOf(m)); });
    return { id: p.id, name: p.name, meshes: ms, sources: (p.sources || []).map(s => s.cite) };
  });
  const L = LAYOUT;
  const layout = {};
  for (const k of ['stacks', 'mitos', 'lyso', 'vesicles', 'golgiVes', 'ser', 'mts', 'nfs', 'cargo']) layout[k] = canon(L[k]);
  layout.er2 = canon(L.er2);
  layout.crowd = canon(Object.fromEntries(Object.entries(L.crowd).filter(([, v]) => typeof v !== 'function')));
  const A = TRANSPORT_CARGO.anchor;
  const anchors = {
    MITO_HOT: canon(MITO_HOT), REF: canon(REF), MARKED: canon(MARKED), SPINE_AT: canon(SPINE_AT),
    CROWD_N, TRANSPORT_T, transportCargoIndex: TRANSPORT_CARGO.index, transportAnchor: canon(A), vesicleStartY: r6(vesicleStartY(A.radius * 1000)),
    contentBranches: CONTENT_BRANCHES.length,
  };
  const total = rows.reduce((s, r) => s + r.trianglesDrawn, 0);
  return { layout, build: { meshCount: rows.length, totalTriangles: total, totalInstances: rows.reduce((s, r) => s + (r.instances || 0), 0), meshes: rows, parts }, anchors };
}

describe('Inside a neuron: layout and build snapshot', () => {
  it('matches the committed fixture (every placed item to 1e-6 µm, every count)', () => {
    const snap = JSON.parse(JSON.stringify(snapshot()));
    if (process.env.UPDATE_SNAPSHOT || !existsSync(FIXTURE)) { writeFileSync(FIXTURE, JSON.stringify(snap, null, 1) + '\n'); }
    const want = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    // sections first, so a failure names the part that moved
    expect(snap.anchors).toEqual(want.anchors);
    for (const k of Object.keys(want.layout)) expect(snap.layout[k], 'layout.' + k).toEqual(want.layout[k]);
    expect(snap.build.parts).toEqual(want.build.parts);
    expect(snap.build.meshes).toEqual(want.build.meshes);
    expect(snap).toEqual(want);
  }, 180000);
});
