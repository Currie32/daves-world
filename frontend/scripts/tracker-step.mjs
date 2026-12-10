// Moves a roadmap item through tracker.json (src/lib/explorer/tracker.json), then runs the tracker checks.
//   npm run tracker:step -- <id> <status> ["done line"]
//   status: a pipeline id (building, own-checks, screenshots, labels, review, merged, full, live, planned, brief):
//           the item goes from the queue to "now" (or stays in "now") at that step; the optional line replaces its activity text.
//           done: the item goes from "now" to the top of "done" with the line (required) and today's date.
//   --file=<path>  work on another copy of tracker.json (a dry run): written there, no checks, no file list.
// Writes tracker.json with 2-space indent, runs `node scripts/tracker-sync.mjs --check`, and prints the files under the explorer
// folder that changed since the last commit that touched tracker.json (what the coordinator should publish).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepItem } from './tracker-lib.mjs';

const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TRACKER = join(FRONTEND, 'src/lib/explorer/tracker.json');
const args = process.argv.slice(2);
const file = args.find(a => a.startsWith('--file='))?.slice(7);
const [id, status, line] = args.filter(a => !a.startsWith('--'));
if (!id || !status) { console.error('usage: npm run tracker:step -- <id> <status|done> ["done line"] [--file=<tracker.json copy>]'); process.exit(2); }

const path = file ? resolve(file) : TRACKER;
let result;
try { result = stepItem(JSON.parse(readFileSync(path, 'utf8')), id, status, line, new Date()); } catch (e) { console.error('tracker:step: ' + e.message); process.exit(1); }
writeFileSync(path, JSON.stringify(result.data, null, 2) + '\n');
console.log('tracker:step: ' + result.message + (file ? ` (written to ${path}; no checks)` : ''));
if (file) process.exit(0);

const checks = spawnSync('node', [join(FRONTEND, 'scripts/tracker-sync.mjs'), '--check'], { cwd: FRONTEND, encoding: 'utf8' });
process.stdout.write(checks.stdout || ''); process.stderr.write(checks.stderr || '');
const git = (...a) => spawnSync('git', a, { cwd: FRONTEND, encoding: 'utf8' });
const top = git('rev-parse', '--show-toplevel').stdout.trim();
const explorer = 'frontend/src/lib/explorer';
const last = git('log', '-1', '--format=%H', '--', `${top}/${explorer}/tracker.json`).stdout.trim();
const changed = new Set([...git('diff', '--name-only', last || 'HEAD', '--', `${top}/${explorer}`).stdout.split('\n'), ...git('ls-files', '--others', '--exclude-standard', '--', `${top}/${explorer}`).stdout.split('\n')].filter(f => /(^|\/)(tracker\.json|ROADMAP\.md)$|\/(tracker|docs|plans)\//.test(f)));
console.log(changed.size ? `changed since the last tracker.json commit (publish the tracker if any of these matter):\n` + [...changed].sort().map(f => '  ' + f).join('\n') : 'no tracker files changed since the last tracker.json commit');
process.exit(checks.status || 0);
