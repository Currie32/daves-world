// Runs each model's tests and writes the outcome into src/knowledge/models/<id>.results.json.
// Pass/fail and every measured number come from the test run itself (the tests call record() from
// src/lib/explorer/models/record.js); nothing is typed in by hand.
// Usage: node scripts/knowledge-results.mjs [modelId ...]     (default: every model that has a "tests" file)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = join(root, 'src/knowledge/models');
const want = process.argv.slice(2);
const ids = readdirSync(modelsDir).filter(f => f.endsWith('.json') && !f.endsWith('.results.json')).map(f => f.replace(/\.json$/, '')).filter(id => !want.length || want.includes(id));

let failed = 0;
for (const id of ids) {
  const model = JSON.parse(readFileSync(join(modelsDir, `${id}.json`), 'utf8'));
  if (!model.tests) continue;
  const tmp = mkdtempSync(join(tmpdir(), 'knowledge-'));
  const recFile = join(tmp, 'measured.jsonl'), repFile = join(tmp, 'report.json');
  const testPath = model.tests.replace(/^frontend\//, '');
  const run = spawnSync('npx', ['vitest', 'run', testPath, '--reporter=json', `--outputFile=${repFile}`], { cwd: root, env: { ...process.env, KNOWLEDGE_RESULTS_FILE: recFile }, encoding: 'utf8' });
  if (!existsSync(repFile)) { console.error(`${id}: vitest produced no report\n${run.stdout}\n${run.stderr}`); process.exit(1); }
  const report = JSON.parse(readFileSync(repFile, 'utf8'));
  const outcome = new Map();   // "suite > test" -> status
  for (const f of report.testResults) for (const t of f.assertionResults) outcome.set(`${t.ancestorTitles.join(' > ')} > ${t.title}`, t.status);
  const measured = new Map();
  if (existsSync(recFile)) for (const line of readFileSync(recFile, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(line); measured.set(r.id, r.measured); }
  const results = {};
  for (const v of model.validation || []) {
    const status = outcome.get(`${v.suite} > ${v.test}`) || 'missing';
    results[v.id] = { status, pass: status === 'passed', measured: measured.get(v.id) || null };
    if (status !== 'passed') failed++;
  }
  const out = {
    model: id, tests: model.tests,
    ranAt: new Date().toISOString(),
    totals: { tests: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests },
    results,
  };
  writeFileSync(join(modelsDir, `${id}.results.json`), JSON.stringify(out, null, 2) + '\n');
  console.log(`${id}: ${out.totals.passed}/${out.totals.tests} tests passed, ${Object.keys(results).length} validation entries written`);
}
process.exit(failed ? 1 : 0);
