// The places you can visit, as a tree and as a node-link graph layout (pure: no React, no three.js).
// Used by the "All places" widget: nesting follows `parent`, siblings keep their registration order.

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
    return { id: p.id, name: p.name || p.id, children: (kids.get(p.id) || []).filter(c => !seen.has(c.id)).map(node) };
  };
  const out = roots.map(node);
  // places only reachable through a cycle: show each once, at the top, so nothing is lost
  for (const p of byId.values()) if (!seen.has(p.id)) out.push(node(p));
  return out;
}

// Tidy top-down tree layout: leaves take consecutive slots, a parent is centred over its children, depth sets the row.
// Nodes are boxes (x, y = top-left corner; w, h); several roots sit side by side.
export const NODE_H = 28;
const PAD = 12, GAP_X = 14, GAP_Y = 20;
const boxWidth = name => Math.max(64, Math.round(String(name).length * 7 + 22));

export function layoutPlacesGraph(tree) {
  const flat = [];
  const walk = (n, depth) => { flat.push(n); n.children.forEach(c => walk(c, depth + 1)); };
  tree.forEach(n => walk(n, 0));
  const slot = Math.max(64, ...flat.map(n => boxWidth(n.name))) + GAP_X;   // one slot width for every node, so rows never collide
  const nodes = [], edges = [];
  let next = 0, maxDepth = 0;
  const place = (n, depth) => {
    maxDepth = Math.max(maxDepth, depth);
    const kids = n.children.map(c => place(c, depth + 1));
    const cx = kids.length ? (kids[0].cx + kids[kids.length - 1].cx) / 2 : (next++ + 0.5) * slot;
    const w = boxWidth(n.name);
    nodes.push({ id: n.id, name: n.name, x: PAD + cx - w / 2, y: PAD + depth * (NODE_H + GAP_Y), w, h: NODE_H });
    for (const k of kids) edges.push({ from: n.id, to: k.id });
    return { id: n.id, cx };
  };
  tree.forEach(n => place(n, 0));
  nodes.sort((a, b) => a.y - b.y || a.x - b.x);   // parents come before their children
  return { nodes, edges, width: PAD * 2 + next * slot, height: PAD * 2 + (maxDepth + 1) * NODE_H + maxDepth * GAP_Y };
}
