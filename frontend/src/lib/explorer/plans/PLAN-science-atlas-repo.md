# Plan: the Science Atlas gets its own repo and website

Owner's decisions, 9 December 2026:
- **Scope:** the Body Explorer only, as the beginning of the **Science Atlas** project. The Living Body Atlas prototype (`/science`), the old body model and the Rust engine (`science/`) stay in daves-world for now.
- **Repo:** a new **public** GitHub repo, **keeping the history** of the moved files.
- **Website:** a **new Firebase project** with its own URL (custom domain later).

Still to decide (owner): the name (proposed: repo `science-atlas`, site `science-atlas-<suffix>.web.app`, since Firebase ids are global); one `npm install` in the new repo (the "never npm install" rule is about shared worktrees; a new repo needs one to create its lockfile); whether to install `git-filter-repo` (Homebrew) or use git's built-in `filter-branch` (slower, no install).

## When
After the steps running on 9 December (2c2, k4, w7, w8) are merged into `science-integration`. Then a **freeze**: no new explorer steps in daves-world until M3 is live. From M4 on, all explorer work happens in the new repo.

## What moves (paths in daves-world, all under `frontend/` unless noted)
- `src/lib/explorer/` (engine, kit, levels, places, pins, models, plans, docs, tracker.json, SPEC.md, ROADMAP.md).
- `src/components/explorer/`, `src/pages/BodyExplorer.jsx`, the shared components the explorer imports (`components/Katex*`, `components/Sources*`; check with an import scan).
- `src/knowledge/` (sources.json, parts, steps, models). The atlas prototype's `atlas-index.json` builder (`scripts/build-atlas-index.mjs`) also reads it: check, and if the atlas still needs it, daves-world keeps a copy of what it reads.
- Scripts: every explorer script in `frontend/scripts/` (check-explorer, bake-levels, label checker, bounds, shoot-*, baseline*, explorer-*, heavy.mjs, tracker-*, label-pins, export-graph, knowledge) and their tests; repo `scripts/new-step.sh`, `scripts/hooks/*`; `.claude/agents/explorer-step.md`, the explorer part of `.claude/settings.json`.
- Config to recreate, not move: `package.json` (only the explorer's dependencies), `vite.config.js`, `vitest.config.js`, eslint config, `index.html`, `.gitignore` (baked levels stay ignored).

## Steps

| Step | What | Acceptance |
|---|---|---|
| M1 | **Extract with history.** In a fresh clone (not a worktree): filter `science-integration` down to the moved paths, keeping their commits, then move them to the new layout (`src/explorer/...` or keep `src/lib/explorer`; keeping the layout keeps plan paths valid: recommended). Create the GitHub repo (`gh repo create <name> --public`), push `main`. | `git log` in the new repo shows the explorer history; no file outside the moved paths; no secrets (scan for keys, `.env`). |
| M2 | **A standalone app.** A minimal Vite + React shell: the explorer at `/` (and `/explore` for old links), a small header with the Science Atlas name, the design tokens it uses from daves-world's `index.css`. `package.json` with only what the explorer needs (three, react, react-dom, katex, vite, vitest, eslint...). One `npm install` (owner's OK). Move the check, bake, tracker and baseline scripts; fix paths. | `npm run check:explorer` passes in the new repo (bake, vitest, eslint, tracker, knowledge, build); the dev server shows every place; label checker on two places. |
| M3 | **Website.** `firebase projects:create <id>`, a `firebase.json` for hosting (SPA rewrite, cache headers for `explorer/levels/*`), deploy, verify every place loads (bounds script on all 16 places against the live URL, or a quick per-place load check). | The site answers 200 and all 16 places load. |
| M4 | **daves-world points to it.** `/science/explore` redirects to the new site; the home card links to it; then remove the moved code from daves-world (a separate commit after the redirect is live), update `CLAUDE.md`, the memory files and `projects.json`. | daves-world builds and deploys; the old URL lands on the new site (deep links `#place` kept). |
| M5 | **The workflow moves.** New repo's `CLAUDE.md` (the explorer rules, rewritten from WORKFLOW.md and memory), its own integration worktree and step worktrees, the heavy-job lock and checks folder, the tracker artifact pointed at the new repo (same artifact URL), the Claude memory for the new project folder (copy the explorer memories). Hosted agents (the public repo makes cloning simple): the cloud session-start hook, `$CHROME`, bake on start, agents push `cd-<step>` branches with `reports/<step>.md`. | A first small step runs end to end in the new repo (locally, then one hosted). |

## Risks
- Paths: plans, docs and handoffs cite `frontend/src/lib/explorer/...`. Keeping `frontend/` and the same inner layout in the new repo avoids rewriting them.
- History filtering rewrites commit hashes; old handoffs' hashes refer to daves-world.
- Baked level packages, the baseline store and the checks folder are not in git: rebuild them in the new repo (bake, then a baseline refresh with w7's faster script).
- Firebase: the new project needs the owner's account; free (Spark) hosting is enough.
