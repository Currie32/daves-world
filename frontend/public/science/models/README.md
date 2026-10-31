# 3D anatomy models

All meshes are from **BodyParts3D** (© The Database Center for Life Science,
CC BY-SA 2.1 Japan; Mitsuhashi et al., *Nucleic Acids Research* 2009,
doi:10.1093/nar/gkn613), `isa_BP3D_4.0_obj_99`, converted to one named mesh
per group, simplified, quantized and meshopt-compressed (gltf-transform).
Coordinates: millimetres, +X subject's left, −Y anterior, +Z up.

| File | Groups |
|---|---|
| `body.glb` | skin, skeleton, brain, hindbrain, heart, kidneys, gut, airway, aorta (context for the explorer) |
| `brain.glb` | brain regions for the Braak/Thal overlays |
| `circulation.glb` | vessels grouped by model compartment (below) |

## circulation.glb groups

Vessels are assigned with the FMA *is-a* hierarchy shipped with BodyParts3D
(`isa_element_parts.txt`), not by name (names such as "posterior basal
segmental artery" occur in both lung and other organs).

| Group | Model compartment | FMA concepts | Meshes |
|---|---|---|---|
| `arteries` | systemic arteries (aorta) | segment of arterial tree organ (FMA86187) − pulmonary artery (FMA66326) | 504 |
| `pulmonary_arteries` | pulmonary artery | pulmonary artery (FMA66326) | 99 |
| `veins` | systemic veins (vena cava) | segment of venous tree organ (FMA86188) − pulmonary vein (FMA66643) | 287 |
| `pulmonary_veins` | pulmonary veins + left atrium | pulmonary vein (FMA66643) | 84 |
| `airways` | (context only) | pulmonary segment of bronchial tree (FMA68208) | 98 |
| `ventricles`, `left_atrium`, `right_atrium` | heart | "Wall of ventricle", "Wall of left atrium", "Wall of right atrium" | 1 each |

No mesh is in more than one group.

## heart-atlas.json / heart-atlas.bin

Not BodyParts3D: the UK Biobank biventricular atlas (Mauger et al. 2019) mean ED/ES shape and
first 20 PCA modes, on the biv-me template, rigidly placed into the BodyParts3D frame. Built by
`science/reference/cardiac-atlas/export_atlas.py`; see the README there.
