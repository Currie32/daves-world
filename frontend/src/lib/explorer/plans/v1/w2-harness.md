# Step w2: harness setup (agent type, guard-rail hooks, session start, step helper)

Part of `../PLAN-v1.md` phase 0 (way of working). Owner approved, 8 December 2026. One turn, about an hour. Do it after (or together with) the heavy-job lock step (`../complete-detail/w1-heavy-lock-vitest.md`), so the agent type and the hooks can point at the lock.

## Goal
Move the rules that today live only in prose (and get broken) into the Claude Code harness, so that every agent follows them without being told, and each session starts from the real state.

## What to build
1. **A custom subagent type** in `.claude/agents/explorer-step.md` (repo root, committed), with `model: sonnet`.
   - Its prompt holds the standing brief rules from `docs/WORKFLOW.md` ("Rules for subagent briefs") plus:
     - work only in your worktree and on your port;
     - the git rules: stage your own paths by name, no `git add -A`, no bare stash, commit with `-c core.hooksPath=/dev/null` and the Sonnet co-author line;
     - never `npm install`; nothing in `/tmp` (Chrome TMPDIR is `.claude/worktrees/checks/chrome-tmp`);
     - heavy jobs and headless Chrome go through the lock;
     - wait with ONE background command that exits when the job ends, never repeated `sleep`s; kill your own leftover loops, dev server and Chrome before reporting;
     - retake shots after any visual change;
     - no subagents of your own;
     - report in the format of `docs/ADDING-A-LEVEL.md`.
   - Briefs then only name the step plan, the worktree and the port.
   - The repo is public: no home paths in the file. Use paths relative to the repo root.
2. **Guard-rail hooks**, `PreToolUse` on Bash, in `.claude/settings.json` (committed). The script lives in `scripts/hooks/` and blocks with a clear message:
   - `git add -A`, `git add .`, and a bare `git stash` / `git stash pop`;
   - `npm install` / `npm i`;
   - a command that writes to `/tmp` (except the harness's own scratch path, if it needs one);
   - killing the process on port 5173 or 5198 (`kill` / `lsof … | xargs kill` patterns aimed at those ports);
   - a background command that is only `sleep N`.

   Test the script with a small table of commands that must pass and must block (Node or shell test).
3. **A SessionStart hook** that prints, in a few lines:
   - `git worktree list`, marking each worktree "removable" when it is clean and its HEAD is in science-integration, master or running;
   - listening dev ports (5173, 5198, 5203 and the step ports);
   - the load average;
   - running headless Chrome;
   - whether the heavy-job lock is held;
   - the newest `HANDOFF-*.md` in `.claude/worktrees/checks/`;
   - a warning when another Claude session is active in the integ worktree, if that can be detected cheaply. If it can't, print a reminder that only one coordinating session should work in integ at a time.
4. **`scripts/new-step.sh <step> <port>`:** creates `.claude/worktrees/cd-<step>` on a new branch `cd-<step>` from science-integration, symlinks `frontend/node_modules` and `frontend/.env.local` to integ's, checks the port is free, and prints the worktree path and port for the brief.
5. **Optional:** `/fewer-permission-prompts`, if read-only commands still prompt; a status line showing load and the lock.

## Files it may touch
- `.claude/agents/explorer-step.md`, `.claude/settings.json` (never `settings.local.json`), `scripts/hooks/*`, `scripts/new-step.sh`.
- `docs/WORKFLOW.md`: point the brief rules and "Creating a worktree" at the agent type and the script.

## Acceptance
- The hook test table passes. A real attempt at `git add -A` in a scratch worktree is refused with the message.
- A new session prints the SessionStart summary, and it matches `git worktree list` and `lsof`.
- `scripts/new-step.sh test 5299` makes a working worktree (`npm run build` works there), and it is removed afterwards.
- One real step is run with `subagent_type: explorer-step` and a three-line brief, and follows the rules without reminders.

## Rules
- Use the `update-config` skill for `settings.json` and the hooks.
- Load the `claude-code-guide` agent if the hook or agent-file format is unclear; don't guess.
