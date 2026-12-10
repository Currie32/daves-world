// Pure parts of tracker-sync.mjs (no file or git access), so they can be tested.

// metres per scene unit -> "10 nm", "1 µm", "1.2 mm" (same wording as docs/PLACES.md)
export function unitText(m) {
  const steps = [[1e-2, 'cm'], [1e-3, 'mm'], [1e-6, 'µm'], [1e-9, 'nm'], [1e-10, 'Å']];
  for (const [f, name] of steps) {
    const v = m / f;
    if (v >= 0.99 && (v < 1000 || name === 'cm')) return `${Number(v.toPrecision(3))} ${name}`;
  }
  return `${m} m`;
}

// Output of: git log --first-parent -m --name-only --format=%x01%H%x09%P -- <explorer dir>   (newest first)
// -> [{ hash, merge, files }]
export function parseGitLog(text) {
  return text.split('\x01').filter(b => b.trim()).map(block => {
    const [head, ...rest] = block.split('\n');
    const [hash, parents = ''] = head.split('\t');
    return { hash, merge: parents.trim().split(/\s+/).filter(Boolean).length > 1, files: rest.map(l => l.trim()).filter(Boolean) };
  });
}

// Merge commits (newest first in `commits`) that touched the explorer code but come after the newest commit that changed tracker.json.
// `explorerDir` and `trackerDir` are repo-relative prefixes; changes under trackerDir (the page itself) do not count as explorer work.
export function staleMerges(commits, explorerDir, trackerJson, trackerDir) {
  const out = [];
  for (const c of commits) {
    if (c.files.includes(trackerJson)) break;
    if (c.merge && c.files.some(f => f.startsWith(explorerDir) && !f.startsWith(trackerDir))) out.push(c.hash);
  }
  return out;
}

// First "# heading" of a markdown file, else the file name.
export function firstHeading(md, fallback) {
  const m = md.match(/^#{1,6}\s+(.+?)\s*#*\s*$/m);
  return m ? m[1].trim() : fallback;
}

// files: { 'plans/PLAN-x.md': '<markdown>' } for every file present. listed: tracker.json docs ([{path,title?,blurb?}]) in the owner's order.
// Listed entries come first (in order); files not listed follow, ROADMAP.md first, then docs/ and plans/ alphabetically.
// Top-level plans/*.md must be listed; step plans (plans/<topic>/<step>.md, any depth) need no entry: they are added right after
// their big plan (plans/PLAN-<topic>.md, or the entry whose file name contains the topic), else at the end of the plans, titled from their first heading.
// Returns { docs, problems }.
export function isStepPlan(path) { return /^plans\/.+\/.+\.md$/.test(path); }

export function buildDocs(files, listed = []) {
  const problems = [];
  const docs = [];
  const seen = new Set();
  for (const d of listed) {
    if (!(d.path in files)) { problems.push(`tracker.json lists ${d.path}, but that file does not exist`); continue; }
    seen.add(d.path);
    docs.push({ path: d.path, title: d.title || firstHeading(files[d.path], d.path), blurb: d.blurb || '' });
  }
  const steps = [];
  for (const path of Object.keys(files).sort()) {
    if (seen.has(path)) continue;
    if (isStepPlan(path)) { steps.push({ path, title: firstHeading(files[path], path), blurb: '' }); continue; }
    if (path.startsWith('plans/')) { problems.push(`${path} has no entry in tracker.json "docs" (add a title and a one-line blurb)`); continue; }
    docs.push({ path, title: firstHeading(files[path], path), blurb: '' });
  }
  for (const s of steps) {
    const topic = s.path.split('/')[1];
    let at = -1;
    docs.forEach((d, i) => { if (d.path.startsWith('plans/') && !isStepPlan(d.path) && d.path.includes(topic) || (isStepPlan(d.path) && d.path.split('/')[1] === topic)) at = i; });
    if (at < 0) docs.forEach((d, i) => { if (d.path.startsWith('plans/')) at = i; });
    docs.splice(at < 0 ? docs.length : at + 1, 0, s);
  }
  return { docs, problems };
}

// Every plan linked from now/queue must exist.
export function missingPlans(items, files) {
  return items.filter(i => i.plan && !(i.plan in files)).map(i => `"${i.title}" links ${i.plan}, which does not exist`);
}

// Every in-progress item's `step` must be a pipeline id.
export function badSteps(items, pipeline) {
  const ids = new Set((pipeline || []).map(p => p.id));
  return items.filter(i => !ids.has(i.step)).map(i => `"${i.title}" has step "${i.step}", which is not in tracker.json "pipeline"`);
}

// Queue structure: every `parent` must be the id of another queue item, and a parent may not itself have a parent (one level only).
export function badParents(queue) {
  const byId = new Map((queue || []).map(q => [q.id, q]));
  const out = [];
  for (const q of queue || []) {
    if (!q.parent) continue;
    const p = byId.get(q.parent);
    if (!p) out.push(`"${q.title}" has parent "${q.parent}", which is not a queue item`);
    else if (p.parent) out.push(`"${q.title}" has parent "${q.parent}", which itself has a parent (only one level is supported)`);
  }
  return out;
}

// Open questions for the owner (tracker.json "questions"): ids must be unique, a `plan` link must be an existing file,
// an `item` must be a queue id, and each needs a question text.
export function badQuestions(questions, files, queue) {
  const qids = new Set((queue || []).map(q => q.id));
  const seen = new Set();
  const out = [];
  for (const q of questions || []) {
    if (!q.id) { out.push('a question has no id'); continue; }
    if (seen.has(q.id)) out.push(`question id "${q.id}" is used twice`);
    seen.add(q.id);
    if (!q.question) out.push(`question "${q.id}" has no question text`);
    if (q.plan && !(q.plan in files)) out.push(`question "${q.id}" links ${q.plan}, which does not exist`);
    if (q.item && !qids.has(q.item)) out.push(`question "${q.id}" links queue item "${q.item}", which is not a queue id`);
  }
  return out;
}

// ---- tracker:step ----
// Moves one item through tracker.json. `status` is a pipeline id (the item goes to / stays in "now" at that step) or "done"
// (it goes from "now" to the top of "done" with `line`). Returns { data, message } (data is a changed copy) or throws Error.
// today: a Date. A queue item moved to "now" keeps its id, title, plan and summary; its queue entry is removed.
export function dayText(today) { return `${today.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][today.getMonth()]}`; }
export function stepItem(input, id, status, line, today = new Date()) {
  const data = JSON.parse(JSON.stringify(input));
  data.now = data.now || []; data.queue = data.queue || []; data.done = data.done || [];
  const ids = (data.pipeline || []).map(p => p.id);
  if (!id) throw new Error('give the item id');
  if (status !== 'done' && !ids.includes(status)) throw new Error(`status "${status}" is not "done" or a pipeline id (${ids.join(', ')})`);
  const day = dayText(today), updated = `${day} ${today.getFullYear()}`;
  const ni = data.now.findIndex(i => i.id === id), qi = data.queue.findIndex(i => i.id === id);
  if (status === 'done') {
    if (ni < 0) throw new Error(`"${id}" is not in "now" (only an item in progress can be done)`);
    if (!line) throw new Error('"done" needs a line: npm run tracker:step -- <id> done "what it gives now"');
    const [item] = data.now.splice(ni, 1);
    data.done.unshift({ when: day, title: item.title, d: line });
    return { data, message: `${id}: now -> done (${day})` };
  }
  if (ni >= 0) {
    const item = data.now[ni];
    item.step = status; item.updated = updated;
    if (line) item.activity = line;
    return { data, message: `${id}: now, step ${status}` };
  }
  if (qi < 0) throw new Error(`"${id}" is neither in "now" nor in the queue`);
  const q = data.queue[qi];
  if (data.queue.some(x => x.parent === id)) throw new Error(`"${id}" has child items in the queue; move the children, not the parent`);
  data.queue.splice(qi, 1);
  const item = { id: q.id, title: q.title };
  if (q.plan) item.plan = q.plan;
  item.summary = q.summary;
  item.step = status;
  item.activity = line || (status === 'building' ? 'An explorer-step agent is building it in its own worktree.' : `At the "${(data.pipeline.find(p => p.id === status) || {}).label || status}" step.`);
  item.updated = updated;
  data.now.push(item);
  return { data, message: `${id}: queue -> now, step ${status}` };
}
