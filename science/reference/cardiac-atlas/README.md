# UK Biobank biventricular atlas (for the beating heart)

Not committed (large, no explicit licence; used for education with citation):

- `UKBRVLV.h5` (56 MB): Cardiac Atlas Project, "Biventricular PCA Modes (UK Biobank)",
  https://www.cardiacatlas.org/biventricular-modes/ (download `ukbrvlvh5.zip`, unzip here).
  SHA-256 `f6145755b5bf0fd43c2a26a5d20a14a30c32bb657a3ee61120ac1eecd06bef08`.
  Mean ED/ES biventricular surface (5810 nodes each, point correspondence) and 200 PCA modes
  from 630 healthy UK Biobank adults. Cite: Mauger CA et al., J Cardiovasc Magn Reson 2019;21:41,
  doi:10.1186/s12968-019-0551-6; Petersen SE et al., J Cardiovasc Magn Reson 2017;19:18,
  doi:10.1186/s12968-017-0327-9.

Committed:

- `biv-me/`: template triangles and region labels, copied unmodified (Apache-2.0, see
  `biv-me/LICENSE`; Pankewitz et al., Med Image Anal 2024;93:103091, doi:10.1016/j.media.2024.103091).
- `register.py`: rigid ICP of the ED mean epicardium onto BodyParts3D FJ2428 (Wall of ventricle);
  residual mean 4.09 mm, median 3.11 mm, 90th percentile 8.84 mm. Needs the BodyParts3D OBJ files
  (`isa_BP3D_4.0_obj_99`) under `bp3d/`.
- `export_atlas.py`: writes `frontend/public/science/models/heart-atlas.{json,bin}` (mean shape,
  first 20 modes quantized to int16, topology, transform, provenance).

Checks (`frontend/src/lib/body/heartAtlas.test.js`): the exported mean reproduces the HDF5 volumes
(LV 141.4→61.8 mL, RV 178.9→83.6 mL, myocardium 102.7→92.6 mL); those are within 1 SD of
Petersen 2017 Table 12; the fit hits model volumes within 0.1 mL; the beat keeps LV volume exact.
