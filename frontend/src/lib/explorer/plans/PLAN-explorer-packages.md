# Plan: Body Explorer level packages (pilot on the hippocampus)

Worktree: `.claude/worktrees/pilot` (branch `explorer-packages`, from `science-integration` at dee4325).
`frontend/node_modules` is a symlink to the integ worktree's; `frontend/.env.local` a symlink to the main checkout's.
All paths below are relative to `pilot/frontend/` unless they start with `/`.

Read first: `src/lib/explorer/SPEC.md`, `src/knowledge/KNOWLEDGE.md`, `src/lib/explorer/places/hippocampus.js`,
`src/lib/explorer/engine.js` (getInstance, prune, enter, startIn, startOut, warmUp, nextInQueue, goTo, checkTriggers, snapshot),
`src/lib/explorer/registry.js`, `src/knowledge/check.js`, `src/knowledge/buildPartsIndex.js`, `src/lib/explorer/xrefs.js`.

## Goal

The hippocampus level stops generating geometry in the browser. A build step (the "bake") runs the existing generator code
once in Node and writes a **level package** (compressed buffers + a manifest) as static files with content-hashed names.
A small generic loader fetches a package on demand, decodes it in a Web Worker and hands the buffers to a small
per-level runtime module that builds the three.js objects and keeps the animation (`update`, `setLook`).
All other nine levels keep the current code path unchanged; both paths coexist.

The hippocampus must look and behave **identically** (same parts, labels, steps, looks, picking, animation).

## Measured facts (use these; do not re-derive)

- Hippocampus build in Node: 1.77 s. 40 geometries, 236,573 vertices, 159,535 triangles, 28,043 instances.
- Geometry raw 6.6 MB. Lossless deflate 2.8 MB; lossless meshopt+deflate 3.4 MB (worse);
  **quantised meshopt + deflate 1.06 MB** (positions exponential filter 16 bits, normals octahedral 12 bits, colours 12 bits).
- Two painted face textures 1100x962 RGBA: raw 4.1 MB each; "Sub" row filter + deflate about 0.9 MB each (lossless).
- Five cell sprites 64x64 RGBA: about 7 KB each.
- `meshoptimizer@1.1.1` (MIT) is already in node_modules (transitive). The decoder that ships with three
  (`three/examples/jsm/libs/meshopt_decoder.module.js`, MIT) supports the OCTAHEDRAL, EXPONENTIAL and COLOR filters.
- Browsers and Node 18+ have `DecompressionStream('deflate-raw')`; Node has `zlib.deflateRawSync`.
- Firebase Hosting rewrites every unknown path to `/index.html` (status 200, HTML). The loader must check a magic
  header / JSON parse and fail with a clear message, never decode HTML as geometry.
- Workbox precaches only `**/*.{js,css,html,svg,png,woff2}`: package files must NOT use those extensions (use `.json`, `.bin`).
- Do **not** edit `vite.config.js`, `src/App.jsx`, `CLAUDE.md` or `src/data/projects.json` (another session has uncommitted
  edits to them in the main checkout; a change here would block the fast-forward there).

## Design

### Files

```
src/lib/explorer/levels/
  format.js             pure, no three: encode/decode of the binary package (shared by the bake, the worker, Node tests)
  bake.js               Node only: bakeLevel(id) -> { manifest, data (Uint8Array), hash }, input hashing, writing, levels.json
  loader.js             browser + Node: loadLevel(id), isReady(id), releaseLevel(id); uses the worker in browsers
  decodeWorker.js       Web Worker: fetch data.bin, inflate, meshopt-decode, transfer the ArrayBuffers back
  node.js               Node/vitest only: loadLevelsForNode() reads packages from public/ (bakes in memory if missing)
  index.js              imports levels.json and registers every packaged level in the registry (place descriptors)
  levels.json           GENERATED, committed: the index (see below)
  hippocampus/
    bake.js             Node only: runs the generators, returns the scene as buffers + the place descriptor + part bindings
    runtime.js          browser: build(ctx, pkg, place) -> { root, parts, update, setLook, look, info } (same API as today)
src/knowledge/parts/hippocampus.json   graph nodes for the hippocampus parts (moved out of places/hippocampus.js)
scripts/bake-levels.mjs                 `npm run bake:levels` (vite-node), incremental
public/explorer/levels/<id>.<hash10>/{manifest.json,data.bin}   GENERATED, gitignored
```

`places/hippocampus.js` is deleted at the end (its content moves to `levels/hippocampus/bake.js`, `runtime.js` and the
parts graph file). `places/index.js` imports `../levels/index.js` in its place (same position, so registry order is kept).
`kit/hippoSection.js` and `kit/hippoOrgan.js` stay, imported only by `levels/hippocampus/bake.js` and tests, so they
leave the browser bundle. Check with the build that no browser chunk contains `paintSection` or `buildOrgan`.

### Package format (`format.js`)

`manifest.json` (UTF-8 JSON, keys in a fixed order so the bytes are reproducible):
```
{ format: 1, id, hash,                       // hash: first 10 hex of sha256(manifest without hash + data.bin)
  data: { file: 'data.bin', bytes, sha256 }, // bytes as stored (compressed)
  buffers: [ { name, codec, type, count, itemSize, offset, length, filter?, bits?, width?, height? } ],
  meshes:  [ { name, attributes: { position: bufName, normal?, color?, uv? }, index?: bufName, userData? } ],
  textures:[ { name, buffer, width, height } ],          // RGBA8
  arrays:  { name: bufName },                            // plain typed arrays (instances, fibre samples)
  parts:   [ { id, name, body, text, sources: [{ id, cite, note }], xrefs: [[id,label]], status, objects: [objectName], noFade? } ],
  extra:   { ... small level-specific JSON the runtime needs (colours, z offsets, texture extents, fibre lists) } }
```
`data.bin` = `deflateRaw(level 9)` of the concatenated encoded buffers (each starting at a 4-byte aligned offset;
`offset`/`length` refer to the inflated stream). Codecs:
- `attr-exp`   Float32 attribute, meshopt EXPONENTIAL filter, mode `'Separate'` (per-component exponent, so tiny z offsets
               such as 0.0006 keep their relative precision), `bits: 16`, then meshopt vertex codec. Positions, uvs,
               instance and sample arrays.
- `attr-oct`   Float32 normals (itemSize 3), padded to 4 components, OCTAHEDRAL filter, 12 bits (stride 8, int16), vertex codec.
- `attr-color` Float32 colours (itemSize 3 or 4), padded to 4, COLOR filter, 12 bits (stride 8), vertex codec.
- `index`      Uint16/Uint32 triangle list, meshopt index codec (lossless). `type` records the original type.
- `image`      RGBA8 pixels with the PNG "Sub" filter per row (byte minus the same channel one pixel to the left), lossless.
- `raw`        bytes as they are (fallback).
Decoding returns each buffer **in its original layout and type** (Float32 itemSize 3 for normals and colours,
Uint16/Uint32 indices, Uint8 RGBA images), so the runtime builds exactly the same three.js attributes as today.
Pass an explicit meshopt vertex codec version that three's decoder reads (try the default; if three's decoder rejects it, use
`encodeVertexBufferLevel(src, n, stride, 2, 0)`); the round-trip test decides.

Exports (all pure, async where decoding needs DecompressionStream / the meshopt wasm):
`encodePackage({ id, meshes, textures, arrays, parts, extra })` -> `{ manifest, data }` (Node: uses `meshoptimizer/encoder`,
`node:zlib`, `node:crypto` — keep these imports in bake.js or behind a Node-only module so the browser bundle never sees them;
simplest: put the encoder half in `bake.js` and only the decoder half in `format.js`),
`decodeData(manifest, compressedBytes)` -> `{ [bufferName]: TypedArray }`, `checkMagic`/validation helpers.

### Index (`levels/levels.json`, generated, committed)

```
{ format: 1, levels: { hippocampus: { dir: 'hippocampus.<hash10>', hash, inputHash, bytes: { manifest, data },
                                      place: { ...the place descriptor... } } } }
```
The **place descriptor** is everything the registry and the engine need synchronously, without the package:
`id, name, body, parent, text, what, legend, looksSteps, looks, labels, regions, span, camera, anchor, fitWidth,
timeline` (steps with their labels, focusOn spots, highlight, text; with `attachKnowledge` already applied: prev, next,
models, status, sourceIds) and `points: { ca1Anchor: [x, y, z] }` (named points other levels need; `neurons.js` takes its
anchor from `points.ca1Anchor` via a helper exported by `levels/index.js` instead of importing `places/hippocampus.js`).
Step `sources` become `[{ id, cite, note }]` built from the step file's source ids and `sources.json`
(cite = short citation, e.g. "Amaral & Witter 1989"; note = title). Make `resolveCite(c)` in `src/knowledge/index.js`
return `c.id` when the object carries one, so `Sources.jsx` renders the registry entry as before.

`levels/index.js` registers each level as `register({ ...place, pkg: { dir, hash } })` with no `build`.
`registry.validate()` accepts a place with `pkg` instead of `build`.

### Input hash and incremental bake (`bake.js`, `scripts/bake-levels.mjs`)

`inputHash(id)` = sha256 over, in a fixed order: the level's `bake.js` and every local file it imports, transitively
(follow relative `import ... from './x.js'` and `import './x.js'` specifiers with a regex; include JSON imports),
`levels/format.js`, `levels/bake.js`, `src/knowledge/sources.json`, `src/knowledge/steps/<id>.json` (if any),
`src/knowledge/parts/<id>.json`, and the versions of `three` and `meshoptimizer` from their package.json files.
`npm run bake:levels` bakes a level only when its input hash differs from levels.json or its directory is missing in
`public/explorer/levels/`; it writes the package, removes older directories of that level, and rewrites levels.json
(stable key order, 1-space indent, trailing newline). `--force` rebakes all. Print per level: skipped / baked, time, bytes.
Hook it in `package.json`: `"bake:levels": "vite-node scripts/bake-levels.mjs"`, and run it before `dev`, `build` and
`test` (`predev`, extend the existing `prebuild`, `pretest`). Add `meshoptimizer` as an exact devDependency (`1.1.1`)
with `npm install --save-dev --save-exact --package-lock-only meshoptimizer@1.1.1` (do not touch node_modules: it is shared).
Add `frontend/public/explorer/levels/` to `.gitignore`.

Add to `firebase.json` hosting headers: `/explorer/levels/**` -> `Cache-Control: public, max-age=31536000, immutable`
(directories are content-hashed).

### The hippocampus bake (`levels/hippocampus/bake.js`)

Move from `places/hippocampus.js` everything that generates: the organ and fimbria (`buildOrgan`, `buildFimbria`),
`paintSection` (both looks, `PAINT_W` 1100), `cellSprite` x5, `makeCells`, the overlay polygons (`varBand`, `fissurePolygon`,
`ellipsePoly`, `shapeGeo`), the fibre tubes (`pathways`, `smoothPoints`, `tubeGeometry`, `mergeGeos`, the `hippo-fibres`
rng) and their sample points, the slice ring tube, and the timeline (labels use `at()`/`sec()`... computed here, so the
descriptor holds plain numbers). Use the same seeds and the same call order, so the output is the same as today.
It returns `{ place, meshes, textures, arrays, parts, extra }`, where:
- meshes are named: `organ:<seg>:<arc>` (userData `{ seg, arc }`, one per piece, in `Object.values(organ.pieces)` order),
  `fimbria:ant`, `fimbria:post`, `face:nat`, `face:nis`, `oval:nat`, `oval:nis`, `sheen`, `over:<key>` (the 14 overlays),
  `fibre:<pathwayId>`, `ring`;
- textures: `face:natural`, `face:nissl`, `sprite:<kind>` (pyr, gran, big, glia, cort);
- arrays: `cells:<kind>` as Float32 `[x, y, s, rot, shade]` per cell; `fibreSamples:<id>` as Float32 xyz of every sample
  point of every fibre, with the per-fibre point counts in `extra`;
- extra: z offsets, texture extents (`ext`), `CELL_TONE`, pathway ids/colours and pulse order, anything else the runtime needs;
- parts: the bindings `{ id, objects: [names], noFade? }` in today's order (umbrella parts before specific ones, so a click
  picks the more specific one). Object names refer to meshes above, or to runtime objects: `cells:pyr`, `cells:gran`,
  `cells:cort` (the instanced cell meshes). The part's name, text, body, sources and xrefs are **not** here: the bake joins
  them from the graph file `src/knowledge/parts/hippocampus.json` (and fails if a binding has no node or a node has no binding).

### Graph: `src/knowledge/parts/hippocampus.json`

```
{ "place": "hippocampus", "note": "...", "parts": [ { "id": "head", "name": "Head (pes hippocampi)", "body": "hippocampus",
  "text": "...", "sources": ["amaral-witter-1989", "duvernoy-2005"], "xrefs": [], "status": "draft" }, ... ] }
```
Copy names and texts verbatim from `places/hippocampus.js`. Source ids: map the place file's constants to the registry ids
(they already exist in `sources.json`; look them up with `resolveCite`, never invent one): AW amaral-witter-1989,
DUVERNOY duvernoy-2005, DING ding-van-hoesen-2015, WITTER witter-2007, CLAIBORNE claiborne-1986, ISHIZUKA ishizuka-1990,
BRAAK braak-braak-1991, HYMAN hyman-1984, SCOVILLE scoville-milner-1957, WEST west-1994, KADAR kadar-2009 (verify each).
xrefs: move the `hippocampus/<part>` entries from `XREFS` in `xrefs.js` into this file (ids and labels verbatim; they were
looked up in the EBI OLS). `xrefsFor(placeId, partId)` must then also read the parts files
(`import.meta.glob('../../knowledge/parts/*.json', { eager: true })`), so every caller keeps working; the `XREFS` export
used by tests should include the merged entries (or the tests change to use a merged view).
Status `draft` (same as the steps).

Checker (`src/knowledge/check.js`, data gets `partFiles` and `packages` = manifests of the packaged levels):
- every part in a package has a node in `parts/<place>.json`, and every node there is used by the package;
- every part node's sources exist in the registry; xref ids well formed;
- the part file's place exists.
Add a "checker catches it" test for each new rule (as the existing ones do).
`export-graph.mjs` and `buildPartsIndex.js` must keep producing the same graph (parts-index.json, public/data/*) —
for packaged levels the part list comes from the manifest/graph instead of `build()`; regenerate with `npm run knowledge`
and expect no diff in `parts-index.json` (the part ids, names, bodies and xrefs are the same).

### Runtime (`levels/hippocampus/runtime.js`)

`export function build(ctx, pkg, place)`: the rest of today's `build()`: materials (`phys`, `glow`, the face
MeshBasicMaterials, sheen), meshes from `pkg.geometry(name)` (one BufferGeometry per mesh name; `organ:*` and `fimbria:*`
meshes get their own material clone, as `buildOrgan` does), DataTextures from `pkg.texture(name)` with today's settings
(colorSpace sRGB, filters, mipmaps, anisotropy 4 for the faces), InstSets for the cells (same InstSet calls, same
`raycast = () => {}`), `toneCells`, beads (keep the small `SphereGeometry(0.03, 8, 6)` and `PlaneGeometry(1, 1)` quad:
three primitives are fine), `setFade`, `setLook`, `applyStain`, `update` (unchanged), `place.animated` instead of `PLACE.animated`,
`window.__hippocampus` dev hook. Parts come from `pkg.manifest.parts` (name/text/body/sources/noFade from the manifest,
objects resolved by name). `info` may expose the manifest; tests that used `info.organ` move to the generator tests.
It must not import anything from `kit/hippoSection.js`, `kit/hippoOrgan.js`, `kit/tube.js` or `rng.js`.

The `pkg` object handed to the runtime: `{ manifest, buffers, geometry(name), texture(name), array(name) }`,
created by the loader from the decoded buffers. Build geometries on the **shared** typed arrays (no copies);
the runtime must not mutate them (they are reused if the level is built again).

### Loader and worker (`levels/loader.js`, `levels/decodeWorker.js`)

`loadLevel(id)` (deduplicated, returns a Promise):
1. `fetch(BASE + 'explorer/levels/' + dir + '/manifest.json')` (BASE = `import.meta.env.BASE_URL`), parse, check `format`,
   `id` and `hash` against levels.json (stale cache / HTML fallback -> clear Error).
2. In a browser: post `{ url of data.bin, manifest.buffers }` to a module worker
   (`new Worker(new URL('./decodeWorker.js', import.meta.url), { type: 'module' })`, one shared worker), which fetches,
   inflates (`DecompressionStream('deflate-raw')`), decodes (three's MeshoptDecoder, await `.ready`), and posts back
   `{ buffers }` with every ArrayBuffer in the transfer list. Without `Worker` (Node), decode in-process with the same
   `decodeData`.
3. Dynamic-import the runtime module through `import.meta.glob('./*/runtime.js')` (lazy, one chunk per level).
4. Set `place.build = ctx => runtime.build(ctx, pkg, place)`; resolve.
`isReady(id)`: the place has a `build` function (code levels always do). `releaseLevel(id)`: forget the decoded data and
unset `build` for a packaged level (the engine calls it from `prune()` for packaged levels it drops).
Expose `window.__levels = { loaded: [...ids], timings }` in dev for the checks (time to fetch, decode and build).

### Engine (`engine.js`) — keep the diff small

- `ready(id)`; a `loading` id in the state snapshot (`loading: id | null`).
- `startIn(childId)` / `startOut()` / `goTo(id, { instant })` / the initial `enter`: when the target is not ready, start
  `loadLevel(target)`, remember what was asked (queue the id at the front, or the instant goTo), emit, and continue when it
  resolves (`nextInQueue()` / `goTo(...)` again). `checkTriggers` does nothing while a level is loading.
  On load failure: clear `loading`, clear the queue, `console.error`, emit (stay where we are).
- **Prefetch**: after `enter(id)` (and after the page start), when idle (`requestIdleCallback`, fallback `setTimeout(…, 300)`):
  for the parent and each child that is a packaged level and not ready: `loadLevel`, then (idle again, and only if it is
  still a neighbour and no transition runs) `getInstance(n, 'h')`, `warmUp(inst)` and upload its textures
  (`renderer.initTexture(tex)` for every material map in the scene), so a later zoom is only the animation.
- `prune()`: after disposing an instance of a packaged level that is not kept, `releaseLevel(id)`.
- `BodyExplorer.jsx`: before `createEngine`, `await loadLevel(start)` when the start place is a packaged level that is not
  ready (show the existing loading state meanwhile); keep the retry logic. Show a small "Loading <name>…" text in the page
  while `st.loading` is set (plain, small, site styling).

### Tests (vitest; `npm test` must pass; there are 285 today)

- `levels/format.test.js`: round trip of each codec on small synthetic buffers (exact for `index`, `image`, `raw`;
  within tolerance for the quantised ones: relative error < 2^-15 per component for `attr-exp`, angle < 0.05 degrees for
  normals, < 1/2000 for colours); the magic/HTML check rejects `<!doctype html>`.
- `levels/bake.test.js`: baking the hippocampus twice gives identical bytes and hash (reproducible); the hash and input
  hash in the committed levels.json match a fresh bake ("run npm run bake:levels" otherwise); the input hash changes when a
  generator file's text changes (pass the file text map in, do not edit real files); every decoded geometry matches the
  generator's own output within the tolerances above (vertex counts, index arrays exact).
- graph joins: every manifest part has its graph node's name, text, body, sources and xrefs; bake fails on a missing or
  unused node (unit test on the join function with a small fake).
- loader: `loadLevel` in Node (no Worker) builds the hippocampus through the runtime; `releaseLevel` unsets `build`;
  a manifest whose hash does not match levels.json is rejected.
- Port `hippocampus.test.js`: generator tests keep importing the kit; tests that built the place now
  `await loadLevelsForNode()` first and use `registry.get('hippocampus').build(...)`; `info.organ` checks call the generators
  directly. Same for `places.test.js`, `xrefs.test.js`, `knowledge.test.js` and `buildPartsIndex.js` (top-level
  `await loadLevelsForNode()` where they build every place).

### SPEC note

Add a section "Level packages" to `src/lib/explorer/SPEC.md`: format, bake, input hash, viewer loading and prefetch, the
graph join, and a numbered "how to migrate a level" recipe (so the other nine follow mechanically). Plain, short sentences.

## Rules (non-negotiable)

- Geometry is generated by our own code only (MIT); baking runs the same code ahead. Same seed, same output; the bake
  must be byte-reproducible.
- Life size; no visual change at all. Labels, steps and text unchanged.
- Never invent sources or xrefs: move existing ones verbatim.
- No work in the session scratchpad. Commit in the pilot worktree after each phase passes its checks:
  `git -c core.hooksPath=/dev/null commit -m "…"` ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_011jQkJVQJKiCgQsdQsswx5o`.
  Stage only files you created or changed for this work (`git add <paths>`), never `git add -A`.
- `npm run lint` must be clean for files you touch (React compiler lint rules apply to .jsx: no setState directly in an
  effect body without the existing eslint-disable pattern, no refs read during render).
- Never use the real GPU in headless scripts. Do not deploy. Do not touch the main checkout or the integ worktree.
