// Where "DNA" sits. Pure maths, no randomness.
//
// The level is built round one stretch of B-DNA: a straight helix through the origin of the scene, 1 unit = 0.1 nm (one angstrom). A
// frame says where the helix is and how it is turned: its origin (the middle of the stretch), its axis (a unit vector, the direction
// strand 1 runs 5' to 3') and its phase (the turn of the middle base pair about the axis, in degrees).
//
// TODO(phase 2A): the parent of this level will be the nucleosome level, and the frame will be taken from that level's linker DNA
// (the point on it, its direction, and the turn of the helix there) by calling dnaAnchor(parentFrame). Until then DEFAULT_FRAME stands in:
// the level has no parent and is reached from "All places" or by its link #dna.
export const UNITS_PER_NM = 10;
export const N_PAIRS = 44;                  // base pairs built: 14.9 nm, about 4.2 turns
export const CENTRE_PAIR = 22;              // the pair at the origin

const D2R = Math.PI / 180;
// the axis is tilted 8 degrees off the horizontal of the default view, so the helix does not look drawn on a ruler
export const DEFAULT_FRAME = { origin: [0, 0, 0], axis: [Math.cos(8 * D2R), Math.sin(8 * D2R), 0], phase: 0 };

const unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// frame -> { origin, axis, phase, up } with `up` a unit vector perpendicular to the axis (towards the viewer in the default frame): the helix's first normal
export function dnaAnchor(frame = DEFAULT_FRAME) {
  const axis = unit(frame.axis);
  let up = [0, 0, 1];
  const d = up[0] * axis[0] + up[1] * axis[1] + up[2] * axis[2];
  up = unit(up.map((v, i) => v - d * axis[i]));
  if (!isFinite(up[0])) up = unit(cross(axis, [0, 1, 0]));
  return { origin: frame.origin.slice(), axis, phase: frame.phase, up };
}
export const DNA_ANCHOR = dnaAnchor();
