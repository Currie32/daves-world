# Step w1: one heavy job at a time, and a lighter vitest

Workflow step, approved by the owner on 8 December 2026. One subagent turn, about an hour. No visible change, so no screenshots and no deploy.

## Why
Three agents ran bake, vitest and headless Chrome at once on 8 December, and the load reached 100 to 200. Chrome broke and tests timed out. Today the main session decides by hand when an agent may start Chrome. This step makes the machine itself run heavy jobs one at a time, and makes vitest use less memory.

## Goal
1. **A lock for heavy jobs.** One lock file, `heavy.lock`, in the `checks` worktree folder (the sibling of `integ`; find it the way `scripts/check-explorer.mjs` finds `chrome-tmp`). The heavy jobs are: `bake:levels`, `build`, a full vitest run, and every headless Chrome run. A job that finds the lock taken waits for it, and prints one line saying it is waiting.
   - Use macOS `/usr/bin/lockf` (it waits by default; `-k` keeps the file). `flock` is not installed, and we install nothing.
   - Add `scripts/heavy.mjs`. It works two ways:
     - as a command: `node scripts/heavy.mjs <command> [args...]` runs the command under the lock;
     - as an import for the Chrome scripts: `await holdHeavyLock()` at the top re-runs the current script under the lock, unless the lock is already held.
   - Nesting: the wrapper sets `HEAVY_LOCK_HELD=1` for the command it runs. Any job that sees it runs at once. Without this, `build`, which bakes through `prebuild`, would wait for itself forever.
   - When the `checks` folder does not exist (another machine, CI), run the command with no lock.
   - Add `"heavy": "node scripts/heavy.mjs"` to `package.json` scripts. **Do not change** `dev`, `predev`, `build`, `test` or `pretest`. The owner's dev server must never wait on a lock.
   - Wire it in:
     - `scripts/check-explorer.mjs`: hold the lock for the whole run (the bake, vitest, knowledge and build steps and the browser label checks), so a check run is one heavy job;
     - every script that starts Chrome: `shoot-steps`, `shoot-zoom`, `shoot-anchor-zoom`, `check-explorer-labels`, `check-explorer-bounds`, `check-impostor`, `explorer-mem`, `explorer-prof`.
   - Tests in `scripts/heavy.test.js`:
     - a second holder waits until the first lets go;
     - with `HEAVY_LOCK_HELD=1`, it runs at once;
     - with no `checks` folder, it runs with no lock;
     - the exit code passes through.
     Use a lock file in a temporary folder made under the worktree, never `/tmp`.
2. **Vitest config.** Today there is none, so vitest uses its defaults: forks, and one worker per core less one.
   - Add `frontend/vitest.config.js` that merges `vite.config.js` (`mergeConfig`) and sets `test.pool: 'threads'` and `test.maxWorkers: 2`.
   - Try `test.isolate: false`. Keep it only if the full suite passes with it three times in a row. Report what happened either way.
   - **Do not edit `vite.config.js`.** The main checkout has uncommitted changes to it, and the fast-forward after a deploy would fail.
   - If some test files need forks (WASM, workers, global state), use `test.poolMatchGlobs` for those files, and list them in the report.
3. **Measure before and after**, on a quiet machine, with the lock held: `node scripts/heavy.mjs npx vitest run src/lib/explorer scripts`.
   - Measure the wall time and the peak total memory of the whole process tree.
   - `/usr/bin/time -l` gives the time, but its "maximum resident set size" covers only the largest single process, not the workers together. So also sample the tree's summed RSS once a second with `ps`, in a small script under `scripts/`, and report the peak.
   - Report one row each for before, after, and after with `isolate: false` if you tried it.
4. **Docs.**
   - `docs/WORKFLOW.md`, "Headless runs, in one place": run heavy jobs through `npm run heavy -- …`; Chrome scripts take the lock themselves; agents run only their own test files (`npx vitest run <files>`); the full suite runs once on integ after each merge.
   - `docs/CHECKS.md`: add the lock and the config, and replace the advice about timeouts under load if it no longer applies.
   - The brief rules section in `WORKFLOW.md`: add "heavy jobs go through the lock; run only your own test files".
   - Add a waiting rule to both "Headless runs" and the brief rules: to wait for a job (the lock, a bake, a shot run), an agent starts ONE background command that exits when the job ends (for example `until <done>; do sleep 5; done`), and is told when it exits. Never repeated background `sleep`s or wait loops. On 8 December the 2e1 agent piled up about 55 sleep and wait-loop tasks, which had to be killed.

## Files it may touch
- New: `scripts/heavy.mjs`, `scripts/heavy.test.js`, `frontend/vitest.config.js`, a memory-sampling script under `scripts/`.
- Edit: `package.json` (only the one new script line), the Chrome-starting scripts listed above, `scripts/check-explorer.mjs`, `docs/WORKFLOW.md`, `docs/CHECKS.md`.
- Not `vite.config.js`, not any level or engine code, not `package-lock.json`.

## Acceptance
- `scripts/heavy.test.js` passes.
- **Manual lock test:** start two `npm run heavy -- sleep 5` jobs together. The second waits, says it is waiting, and finishes about 10 s after the first started.
- The full explorer vitest passes with the new config, with no tests skipped or loosened.
- The table of measurements is in the report and in `docs/CHECKS.md`. Peak memory goes down. If time goes up by more than 30%, say so and propose `maxWorkers: 3`.
- `npm run check:explorer -- --skip=build` passes and holds the lock while it runs. Check with `lockf -t 0 <lock> true` from a second shell: it must fail while the check runs.
- eslint is clean.

## Numbers checked (8 December 2026)
- vitest 3.2.7 in integ's `node_modules`; no `vitest.config.*`, and no `test` block in `vite.config.js`.
- `/usr/bin/lockf` and `/usr/bin/shlock` are present; `flock` is not.
- The full explorer suite after the 2b2 merge: 37 files, 590 tests (593 on the 2e1 branch). Under load, `tour`, `mitochondrion`, chromatin and nucleosome tests time out at 5 s.
- Eight scripts start Chrome (listed above); `check-explorer.mjs` starts the label checker as a child process.
- The main checkout has uncommitted changes to `frontend/vite.config.js` (9 lines), so that file is left alone.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`.
- Run the before measurement first, then make the changes.
- Wait for long jobs with one background command that exits when the job ends, never repeated `sleep`s.
- Only one headless Chrome. This step needs Chrome only for the check-explorer acceptance run, and only if `--browser` is used; skip `--browser`.
