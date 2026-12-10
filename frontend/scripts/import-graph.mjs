// A small static import scanner for the explorer, so a baseline shot set is stale only when a file the place really uses changed
// (baseline-lib.mjs). No dependency: it reads `import ... from '...'`, `export ... from '...'`, side-effect `import '...'` and dynamic
// `import('...')` with a literal relative path, and resolves .js / .jsx / index.js / .json. Bare module names (three, ...) are not followed.
// Pure functions take a reader, so the test can feed a fake file tree; `scanTree` reads the real src/ folder.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

const RE = [
  /\bimport\s+(?:[\w*${}\s,]+?\s+from\s+)?['"]([^'"]+)['"]/g,   // import x from 'a' | import 'a'
  /\bexport\s+(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?from\s+['"]([^'"]+)['"]/g,   // export * from 'a' | export { x } from 'a'
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,   // import('a')
];

// the relative specifiers in a source text (comments are not stripped: a commented-out import only makes a place stale more often)
export function specifiers(text) {
  const out = new Set();
  for (const re of RE) { re.lastIndex = 0; let m; while ((m = re.exec(text))) if (m[1].startsWith('.')) out.add(m[1]); }
  return [...out];
}

// resolve a specifier from a file (posix paths relative to the root) against the set of known files; null when it is not one of them
export function resolveSpec(from, spec, known) {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const c of [base, base + '.js', base + '.jsx', base + '.mjs', base + '.json', posix.join(base, 'index.js'), posix.join(base, 'index.jsx')]) if (known.has(c)) return c;
  return null;
}

// graph: Map file -> [imported files], for every .js/.jsx/.mjs file in `files` (a Map path -> text); .json files are leaves
export function buildGraph(files) {
  const known = new Set(files.keys()), g = new Map();
  for (const [f, text] of files) {
    if (f.endsWith('.json')) { g.set(f, []); continue; }
    g.set(f, [...new Set(specifiers(text).map(s => resolveSpec(f, s, known)).filter(Boolean))]);
  }
  return g;
}

// every file reachable from the entries, the entries included
export function closure(graph, entries) {
  const seen = new Set(), stack = [...entries];
  while (stack.length) { const f = stack.pop(); if (seen.has(f) || !graph.has(f)) continue; seen.add(f); stack.push(...graph.get(f)); }
  return seen;
}

// read every source file under dir (skipping test files and snapshots) into a Map of posix paths relative to dir
export function scanTree(dir) {
  const files = new Map();
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '__snapshots__') walk(p); continue; }
      if (!/\.(js|jsx|mjs|json)$/.test(e.name) || /\.test\.(js|jsx)$/.test(e.name)) continue;
      if (e.name.endsWith('.json') && statSync(p).size > 2e6) { files.set(relative(dir, p).split(sep).join('/'), ''); continue; }   // big data files: leaves, not read
      files.set(relative(dir, p).split(sep).join('/'), readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  return files;
}
