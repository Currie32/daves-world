// The step files (steps/<placeId>.json): the order of steps across places, and the models, sources and status of each.
// Kept apart from index.js so that place files can import it without the generated indexes.
const stepFiles = import.meta.glob('./steps/*.json', { eager: true, import: 'default' });

export const stepFileList = Object.values(stepFiles);
export const steps = {};
for (const f of stepFileList) for (const s of f.steps) steps[s.id] = { ...s, place: f.place };

export const stepKnowledge = (placeId, stepId) => steps[`${placeId}/${stepId}`] || null;
export const splitStepId = sid => { const i = sid.indexOf('/'); return [sid.slice(0, i), sid.slice(i + 1)]; };

// Adds what the step files know (prev, next, models, status, source ids) to a place's timeline steps.
// Each place file wraps its steps list in this; the order and links live in steps/<placeId>.json only.
export function attachKnowledge(placeId, list) {
  return list.map(s => {
    const k = stepKnowledge(placeId, s.id);
    return k ? { ...s, prev: k.prev || null, next: k.next || null, models: k.models || [], status: k.status || null, sourceIds: k.sources || [] } : s;
  });
}
