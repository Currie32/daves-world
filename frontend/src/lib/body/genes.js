// The drug-target genes (src/data/body/genes.json, Ensembl REST, GRCh38) laid
// out on their chromosomes for the gene view.

import GENES from '../../data/body/genes.json';

export const CHROMOSOME_ORDER = ['1', '3', '12', '17'];

// Giemsa stain → shade, as drawn on standard ideograms (darker = more AT-rich).
export const STAIN_COLORS = {
  gneg: '#ece7df',
  gpos25: '#cdc6c0',
  gpos50: '#a9a19d',
  gpos75: '#837b7f',
  gpos100: '#524d56',
  acen: '#a4513a',
  gvar: '#8f959c',
  stalk: '#8f959c',
};

export const stainColor = stain => STAIN_COLORS[stain] || STAIN_COLORS.gvar;

/** Gene midpoint in base pairs. */
export const geneMid = g => (g.start + g.end) / 2;

/** Cytogenetic band label for a gene, e.g. '17q23.3'. */
export function geneBand(g, data = GENES) {
  const band = data.chromosomes[g.chromosome].bands.find(b => geneMid(g) >= b.start && geneMid(g) <= b.end);
  return band ? `${g.chromosome}${band.id}` : null;
}

export { GENES };
