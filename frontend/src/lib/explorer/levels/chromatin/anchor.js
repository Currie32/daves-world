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

export const REACH = { x: 265, y: 160 };              // the part of the picture the default view shows (nm)
export const BOX = { min: [-190, -205, -125], max: [300, 205, -8] };   // where the FIRST chain's nucleosomes are (nm); the top face lies 8 nm under the cut plane. Its positions never change (the +1 nucleosome, the nucleosome level and the tests rest on them)
// where the whole chain is (nm): the first chain's box and a wider, deeper one grown round and among it (`getChain`), so the field runs past every edge of the default
// view and of the steps' close-ups, and fades into the nucleoplasm with depth instead of ending at a face
export const FIELD = { min: [-190, -300, -105], max: [430, 300, -8] };
export const PLUS1_AT = [90, -5, -17];                // the +1 nucleosome's middle (nm)
export const MARGIN = GAP + LAMINA + 0.006;           // chromatin stays this far (µm) inside the outer membrane: under the inner one and the lamina

// the packing field (0 open to 1 packed) at a point of this scene, healthy or relaxed (the Alzheimer's variant: Frost 2014)
export const densityAt = (p, relax = 0) => chromatinDensity(toUm(p), { relax });
export const inside = p => { const q = toUm(p); return nucDist(q[0], q[1], q[2]) < -MARGIN; };

// the volume share of nucleosomes asked of the packing field in the second growth: where it is 1 and where it is 0 (ChromEMT measured 12 to 52 percent, Ou 2017)
export const PACKING = { packed: 0.5, open: 0.06 };
// deeper than 45 nm under the cut plane the growth asks for fewer nucleosomes (down to 0.4 at the bottom of the box): the depth haze hides most of what lies there, and every nucleosome costs package bytes
export const taper = p => 1 - 0.6 * Math.min(1, Math.max(0, (-45 - p[2]) / 60));
export const EXTRA_NUC = 14000;                       // the most nucleosomes the second growth may add

let memo = null, baseMemo = null;
// the first chain (3,300 nucleosomes in BOX): fixed since the first version of the level
export function getBaseChain() {
  return baseMemo ||= chain({ densityAt: p => densityAt(p), inside, box: BOX, plus1: { R: ROTATION, t: PLUS1_AT }, seed: 'chromatin-chain', maxNuc: 3300, packed: 0.3, open: 0.025 });
}
// clear corridors above the features the steps explain: a column (open to the cut plane) over the whole NDR and over each cohesin ring
function corridors(base) {
  const ndr = base.links.find(l => l.from === base.ndr.minus1 && l.to === base.ndr.plus1), out = [];
  for (let i = 0; i < ndr.pts.length; i += 8) out.push({ kind: 'column', c: ndr.pts[i], r: 12, zmin: 0 });
  for (const R of base.rings) out.push({ kind: 'column', c: R.c, r: R.radius + 4, zmin: 0 });
  return out;
}
// the whole chain: the first chain, then more strands grown among and around it (kit/chromatin.js, "adding to a chain"): the first chain's nucleosomes keep their
// places, the new ones fill the packing field up to PACKING and run out to FIELD's edges
export function getChain() {
  if (memo) return memo;
  const base = getBaseChain();
  return memo = chain({ densityAt: p => densityAt(p), inside, box: FIELD, plus1: { R: ROTATION, t: PLUS1_AT }, seed: 'chromatin-chain-outer', base, blocks: corridors(base), taper, slack: 0.3, minStrand: 4, tailPairs: 12, maxNuc: base.nucleosomes.length + EXTRA_NUC, ...PACKING });
}
export const isVisible = () => true;                   // the whole chain is drawn (the package is built to hold it)
