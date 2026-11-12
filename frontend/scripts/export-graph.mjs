// Exports the knowledge graph (src/knowledge/*) as plain files anyone can load from any language:
//   public/data/graph.json   { nodes: [...], edges: [...] }   for networkx, igraph, Cytoscape
//   public/data/nodes.csv    id,kind,label,status,doi,url       for spreadsheets and pandas
//   public/data/edges.csv    source,target,kind
// Nodes: source, model, step, place, part, xref (a standard id), body-page and disease-event (from the atlas index).
// Edges: next (step order; prev is its inverse and is not repeated), cites, modelled-by, located-in, part-of,
//        xref, described-by (part or place -> atlas body page), involves (disease event -> atlas body page).
// Deterministic (no dates), so the files change only when the knowledge changes. Runs as the `prebuild` step.
// Usage: node scripts/export-graph.mjs [--out=<dir>]
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const K = join(root, 'src/knowledge');
const outDir = resolve(process.argv.find(a => a.startsWith('--out='))?.slice(6) || join(root, 'public/data'));
const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
const PURL = id => `http://purl.obolibrary.org/obo/${id.replace(':', '_')}`;

const sources = readJson(join(K, 'sources.json'));
const parts = readJson(join(K, 'parts-index.json'));
const atlas = readJson(join(K, 'atlas-index.json'));
const models = [], results = {};
for (const f of readdirSync(join(K, 'models')).sort()) {
  const d = readJson(join(K, 'models', f));
  if (f.endsWith('.results.json')) results[d.model] = d; else models.push(d);
}
const stepFiles = readdirSync(join(K, 'steps')).sort().map(f => readJson(join(K, 'steps', f)));

const nodes = new Map(), edges = [], seen = new Set();
const node = (id, kind, label, props = {}) => { if (!nodes.has(id)) nodes.set(id, { id, kind, label, ...props }); };
const edge = (source, target, kind) => { const k = `${source}|${target}|${kind}`; if (!seen.has(k)) { seen.add(k); edges.push({ source, target, kind }); } };

for (const s of Object.values(sources).sort((a, b) => a.id.localeCompare(b.id))) {
  node(`source:${s.id}`, 'source', `${s.authors[0]}${s.authors.length > 1 ? ' et al.' : ''} (${s.year}) ${s.title}`, { type: s.type, authors: s.authors, title: s.title, container: s.container, year: s.year, volume: s.volume, pages: s.pages, doi: s.doi, url: s.url, verified: s.verified });
}
for (const m of models) {
  const res = results[m.id];
  node(`model:${m.id}`, 'model', m.name, {
    status: m.status, summary: m.summary, code: m.code, limits: m.limits,
    parameters: m.parameters.map(({ symbol, name, value, unit, source }) => ({ symbol, name, value, unit, source })),
    validation: m.validation.map(v => ({ id: v.id, claim: v.claim, target: v.target, tolerance: v.tolerance, test: v.test, pass: res?.results[v.id]?.pass ?? null, measured: res?.results[v.id]?.measured ?? null })),
  });
  for (const s of m.sources) edge(`model:${m.id}`, `source:${s}`, 'cites');
}
for (const p of parts.places) {
  node(`place:${p.id}`, 'place', p.name, { body: p.body });
  if (p.parent) edge(`place:${p.id}`, `place:${p.parent}`, 'part-of');
  for (const [x, label] of p.xrefs) { node(`xref:${x}`, 'xref', label, { url: PURL(x) }); edge(`place:${p.id}`, `xref:${x}`, 'xref'); }
  if (p.body) edge(`place:${p.id}`, `body-page:${p.body}`, 'described-by');
}
for (const p of parts.parts) {
  node(`part:${p.place}/${p.id}`, 'part', p.name, { body: p.body });
  edge(`part:${p.place}/${p.id}`, `place:${p.place}`, 'located-in');
  for (const [x, label] of p.xrefs) { node(`xref:${x}`, 'xref', label, { url: PURL(x) }); edge(`part:${p.place}/${p.id}`, `xref:${x}`, 'xref'); }
  if (p.body) edge(`part:${p.place}/${p.id}`, `body-page:${p.body}`, 'described-by');
}
for (const [id, b] of Object.entries(atlas.bodyPages)) node(`body-page:${id}`, 'body-page', b.name, { level: b.level, url: `/science#/part/${id}` });
for (const e of atlas.events) {
  node(`disease-event:${e.dz}/${e.id}`, 'disease-event', e.label, { disease: e.dzName, url: `/science#/disease/${e.dz}/node/${e.id}` });
  for (const b of e.parts) edge(`disease-event:${e.dz}/${e.id}`, `body-page:${b}`, 'involves');
}
for (const f of stepFiles) for (const s of f.steps) {
  node(`step:${s.id}`, 'step', s.title, { status: s.status });
  edge(`step:${s.id}`, `place:${f.place}`, 'located-in');
  if (s.next) edge(`step:${s.id}`, `step:${s.next}`, 'next');
  for (const m of s.models || []) edge(`step:${s.id}`, `model:${m}`, 'modelled-by');
  for (const src of s.sources || []) edge(`step:${s.id}`, `source:${src}`, 'cites');
}

const bad = edges.filter(e => !nodes.has(e.source) || !nodes.has(e.target));
if (bad.length) { console.error(`export-graph: ${bad.length} edge(s) point at a node that does not exist, e.g. ${JSON.stringify(bad[0])}`); process.exit(1); }

const list = [...nodes.values()];
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'graph.json'), JSON.stringify({
  format: 'daves-world-knowledge-graph', version: 1,
  note: 'Nodes and directed edges. A step\'s prev is the inverse of next and is not repeated. See src/knowledge/KNOWLEDGE.md.',
  nodes: list, edges,
}, null, 1) + '\n');
const csv = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
writeFileSync(join(outDir, 'nodes.csv'), ['id,kind,label,status,doi,url', ...list.map(n => [n.id, n.kind, n.label, n.status, n.doi, n.url].map(csv).join(','))].join('\n') + '\n');
writeFileSync(join(outDir, 'edges.csv'), ['source,target,kind', ...edges.map(e => [e.source, e.target, e.kind].map(csv).join(','))].join('\n') + '\n');
console.log(`knowledge graph: ${list.length} nodes, ${edges.length} edges -> ${outDir}`);
