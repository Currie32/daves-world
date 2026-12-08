# Step 1b: copies with natural variation (templates)

Part of `../PLAN-complete-detail.md` (section 4, S4). One subagent turn, about an hour.

## Goal
A shared kit for drawing many copies of one molecule or complex (a "template"). Every copy is real, posed in place, and differs slightly in the ways the real thing varies. No level uses it yet; step 2a uses it first, for nucleosome neighbours.

## Files it may touch
- `kit/template.js` (new)
- `kit/template.test.js` (new)
- `docs/DECISIONS.md` (one short entry)

## What to build
- `makeTemplate({ id, parts })`: `parts` are atoms, beads or meshes in the template's own frame, from an existing generator (e.g. `kit/nucleosome.js`).
- `copyPose(pose12, seed)` and `variation(templateId, instanceId)` return deterministic per-copy values:
  - a tail-shape seed;
  - which marked residue carries a mark;
  - the breathing phase;
  - a small rigid wobble (bounded);
  - a crowding shade, from the 8 nearest copies.
- `buildInstances(template, copies)` produces typed arrays ready for instancing (and for the step 1a impostors): positions, colours, shade.
- Variation is a pure function of `(templateId, instanceId)`, so a copy looks the same on every visit and in the label and pin rigs.

## Acceptance
- Tests:
  - the same id gives the same output twice;
  - two neighbouring copies differ in tail seed and shade;
  - across 1,000 copies, the tail arrays have many distinct hashes;
  - the wobble stays inside its bound;
  - poses round-trip (a part placed by its pose equals the template part transformed).
- eslint is clean and vitest passes.

## Rules
The standing rules in `../../docs/WORKFLOW.md`, and the hard rules in `../../docs/ADDING-A-LEVEL.md`.
