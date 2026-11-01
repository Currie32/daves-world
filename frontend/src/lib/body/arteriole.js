// Geometry of the small-artery wall for the smooth-muscle view (illustrative
// except where noted).
//
// Lumen: 30 µm across when healthy (arterioles average ≤30 µm, OpenStax A&P
// 2e §20.1); the "now" lumen follows Poiseuille from the model's resistance
// (hemodynamics.js). Wall: media-to-lumen ratio (wall thickness ÷ lumen
// diameter) 0.07 healthy (illustrative) and 0.13 when remodelled, above the
// upper normal limit of 0.11 (Rizzoni 2003). The drawn wall is WALL_EXAGGERATION
// times thicker than the ratio gives, so two layers of cells can be seen; the
// same factor applies to both arteries, so they compare fairly.

export const HEALTHY_LUMEN_UM = 30;
export const ML_HEALTHY = 0.07;
export const ML_REMODELLED = 0.13;
export const ML_UPPER_NORMAL = 0.11;
export const WALL_EXAGGERATION = 3;

const wallFor = (ml, lumenDiameterUm) => ml * lumenDiameterUm * WALL_EXAGGERATION;

/**
 * ratio: now lumen radius / healthy. Returns lumen radius and wall thickness
 * (µm, drawn) for both arteries, and the media-to-lumen ratio shown when remodelled.
 * Without remodelling, cells shortening around a smaller ring thicken to keep
 * their volume: cross-section scaled by 1/√(length ratio) (first version).
 */
export function arterioleWalls({ ratio, remodelled }) {
  const healthy = { lumenR: HEALTHY_LUMEN_UM / 2, wall: wallFor(ML_HEALTHY, HEALTHY_LUMEN_UM), ml: ML_HEALTHY };
  const lumenR = healthy.lumenR * ratio;
  const now = remodelled
    ? { lumenR, wall: wallFor(ML_REMODELLED, 2 * lumenR), ml: ML_REMODELLED }
    : { lumenR, wall: healthy.wall / Math.sqrt(ratio), ml: null };
  return { healthy, now };
}
