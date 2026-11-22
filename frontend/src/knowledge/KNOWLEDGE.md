# Knowledge graph: format

Everything the site shows is a **node** in one graph, joined by typed **links**:
- the 3D explorer;
- the disease maps;
- the body pages;
- the "Behind this step" panels.

Each page is a view of one node, together with its neighbours. The graph is plain data, so anyone can reuse it from any language. Code reads it; it is never hand-copied into code.

The format is JSON files in `src/knowledge/`. Each file holds one kind of node, and a checker validates everything (see below).

## Node kinds

| kind | file | what it is | key fields |
|---|---|---|---|
| `source` | `sources.json` | a citable work | `id`, `type` (article, book, dataset), `authors`, `title`, `container`, `year`, `volume`, `pages`, `doi`, `url`, `verified` (date checked against Crossref or the publisher), `note` |
| `model` | `models/<id>.json` | a quantitative model | `id`, `name`, `summary`, `equations` (LaTeX strings with `where` symbol definitions), `parameters`, `validation`, `code` (path to the implementation), `sources`, `status`, `limits` (plain list of what it does not capture) |
| `step` | `steps/<placeId>.json` | one step of a process shown in a place | `id` (`<placeId>/<stepId>`), `title`, `prev`, `next` (step ids, may be in another place), `models`, `sources`, `status` |
| `place` | (for now the explorer place files) | a zoomable 3D place | `id`, `parent`, `name`, `xrefs` |
| `part` | `parts/<placeId>.json` for packaged levels (the hippocampus); for now `lib/explorer/xrefs.js` and the place files for the rest | a body part or molecule | `id`, `name`, `xrefs` |

### Field details

- **`parameters`:** each entry is `{ symbol, name, value, unit, source, note }`. `source` is a source id; `note` is optional.
- **`validation`:** each entry is `{ id, claim, target, tolerance, result, test, source }`.
  - `test` is the vitest test name that checks it.
  - `result` is filled from the test run, never typed in by hand.

Disease events and atlas body pages join later, when the atlas moves into the app (`disease-event`, `body-page`).

## Link kinds

- **`next` / `prev`:** process order, also across levels. For example, `actionPotential/travel` → `synapse/ca-in`.
- **`part-of`, `located-in`:** anatomy.
- **`modelled-by`:** step or place → model.
- **`cites`:** anything → source.
- **`causes`, `brake`, `weakens`, `uncertain`:** disease-map arrows, later.
- **`described-by`:** part or place → atlas body page.
- **`involves`:** disease event → body page.
- **`xref`:** a standard id (UBERON, CL, GO, ChEBI, MONDO, PR), always looked up in the EBI OLS, never from memory.

## Status

Every node that makes claims carries a `status`:
- **`draft`:** written, not yet sourced.
- **`sourced`:** every claim has a source.
- **`reviewed`:** checked by a person against those sources.

The site shows the status.

## Rules

- **Stable ids.** Ids are stable and lower-case, and never reused.
- **Sources from the registry.** Everything cites by source id. A source is added only after its details are checked (Crossref for articles) and `verified` is set.
- **Validation results come from tests.** A model's validation `result` values come from the test suite; a script writes them. Tolerances are fixed before results, as in the physiology engine's rules.
- **The checker must pass.** `npm test` includes `knowledge.test.js`, which fails on:
  - a dangling id;
  - a missing source;
  - a parameter without a unit or source;
  - a `next` without a matching `prev`;
  - a step with no place.

## Sharing and querying

The JSON files are the single source of truth. Every build generates these from them:
- **`graph.json`** (nodes and edges): for networkx, igraph or Cytoscape;
- **`nodes.csv` / `edges.csv`**: for spreadsheets and pandas;
- **later, a SQLite database**: for SQL;
- **later, JSON-LD/RDF** using the standard ids: for linked-data tools and SPARQL.

The exports are published at stable, versioned addresses on the Science site, and releases are archived on Zenodo with a DOI.

Planned for later:
- a small Python package to load and query the graph;
- on-site search;
- a path finder (e.g. salt intake → stroke, with the evidence for every link);
- filters, e.g. "reviewed only".

The first slice (action potential) ships `graph.json` and the CSVs.

## Scope and governance (agreed 2026-11-11)

- **Scope: eventually all of science.** The body and its diseases come first, but the format is not body-specific. Node and link kinds are general (things, processes, models, sources), and anatomy is one domain among many. Later domains (chemistry, physics, genetics, ecology...) reuse the same kinds with their own standard vocabularies (e.g. ChEBI for chemistry, the Gene Ontology for processes). Ids are namespaced by domain where that helps, e.g. `bio:synapse`, `chem:glutamate`; places can have parents in any domain.
- **Review:** for now, `reviewed` means checked against its sources by the owner or by Claude. Who may review is decided properly when the project is public.
- **Disagreement:** a node can hold competing claims side by side, each with its own sources and status. One claim is never chosen silently.
- **Contributions:** through GitHub pull requests until there is demand for a web form.
- **Stability:** once a release has a DOI, its ids never change meaning; anything renamed keeps a redirect.
- **Privacy:** browsing and querying happen in the browser, with no accounts or tracking. "Report a problem" notes are private for now; public discussion comes later.

## Part cards (requested 2026-11-11)

Clicking a part opens a card that links into the graph:
- **Learn more:** opens its full page. That is the atlas body page for now; it becomes a page in the merged app later.
- **See it in 3D:** the place where it is the subject (e.g. AMPA receptors → the AMPA receptor place). Also "Appears in", listing the other places that contain it, matched by body id or standard id.
- **Diseases:** the atlas disease events that involve it, from an index generated from the atlas data (`atlas-index.json`, built by a script, never typed by hand).
- **Part of / contains:** from the place hierarchy and `part-of` links.
- **Standard ids:** shown small, linking to the ontology pages.
