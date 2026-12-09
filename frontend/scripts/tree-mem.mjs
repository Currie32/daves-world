// Runs a command and reports its wall time and the peak of the summed RSS of its whole process tree (sampled once a second with ps).
// `/usr/bin/time -l` only gives the largest single process, which hides worker pools.
//   node scripts/tree-mem.mjs <command> [args...]
//   npm run heavy -- node scripts/tree-mem.mjs npx vitest run src/lib/explorer scripts
// Prints "tree-mem: wall <s> s, peak tree RSS <MB> MB (<n> processes), exit <code>" as its last line and exits with the command's code.
import { spawn, spawnSync } from 'node:child_process';

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd) { console.error('usage: node scripts/tree-mem.mjs <command> [args...]'); process.exit(2); }
const t0 = Date.now();
const child = spawn(cmd, rest, { stdio: 'inherit' });
let peakKb = 0, peakN = 0;

function sample() {
  const out = spawnSync('ps', ['-axo', 'pid=,ppid=,rss='], { encoding: 'utf8' }).stdout;
  const rows = out.trim().split('\n').map(l => l.trim().split(/\s+/).map(Number));
  const kids = new Map();
  for (const [pid, ppid, rss] of rows) { if (!kids.has(ppid)) kids.set(ppid, []); kids.get(ppid).push({ pid, rss }); }
  const rss = new Map(rows.map(([pid, , r]) => [pid, r]));
  let sum = 0, n = 0;
  const stack = [child.pid];
  while (stack.length) {
    const p = stack.pop();
    if (rss.has(p)) { sum += rss.get(p); n++; }
    for (const k of kids.get(p) || []) stack.push(k.pid);
  }
  if (sum > peakKb) { peakKb = sum; peakN = n; }
}
const timer = setInterval(sample, 1000);
sample();
child.on('error', e => { clearInterval(timer); console.error(`tree-mem: ${e.message}`); process.exit(127); });
child.on('close', code => {
  clearInterval(timer);
  console.log(`tree-mem: wall ${((Date.now() - t0) / 1000).toFixed(1)} s, peak tree RSS ${(peakKb / 1024).toFixed(0)} MB (${peakN} processes), exit ${code}`);
  process.exit(code ?? 1);
});
