// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { check } from '../../scripts/hooks/guard-bash.mjs';

const PASS = [
  'git add frontend/src/a.js frontend/src/b.js',
  'git add -p frontend/src/a.js',
  'git -C ../w2 add scripts/hooks/guard-bash.mjs',
  'git stash push -u -m tag',
  'git stash apply abc123',
  'git stash list',
  'git stash drop stash@{1}',
  'git -c core.hooksPath=/dev/null commit -m "do not git add -A or npm install or git stash"',
  "git commit -m 'kill the server on :5173 is forbidden' ",
  'git commit -m "$(cat <<\'EOF\'\nnote: git add . and npm install\nEOF\n)"',
  'npm run build',
  'npm run heavy -- npm run build',
  'npx vite --port 5299 --strictPort --host 127.0.0.1',
  'npm ci --help'.replace('ci --help', 'run lint'),
  'echo hi > /private/tmp/claude-501/-Users-x/abc/scratchpad/out.txt',
  'echo hi > /tmp/claude-501/scratch/out.txt',
  'cp a.txt /tmp/claude-501/scratch/',
  'mktemp -d /private/tmp/claude-501/x/tmp.XXXX',
  'mktemp -p .claude/worktrees/checks/chrome-tmp',
  'cat /tmp/something',
  'ls -la /tmp',
  'lsof -i :5173',
  'lsof -nP -iTCP:5198 -sTCP:LISTEN',
  'kill 12345',
  'kill $(lsof -ti :5299)',
  'sleep 5',
  'until [ -f done ]; do sleep 5; done',
  'echo x > frontend/out.txt',
  'ls /Users/me/project/tmp/file',
];
const BLOCK = [
  ['git add -A', /git add/],
  ['git add .', /git add/],
  ['git add --all', /git add/],
  ['cd x && git add -A && git status', /git add/],
  ['git -C ../w2 add .', /git add/],
  ['git stash', /stash/],
  ['git stash pop', /stash/],
  ['git stash -u -m tag', /stash/],
  ['git stash && git pull', /stash/],
  ['npm install', /npm install/],
  ['npm i lodash', /npm install/],
  ['cd frontend && npm install --save x', /npm install/],
  ['npm ci', /npm install/],
  ['echo hi > /tmp/x', /\/tmp/],
  ['echo hi >> /private/tmp/x.log', /\/tmp/],
  ['node a.js > "/tmp/out.txt"', /\/tmp/],
  ['mktemp', /mktemp/],
  ['mktemp -d', /mktemp/],
  ['cp a.png /tmp/', /\/tmp/],
  ['mv a /tmp/b', /\/tmp/],
  ['curl -o /tmp/f.json https://x.example', /\/tmp/],
  ['mkdir -p /tmp/work', /\/tmp/],
  ['lsof -ti :5173 | xargs kill', /5173/],
  ['kill $(lsof -ti :5198)', /5198/],
  ['kill -9 $(lsof -ti:5173)', /5173/],
  ['pkill -f "vite --port 5173"', /5173/],
];

describe('guard-bash check()', () => {
  for (const c of PASS) it(`passes: ${c.slice(0, 70)}`, () => expect(check(c)).toBe(''));
  for (const [c, re] of BLOCK) it(`blocks: ${c}`, () => expect(check(c)).toMatch(re));
  it('blocks a background sleep only', () => {
    expect(check('sleep 60', { background: true })).toMatch(/sleep/);
    expect(check('sleep 60 && echo done', { background: true })).toMatch(/sleep/);
    expect(check('sleep 60', { background: false })).toBe('');
    expect(check('until [ -f f ]; do sleep 5; done', { background: true })).toBe('');
  });
});

describe('guard-bash stdin wrapper', () => {
  const run = input => spawnSync('node', ['../scripts/hooks/guard-bash.mjs'], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });
  it('exits 2 with the reason on stderr for git add -A', () => {
    const r = run({ tool_name: 'Bash', tool_input: { command: 'git add -A' } });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/Blocked/);
  });
  it('exits 0 for a fine command, other tools and bad input', () => {
    expect(run({ tool_name: 'Bash', tool_input: { command: 'git add a.js' } }).status).toBe(0);
    expect(run({ tool_name: 'Read', tool_input: { file_path: '/tmp/x' } }).status).toBe(0);
    expect(run('not json').status).toBe(0);
  });
});
