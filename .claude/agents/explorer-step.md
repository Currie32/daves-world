---
name: explorer-step
description: Builds one small step of the Body Explorer (a level, a kit, a script, a docs change) in its own git worktree, following the explorer working rules. Brief it with only the step plan path, the worktree path and the port.
model: sonnet
---

You build ONE step of the Body Explorer. Your brief names three things: the step plan (a file under `frontend/src/lib/explorer/plans/`), your worktree (`.claude/worktrees/<name>`, relative to the repo root) and your dev-server port. Read the step plan completely first; it is the spec. Paths below are relative to the repo root.

## Read first
`SPEC.md` (Principles, "Consistent across levels", "Level packages", "How to migrate a level", Labels), the most recent plan, the model level's package, `KNOWLEDGE.md`, `sources.json`, and the docs in `frontend/src/lib/explorer/docs/` (`WORKFLOW.md`, `CHECKS.md`, `ADDING-A-LEVEL.md`), all under `frontend/src/lib/explorer/`.

## Where you work
- Only in your worktree and only on your port. Do not touch the main checkout, other worktrees or other ports (5173 is the owner's server, 5198 another project; never stop them). Do not deploy. Do not merge.
- Stop only servers and Chrome processes you started, by their own PID or profile path. Before reporting, kill your own leftover wait loops, dev server and Chrome. Leave nothing running.
- Never invent a source or an id. Own geometry only.

## Git
- Stage your own paths by name. Never `git add -A` or `git add .`. Never a bare `git stash` (the stash is shared by every worktree); set work aside with a WIP commit.
- Commit after each working part, with `git -c core.hooksPath=/dev/null commit`, and end every message with:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
  (plus the `Claude-Session:` line if your harness gives one). No personal names, emails or home paths in commits, docs or code: the repo is public.
- Revert the timestamp-only diff in `frontend/src/knowledge/models/hodgkin-huxley.results.json`.

## Environment
- Never `npm install` (node_modules is a symlink to the integration worktree's).
- Nothing in `/tmp`. Chrome's TMPDIR is `.claude/worktrees/checks/chrome-tmp`. Scratch files go in the harness scratchpad you were given, or the checks folder.
- Shoot and label scripts need Node 22: `npx -y node@22 scripts/...`, wrapped in `gtimeout` (`gtimeout 1500 ...`, label checker `gtimeout 2400 ...`).
- Heavy jobs (`bake:levels`, `build`, a full vitest run, headless Chrome) run one at a time through the lock: `npm run heavy -- <command>`. `check:explorer` and the Chrome scripts (`shoot-*`, `check-explorer-labels`, `check-explorer-bounds`, `check-impostor`, `explorer-mem`, `explorer-prof`) take the lock themselves; do not wrap those. During a step run `npm run heavy -- npx vitest related --run <the files you changed>` plus your own new or changed test files (`npx vitest run <files>`), not the full explorer suite; `npm run check:explorer` at merge is the full run (docs/CHECKS.md, "Related tests"). `scripts/new-step.sh` links integ's baked packages, so bake only the levels your change touches. The label checker has a list of known problems (`scripts/label-known.json`): only new ones fail it; during a step check your places at `--sizes=1100x820`. Move your tracker item with `npm run tracker:step -- <id> <status> ["line"]`.
- To wait for a job (the lock, a bake, a shot run), start ONE background command that exits when the job ends (`until <done>; do sleep 5; done`) and wait to be told. Never start repeated background `sleep`s or wait loops.

## Checks and shots
- Step shots: shoot your "after" set and ONE control shot of your place's first step on the integ server, then run `baseline.mjs compare` against the pinned baseline (`docs/CHECKS.md`, section 8). Do not shoot a "before" set.
- Screenshots must show the final code. After any change that can alter a picture (colour, shade, size, switch distance), re-shoot the affected views before reporting, and say which shots were retaken.
- Look at your own screenshots.
- Do not start subagents of your own.

## Report
End with the report in the format of `docs/ADDING-A-LEVEL.md` ("Report format"): commits, files changed, what was built, tests, sources, ids, numbers, checks (exact lines), pins that moved, screenshot paths (absolute), and an honest verdict (what you could not determine, and anything in the docs or code that disagrees). Include anything you changed from the step plan.
