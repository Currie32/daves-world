# Adding a level: from plan to merged

A checklist. Follow it in order. The model to copy is the mitochondrion level (`levels/mitochondrion/`, `kit/mitochondrion.js`, `kit/mitochondrionMesh.js`, `knowledge/parts/mitochondrion.json`, `pins/mitochondrion.json`); transport, nucleus, nucleosome and dna are later examples. Paths are relative to `frontend/src/lib/explorer/` unless they start with `src/` or `scripts/`.

Rules that apply to every step: SPEC.md "Principles" and "Consistent across levels"; [REALISM.md](REALISM.md); [CHECKS.md](CHECKS.md); [WORKFLOW.md](WORKFLOW.md). Numbers and frames of the existing places: [SCALES.md](SCALES.md).

## Complete-detail rules (hard rules for every new level)

The reader can fly anywhere in a level, so the whole reachable level must be finished, not only the featured spot. A level is not done until it meets all seven (the rule and the reasons are in `plans/PLAN-complete-detail.md` section 1; the tools are `kit/lod.js`, `engine/detail.js`, `tiles.js`):

1. **Same detail everywhere.** Any place of the level, seen from the same distance as the featured spot, is drawn by the same generator, colours and shading as the featured spot, with seeded natural variation (no visibly repeating copies).
2. **The pixel rule.** A simplified form may be used only where its largest difference from the full form is under 1 pixel on screen (4 px for atoms: owner decision). Use `switchDistance` from `kit/lod.js` with the real render height; switch over the last 20 percent with the dither. Only two exceptions, both named in the part card: a medium (bulk water, cytosol grain, haze) and a stand-in the text already admits to.
3. **Per instance, from the real camera.** Choose the level of detail of each instance from its own distance to the camera (`engine/detail.js` groups), never from one centre point.
4. **LODs coincide.** At the switch distance the two forms have the same place, size and colour (one generator at two resolutions); a test proves it.
5. **Bounds match what is built.** Declare `nav.bounds` (a box or sphere in the place's units, with a comment where the built extent ends). It is never larger than the region where full detail exists, or will exist before the camera arrives (tiles built ahead, `levels/instances.js` `followBounds`). The default sphere (1.2 x `effMax`) is not enough.
6. **The surroundings are part of the level.** A child inside a parent draws what the parent has round the anchor, at the child's detail, out to the bounds, not a lone object in a void.
7. **The standing rules stay.** Our own geometry, true size, children coincide with parents, very realistic, every number sourced (an illustrative density is marked as such in the part card).

Report with the level: run the audit (`scripts/explorer-detail-audit.mjs`, [CHECKS.md](CHECKS.md) check 10) for the triangles at the default pose, the nearest simplified distance and the reach against the built extent, and say how each rule is met.

## 1. Write the plan in `plans/`

File: `plans/PLAN-<name>.md`. Commit it before the code starts. The existing plans (`PLAN-mitochondrion-level.md`, `PLAN-nucleus-to-dna.md`) use these sections; copy their shape:

1. **Title and date**, and the owner's request in a short quote.
2. **Worktree**: path `.claude/worktrees/<name>`, branch, the branch it starts from, `node_modules` and `.env.local` as symlinks (never `npm install`), the dev-server port, and that paths below are relative to `src/lib/explorer/`.
3. **Read first**: SPEC.md (Principles, "Consistent across levels", "Level packages" with "How to migrate a level", Labels, the parent's and the model level's paragraphs), the parent's place file and layout, the model level's package and tests, `registry.js`, `labels.js`, `pins.js`, `levels/{format,bake,loader,index}.js`, `levels/levels.json`, `knowledge/KNOWLEDGE.md`, `knowledge/sources.json`, and the scripts.
4. **Hard rules**: consistency, own geometry only, true size, picture first, plain words, never invent sources, do not change the parent's random streams or indexes, **instance ids in links are append-only and never renumbered** (an id is never reused for another object; new instances get new ids), commit rules, headless-script rules.
5. **Candidate sources**: each with journal, volume, pages, and what it is used for. Every one is verified or dropped (step 9).
6. **Parts**: Part 1 the shared pure generator in `kit/`; Part 2 the parent uses it; Part 3 the level package (anchor, scale, what is drawn, steps, layers, knowledge, registration, tests).
7. **Checks** (copy [CHECKS.md](CHECKS.md) and name the places and ports).
8. **Report** (the format at the end of this page).

State in the plan: the level id, the parent step and link text, the scale, the default view, the steps (about 4, each readable in under 30 seconds), what is a stand-in, whether there is an Alzheimer's layer (only if a source supports it), and a realism comparison ([REALISM.md](REALISM.md) "Compare against").

## 2. Package layout

A level package is a place whose geometry is baked ahead of time (SPEC.md, "Level packages"). Make:

```
levels/<id>/
  anchor.js        pure maths: where the level hangs in its parent (no randomness, no three.js if you can avoid it)
  bake.js          Node only: runs the generators; exports generate() -> { place, meshes, textures, arrays, parts, extra }
  runtime.js       browser: build(ctx, pkg, place) makes the three.js objects and the animation; imports NO generator
  <id>.test.js     the tests (step 6)
kit/<thing>.js     the shared pure generator (step 4), with kit/<thing>.test.js
src/knowledge/parts/<id>.json     part names, texts, sources, standard ids
src/knowledge/steps/<id>.json     step order, sources, status
pins/<id>.json                    label pins (generated by npm run labels:pins)
```

- `bake.js` lists each part as `{ id, objects, noFade? }` in the order a click must try them (an umbrella part before the parts inside it). The bake joins these with `parts/<id>.json` and fails if a part has no node or a node has no part.
- Seed every random choice (`createRng('<id>-...')`). The same inputs must give the same bytes.
- The level is found automatically: `levels/bake.js` globs `./*/bake.js`, and `levels/index.js` registers every entry of `levels.json`. You do not edit `places/index.js`.
- Keep the package at or under 1 MB (`data.bin`). Report its size.

## 3. Choose scale and frame

- **Scale.** True size everywhere. 1 unit = 10 nm for organelle-sized things (transport, mitochondrion, nucleus), 0.1 nm for atoms (DNA, nucleosome). Add `VIEWS.<id>` in `places/layout.js` with `view(pos, target, unit)`. The default view should show the whole subject; the engine derives `span` from it.
- **Frame.** Build the scene in the **parent's own axes**, with the origin at the anchor and no rotation, so a parent point `p` is at `(p - at) * (u_parent / u_child)` here (rule and worked examples in [SCALES.md](SCALES.md)).
- **View direction.** Use the parent's default viewing direction (the direction from target to camera) for the child's default camera, so the cross-fade lines up. `neuronCell`, `transport`, `mitochondrion` and `nucleus` all look along (0.106, 0.044, 0.993). A step may name another side with `viewDir`.
- **Cut.** If the parent is cut by a plane (z = 0 in `neuronCell`), cut the child by the same plane, at `z = -at_z * ratio` in child units. Show the cut edge as a dark line that is the true membrane width but never thinner than about 1.4 pixels.
- **Update `VIEWS` carefully:** other branches add entries too; the merge keeps both sides.

## 4. Anchor to the parent with a shared pure generator in `kit/`

The permanent rule: a child shows **the same object** as its parent, made by **one shared generator**, not a redrawn copy.

1. Put what makes the object (outline, layout, palette) in one pure module, `kit/<thing>.js` (as `kit/mitochondrion.js`, `kit/nucleus.js`, `kit/dna.js`). It may give several levels of detail from the same data (`mitoMeshes(model, 'low' | 'high')`).
2. If the parent already draws the object, **extract** the generator without changing the parent's picture: call it with the same seeds in the same order. Prove it with `shoot-steps.mjs` before and after (`diff` should show well under 1 percent of pixels; the nucleus extraction stayed under 0.15 percent) and with unchanged pins.
3. `levels/<id>/anchor.js` reads the parent's layout and the generator, picks the object (for example the mitochondrion across the cut plane that is nearest the spot the parent's step frames), and exports `at` (and any frame). No randomness there.
4. Do not change the parent's random stream, positions, part order, mesh indexes or instance indexes (label pins and sibling children depend on them). New random choices use new seed names.
   Instance ids that appear in links (`#place@id`) are append-only too: never renumber one and never reuse one for a different object, even if the layout is regenerated. A new instance gets a new id.
5. `anchorFor(parentId, childId, at)` in `places/layout.js` gives the registered `anchor` (`at` and `radius`); use it in `generate()`'s place descriptor.

## 5. Colours shared with the parent

Import the parent's palette; do not retype hex values.

```js
import { COL as PARENT } from '../../places/neuronCell.js';
const COLORS = { out: PARENT.mitoOut, matrix: PARENT.mitoMatrix, crista: PARENT.crista, /* new parts: muted, natural */ };
```

New parts get new muted colours, named in the place's `legend`. Test that the child's colours equal the parent's.

## 6. The coincidence tests

In `levels/<id>/<id>.test.js` (model: `mitochondrion.test.js`, `transport.test.js`, `nucleus.test.js`). Each is a real test, not a snapshot:

- **Registration and structure.** It is a level package, child of the parent, with the right `layers`, body page, sourced steps, and the parent's step links to it. Parts are unique, named, short and sourced; every `highlight` and label names a part that exists.
- **Anchor.** The anchor is on the object the parent draws, within 1 nm at the child's scale.
- **Same object.** Transform the parent's key points into the child frame and find them in the child (outline vertices, junction points, shells vertex for vertex within 0.1 unit, whatever the object has).
- **Frame.** The camera looks along the parent's default direction; the zoom is 1 to 1 (`unit` matches `VIEWS`); the cut plane sits where it should.
- **Colours** equal the parent's.
- **True sizes.** Key dimensions within the tolerances of their sources (membrane 7 nm, ATP synthase head about 10 nm, nucleoid about 100 nm).
- **Layers.** The Alzheimer's variant differs as intended (fewer cristae and rows) and keeps the same outline; labels differ by layer where the picture does.
- **Package.** It bakes to the same bytes twice, `data.bin` is at most 1 MB, and `levels.json` is what a fresh bake gives.
- **Place registry.** Update `places.test.js`: the list of ids, the parent's children, `path(<id>)`.

## 7. Registration, `goTo` on the parent step, and VIEWS

1. `places/layout.js`: add `VIEWS.<id>` (step 3).
2. `levels/<id>/bake.js`: the place descriptor has `id`, `name`, `body` (atlas body-page id), `parent`, `layers: true` if it has them, `text`, `what`, `legend`, `span: VIEWS.<id>.span`, `camera: { ...VIEWS.<id>.camera, minDist, maxDist }`, `anchor: anchorFor(...)`, `timeline`, and `link: { id: '<parent>', label: 'See the whole cell ›' }` (a way back up).
3. The **parent's step** gets `goTo: '<id>', goToLabel: 'See inside a mitochondrion ›'` (keep the step's other fields). Example: `places/neuronCell.js` steps with `goTo: 'mitochondrion'`, `'nucleus'`, `'transport'`. Keep this edit to the parent minimal.
4. `npm run bake:levels` writes `public/explorer/levels/<id>.<hash>/` and `levels/levels.json` (committed). Run it twice; the second must say up to date.
5. `npm run docs:places` regenerates [PLACES.md](PLACES.md).
6. Add the new ports, if any, to the table in [WORKFLOW.md](WORKFLOW.md).

## 8. Labels, pins, per-layer labels, `focusOn` and `focusOnAd`

Per step: 2 to 4 labels, readable with the caption hidden (SPEC.md, "Principles" and "Labels").

- `labels: [{ part, text, side, up, layer? }]`. `side` (-1 or 1) and `up` (-1 or 1) steer where the box goes in the columns along the view's edges (the existing levels' step lists show the usage; SPEC.md "Labels" has the layout rules). A label with a fixed point uses `at` and needs no pin. Label a flow by its machine, never by a single moving particle.
- `focusOn: [{ at, r }]` frames the step (each level's `bake.js` has a small local helper, `const spot = (at, dist) => ({ at, r: dist / 9.2 })`, so `dist` is the camera distance you want); get close enough to show what the labels point at (and set `camera.minDist` low enough). `viewDir` names the side to look from.
- **Per-layer.** `layer: 'healthy' | 'alzheimers'` on a label limits it to one layer. `ad:` on the step is the Alzheimer's text. `focusOnAd` frames another spot in the Alzheimer's layer when its picture differs.
- **Pins.** Run `npm run labels:pins <id> <parentId>` (no `--force`). It prints `kept`, `new` or `FAILED` with the reason; fix every FAILED. Commit `pins/<id>.json`. Report any pin of the parent that moved (it should not). Pins are for the healthy scene; labels in the Alzheimer's layer search at run time.
- Run `labels.test.js` (it is in `npm test`). Then the browser checker for the level and the parent at 1440x900 and 1100x820: 0 problems ([CHECKS.md](CHECKS.md)).

## 9. Layers: Healthy, Alzheimer's, side by side

- Only add an Alzheimer's layer if a verified source supports a picture at that level. Otherwise leave `layers` off, as nucleosome and dna do, and say why in the plan.
- With `layers: true` the page offers Healthy, Alzheimer's and Side by side. In side by side, both halves share one camera and one timeline: **both layers must have something at the spot the shared camera frames** (the mitochondrion level forces the Alzheimer's variant to keep the cristae that the healthy camera frames).
- State in the text what changed and how certain it is. Mark uncertain mechanisms as uncertain.

## 10. Knowledge: parts and steps

- `src/knowledge/parts/<id>.json`: `{ place, note, parts: [{ id, name, text, sources: [sourceId], xrefs: [[id, label]], status: 'draft', body? }] }`. One node per part, in plain words, 1 to 3 sentences, technical terms explained on first use. Copy text word for word when migrating.
- `src/knowledge/steps/<id>.json`: `{ place, note, steps: [{ id: '<place>/<step>', title, prev, next, models: [], sources: [...], status }] }`. `prev` and `next` may point into another place (the order runs across levels).
- Status stays `draft` until a person has checked each claim against its sources.
- Run `npm run knowledge`. It regenerates `parts-index.json`, the atlas index, the model results and `public/data/*`. Revert the timestamp-only diff in `hodgkin-huxley.results.json`. Commit the other changes.
- `knowledge.test.js` fails on a dangling id, a missing source, an unsourced claim or a part with no node.

## 11. Sources: the Crossref verification procedure

**Never invent a source.** Every article is checked against Crossref before it is added. Drop any candidate that does not verify; do not substitute from memory.

For each candidate DOI:

```bash
curl -s https://api.crossref.org/works/<doi> | jq '.message | {title: .title[0], journal: ."container-title"[0], year: .issued."date-parts"[0][0], first_author: .author[0].family, n_authors: (.author | length), volume, page}'
```

Compare with what you meant to cite: title, journal, year, first author, volume and pages. Any mismatch means drop it or find the right DOI.

Where records go:

1. A summary of each verified article in `.claude/worktrees/checks/research/crossref-<level>.json`, keyed by source id, with `doi`, `title`, `container`, `year`, `volume`, `page`, `first_author`, `n_authors`, `verified` (the date) and `crossref_url`.
2. A new entry in `src/knowledge/sources.json`:

   ```json
   "perkins-1997": { "id": "perkins-1997", "type": "article", "authors": ["Perkins G", "..."], "title": "...", "container": "Journal of Structural Biology",
     "year": 1997, "volume": "119", "pages": "260-272", "doi": "10.1006/jsbi.1997.3885", "url": "https://doi.org/10.1006/jsbi.1997.3885", "verified": "2026-11-28" }
   ```

   - The id is lower-case words joined by hyphens, usually `<first author>-<year>`.
   - An article needs a DOI and a `verified` date. A book has `"type": "book"`, no DOI and `verified: null` (and a `note`).
   - Never edit someone else's entry; add yours. On a merge, `sources.json` is the union of keys.
3. Cite by id from parts and steps (`"sources": ["perkins-1997"]`). A place's step text may also use the short cite from `levels/refs.js` (`sourceRefs`).
4. Where a figure has no source, say so in the place text ("drawn without a source for the exact figure"), as the mitochondrion and transport levels do.

## 12. Ontology ids: an OLS exact-label lookup, never from memory

Standard ids (GO, UBERON, CL, ChEBI, PR) come only from the EBI Ontology Lookup Service. URL pattern:

```
https://www.ebi.ac.uk/ols4/api/search?q=<label>&exact=true&ontology=<go|uberon|cl|chebi|pr>
```

For example (URL-encode spaces):

```bash
curl -s 'https://www.ebi.ac.uk/ols4/api/search?q=mitochondrial%20crista&exact=true&ontology=go' | jq '.response.docs[] | {obo_id, label}'
```

- Use the term only if one result has exactly your label. Store it as `["GO:0030061", "mitochondrial crista"]` in the part's `xrefs`.
- No exact term means **no xref**. Say so in the part file's `note` (as `parts/nucleosome.json` does: no exact term for the histone octamer, the tails, the minor groove or the histone marks).
- Save the lookups in `.claude/worktrees/checks/research/ols-<level>.json` (label to `[obo_id, label]` pairs; an empty list for a label with no exact term).

## 13. The SPEC paragraph and the ROADMAP

- **SPEC.md:** add a paragraph for the level after the existing "Level 3x" paragraphs (what is drawn, the frame, the anchor, the shared generator, the tests that tie it to the parent, the stand-ins). Add or change the parent's paragraph if its picture changed. Other branches edit SPEC.md too: on a merge keep both sides' paragraphs.
- **ROADMAP.md:** move the level between "Live", "In progress" and "Next" and update "Last updated". Keep it short.
- **docs:** `npm run docs:places`; update [SCALES.md](SCALES.md) with the new row and [DECISIONS.md](DECISIONS.md) if you decided something new.

## 14. Definition of done

A level is done when all of this is true:

- [ ] The plan is in `plans/` and matches what was built.
- [ ] The package, anchor, runtime, tests and kit generator exist; `runtime.js` imports no generator; no bake code is in a browser chunk.
- [ ] The child is the parent's object (shared generator, same colours, same frame, same cut); the coincidence tests pass; the parent's picture and pins did not change (or the change is intended and reported).
- [ ] The parent step links down with `goTo` and `goToLabel`; the child links back up.
- [ ] Every number is sourced (Crossref-verified) and every standard id came from an OLS exact-label lookup; approximations are said in the text; stand-ins are labelled.
- [ ] Labels are pinned; the browser label checker shows 0 problems at 1440x900 and 1100x820 for the level and its parent.
- [ ] `npm run check:explorer` passes ([CHECKS.md](CHECKS.md)), and `bake:levels` run twice says up to date.
- [ ] You looked at every step screenshot in every layer and look, and at the zoom frames, against [REALISM.md](REALISM.md); what still looks unrealistic is written down honestly.
- [ ] SPEC.md has the paragraph, ROADMAP.md is current, `docs/PLACES.md` and `docs/SCALES.md` are updated.
- [ ] Everything is committed (specific paths, `git -c core.hooksPath=/dev/null commit`), the timestamp diff reverted, the dev server stopped, no headless Chrome left running.
- [ ] After review and merge into `science-integration`, the merged result passes the checks again, then deploys under the standing rule ([WORKFLOW.md](WORKFLOW.md)).

## Report format (for subagents)

A subagent ends with this report and does not merge or deploy:

1. **Commits**: hashes and one-line messages.
2. **Files changed**: paths with a one-line summary each.
3. **What was built**: the level, its steps, its layers, its stand-ins.
4. **Tests**: vitest file and test counts; eslint result.
5. **Sources**: verified and dropped (with the reason), and the paths of the Crossref and OLS records.
6. **Ids**: the standard ids found, and the labels that had no exact term.
7. **Numbers**: triangles, layout time in Node, package bytes (`data.bin` against the 1 MB target), BodyExplorer gzip size.
8. **Checks**: the exact check lines (bake twice, knowledge, build, labels:pins, the label checker lines for each place and size).
9. **Pins that moved**, if any.
10. **Screenshots**: absolute paths of the step and zoom shots.
11. **Verdict**: honest. What looks better, what does not, what still looks unrealistic, what you could not determine, and anything in SPEC.md, the plans and the code that disagrees.
