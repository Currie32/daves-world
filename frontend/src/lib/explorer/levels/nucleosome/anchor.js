// Where "The nucleosome" sits, where its child "DNA" hangs on it, and what of its parent's chain it draws round it. Pure maths (the seeded kit is
// deterministic), no three.js.
//
// The nucleosome is built by kit/nucleosome.js in its natural frame (superhelix axis z, dyad axis +x). The scene is that frame turned by one rotation
// (levels/nucleosome/frame.js) so that the straight entry linker, where the DNA level's 44 base pairs lie, runs along the DNA level's own default axis (8
// degrees off horizontal, at right angles to the viewing direction), and the disc is tilted so that the camera sees both its face and the edges of the two
// gyres. 1 unit = 0.1 nm, the same as the DNA level, so the child is not scaled: its origin sits at the middle pair of its stretch (`at`, in this scene).
//
// The parent of this level is the chromatin level (levels/chromatin/): this nucleosome IS the +1 nucleosome of its chain, the first one of a gene, whose entry
// side is the 150 base pairs of free DNA of the nucleosome-depleted region and whose exit side is the real linker, 13 base pairs, into the next nucleosome.
// The chromatin level's axes are the nucleus' (a child's axes are its parent's), and this scene is the chromatin level's turned by nothing: a point p (nm) of
// the chromatin scene is at (p - PLUS1_AT) * 10 here, because the +1 nucleosome's natural frame is put into the chromatin scene by exactly this rotation.
//
// The DNA level's stretch is the pairs A0 ... A0 + 43 of the entry linker (the NDR), A0 = 40 of the 150, so the DNA level's atoms are the linker's atoms.
import { nucleosome, GEOM } from '../../kit/nucleosome.js';
import { randomSequence } from '../../kit/dna.js';
import { NDR_BP, REPEAT_BP as REPEAT } from '../../kit/chromatin.js';
import { N_PAIRS, CENTRE_PAIR, sequence } from '../dna/piece.js';
import { rotate, ROTATION, TILT, AXIS, eUpVector as eUp } from './frame.js';
import { getBaseChain as getChain, PLUS1_AT } from '../chromatin/anchor.js';

export { rotate, ROTATION, TILT };
export const UNITS_PER_NM = 10;
export const N_ENTRY = NDR_BP;              // base pairs of the entry linker: the nucleosome-depleted region of the chromatin level (free DNA, 150 base pairs, 51 nm)
export const LINKER_BP = REPEAT - GEOM.bp;  // the exit linker: the nucleosome repeat length of cerebral cortex neurons is about 160 base pairs (Thomas & Thompson 1977), so about 13 base pairs to the next nucleosome
export const REPEAT_BP = REPEAT;
export const N_EXIT = LINKER_BP;
export const A0 = 40;                       // the DNA level's first pair is this pair of the entry linker (counted from its free end, where the -1 nucleosome is)
const D2R = Math.PI / 180;

export const ENTRY_SEQ = randomSequence(A0, 'nucleosome-entry-a') + sequence() + randomSequence(N_ENTRY - A0 - N_PAIRS, 'nucleosome-entry-b');
export const EXIT_SEQ = randomSequence(N_EXIT, 'nucleosome-exit');
export const CORE_SEQ = randomSequence(GEOM.bp, 'nucleosome-core', 0.5);
export const NUC = nucleosome({ entrySeq: ENTRY_SEQ, exitSeq: EXIT_SEQ, coreSeq: CORE_SEQ });

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scl(a, 1 / Math.hypot(...a));

// ---------- natural frame -> scene ----------
// a point in nm of the natural frame -> the scene's units
export const toScene = p => scl(rotate(p), UNITS_PER_NM);
export const DISC_AXIS = rotate([0, 0, 1]), DYAD_AXIS = rotate([1, 0, 0]);

// ---------- the parent's chain: the nucleosomes round this one ----------
// a point of the chromatin scene (nm) -> this scene's units
export const fromChromatin = p => scl(sub(p, PLUS1_AT), UNITS_PER_NM);
// the chromatin chain's nucleosomes within `reach` nm of this one (the +1 nucleosome itself excluded): each { id, role, R, t (nm, chromatin scene), density }
export function neighbours(reach = 40) {
  const chain = getChain(), p1 = chain.nucleosomes[chain.ndr.plus1];
  return chain.nucleosomes.filter(n => n.id !== p1.id && Math.hypot(...sub(n.t, p1.t)) < reach);
}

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
