// SessionStart hook: prints a short summary of the real state (worktrees, ports, load, Chrome, heavy lock, handoff).
// Its stdout lands in the session's context, so keep it under ~25 lines. Must be fast and must never fail the session.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { loadavg } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const run = (cmd, args, opts = {}) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'], ...opts }); } catch (e) { return typeof e.stdout === 'string' ? e.stdout : ''; }
};
const ok = (cmd, args, opts = {}) => { try { execFileSync(cmd, args, { stdio: 'ignore', timeout: 1500, ...opts }); return true; } catch { return false; } };
const section = (fn) => { try { return fn() || []; } catch { return []; } };

// async variants, so the per-worktree git calls run in parallel
const runA = (cmd, args) => new Promise(res => execFile(cmd, args, { encoding: 'utf8', timeout: 1500 }, (e, so) => res(so || '')));
const okA = (cmd, args) => new Promise(res => execFile(cmd, args, { timeout: 1500 }, e => res(!e)));

async function main() {
  const cwd = process.cwd();
  const common = run('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  const root = common ? dirname(common) : resolve(cwd);
  const checks = join(root, '.claude', 'worktrees', 'checks');
  const rel = p => p.startsWith(root + '/') ? p.slice(root.length + 1) : p;
  const out = ['[explorer session start]'];

  // worktrees: removable = clean and HEAD already in science-integration, master or running
  out.push(...await (async () => { try {
    const trees = [];
    let cur = null;
    for (const line of run('git', ['-C', root, 'worktree', 'list', '--porcelain']).split('\n')) {
      if (line.startsWith('worktree ')) { cur = { path: line.slice(9) }; trees.push(cur); }
      else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace('refs/heads/', '');
      else if (cur && line === 'detached') cur.branch = '(detached)';
      else if (cur && line === 'prunable' || (cur && line.startsWith('prunable'))) cur.prunable = true;
    }
    const targets = (await Promise.all(['science-integration', 'master', 'running'].map(async b => (await okA('git', ['-C', root, 'rev-parse', '--verify', '-q', b])) ? b : null))).filter(Boolean);
    const info = await Promise.all(trees.filter(t => t.path !== root).map(async t => {
      if (!existsSync(t.path)) return { ...t, dirty: false, merged: false };
      const [st, ...m] = await Promise.all([runA('git', ['-C', t.path, 'status', '--porcelain']), ...targets.map(b => okA('git', ['-C', t.path, 'merge-base', '--is-ancestor', 'HEAD', b]))]);
      return { ...t, dirty: st.trim() !== '', merged: m.some(Boolean) };
    }));
    const keep = t => t.branch === 'science-integration'; // the integration worktree is never removable
    const removable = info.filter(t => !t.dirty && t.merged && !keep(t)), busy = info.filter(t => !removable.includes(t));
    const l = [`worktrees: ${trees.length} (main checkout${trees.find(t => t.path === root) ? ' on ' + trees.find(t => t.path === root).branch : ''})`];
    for (const t of busy) l.push(`  ${basename(t.path)} [${t.branch}]${t.dirty ? ' uncommitted' : keep(t) ? ' clean' : ' unmerged'}`);
    if (removable.length) l.push(`  removable (clean, merged): ${removable.map(t => basename(t.path)).join(', ')}`);
    return l;
  } catch { return []; } })());

  // listening dev ports: owner's 5173, places-map 5198, explorer step ports 5199-5299
  const procs = {};
  const ports = section(() => {
    const found = [];
    for (const line of run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-FpnL']).split('\n')) {
      if (line[0] === 'p') found.push({ pid: line.slice(1) });
      else if (line[0] === 'n' && found.length) {
        const m = line.match(/:(\d+)$/);
        if (m) (found[found.length - 1].ports ||= new Set()).add(+m[1]);
      }
    }
    return found.filter(p => p.ports).map(p => ({ pid: p.pid, ports: [...p.ports].filter(n => n === 5173 || (n >= 5198 && n <= 5299)) })).filter(p => p.ports.length);
  });
  if (ports.length) {
    const cwds = {};
    let pid = null;
    for (const line of run('lsof', ['-a', '-d', 'cwd', '-p', ports.map(p => p.pid).join(','), '-Fn']).split('\n')) {
      if (line[0] === 'p') pid = line.slice(1); else if (line[0] === 'n' && pid) cwds[pid] = line.slice(1);
    }
    const items = ports.flatMap(p => p.ports.map(n => `${n}${cwds[p.pid] ? ' (' + basename(cwds[p.pid].replace(/\/frontend$/, '')) + ')' : ''}`));
    out.push(`dev ports listening: ${items.sort().join(', ')}`);
  } else out.push('dev ports listening: none of 5173, 5198-5299');

  // load, headless Chrome, heavy lock
  out.push(`load average: ${loadavg().map(n => n.toFixed(1)).join(' ')}`);
  const chrome = run('ps', ['-axo', 'command']).split('\n').filter(l => /headless/.test(l) && /(Chrome|chromium)/i.test(l) && !/Helper/.test(l)).length;
  out.push(`headless Chrome running: ${chrome}`);
  const lock = join(checks, 'heavy.lock');
  if (existsSync(checks)) {
    const free = !existsSync('/usr/bin/lockf') ? null : ok('/usr/bin/lockf', ['-k', '-t', '0', lock, 'true']);
    out.push(`heavy-job lock: ${free === null ? 'unknown' : free ? 'free' : 'HELD (jobs queue; use `npm run heavy -- <cmd>`)'}`);
    const hs = readdirSync(checks).filter(f => /^HANDOFF-.*\.md$/.test(f)).map(f => ({ f, t: statSync(join(checks, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
    out.push(hs ? `newest handoff: ${rel(join(checks, hs.f))} (${Math.round((Date.now() - hs.t) / 3600000)} h old)` : 'newest handoff: none');
  }

  // another Claude session in integ?
  const integ = join(root, '.claude', 'worktrees', 'integ');
  let other = null;
  const ln = run('lsof', ['-a', '-d', 'cwd', '-c', 'claude', '-Fn']).split('\n').filter(l => l[0] === 'n').map(l => l.slice(1));
  if (ln.length || process.platform === 'darwin') {
    const inInteg = ln.filter(p => p === integ || p.startsWith(integ + '/')).length;
    const meInInteg = cwd === integ || cwd.startsWith(integ + '/');
    other = inInteg - (meInInteg ? 1 : 0);
  }
  out.push(other > 0 ? `WARNING: another Claude session appears to be working in .claude/worktrees/integ (${other}). Only one coordinating session should work in integ at a time.`
    : 'Reminder: only one coordinating session should work in .claude/worktrees/integ at a time.');
  return out.slice(0, 25);
}

try { console.log((await main()).join('\n')); } catch { /* never fail the session */ }
process.exit(0);
