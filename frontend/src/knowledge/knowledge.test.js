// The knowledge checker, run on the real data (and on broken copies, to show every rule bites),
// plus the freshness of the generated files and the graph export. Format and rules: KNOWLEDGE.md.
/* global process */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { levelManifests, loadLevelsForNode } from '../lib/explorer/levels/node.js';
import * as registry from '../lib/explorer/registry.js';
import '../lib/explorer/places/index.js';
import { sources, models, results, stepFileList, resolveCite, getSource, attachKnowledge } from './index.js';
import { check, testNames } from './check.js';
import { buildAll } from './buildPartsIndex.js';
import PARTS from './parts-index.json';
import ATLAS from './atlas-index.json';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FRONTEND = fileURLToPath(new URL('../../', import.meta.url));
const modelList = Object.values(models);
const testFiles = Object.fromEntries(modelList.map(m => [m.tests, existsSync(join(REPO, m.tests)) ? readFileSync(join(REPO, m.tests), 'utf8') : null]));
const partFileList = Object.values(import.meta.glob('./parts/*.json', { eager: true, import: 'default' }));
await loadLevelsForNode();   // packaged levels build from their baked files
const manifests = await levelManifests();
const placesNow = Object.fromEntries(registry.all().map(p => [p.id, { parent: p.parent || null, body: p.body || null, steps: (p.timeline?.steps || []).map(s => ({ id: s.id, title: s.title })) }]));

const real = () => ({
  sources: structuredClone(sources), models: structuredClone(modelList), results: structuredClone(results), stepFiles: structuredClone(stepFileList),
  places: structuredClone(placesNow), parts: structuredClone(PARTS.parts), atlas: structuredClone(ATLAS),
  partFiles: structuredClone(partFileList), packages: structuredClone(manifests),
  testFiles, fileExists: p => existsSync(join(REPO, p)),
});

describe('the knowledge files', () => {
  it('pass every rule of the checker', () => {
    expect(check(real())).toEqual([]);
  });

  it('every citation in the place files resolves to a source in the registry, with its DOI', () => {
    const { cites } = buildAll();
    const unresolved = cites.filter(c => !resolveCite(c.cite)).map(c => `${c.where}: ${c.cite.cite}`);
    expect(unresolved).toEqual([]);
    for (const c of cites) { const s = getSource(resolveCite(c.cite)); if (s.type === 'article') expect(s.doi, s.id).toBeTruthy(); }
  }, 60000);   // builds every place; slow when the machine is busy

  it('the places read their step links and models from the step files, not from their own code', () => {
    for (const f of stepFileList) {
      const steps = registry.get(f.place).timeline.steps;
      for (const s of f.steps) {
        const live = steps.find(x => `${f.place}/${x.id}` === s.id);
        expect(live.prev ?? null, s.id).toBe(s.prev ?? null);
        expect(live.next ?? null, s.id).toBe(s.next ?? null);
        expect(live.models ?? [], s.id).toEqual(s.models ?? []);
      }
    }
    expect(attachKnowledge('nowhere', [{ id: 'x' }])).toEqual([{ id: 'x' }]);
  });

  it('the sources a step file lists match the citations the place carries for that step', () => {
    for (const f of stepFileList) {
      const steps = registry.get(f.place).timeline.steps;
      for (const s of f.steps) {
        const live = steps.find(x => `${f.place}/${x.id}` === s.id);
        const fromPlace = [...new Set((live.sources || []).map(resolveCite))].sort();
        expect(fromPlace, s.id).toEqual([...s.sources].sort());
      }
    }
  });

  it('the chain runs two ways between the synapse and the action potential', () => {
    const all = Object.fromEntries(stepFileList.flatMap(f => f.steps).map(s => [s.id, s]));
    expect(all['actionPotential/rest'].prev).toBe('synapse/ap');
    expect(all['synapse/ap'].next).toBe('actionPotential/rest');
    expect(all['actionPotential/travel'].next).toBe('synapse/ca-in');
    expect(all['synapse/ca-in'].prev).toBe('actionPotential/travel');
  });

  it('the generated parts index is up to date (run npm run knowledge:parts)', () => {
    expect(JSON.parse(JSON.stringify(buildAll().index))).toEqual(PARTS);
  }, 60000);   // builds every place, including the whole neuron mesh: slow when the suite runs in parallel
});

describe('the checker catches each kind of mistake', () => {
  const broken = (mutate, expected) => {
    const d = real(); mutate(d);
    const problems = check(d);
    expect(problems.some(p => expected.test(p)), `${expected}: ${problems.join(' | ')}`).toBe(true);
  };
  const hh = d => d.models.find(m => m.id === 'hodgkin-huxley');
  const step = (d, id) => d.stepFiles.flatMap(f => f.steps).find(s => s.id === id);

  it('a dangling source id', () => broken(d => { hh(d).sources.push('nobody-1900'); }, /nobody-1900 is not in the registry/));
  it('a missing source on a step', () => broken(d => { step(d, 'actionPotential/rest').sources.push('nobody-1900'); }, /step actionPotential\/rest: source nobody-1900/));
  it('a parameter without a unit', () => broken(d => { delete hh(d).parameters[0].unit; }, /has no unit/));
  it('a parameter without a source', () => broken(d => { hh(d).parameters[0].source = null; }, /has no source/));
  it('a next without the matching prev', () => broken(d => { step(d, 'actionPotential/threshold').prev = null; }, /that step's prev is empty/));
  it('a prev without the matching next', () => broken(d => { step(d, 'actionPotential/rise').next = 'actionPotential/travel'; }, /does not match|that step's prev is/));
  it('a dangling step id', () => broken(d => { step(d, 'actionPotential/rest').next = 'actionPotential/nope'; }, /does not exist/));
  it('a step whose place does not exist', () => broken(d => { d.stepFiles[0].place = 'nowhere'; }, /there is no place nowhere/));
  it('a step whose step id the place does not have', () => broken(d => { step(d, 'actionPotential/rest').id = 'actionPotential/ghost'; }, /place actionPotential has no step ghost/));
  it('a dangling model id', () => broken(d => { step(d, 'actionPotential/rest').models.push('no-such-model'); }, /model no-such-model does not exist/));
  it('a validation entry whose test does not exist', () => broken(d => { hh(d).validation[0].test = 'a test nobody wrote'; }, /no test named "a test nobody wrote"/));
  it('a typed-in validation result', () => broken(d => { hh(d).validation[0].result = 'pass'; }, /never typed in/));
  it('a part whose body page is not in the atlas', () => broken(d => { d.parts[0].body = 'no_such_page'; }, /body page no_such_page is not in the atlas/));
  it('a place whose parent does not exist', () => broken(d => { d.places.synapse.parent = 'nowhere'; }, /parent nowhere does not exist/));
  it('an article without a DOI', () => broken(d => { delete d.sources['hodgkin-huxley-1952'].doi; }, /an article needs a DOI/));
  it('a validation results file that is out of date', () => broken(d => { delete d.results['hodgkin-huxley'].results['spike-peak']; }, /no entry for validation spike-peak/));

  const hipParts = d => d.partFiles.find(f => f.place === 'hippocampus');   // (the part files are in file-name order: dna comes before hippocampus)
  const partNode = (d, id) => hipParts(d).parts.find(p => p.id === id);
  it('a part of a level package with no node in its part file', () => broken(d => { hipParts(d).parts = hipParts(d).parts.filter(p => p.id !== 'ca1'); }, /part ca1 has no node in parts\/hippocampus.json/));
  it('a node in a part file that is not a part of the package', () => broken(d => { hipParts(d).parts.push({ id: 'ghost', name: 'Ghost', text: 'x', sources: [], xrefs: [], status: 'draft' }); }, /part hippocampus\/ghost: the node is not a part of the level package/));
  it('a part node citing a source that is not in the registry', () => broken(d => { partNode(d, 'ca1').sources.push('nobody-1900'); }, /part hippocampus\/ca1: source nobody-1900 is not in the registry/));
  it('a part node with a malformed standard id', () => broken(d => { partNode(d, 'ca1').xrefs.push(['UBERON-1', 'x']); }, /part hippocampus\/ca1: malformed standard id UBERON-1/));
  it('a part file for a place that does not exist', () => broken(d => { hipParts(d).place = 'nowhere'; }, /part file nowhere.json: there is no place nowhere/));
  it('a part file for a place that has no level package', () => broken(d => { d.partFiles.push({ place: 'brain', parts: [] }); }, /part file brain.json: place brain has no level package/));
  it('a level package with no part file', () => broken(d => { d.partFiles = []; }, /level package hippocampus: there is no part file/));
  it('a part node whose body page is not in the atlas', () => broken(d => { partNode(d, 'ca1').body = 'no_such_page'; }, /part hippocampus\/ca1: body page no_such_page is not in the atlas/));
  it('a part node defined twice', () => broken(d => { hipParts(d).parts.push({ ...partNode(d, 'ca1') }); }, /part hippocampus\/ca1: defined twice/));

  it('reads test names from a test file', () => {
    const t = testNames("describe('Suite A', () => { it('does x', () => {}); it(\"does 'y'\", () => {}); });");
    expect(t.suites).toEqual(['Suite A']);
    expect(t.tests).toEqual(['does x', "does 'y'"]);
  });
});

describe('the graph export', () => {
  let graph, dir, run;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'graph-'));
    run = spawnSync(process.execPath, ['scripts/export-graph.mjs', `--out=${dir}`], { cwd: FRONTEND, encoding: 'utf8' });
    graph = run.status === 0 ? JSON.parse(readFileSync(join(dir, 'graph.json'), 'utf8')) : null;
  });
  it('runs', () => { expect(run.stderr).toBe(''); expect(run.status).toBe(0); expect(graph.nodes.length).toBeGreaterThan(100); });
  it('has unique node ids, and every edge endpoint exists', () => {
    const ids = new Set(graph.nodes.map(n => n.id));
    expect(ids.size).toBe(graph.nodes.length);
    const dangling = graph.edges.filter(e => !ids.has(e.source) || !ids.has(e.target));
    expect(dangling).toEqual([]);
  });
  it('holds the step chain, the model, and the sources', () => {
    const has = (s, t, k) => graph.edges.some(e => e.source === s && e.target === t && e.kind === k);
    expect(has('step:actionPotential/travel', 'step:synapse/ca-in', 'next')).toBe(true);
    expect(has('step:synapse/ap', 'step:actionPotential/rest', 'next')).toBe(true);
    expect(has('step:actionPotential/rise', 'model:hodgkin-huxley', 'modelled-by')).toBe(true);
    expect(has('model:hodgkin-huxley', 'source:hodgkin-huxley-1952', 'cites')).toBe(true);
    expect(graph.nodes.find(n => n.id === 'source:hodgkin-huxley-1952').doi).toBe('10.1113/jphysiol.1952.sp004764');
  });
  it('writes CSVs with one row per node and per edge', () => {
    const lines = f => readFileSync(join(dir, f), 'utf8').trim().split('\n');
    expect(lines('nodes.csv').length).toBe(graph.nodes.length + 1);
    expect(lines('edges.csv').length).toBe(graph.edges.length + 1);
    expect(lines('edges.csv')[0]).toBe('source,target,kind');
  });
  it('matches the files in public/data (run npm run knowledge:graph)', () => {
    for (const f of ['graph.json', 'nodes.csv', 'edges.csv']) expect(readFileSync(join(dir, f), 'utf8'), f).toBe(readFileSync(join(FRONTEND, 'public/data', f), 'utf8'));
  });
});
