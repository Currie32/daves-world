// Label pins: the exact target of each label, made by `npm run labels:pins` and committed in pins/<placeId>.json
//   { place, pins: { "<stepId>/<labelIndex>" | "place/<labelIndex>": { part, mesh, instance?, at: [x, y, z] } } }
// `mesh` is the index in the part's mesh list (labels.js meshesOf); `at` is in that mesh's local frame, or in the instance's
// local frame for an instanced part, so a pin moves with what it sits on.
const files = import.meta.glob('./pins/*.json', { eager: true });
const byPlace = new Map();
for (const [path, mod] of Object.entries(files)) {
  const data = mod.default || mod;
  byPlace.set(data.place || path.replace(/^.*\/(.*)\.json$/, '$1'), data.pins || {});
}
export const pinsOf = placeId => byPlace.get(placeId) || {};
// the pin of a label, or null; it must be for the same part the label names
export function pinFor(placeId, key, part) {
  const p = pinsOf(placeId)[key];
  return p && (!part || p.part === part.id) ? p : null;
}
