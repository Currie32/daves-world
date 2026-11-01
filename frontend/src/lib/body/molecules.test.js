// Drug-bound structures exported from the PDB (science/reference/proteins/export_structures.py).
// These check the files are the entries named in the references, that the drug sits in the
// protein, and that the engineered/non-target parts were dropped and recorded.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MOLECULES, parseMolecule, moleculeBox, fitMolecule, chainSegments, findBonds, fitLigand, elementColor, ELEMENT_COLORS } from './molecules';
import SOURCES from './sources';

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

describe('molecule helpers', () => {
  const mols = Object.entries(MOLECULES).map(([view, spec]) => [view, spec, parseMolecule(load(spec.file))]);

  it.each(mols)('%s: spec matches the file and its source', (view, spec, mol) => {
    expect(mol.id).toBe(spec.pdb);
    expect(SOURCES).toHaveProperty(spec.source);
    expect(SOURCES[spec.source].doi).toBe(mol.reference.doi);
    expect(SOURCES[spec.source].cite).toContain(spec.pdb);
    const kinds = mol.chains.map(c => c.kind);
    for (const k of spec.mainKinds) expect(kinds).toContain(k);
  });

  it.each(mols)('%s: fits ~8 scene units and the drug sits inside the protein box', (view, spec, mol) => {
    const { center, scale } = fitMolecule(mol, 8);
    expect(moleculeBox(mol).extent * scale).toBeCloseTo(8, 9);
    for (const l of mol.ligands) for (const a of l.atoms) {
      const p = a.xyz.map((v, k) => (v - center[k]) * scale);
      expect(Math.max(...p.map(Math.abs)), `${l.comp_id}`).toBeLessThan(5);
    }
  });

  it.each(mols)('%s: chain segments cover every residue exactly once', (view, spec, mol) => {
    for (const c of mol.chains) {
      const segs = chainSegments(c);
      expect(segs.reduce((n, s) => n + s.length, 0), c.kind).toBe(c.res.length);
      expect(segs.length, c.kind).toBeGreaterThanOrEqual(1);
    }
  });

  it('chainSegments splits at gaps in the numbering and at long jumps', () => {
    const c = { res: [1, 2, 3, 7, 8], xyz: Float32Array.from([0, 0, 0, 3.8, 0, 0, 7.6, 0, 0, 11.4, 0, 0, 15.2, 0, 0]) };
    expect(chainSegments(c).map(s => s.length)).toEqual([3, 2]);
    const far = { res: [1, 2, 3], xyz: Float32Array.from([0, 0, 0, 3.8, 0, 0, 30, 0, 0]) };
    expect(chainSegments(far).map(s => s.length)).toEqual([2, 1]);
  });

  it('colours every ligand element', () => {
    for (const [, , mol] of mols) for (const l of mol.ligands) for (const a of l.atoms) expect(ELEMENT_COLORS, a.el).toHaveProperty(a.el);
    expect(elementColor('Xx')).toMatch(/^#/);
  });
});

describe('ligand bonds', () => {
  const lig = (file, id) => parseMolecule(load(file)).ligands.find(l => l.comp_id === id);

  it.each([['at1r-olmesartan', 'OLM', 30], ['ace-lisinopril', 'LPR', 28], ['cav12-amlodipine', '6UB', 28]])('%s %s: bonded into one molecule', (file, id, min) => {
    const atoms = lig(file, id).atoms;
    const bonds = findBonds(atoms);
    expect(bonds.length).toBeGreaterThanOrEqual(min);
    const seen = new Set(bonds.flat());
    expect(seen.size).toBe(atoms.length);
    for (const [i, j] of bonds) expect(dist(atoms[i].xyz, atoms[j].xyz)).toBeLessThan(1.9);
  });

  it('draws no bonds to zinc', () => {
    expect(findBonds(lig('ace-lisinopril', 'ZN').atoms)).toEqual([]);
    const mixed = [{ el: 'Zn', xyz: [0, 0, 0] }, { el: 'N', xyz: [1.2, 0, 0] }, { el: 'C', xyz: [2.6, 0, 0] }];
    expect(findBonds(mixed)).toEqual([[1, 2]]);
  });

  it('fits the drug to the requested size', () => {
    const mol = parseMolecule(load('at1r-olmesartan'));
    const { scale } = fitLigand(mol, 4.5);
    const xs = mol.ligands[0].atoms.map(a => a.xyz);
    const ext = Math.max(...[0, 1, 2].map(k => Math.max(...xs.map(p => p[k])) - Math.min(...xs.map(p => p[k]))));
    expect(ext * scale).toBeCloseTo(4.5, 9);
  });
});
