// The pure part of baseline.mjs: which places a baseline set is stale for. No Chrome, no git, no file reading here (the caller passes
// them in), so the rule is testable with two fake commits, a file list and a fake import graph (baseline.test.js).
//
// A place's shots depend on the files it imports, transitively (scripts/import-graph.mjs): its place file, or for a packaged level the
// files of its folder levels/<id>/ other than bake.js (the baked output is judged by the package hash), and what they import. The
// engine and the code every place goes through (engine.js and what it imports, places/index.js, levels/loader.js ...) is "shared": a
// change there makes every place stale. The page and the panels are not in any set: shots show the 3D view only (overlays hidden).

export const SHOOT_VERSION = 2;   // bump when the way shots are taken changes (size, steps, looks, clock freeze, overlays): every stored set is then stale

import { buildGraph, closure } from './import-graph.mjs';

const SRC = 'frontend/src/';
const EX = SRC + 'lib/explorer/';
const X = 'lib/explorer/';   // the same, relative to src/ (the graph's paths)

// the files under places/ of the places that are not packaged levels (a packaged level's code is the folder levels/<id>/)
export const PLACE_FILES = {
  brain: ['places/brain.js'], neurons: ['places/neurons.js'], neuron: ['places/neuron.js'], dendrite: ['places/dendrite.js'],
  synapse: ['places/synapse.js'], actionPotential: ['places/actionPotential.js'], membrane: ['places/membrane.js'], ampa: ['places/ampa.js'],
  neuronCell: ['places/neuronCell.js'],
};
// the places that are baked level packages: their id is a key of levels/levels.json
export const PACKAGED = ['chromatin', 'dna', 'hippocampus', 'mitochondrion', 'nucleosome', 'nucleus', 'transport'];
export const ALL_PLACES = [...Object.keys(PLACE_FILES), ...PACKAGED].sort();

// a change to any of these makes every place stale (how the shots are taken, how the app is built)
export const EVERYTHING = ['frontend/package.json', 'frontend/vite.config.js', 'frontend/index.html', 'frontend/scripts/shoot-steps.mjs'];

const isTest = f => /\.test\.(js|jsx)$/.test(f);
// not code that changes a picture: docs, plans, the tracker, the knowledge text (it is shown in panels), levels.json (the hash judges it)
const NOT_SHOOTING = /^(docs|plans|tracker|pins)\/|^(ROADMAP|SPEC|KNOWLEDGE)\.md$|^tracker\.json$|^levels\/levels\.json$/;

const BARRELS = [X + 'kit/index.js'];
const isBake = r => /^levels\/[^/]+\/bake[^/]*\.js$/.test(r);

// graph: Map of paths relative to src/ -> imported files (buildGraph). Returns { shared: Set, places: { id: Set } } of repo-relative paths.
export function placeDeps(graph) {
  const keys = [...graph.keys()];
  const placeFiles = new Set(), entries = {};
  for (const id of ALL_PLACES) {
    entries[id] = PACKAGED.includes(id)
      ? keys.filter(k => k.startsWith(`${X}levels/${id}/`) && !isBake(k.slice(X.length)))
      : (PLACE_FILES[id] || []).map(f => X + f);
    for (const f of entries[id]) placeFiles.add(f);
  }
  // the shared set: what the engine imports, without going through a place file (places/index.js itself is shared: it lists the places)
  // kit/index.js is a barrel the engine only reads disposeObject from (kit/dispose.js): not followed, or the whole kit would be shared
  const barred = new Map([...graph].map(([f, deps]) => [f, BARRELS.includes(f) ? [] : deps.filter(d => !placeFiles.has(d))]));
  const shared = closure(barred, [X + 'engine.js', X + 'kit/dispose.js']);
  for (const f of placeFiles) shared.delete(f);
  const out = { shared: new Set([...shared].map(f => SRC + f)), places: {} };
  for (const id of ALL_PLACES) out.places[id] = new Set([...closure(graph, entries[id])].filter(f => !shared.has(f)).map(f => SRC + f));
  out.known = new Set(keys.map(f => SRC + f));
  return out;
}
export const depsOf = files => placeDeps(buildGraph(files));

// 'all' (every place is stale), a list of place ids, or null (no picture changes)
export function affects(file, deps) {
  if (EVERYTHING.includes(file)) return 'all';
  if (isTest(file)) return null;
  if (file.startsWith(EX)) {
    const r = file.slice(EX.length);
    if (NOT_SHOOTING.test(r) || r.startsWith('places/__snapshots__')) return null;
    if (deps.shared.has(file)) return 'all';
    const ids = ALL_PLACES.filter(id => deps.places[id].has(file) || (PACKAGED.includes(id) && r.startsWith(`levels/${id}/`) && !isBake(r)));
    if (ids.length) return ids;
    // a file the graph does not know (deleted, renamed away): code that was there may have fed anything
    if (!deps.known.has(file) && /\.(js|json)$/.test(file)) return 'all';
  }
  return null;
}

// Returns { <place>: reason } for every stale place (an empty object: nothing is stale).
//   places     ids to judge
//   stored     { <place>: { commit, hash, size, shootVersion } | null }  the baseline.json of each place (null: none)
//   hashes     { <place>: package hash }  from levels.json (packaged places only)
//   size       the size asked for
//   detail     'low' | 'full' (the ?detail budget the shots are taken with)
//   deps       placeDeps(graph) of the code in hand
//   changedSince(commit) -> files (repo-relative) changed between that commit and the code in hand, or null when the commit is unknown
export function stalePlaces({ places, stored, hashes, size, detail = 'low', deps, changedSince }) {
  const out = {}, cache = new Map();
  const changed = c => { if (!cache.has(c)) cache.set(c, changedSince(c)); return cache.get(c); };
  for (const id of places) {
    const b = stored[id];
    if (!b) { out[id] = 'no baseline'; continue; }
    if (b.size !== size) { out[id] = `baseline is for ${b.size}, not ${size}`; continue; }
    if ((b.detail || 'low') !== detail) { out[id] = `baseline is detail=${b.detail}, not ${detail}`; continue; }
    if (b.shootVersion !== SHOOT_VERSION) { out[id] = `shoot script version ${b.shootVersion} -> ${SHOOT_VERSION}`; continue; }
    if (PACKAGED.includes(id) && b.hash !== hashes[id]) { out[id] = `package hash ${b.hash} -> ${hashes[id]}`; continue; }
    const files = changed(b.commit);
    if (files === null) { out[id] = `stored commit ${String(b.commit).slice(0, 8)} is unknown`; continue; }
    let why = null;
    for (const f of files) {
      const a = affects(f, deps);
      if (a === 'all') { why = `${deps.shared.has(f) ? 'shared code' : 'the shoot setup'} changed (${f.replace(EX, '').replace('frontend/', '')})`; break; }
      if (a && a.includes(id)) { why = `place code changed (${f.replace(EX, '')})`; break; }
    }
    if (why) out[id] = why;
  }
  return out;
}
