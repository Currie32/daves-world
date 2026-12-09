// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const HEAVY = join(HERE, 'heavy.mjs');
let base, checks;

// runs `node heavy.mjs <args>` with a private checks folder; resolves { code, out, ms, t0 }
function heavy(args, env = {}) {
  return new Promise(res => {
    const t0 = Date.now();
    const e = { ...process.env, HEAVY_CHECKS_DIR: checks, ...env };
    if (!('HEAVY_LOCK_HELD' in env)) delete e.HEAVY_LOCK_HELD;
    const c = spawn(process.execPath, [HEAVY, ...args], { env: e });
    let out = '';
    c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
    c.on('close', code => res({ code, out, ms: Date.now() - t0, t0 }));
  });
}
const sleepJs = s => ['-e', `setTimeout(()=>{},${s * 1000})`];

describe('heavy lock', () => {
  beforeAll(() => {
    mkdirSync(join(HERE, '..', '.heavy-test'), { recursive: true });
    base = mkdtempSync(join(HERE, '..', '.heavy-test', 't-'));
    checks = join(base, 'checks'); mkdirSync(checks);
  });
  afterAll(() => rmSync(join(HERE, '..', '.heavy-test'), { recursive: true, force: true }));

  it('a second holder waits until the first lets go, and says so', async () => {
    const a = heavy([process.execPath, ...sleepJs(1.5)]);
    await new Promise(r => setTimeout(r, 400));
    const b = await heavy([process.execPath, '-e', 'console.log("ran")']);
    const ra = await a;
    expect(b.out).toMatch(/waiting for the heavy-job lock/);
    expect(b.out).toMatch(/ran/);
    expect(ra.out).not.toMatch(/waiting/);
    expect(b.t0 + b.ms).toBeGreaterThanOrEqual(ra.t0 + 1400);
  }, 15000);

  it('with HEAVY_LOCK_HELD=1 it runs at once, even while the lock is taken', async () => {
    const a = heavy([process.execPath, ...sleepJs(1.5)]);
    await new Promise(r => setTimeout(r, 400));
    const t = Date.now();
    const b = await heavy([process.execPath, '-e', 'console.log("ran")'], { HEAVY_LOCK_HELD: '1' });
    expect(Date.now() - t).toBeLessThan(1000);
    expect(b.out).toMatch(/ran/);
    expect(b.out).not.toMatch(/waiting/);
    await a;
  }, 15000);

  it('the wrapped command sees HEAVY_LOCK_HELD=1', async () => {
    const r = await heavy([process.execPath, '-e', 'console.log("held="+process.env.HEAVY_LOCK_HELD)']);
    expect(r.out).toMatch(/held=1/);
  });

  it('with no checks folder it runs with no lock', async () => {
    const missing = join(base, 'nope');
    const a = heavy([process.execPath, ...sleepJs(1.5)], { HEAVY_CHECKS_DIR: missing });
    await new Promise(r => setTimeout(r, 300));
    const b = await heavy([process.execPath, '-e', 'console.log("ran")'], { HEAVY_CHECKS_DIR: missing });
    expect(b.ms).toBeLessThan(1200);
    expect(b.out).toMatch(/ran/);
    expect(existsSync(join(missing, 'heavy.lock'))).toBe(false);
    await a;
  }, 15000);

  it('the exit code passes through', async () => {
    expect((await heavy([process.execPath, '-e', 'process.exit(7)'])).code).toBe(7);
    expect((await heavy([process.execPath, '-e', '0'])).code).toBe(0);
  });
});
