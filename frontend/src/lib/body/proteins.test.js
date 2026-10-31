// The Proteins level shows published structures, not model output. These
// tests check the exported file is what the PDB entries and the paper say.
// Note: the ±3 Å band on "about 10 Å" was set against the paper's wording
// after the export ran; it is a data-integrity check, not a model prediction.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseStructureSet, filamentAxis, azimuthalShift, alignmentRmsd, calciumState } from './proteins';

let set;
beforeAll(() => {
  const f = fileURLToPath(new URL('../../../public/science/models/proteins/thin-filament.json', import.meta.url));
  set = parseStructureSet(JSON.parse(readFileSync(f, 'utf8')));
});

const count = (state, kind) => state.chains.filter(c => c.kind === kind).length;
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))];

describe('thin filament structures (Yamada et al. 2020)', () => {
  it('are PDB 6KN7 (no calcium, 6.6 Å) and 6KN8 (calcium, 4.8 Å)', () => {
    expect(set.reference.doi).toBe('10.1038/s41467-019-14008-1');
    const [lo, hi] = set.states;
    expect([lo.label, lo.id, lo.resolution]).toEqual(['low-calcium', '6KN7', 6.6]);
    expect([hi.label, hi.id, hi.resolution]).toEqual(['high-calcium', '6KN8', 4.8]);
  });

  it('contain 14+1 actins, 8 tropomyosin chains and one troponin (T, I, C) per strand', () => {
    for (const s of set.states) {
      expect(count(s, 'actin')).toBe(15);
      expect(count(s, 'tropomyosin')).toBe(8);
      for (const k of ['troponin-t', 'troponin-i', 'troponin-c']) expect(count(s, k)).toBe(2);
    }
  });

  it('record that the actin is rabbit skeletal and the regulatory proteins human', () => {
    for (const c of set.states[0].chains) {
      expect(c.organism, c.chain).toEqual([c.kind === 'actin' ? 'Oryctolagus cuniculus' : 'Homo sapiens']);
    }
  });

  it('are superposed on actin (C-alpha RMSD under 1.5 Å)', () => {
    expect(alignmentRmsd(set.states[0], set.states[1], 'actin')).toBeLessThan(1.5);
  });

  it('show tropomyosin shifting about 10 Å around the filament, less in some places', () => {
    // "the position of the long coiled coil of Tm is shifted azimuthally along the
    // surface of actin filament by about 10 Å" ... "a significant variation in the
    // shift distance along the Tm coiled coil"
    const axis = filamentAxis(set.states[0]);
    for (const chain of ['P', 'Q', 'W', 'X']) {
      const arc = azimuthalShift(set.states[0], set.states[1], chain, axis);
      expect(pct(arc, 0.9), chain).toBeGreaterThan(7);
      expect(pct(arc, 0.9), chain).toBeLessThan(13);
      expect(pct(arc, 0.1), chain).toBeLessThan(pct(arc, 0.9) / 2);
    }
  });
});

describe('calciumState', () => {
  it('maps the model’s activation to a structure for display only', () => {
    expect(calciumState(0)).toBe('low-calcium');
    expect(calciumState(0.49)).toBe('low-calcium');
    expect(calciumState(0.5)).toBe('high-calcium');
    expect(calciumState(1)).toBe('high-calcium');
  });
});
