// Lets a test write down the numbers it measured, so the site can show them next to the claim.
// Only active when KNOWLEDGE_RESULTS_FILE is set (by scripts/knowledge-results.mjs); otherwise a no-op.
// `id` is the id of the model's validation entry (src/knowledge/models/<model>.json).
// The numbers always come from the values the test itself computes, never typed in.
/* global process */
import { appendFileSync } from 'node:fs';

export function record(id, measured) {
  const file = process.env.KNOWLEDGE_RESULTS_FILE;
  if (!file) return;
  appendFileSync(file, JSON.stringify({ id, measured }) + '\n');
}
