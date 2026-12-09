// The pure part of baseline.mjs: which places a baseline set is stale for. No Chrome, no git, no file reading here (the caller passes
// them in), so the rule is testable with two fake commits and a file list (baseline.test.js).
//
// A place's shots depend on: its own code (a packaged level's folder levels/<id>/, or its places/<file>.js), the package hash of a
// packaged level, and the shared code every place draws with (kit/, engine/, engine.js, the page, the panels, ...). A change to the
// shared code makes every place stale.

export const SHOOT_VERSION = 1;   // bump when the way shots are taken changes (size, steps, looks, clock freeze): every stored set is then stale

const EX = 'frontend/src/lib/explorer/';

// the files under places/ of the places that are not packaged levels (a packaged level's code is the folder levels/<id>/)
export const PLACE_FILES = {
  brain: ['places/brain.js'], neurons: ['places/neurons.js'], neuron: ['places/neuron.js'], dendrite: ['places/dendrite.js'],
  synapse: ['places/synapse.js'], actionPotential: ['places/actionPotential.js'], membrane: ['places/membrane.js'], ampa: ['places/ampa.js'],
  neuronCell: ['places/neuronCell.js'],
};
// the places that are baked level packages: their id is a key of levels/levels.json
export const PACKAGED = ['chromatin', 'dna', 'hippocampus', 'mitochondrion', 'nucleosome', 'nucleus', 'transport'];
export const ALL_PLACES = [...Object.keys(PLACE_FILES), ...PACKAGED].sort();

const isTest = f => /\.test\.js$/.test(f);
// not code that changes a picture: docs, plans, the tracker, tests, the other places' own folders are handled per place
const NOT_SHOOTING = /^(docs|plans|tracker|pins)\/|^(ROADMAP|SPEC|KNOWLEDGE)\.md$|^tracker\.json$|^levels\/levels\.json$/;

// 'shared' (a change makes every place stale), a place id (that place only), or null (changes no picture)
export function classify(file) {
  if (isTest(file)) return null;
  if (file.startsWith(EX)) {
    const r = file.slice(EX.length);
    if (NOT_SHOOTING.test(r)) return null;
    if (r.startsWith('levels/')) {
      const id = r.split('/')[1];
      return PACKAGED.includes(id) ? id : 'shared';   // levels/bake.js, loader.js, format.js ... feed every package
    }
    if (r.startsWith('places/')) {
      for (const [id, files] of Object.entries(PLACE_FILES)) if (files.includes(r)) return id;
      return /^places\/(__snapshots__)/.test(r) ? null : 'shared';   // places/index.js, layout.js ...
    }
    return 'shared';   // kit/, engine/, engine.js, labels, nav, transition, timeline, registry ...
  }
  if (file.startsWith('frontend/src/components/explorer/') || file === 'frontend/src/pages/BodyExplorer.jsx' || file === 'frontend/src/index.css') return 'shared';
  if (file === 'frontend/index.html' || file === 'frontend/vite.config.js' || file === 'frontend/package.json') return 'shared';
  return null;
}

// Returns { <place>: reason } for every stale place (an empty object: nothing is stale).
//   places     ids to judge
//   stored     { <place>: { commit, hash, size, shootVersion } | null }  the baseline.json of each place (null: none)
//   hashes     { <place>: package hash }  from levels.json (packaged places only)
//   size       the size asked for
//   detail     'low' | 'full' (the ?detail budget the shots are taken with)
//   changedSince(commit) -> files (repo-relative) changed between that commit and the code in hand, or null when the commit is unknown
export function stalePlaces({ places, stored, hashes, size, detail = 'low', changedSince }) {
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
    const shared = files.find(f => classify(f) === 'shared');
    if (shared) { out[id] = `shared code changed (${shared.replace(EX, '')})`; continue; }
    const own = files.find(f => classify(f) === id);
    if (own) out[id] = `place code changed (${own.replace(EX, '')})`;
  }
  return out;
}
