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
// Returns { docs, problems }.
export function buildDocs(files, listed = []) {
  const problems = [];
  const docs = [];
  const seen = new Set();
  for (const d of listed) {
    if (!(d.path in files)) { problems.push(`tracker.json lists ${d.path}, but that file does not exist`); continue; }
    seen.add(d.path);
    docs.push({ path: d.path, title: d.title || firstHeading(files[d.path], d.path), blurb: d.blurb || '' });
  }
  for (const path of Object.keys(files).sort()) {
    if (seen.has(path)) continue;
    if (path.startsWith('plans/')) { problems.push(`${path} has no entry in tracker.json "docs" (add a title and a one-line blurb)`); continue; }
    docs.push({ path, title: firstHeading(files[path], path), blurb: '' });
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
