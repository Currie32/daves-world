// Fetches coordinates of the genes behind the blood-pressure drug targets from
// the Ensembl REST API, plus each chromosome's length and cytogenetic bands.
// Usage: node scripts/genes.mjs   (writes src/data/body/genes.json)
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const BASE = 'https://rest.ensembl.org';
const PROTEIN = {
  AGT: 'angiotensinogen (the precursor of angiotensin II)',
  ACE: 'angiotensin-converting enzyme (blocked by ACE inhibitors)',
  AGTR1: 'angiotensin II type 1 receptor (blocked by ARBs)',
  CACNA1C: 'Cav1.2 calcium channel α1 subunit (blocked by calcium-channel blockers)',
};

async function get(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(BASE + path, { headers: { 'Content-Type': 'application/json' } });
    if (r.ok) return r.json();
    if (r.status === 429 || r.status >= 500) {
      await new Promise(res => setTimeout(res, 1500 * (attempt + 1)));
      continue;
    }
    throw new Error(`${path}: HTTP ${r.status}`);
  }
  throw new Error(`${path}: gave up`);
}

const info = await get('/info/data');
const release = info.releases[0];
const genes = [];
let assembly = null;
for (const symbol of Object.keys(PROTEIN)) {
  const g = await get(`/lookup/symbol/homo_sapiens/${symbol}?expand=0`);
  assembly = assembly || g.assembly_name;
  if (g.assembly_name !== assembly) throw new Error('mixed assemblies');
  genes.push({
    symbol, ensembl_id: g.id, description: g.description, chromosome: g.seq_region_name,
    start: g.start, end: g.end, strand: g.strand, protein: PROTEIN[symbol],
  });
}
const chromosomes = {};
for (const chr of [...new Set(genes.map(g => g.chromosome))]) {
  const a = await get(`/info/assembly/homo_sapiens/${chr}?bands=1`);
  chromosomes[chr] = {
    length: a.length,
    bands: (a.karyotype_band || []).map(b => ({ id: b.id, start: b.start, end: b.end, stain: b.stain })),
  };
}
const out = {
  generated_by: 'frontend/scripts/genes.mjs', source: 'Ensembl REST', release, assembly, genes, chromosomes,
};
const file = fileURLToPath(new URL('../src/data/body/genes.json', import.meta.url));
await mkdir(dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(out));
for (const g of genes) console.log(g.symbol, g.ensembl_id, `chr${g.chromosome}:${g.start}-${g.end}`, g.strand);
console.log('release', release, assembly);
