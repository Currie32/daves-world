# Plan: free exploration of the Body Explorer (30 November 2026)

The owner: "I really like the ability to freely explore the body and see how things work at all levels. I want to focus on this for now,
then later, add in the disease states." All four goals: zoom into anything, fly freely, always-on healthy processes, more of the body.
Design written by a planning agent from the code at science-integration 0095a9c; reviewed by the main session. Owner decisions on the
open questions (section F) are recorded at the end once made.

I'll start by surveying the explorer directory.

## 0. What I found that shapes the design

- **Anchors are fixed numbers.** A child's `anchor: { at, radius }` lives in its place descriptor (in `levels.json` for packages). `transition.js` assumes **no rotation** between parent and child. `engine.js` keys scenes by `${id}|${variant}` and has no idea of "which one". `checkTriggers()` tests each child's single anchor with `TR.shouldZoomIn`. `startIn()` always lands on the child's default camera, and `startOut()` lands on `landingPose(anchor, savedDir)`.
- **The mitochondrion link is already almost a template.**
  - The parent (`places/neuronCell.js`) is a code place. It builds all ~50 models in the browser (`MITO_MODELS = LAYOUT.mitos.map(mitoModelOf)`).
  - Each model is fixed by tiny inputs: seed `'mito-<i>'`, `w`, `L`, the pose `{p, dir, roll}` and `cutPlaneOf(m)`.
  - `levels/mitochondrion/anchor.js` only picks one index.
  - The parent already keeps a capsule per mitochondrion (`caps`, near line 926), which can serve as a picking proxy.
- **Some instance-independent pieces dominate the bakes.** For example, the mitochondrion's blob molecules (`synStatic`, `synRotor`, `supercomplex`, `nucleoid`, `mitoribosome`) are marching-cubes meshes that are the same for every mitochondrion. The nucleosome's octamer and wrapped DNA are also the same shape for every nucleosome; only the linkers, sequence and neighbours differ.
- **Bakes import their parent.**
  - `levels/mitochondrion/bake.js` imports `places/neuronCell.js` (COL, LAYOUT). That module computes the whole layout and registers a place, so it is unsuitable inside a worker as it stands.
  - Chromatin's chain (`getChain()`, up to 3300 nucleosomes) is only reachable through `levels/chromatin/anchor.js`.
- **The tissue does not share the neuron's generator.** `places/neurons.js` grows cells with `kit/neuron.js` and shortens them. "A whole neuron" uses `kit/pyramidal.js` (`growCA1(seed)`). So "zoom into any neuron" first needs the two generators unified, and the shortening is itself a consistency and true-size problem.
- **Motion already mostly runs on a clock.** The runtimes animate from timeline `t`: rotors in `levels/mitochondrion/runtime.js` and kinesin walks in `levels/transport/runtime.js`. Some state is tied to steps, such as the mitochondrion's proton tint (`E.tint`).
- **Package sizes** (`levels.json`, `data.bin`):
  - hippocampus 2.07 MB (already over the 1 to 1.5 MB budget)
  - nucleus 850 KB
  - mitochondrion 792 KB
  - chromatin 694 KB
  - transport 466 KB
  - nucleosome 215 KB
  - dna 78 KB
- **No bake timing logs exist.** The repo and the `checks` worktree only contain "up to date" lines. Per-instance times below are therefore estimates; Phase 0 measures them.

---

## A. The child template format

### A1. How a parent exposes its instances

Each parent declares **instance sets**. An instance is a plain record:

```js
// one instance of a set, in the PARENT's units
{ id: 'mito-17',                 // stable string; never renumbered (shared links depend on it)
  at: [x, y, z],                 // where the child's origin sits
  rot: [qx, qy, qz, qw] | null,  // parent axes -> child axes (null = no rotation, as today)
  size: 1.8,                     // the instance's own extent (µm etc.), for approach and default framing
  proxy: { kind: 'capsule', a, b, r } | { kind: 'sphere', c, r } | { kind: 'obb', c, half, q },
  params: { seed: 'mito-17', w, L, p, dir, roll, cut } }   // JSON input to the shared generator; nothing else
```

Where the table lives:

- **Code places** (neuronCell, dendrite, synapse) export a pure function next to their layout, for example `export const MITO_SET = instanceSet('mitos', LAYOUT.mitos.map(...))` in `places/neuronCell.js`. They also attach `built.instanceSets` so the engine can find them without re-deriving.
- **Packaged parents** (chromatin, nucleus) put the table in their own `data.bin` as arrays: `inst:<set>:at`, `:rot`, `:size`, `:proxy`, plus `extra.instances[set] = { ids: 'nuc-{i}', count, paramKeys }`. It must **not** go in `levels.json`: that file is in the main bundle, and 3300 nucleosomes at about 100 bytes each would add about 330 KB. The table is available once the parent is loaded, which it is whenever you are in it.
- **New engine helper.** `registry.instanceSet(placeId, set)` returns `{ list(), get(id), nearest(ray) }`. It sits over either source.
- **Picking proxies.** Analytic ray tests against `proxy` (capsule, sphere, box) are cheap even with thousands of instances and on the software renderer. Hover and click use them to say "this is mitochondrion 17". Parts picking stays as it is, by mesh.

### A2. The child as a template; anchor and frame per instance

Add a `template` block to the child's place descriptor (written by the child's `bake.js` into `levels.json`):

```js
template: {
  parent: 'neuronCell', set: 'mitos',
  defaultInstance: 'mito-1',             // today's MITO_ANCHOR.index: the baked one, the one tours and pins use
  generator: 'mitochondrion',            // levels/<id>/instance.js, run in the generation worker
  framing: { distPerSize: 127 },         // child default camera distance = size * this (mitochondria are 1 to 2 µm long)
}
```

**Per-instance anchor.** `anchorOf(childId, instId)` in `registry.js` returns `{ at, radius, rot }`:

- `at` and `rot` come from the instance.
- `radius` is still `anchorRadius(u_p, childSpanFor(instance))` from `places/layout.js`. The child's units stay fixed (10 nm per unit for the mitochondrion), because true size must not change. Only the default view distance scales with `size`.
- The plain `anchor` field stays, filled from the default instance. Old code and tests therefore keep working.

**Frames.** The rule in `docs/SCALES.md` becomes `child = R⁻¹ (p − a) · (u_p/u_c)`, where R is the identity when `rot` is null.

- Change `transition.js`: `poseToParent`, `poseToChild` and `childScale` take an optional `rot`.
- Add `pointToChild` and `pointToParent`, used by tests and labels.
- Existing links stay `rot: null`.
- Nucleosomes need rotation. For chromatin nucleosome `n`, `rot = n.R · ROTATION⁻¹`, which is exactly the identity for today's +1 nucleosome (`levels/nucleosome/anchor.js`).
- DNA under a nucleosome stays unrotated, with its stretch picked by `params`.

**Cut planes.** The consistency rule says a cut must be shown happening.

- A mitochondrion that the parent's plane z = 0 crosses keeps that plane, as today (`params.cut` from `cutPlaneOf`).
- A mitochondrion that is not cut in the parent gets a child-only cut: a plane through its axis, facing the arriving camera. It sweeps in with `built.arrive()`, the pattern `neuronCell` already uses.

Split each templated level's package code in three:

| File | Role |
|---|---|
| `levels/<id>/instance.js` (new) | Pure: `generateInstance(params, shared?) -> { meshes, arrays, extra }` from the kits only. It never imports the parent place, and colours are passed in `params.colors`. This is today's `layerData('healthy')` plus placement, minus the shared molecules. |
| `levels/<id>/bake.js` | Node: builds the **shared assets** (blob molecules, textures) and calls `generateInstance(defaultParams)` from the parent's table, so the default instance stays baked. It also writes the place descriptor and the template block. The Alzheimer's layer stays baked for the default instance only. |
| `levels/<id>/runtime.js` | Unchanged signature: `build(ctx, pkg, place)`. `pkg` is either the real package or a **package-like object** built over worker output plus the template package's shared buffers (same `geometry(name)`, `array(name)`, `texture(name)`). The runtime code needs no changes beyond reading `extra` per instance. |

### A3. Generation strategy

| Strategy | Good | Bad | Use |
|---|---|---|---|
| **Runtime in a Web Worker** from the pure kits; the baked package is the cache for the default instance | Any instance, zero download per instance, one generator, so tests prove both paths match | CPU on the user's machine, so it has to be hidden; worker chunk size | **Default** for every link |
| **Bake N variants** | Instant, pins possible per variant | Download per variant (each about 0.5 to 0.8 MB), bake time N times larger, labels and pins work N times larger. "Any nucleosome" (3300) or "any spot of the nucleus" is impossible. | Only for a few slow "featured" instances |
| **Hybrid** (recommended) | Baked: template package = shared assets + default instance (instant for deep links, tours and tests). Worker: everything else. Optional baked featured instances where generation exceeds about 3 s. | Two paths to keep equal (a test does it) | Yes |

**Estimated generation times.** Phase 0 measures them with a read-only Node timer script.

| Level | Whole bake today | Per instance at run time (healthy only, no shared assets, no encoding) | Strategy |
|---|---|---|---|
| mitochondrion | about 1.6 s (2 layers, 5 blob molecules, porins, encode) | **0.3 to 0.6 s** in Node; laptop worker about 0.4 to 0.8 s; software-render CI 2 to 3× slower | worker; molecules baked shared |
| transport | about 0.2 s | under 0.1 s (a straight microtubule piece and placements; motor blobs shared) | worker |
| dna (44 bp, about 1.8k atoms) | small | under 0.1 s | worker |
| nucleosome | unknown, small | 0.2 to 0.5 s (core shared and identical; only linkers, sequence and neighbours change) | worker |
| chromatin (chain up to 3300 nucleosomes plus meshes) | unknown, likely 2 to 5 s | 2 to 5 s if the whole window is regrown | worker with a smaller window and a progressive look; measure first |
| nucleus | about 6 s (section textures, pores, invaginations) | 3 to 6 s | stays baked; one per cell, only needed for "any neuron" (late); featured cells baked |

**Stays baked:**

- the hippocampus (WebP cut faces, 2.1 MB)
- the nucleus section textures (`levels/nucleus/section.js`)
- any atlas-like volume (`kit/nucleus.js` `sampleVolume`, territories)
- every shared blob molecule
- the default instance of every link

### A4. Runtime flow, prefetch and the progressive look

**New files:**

- `levels/genWorker.js`: one module worker. It uses `import.meta.glob('./*/instance.js')`, handles `{ reqId, level, params }`, and transfers the typed arrays back. There is no encoding step.
- `levels/instances.js`: main thread.
  - `requestInstance(level, instId)` returns a promise of `pkgLike`.
  - It keeps an LRU of the last 3 results per level (about 10 to 30 MB of arrays).
  - It drops stale requests, using one worker per level kind so a slow chromatin job never blocks a mitochondrion.
  - `isInstanceReady()` reports readiness.

**Engine changes (`engine.js`; after Phase 0.5 these live in split modules):**

- `current = { id, inst }`. The cache key becomes `${id}|${inst}|${variant}`.
- `getInstance(id, variant, inst)` builds from `requestInstance`'s result or from the baked package when `inst === defaultInstance`.
- `prune()` keeps the parent instance and the approached child instance.

**Hiding the time:**

1. **Prefetch band.** In the parent, the instance under the view centre or cursor whose apparent size passes 25% of the view height for at least 150 ms gets a generation request. Moving to another candidate re-targets, and the old result stays in the LRU. A user zooming in from that band to the trigger band takes 1 to 3 s, so the mitochondrion's 0.4 to 0.8 s is almost always hidden.
2. **Transition.** The fly takes 0.6 s and the fade 0.5 s (`TR.FLY`, `TR.FADE`). If the data is ready, it is today's cross-fade.
3. **Progressive look, consistent by construction.** If the data is not ready, the fade goes to a **preview scene**: the parent's own geometry for that instance, transformed into child units.
   - It is generic: clone the parent meshes whose triangles fall inside the instance proxy, and apply `pointToChild`.
   - A child may instead provide `buildPreview(params)`. For the mitochondrion that is `mitoMeshes(model, 'low')`, about 10 ms, which is exactly what the parent drew.
   - When the worker finishes, the full build replaces it with a 0.3 s dissolve. The status shows "Adding detail…", and labels and tours wait.

The "runtime may not import a generator" rule changes to "**the main-thread runtime chunk** may not import a generator; the generation worker chunk may". Update the bundle grep in `docs/CHECKS.md` and SPEC "Level packages" step 8. Add an entry to `docs/DECISIONS.md`.

### A5. Instance-addressable deep links

New pure module `address.js`, used by `src/pages/BodyExplorer.jsx` (lines 114 and 132 to 159) and the engine:

- `#mitochondrion` means the default instance. It is unchanged, so every existing link works.
- `#mitochondrion@mito-17` means that instance.
- When more than one ancestor is a template (later: any neuron, then its mitochondrion), the instance path is listed top-down with `.`: `#mitochondrion@n3.mito-17`.
- An optional view goes after it: `&v=x,y,z,tx,ty,tz` (6 numbers, 4 significant digits) for sharing a camera.
- `goTo(id, { inst })`. The `hashchange` handler and the `replaceState` effect use `format(st.address)`.

Rules:

- Ids are derived from the parent's seeds and indices, which already exist (for example `'mito-<i>'`).
- New instances only ever append.
- A test snapshots a hash of each set's id list, so a renumbering fails loudly. This is the same rule as "do not change the parent's random streams".

### A6. Labels, pins and tests when the instance varies

**Pins.** `pins/<id>.json` keeps meaning **the default instance**; nothing about the file format changes. In `engine.js` `layoutOverlays`, `pinFor` is used only when `current.inst === defaultInstance`.

**Other instances:**

- **Instance-invariant parts** carry a pin transform. The nucleosome core, and per-molecule pins whose `at` is in instance-local frame, are examples. A part may set `pinTransfer: 'same-local'`: the engine keeps `mesh` and `at`, and picks the equivalent instance index with `extra.instanceMap(defaultIdx)` or the nearest instance of the same mesh to the transformed spot.
- **Everything else** uses the existing runtime search (`LB.pickAnchor`, `anchorCandidates`, `anchorPenalty`). That code is already used for the Alzheimer's layer.
- A label whose target fails the existing 0.4 s visibility check hides, as today.

**Tours on non-default instances.** Step framing must come from the instance.

- `generateInstance` returns `extra.spots`, for example the same `focusSpots()` maths the mitochondrion bake uses.
- Steps write `focusOn: [{ spot: 'synthase', dist: 24 }]` in addition to literal `at`. `LB.stepPose` resolves named spots from `built.extra.spots`.
- Option: a tour started on a non-default instance asks "Take the tour on the featured mitochondrion?" (simpler; see F).

**Tests (per templated level, in `levels/<id>/<id>.test.js`):**

1. **Default equals baked.** `generateInstance(defaultParams)` equals the decoded default package within the codec tolerance (positions to 2^-15 relative, same index lists). This proves the runtime and bake paths cannot drift.
2. **Coincidence on a seeded sample.** Run the existing tests on 5 instances picked by a fixed rule:
   - the default
   - one not crossing the cut
   - one in a dendrite or the axon
   - the shortest
   - the longest

   The tests: the outer membrane lies on the parent surface, every crista junction is within 1 nm, colours and shade equal the parent's, and the cut is where it should be.
3. **Transition maths.** `pointToChild(pointToParent(p)) == p` with rotation. The mapped camera shows the same picture (`transition.test`).
4. **Time budget.** `generateInstance` for the sample is under a per-level budget in Node (mitochondrion 800 ms), as a guard against regressions.
5. **Stable ids.** The hash of the id list is snapshotted.
6. **Labels.** `labels.test.js` stays exact for the default instance, using its pins. A new `labelsInstances.test.js` runs `labelRig.js` (`buildRig(id, { inst })`) over the tour steps of 2 sample instances in search mode. It fails on a label ringing the wrong part or a target outside the view. A label hidden for lack of a target shows as `todo`, not a failure.
7. The browser checker (`scripts/check-explorer-labels.mjs`) is unchanged for the default instance and gains a `--inst` flag for spot checks.

---

## B. Free camera

### B1. Controls: a new `nav.js` replacing OrbitControls

Pure maths goes in `nav.js`, with `nav.test.js`. Event wiring goes in the engine's camera module. Keep `?nav=orbit` (`opts.nav`) to fall back to today's OrbitControls during migration.

| Input | Explore mode |
|---|---|
| Left drag / one finger | Orbit around the **point under the cursor at press** (raycast hit; otherwise a point at the current focus depth) |
| Right drag, Shift+drag, two-finger drag | Pan in the screen plane at the pivot's depth |
| Wheel, trackpad pinch (ctrl+wheel), touch pinch | **Dolly toward the point under the cursor or pinch midpoint.** Each notch moves 15% of the distance to that surface (exponential, so the same feel at 1 cm and at 1 nm). It stops short of the surface unless a level change takes over. |
| Right button held + W/A/S/D/Q/E | Fly ("look and move", as in game-engine editors) along the axon or through the cut cell |
| Double-click / double-tap | Fly to frame that part. On a zoomable instance, zoom into it. |
| Keyboard | W/S or ↑/↓ forward/back; A/D or ←/→ strafe; Q/E or PgDn/PgUp down/up; Shift 3× faster; +/− dolly to centre; **Home** = this place's default view; **U** or Backspace = up a level; **Esc** = deselect, then up; **Enter** = zoom into the highlighted instance; **T** = take the tour; Space = pause the motion |

In tour mode, the arrows and Space keep their current meaning (`onKey` in `engine.js`).

**Scale-adaptive speed.** Movement speed is proportional to `dNear`, the distance to the nearest surface. Sources, in order:

1. a place's optional `nav.distance(p)`, a signed distance function. neuronCell already has `cellSd`, and the mitochondrion has `insideInner` and the outline.
2. otherwise 5 cached rays (centre plus 4) every 100 ms through the existing fast raycast (`kit/raycast.js`).

`updateCameraPlanes` uses `near = max(dNear × 0.05, 1e-5)` instead of the distance to an orbit target, which free flight no longer has.

**Bounds and collision policy (soft, never hard):**

- Each place may set `nav.bounds` (a box or sphere in local units; default: a sphere of `effMax(p)` round the default target). Past it, a spring pulls the camera back, and going on outward is a zoom-out.
- There is no collision with objects. If the camera ends inside a solid (`nav.distance < 0`) that has no child level, it is pushed out gently over 0.3 s.
- Solids that do have a child level are entered by zooming in, not by flying.
- The existing `p.limits` azimuth and polar clamps apply only in tours.

### B2. Level changes without fixed anchors

Replace `checkTriggers()` with `approach()`:

1. **Candidates.** The instance sets of every child template of the current place, plus non-template children as one-instance sets (today's anchors). This means the same code drives every link from day one.
2. **Score.** The apparent size of the proxy as a fraction of the view height, times centrality. Centrality is measured against the cursor ray while wheeling or pinching, else the view centre; the ray must hit the proxy.
3. **Approached instance.** The top score, held for at least 150 ms. A ring outline and a small chip ("Mitochondrion ›", or "Enter" on keyboard) appear on it.
4. **Bands with hysteresis:**
   - prefetch at apparent size 0.25
   - **zoom in** at 0.9 or more, but only while the user is moving inward (the existing `manual` flag plus an inward motion sign over the last 200 ms)
   - re-arm only after it drops below 0.6
   - **zoom out** in the child when the view height exceeds the child span × 1.6 (today `effMax`) and the user is moving outward
   - re-arm the zoom-out only after the camera comes back under × 1.2
   - keep `cooldown` (1 s)
5. **No accidental flips.**
   - The guide and tours never trigger (as today).
   - Fly-key movement triggers only if the approached instance stays the same for 400 ms.
   - Setting "Change level automatically" (default on) can be turned off; you then use Enter, double-click or the chip.
6. **Transitions start from where you are.**
   - `startIn(childId, inst)` maps the **current** camera through `poseToChild` (with rotation) and uses that as the arrival pose. The default child pose is used only if the mapped pose is outside the child's bounds.
   - The fly phase shrinks to a short centring (0.3 s) on the instance.
   - `startOut()` maps the current child pose into the parent and continues with a short pull-back along the current view direction, instead of `landingPose(savedDir)`.

### B3. Breadcrumb, back up, home; framing and labels when free

- **Snapshot.** `path` items gain `inst` and `instLabel`, for example "Mitochondrion 17 of 50". The label comes from `instanceSet.label(id)`. `src/components/explorer/Breadcrumb.jsx` shows it, and clicking an ancestor flies out through the queue as today (`goTo` and `nextInQueue`).
- **Buttons.** Add "↑ Up a level" and a Home button (root, default view) beside the crumbs, plus "Reset view" (the place's default pose). `ContextMap.jsx` keeps working by place id.
- **Framing.** `LB.stepPose` is used only by tours and by "Frame this" (F, or double-click on a selected part).
- **Explore labels.** A place's `labels` (place-level, at most 4) are laid out only when the camera has been still for 300 ms. They are hidden while moving, which is the existing `settled` rule extended from guide flights to user motion. They are filtered by an optional `minPx`: a label shows only when its part is big enough on screen, like map labels.
  - Pins remain exact and view-independent: they are points on geometry, and visibility is re-checked every 0.4 s.
  - The browser checker validates them at the default pose.
- **Child markers.** The glow sprites and the "Name ›" buttons (`updateMarkers`, `updateLabels`) are kept only for the **featured** (default) instance of each child, at overview distances. Hover outlines on proxies replace them up close.

---

## C. Always-on processes and tours

### C1. Splitting each place

Place and runtime contract (backward compatible):

```js
build(ctx) -> { root, parts,
  update(t, dt, state, camera),        // unchanged: the tour still drives t
  ambient?(clock, dt, camera),         // new: healthy motion on a free-running clock (seconds, wraps as the place likes)
  tourState?(step, u) }                // new: what only a tour shows (proton tint growing, a highlight cue)
```

**Adapter for places not yet migrated.** In explore mode the engine calls `update(ambientT(clock))`.

- Default: loop over the whole timeline at the place's tour speed.
- A place can set `ambient: { from, to }` to loop only over a "normal life" window of its timeline.

Migrate one place at a time:

| Place | Ambient (always on) | Tour-only |
|---|---|---|
| mitochondrion | rotors, ATP release, tint held at its steady level | tint ramp in the step "the respiratory chain pumps protons" |
| transport | `kinesinAt` and `dyneinAt` are already real-time functions | none |
| neuronCell | `placeCargo` | the cut sweep stays in `arrive()` |
| synapse | vesicle release cycle on a loop (needs care: the step order is the story) | the guided release |
| actionPotential | the HH-driven spike on a slow loop | trace panel cursor |

### C2. UI

- **Explore is the default.** No dock, caption or step list in the panel; the part card stays. The bottom right shows a button: "▶ Take the tour (5 stops)".
- **Starting a tour.**
  - `api.startTour(i = 0)` sets `mode = 'tour'`, `focus = true` and `stopAtSteps = true`.
  - The camera flies to step 1 (`guide()`), the dock (`StepCaption`, `Timeline`) appears, and auto level change is off.
  - The step's `goTo` link still flies down, to the **default** instance.
- **Ending a tour.** "End tour" or Esc sets `mode = 'explore'`. The camera stays where it is, the fades clear and ambient motion resumes.
- **Focus fade (`applyTints`, `LB.keptMaterials`).**
  - Tour mode: unchanged.
  - Explore mode: `step = null`, so nothing fades. Hover and selection still tint.
  - The "Focus" toggle exists only inside tours.
- **Deep links.** `#mitochondrion&tour=2` opens the tour at a step. `pendingStep` in `BodyExplorer.jsx` is reused.

### C3. Performance of always-on motion

Always-on motion means the frame loop never idles (`active` in `loop()`). Mitigations:

- Cap ambient-only frames at 30 fps while the camera is still; render at full rate while moving.
- Places update only the instances near the view: rotor matrices only for synthases within the frustum, the same idea as `neuronCell`'s `cellView`.
- Keep the auto-quality tuner (`tuneQuality`).
- Stop when the tab is hidden (exists).
- **Test hooks:**
  - `opts.paused` / `?still` freezes the ambient clock.
  - `api.setClock(t)` makes screenshots and the label rig deterministic.
  - `labelRig.js` already replaces `performance.now` (`withClock`).

---

## D. Whole-body root

1. **New package `levels/body/`** (`anchor.js`, `bake.js`, `runtime.js`), plus `kit/body.js` (pure outline) and `src/knowledge/parts/body.json`.
   - It is baked, because signed-distance-field meshing is heavy, and stays at or under 400 KB.
   - The outline is our own smooth union of sourced segment lengths and widths (adult stature, head and torso proportions, with sources). It is meshed by marching cubes (the `kit/blobs.js` / `kit/sdf.js` machinery) and drawn as a translucent skin.
   - Inside: the nervous system first (the brain and the spinal cord), because that is what has deeper levels.
   - Other organs are added only as each is built directly (DECISIONS 2026-11-29), each as its own `levels/body/organs/<organ>.js`. There are no capsule placeholders.
2. **Frame.**
   - Build the body in the **brain's axes**: y up, front toward −x, the body's left side toward +z, as the brain is seen from the left. The brain anchor then needs no rotation.
   - Default camera: three-quarters from the front-left. Units: 1 unit = 1 cm; `VIEWS.body = view(..., 0.01)`, span about 2 m.
   - `brain` gets `parent: 'body'` and `anchor: anchorFor('body', 'brain', HEAD_BRAIN_CENTRE)` in `places/brain.js`.
3. **Consistency.**
   - Extract the hemisphere generator from `places/brain.js` into `kit/brain.js` without changing the brain's picture (`shoot-steps` diff under 1%, pins unchanged).
   - The body draws that hemisphere at low detail plus its mirror for the right hemisphere.
   - On arrival in `brain`, the right hemisphere and skin fade away (`arrive()`), so the cut is shown happening.
   - Test: the brain level's vertices transformed into body units lie on the body's brain within the tolerance.
4. **Nothing else breaks.**
   - `#brain` and every other hash are unchanged.
   - `registry.validate()` still sees one root (`body`).
   - `placesTree.js` handles it as is.
   - The breadcrumb folds already (`MAX = 4`).
   - The engine's default start stays `brain` until the owner decides (see F).
   - Update `places.test.js` (root id, the ids list, `path()` expectations at lines 25, 633 and 634), `docs/PLACES.md` (`npm run docs:places`), `docs/SCALES.md`, and the `ContextMap` (no spot for body).

---

## E. Phases (each one can ship and be tested on its own)

| # | Phase | Main files | Acceptance |
|---|---|---|---|
| 0 | **Measure and decide.** Read-only timing script; the plan file; DECISIONS entries (worker generation allowed, instance ids stable, explore is the default) | `scripts/explorer-gen-times.mjs`, `plans/PLAN-free-exploration.md`, `docs/DECISIONS.md` | A table of `generate()` and per-instance times for all 7 packages in Node; owner answers to F |
| 0.5 | **Split `engine.js`** (1168 lines) into modules with **no behaviour change** | `engine.js` becomes the core loop and API; new `engine/camera.js` (controls, poses, triggers), `engine/transitions.js` (startIn/startOut/renderTransition/composite), `engine/instances.js` (cache, prune, prefetch, warmUp), `engine/overlay.js` (labels, marks, regions) | All tests pass; step screenshots of every place diff under 0.1%; `labelReport()` identical |
| 1 | **Instance plumbing.** Rotation-aware transitions, `anchorOf`, instance-keyed cache, `goTo(id, {inst})`, `address.js`, hash in the page. Default instances only, so no visible change. | `transition.js` (+test), `registry.js`, `address.js` (+test), `engine/instances.js`, `engine/transitions.js`, small edits in `src/pages/BodyExplorer.jsx` | Every existing link and hash works; `#mitochondrion@mito-1` equals `#mitochondrion`; round-trip tests with rotation; places.test unchanged |
| 2 | **Free camera** behind `opts.nav` (default `free`, `?nav=orbit` fallback). Approach triggers over one-instance sets (today's anchors), hysteresis, Up/Home/Reset | `nav.js` (+`nav.test.js`), `engine/camera.js`, `components/explorer/Breadcrumb.jsx` (Up/Home) | Fly along the axon in neuronCell; zoom to cursor works at every scale; no level flips when jiggling the wheel at a band edge (scripted test in `nav.test.js` on the pure state machine); the label checker passes at default poses |
| 3 | **Explore mode and tours.** `mode`, ambient clock, adapter, "Take the tour", keyboard split, 30 fps idle cap, `setClock` hook; migrate mitochondrion, transport, neuronCell ambient | `engine/tour.js` (new), `engine.js` loop, `timeline.js` (unchanged maths), `components/explorer/{TourBar.jsx (new), StepCaption.jsx, Timeline.jsx, StepList.jsx}`, `BodyExplorer.jsx`, the 3 runtimes | Opening any place shows live motion with no dock; the tour reproduces today's steps exactly (the label checker run in tour mode: 0 problems at 1440x900 and 1100x820); idle CPU under the measured budget |
| 4 | **Pilot: any mitochondrion in "Inside a neuron".** `MITO_SET` with proxies; `levels/mitochondrion/{instance.js, bake.js, runtime.js}` split; `levels/genWorker.js`, `levels/instances.js`; preview scene and dissolve; child-only cut for uncut ones | `places/neuronCell.js` (export the set; no change to the random stream or indexes), `levels/mitochondrion/*`, `levels/genWorker.js`, `levels/instances.js`, `engine/instances.js`, `labelRig.js` (`inst` option), `labelsInstances.test.js` | Zoom into any of the ~50 by wheel or double-click; deep link `#mitochondrion@mito-23`; default equals baked (test); coincidence on the 5-instance sample; generation under 800 ms in Node; neuronCell pins unchanged; package still at or under 1 MB; zoom frames reviewed by eye |
| 5a | **Any nucleosome in chromatin, any stretch of DNA** (once the chain is live) | `levels/chromatin/*` (instance table in its package), `levels/nucleosome/{instance.js,…}`, `levels/dna/{instance.js,…}` | Same checks; core pins transfer (`pinTransfer`); rotation tests |
| 5b | **Any spine and synapse.** First make `places/dendrite.js` draw from `kit/pyramidal.js` spines (shared generator), then the synapse as a template with spine-size params | `places/dendrite.js`, `places/synapse.js`, `kit/pyramidal.js` | Coincidence tests for spine head and neck |
| 5c | **Any neuron in the tissue.** `neurons.js` grows `growCA1(seed_i)` cells (true size: the owner decides on the shortening); neuronCell and nucleus become templates; featured cells baked | `places/neurons.js`, `places/neuron.js`, `places/neuronCell.js`, `levels/nucleus/*` | Largest step; plan separately |
| 6 | **Whole-body root** | `kit/body.js`, `kit/brain.js` (extracted), `levels/body/*`, `places/brain.js` (parent and anchor lines plus the kit import), `places/layout.js` (one `VIEWS` line), `places.test.js`, `docs/*` | `#brain` and every hash work; one root; brain picture and pins unchanged; body to brain zoom is continuous (vertex test plus zoom frames) |

**Parallel worktrees** (after 0.5 merges):

- **Run together:**
  - **Phase 1**: transition.js, registry.js, address.js, engine/instances.js, engine/transitions.js
  - **Phase 2**: nav.js, engine/camera.js, Breadcrumb.jsx
  - **Phase 3**: engine/tour.js, components, runtimes
  - **Phase 6**: body and brain files, layout.js one line, places.test.js
- **Shared touch points**, to be merged by the main session:
  - `engine.js` core loop: one hook call each
  - `BodyExplorer.jsx`: Phase 1 hash lines vs Phase 3 dock and tour UI
  - `layout.js` `VIEWS`: keep both sides
- **Must wait:**
  - Phase 4 needs 1 (and benefits from 2's approach code)
  - 5a/5b/5c need 4
  - 5a also needs the chromatin chain to be live

**Why the pilot is "any mitochondrion in Inside a neuron":**

- The parent is live and is a code place that already computes every model in the browser. The instance table is only a re-export of `LAYOUT.mitos`, and the proxies (`caps`) already exist.
- Generator inputs are tiny and already exist (`mitoModel(seed, {w, L}, {cut})`). The kit is pure, and coincidence tests already exist to run over a sample.
- Per-instance generation is moderate (0.4 to 0.8 s), which exercises prefetch and the preview without being heroic.
- There is a clear test of the hard case: mitochondria the cut does not open (a child-only cut shown happening).
- ~50 instances visibly differ, so the owner sees the payoff at once.

Alternatives:

- Transport is too cheap and too subtle.
- The nucleosome is the best second link (identical core, so pin transfer is tested) but is not live yet.
- "Any neuron" needs generator unification first.

---

## F. Risks and open questions for the owner

1. **Default start.** Should the page without a hash open on the whole body or stay on the brain until the body has more than the nervous system? (Recommendation: stay on the brain until Phase 6 ships organs.)
2. **Shortened tissue neurons** (`places/neurons.js`) break true size and consistency. "Any neuron" needs them grown at true size from `growCA1`. Is a crowded, wider tissue view acceptable?
3. **Tours on non-default instances.** Two options:
   - a. tours always run on the featured instance and offer to fly there (simple, keeps pins exact);
   - b. tours run anywhere using named spots and runtime label search (more freedom, labels sometimes hide).

   Recommendation: a for the pilot, b later.
4. **Alzheimer's layers** stay baked for the default instance only. Elsewhere the layer toggle and side by side are unavailable, with a note. Is that acceptable while disease work is paused?
5. **CPU on users' machines.** Generation in a worker uses a core for under 1 s per zoom (more for chromatin), and always-on motion means the frame loop never sleeps. Is a 30 fps idle cap and a "Pause motion" control acceptable?
6. **Label quality under a free camera.** The checker can only cover the default pose, tour poses and sampled instances. Any other view relies on run-time visibility checks: labels hide rather than mislead. Is "hide when unsure" the accepted rule?
7. **Budget.** The hippocampus package (2.07 MB) is already over the 1 to 1.5 MB limit. Should it be split (cut faces as a second package loaded on approach) or the limit raised for organ-scale textures?
8. **Disorientation.** Free flight in microscopic scenes can lose people. Is "Home", "Up", "Reset view", the inset map and the soft bounds enough, or should fly mode be opt-in at first?
9. **Engine refactor cost.** Phase 0.5 touches every line of `engine.js`. The screenshot and label equality checks must gate it before any parallel work starts.
10. **Instance ids in links are forever.** Any future change to a parent layout must append, never renumber. Should that be written into ADDING-A-LEVEL as a hard rule next to "do not change the parent's random streams"?

### Critical Files for Implementation
- engine.js
- transition.js
- levels/mitochondrion/bake.js (to split into instance.js plus bake.js; with runtime.js and anchor.js)
- places/neuronCell.js (LAYOUT.mitos, MITO_MODELS, the mitochondria proxies; export the instance set)
- levels/loader.js (with new levels/genWorker.js and levels/instances.js), and .claude/worktrees/integ/frontend/src/pages/BodyExplorer.jsx (hash and tour UI)
## Owner decisions (8 December 2026)

- **Levels change only by a button.** "I'd rather always have to hit a button to go up or down a level." No automatic level changes and no setting for them; going down is the ring and chip (or Enter), going up is "Up a level", the breadcrumb, or a button that appears when you are held at the zoom-out edge. Step plan: `free-exploration/m1-levels-by-button.md`.
- **No edges, in the long run, except the edge of the body.** "I don't want there to be an edge in the future unless I am at the literal edge of the body. I want to be able to explore the entire body at the level that I am at, and all other levels." Today each level is a built patch with flight limits round it, and the edge button is the stopgap. The long-term aim is that every level continues across the whole body (tiles generated round the camera, as `PLAN-complete-detail.md` S5 does for the nucleosome chain), so the only wall is the body's own surface. This needs the whole-body root (phase 6), any-instance generation (phases 4 and 5) and tiles at every level; it is a direction for future plans, not one step.

## Owner decisions (30 November 2026)

- **Start view:** the brain for now. Switch the default to the whole body once it has organs beyond the nervous system.
- **Tissue neurons:** grow them at true size from the same generator as "A whole neuron" (`kit/pyramidal.js`). A wider, more crowded tissue view is acceptable.
- **Tours on a non-featured instance:** tours always run on the featured (default) instance and offer to fly there. Tours that run anywhere may come later.
- **Free flying:** on by default. Home, Up a level, Reset view and soft bounds keep people oriented, and `?nav=orbit` remains as a fallback.
- **Settled by the main session under the plan's recommendations** (the owner may revisit):
  - Alzheimer's layers stay baked for the default instance only; elsewhere the layer toggle shows a note (disease work is paused).
  - Ambient-only frames are capped at 30 fps while the camera is still, with a "Pause motion" control.
  - Labels hide when the engine is unsure.
  - Instance ids are append-only.
  - Splitting the hippocampus package (2.07 MB) is deferred until it blocks something.


## Phase 0 results (measured)

Measured on 2026-12-01 with `npx vite-node scripts/explorer-gen-times.mjs` (read-only; Node, Apple silicon laptop, one process, machine shared with other agents so expect about 20 % noise; load average 3 to 12). "cold" is the first call in the process, "warm" the median of three later calls (one for anything over 4 s). Module evaluation is not counted.

| Package | generate() cold / warm | whole bake (generate + join + encode, nothing written) |
|---|---|---|
| hippocampus | 1.37 s / 1.21 s | 3.78 s |
| transport | 181 ms / 116 ms | 151 ms |
| mitochondrion | 521 ms / 458 ms | 503 ms |
| nucleus | 8.14 s / 7.80 s | 10.4 to 12.1 s |
| chromatin | 285 ms / 272 ms (chain already built) | 412 ms |
| nucleosome | 6.90 s / 7.54 s | 6.83 s |
| dna | 1.61 s / 1.72 s | 1.71 s |

Isolated per-instance parts (healthy layer only, no shared molecules, no encoding):

| Level | Part | cold / warm | Plan estimate |
|---|---|---|---|
| mitochondrion | `mitoModelOf(i)` (outline and cristae) | 3 ms / 2 ms | |
| mitochondrion | `layerData('healthy')` | 224 ms / 179 ms | 0.3 to 0.6 s: **better than estimated** |
| nucleus | `layerData('healthy')` (no section texture) | 234 ms / 145 ms | 3 to 6 s: the rest of the 8 s is the section texture and pores, which stay baked |
| chromatin | `getChain()` (3300 nucleosomes, memoised) | **11.3 s**, once | 2 to 5 s: **worse** |
| chromatin | `build()` (visible window, meshes, no chain) | 301 ms / 262 ms | |
| chromatin / nucleosome | `coreMesh()` + `wrapMesh()` (shared) | about 2 ms | |
| nucleosome | `build()` | **8.6 s / 6.6 s** | 0.2 to 0.5 s: **about 15 times worse** |
| dna | `model()` | under 1 ms | |
| dna | `build()` | **1.7 s** | under 0.1 s: **about 17 times worse** |
| transport | not separable (only `generate()` is exported): whole generate 116 to 181 ms is an upper bound | | under 0.1 s: plausible |

What this changes:

- **Mitochondrion pilot (phase 4) is safe**: about 0.2 s per instance in Node (0.5 to 1 s in a worker on a slow laptop), well under the 800 ms budget.
- **Transport is cheap** (under 0.2 s whole).
- **Nucleosome and DNA are not cheap**: 6.6 s and 1.7 s per instance, because their cost is the atom-level meshes and ambient occlusion, not the shared core. They need either a profile and a faster path (instancing the identical core, which the 2 ms core time suggests is possible) or baked featured instances before phase 5a. The A3 table's "0.2 to 0.5 s" for the nucleosome and "under 0.1 s" for DNA must not be relied on.
- **The chromatin chain costs 11 s once.** A browser cannot regrow it per visit. It should stay baked (the chain table in the package) or be made incremental; "2 to 5 s" in A3 was optimistic.
- **The nucleus stays baked** (8 s whole), as planned.
