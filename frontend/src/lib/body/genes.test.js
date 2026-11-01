// Gene coordinates come from the Ensembl REST API (frontend/scripts/genes.mjs).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { geneBand, geneMid, stainColor, STAIN_COLORS, CHROMOSOME_ORDER } from './genes';

const data = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/body/genes.json', import.meta.url)), 'utf8'));

describe('drug-target genes (Ensembl)', () => {
  it('use the GRCh38 assembly', () => {
    expect(data.assembly).toBe('GRCh38');
    expect(data.source).toBe('Ensembl REST');
  });

  it.each([['AGT', '1'], ['ACE', '17'], ['AGTR1', '3'], ['CACNA1C', '12']])('%s is on chromosome %s, inside a cytogenetic band', (symbol, chr) => {
    const g = data.genes.find(x => x.symbol === symbol);
    expect(g.chromosome).toBe(chr);
    expect(g.ensembl_id).toMatch(/^ENSG\d+$/);
    const c = data.chromosomes[chr];
    expect(g.start).toBeGreaterThan(0);
    expect(g.end).toBeLessThanOrEqual(c.length);
    expect(g.start).toBeLessThan(g.end);
    expect(c.bands.some(b => g.start >= b.start && g.start <= b.end)).toBe(true);
  });
});

describe('gene view helpers', () => {
  it('lays out exactly the chromosomes that carry the genes', () => {
    expect(CHROMOSOME_ORDER.slice().sort()).toEqual([...new Set(data.genes.map(g => g.chromosome))].sort());
  });

  it('names the cytogenetic band of each gene, on the right chromosome arm', () => {
    for (const g of data.genes) expect(geneBand(g, data), g.symbol).toMatch(new RegExp(`^${g.chromosome}[pq]\\d`));
    expect(geneMid({ start: 10, end: 20 })).toBe(15);
  });

  it('has a shade for every stain in the data', () => {
    for (const c of Object.values(data.chromosomes)) for (const b of c.bands) expect(STAIN_COLORS, b.stain).toHaveProperty(b.stain);
    expect(stainColor('nonsense')).toBe(STAIN_COLORS.gvar);
  });
});
