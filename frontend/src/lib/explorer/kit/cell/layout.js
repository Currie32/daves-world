// The layout of everything inside a cell body: one seeded stream, drawn by each organelle module in turn (rough ER stacks, mitochondria,
// lysosomes, vesicles, smooth ER, filaments, cargo). Moved unchanged from places/neuronCell.js (k3); the draws and their order are the
// same as before, so the neuron's snapshot is byte-equal. `cell` is the cell's own geometry: { sd, nucPoint, nucDist, frameAt, BR, trunk,
// obliques, prims, axon } (see places/neuronCell.js). Pure: calling it twice gives the same result.
import { createRng } from '../../rng.js';
import { layoutHelpers } from './geom.js';
import { placeRoughER } from './organelles/roughER.js';
import { placeMitochondria } from './organelles/mitochondria.js';
import { placeLysosomes } from './organelles/lysosomes.js';
import { placeVesicles } from './organelles/vesicles.js';
import { placeSmoothER } from './organelles/smoothER.js';
import { placeFilaments } from './organelles/filaments.js';
import { placeCargo } from './organelles/cargo.js';

export function layoutCell(spec, cellIn) {
  const SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const cell = cellIn;
  const rng = createRng(SN.layout);
  const L = { stacks: [], mitos: [], lyso: [], vesicles: [], golgiVes: [], ser: [], mts: [], nfs: [], cargo: [] };
  const helpers = layoutHelpers(L, spec, cell);
  placeRoughER(L, rng, spec, cell, helpers);
  placeMitochondria(L, rng, spec, cell, helpers);
  placeLysosomes(L, rng, spec, cell, helpers);
  placeVesicles(L, rng, spec, cell, helpers);
  placeSmoothER(L, rng, spec, cell, helpers);
  placeFilaments(L, rng, spec, cell, helpers);
  placeCargo(L, rng, spec, cell, helpers);
  return L;
}
