// Pinned baseline screenshots of the deployed explorer, so a step needs only its own "after" set plus ONE control shot.
//   node scripts/baseline.mjs status  [--size=1100x820]
//       prints which places are stale and why
//   node scripts/baseline.mjs update  <baseUrl> [--only=a,b] [--size=1100x820]
//       shoots the stale places (or the named ones, stale or not) into the store and writes baseline.json beside them.
//       Run it from the worktree that serves <baseUrl> (the integration worktree), after each deploy:
//       `npx -y node@22 scripts/baseline.mjs update http://127.0.0.1:5203`
//   node scripts/baseline.mjs control <baseUrl> <place> [--size=...]
//       shoots the place's first step on <baseUrl> and compares it with the baseline's first step (drift of the renderer):
//       more than 0.3 points means the baseline is stale; refresh it with `update --only=<place>`
//   node scripts/baseline.mjs compare <dir> <place> [--size=...] [--limit=1.5] [--ref=<commit>]
//       diffs a step's "after" set (shoot-steps.mjs shoot output) against the baseline: step, percent of pixels that differ, pass or fail.
//       It refuses a baseline that is stale for <place> as of --ref (default: where this branch left science-integration).
// The store is outside the repo: <checks>/shots/baseline/<place>/<size>/ (PNGs only) and baseline.json there (override: BASELINE_DIR).
// Shots are taken with ?still (the ambient clock stands still), at 1100x820 unless a step plan asks for another size. Needs Node 22.
// `update` and `control` take the heavy-job lock ONCE and shoot every place in ONE headless Chrome and tab (shoot-steps.mjs `shootPlace`).
// Shots show the 3D view only (overlays hidden) and each step's camera jumps there (no flights); a shot is taken when two frames match.
// Which places are stale comes from the import graph (scripts/import-graph.mjs): a change stales only the places that import the file.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_PLACES, PACKAGED, SHOOT_VERSION, stalePlaces, depsOf } from './baseline-lib.mjs';
import { scanTree } from './import-graph.mjs';
import { holdHeavyLock } from './heavy.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOOT = join(HERE, 'shoot-steps.mjs');
const SRC = join(HERE, '..', 'src');
const LEVELS = join(HERE, '..', 'src', 'lib', 'explorer', 'levels', 'levels.json');
const STORE = process.env.BASELINE_DIR || resolve(HERE, '..', '..', '..', 'checks', 'shots', 'baseline');
const CONTROL_LIMIT = 0.3;   // percentage points

const argv = process.argv.slice(2);
const MODE = argv.find(a => !a.startsWith('--'));
if (MODE === 'update' || MODE === 'control') await holdHeavyLock();   // one lock hold for the whole run (the run's time starts when it is taken)
process.env.EXPLORER_URL_QUIET = '1'; process.env.STILL = '1';
const shootLib = MODE === 'update' || MODE === 'control' ? await import('./shoot-steps.mjs') : null;   // after argv is read: it strips --detail= from process.argv
const opt = (name, dflt) => { const a = argv.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=').slice(1).join('=') : dflt; };
const detail = opt('detail', 'low');
if (detail !== 'low' && detail !== 'full') { console.error('--detail must be low or full'); process.exit(2); }
const size = opt('size', '1100x820');
const pos = argv.filter(a => !a.startsWith('--'));
const [mode, a1, a2] = pos;

const git = (...a) => spawnSync('git', a, { encoding: 'utf8', cwd: HERE });
const head = () => git('rev-parse', 'HEAD').stdout.trim();
const root = () => git('rev-parse', '--show-toplevel').stdout.trim();
const dirName = id => join(STORE, id, size);
const readStored = id => { try { return JSON.parse(readFileSync(join(dirName(id), 'baseline.json'), 'utf8')); } catch { return null; } };
const hashes = () => { const l = JSON.parse(readFileSync(LEVELS, 'utf8')).levels; return Object.fromEntries(PACKAGED.map(id => [id, l[id]?.hash])); };

// files changed between a commit and the code in hand (committed, uncommitted and new), repo-relative; null when the commit is unknown
function changedSince(commit, ref) {
  if (git('cat-file', '-e', `${commit}^{commit}`).status !== 0) return null;
  const top = root();
  const lines = r => r.stdout.split('\n').filter(Boolean);
  const files = new Set(lines(git('diff', '--name-only', commit, ...(ref ? [ref] : []))));
  if (!ref) for (const f of lines(git('ls-files', '--others', '--exclude-standard', '--full-name', top))) files.add(f);
  return [...files];
}
const stale = (places, ref) => stalePlaces({ places, stored: Object.fromEntries(places.map(id => [id, readStored(id)])), hashes: hashes(), size, detail, deps: depsOf(scanTree(SRC)), changedSince: c => changedSince(c, ref) });

function pngs(dir) { try { return readdirSync(dir).filter(f => f.endsWith('.png')).sort(); } catch { return []; } }
const du = dir => { let n = 0; const walk = d => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else n += statSync(p).size; } }; if (existsSync(dir)) walk(dir); return n; };

// one Chrome for the whole run, reopened if a place crashes it
const [W, H] = size.split('x').map(Number);
let browser = null;
async function shoot(base, place, out, env = {}) {
  const old = {}; for (const k of Object.keys(env)) { old[k] = process.env[k]; process.env[k] = env[k]; }
  try {
    if (!browser) browser = await shootLib.openChrome(W, H);
    const r = await shootLib.shootPlace(browser, base, place, out, W, H);
    const capped = r.waits.filter(w => w.capped);
    if (capped.length) console.log(`  ${place}: ${capped.length} shot(s) hit the wait cap (still moving): ${capped.map(w => w.name.replace(`${place}-${size}`, '')).join(', ')}`);
    return { code: 0, waits: r.waits };
  } catch (e) {
    console.error(`${place}: ${e.message}`);
    try { browser?.chrome.kill('SIGKILL'); } catch { /* gone */ } browser = null;
    return { code: 1, waits: [] };
  } finally { for (const k of Object.keys(env)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
}
function diff(a, b) {   // runs shoot-steps diff, returns [{ name, pct, text }]
  const r = spawnSync(process.execPath, [SHOOT, 'diff', a, b, `--detail=${detail}`], { encoding: 'utf8', env: { ...process.env, EXPLORER_URL_QUIET: '1' } });
  if (r.error) throw r.error;
  return r.stdout.split('\n').filter(l => /\.png/.test(l)).map(l => {
    const name = l.split(/\s+/)[0], m = l.match(/([\d.]+)% of pixels/);
    return { name, pct: m ? Number(m[1]) : null, text: l.slice(48).trim() };
  });
}
const stepOf = name => (name.match(/-(step\d+(?:-\w+)?)\.png$/) || [, name])[1];
const printStale = (st, places) => {
  for (const id of places) console.log(`  ${id.padEnd(16)} ${st[id] ? 'STALE: ' + st[id] : 'fresh'}`);
};

if (mode === 'status') {
  const st = stale(ALL_PLACES);
  console.log(`baseline store ${STORE} (size ${size}, detail ${detail}, HEAD ${head().slice(0, 8)}):`);
  printStale(st, ALL_PLACES);
  process.exit(0);
}

if (mode === 'update') {
  const base = a1; if (!base) { console.error('usage: update <baseUrl> [--only=a,b] [--size=WxH]'); process.exit(2); }
  const only = opt('only', '') ? opt('only').split(',') : null;
  for (const id of only || []) if (!ALL_PLACES.includes(id)) { console.error(`unknown place ${id}`); process.exit(2); }
  const st = stale(ALL_PLACES);
  const todo = only || ALL_PLACES.filter(id => st[id]);
  console.log(`baseline update at ${head().slice(0, 8)}, size ${size}, detail ${detail}; ${only ? 'named places' : 'stale places only'}:`);
  printStale(st, ALL_PLACES);
  const dirty = changedSince(head()).length;
  if (dirty) console.log(`warning: ${dirty} file(s) differ from HEAD; the baseline records HEAD, so run this from the tree that serves ${base}`);
  const t0 = Date.now(); let shots = 0, failed = 0, totalWaitCaps = 0;
  for (const id of todo) {
    const tmp = join(STORE, id, `${size}.new`); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
    const t1 = Date.now();
    const { code, waits } = await shoot(base, id, tmp);
    totalWaitCaps += waits.filter(w => w.capped).length;
    const files = pngs(tmp);
    if (code !== 0 || !files.length) { console.error(`${id}: shooting failed (exit ${code}, ${files.length} shots); the old baseline is kept`); rmSync(tmp, { recursive: true, force: true }); failed++; continue; }
    rmSync(dirName(id), { recursive: true, force: true }); renameSync(tmp, dirName(id));
    writeFileSync(join(dirName(id), 'baseline.json'), JSON.stringify({ place: id, commit: head(), hash: PACKAGED.includes(id) ? hashes()[id] : null, date: new Date().toISOString().slice(0, 10), size, detail, shootVersion: SHOOT_VERSION, shots: files.length, dirty: dirty > 0 }, null, 1) + '\n');
    shots += files.length;
    console.log(`${id}: ${files.length} shots in ${((Date.now() - t1) / 1000).toFixed(0)} s`);
  }
  browser?.chrome.kill();
  console.log(`done: ${todo.length - failed} place(s), ${shots} shots, ${totalWaitCaps} hit the wait cap, ${((Date.now() - t0) / 60000).toFixed(1)} min, store ${(du(STORE) / 1048576).toFixed(1)} MB`);
  process.exit(failed ? 1 : 0);
}

if (mode === 'control') {
  const base = a1, id = a2; if (!base || !id) { console.error('usage: control <baseUrl> <place>'); process.exit(2); }
  const ref = opt('ref', null);
  const b = readStored(id);
  if (!b) { console.error(`${id}: no baseline at ${size}; run update --only=${id}`); process.exit(1); }
  const tmp = join(STORE, id, `${size}.control`); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const { code } = await shoot(base, id, tmp, { STEPS: '1' });
  browser?.chrome.kill();
  const got = pngs(tmp);
  if (code !== 0 || !got.length) { console.error(`${id}: control shot failed`); process.exit(1); }
  // compare each control picture (step 1, in every look) with the baseline's picture of the same name
  const rows = diff(dirName(id), tmp).filter(r => got.includes(r.name));
  rmSync(tmp, { recursive: true, force: true });
  let bad = false;
  for (const r of rows) { const ok = r.pct !== null && r.pct <= CONTROL_LIMIT; if (!ok) bad = true; console.log(`${r.name.padEnd(46)} ${r.pct === null ? r.text : r.pct.toFixed(3) + '%'}  ${ok ? 'ok' : 'DRIFT'}`); }
  if (bad) console.log(`control differs from the baseline by more than ${CONTROL_LIMIT} points: the baseline of ${id} is stale (or ${id} moves with the clock). Refresh it: node scripts/baseline.mjs update <baseUrl> --only=${id}, and say so in the report.`);
  else console.log(`control ok: within ${CONTROL_LIMIT} points of the baseline (${id}, baseline ${b.commit.slice(0, 8)}, ${b.date})`);
  process.exit(bad ? 1 : 0);
}

if (mode === 'compare') {
  const dir = a1, id = a2; if (!dir || !id) { console.error('usage: compare <dir> <place> [--limit=1.5]'); process.exit(2); }
  const limit = Number(opt('limit', 1.5));
  const b = readStored(id);
  if (!b) { console.error(`${id}: no baseline at ${size}; run update --only=${id}`); process.exit(1); }
  // stale as of the point where this branch left science-integration (the branch's own changes are what the step is about)
  const mb = git('merge-base', 'HEAD', 'science-integration').stdout.trim();
  const ref = opt('ref', mb || 'HEAD');
  const why = stale([id], ref)[id];
  if (why) { console.error(`${id}: the baseline is stale (${why}); refusing to compare. Refresh it: node scripts/baseline.mjs update <baseUrl> --only=${id}`); process.exit(1); }
  const rows = diff(dirName(id), resolve(dir));
  if (!rows.length) { console.error('nothing to compare'); process.exit(1); }
  console.log(`baseline ${id} ${size} (${b.commit.slice(0, 8)}, ${b.date}) against ${dir}; limit ${limit}%:`);
  console.log('step'.padEnd(26) + 'differ'.padStart(9) + '  result');
  let bad = false;
  for (const r of rows) { const ok = r.pct !== null && r.pct <= limit; if (!ok) bad = true; console.log(stepOf(r.name).padEnd(26) + (r.pct === null ? r.text : r.pct.toFixed(3) + '%').padStart(9) + '  ' + (ok ? 'pass' : 'FAIL')); }
  process.exit(bad ? 1 : 0);
}

console.log('usage: baseline.mjs status | update <baseUrl> [--only=a,b] | control <baseUrl> <place> | compare <dir> <place> [--limit=1.5]   (all: [--size=WxH] [--detail=low|full])');
process.exit(2);
