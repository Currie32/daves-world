// Keeps the Body Explorer roadmap tracker page in step with the repo.
//   npm run tracker:sync            checks, then assembles the publish folder (<repo>/.claude/worktrees/checks/tracker)
//   node scripts/tracker-sync.mjs --check    only the checks (used by check:explorer; plain node is enough)
// The content lives in src/lib/explorer/tracker.json (now, queue, done, docs, areas); the page is src/lib/explorer/tracker/index.html.
// "Live" is derived from the place registry (same source as docs/PLACES.md). The docs list is built from the files present.
// Checks (non-zero exit when one fails):
//   - a merge commit touched src/lib/explorer/ after the last commit that changed tracker.json (tracker is behind)
//   - a now/queue item links a plan file that does not exist
//   - an in-progress item whose `step` is not a `pipeline` id
//   - a queue item's `parent` is not a queue item, or the parent has a parent itself (one level only)
//   - a question for the owner ("questions") has a repeated id, a missing plan file, or an `item` that is not a queue id
//   - a plan in plans/ (top level; step plans in plans/<topic>/ need none) has no entry in tracker.json "docs"; or a listed doc file does not exist
// It never calls a network service and never publishes: the main session publishes the folder with the Artifact tool.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { badParents, badQuestions, badSteps, buildDocs, missingPlans, parseGitLog, staleMerges, unitText } from './tracker-lib.mjs';

const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXPLORER = join(FRONTEND, 'src/lib/explorer');
const checkOnly = process.argv.includes('--check');

const git = (...a) => spawnSync('git', a, { cwd: FRONTEND, encoding: 'utf8', maxBuffer: 1 << 26 });
const TOP = git('rev-parse', '--show-toplevel').stdout.trim();
const rel = p => p.slice(TOP.length + 1);
const explorerRel = rel(EXPLORER) + '/';
const trackerJsonRel = explorerRel + 'tracker.json';
const trackerDirRel = explorerRel + 'tracker/';

const data = JSON.parse(readFileSync(join(EXPLORER, 'tracker.json'), 'utf8'));

// every markdown file the tracker can show: { 'plans/PLAN-x.md': text }
const files = {};
if (existsSync(join(EXPLORER, 'ROADMAP.md'))) files['ROADMAP.md'] = readFileSync(join(EXPLORER, 'ROADMAP.md'), 'utf8');
const addDir = (dir, recursive) => {
  if (!existsSync(join(EXPLORER, dir))) return;
  for (const e of readdirSync(join(EXPLORER, dir), { withFileTypes: true })) {
    if (e.isDirectory() && recursive) addDir(`${dir}/${e.name}`, true);
    else if (e.isFile() && e.name.endsWith('.md')) files[`${dir}/${e.name}`] = readFileSync(join(EXPLORER, dir, e.name), 'utf8');
  }
};
addDir('docs', false);
addDir('plans', true); // step plans live in plans/<topic>/

const problems = [];
const gitLog = git('log', '--first-parent', '-m', '--name-only', '--format=%x01%H%x09%P', '--', explorerRel);
if (gitLog.status !== 0) problems.push('could not read the git log: ' + gitLog.stderr.trim());
else {
  const stale = staleMerges(parseGitLog(gitLog.stdout), explorerRel, trackerJsonRel, trackerDirRel);
  if (stale.length) problems.push(`tracker.json is behind: ${stale.length} merge commit(s) touched ${explorerRel} after the last change to tracker.json (newest ${stale[0].slice(0, 9)}). Update ${trackerJsonRel} (now / queue / done / docs) and commit it.`);
}
problems.push(...missingPlans([...(data.now || []), ...(data.queue || [])], files));
problems.push(...badParents(data.queue || []));
problems.push(...badQuestions(data.questions || [], files, data.queue || []));
problems.push(...badSteps(data.now || [], data.pipeline));
const built = buildDocs(files, data.docs);
problems.push(...built.problems);

if (problems.length) {
  console.error('tracker: FAILED\n' + problems.map(p => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log(`tracker: checks passed (${(data.questions || []).length} open question(s))`);
if (checkOnly) process.exit(0);

// ---- assemble the publish folder ----
// live places, in tree order, with their default view scale (needs vite-node: the registry imports three.js)
await import('../src/lib/explorer/places/index.js');
const registry = await import('../src/lib/explorer/registry.js');
const { buildPlacesTree } = await import('../src/lib/explorer/placesTree.js');
const { VIEWS } = await import('../src/lib/explorer/places/layout.js');
const places = registry.all();
const byId = new Map(places.map(p => [p.id, p]));
const live = [];
const walk = n => { const p = byId.get(n.id); live.push({ id: p.id, name: p.name || p.id, scale: VIEWS[p.id] ? unitText(VIEWS[p.id].unit) : '' }); n.children.forEach(walk); };
buildPlacesTree(places).forEach(walk);

// <main checkout>/.claude/worktrees/checks/tracker, found from the git common dir so it is the same from every worktree
const common = git('rev-parse', '--path-format=absolute', '--git-common-dir').stdout.trim();
const OUT = join(dirname(common), '.claude', 'worktrees', 'checks', 'tracker');
for (const d of ['docs', 'plans']) rmSync(join(OUT, d), { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(EXPLORER, 'tracker/index.html'), join(OUT, 'index.html'));
for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(OUT, path)), { recursive: true }); writeFileSync(join(OUT, path), text); }
writeFileSync(join(OUT, 'tracker.json'), JSON.stringify({ ...data, live, docs: built.docs }, null, 2) + '\n');

console.log(`tracker: ${live.length} live places, ${built.docs.length} docs, ${data.queue.length} queued, ${(data.questions || []).length} open question(s), assembled in:\n  ${OUT}\nPublish it with the Artifact tool (publish that folder's index.html, with the other files in the folder as supporting files).`);
