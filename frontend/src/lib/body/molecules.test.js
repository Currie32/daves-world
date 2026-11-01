// Drug-bound structures exported from the PDB (science/reference/proteins/export_structures.py).
// These check the files are the entries named in the references, that the drug sits in the
// protein, and that the engineered/non-target parts were dropped and recorded.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const load = name =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../public/science/models/proteins/${name}.json`, import.meta.url)), 'utf8'));

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const caPoints = set => set.chains.flatMap(c => Array.from({ length: c.res.length }, (_, i) => c.xyz.slice(3 * i, 3 * i + 3)));
const ligand = (set, id) => set.ligands.find(l => l.comp_id === id);
const removedText = set => JSON.stringify(set.removed).toLowerCase();

const CASES = [
  { file: 'at1r-olmesartan', id: '4ZUD', doi: '10.1074/jbc.M115.689000', ligands: { OLM: 33 }, removed: ['cytochrome b562'] },
  { file: 'ace-lisinopril', id: '1O86', doi: '10.1038/nature01370', ligands: { LPR: 29, ZN: 1 }, removed: [] },
  { file: 'cav12-amlodipine', id: '8WE8', doi: '10.1016/j.cell.2023.10.007', ligands: { '6UB': 28 }, removed: ['calciseptin'] },
];

describe.each(CASES)('$file', ({ file, id, doi, ligands, removed }) => {
  const set = load(file);

  it(`is PDB ${id} with the right reference`, () => {
    expect(set.id).toBe(id);
    expect(set.reference.doi).toBe(doi);
    expect(set.sha256_cif_gz).toMatch(/^[0-9a-f]{64}$/);
  });

  it('has the drug (and cofactor) atoms', () => {
    for (const [comp, n] of Object.entries(ligands)) {
      const l = ligand(set, comp);
      expect(l, comp).toBeTruthy();
      expect(l.atoms.length, comp).toBe(n);
      if (comp !== 'ZN') expect(l.atoms.length).toBeGreaterThanOrEqual(10);
    }
    expect(set.ligands.map(l => l.comp_id).sort()).toEqual(Object.keys(ligands).sort());
  });

  it('keeps every ligand atom inside the protein (within 15 Å of a C-alpha)', () => {
    const cas = caPoints(set);
    for (const l of set.ligands) {
      for (const a of l.atoms) {
        expect(Math.min(...cas.map(p => dist(p, a.xyz))), `${l.comp_id} ${a.el}`).toBeLessThan(15);
      }
    }
  });

  it('records what was removed', () => {
    for (const r of removed) expect(removedText(set)).toContain(r);
  });
});

describe('what each file keeps', () => {
  it('AT1R: one human receptor chain, without the BRIL fusion', () => {
    const [c] = load('at1r-olmesartan').chains;
    expect(load('at1r-olmesartan').chains).toHaveLength(1);
    expect(c.kind).toBe('at1-receptor');
    expect(c.uniprot).toEqual(['P30556']);
    expect(Math.max(...c.res)).toBeLessThan(1000); // BRIL is numbered 1001-1106 in the entry
  });

  it('Cav1.2: alpha1, beta and alpha2/delta, no toxin', () => {
    const kinds = load('cav12-amlodipine').chains.map(c => c.kind).sort();
    expect(kinds).toEqual(['cav-alpha1', 'cav-alpha2delta', 'cav-beta']);
  });
});
