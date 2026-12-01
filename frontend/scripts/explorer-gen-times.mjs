// How long each explorer level package takes to generate in Node, whole and (where the code lets us isolate it) per instance.
// Phase 0 of plans/PLAN-free-exploration.md: these numbers decide which links can be generated at run time in a Web Worker.
// READ-ONLY: it writes nothing to the repository or to the packages (bakeLevel() returns the encoded package, it does not save it).
// Run with vite-node (the generators import three.js and the level bake imports Vite's glob):
//   npx vite-node scripts/explorer-gen-times.mjs [--only=id,id] [--reps=3]
// Prints a markdown table. "cold" is the first call in this process (includes JIT warm-up and lazy memos such as the chromatin
// chain); "warm" is the median of later calls. Module evaluation (for example MITO_MODEL, built when anchor.js is imported) is not
// counted. The packages run in this order in one process, so a memo built by an earlier package is already there for a later one.
import { performance } from 'node:perf_hooks';
import { bakeLevel } from '../src/lib/explorer/levels/bake.js';

const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1];
const ORDER = ['hippocampus', 'transport', 'mitochondrion', 'nucleus', 'chromatin', 'nucleosome', 'dna'];
const only = arg('only') ? arg('only').split(',') : ORDER;
const REPS = Number(arg('reps') || 3);

const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
// time fn once (cold), then up to REPS more times (fewer when the first call is slow); returns { cold, warm } in ms
async function time(fn) {
  let t = performance.now();
  await fn();
  const cold = performance.now() - t;
  const reps = cold > 4000 ? 1 : REPS, runs = [];
  for (let i = 0; i < reps; i++) { t = performance.now(); await fn(); runs.push(performance.now() - t); }
  return { cold, warm: median(runs), reps };
}
const ms = x => (x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${x.toFixed(0)} ms`);
const cell = r => `${ms(r.cold)} / ${ms(r.warm)}`;

const rows = [];
const notes = [];
const gen = id => import(`../src/lib/explorer/levels/${id}/bake.js`);

for (const id of only) {
  const row = { id, generate: null, bake: null, parts: [] };
  const mod = await gen(id);
  // the isolated parts, measured before the whole generate() so that "cold" means cold for them too where they stand alone
  if (id === 'mitochondrion') {
    const { mitoModelOf } = await import('../src/lib/explorer/places/neuronCell.js');
    const { MITO_ANCHOR } = await import('../src/lib/explorer/levels/mitochondrion/anchor.js');
    row.parts.push(['model (one mitochondrion: outline and cristae)', await time(() => mitoModelOf(MITO_ANCHOR.index))]);
    row.parts.push(['layerData("healthy") (meshes, synthase, complexes, matrix things, cut lines; no shared molecules, no porins, no encoding)', await time(() => mod.layerData('healthy'))]);
    row.parts.push(['layerData("ad") (Alzheimer layer, not needed for a healthy-only instance)', await time(() => mod.layerData('ad'))]);
  }
  if (id === 'nucleus') {
    row.parts.push(['layerData("healthy") (envelope shells, lamina, pores, folds; no section texture, no encoding)', await time(() => mod.layerData('healthy'))]);
  }
  if (id === 'chromatin') {
    const anchor = await import('../src/lib/explorer/levels/chromatin/anchor.js');
    const t = performance.now(); anchor.getChain(); const cold = performance.now() - t;   // memoised: only the first call does the work
    row.parts.push(['getChain() (the whole chain: up to 3300 nucleosomes; memoised, so cold only)', { cold, warm: NaN }]);
    row.parts.push(['coreMesh() + wrapMesh() (octamer and wrapped DNA: identical for every nucleosome, shareable)', await time(() => { mod.coreMesh(); mod.wrapMesh(); })]);
    row.parts.push(['build() (chain window, nucleosome meshes, linkers, envelope; healthy only, no encoding)', await time(() => mod.build())]);
  }
  if (id === 'nucleosome') {
    const chrom = await import('../src/lib/explorer/levels/chromatin/bake.js');
    row.parts.push(['coreMesh() + wrapMesh() (the part that is identical for every nucleosome)', await time(() => { chrom.coreMesh(); chrom.wrapMesh(); })]);
    row.parts.push(['build() (whole scene, healthy only, no encoding)', await time(() => mod.build())]);
  }
  if (id === 'dna') {
    row.parts.push(['model() (the 44 bp helix: dnaAlong; the per-instance sequence and path)', await time(() => mod.model())]);
    row.parts.push(['build() (atoms, bonds, groove, faded continuation; no encoding)', await time(() => mod.build())]);
  }
  if (id === 'transport') notes.push('transport: the generator exports only generate(), so the per-instance part (a straight microtubule piece and placements) cannot be separated from the motor blobs without editing it; the whole generate() is an upper bound.');
  if (id === 'hippocampus') notes.push('hippocampus: stays baked (WebP cut faces); only the whole numbers matter.');
  row.generate = await time(() => mod.generate());
  row.bake = await time(() => bakeLevel(id));
  rows.push(row);
  console.error(`done ${id}`);
}

const out = [];
out.push('| package | generate() cold / warm | bakeLevel() cold / warm (generate + join + encode + input hash, nothing written) |');
out.push('|---|---|---|');
for (const r of rows) out.push(`| ${r.id} | ${cell(r.generate)} | ${cell(r.bake)} |`);
out.push('');
out.push('| package | isolated part | cold / warm |');
out.push('|---|---|---|');
for (const r of rows) for (const [name, t] of r.parts) out.push(`| ${r.id} | ${name} | ${Number.isNaN(t.warm) ? ms(t.cold) + ' (first call only)' : cell(t)} |`);
out.push('');
for (const n of notes) out.push(`- ${n}`);
console.log(out.join('\n'));
