// One heavy job at a time. See src/lib/explorer/docs/WORKFLOW.md ("Headless runs, in one place").
//   node scripts/heavy.mjs <command> [args...]    run the command under the lock (npm run heavy -- <command> ...)
//   import { holdHeavyLock } from './heavy.mjs'; await holdHeavyLock();   at the top of a script: re-runs the script under the lock
// The lock file is `heavy.lock` in the `checks` worktree folder (sibling of the worktree folders; override with HEAVY_CHECKS_DIR).
// It uses macOS /usr/bin/lockf, which waits for the lock by default. The wrapped command gets HEAVY_LOCK_HELD=1, so a job started by a
// job that holds the lock (build -> prebuild -> bake) runs at once instead of waiting for itself. With no checks folder
// (another machine, CI) the command just runs, with no lock.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LOCKF = '/usr/bin/lockf';

// absolute path of the lock file, or '' when there is no checks folder
export function heavyLockPath(env = process.env) {
  const dir = env.HEAVY_CHECKS_DIR || resolve(HERE, '..', '..', '..', 'checks');
  return existsSync(dir) ? join(dir, 'heavy.lock') : '';
}

// runs a command under the lock when there is one to take; resolves to its exit code
export function runHeavy(cmd, cmdArgs, { env = process.env, label = [cmd, ...cmdArgs].join(' ') } = {}) {
  const lock = env.HEAVY_LOCK_HELD ? '' : heavyLockPath(env);
  const childEnv = { ...env, HEAVY_LOCK_HELD: '1' };
  let argv = [cmd, ...cmdArgs], bin = cmd;
  if (lock && existsSync(LOCKF)) {
    // -t 0 only to find out whether we must wait, so the waiting line is printed once, before the real (waiting) call
    const free = spawnSync(LOCKF, ['-k', '-t', '0', lock, 'true'], { stdio: 'ignore' }).status === 0;
    if (!free) console.error(`heavy: waiting for the heavy-job lock (${lock.split('/').slice(-2).join('/')}) to run: ${label.slice(0, 100)}`);
    bin = LOCKF; argv = ['-k', lock, cmd, ...cmdArgs];
  }
  return new Promise(res => {
    const child = spawn(bin, argv.slice(bin === cmd ? 1 : 0), { env: childEnv, stdio: 'inherit' });
    const fwd = sig => () => { try { child.kill(sig); } catch { /* gone */ } };
    const handlers = ['SIGINT', 'SIGTERM', 'SIGHUP'].map(s => [s, fwd(s)]);
    for (const [s, h] of handlers) process.on(s, h);
    child.on('error', e => { console.error(`heavy: ${e.message}`); res(127); });
    child.on('close', (code, sig) => { for (const [s, h] of handlers) process.off(s, h); res(code ?? (sig ? 128 + (({ SIGINT: 2, SIGTERM: 15, SIGHUP: 1 })[sig] || 9) : 1)); });
  });
}

// For scripts that start Chrome: re-runs the current script (same node, same arguments) under the lock, then exits with its code.
// Returns at once, running the script in this process, when the lock is already held or there is no checks folder.
export async function holdHeavyLock() {
  if (process.env.HEAVY_LOCK_HELD || !heavyLockPath()) return;
  const code = await runHeavy(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { label: process.argv[1].split('/').pop() });
  process.exit(code);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) { console.error('usage: node scripts/heavy.mjs <command> [args...]'); process.exit(2); }
  process.exit(await runHeavy(cmd, rest));
}
