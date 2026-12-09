// Runs every automatic check of the Body Explorer in order and prints one summary table. Exits 1 if any step fails.
// See src/lib/explorer/docs/CHECKS.md.
//   npm run check:explorer
//   npm run check:explorer -- --browser http://127.0.0.1:5207 --only=dna,nucleus
// Steps, in order:
//   bake:levels   npm run bake:levels (bakes only what changed)
//   vitest        npx vitest run (all tests); failed files are rerun once, alone (a timeout under CPU load is not a failure)
//   eslint        npx eslint src/lib src/knowledge scripts
//   tracker       node scripts/tracker-sync.mjs --check (roadmap tracker.json is up to date with the merges; see docs/WORKFLOW.md)
//   knowledge     npm run knowledge; then reverts src/knowledge/models/hodgkin-huxley.results.json when only its "ranAt" line changed
//   build         npm run build (runs export-graph and bake:levels first)
//   labels:<id>   only with --browser: scripts/check-explorer-labels.mjs under Node 22 for each place in --only, at 1440x900 and 1100x820
// Options:
//   --browser <baseUrl>   a running dev server; turns on the browser label checker (needs --only)
//   --only=a,b            the places the browser checker covers (every place you touched)
//   --skip=a,b            steps to leave out (bake, vitest, eslint, tracker, knowledge, build)
//   --timeout=SECONDS     per-place limit for the browser checker (default 2400)
// It never deploys, commits or edits tracked files, apart from that one revert. The generated files that the knowledge and build steps
// rewrite (parts-index.json, public/data/*) count as a failure if they come out different from before: commit them, or find out why.
// The whole run holds the heavy-job lock (checks/heavy.lock; see docs/WORKFLOW.md); its steps run at once because the lock is already held.
// The browser checker needs Google Chrome and Node 22 (`npx -y node@22`). Chrome's temp files go to TMPDIR; when the sibling worktree
// `checks` exists, that is its `chrome-tmp` folder.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdHeavyLock } from './heavy.mjs';

// the whole check run is one heavy job: wait for the lock, then re-run this script under it (scripts/heavy.mjs)
await holdHeavyLock();

const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = n => args.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const bi = args.indexOf('--browser');
const browser = bi >= 0 ? args[bi + 1] : opt('browser');
const only = (opt('only') || '').split(',').filter(Boolean);
const skip = new Set((opt('skip') || '').split(',').filter(Boolean));
const perPlaceSeconds = Number(opt('timeout') || 2400);
if (browser && !/^https?:\/\//.test(browser)) { console.error('--browser needs a base URL, e.g. --browser http://127.0.0.1:5207'); process.exit(2); }
if (browser && !only.length) { console.error('--browser needs --only=<place,...>: name the places you touched'); process.exit(2); }

const git = (...a) => spawnSync('git', a, { cwd: FRONTEND, encoding: 'utf8' }).stdout.trim();
const TOP = git('rev-parse', '--show-toplevel');
const HH = 'src/knowledge/models/hodgkin-huxley.results.json';
const GENERATED = ['src/knowledge/parts-index.json', 'src/knowledge/atlas-index.json', 'src/lib/explorer/levels/levels.json', 'public/data'];

// a Chrome temp folder inside the repo's worktrees, so nothing lands in the system temp folder
const checksTmp = join(dirname(TOP), 'checks', 'chrome-tmp');
const chromeTmp = process.env.TMPDIR || (existsSync(dirname(checksTmp)) ? checksTmp : '');
if (chromeTmp) mkdirSync(chromeTmp, { recursive: true });

// runs a command in its own process group, so a timeout can kill everything it started (Node 22, headless Chrome)
function run(cmd, cmdArgs, { timeoutS = 0, env = {} } = {}) {
  return new Promise(res => {
    const t0 = Date.now();
    const child = spawn(cmd, cmdArgs, { cwd: FRONTEND, env: { ...process.env, ...env, FORCE_COLOR: '0', NO_COLOR: '1' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', timedOut = false, done = false;
    const finish = code => { if (done) return; done = true; if (timer) clearTimeout(timer); res({ code: timedOut ? 124 : code, out, timedOut, s: (Date.now() - t0) / 1000 }); };
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    // On timeout: kill the whole process group, then every headless Chrome whose profile is under our TMPDIR, and report at once. We do not
    // wait for 'close': an orphaned Chrome that keeps the output pipes open would stop it from ever firing.
    const timer = timeoutS ? setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
      if (env.TMPDIR) spawnSync('pkill', ['-9', '-f', `user-data-dir=${env.TMPDIR}`]);
      child.stdout.destroy(); child.stderr.destroy();
      finish(124);
    }, timeoutS * 1000) : null;
    child.on('close', finish);
  });
}
const strip = s => s.replace(/\u001b\[[0-9;]*m/g, '');
const tail = (s, n = 25) => strip(s).trim().split('\n').slice(-n).join('\n');

// content hashes of the generated files, to see whether a step changed them
function generatedState() {
  const out = {};
  for (const p of GENERATED) {
    const files = git('ls-files', p).split('\n').filter(Boolean);
    for (const f of files) { const h = spawnSync('git', ['hash-object', f], { cwd: FRONTEND, encoding: 'utf8' }).stdout.trim(); out[f] = h; }
  }
  return out;
}
const changedSince = before => { const now = generatedState(); return Object.keys(now).filter(f => now[f] !== before[f]); };

const rows = [];
const add = (step, ok, s, note, detail = '') => { rows.push({ step, ok, s, note, detail }); console.log(`${ok ? 'pass' : 'FAIL'}  ${step}  ${s.toFixed(0)} s  ${note}`); };
const wanted = id => !skip.has(id);

// ---- bake:levels
if (wanted('bake')) {
  const r = await run('npm', ['run', 'bake:levels']);
  const m = strip(r.out).match(/levels: (\d+) baked, (\d+) up to date/);
  add('bake:levels', r.code === 0 && !!m, r.s, m ? `${m[1]} baked, ${m[2]} up to date` : 'no summary line', tail(r.out));
}

// ---- vitest
// A failure is rerun once, only for the failed files and one file at a time: under CPU load a test near 5 s can time out although it is fine.
// The summary says so when a rerun cleared the failures.
if (wanted('vitest')) {
  const summary = o => ({
    files: o.match(/^\s*Test Files\s+(.*)$/m)?.[1]?.trim(),
    tests: o.match(/^\s*Tests\s+(.*)$/m)?.[1]?.trim(),
    failed: [...new Set([...o.matchAll(/(?:FAIL|❯)\s+(src\/\S+?\.test\.jsx?)/g)].map(x => x[1]))],
  });
  const r = await run('npx', ['vitest', 'run']);
  const first = summary(strip(r.out));
  let ok = r.code === 0, secs = r.s, note = `files ${first.files || '?'}; tests ${first.tests || '?'}`, detail = tail(r.out, 20);
  if (!ok && first.failed.length) {
    const r2 = await run('npx', ['vitest', 'run', ...first.failed, '--no-file-parallelism']);
    const again = summary(strip(r2.out));
    secs += r2.s;
    if (r2.code === 0) { ok = true; note += `; rerun of ${first.failed.length} failed file(s) alone: ${again.tests || 'passed'} (timeouts under load)`; }
    else { note += `; rerun of ${first.failed.length} file(s) alone still failed: ${again.tests || '?'}`; detail = `failed files: ${first.failed.join(', ')}\n${tail(r2.out, 25)}`; }
  }
  add('vitest', ok, secs, note, detail);
}

// ---- eslint
if (wanted('eslint')) {
  const r = await run('npx', ['eslint', 'src/lib', 'src/knowledge', 'scripts']);
  const m = strip(r.out).match(/(\d+) problems?/);
  add('eslint', r.code === 0, r.s, r.code === 0 ? '0 problems' : `${m ? m[1] : '?'} problems`, tail(r.out, 30));
}

// ---- tracker
if (wanted('tracker')) {
  const r = await run('node', ['scripts/tracker-sync.mjs', '--check']);
  add('tracker', r.code === 0, r.s, r.code === 0 ? 'tracker.json up to date' : 'tracker.json is behind or inconsistent', tail(r.out, 20));
}

// ---- knowledge (then revert the timestamp-only diff)
if (wanted('knowledge')) {
  const before = generatedState();
  const r = await run('npm', ['run', 'knowledge']);
  let note = '', reverted = false;
  const diff = git('diff', '--unified=0', '--', HH).split('\n').filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
  if (diff.length && diff.every(l => /"ranAt"/.test(l))) { spawnSync('git', ['checkout', '--', HH], { cwd: FRONTEND }); reverted = true; }
  const moved = changedSince(before).filter(f => f !== HH);
  const stillHH = git('diff', '--name-only', '--', HH);
  const problems = [];
  if (moved.length) problems.push(`generated files changed (commit them): ${moved.join(', ')}`);
  if (stillHH) problems.push(`${HH} has changes other than the timestamp`);
  note = `${reverted ? 'timestamp diff reverted' : 'no timestamp diff'}${moved.length ? `; ${moved.length} generated file(s) changed` : '; generated files unchanged'}`;
  add('knowledge', r.code === 0 && !problems.length, r.s, note, [...problems, tail(r.out, 15)].join('\n'));
}

// ---- build
if (wanted('build')) {
  const before = generatedState();
  const r = await run('npm', ['run', 'build']);
  const o = strip(r.out);
  const line = o.split('\n').find(l => /BodyExplorer-.*\.js/.test(l));
  const gz = line?.match(/gzip:\s*([\d.]+ kB)/)?.[1];
  const moved = changedSince(before);
  const ok = r.code === 0 && !moved.length;
  add('build', ok, r.s, `${r.code === 0 ? 'built' : 'build failed'}; BodyExplorer chunk gzip ${gz || '?'}${moved.length ? `; generated files changed: ${moved.join(', ')}` : ''}`, tail(r.out, 20));
}

// ---- browser label checker, one place at a time
if (browser) {
  const env = chromeTmp ? { TMPDIR: chromeTmp } : {};
  for (const place of only) {
    const r = await run('npx', ['-y', 'node@22', 'scripts/check-explorer-labels.mjs', browser, `--only=${place}`, '--sizes=1440x900,1100x820'], { timeoutS: perPlaceSeconds, env });
    const o = strip(r.out);
    const views = o.match(/Checked (\d+) views/)?.[1];
    const found = o.match(/(\d+) problem\(s\):/)?.[1];
    const ok = r.code === 0 && !r.timedOut && /No overlay problems/.test(o);
    const key = r.timedOut ? `timed out after ${perPlaceSeconds} s` : ok ? `${views || '?'} views at 1440x900 and 1100x820, 0 problems` : `${found || '?'} problem(s), exit ${r.code}`;
    add(`labels:${place}`, ok, r.s, key, tail(r.out, 25));
  }
}

// ---- summary
const w = Math.max(6, ...rows.map(r => r.step.length));
console.log('\n' + 'step'.padEnd(w) + '  result  time    key numbers');
for (const r of rows) console.log(r.step.padEnd(w) + '  ' + (r.ok ? 'pass  ' : 'FAIL  ') + '  ' + `${r.s.toFixed(0)} s`.padEnd(6) + '  ' + r.note);
const bad = rows.filter(r => !r.ok);
for (const r of bad) console.log(`\n--- ${r.step} (failed) ---\n${r.detail}`);
console.log(`\n${bad.length ? `${bad.length} of ${rows.length} steps FAILED` : `all ${rows.length} steps passed`}`);
process.exit(bad.length ? 1 : 0);
