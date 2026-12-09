# Step 2e3: per-instance detail draws only the instances it shows

Part of `../PLAN-complete-detail.md`. It fixes the shared kit under steps 3b to 3d and 2e2. One subagent turn, about an hour. It runs **on the `cd-2e2` branch**, in worktree `.claude/worktrees/cd-2e2`, so 2e2 merges with it.

## The problem (found in the 2e2 browser turn, 9 December 2026)
`kit/instancedLod.js` `InstancedLod` draws each instance by one of two meshes: `near` (the high form) or `far` (the low form). It hides the instance in the other mesh with a zero-scale matrix, but both meshes keep `count = n`. three.js then:
- **counts** every instance of both meshes (`renderer.info.render.triangles` adds `mesh.count × triangles` per mesh);
- **runs the vertex shader** for every hidden instance. Only rasterising is saved, because the zero-scale triangles are degenerate.

So the mitochondrion default view reads **3,842,395** triangles in the browser. That is exactly 3.28 M (every high form) + 0.56 M (every low form), against 3.65 M before 2e2. The 762 k in the 2e2 report counted only shown instances, which is what we want the GPU to do. Synapse, action potential and AMPA (3b to 3d) use the same class, so they have the same problem.

## Goal
1. **Pack the shown instances.** In `InstancedLod`, each mesh keeps the instances it owns packed at the front of its instance buffer, and sets `mesh.count` to how many it owns.
   - Keep a slot-to-id map and an id-to-slot map per mesh.
   - `apply(lods)` moves only the instances that changed. Move the last owned slot into the hole (swap-remove), so the cost is proportional to the changes.
2. **Everything keyed by instance id keeps working:**
   - `getMatrixAt(i)` returns the true matrix of instance `i` (as today);
   - `setMatrixAt(i)` and `setColorAt(i)` write to the slot of `i` in its owning mesh, and also to the shadow arrays;
   - colours move with an instance when it changes mesh;
   - **picking:** override `raycast` so each hit's `instanceId` is mapped from the slot back to the true id;
   - labels (`labels.js` `instHidden`, `matrixHidden`) and camera framing read true matrices, so they are unaffected. Check them, and check any code that loops over `mesh.count` or reads `instanceMatrix.array` directly.
3. **`info()` now tells the truth:** at the mitochondrion default view the browser triangle count should be about 762 k. The audit (`scripts/explorer-detail-audit.mjs`) will show the same once w6 lands; this step doesn't change the audit.

## Files it may touch
- `kit/instancedLod.js` and a new `kit/instancedLod.test.js`.
- The level tests that use it, only to update expectations that read `count`: `places/synapse.lod.test.js`, `actionPotential.lod.test.js`, `ampa.lod.test.js`, `levels/mitochondrion/mitochondrion.test.js`.
- No level runtime changes unless a test shows one reads `mesh.count` or the raw buffer. Say so if one does.

## Acceptance
- `kit/instancedLod.test.js` covers:
  - after random `apply` sequences, `near.count + far.count === n`;
  - every instance is in exactly one mesh, at the right matrix and colour;
  - `getMatrixAt` gives true matrices;
  - a raycast that hits returns the true instance id;
  - the cost of `apply` is proportional to the changes.
- The four LOD test files and the full explorer vitest pass, run under the lock.
- **Browser** (one Chrome, under the lock; port 5223, this worktree). `__explorer.info()` gives:
  - mitochondrion default view: at or under 800 k;
  - mitochondrion close crista pose: the 3.27 M known discrepancy or less.
  Then step shots of the mitochondrion and the synapse at 1100x820 against the existing 2e2 "before" shots (`.claude/worktrees/checks/shots/step-2e2/before`); for the synapse, take a "before" on 5203. Each step's difference must be within its control plus 0.3 points. Run the label checker with `--only=mitochondrion,synapse` at both sizes: 0 problems.
- eslint is clean.

## Numbers checked (9 December 2026)
- Browser on cd-2e2: 3,842,395 triangles in 22 draw calls at the default view. The audit's split is 3.28 M one-form plus 562.9 k simplified, the same sum.
- Integ before 2e2: 3,649,695 triangles in 17 calls.
- `InstancedLod` users: synapse (3b), action potential (3c), AMPA (3d), mitochondrion (2e2).

## Rules
- The brief rules in `../../docs/WORKFLOW.md` (the explorer-step agent type has them). Heavy jobs through the lock.
