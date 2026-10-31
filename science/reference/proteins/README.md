# Protein structures

`export_structures.py` builds `frontend/public/science/models/proteins/*.json` for the Human Body Model's Proteins level.

| File | Structures | Source |
|---|---|---|
| `thin-filament.json` | Human cardiac thin filament without Ca²⁺ (PDB [6KN7](https://www.rcsb.org/structure/6KN7), cryo-EM 6.6 Å) and with Ca²⁺ ([6KN8](https://www.rcsb.org/structure/6KN8), 4.8 Å) | Yamada, Namba & Fujii, Nat Commun 2020;11:153, [doi:10.1038/s41467-019-14008-1](https://doi.org/10.1038/s41467-019-14008-1) |

What the script does:

- Downloads the mmCIF files from files.rcsb.org (cached here as `*.cif.gz`, gitignored; the SHA-256 of each is recorded in the JSON).
- Keeps one C-alpha atom per residue.
- Labels each chain with the RCSB entity name, organism and UniProt ID.
- Superposes the second state on the first using the matched actin C-alphas (Kabsch). For the thin filament the RMSD is 1.25 Å over 5625 atoms.

The actin in these structures is rabbit skeletal α-actin (the paper's Methods); tropomyosin and troponin are human. `frontend/src/lib/body/proteins.test.js` checks the composition and provenance, and checks the paper's statement that tropomyosin shifts "by about 10 Å" around the filament.

The circulation model does not simulate calcium or proteins. The page only switches between the two structures when the model's activation curve crosses 0.5, as a timing display.
