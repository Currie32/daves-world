import { createContext } from 'react';

// Shared constants and helpers for the 3D explorer.

// Shared colours for the 3D explorer (dark scene background).
export const X = {
  bg: '#0f1720',
  neuron: '#6fa3e0',
  neuronDeep: '#3a6fb0',
  amyloid: '#e0b040',
  tau: '#b07ae0',
  microglia: '#5cc17d',
  astrocyte: '#b8c4d6',
  blood: '#c8403a',
  vessel: '#e58b80',
  bone: '#e8e0cf',
  skin: '#e7b49a',
  highlight: '#ff9a5a',
  receptor: '#ff9a5a',
  calcium: '#ff5c8a',
};

// Seeded random so procedural scenes look the same every visit.
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The DOM element 3D labels are portalled into. drei's <Html> picks its own
// target otherwise, and the first label mounted can end up empty when that
// target changes after the canvas connects its events.
export const LabelPortal = createContext(null);
