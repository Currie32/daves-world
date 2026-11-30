# Plan: label pins and a fast label check (phase 1, proven on the synapse)

Worktree: create `.claude/worktrees/labels` on a new branch `label-pins` from
`science-integration` (`git worktree add -b label-pins ../labels science-integration` from the integ worktree), then
symlink `frontend/node_modules` -> `.claude/worktrees/integ/frontend/node_modules` and
`frontend/.env.local` -> `frontend/.env.local`, and run `npm run bake:levels` once.
Paths below are relative to that worktree's `frontend/`.

## Why

15 of the 33 explorer commits were about labels. The causes:
1. Where a label's ring lands is decided at runtime by a search (`pickAnchor` in `engine.js`: try points, cast rays, score
   copies), steered by per-part code with magic coordinates (`anchorPenalty`, `anchorMinScale`, `anchorOk`). Nobody can see
   the result without a browser.
2. Camera framing per step (`focusOn` spots, the synapse's `HERO` close-ups) is tuned apart from the labels.
3. Moving targets can drift behind other things at the checked times.
4. The only check is `scripts/check-explorer-labels.mjs`, a headless browser walk of every level at two sizes: hours.

## Phase 1 (this task)

### 1. A pure label module: `src/lib/explorer/labels.js`
Move out of `engine.js`, without changing behaviour, the logic that decides targets and visibility, so it runs in Node too:
- `firstHit(ctx, world, skip)`, `visibleOn(ctx, part, world, inst)`, `pickAnchor(ctx, part, L, exclude)`, `anchorWorld`,
  `anchorStillGood`, `anchorPos`, `instWorld`, `partBox`, and the step framing `stepPose(ctx, step)` (+ `defaultPose`,
  `effMax`, `fitAspect` maths it needs).
- `ctx` carries what they read from the engine today: `{ camera, target (controls.target), pickables, fov, aspect, place,
  isFaded(material) }`. In the engine `isFaded` is today's test (`m.userData._f < 0.5 || opacity < 0.25`). In Node it is
  computed from the step: `fadeFor(place, step, built)` -> the set of materials the engine would fade in focus mode
  (parts not in `step.highlight` and not `noFade`; copy the exact rule from `applyTints`, and make `applyTints` use the
  same helper so they cannot drift).
- `engine.js` imports and calls these; its behaviour must be identical (the browser checker must give the same results).

### 2. Pins
- A **pin** is an exact target: `{ part, instance?, at: [x, y, z] }`; `at` is in the part mesh's local frame (for an
  instanced part: the instance's local frame, so the pin moves with the instance; for a plain mesh: the mesh's local frame).
- Pins live in a generated, committed file per place: `src/lib/explorer/pins/<placeId>.json`:
  `{ place, pins: { "<stepId>/<labelIndex>": { part, mesh: <index of the mesh within part.objects>, instance, at }, "place/<labelIndex>": ... } }`
  (keys name the label they serve; `labelIndex` is the label's index in the step's `labels` array).
- A label may also name a pin by hand: `{ pin: [x, y, z], part, instance?, text }` stays possible later (click-to-pin, phase 3);
  not needed now.
- Runtime: `layoutOverlays` uses the pin when one exists (no search; the ring goes exactly there; if the pin is hidden or out
  of view at this moment, the label hides as today), and falls back to today's search when a label has no pin.
  Places get their pins through `import.meta.glob('./pins/*.json', { eager: true })` in a small `pins.js` helper; the engine
  looks them up by place id and label key.

### 3. `npm run labels:pins [placeId...] [--force]` (`scripts/label-pins.mjs`, vite-node)
For every step label (and place label) of the given places (all if none): build the place in Node (packaged levels via
`loadLevelsForNode()`), set the timeline to the step's check times (the same two times the browser checker uses:
`t0 + 0.5 (t1 - t0)` and `t0 + 0.8 (t1 - t0)`, calling `built.update(t, 0, stateAt(timeline, t), camera)`), compute the camera
with `stepPose` from the place's default camera direction (or `step.viewDir`) for EACH reference view size, apply the fade
rule, then run today's `pickAnchor` and keep the candidate that is visible at **both** check times and **both** sizes
(try the search's ranked candidates in order; for an instanced part, a candidate is an instance plus the offset point).
Write it as the pin. Keep existing pins unless `--force` or the pin no longer validates. Print one line per label:
kept / new / FAILED (with the reason: hidden behind <part> at t, out of view at size, no candidate).

Reference view sizes: read the engine's real view size (the `size` the engine renders into, which may be smaller than the
canvas when a caption/timeline dock is shown) for 1440x900 and 1100x820 windows, with and without a timeline, from a headless
browser once (add `view: [size.w, size.h]` to `api.info()`), and record them in `src/lib/explorer/labelSizes.json` with a
comment field saying how they were measured (`scripts/check-explorer-labels.mjs --measure-sizes` writes it). The canvas
measured 1076x697 (1440x900) and 736x617 (1100x820) for both brain and synapse, but verify what the engine uses.

### 4. The fast check: `src/lib/explorer/labels.test.js` (vitest, runs in `npm test`)
For every place and every label: the label has a pin; at both check times and both reference sizes the pin is in view
(projected inside |x| < 0.9, |y| < 0.9 of the view) and `visibleOn` it (on the part, not hidden by unfaded geometry);
`instance` exists. Fail with one precise line per problem, e.g.
`synapse/mg-out label 0 "Mg²⁺ plug pushed out": hidden behind nmda at t=7.10 (1100x820)`.
This test must finish in well under a minute for all places (build each place once; reuse per step).
Overlap between text boxes and boxes over page controls stay in the browser checker (they depend on fonts).

### 5. Prove it on the synapse, then run it everywhere
- `npm run labels:pins synapse`, commit the pins file; the fast check passes for the synapse.
- Run `npm run labels:pins` for all places; for every FAILED label, report it (do not hack around it). Commit the pins that
  validate. The fast check may skip (with `it.todo` lines listing them) labels that cannot be pinned yet, so the suite stays
  green; list them in the report.
- Browser check: the dev server for this worktree: start `npx vite --port 5195 --strictPort --host 127.0.0.1` in the background
  from the worktree's frontend (stop it at the end). Run
  `npx -y node@22 scripts/check-explorer-labels.mjs http://127.0.0.1:5195 --only=synapse --sizes=1440x900,1100x820`; it must pass
  (it is slow: run it once at the end). Software rendering only; never the real GPU.

### 6. Docs
SPEC.md: a short "Labels" section: pins (what, where, how made), the fast check, `labels:pins`, what the browser checker
still covers. Plain, short sentences.

## Phase 2 and 3 (not now)
- Phase 2: step framing computed from the pins (frame every pin of the step at a size that shows them; `focusOn` and the
  synapse's `HERO` close-ups go). 
- Phase 3: click-to-pin in the dev server; label text moves into `steps/<place>.json`.

## Rules
- Work only in the new worktree. Do not touch the main checkout, the integ worktree's files (except running `git worktree add`
  from it), or the pilot worktree. Never bare `git stash`. No work in the session scratchpad or /tmp.
- Behaviour in the browser must not change except that labels with pins go exactly to their pin.
- Commit after each step that passes its checks: `git -c core.hooksPath=/dev/null commit -m "..."`, staging only your paths,
  ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVQJKiCgQsdQsswx5o`.
- `npm test` and eslint (on touched files) must pass. React compiler lint rules apply to .jsx.
- Never use the real GPU in headless scripts. Do not deploy.
