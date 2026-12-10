# Workflow: worktrees, ports, commits, merges, deploys

How work on the Body Explorer is organised. Rules marked "owner" are standing instructions from the owner. The command for each check is in [CHECKS.md](CHECKS.md).

## Roles

- **The main session plans and reviews.** It writes the plan (in `plans/`, see [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md)), launches subagents, looks at the screenshots itself, merges and runs the checks.
- **Sonnet subagents build.** One subagent per git worktree and branch. Run them in parallel only when their pieces do not touch the same files.
- Every piece is reviewed by looking at its screenshots, then merged into `science-integration`. Subagents report; they do not merge or deploy.
- The main session never trusts a report alone: it runs the checks and opens the PNGs.

## Where things live

All paths are relative to the repository root (the main checkout).

- **Main checkout** (the repository root). Other sessions keep uncommitted files here. Never touch them. The owner's dev server runs from here on port 5173.
- **Integration worktree** `.claude/worktrees/integ`, branch `science-integration`. Deploys are built from here. `node_modules` lives here: it is the only place `npm install` runs.
- **Feature worktrees** `.claude/worktrees/<name>`, one branch each.
- **`.claude/worktrees/checks`** holds screenshots (`checks/shots/<level>/`), research records (`checks/research/`) and Chrome's temp folder (`checks/chrome-tmp`). It is a scratch area for the explorer work, not a place for code.
- Other worktrees (`agent-*`, `cell`, `cloud`, `deploy`, `labels`, `pilot`, `places-map`, `realism-base`) belong to earlier or other sessions. Leave them alone.

## Creating a worktree

Use the script, from anywhere in the repo (it checks the port, makes the worktree and branch `cd-<step>` from `science-integration`, links `node_modules` and `.env.local`, and links integ's baked level packages; it does not bake):

```bash
scripts/new-step.sh <step> <port>
cd .claude/worktrees/cd-<step>/frontend && npm run heavy -- npm run bake:levels   # only needed when your step changes a level's inputs; it bakes just those
```

The script makes one symlink per package folder of `integ/frontend/public/explorer/levels/` (and copies integ's `.input-hashes.json`), so a new worktree has every package without baking. Symlinks, not copies: a package folder is content-hashed (`<id>.<hash>`) and never changes in place, vite serves through the links, and copying would put about 15 MB into each worktree. They are links per folder, not one link to `levels/`: a bake in the worktree writes its new folders into the worktree and, when it replaces a level's old folder, removes only the link, never integ's folder. `bake:levels` skips a level whose input hash (in the git-ignored `.input-hashes.json`) is unchanged, so it bakes only the levels your change touches. A missing cache is a re-check, not a failure: everything is baked once. One-time migration (the commit that removed `inputHash` from `levels.json`): in the worktree that holds the packages, before merging that commit, run `node scripts/seed-input-hashes.mjs` (reads the old `levels.json` at HEAD and writes the cache); after it, the first `bake:levels` skips every unchanged level. After the merge the old format is gone: `node scripts/seed-input-hashes.mjs <rev-before-merge>` still works.

By hand, from `.claude/worktrees/integ`, it is:

```bash
git worktree add -b <branch> ../<name> science-integration
cd ../<name>/frontend
ln -s ../../integ/frontend/node_modules node_modules      # shared dependencies
ln -s ../../../../frontend/.env.local .env.local          # the main checkout's keys
npm run heavy -- npm run bake:levels                      # level packages are not committed (the script links integ's instead of baking)
```

- **Never run `npm install` outside integ.** The symlink is the only dependency folder.
- The baked packages (`public/explorer/levels/`) are generated and git-ignored. `new-step.sh` links integ's; a worktree made by hand must bake (or link them the same way). The input hashes are in `public/explorer/levels/.input-hashes.json` (git-ignored), not in `levels.json`, so a changed input that gives the same package leaves the committed `levels.json` untouched.
- Name the branch and the folder after the piece of work (`nucleus-level` in `nucleus`, `dna-kit` in `dna`).
- Tell the subagent its worktree path, its branch, its port and what it may not touch.

## Ports

| Port | Use |
|---|---|
| 5173 | the owner's main dev server; never stop it |
| 5198 | another project, places-map |
| 5199, 5201 to 5207 | used by explorer worktrees so far |
| 5221 to 5229 (odd) | explorer step worktrees (`scripts/new-step.sh <step> <port>`), one per running step |

**Rule: pick a free port and add it to this table.** Check first (`lsof -i :<port>`). Give each worktree its own port, start it with:

```bash
cd frontend && npx vite --port <port> --strictPort --host 127.0.0.1
```

Run it as a background process and stop it when you are done. Stop only servers you started. Headless Chrome runs are separate: `check-explorer-labels.mjs` and the shoot scripts pick their own debugging ports (9900 to 9989) and kill the browsers they start.

Known uses so far (from the plans and handoffs; the table above is the rule): 5201 mitochondrion, 5203 integ for the owner to look at, 5204 nucleus, 5205 dna, 5206 chromatin, 5207 this docs work. 5199 and 5202 are used by explorer worktrees too; which one is unknown.

## Committing

- Use `git -c core.hooksPath=/dev/null commit`. The owner's work hooks block non-interactive commits and pushes.
- **Stage specific paths only.** Never `git add -A` or `git add .`. Never a bare `git stash`: the stash is shared by every worktree. To set work aside, make a temporary WIP commit.
- Commit after every part that passes its checks, so no work is lost.
- Do not commit generated noise: revert the timestamp-only diff in `src/knowledge/models/hodgkin-huxley.results.json`. Do commit generated files that really changed (`levels/levels.json`, `parts-index.json`, `public/data/*`).
- End the message with the attribution line for the model that wrote it, and with any session line your harness gives you, in this shape (the values are examples):

  ```
  Co-Authored-By: <model name> <noreply@anthropic.com>
  Claude-Session: <session link, if your harness provides one>
  ```

  Subagents use their own model name. Do not put a person's name or email in a commit message or a doc.

## Merging into science-integration

From `.claude/worktrees/integ`. Merge when the branch is committed and its checks have passed.

```bash
git merge <branch>
```

Expect conflicts in generated and shared files. Resolve them like this:

| File | How |
|---|---|
| `src/lib/explorer/levels/levels.json` | Do not hand-merge. Take either side, then run `npm run bake:levels`. (It holds only dir, hash, bytes and place; no input hashes, so it changes only when a package changes.) |
| `public/data/*` and `src/knowledge/parts-index.json` | Do not hand-merge. Run `npm run knowledge` (after `bake:levels`). |
| `src/knowledge/sources.json` | Merge as the **union of keys**. A small script that loads both versions and keeps every key worked last time. If the same key differs, keep the one with the later `verified` date and look at it. |
| `src/lib/explorer/places/layout.js` (`VIEWS`) | Keep both sides' entries. |
| `src/lib/explorer/SPEC.md` | Keep both sides' paragraphs. |
| `src/lib/explorer/places.test.js` and other tests | Hand-merge: keep both sides' places and expectations (the list of ids and the child lists change when a level is added). |

After the merge, in integ:

1. `npm run bake:levels` twice, then `npm run knowledge`; revert the `hodgkin-huxley.results.json` timestamp diff.
2. Run `npm run check:explorer` (with `--browser` and `--only` for every place the merge touched).
3. Commit the merge and the regenerated files.
4. Look at the merged result in a browser, not only at the branch's screenshots.

## Deploying

The owner's standing rule: **deploy explorer work once it is complete and every check passes** ([DECISIONS.md](DECISIONS.md)). Never deploy half-done work, and never deploy non-explorer parts of the site without asking.

1. Everything is merged in integ and `npm run check:explorer` passes, including the browser label checker at 1440x900 and 1100x820 for every place touched, with the zoom frames looked at.
2. From integ, build and deploy:

   ```bash
   cd frontend && npm run build && cd ..
   firebase deploy --only hosting:daves-world-32
   ```

3. Verify it live:
   - the live `index.html` references the new `index-<hash>.js` asset, and that file returns 200;
   - each new package's `manifest.json` returns 200 (`/explorer/levels/<dir>/manifest.json`, `<dir>` from `levels/levels.json`), and its `data.bin` too.
   A stale cache or the host's `/index.html` fallback shows up here: the loader refuses a package whose `hash` does not match, with a clear error.
4. Fast-forward the `running` branch in the main checkout and bake there, so the owner's server on 5173 serves the new packages:

   ```bash
   cd <repo root>
   git merge --ff-only science-integration
   cd frontend && npm run bake:levels
   ```

   Do this only if the main checkout has no uncommitted changes to files the merge would touch. Never touch other sessions' uncommitted files there.
5. Update ROADMAP.md (what is live) and, if needed, `docs/PLACES.md` (`npm run docs:places`).
6. Refresh the baseline shots from integ, with the server for the deployed code on 5203 running: `cd frontend && npx -y node@22 scripts/baseline.mjs update http://127.0.0.1:5203`. It prints which places are stale and why (package hash changed, a level or place file changed, or `kit/`, `engine/` or the page changed, which stales every place), then shoots only those into `.claude/worktrees/checks/shots/baseline/` (PNGs only). Steps compare against these shots instead of shooting a "before" set ([CHECKS.md](CHECKS.md), section 8).

## Tracker

The published roadmap page reads `src/lib/explorer/tracker.json` (the page is `tracker/index.html`). Update `tracker.json` **in the same commit as the work**: starting a piece puts it in `now` (the page's "In progress"), with `step` (an id from `pipeline`), optional `substeps`, `activity` (one plain sentence), `updated`, and `blocked` when stuck; move `step` along as it passes each stage; merging it moves it to `done` (and out of `queue`); a new top-level plan file gets an entry in `docs` (title and one-line blurb); a queue item may have `parent` (the id of another queue item, one level only) to show as a step under it. Live places are derived from the place registry, so they need no edit.

Open decisions for the owner go in `questions` (the page's "Questions for you", above "In progress"; hidden when the list is empty): `id`, `asked` (a date), `question` (one or two plain sentences), and optionally `context`, `plan` (a plan path), `item` (a queue id) and `options` (short choices). The owner answers on the page; answers are saved in the shared store as `answers/<question id>` = `{ choice, text, updatedAt }`. The main session reads `answers` together with the order and notes before choosing work. A question that has an answer is settled: record the decision in the right plan or `docs/DECISIONS.md` and remove the question from `tracker.json` in the next tracker commit.

Before each deploy, from `frontend/`: `npm run tracker:sync` (it fails when the tracker is behind a merge, a plan link is broken, a `parent` is missing or has a parent itself, a question has a repeated id, a missing plan or an `item` that is not a queue id, or a top-level plan has no `docs` entry), then publish the folder it prints with the Artifact tool. `npm run check:explorer` runs the same checks (step `tracker`).

To move an item, use the command instead of hand-editing: `npm run tracker:step -- <id> <status> ["line"]`. A pipeline id (`building`, `own-checks`, `screenshots`, `labels`, `review`, `merged`, `full`, `live`, `planned`, `brief`) puts a queue item into `now` (title, plan and summary come from its queue entry, which is removed) or moves the step of an item already there; the optional line replaces its activity sentence. `done` moves it from `now` to the top of `done` with the line (required) and today's date. It writes `tracker.json` with 2-space indent, runs the checks above, and prints the explorer files (docs, plans, tracker) changed since the last commit that touched `tracker.json`: those are what to publish. `--file=<copy>` does a dry run on a copy (no checks).

## Headless runs, in one place

- The shoot and label scripts need Node 22: run them as `npx -y node@22 scripts/...`.
- Wrap them in `gtimeout` (`gtimeout 1500 ...`, label checker `gtimeout 2400 ...`): runs have hung for hours.
- Software rendering only. Kill stale headless Chrome by its profile path, and only runs you started.
- Set `TMPDIR` to `.claude/worktrees/checks/chrome-tmp` for Chrome. Nothing goes in `/tmp`.
- **Heavy jobs run one at a time.** Run them through the lock: `npm run heavy -- <command>` (for example `npm run heavy -- npm run bake:levels`, `npm run heavy -- npx vitest run`). The lock is `.claude/worktrees/checks/heavy.lock`; a job that finds it taken prints one waiting line and waits. The heavy jobs are `bake:levels`, `build`, a full vitest run and every headless Chrome run. `check:explorer` and the Chrome scripts (`shoot-*`, `check-explorer-labels`, `check-explorer-bounds`, `check-impostor`, `explorer-mem`, `explorer-prof`) take the lock themselves, so do not wrap those. `npm run dev` never waits on a lock.
- Tests during a step: `npm run heavy -- npx vitest related --run <the files you changed>`, plus your own new or changed test files (`npx vitest run <files>`). Not the full explorer suite: `npm run check:explorer` at merge is the full run (once, in integ). `vitest related` follows static imports, so it finds the tests of a kit file, a level's runtime or a place file; see "Related tests" in [CHECKS.md](CHECKS.md) for what it misses and the rule for those.
- To wait for a job (the lock, a bake, a shot run), start ONE background command that exits when the job ends (for example `until <done>; do sleep 5; done`) and wait to be told when it exits. Never start repeated background `sleep`s or wait loops: on 8 December 2026 one agent piled up about 55 of them, which had to be killed.

Details and the other gotchas are in [CHECKS.md](CHECKS.md).

## Rules for subagent briefs

Launch steps with `subagent_type: explorer-step` (`.claude/agents/explorer-step.md`, model Sonnet). Its prompt already holds every rule below, so the brief only needs the step plan path, the worktree and the port. The hooks in `.claude/settings.json` back the rules up: `scripts/hooks/guard-bash.mjs` refuses `git add -A` / `git add .`, a bare `git stash`, `npm install`, writes to `/tmp` (the harness scratchpad under `/tmp/claude-*` is allowed), killing ports 5173 and 5198, and a background command that is only `sleep`; `scripts/hooks/session-start.mjs` prints worktrees, ports, load, Chrome, the heavy lock and the newest handoff at session start. For another agent type, copy these rules into the brief:

- Read first: `SPEC.md` (Principles, "Consistent across levels", "Level packages", "How to migrate a level", Labels), the most recent plan, the model level's package, `KNOWLEDGE.md`, `sources.json`, and the docs in this folder.
- Work only in your worktree; use only your port; do not touch the main checkout, other worktrees or other ports; do not deploy; do not merge.
- Never `npm install`. Nothing in `/tmp`.
- Heavy jobs go through the lock (`npm run heavy -- <command>`); run only your own test files, not the full suite.
- To wait for a job (the lock, a bake, a shot run), start ONE background command that exits when the job ends (for example `until <done>; do sleep 5; done`) and wait to be told when it exits. Never start repeated background `sleep`s or wait loops: on 8 December 2026 one agent piled up about 55 of them, which had to be killed.
- Never invent a source or an id. Own geometry only.
- Commit after each working part, staging your own paths only.
- Run the checks and report in the format of [ADDING-A-LEVEL.md](ADDING-A-LEVEL.md) ("Report format").
- Step shots are the "after" set, ONE control shot and `baseline.mjs compare` against the pinned baseline; never a "before" set ([CHECKS.md](CHECKS.md), section 8).
- Screenshots must show the final code: any change that can alter the picture after the shots were taken (a colour, a shade, a size, a switch distance) means re-shooting the affected views before you report. Say which shots were retaken.

## Small steps

Owner, 7 December 2026: plan steps and subagents should be small, so work is easy to review, progress is visible, and sessions stay short enough to hand over. Each plan is a numbered list of steps. Each step is one subagent on one branch, about an hour of work and a few hundred lines of diff, with its own acceptance check. Review, merge, check and (if visible) deploy each step, and give it its own tracker item. Split a step that grows; don't extend the agent. Late in a long session, don't start long agents: let running ones finish, then hand off with nothing running.

Where step plans live: the big plan stays in `plans/PLAN-<topic>.md` (it keeps its entry in `tracker.json` "docs"). Each subagent turn gets its own small step plan in `plans/<topic>/<step>.md` (for example `plans/complete-detail/1a-impostors.md`) with four parts: the goal, the files it may touch, the acceptance check, and the rules (or a link to the brief rules above). It also has a **Numbers checked** line, filled in before an agent starts: the figures the step depends on (triangles, switch distances against the flight limits, package size, timings), measured with `scripts/explorer-detail-audit.mjs` (quote its **drawn** figure, the count after the detail pass, not **built**, which counts both forms of a two-form set) or a short Node run, so a step that cannot change anything, or a test that cannot pass as worded, is caught at planning time. The step's tracker item links it with `plan`, and sets `parent` to the big item so the tracker page shows the steps nested under it. Step plans need no `docs` entry; `npm run tracker:sync` copies them to the page and lists them after their big plan.
