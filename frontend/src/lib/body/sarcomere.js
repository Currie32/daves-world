// Heart muscle at the sarcomere scale, driven by the model's LV volume
// (first version, approximate).
//
// Fibre stretch from cavity volume, one-fibre model (Arts et al. 1991):
//   λ = ((V + Vw/3) / (Vref + Vw/3))^(1/3)
// with wall volume Vw and reference volume Vref (the healthy end-diastolic
// volume). Sarcomere length = SL_REF × λ, with SL_REF the length assumed at
// healthy end-diastole. Filament lengths are rounded vertebrate values
// (Gordon, Huxley & Julian 1966).

export const SARCOMERE = {
  SL_REF_UM: 2.2, // assumed at healthy end-diastole (first version)
  WALL_ML: 103, // UK Biobank atlas mean myocardium at end-diastole (heartAtlas tests)
  THICK_UM: 1.6, // myosin filament
  THIN_UM: 1.0, // actin filament, from each Z-disc
};

export function fibreStretch(v, vRef, wall = SARCOMERE.WALL_ML) {
  return Math.cbrt((v + wall / 3) / (vRef + wall / 3));
}

export const sarcomereLength = (v, vRef) => SARCOMERE.SL_REF_UM * fibreStretch(v, vRef);

/** Overlap of each thin filament with the thick filament (µm), for drawing. */
export function overlap(sl, { THICK_UM, THIN_UM } = SARCOMERE) {
  const gap = sl / 2 - THIN_UM; // from the sarcomere centre to the thin filament's tip
  return Math.max(0, Math.min(THIN_UM, THICK_UM / 2 - gap));
}
