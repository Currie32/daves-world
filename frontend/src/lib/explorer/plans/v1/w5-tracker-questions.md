# Step w5: "Questions for you" on the tracker

Part of `../PLAN-v1.md` phase 0 (way of working). Owner approved, 8 December 2026. One small subagent turn. Changes only the tracker page; no explorer code.

## Why
Open decisions waiting on the owner live today in handoff files and plans, where the owner doesn't see them. An example is "should the bounds rule be reworded to 'nothing unbuilt is visible from inside the limits'?". They should sit on the page the owner already reads, with a way to answer there.

## Goal
1. **Data:** a new `questions` list in `tracker.json`. Each entry has:
   - `id`;
   - `asked` (a date);
   - `question` (one or two plain sentences);
   - optional `context` (a short paragraph, and optional `plan` / `item` links to a plan path or queue item id);
   - optional `options` (a list of short choices).
   When a question is settled, the main session removes it from `tracker.json` and records the decision in the right plan or `docs/DECISIONS.md`.
2. **Page** (`tracker/index.html`): a "Questions for you" section above "In progress".
   - It shows only when there are open questions, with a count in the header strip.
   - Each question shows its text, its context, and links that open the plan or scroll to the queue item.
   - If it has options, they show as buttons; there is always a free-text answer box.
3. **Answers are saved** in the page's existing shared store (the same `db` the order and notes use), as `answers/<question id>`, holding `{ choice, text, updatedAt }`.
   - A saved answer shows under its question, with an "Edit" link.
   - Writing follows the same rules as notes: only someone with write access can answer, and read-only viewers see a hint.
4. **`scripts/tracker-sync.mjs` checks:**
   - question ids are unique;
   - each `plan` link exists;
   - each `item` is a queue id.
   It also prints how many questions are open.
5. **Reading answers:** document in `docs/WORKFLOW.md` (Tracker) that the main session reads `answers` with the order and notes before choosing work. Answered questions are then settled and removed in the next tracker commit.
6. **Seed it with the one open question:** the bounds rule wording, from `engine/detail.test.js` and the 8 December handoff.
   - Context: 14 of 16 places are known exceptions, because the camera side extends beyond the cut.
   - Options: "Reword it", "Keep it and fix the places", "Talk it over".

## Files it may touch
- `tracker/index.html`, `tracker.json`, `scripts/tracker-sync.mjs`, `scripts/tracker-lib.mjs` and its test, `docs/WORKFLOW.md`.
- Not explorer code.

## Acceptance
- `tracker-lib.test.js` covers the new checks: duplicate id, broken plan link, unknown item, and no questions at all.
- `npm run tracker:sync` passes.
- Check the page in the main session's preview after publishing (the main session publishes, not the agent):
  - the question shows, and an answer saves and shows after a reload;
  - with zero questions, the section is hidden.
- The page works in light and dark mode and at phone width, like the rest of the page.

## Numbers checked (8 December 2026)
- `tracker.json` keys today: `areas`, `pipeline`, `now`, `queue`, `done`, `docs`.
- The page already uses the `db` collections `meta/order`, `ideas` and `notes` (declared capabilities `db` and `user`), so no new capability is needed.

## Rules
- The brief rules in `../../docs/WORKFLOW.md`.
- Don't publish the artifact: the main session does that, after reading the live version.
