# Step w6: the detail audit counts only what is drawn

Part of `../PLAN-v1.md` phase 0 (way of working). Owner approved, 8 December 2026. One small subagent turn. No visible change.

## Why
`scripts/explorer-detail-audit.mjs` gives the triangle counts that every step plan's "Numbers checked" line depends on. Since steps 3b to 3d, 2b2 and 2e2, several sets carry two forms per instance: a high and a low form, chosen each frame by `engine/detail.js` (`kit/instancedLod.js`, nucleosome atom copies, the mitochondrion molecule sets). The audit builds each place but never runs that choice, so it counts both forms. Step 2e2 reported this: the audit overstates its sets, while the browser's `__explorer.info()` is right. A planning number that is wrong by a factor of 2 to 4 hides steps that can't pass as worded, or makes a done step look over budget.

## Goal
1. **Run the detail pass in the audit**, the way the browser does, at each place's default pose and view size:
   - create the place's `detail` (or the shared one from `engine/detail.js`);
   - call its update with the audit's camera once, or until it settles; at most a few passes, so that budget-limited choices such as nearest-first atom copies settle;
   - then count only visible meshes and live instances. A hidden instance has scale 0 (`labels.js` `matrixHidden`), and a form switched off is `visible = false` or has count 0.
   Reuse the engine's code; don't copy the rule into the script.
2. **Report both numbers** while this is new, as `drawn` (the real number) and `built` (today's number), with `drawn` first. Every summary and the `--json` output use `drawn` for the budget comparison.
3. **Check against the browser:** for the nucleosome, dna and mitochondrion default views, `drawn` must match the `__explorer.info()` figures measured by the steps:
   - nucleosome: 1,159,932 at full detail (2b2);
   - dna: about 290 k (2e1);
   - mitochondrion: about 762 k (2e2).
   Each within 2%, or explain the difference (the frustum, for example).
4. **Test:** `scripts/explorer-detail-audit.test.js` (or a test next to `engine/detail.test.js`) builds one small two-form set and checks that the audit counts one form. It needs no package: a synthetic group with `userData` like the real ones.
5. **Docs:** in `docs/CHECKS.md` and the step-plan rule in `docs/WORKFLOW.md` ("Numbers checked"), say that the audit's `drawn` figure is the one to quote.

## Files it may touch
- `scripts/explorer-detail-audit.mjs`, a new test file, `docs/CHECKS.md`, `docs/WORKFLOW.md`.
- If a small export from `engine/detail.js` or `kit/instancedLod.js` is needed, it may be added, with no behaviour change, and say so.

## Acceptance
- The new test passes.
- `npx vite-node scripts/explorer-detail-audit.mjs --only=nucleosome,dna,mitochondrion` matches the three browser figures above within 2%.
- The audit for every place runs without error. Report its table of drawn against built per place.
- eslint is clean.

## Numbers checked (8 December 2026)
- Two-form sets live after the 2e1 merge: `kit/instancedLod.js` (mitochondrion, from 2e2 once merged), synapse / action potential / AMPA per-instance detail (3b to 3d), and nucleosome near copies (2b2). dna (2e1) is a single form: impostors.
- The audit header still describes the older `LodSwitch` / spines / pores / chromatin detection.
- Run it **after 2e2 is merged**, so the mitochondrion sets exist on integ.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`. The audit runs in Node under vite-node and needs the baked packages: run `npm run bake:levels` under the lock first.
