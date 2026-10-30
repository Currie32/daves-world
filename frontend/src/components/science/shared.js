import { createContext } from 'react';

// Colours shared by the /science visuals. Chart series sets were checked with
// the dataviz palette validator (light surface).
export const C = {
  amyloid: '#b0892a',
  tau: '#7a4fa3',
  neurodeg: '#00918a',
  cognition: '#c0622f',
  neuron: '#2f6db5',
  immune: '#3a8f55',
  drug: '#7a5aa6',
  placebo: '#8a8a8a',
  ink: '#1a1a1a',
  muted: '#6b6b6b',
  faint: '#b9b2a8',
  border: '#e8e2da',
  surface: '#ffffff',
  bg: '#faf8f5',
  calcium: '#d64f7a',
};

// The citation numbering for the current concept page: key → number.
export const CiteContext = createContext({});

// Order of first citation across a concept's visuals and sections. Each
// visual's own citations (visualCites[type]) count from where it appears.
export function citationOrder(concept, visualCites = {}) {
  const order = {};
  let n = 1;
  const add = k => { if (!order[k]) order[k] = n++; };
  const scan = s => {
    for (const m of s.matchAll(/\[@([^\]]+)\]/g)) m[1].split(',').forEach(k => add(k.trim()));
  };
  for (const v of concept.visuals) {
    (visualCites[v.type] || []).forEach(add);
    if (v.caption) scan(v.caption);
  }
  concept.sections.forEach(s => s.paragraphs.forEach(scan));
  return order;
}
