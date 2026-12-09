# Step w4: one shared low-detail switch for the software check

Part of `../PLAN-v1.md` phase 0 (way of working). Owner approved, 8 December 2026. One small subagent turn, under an hour. No visible change for users.

## Why
The software check (headless Chrome with SwiftShader) can't draw the laptop budget of 3 M triangles in reasonable time. Plan section 6 gives it a 400 k budget, behind `?detail=low`. Today only the nucleosome level reads that switch (`levels/nucleosome/runtime.js`, around line 284, which calls `detail.setBudget` itself). The other levels and the check scripts don't know about it. Each new level would copy the regex.

## Goal
1. **`engine/detail.js` owns the switch.** Add an exported `budgetFromUrl(search)`:
   - it returns the software budget `{ triangles: 4e5, drawCalls: 100 }` for `?detail=low`;
   - otherwise it returns null.
   - `createDetail()` applies it once at creation, when `location` exists.
   - Keep both budgets as named constants (`LAPTOP_BUDGET`, `SOFTWARE_BUDGET`), with the plan section that sets them in a comment.
2. **The nucleosome level stops parsing the URL.** It reads the budget from `detail.getBudget()` like every other level. Its comment points at `engine/detail.js`.
3. **The check scripts pass it and name it.** These are `shoot-steps.mjs`, `shoot-zoom.mjs`, `shoot-anchor-zoom.mjs`, `check-explorer-labels.mjs`, `check-explorer-bounds.mjs`, `explorer-mem.mjs` and `explorer-prof.mjs`.
   - They add `detail=low` to every explorer URL they open, so all of them use the software budget.
   - A `--detail=full` flag turns it off.
   - Each run prints one line at the start, `detail: low (software budget 400k triangles)` or `detail: full`, so a report always says which budget its pictures show.
   - Put the URL building in one small shared helper (for example `scripts/explorer-url.mjs`) instead of seven copies.
4. **`scripts/explorer-detail-audit.mjs`** gets `--detail=low|full` and reports against the matching budget.
5. **Docs:** `docs/CHECKS.md` gets one paragraph: what the switch does, that it is for checks only and not offered to users, and how to turn it off.

## Files it may touch
- `engine/detail.js`, `engine/detail.test.js`, `levels/nucleosome/runtime.js` (only the switch lines), the scripts listed above, a new `scripts/explorer-url.mjs`, `docs/CHECKS.md`.

## Acceptance
- `detail.test.js`: `budgetFromUrl('?detail=low')` gives the software budget, `''` gives null, and `?detail=lowish` gives null.
- The nucleosome tests pass unchanged. Under `?detail=low`, nucleosome `__explorer.info()` gives the same triangle count as before this step: 2b2 measured 512 k in total, with 389 k impostors and 21 copies. Check this once in the browser at the end, on a quiet machine, under the lock.
- `grep -rn "detail=low" src/lib/explorer` finds only `engine/detail.js` and comments.
- eslint is clean; the explorer vitest passes (the full run once, under the lock).

## Numbers checked (8 December 2026)
- One reader of the switch today: `levels/nucleosome/runtime.js` line 284, which calls `detail.setBudget({ triangles: 4e5, drawCalls: 100 })`.
- `engine/detail.js` already has `setBudget` and `getBudget`, with defaults of 3,000,000 / 300.
- Seven scripts start Chrome on explorer URLs. `check-impostor.mjs` opens its own test page, not the explorer, and needs no change.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`. Heavy jobs through the lock. Only your own test files, apart from the one full run.
- If w3 has merged, use its control and compare flow for the one browser check.
