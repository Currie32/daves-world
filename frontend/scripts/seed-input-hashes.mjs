// One-off migration: writes public/explorer/levels/.input-hashes.json from a levels.json that still has inputHash (the old format),
// so the first bake after the format change skips every level whose inputs did not change instead of baking all of them.
//   node scripts/seed-input-hashes.mjs [git-rev]     (default HEAD; run it BEFORE merging the format change, in the worktree that has the packages)
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rev = process.argv[2] || 'HEAD';
const r = spawnSync('git', ['show', `${rev}:frontend/src/lib/explorer/levels/levels.json`], { cwd: FRONTEND, encoding: 'utf8', maxBuffer: 1 << 26 });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
const levels = {};
for (const [id, v] of Object.entries(JSON.parse(r.stdout).levels)) if (v.inputHash) levels[id] = { inputHash: v.inputHash, dir: v.dir };
if (!Object.keys(levels).length) { console.error(`${rev}: levels.json has no inputHash (nothing to seed; the next bake re-checks everything)`); process.exit(1); }
const out = join(FRONTEND, 'public/explorer/levels/.input-hashes.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ levels }, null, 1) + '\n');
console.log(`seeded ${Object.keys(levels).length} level(s) from ${rev} into ${out}`);
