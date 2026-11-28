// Where "Inside a mitochondrion" hangs inside "Inside a neuron". Pure maths on the parent's own layout (places/neuronCell.js: LAYOUT, no
// randomness here), so the child can never drift from the parent.
//
// The parent draws about 50 mitochondria, each from the seed name 'mito-<index>' and its width and length (kit/mitochondrion.js). This
// picks one that the parent's cut (the plane z = 0) opens, so its inside shows in the parent: one of the first three of LAYOUT.mitos,
// which the layout puts across the plane. A mitochondrion at least 1.4 µm long is preferred (it holds about a dozen cristae and has room for
// a nucleoid; a short one holds only a few); of those the one nearest the middle of the busiest group of mitochondria (MITO_HOT, the
// spot the parent's step "Mitochondria make ATP" frames, so the zoom continues the picture the reader has just looked at).
//
// The child scene is built in the parent's own axes (no rotation: a child's origin sits at the anchor with no rotation), 1 unit = 10 nm
// = 0.01 µm, with its origin at the middle of that mitochondrion: a point p of the parent (µm) is at (p - at) * 100 in the child.
import { LAYOUT, MITO_HOT, mitoModelOf } from '../../places/neuronCell.js';

export const UNITS_PER_UM = 100;
export const MIN_LENGTH = 1.4;   // µm

export function mitoAnchor(layout = LAYOUT, hot = MITO_HOT) {
  let best = -1, bd = Infinity;
  const cands = [];
  for (let i = 0; i < Math.min(3, layout.mitos.length); i++) if (Math.abs(layout.mitos[i].p[2]) <= 0.12) cands.push(i);   // across the cut plane
  const long = cands.filter(i => layout.mitos[i].L >= MIN_LENGTH), pool = long.length ? long : cands;
  for (const i of pool) {
    const m = layout.mitos[i], d = Math.hypot(m.p[0] - hot[0], m.p[1] - hot[1]);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) throw new Error('mitochondrion: no mitochondrion across the cut plane in the parent layout');
  const m = layout.mitos[best];
  return { index: best, mito: m, at: m.p.slice() };
}
export const MITO_ANCHOR = mitoAnchor();
export const MITO_MODEL = mitoModelOf(MITO_ANCHOR.index);
