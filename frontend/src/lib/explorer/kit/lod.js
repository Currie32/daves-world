// The pixel rule as code (pure, no three.js): when may a simplified form replace the full one?
// Rule (plans/PLAN-complete-detail.md, section 1): a simplified form is allowed only where its largest difference from the full form
// is under `errorPx` pixels on screen (1 pixel; 4 for atoms, an owner decision of 7 December 2026). Below that distance the full form
// is always used. Distances and sizes are in the same (any) unit; the view height is in rendered pixels (canvas height x pixel ratio),
// so lowering the render resolution moves every switch closer, honestly.
import { FOV } from '../transition.js';

export const ERROR_PX = 1;          // the default allowed error
export const ERROR_PX_ATOMS = 4;    // atoms smaller than 4 px blend into a bumpy surface (owner decision)
export const HYSTERESIS = 0.12;     // a form that is already simplified stays so up to 12 percent farther than its switch distance
export const DITHER = 0.2;          // the switch is spread over the first 20 percent beyond the switch distance (never nearer)

const tanHalf = fovDeg => Math.tan(fovDeg * Math.PI / 360);

// World size of one pixel at a distance.
export const pixelSize = (dist, fovDeg = FOV, viewHeightPx = 900) => 2 * dist * tanHalf(fovDeg) / viewHeightPx;

// The distance beyond which a feature of `featureSize` is smaller than `errorPx` pixels (so a form that differs by that much may be simpler).
export const switchDistance = (featureSize, errorPx = ERROR_PX, fovDeg = FOV, viewHeightPx = 900) => featureSize * viewHeightPx / (2 * errorPx * tanHalf(fovDeg));

// Size of a feature in pixels at a distance (the inverse of switchDistance).
export const sizeInPixels = (featureSize, dist, fovDeg = FOV, viewHeightPx = 900) => featureSize / pixelSize(dist, fovDeg, viewHeightPx);

// A stable number in [0, 1) for an instance id (and level), the same on every visit: Knuth multiplicative hash.
export function ditherFactor(id, level = 0) {
  let h = (Math.imul((id | 0) + 0x9e3779b9, 2654435761) ^ Math.imul((level | 0) + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The level of detail of one instance: 0 is the full form, 1 the first simplification, and so on.
//   dist        distance from the camera to the instance
//   thresholds  ascending switch distances: thresholds[k] is where level k + 1 becomes allowed (from switchDistance)
//   prev        the level it had last frame (hysteresis), default 0
//   id          the instance id (dither), default 0
// Rules: never simplified nearer than its threshold; coarser forms take over between the threshold and 20 percent beyond it, at a
// distance spread over instances by `ditherFactor` (so a field of them changes gradually, not in one flash); an instance that
// was full stays full 12 percent beyond that point; one that is simplified returns to full at the threshold itself.
export function lodFor(dist, thresholds, prev = 0, id = 0) {
  for (let k = 0; k < thresholds.length; k++) {
    const t = thresholds[k];
    if (dist < t) return k;                                                     // too near to simplify
    if (prev <= k && dist < t * (1 + DITHER * ditherFactor(id, k)) * (1 + HYSTERESIS)) return k;   // not yet far enough to change
  }
  return thresholds.length;
}

// The fraction (0..1) of instances that are already simplified at this distance for a threshold: how far through the dither band it is.
export const ditherCoverage = (dist, threshold) => Math.min(1, Math.max(0, (dist - threshold) / (DITHER * threshold)));
