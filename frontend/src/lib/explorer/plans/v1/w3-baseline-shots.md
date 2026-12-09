# Step w3: pinned baseline screenshots

Part of `../PLAN-v1.md` phase 0 (way of working). Owner approved, 8 December 2026. One subagent turn, about an hour. Needs w1 (the heavy-job lock), because shooting is a heavy job.

## Why
Every visible step today takes three sets of shots: "before" on the integ server, "after" on its own server, and a control. Each shot takes about a minute under software rendering, so the "before" and control sets are half of every browser turn. They show the same deployed code every time.

## Goal
1. **A baseline store**, outside the repo, in the `checks` folder: `checks/shots/baseline/<place>/<size>/`, holding the step shots of the deployed version. Next to each place's shots goes `baseline.json`, with:
   - the commit;
   - the package hash from `levels/levels.json` (packaged places);
   - the date;
   - the size;
   - the shoot script's version.
2. **`scripts/baseline.mjs`**, run under the heavy-job lock:
   - `baseline.mjs update <baseUrl> [--only=a,b] [--size=1100x820]` shoots the named places into the store and writes `baseline.json`.
   - With no `--only`, it shoots only the places that are **stale**. A place is stale when its package hash changed, when a file under its level or place code changed since the stored commit, or when `kit/`, `engine/` or the shared materials changed (which makes every place stale). Print which places are stale and why before shooting.
   - `baseline.mjs compare <dir> <place> [--size=…]` diffs a step's "after" set against the baseline (reuse `shoot-steps.mjs diff`) and prints the table: step, percent of pixels that differ, and pass or fail against a given limit.
   - It refuses to compare against a stale baseline, and says so.
3. **One size by default**, 1100x820, the size the step checks use. 1440x900 only when a step plan asks for it.
4. **The control shot stays**: each step takes "after" plus ONE control shot, of its place's first step on the integ server. That catches drift between the baseline and today's renderer (Chrome updates, load). If the control differs from the baseline by more than 0.3 points, the baseline is stale: refresh it and say so.
   - **Places that move with the clock** (histone tails, breathing, DNA wobble) make even a control differ: on 8 December the nucleosome control differed from "before" by up to 21% at step 2. Freeze the scene clock for shots: find how the page's animation time is driven, then add a fixed-time test hook or URL flag that only the shoot scripts use. Then measure the control again. If some places still move, judge them against their own control plus 0.3 points, not a fixed 1.5%, and say which places those are.
5. **After each deploy**, the main session runs `baseline.mjs update http://127.0.0.1:5203`. Add this to `docs/WORKFLOW.md` under "Deploying", as step 6.
6. **Docs:** in `docs/CHECKS.md` and the subagent brief rules, step shots are now "after" + one control + `baseline.mjs compare`.

## Files it may touch
- New: `scripts/baseline.mjs` and a small test for the staleness rule (`scripts/baseline.test.js`, no Chrome: feed it two commits and a file list).
- Edit: `scripts/shoot-steps.mjs` (only if a small export is needed for reuse), `docs/WORKFLOW.md`, `docs/CHECKS.md`.
- Not level or engine code.

## Acceptance
- `baseline.test.js` passes. It covers: a level change makes that place stale; a `kit/` change makes every place stale; no change makes nothing stale.
- One real run on a quiet machine: `update` for every place at 1100x820. Report the total time, the shot count and the store size on disk.
- `compare` on the dna place against the 2e1 "after" set (`checks/shots/step-2e1/after`) gives the same percentages as the old before/after diff, within 0.1 points.

## Numbers checked (8 December 2026)
- 16 places live. `shoot-steps.mjs` has `shoot` and `diff` modes already.
- About 60 s per shot under SwiftShader at a load of about 20. The 2e1 turn took about 4 minutes per set of 4 steps.
- So a full baseline of every place is probably 1 to 2 hours. That is why only stale places are reshot after a deploy. The real total gets measured in this step.
- Disk is at 79%. Store PNGs only, with no diff images in the store.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`. Shooting goes through the lock (`npm run heavy -- …`, or the script takes it itself).
- Only one headless Chrome. Wait with one background command, never repeated sleeps.
