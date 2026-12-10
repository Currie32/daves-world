# Step 2e4: the low-form mesh starts with nothing to draw

Part of `../PLAN-complete-detail.md`. Follows 2e3 (merged). A short subagent turn (under an hour).

## The problem (found in the w6 review, 9 December 2026)
`kit/instancedLod.js` `InstancedLod` starts every instance on the near (high) form: `lods` is all 0, and the constructor's `_add` loop sets `near.count = n`. It never sets `far.count`, so the far (low) mesh keeps `count = n` and its original matrices. Until the first `apply` moves an instance to the far mesh, **every instance is drawn twice**, once in each form, in the same place. Where no instance ever changes level (a close view where everything stays high), it stays that way.

## Goal
1. In the constructor, after the `_add` loop, set `far.count = this.owned[1]` (0 at start). Check nothing else relies on `far.count` being n at construction (the matrices are already copied into `this.mat`; `userData.lodCount` holds n).
2. `kit/instancedLod.test.js`: right after construction, `near.count + far.count === n` and `far.count === 0`; a raycast on a fresh set returns only near hits with true ids.
3. Check the four users still build and pass their tests: synapse (3b), action potential (3c), AMPA (3d), mitochondrion (2e2).

## Files it may touch
- `kit/instancedLod.js`, `kit/instancedLod.test.js`; the LOD test files only if an expectation read the double count.

## Acceptance
- The tests above pass, plus `places/synapse.lod.test.js`, `places/actionPotential.lod.test.js`, `places/ampa.lod.test.js`, `levels/mitochondrion/mitochondrion.test.js` and `places.test.js`; one full explorer vitest under the lock; eslint clean.
- The detail audit (`node scripts/explorer-detail-audit.mjs --detail=full --only=synapse,actionPotential,ampa,mitochondrion` under vite-node, as `docs/CHECKS.md` check 10 says) runs, and its built figure for those places drops by the low-form total; report drawn / submitted / built before and after.
- Browser (one Chrome, under the lock, this worktree's port): `__explorer.info()` at the mitochondrion close crista pose before and after (it was 3,279,535 triangles); step shots of the mitochondrion at 1100x820 against `.claude/worktrees/checks/shots/step-2e3/after-mito3`, each within its control plus 0.3 points (the picture should not change, as the duplicate draws overlap exactly).

## Rules
- The brief rules (the explorer-step agent type has them). Heavy jobs through the lock.
