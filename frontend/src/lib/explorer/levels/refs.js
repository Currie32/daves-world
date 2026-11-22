// Source references for level packages: a registry id plus a short citation, so a package never repeats a long one.
// The page resolves the id through the registry (components/explorer/Sources.jsx); `cite` and `note` are only the fallback.
import SOURCES from '../../../knowledge/sources.json';

const familyOf = a => a.replace(/\s+[A-Z]{1,4}$/, '');   // "van Meer G" -> "van Meer" (same rule as knowledge/index.js)
const SHORT = a => { const n = familyOf(a.authors[0]); return a.authors.length > 2 ? `${n} et al.` : a.authors.length === 2 ? `${n} & ${familyOf(a.authors[1])}` : n; };

export function sourceRef(id) {
  const s = SOURCES[id];
  if (!s) throw new Error(`source ${id} is not in the registry (src/knowledge/sources.json)`);
  return { id, cite: `${SHORT(s)} ${s.year}`, note: s.title };
}
export const sourceRefs = ids => ids.map(sourceRef);
