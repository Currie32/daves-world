# Checks

Every check for the Body Explorer, with the exact command and what passing looks like. Run them from `frontend/` in your own worktree (see [WORKFLOW.md](WORKFLOW.md)).

**One command runs the automatic ones:**

```bash
npm run check:explorer                                              # bake, vitest, eslint, tracker, knowledge, build
npm run check:explorer -- --browser http://127.0.0.1:5207 --only=dna,nucleus   # and the browser label checker for those places
```

`scripts/check-explorer.mjs` prints a summary table (step, pass or FAIL, seconds, key numbers) and exits non-zero if any step fails. It never deploys or commits, and changes no tracked file except reverting the timestamp-only diff described below. If a vitest file fails, it reruns the failed files once, alone, and says so in the table.

The screenshots (steps and zoom frames) are not part of that command: you look at them yourself.

Read [Gotchas](#gotchas) before you run anything headless.

## The heavy-job lock and the vitest config

Bake, build, a full vitest run and every headless Chrome run are heavy. Three at once (8 December 2026) pushed the load to 100 to 200, broke Chrome and timed tests out, so they now run one at a time through `.claude/worktrees/checks/heavy.lock` (macOS `/usr/bin/lockf`; `scripts/heavy.mjs`).

- `npm run heavy -- <command> [args]` runs the command under the lock. If the lock is taken it prints one `heavy: waiting ...` line and waits.
- `check:explorer` and the eight Chrome scripts take the lock themselves (`await holdHeavyLock()` at the top re-runs the script under the lock). The wrapped job gets `HEAVY_LOCK_HELD=1`, so anything it starts (`build` runs `prebuild`, which bakes) runs at once instead of waiting for itself.
- With no `checks` folder (another machine, CI) everything runs with no lock. `npm run dev` and `npm test` never take it.
- Check it: while a check runs, `lockf -t 0 .claude/worktrees/checks/heavy.lock true` must fail.
- Wait for a job with one background command that exits when it ends, never repeated `sleep`s.
- `frontend/vitest.config.js` merges `vite.config.js` and sets `pool: 'threads'`, `maxWorkers: 2` (defaults were forks, one worker per core less one). `scripts/tree-mem.mjs <command>` reports wall time and the peak summed memory of the whole process tree (`/usr/bin/time -l` shows only the largest single process).

Measurements of `npx vitest run src/lib/explorer scripts` on a quiet machine:

| Config | Wall time | Peak memory (whole process tree) | Result |
|---|---|---|---|
| Before: no config (forks, one worker per core less one) | 89 s | 2,924 MB (10 processes) | 39 files, 608 tests passed; 1 unhandled `Timeout calling "onTaskUpdate"` error, exit 1 |
| After: `pool: 'threads'`, `maxWorkers: 2` (kept) | 107 s | 1,349 MB (3 processes) | 608 passed, exit 0 |
| After, plus `isolate: false` (3 runs) | 74 to 79 s | 1,833 to 2,077 MB | 608 passed all three times |

Measured 8 December 2026 (step w1), at a load of about 4 to 6, peak memory sampled once a second by `scripts/tree-mem.mjs`. The kept config halves the peak memory and ends the `onTaskUpdate` timeouts, for 20% more time. `isolate: false` is faster but uses about 40% more memory than the kept config, and it shares module state between test files, so it is not used. Memory is the goal here: several agents share one machine.

## The checks

| # | Check | Command | Passing looks like |
|---|---|---|---|
| 1 | Bake the level packages | `npm run bake:levels` | `levels: N baked, M up to date (x s)`. **Run it twice**: the second run says `levels: 0 baked, <all> up to date`. At this commit that is `0 baked, 6 up to date` (6 packages: dna, hippocampus, mitochondrion, nucleosome, nucleus, transport). |
| 2 | Unit tests | `npm test` (runs the bake first through `pretest`) or `npx vitest run` | `Test Files N passed`, `Tests N passed`, no failed. At commit 0062ef7: 41 files, 541 tests. |
| 3 | Lint | `npx eslint src/lib src/knowledge scripts` | No output, exit 0. (`.jsx` files are linted with the React compiler rules.) |
| 3b | Roadmap tracker | `node scripts/tracker-sync.mjs --check` (part of `check:explorer`; skip with `--skip=tracker`) | `tracker: checks passed`. Fails when a merge touched `src/lib/explorer/` after the last change to `tracker.json`, a now/queue item links a missing plan, or a plan has no `docs` entry (see WORKFLOW.md, Tracker). |
| 4 | Knowledge graph | `npm run knowledge` | Exit 0. Then `git status` shows no generated file changed except the timestamp in `src/knowledge/models/hodgkin-huxley.results.json`, which you revert (see Gotchas). `parts-index.json` and `public/data/*` change only when you changed a part or step file. |
| 5 | Production build | `npm run build` | Exit 0 (`prebuild` runs `export-graph` and `bake:levels`). Report the `BodyExplorer-*.js` gzip size (about 529 kB at 0062ef7). No generator may be in a browser chunk: `grep -l <a name only the generator uses> dist/assets/*.js` finds nothing (SPEC.md, "How to migrate a level", step 8). |
| 6 | Label pins | `npm run labels:pins <placeId...>` (no `--force`) | Last line `every label has a pin`. No line says `FAILED`. Existing pins print as `kept`; report any pin that moved (`git diff src/lib/explorer/pins/`). |
| 7 | Browser label checker | see below | One line per size and place: `1440x900 <place>: N views, 0 problem(s)`, the same for `1100x820`, then `No overlay problems.`, exit 0. |
| 8 | Step screenshots | see below | You looked at every PNG, in every layer and look, and fixed what reads badly. |
| 9 | Zoom frames | see below | The parent's close-up and the child's arrival show the same object; no pop at the switch. |
| 10 | Detail audit | `npx vite-node scripts/explorer-detail-audit.mjs [--only=id,id] [--view=1440x900] [--json]` | Read-only. It runs the detail pass first (`engine/detail.js` `view`, as `engine.js` drawScene does, until the choice settles) and reports **drawn** (after the pass: one form per instance, live instances only; the figure to quote and to compare with the budgets and with `__explorer.info()`) **submitted** (after the pass, but counting instances hidden by scale 0 too: what three.js's `renderer.info`, so `__explorer.info()`, reports; compare it with the browser) and **built** (before the pass, the old figure that counts every form). Options `--detail=low|full`, `--pr=1`. Two tables: per place the triangles drawn at the default pose by level of detail, instances, draw calls, and the nearest simplified thing (distance and apparent pixels); and the free camera's reach against the built extent. About 10 s, no browser. Compare with the budgets in `plans/PLAN-complete-detail.md` section 6 (3 M triangles laptop, 400 k software) and with the reach rule (ADDING-A-LEVEL.md, "Complete-detail rules"). |

The complete-detail pieces have their own unit tests, part of check 2: `kit/lod.test.js` (pixel rule, hysteresis, dither), `engine/detail.test.js` (per-instance levels, budget, owner; two `todo`s for the bounds contract that Task 3 turns on), `tiles.test.js` (tiles round the camera, bounds over completed tiles) and `levels/instances.test.js` (worker messages, tile store, eviction, bounds following readiness). In the browser `window.__explorer.detail()` shows the registered groups, triangles, `overBudget` and tile counts.

Do 1 to 6 before each commit that touches code or data; 7 to 9 before you report a level or place as done. Run 7 for **every place you touched**, and for the parent that gained a link.

The fast label check is part of `npm test` (`labels.test.js`, about 15 s for all places, no browser). It fails with one line per problem, for example `synapse/mg-out label 0 "Mg²⁺ plug pushed out": hidden behind nmda at t=7.10 (1100x820)`. Labels not yet pinned are listed in `UNPINNED` in that file.

## 7. The browser label checker

Start your own dev server first (own port, background; see [WORKFLOW.md](WORKFLOW.md)):

```bash
npx vite --port 5207 --strictPort --host 127.0.0.1
```

Then, one place at a time:

```bash
export TMPDIR=.claude/worktrees/checks/chrome-tmp      # path from the repo root; use the absolute path of that folder
gtimeout 2400 npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:5207 --only=<place> --sizes=1440x900,1100x820
```

- The checker runs the free camera (the default), so it also covers the page's navigation buttons (`.bx-navbtns`) as page controls and the free-mode label rules (a place's own labels wait for 300 ms of stillness).

- Places open in explore mode; the script starts the place's tour (`startTour(0, { play: false })`) and then walks the steps. Its results are the same as the old guided mode's.
- It walks every step (and layer) of the place in headless Chrome and checks what depends on fonts and the page: text boxes that overlap each other or the page's controls, boxes outside the view, labels whose target is not drawn, boxes that move while a step plays.
- **Known problems.** `scripts/label-known.json` lists understood, unfixed problems (`place`, `size`, `layer`, `step`, `kind`, label `text`, optional `by` and `t`, a one-line `reason` and the `date`). The checker prints them under "known", separately; the exit code and the "N problem(s)" count cover only new ones. A known entry that no longer occurs (its place and size were checked) is printed as "fixed: remove it"; remove it in your commit (an entry with `"intermittent": true` is never reported as fixed). Confirm a new entry on integ before adding it. Kinds: `target-hidden`, `hidden`, `outside`, `overlap`, `covered`, `drift`, `error`.
- Sizes: during a step, check your own places at one size, `--sizes=1100x820`. At merge, both sizes run.
- It exits 1 if it finds a new problem and saves screenshots of the failures in `frontend/label-check/` (git-ignored).
- `--measure-sizes` checks nothing: it measures the engine's real view size and writes `labelSizes.json`, which the pin tool and the fast check use. Only run it if the page layout changed.

## 7b. Related tests

During a step run `npm run heavy -- npx vitest related --run <the files you changed>` and your own new or changed test files; `npm run check:explorer` at merge is the full run. Measured on 9 December 2026 (w8), in a worktree with the full explorer suite:

| Changed file | Tests picked |
|---|---|
| `kit/lod.js` (a kit file everything uses) | 27 files, 456 tests: `lod`, `instancedLod`, every level test, all place tests, the neuronCell snapshot, bake, loader, tour, labels |
| `levels/nucleus/runtime.js` (a level runtime) | 18 files, 398 tests: the registry-level tests (`places`, `placesTree`, `bake`, `loader`, `nucleus`, every other level test) |
| `places/synapse.js` (a place file) | 21 files, 418 tests, including `synapse.lod` and `ampa.lod` |
| `levels/nucleosome/tileGen.js` | 2 files, 45 tests: `nucleosome`, `instances` |
| `kit/hippoSection.js` | 18 files, 398 tests |

It follows static imports and `import.meta.glob`, so the level registry (`levels/index.js`, `bake.js`) pulls in the registry-level tests: it did not miss one of them in these cases, and no fallback is needed for a level, kit or place file. It can miss what is reached only at run time (a `fetch` of a baked package, a path built from a string, a script run as a child process). For such a change, add the test by hand: `npx vitest run <that test file>`. A change to `scripts/*.mjs` is covered by `scripts/*.test.js`: run that file by name.

## 8. Step screenshots

```bash
LAYERS=healthy,alzheimers,side gtimeout 1500 npx -y node@22 scripts/shoot-steps.mjs shoot http://127.0.0.1:5207 <place> <outDir> [1440x900]
```

- Output: `<place>-<W>x<H>[-<layer>]-step<N>[-<look>].png`, one per step, per layer, per look. Leave `LAYERS` out for a place without layers.
- Put `outDir` under `.claude/worktrees/checks/shots/<name>/`.
- Look at every PNG yourself (the Read tool opens images). Hide the caption in your head: does the picture explain the step? Use the checklist in [REALISM.md](REALISM.md).
- Steps are shot as a tour (the script calls `startTour`). `EXPLORE=3,9` shoots the place in explore mode instead (no dock, motion running), with the ambient clock paused at each of those seconds: `<place>-<W>x<H>-explore<N>.png`.
- `CLOSE="x,y,z,dist;..."` also shoots close-ups at points in the place's own units.
- `NAV=orbit` in the environment loads the page with `?nav=orbit` (the old OrbitControls and fixed-anchor triggers instead of the free camera, which is the default). Use it to show that the old behaviour is unchanged: shoot a baseline from a server running the older code, shoot the same places with `NAV=orbit` against the new code, and diff.
- **A step takes its "after" set plus ONE control shot, and compares with the pinned baseline** (`scripts/baseline.mjs`). It does not shoot a "before" set: the baseline holds the step shots of the deployed version, outside the repo, in `.claude/worktrees/checks/shots/baseline/<place>/<size>/` with a `baseline.json` (commit, package hash, date, size, shoot-script version). The default size is 1100x820; use 1440x900 only when the step plan asks.

  ```bash
  npx -y node@22 scripts/shoot-steps.mjs shoot http://127.0.0.1:<port> <place> <outDir>/after 1100x820      # the "after" set (add STILL=1, as the baseline does)
  npx -y node@22 scripts/baseline.mjs control http://127.0.0.1:5203 <place>     # ONE control shot: the place's first step on the integ server against the baseline
  npx -y node@22 scripts/baseline.mjs compare <outDir>/after <place> [--limit=1.5]   # step, percent of pixels that differ, pass or fail
  npx -y node@22 scripts/baseline.mjs status                                     # which places are stale and why
  ```

  - `control` catches drift between the baseline and today's renderer (a Chrome update, the machine's load). If it differs by more than 0.3 points, the baseline is stale: refresh it with `node scripts/baseline.mjs update http://127.0.0.1:5203 --only=<place>` (from integ) and say so in the report.
  - `compare` refuses a baseline that is stale for the place (its package hash changed, or a file the place imports changed, as of the commit where the branch left `science-integration`), and says why. "Imports" comes from a static import graph of `src/` (`scripts/import-graph.mjs`): a place's own file (or a packaged level's folder, without `bake.js`), everything they import, plus the shared engine set (`engine.js` and what it imports, `places/index.js`, `levels/loader.js`, `kit/materials.js` ...), which stales every place. A change to `kit/instancedLod.js` stales only the places that reach it (synapse, actionPotential, ampa, membrane, mitochondrion). The page, the panels (`components/explorer/`) and `index.css` stale nothing; `package.json`, `vite.config.js`, `index.html` and `scripts/shoot-steps.mjs` stale everything. A file the graph no longer knows (deleted or renamed) stales everything. A step that changes its own place on purpose is judged against the baseline of the code it started from.
  - Shots for the baseline and the control are taken with `?still` (`STILL=1`, which `baseline.mjs` sets itself), which stands the ambient clock still. Measured on 10 December 2026 (same code, two shoots): dna step 1 differs 0.06%, nucleosome steps 0.09 to 0.17%, hippocampus steps 0.05 to 0.28% (the circuit step's beads run on the real clock, so hippocampus sits closest to the 0.3 limit). Before the flag, the nucleosome control differed by up to 21%. If a place still moves, judge it against its own control plus 0.3 points, not a fixed limit, and say which place.
  - Shots show the **3D view only**: the page's labels, panels, dock and buttons are hidden (`visibility`, so the layout does not move) and the picture is clipped to the stage, so a UI change cannot move pixels (the label checker covers the UI). `OVERLAYS=1` keeps them. Each shot is taken when the engine reports no flight, fade or transition and two low-quality frames 200 ms apart are identical (cap `SETTLE_MAX` seconds, default 8; `baseline.mjs update` reports the shots that hit the cap, which are places with an endless animation). With `STILL=1` each step's camera and fades jump to the step (`__explorer.goToStep(i, { instant: true })`), with no flight.
  - `baseline.mjs update` and `control` take the heavy-job lock once and shoot every place in one Chrome and one tab (`shootPlace` in `shoot-steps.mjs`), loading each place fresh by URL. Software rendering only.
  - After each deploy the main session runs `update` ([WORKFLOW.md](WORKFLOW.md), Deploying, step 6). Only stale places are reshot.
- Compare two arbitrary sets (a refactor that must not change the picture, two branches):

  ```bash
  npx -y node@22 scripts/shoot-steps.mjs diff <dirA> <dirB> [diffOutDir]
  ```

  It prints, per picture, the share of pixels that differ (a pixel counts when a colour channel differs by more than 24 of 255). A shared-generator change should differ by well under 1 percent (the nucleus extraction stayed under 0.15 percent).

## 9. Zoom frames

Mid-flight frames are hard to get (see Gotchas), so the usual test is: the parent's close-up on the anchor next to the child's arrival.

```bash
# continuous frames through the zoom, in virtual time (a frame every 150 ms), then a few seconds after arrival
gtimeout 1500 npx -y node@22 scripts/shoot-zoom.mjs <baseUrl> <fromPlace> <stepIndex> <toPlace> <outDir> [WxH] [afterMs] [everyMs] [look]

# the same in real time, first close up on the anchor in the parent (the parent is hard-coded to neuronCell)
STEP=3 TO=mitochondrion ANCHOR=mitochondrion/anchor.js:MITO_ANCHOR DIR=24.3,10.2,228.5 WIDE=1.2 \
  gtimeout 1500 npx -y node@22 scripts/shoot-anchor-zoom.mjs <baseUrl> <outDir> [WxH] [parentDist] [look]
```

- `STEP` is the zero-based step of the parent that holds the link, `TO` the child, `ANCHOR` is `<module under levels/>:<export>`, `DIR` the child's default camera position, `WIDE` the factor for the last picture. The defaults are the transport level's.
- Look at the frames: same size, place, shape and colours before and after the switch? Is the cut shown happening, not appearing?

## Gotchas

- **Node 22.** The headless scripts need Node 22 (global `WebSocket`). The shell's Node may be older (20 here). Run them as `npx -y node@22 scripts/<name>.mjs`. `vite-node`, vitest, eslint, bake and build run on the default Node.
- **Always wrap headless runs in `gtimeout`** (for example `gtimeout 1500 ...`, label checker `gtimeout 2400 ...`). Runs have hung for hours. `check:explorer` does this for you with a per-place limit (`--timeout=SECONDS`, default 2400).
- **Software rendering only** (`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`; the scripts already do this). Never use the GPU the owner's browser is using.
- **Kill stale headless Chrome by its profile path.** The scripts kill the browsers they start, even on a crash, but a killed parent can leave one behind. Find them with `ps -eo pid,etime,command | grep -E 'user-data-dir=.*bx'` (profile folders start with `bx`), and kill only runs you started, or ones that have run for hours.
- **Chrome's temp folder.** Set `TMPDIR` to `.claude/worktrees/checks/chrome-tmp` (the absolute path of that folder) so profiles do not land in the system temp folder. `check:explorer` sets it if the `checks` worktree exists.
- **Bake before testing.** The packages are generated and not committed. `npm test`, `npm run dev` and `npm run build` bake first (`pretest`, `predev`, `prebuild`). `npx vitest run` does not, so run `npm run bake:levels` first. A test fails if `levels.json` is not what a fresh bake gives.
- **Revert the timestamp-only diff** in `src/knowledge/models/hodgkin-huxley.results.json` after `npm run knowledge` (`git checkout -- src/knowledge/models/hodgkin-huxley.results.json`). Only the `"ranAt"` line changes. If anything else in the file changed, look at it.
- **Vitest noise under load.** With the heavy-job lock a full run should no longer share the machine with another heavy job, so timeouts are rarer; they can still happen with the owner's own browser or dev server busy. `Timeout calling onTaskUpdate` lines under CPU load are not failures. A single test near 5 s can time out while headless Chrome or another agent is running: rerun that file alone (`npx vitest run <file> --no-file-parallelism`). `check:explorer` does this once automatically.
- **Software rendering usually misses mid-flight zoom frames.** Compare the parent's close-up on the anchor with the child's arrival instead, and ask the owner to check the flight by eye.
- **Shoot after the focus fade settles.** After a step jump wait about 2 s before a screenshot (the scripts wait and then poll until nothing moves, but a hand-written script must).
- **`shoot-steps` side-by-side output is healthy-only.** Its pictures of the side-by-side layer show only the healthy view (known from earlier runs; not investigated). Shoot `healthy` and `alzheimers` separately and look at both.
- **`shoot-anchor-zoom` hard-codes `neuronCell` as the parent.** For another parent use `shoot-zoom.mjs`.
- **Ports.** Use only your own port ([WORKFLOW.md](WORKFLOW.md)). Never stop 5173.
- **Nothing in `/tmp`.** Screenshots go under `.claude/worktrees/checks/shots/<name>/`.
- **`?detail=low` (software budget).** SwiftShader cannot draw the laptop budget of 3 M triangles in reasonable time, so the check scripts open every explorer URL with `?detail=low`, which `engine/detail.js` (`budgetFromUrl`, applied when the detail owner is created) turns into the software budget of 400 k triangles and 100 draw calls; levels only read `detail.getBudget()`. It is for checks only and is not offered to users. Each run prints `detail: low (software budget 400k triangles)` or `detail: full` first, so a report says which budget its pictures show. Pass `--detail=full` to any of `shoot-steps`, `shoot-zoom`, `shoot-anchor-zoom`, `check-explorer-labels`, `check-explorer-bounds`, `explorer-mem` and `explorer-prof` to use the laptop budget instead; `explorer-detail-audit.mjs --detail=low|full` reports against the matching budget. The URL building lives in `scripts/explorer-url.mjs`.
