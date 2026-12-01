// Where "Chromatin" hangs inside "Inside the nucleus", and the one chain of nucleosomes both it and its child (the nucleosome level) draw. Pure maths on the
// shared generators (kit/nucleus.js for the packing field, kit/chromatin.js for the chain); nothing here is drawn.
//
// The child scene is built in the parent's own axes (a child's origin sits at its anchor with no rotation), 1 unit = 1 nm. The anchor is a spot on the
// parent's cut plane (z = 0 of the neuron's frame) at the left edge of the nucleus, where the nuclear envelope runs along one side of the picture: under
// the lamina the chromatin is packed (the density field is about 0.9 there) and it opens out to the right (about 0.1 at 350 nm). The anchor lies 190 nm
// inside the inner membrane. A point of this scene p (nm) is the nucleus' point  AT_UM + p / 1000  (µm of the neuron's frame), and in the nucleus
// level's units (1 unit = 10 nm, origin at the middle of the nucleus)  (AT_UM - NUC.c) * 100 + p / 10.
import { NUC, GAP, LAMINA, nucDist, chromatinDensity } from '../../kit/nucleus.js';
import { chain } from '../../kit/chromatin.js';
import { ROTATION } from '../nucleosome/frame.js';

export const UNITS_PER_NM = 1;
export const AT_UM = [-4.73, 0.5, 0];                 // the anchor, in µm of the neuron's frame (on the cut plane z = 0)
export const toUm = p => [AT_UM[0] + p[0] / 1000, AT_UM[1] + p[1] / 1000, AT_UM[2] + p[2] / 1000];
export const toNucleusUnits = p => [(AT_UM[0] - NUC.c[0]) * 100 + p[0] / 10, (AT_UM[1] - NUC.c[1]) * 100 + p[1] / 10, (AT_UM[2] - NUC.c[2]) * 100 + p[2] / 10];
export const CLIP = 0;                                // the parent's cut plane in this scene (z = 0): nothing is drawn above it

export const REACH = { x: 265, y: 160 };              // the part of the picture the default view shows (nm); chain beyond it is not drawn
export const BOX = { min: [-190, -205, -125], max: [300, 205, -8] };   // where nucleosomes may be (nm); the top face lies 8 nm under the cut plane
export const PLUS1_AT = [90, -5, -17];                // the +1 nucleosome's middle (nm)
export const MARGIN = GAP + LAMINA + 0.006;           // chromatin stays this far (µm) inside the outer membrane: under the inner one and the lamina

// the packing field (0 open to 1 packed) at a point of this scene, healthy or relaxed (the Alzheimer's variant: Frost 2014)
export const densityAt = (p, relax = 0) => chromatinDensity(toUm(p), { relax });
export const inside = p => { const q = toUm(p); return nucDist(q[0], q[1], q[2]) < -MARGIN; };

let memo = null;
export function getChain() {
  return memo ||= chain({ densityAt: p => densityAt(p), inside, box: BOX, plus1: { R: ROTATION, t: PLUS1_AT }, seed: 'chromatin-chain', maxNuc: 3300, packed: 0.3, open: 0.025 });
}
export const isVisible = n => Math.abs(n.t[0]) < REACH.x + 12 && Math.abs(n.t[1]) < REACH.y + 12;
