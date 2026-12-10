import { describe, it, expect } from 'vitest';
import { layoutCell } from './layout.js';
import { layoutHelpers } from './geom.js';
import { createRng } from '../../rng.js';
import { CA1_SOMA } from '../cells/ca1Soma.js';
import { CELL } from '../../places/neuronCell.js';
import { placeRoughER } from './organelles/roughER.js';
import { placeMitochondria } from './organelles/mitochondria.js';
import { placeLysosomes } from './organelles/lysosomes.js';
import { placeVesicles } from './organelles/vesicles.js';
import { placeSmoothER } from './organelles/smoothER.js';
import { placeFilaments } from './organelles/filaments.js';
import { placeCargo } from './organelles/cargo.js';

describe('layoutCell', () => {
  it('is pure: twice gives the same layout', () => {
    const a = layoutCell(CA1_SOMA, CELL), b = layoutCell(CA1_SOMA, CELL);
    expect(b).toEqual(a);
  });
  it('each organelle module adds its share, in order, from one stream', () => {
    const SN = Object.fromEntries(CA1_SOMA.streams.map(x => [x.key, x.name]));
    const rng = createRng(SN.layout);
    const L = { stacks: [], mitos: [], lyso: [], vesicles: [], golgiVes: [], ser: [], mts: [], nfs: [], cargo: [] };
    const h = layoutHelpers(L, CA1_SOMA, CELL);
    const run = (f) => f(L, rng, CA1_SOMA, CELL, h);
    run(placeRoughER); expect(L.stacks.length).toBe(9);
    run(placeMitochondria); expect(L.mitos.length).toBe(53);
    run(placeLysosomes); expect(L.lyso.length).toBe(13);
    run(placeVesicles); expect([L.vesicles.length, L.golgiVes.length]).toEqual([70, 38]);
    run(placeSmoothER); expect(L.ser.length).toBe(32);
    run(placeFilaments); expect([L.mts.length, L.nfs.length]).toEqual([129, 75]);
    run(placeCargo); expect(L.cargo.length).toBe(56);   // the snapshot's 57th is the transport cargo, appended later
  });
});
