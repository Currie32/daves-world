// Place registry. Places register themselves; the engine and the UI ask for them by id.

const places = new Map();

export function register(place) {
  if (!place || !place.id) throw new Error('place needs an id');
  places.set(place.id, place);
  return place;
}
export const get = id => places.get(id);
export const all = () => [...places.values()];
export const reset = () => places.clear();
export const root = () => all().find(p => !p.parent && !p.detached);

// [root … id]
export function path(id) {
  const out = [];
  let p = get(id);
  const seen = new Set();
  while (p && !seen.has(p.id)) {
    seen.add(p.id);
    out.unshift(p.id);
    p = p.parent ? get(p.parent) : null;
  }
  return out;
}

export const children = id => all().filter(p => p.parent === id);

// Problems with the registered places (an empty list means all is well).
export function validate() {
  const problems = [];
  // a `detached` place has no parent yet (its parent level is still to come): listed in "All places", reached by its link, not part of the tree
  const roots = all().filter(p => !p.parent && !p.detached);
  if (roots.length !== 1) problems.push(`expected exactly one root, found ${roots.length}`);
  for (const p of all()) {
    if (p.detached && p.parent) problems.push(`${p.id}: is detached but has a parent`);
    if (p.parent && !get(p.parent)) problems.push(`${p.id}: parent ${p.parent} is not registered`);
    if (p.parent) {
      if (!p.anchor || !Array.isArray(p.anchor.at) || p.anchor.at.length !== 3) problems.push(`${p.id}: missing anchor.at`);
      if (!p.anchor || !(p.anchor.radius > 0)) problems.push(`${p.id}: missing anchor.radius`);
    }
    if (!(p.span > 0)) problems.push(`${p.id}: missing span`);
    if (!p.camera || !p.camera.pos || !p.camera.target) problems.push(`${p.id}: missing camera`);
    if (typeof p.build !== 'function' && !p.pkg) problems.push(`${p.id}: missing build`);   // a packaged level (pkg) gets its build() when it is loaded
  }
  if (roots.length === 1) {
    const reach = new Set([roots[0].id, ...all().filter(p => p.detached).map(p => p.id)]);   // a detached place starts a tree of its own (its children hang on it)
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of all()) if (!reach.has(p.id) && p.parent && reach.has(p.parent)) { reach.add(p.id); grew = true; }
    }
    for (const p of all()) if (!reach.has(p.id) && !p.detached) problems.push(`${p.id}: not reachable from ${roots[0].id}`);
  }
  return problems;
}
