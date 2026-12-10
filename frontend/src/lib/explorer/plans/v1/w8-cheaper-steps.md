# Step w8: cheaper steps

Part of `../PLAN-v1.md` phase 0. Owner approved, 9 December 2026. Runs alongside w7 (which owns `scripts/baseline*.mjs`, `scripts/shoot-steps.mjs` and `docs/CHECKS.md` section 8: don't touch those). One subagent turn, about an hour and a half. No visible change for users.

## Why
On 9 December, with 3 agents at once, most of each step's wall time went on the heavy-job lock and on repeated work:
- each agent ran the full explorer vitest, and the coordinator ran it again after the merge;
- each new worktree baked every level, though the baked packages sit in content-hashed folders and could be shared (one agent copied them from integ by hand);
- `bake:levels` rewrites `inputHash` in the committed `levels/levels.json` whenever any input changed, even when no package changed: an extra commit after most merges, and a merge conflict that needed a re-bake;
- the label checker's known failures (on integ too) were re-investigated by two steps;
- the coordinator hand-edits `tracker.json` after every step.

## Goal
1. **Related tests during a step, the full run at merge.** Document in `docs/WORKFLOW.md` and `.claude/agents/explorer-step.md`: a step runs `npm run heavy -- npx vitest related --run <changed files>` (plus its own new tests), not the full explorer suite; `npm run check:explorer` at merge is the full run. Check that `vitest related` picks up the right tests for a few real cases (a `kit/` file, a level runtime, a place file) and say what it found. If it misses tests that import through the level registry, add a short fallback rule.
2. **Shared baked packages.** `scripts/new-step.sh` links (or copies, if links break vite) the integ worktree's `frontend/public/explorer/levels/*` package folders into the new worktree, so a step only bakes the levels its own change touches (`bake:levels` already skips up-to-date ones). Packages are content-hashed, so sharing is safe; the worktree must still be able to write new package folders of its own without touching integ's. Say which way you chose and why.
3. **No `inputHash` in the committed index.** `levels/bake.js` keeps input hashes in a git-ignored cache (for example `frontend/public/explorer/levels/.input-hashes.json`, next to the packages), and `levels/levels.json` keeps only what the runtime needs (dir, hash, bytes, place). Behaviour must not change: an unchanged input still skips the bake; a missing cache means a re-check, not a failure. Check every reader of `levels.json` (runtime, tests, `check-explorer.mjs`, tracker) still works.
4. **Known label failures.** `scripts/check-explorer-labels.mjs` reads a committed list of known problems (`scripts/label-known.json`: place, size, layer, step, kind, label text) and reports them as "known", separately; the exit code and the "problems" count cover only new ones. Seed it with today's known set, after confirming each on integ (port 5203, read-only):
   - neuronCell tour step 1 "One membrane wraps the whole cell", target covered by "ui", t = 3.0 and 4.8, 1100x820;
   - synapse tour items: healthy step 7 "Mg²⁺ plug pushed out"; Alzheimer's steps 3 "SNARE proteins zip up", 7 "Mg²⁺ plug pushed out", 10 "new AMPA receptor delivered".
   Each entry has a one-line reason and the date. A known entry that no longer occurs is reported as "fixed: remove it". Documented: steps run one size (1100x820) for their own places; both sizes run at merge.
5. **Tracker step command.** `npm run tracker:step -- <id> <status> ["done line"]`:
   - `building` (or another pipeline step id) puts or moves the item into "now" (taking title, plan and summary from its queue entry, which it removes);
   - `done` moves it from "now" to the top of "done" with the line and today's date;
   - it writes `tracker.json` with 2-space indent, runs the sync checks, and prints the files that changed since the last sync so the coordinator knows what to publish.
   Use the existing `scripts/tracker-lib.mjs`; add tests to `tracker-lib.test.js`.

## Files it may touch
- `scripts/new-step.sh`, `frontend/src/lib/explorer/levels/bake.js` (and its tests), `frontend/src/lib/explorer/levels/levels.json` (the format change, once), `frontend/.gitignore` if needed, `frontend/scripts/check-explorer-labels.mjs`, new `frontend/scripts/label-known.json`, `frontend/scripts/tracker-lib.mjs`, `tracker-lib.test.js`, `tracker-sync.mjs` or a new `tracker-step.mjs`, `frontend/package.json` (one script line), `docs/WORKFLOW.md`, `.claude/agents/explorer-step.md`, `docs/CHECKS.md` outside section 8.

## Acceptance
- A fresh `new-step.sh` worktree has every level package without baking, and its dev server serves a place (one quick check).
- After a merge that changes a level's inputs but not its output, `git status` in integ shows no change to `levels.json`.
- Label checker on synapse and neuronCell at 1100x820 (under the lock): only known problems, exit 0; editing one known entry's text makes it exit 1 (shown, then reverted).
- `tracker:step` tests pass; a dry run on a copy moves an item now → done correctly.
- `vitest related` findings reported; the full explorer vitest once under the lock; eslint clean; `npm run check:explorer` passes on the branch.

## Rules
- The brief rules (the explorer-step agent type has them). Heavy jobs through the lock. Don't touch w7's files.
