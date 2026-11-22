// The knowledge checker: pure functions that return a list of problems (empty means all is well).
// knowledge.test.js runs it on the real data, and on deliberately broken copies to show each rule bites.
// Rules (KNOWLEDGE.md): no dangling id (source, model, step, place, part, body page); no missing source;
// every parameter has a unit and a source; every `next` has the matching `prev` (and the other way round);
// every step names a place and a step that exist; every validation test name exists in its test file;
// every part of a level package has a node in parts/<place>.json and every node there is a part of the package.

const ID = /^[a-z0-9][a-z0-9-]*$/;
const STATUS = ['draft', 'sourced', 'reviewed'];
const XREF = /^(UBERON|CL|GO|CHEBI|MONDO|PR):\d+$/;

// the names of the describe() and it() blocks in a test file
export function testNames(text) {
  const grab = re => [...text.matchAll(re)].map(m => m[2].replace(/\\(['"\\])/g, '$1'));
  return { suites: grab(/describe\((['"`])((?:\\.|(?!\1).)*)\1/g), tests: grab(/\bit\((['"`])((?:\\.|(?!\1).)*)\1/g) };
}

// data: { sources, models: [model], results: {modelId: results}, stepFiles: [{place, steps}],
//         places: { id: { steps: [{id,title}] , parent } }, parts: [{place,id,body}], atlas: {bodyPages, events},
//         partFiles: [{place, parts: [node]}], packages: { placeId: manifest } (the packaged levels),
//         testFiles: { path: text }, fileExists(path) }
export function check(data) {
  const out = [];
  const bad = msg => out.push(msg);
  const { sources, models, stepFiles, places, parts, atlas, partFiles = [], packages = {} } = data;
  const model = new Map(models.map(m => [m.id, m]));

  // sources
  for (const [key, s] of Object.entries(sources)) {
    if (s.id !== key) bad(`source ${key}: id is ${s.id}`);
    if (!ID.test(key)) bad(`source ${key}: ids are lower-case words joined by hyphens`);
    for (const f of ['type', 'authors', 'title', 'year']) if (!s[f] || (Array.isArray(s[f]) && !s[f].length)) bad(`source ${key}: missing ${f}`);
    if (s.type === 'article' && !s.doi) bad(`source ${key}: an article needs a DOI`);
    if (s.doi && !/^10\.\d{4,9}\/\S+$/.test(s.doi)) bad(`source ${key}: malformed DOI ${s.doi}`);
    if (s.type === 'book' && s.doi) bad(`source ${key}: a book has no DOI`);
    if (s.verified && !/^\d{4}-\d{2}-\d{2}$/.test(s.verified)) bad(`source ${key}: verified must be a date`);
    if (s.type === 'article' && !s.verified) bad(`source ${key}: an article must be verified (or be removed)`);
  }
  const hasSource = id => !!sources[id];

  // models
  for (const m of models) {
    const at = `model ${m.id}`;
    if (!ID.test(m.id)) bad(`${at}: bad id`);
    if (!STATUS.includes(m.status)) bad(`${at}: status must be one of ${STATUS.join(', ')}`);
    if (!m.code || !data.fileExists(m.code)) bad(`${at}: code file ${m.code} does not exist`);
    if (!m.tests || !data.fileExists(m.tests)) bad(`${at}: test file ${m.tests} does not exist`);
    if (!Array.isArray(m.limits) || !m.limits.length) bad(`${at}: it must say what it leaves out (limits)`);
    for (const s of m.sources || []) if (!hasSource(s)) bad(`${at}: source ${s} is not in the registry`);
    const sym = new Set();
    for (const p of m.parameters || []) {
      if (sym.has(p.symbol)) bad(`${at}: parameter ${p.symbol} appears twice`);
      sym.add(p.symbol);
      if (p.value === undefined || p.value === null || p.value === '') bad(`${at}: parameter ${p.symbol} has no value`);
      if (!p.unit) bad(`${at}: parameter ${p.symbol} has no unit`);
      if (!p.source) bad(`${at}: parameter ${p.symbol} has no source`);
      else if (!hasSource(p.source)) bad(`${at}: parameter ${p.symbol}: source ${p.source} is not in the registry`);
    }
    for (const e of m.equations || []) {
      if (!e.latex) bad(`${at}: equation ${e.id} has no LaTeX`);
      if (!e.where || !e.where.length) bad(`${at}: equation ${e.id} defines none of its symbols`);
      if (e.source && !hasSource(e.source)) bad(`${at}: equation ${e.id}: source ${e.source} is not in the registry`);
    }
    const names = data.testFiles[m.tests] ? testNames(data.testFiles[m.tests]) : null;
    const vids = new Set();
    for (const v of m.validation || []) {
      if (vids.has(v.id)) bad(`${at}: validation ${v.id} appears twice`);
      vids.add(v.id);
      for (const f of ['claim', 'target', 'tolerance', 'test', 'suite']) if (!v[f]) bad(`${at}: validation ${v.id} has no ${f}`);
      if (v.result !== undefined) bad(`${at}: validation ${v.id}: results are written by the tests, never typed in`);
      if (v.source && !hasSource(v.source)) bad(`${at}: validation ${v.id}: source ${v.source} is not in the registry`);
      if (names) {
        if (!names.tests.includes(v.test)) bad(`${at}: validation ${v.id}: no test named "${v.test}" in ${m.tests}`);
        if (!names.suites.includes(v.suite)) bad(`${at}: validation ${v.id}: no test suite named "${v.suite}" in ${m.tests}`);
      }
    }
    const res = data.results[m.id];
    if (!res) bad(`${at}: no results file (run npm run knowledge:results)`);
    else {
      for (const id of vids) if (!res.results[id]) bad(`${at}: results file has no entry for validation ${id} (run npm run knowledge:results)`);
      for (const id of Object.keys(res.results)) if (!vids.has(id)) bad(`${at}: results file has an entry for unknown validation ${id}`);
    }
  }

  // steps
  const stepById = new Map();
  for (const f of stepFiles) for (const s of f.steps) {
    if (stepById.has(s.id)) bad(`step ${s.id} is defined twice`);
    stepById.set(s.id, { ...s, file: f.place });
  }
  for (const f of stepFiles) {
    const place = places[f.place];
    if (!place) { bad(`step file ${f.place}.json: there is no place ${f.place}`); continue; }
    const have = new Set(f.steps.map(s => s.id));
    for (const ps of place.steps) if (!have.has(`${f.place}/${ps.id}`)) bad(`place ${f.place}: step ${ps.id} is missing from steps/${f.place}.json`);
    for (const s of f.steps) {
      const [pid, sid] = [s.id.slice(0, s.id.indexOf('/')), s.id.slice(s.id.indexOf('/') + 1)];
      if (pid !== f.place) bad(`step ${s.id} is in the file for place ${f.place}`);
      const real = place.steps.find(x => x.id === sid);
      if (!real) bad(`step ${s.id}: place ${f.place} has no step ${sid}`);
      else if (real.title !== s.title) bad(`step ${s.id}: title "${s.title}" differs from the place's "${real.title}"`);
      if (!STATUS.includes(s.status)) bad(`step ${s.id}: status must be one of ${STATUS.join(', ')}`);
      for (const k of ['prev', 'next']) {
        if (!s[k]) continue;
        const o = stepById.get(s[k]);
        if (!o) { bad(`step ${s.id}: ${k} ${s[k]} does not exist`); continue; }
        const back = k === 'next' ? 'prev' : 'next';
        if (o[back] !== s.id) bad(`step ${s.id}: ${k} is ${s[k]}, but that step's ${back} is ${o[back] || 'empty'}`);
      }
      for (const mid of s.models || []) if (!model.has(mid)) bad(`step ${s.id}: model ${mid} does not exist`);
      for (const src of s.sources || []) if (!hasSource(src)) bad(`step ${s.id}: source ${src} is not in the registry`);
      if (s.status === 'sourced' && !(s.sources || []).length) bad(`step ${s.id}: "sourced" but cites nothing`);
    }
  }

  // places, parts and the atlas
  const placeIds = new Set(Object.keys(places));
  for (const [id, p] of Object.entries(places)) if (p.parent && !placeIds.has(p.parent)) bad(`place ${id}: parent ${p.parent} does not exist`);
  for (const p of parts) {
    if (!placeIds.has(p.place)) bad(`part ${p.place}/${p.id}: place does not exist`);
    if (p.body && !atlas.bodyPages[p.body]) bad(`part ${p.place}/${p.id}: body page ${p.body} is not in the atlas`);
  }
  for (const [id, p] of Object.entries(places)) if (p.body && !atlas.bodyPages[p.body]) bad(`place ${id}: body page ${p.body} is not in the atlas`);

  // part files (parts/<place>.json) and the level packages they belong to
  const fileOf = new Map();
  for (const f of partFiles) {
    fileOf.set(f.place, f);
    if (!placeIds.has(f.place)) bad(`part file ${f.place}.json: there is no place ${f.place}`);
    else if (!packages[f.place]) bad(`part file ${f.place}.json: place ${f.place} has no level package`);
    const seen = new Set();
    for (const p of f.parts) {
      const at = `part ${f.place}/${p.id}`;
      if (seen.has(p.id)) bad(`${at}: defined twice in parts/${f.place}.json`);
      seen.add(p.id);
      if (!ID.test(p.id)) bad(`${at}: bad id`);
      if (!STATUS.includes(p.status)) bad(`${at}: status must be one of ${STATUS.join(', ')}`);
      if (p.body && !atlas.bodyPages[p.body]) bad(`${at}: body page ${p.body} is not in the atlas`);
      for (const src of p.sources || []) if (!hasSource(src)) bad(`${at}: source ${src} is not in the registry`);
      for (const [x] of p.xrefs || []) if (!XREF.test(x)) bad(`${at}: malformed standard id ${x}`);
    }
  }
  for (const [placeId, m] of Object.entries(packages)) {
    const f = fileOf.get(placeId);
    if (!f) { bad(`level package ${placeId}: there is no part file parts/${placeId}.json`); continue; }
    const have = new Set(m.parts.map(p => p.id)), nodes = new Set(f.parts.map(p => p.id));
    for (const id of have) if (!nodes.has(id)) bad(`level package ${placeId}: part ${id} has no node in parts/${placeId}.json`);
    for (const id of nodes) if (!have.has(id)) bad(`part ${placeId}/${id}: the node is not a part of the level package`);
  }
  for (const e of atlas.events) for (const b of e.parts) if (!atlas.bodyPages[b]) bad(`atlas event ${e.dz}/${e.id}: body page ${b} does not exist`);
  return out;
}
