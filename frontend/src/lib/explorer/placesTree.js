// The list of every place you can visit, as a tree (pure: no React, no three.js).
// Used by the "All places" widget: nesting follows `parent`, siblings keep their registration order.

import { formatLength } from './transition.js';

// "15 cm", "300 µm", "1.2 µm", "25 nm": the same units as the scale bar
export function formatSpan(metres) {
  if (!(metres > 0) || !Number.isFinite(metres)) return '';
  return formatLength(Math.round(metres * 1e12) / 1e12).replace(/(\.\d)\d+/, '$1');
}

// One plain sentence from a place's text, at most `max` characters
export function blurbOf(text, max = 110) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/^.*?[.!?](?=\s|$)/);
  let s = m ? m[0] : t;
  if (s.length > max) s = s.slice(0, max - 1).replace(/[\s,;:(]+\S*$/, '') + '…';
  return s;
}

export function buildPlacesTree(places) {
  const list = (places || []).filter(p => p && p.id);
  const byId = new Map();
  for (const p of list) if (!byId.has(p.id)) byId.set(p.id, p);
  const kids = new Map();
  const roots = [];
  for (const p of byId.values()) {
    if (p.parent && byId.has(p.parent) && p.parent !== p.id) {
      if (!kids.has(p.parent)) kids.set(p.parent, []);
      kids.get(p.parent).push(p);
    } else roots.push(p);   // a root, or an orphan whose parent is not registered
  }
  const seen = new Set();
  const node = p => {
    seen.add(p.id);
    const span = p.span > 0 ? p.span : 0;
    return {
      id: p.id, name: p.name || p.id, span, sizeLabel: formatSpan(span), blurb: blurbOf(p.text),
      hasTimeline: !!p.timeline, hasLayers: !!p.layers,
      children: (kids.get(p.id) || []).filter(c => !seen.has(c.id)).map(node),
    };
  };
  const out = roots.map(node);
  // places only reachable through a cycle: show each once, at the top, so nothing is lost
  for (const p of byId.values()) if (!seen.has(p.id)) out.push(node(p));
  return out;
}

// ids from the top of the tree down to `id` (empty when it is not in the tree)
export function pathIds(tree, id) {
  for (const n of tree) {
    if (n.id === id) return [n.id];
    const sub = pathIds(n.children, id);
    if (sub.length) return [n.id, ...sub];
  }
  return [];
}
