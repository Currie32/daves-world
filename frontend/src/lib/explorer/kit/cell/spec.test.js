import { describe, it, expect } from 'vitest';
import { validateCellSpec, ORGANELLE_KINDS } from './spec.js';
import { CA1_SOMA } from '../cells/ca1Soma.js';

const clone = () => ({ ...CA1_SOMA, organelles: structuredClone(CA1_SOMA.organelles), streams: structuredClone(CA1_SOMA.streams), clearances: structuredClone(CA1_SOMA.clearances), shape: { ...CA1_SOMA.shape } });
const has = (spec, text) => validateCellSpec(spec).some(p => p.includes(text));

describe('cell spec', () => {
  it("the neuron's spec validates", () => { expect(validateCellSpec(CA1_SOMA)).toEqual([]); });
  it('names every organelle kind it uses from the known list', () => { for (const k of Object.keys(CA1_SOMA.organelles)) expect(ORGANELLE_KINDS).toContain(k); });
  it('a spec with no nucleus (a red blood cell) is fine', () => {
    const s = { id: 'rbc', name: 'Red blood cell', organelles: {} };
    expect(validateCellSpec(s)).toEqual([]);
  });
  it('requires id and name', () => { expect(has({}, 'id:')).toBe(true); expect(has({}, 'name:')).toBe(true); });
  it('requires the surface function and the cut', () => {
    const s = clone(); delete s.shape.sd; delete s.shape.cutZ; delete s.shape.near;
    expect(has(s, 'shape.sd')).toBe(true); expect(has(s, 'shape.cutZ')).toBe(true); expect(has(s, 'shape.near')).toBe(true);
  });
  it('rejects a min above a max', () => { const s = clone(); s.organelles.mitochondria.length = [2, 1]; expect(has(s, 'min 2 is above max 1')).toBe(true); });
  it('rejects a size of zero or less', () => {
    const s = clone(); s.organelles.golgi.step = 0; expect(has(s, 'above zero')).toBe(true);
    const t = clone(); t.organelles.lysosomes.radius = [-0.1, 0.2]; expect(has(t, 'negative')).toBe(true);
  });
  it('rejects an unknown source key', () => { const s = clone(); s.organelles.cargo.sources = ['nobody-1999']; expect(has(s, "unknown source key 'nobody-1999'")).toBe(true); });
  it('needs a note when an organelle has no source', () => {
    const s = clone(); s.organelles.cargo.sources = []; expect(has(s, 'noSource')).toBe(true);
    s.organelles.cargo.noSource = 'drawn without a source'; expect(has(s, 'noSource')).toBe(false);
  });
  it('rejects an unknown organelle kind', () => { const s = clone(); s.organelles.flagellum = { sources: [] }; expect(has(s, 'unknown organelle kind')).toBe(true); });
  it('rejects duplicate stream names', () => { const s = clone(); s.streams = [...s.streams, { key: 'again', name: s.streams[0].name }]; expect(has(s, 'duplicate stream name')).toBe(true); });
  it('rejects a bad nucleus', () => { const s = clone(); s.nucleus = { centre: [0, 0], radii: [1, 1, 0] }; expect(has(s, 'nucleus.centre')).toBe(true); expect(has(s, 'nucleus.radii')).toBe(true); });
});
