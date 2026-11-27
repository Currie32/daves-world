# Working on this repo in a hosted session (`claude --cloud`)

Start: push your branch to GitHub first, then `claude --cloud "task"`. Pull the result back with `claude --teleport`.

**Environment settings** (claude.ai/code, Environments; not stored in the repo):
- Network access: Limited with "Allow package managers", plus these hosts: `api.crossref.org`, `www.ebi.ac.uk` (source and ontology lookups).
- Environment variables (not secret): `CHROME=/usr/bin/google-chrome` (the explorer's headless scripts read it), `BASH_MAX_TIMEOUT_MS=1800000`.
- Secrets: any `VITE_*` key a task needs (see CLAUDE.md "Environment Variables"). The explorer's tests, label checks and builds need none.
- No setup script is needed: Node 22, Rust, Python and Chrome for Testing are preinstalled. `.claude/settings.json` runs
  `scripts/cloud-session-start.sh` (only when `CLAUDE_CODE_REMOTE=true`), which runs `npm ci` in `frontend/`.

**Rules that still apply:** never deploy from a hosted session; headless browsers use software rendering only
(`--use-angle=swiftshader`, already in the scripts); background dev servers die when the VM idles, so restart them
(`cd frontend && npm run dev`) and use Node 22 for the browser scripts (`npx -y node@22 ...`).
