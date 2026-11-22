// Registers every packaged level (levels.json, written by npm run bake:levels) in the place registry. A packaged place
// has everything the registry and the engine need at once (name, text, camera, anchor, timeline with its labels, ...) and
// a `pkg` instead of a build(); loader.js adds build() once the package is loaded. Importing this file registers them.
import { register } from '../registry.js';
import LEVELS from './levels.json';

for (const [id, e] of Object.entries(LEVELS.levels)) register({ ...e.place, id, pkg: { dir: e.dir, hash: e.hash } });

// a named point of a packaged level (e.g. 'ca1Anchor' of the hippocampus), for the places that hang something on it
export const levelPoint = (id, name) => {
  const p = LEVELS.levels[id]?.place.points?.[name];
  if (!p) throw new Error(`level ${id} has no point "${name}"`);
  return p;
};
