# Protein structures

`export_structures.py` builds `frontend/public/science/models/proteins/*.json` for the Human Body Model's Proteins level.

| File | Structures | Source |
|---|---|---|
| `thin-filament.json` | Human cardiac thin filament without Ca²⁺ (PDB [6KN7](https://www.rcsb.org/structure/6KN7), cryo-EM 6.6 Å) and with Ca²⁺ ([6KN8](https://www.rcsb.org/structure/6KN8), 4.8 Å) | Yamada, Namba & Fujii, Nat Commun 2020;11:153, [doi:10.1038/s41467-019-14008-1](https://doi.org/10.1038/s41467-019-14008-1) |
| `at1r-olmesartan.json` | Human angiotensin II type 1 receptor with olmesartan (PDB [4ZUD](https://www.rcsb.org/structure/4ZUD), X-ray 2.8 Å). Ligand: `OLM` (33 heavy atoms). Removed: the soluble cytochrome b562 (BRIL) fusion domain (chain A residues 1001-1106 of the crystallised chimera, which RCSB lists as one entity, "Chimera protein of Soluble cytochrome b562 and Type-1 angiotensin II receptor"), so only the receptor (271 C-alphas) remains | Zhang et al., J Biol Chem 2015;290:29127, [doi:10.1074/jbc.M115.689000](https://doi.org/10.1074/jbc.M115.689000) |
| `ace-lisinopril.json` | Human angiotensin-converting enzyme with lisinopril (PDB [1O86](https://www.rcsb.org/structure/1O86), X-ray 2.0 Å). Ligands: `LPR` lisinopril (29 heavy atoms) and `ZN` (1). Removed: glycine and chloride ion (bound small molecules, not the drug) | Natesh et al., Nature 2003;421:551, [doi:10.1038/nature01370](https://doi.org/10.1038/nature01370) |
| `cav12-amlodipine.json` | Human Cav1.2 with amlodipine (PDB [8WE8](https://www.rcsb.org/structure/8WE8), cryo-EM 2.9 Å). Kept: α1 (CACNA1C), β3 and α2δ-1 subunits. Ligand: `6UB` amlodipine (28 heavy atoms). Removed: the toxin calciseptine (chain B) and the bound Ca²⁺, cholesterol, NAG sugars, PT5 and 3PE lipids. The entry's deposited coordinates contain no pinaverium | Gao et al., Cell 2023;186:5363, [doi:10.1016/j.cell.2023.10.007](https://doi.org/10.1016/j.cell.2023.10.007) |

The three drug files hold one structure each: C-alpha chains plus the heavy atoms of the kept ligand(s), centred on the kept protein, with everything dropped listed under `removed` (to show the drug's target clearly). `frontend/src/lib/body/molecules.test.js` checks them.

What the script does:

- Downloads the mmCIF files from files.rcsb.org (cached here as `*.cif.gz`, gitignored; the SHA-256 of each is recorded in the JSON).
- Keeps one C-alpha atom per residue.
- Labels each chain with the RCSB entity name, organism and UniProt ID.
- Superposes the second state on the first using the matched actin C-alphas (Kabsch). For the thin filament the RMSD is 1.25 Å over 5625 atoms.

The actin in these structures is rabbit skeletal α-actin (the paper's Methods); tropomyosin and troponin are human. `frontend/src/lib/body/proteins.test.js` checks the composition and provenance, and checks the paper's statement that tropomyosin shifts "by about 10 Å" around the filament.

The circulation model does not simulate calcium or proteins. The page only switches between the two structures when the model's activation curve crosses 0.5, as a timing display.
