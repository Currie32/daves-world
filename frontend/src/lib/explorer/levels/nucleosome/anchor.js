// Where "The nucleosome" sits, and where its child "DNA" hangs on it. Pure maths (the seeded kit is deterministic), no three.js.
//
// The nucleosome is built by kit/nucleosome.js in its natural frame (superhelix axis z, dyad axis +x). The scene is that frame turned by one
// rotation so that the straight entry linker, where the DNA level's 44 base pairs lie, runs along the DNA level's own default axis (8 degrees off
// horizontal, at right angles to the viewing direction), and the disc is tilted so that the camera sees both its face and the edges of the two gyres.
// 1 unit = 0.1 nm, the same as the DNA level, so the child is not scaled: its origin sits at the middle pair of its stretch (`at`, in this scene).
//
// The DNA level's stretch is the pairs A0 ... A0 + 43 of the entry linker, A0 = 0, the free end (the linker is drawn N_LINKER = 52 pairs long on each side; the sequence of
// those 44 pairs is the DNA level's, with the Drew dodecamer in the middle), so its atoms are the linker's atoms.
//
// TODO(phase 2B): the parent of this level will be the chromatin level; until then the place is detached (reached from "All places" or by #nucleosome).
import { nucleosome, GEOM } from '../../kit/nucleosome.js';
import { randomSequence } from '../../kit/dna.js';
import { N_PAIRS, CENTRE_PAIR, sequence } from '../dna/piece.js';

export const UNITS_PER_NM = 10;
export const N_LINKER = 52;                 // pairs of linker drawn on each side (17.7 nm; the last 6 next to the octamer change smoothly from the wrapped part's rise and twist to straight DNA's)
export const A0 = 0;                        // the DNA level's first pair is this pair of the entry linker
export const REPEAT_BP = 160;               // the nucleosome repeat length of cerebral cortex neurons (Thomas & Thompson 1977: about 160 base pairs)
export const LINKER_BP = REPEAT_BP - GEOM.bp;   // so about 13 base pairs of linker between neighbouring nucleosomes
export const TILT = 52;                     // degrees between the disc's axis and the direction to the viewer
const D2R = Math.PI / 180;

export const ENTRY_SEQ = randomSequence(A0, 'nucleosome-entry-a') + sequence() + randomSequence(N_LINKER - A0 - N_PAIRS, 'nucleosome-entry-b');
export const EXIT_SEQ = randomSequence(N_LINKER, 'nucleosome-exit');
export const CORE_SEQ = randomSequence(GEOM.bp, 'nucleosome-core', 0.5);
export const NUC = nucleosome({ entrySeq: ENTRY_SEQ, exitSeq: EXIT_SEQ, coreSeq: CORE_SEQ });

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scl(a, 1 / Math.hypot(...a));

// ---------- the rotation: natural frame -> scene ----------
const n1 = NUC.dna.frames[0].z;                                                  // the entry linker's direction (towards the octamer)
const zN = [0, 0, 1], n2 = unit(sub(zN, scl(n1, dot(zN, n1)))), n3 = cross(n1, n2);
const AXIS = [Math.cos(8 * D2R), Math.sin(8 * D2R), 0];                          // the DNA level's axis
const eSide = [-Math.sin(8 * D2R), Math.cos(8 * D2R), 0], eUp = [0, 0, 1];
const k = Math.sqrt(1 - dot(zN, n1) ** 2), sinPhi = Math.cos(TILT * D2R) / k, cosPhi = Math.sqrt(1 - sinPhi * sinPhi);
const s2 = add(scl(eSide, cosPhi), scl(eUp, sinPhi)), s3 = cross(AXIS, s2);
// v (natural, nm) -> scene direction
export const rotate = v => add(add(scl(AXIS, dot(v, n1)), scl(s2, dot(v, n2))), scl(s3, dot(v, n3)));
// a point in nm of the natural frame -> the scene's units
export const toScene = p => scl(rotate(p), UNITS_PER_NM);
export const DISC_AXIS = rotate([0, 0, 1]), DYAD_AXIS = rotate([1, 0, 0]);

// ---------- the DNA level's frame, on the entry linker ----------
const C_PAIR = A0 + CENTRE_PAIR;                                                  // its middle pair, in the chain
const F = NUC.dna.frames[C_PAIR];
const originNm = rotate(F.o), axis = rotate(F.z), xs = rotate(F.x);
// the turn of the middle pair about the axis, from the DNA level's own first normal (the part of "up" at right angles to the axis)
const upRef = unit(sub(eUp, scl(axis, dot(eUp, axis)))), bRef = cross(axis, upRef);
export const PHASE = Math.atan2(dot(xs, bRef), dot(xs, upRef)) / D2R;
export const LINKER_FRAME = { origin: [0, 0, 0], axis, phase: PHASE };
export const AT = scl(originNm, UNITS_PER_NM);                                   // where the DNA level's origin is, in this scene (units)

export const REGIONS = { entry: NUC.index.entry, core: NUC.index.core, exit: NUC.index.exit };
