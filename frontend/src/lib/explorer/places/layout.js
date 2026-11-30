// Where every level sits: its camera, its size in the real world, and where its child
// level hangs inside it. Kept in one place so the anchors and the scales agree.
import { viewHeight, anchorRadius } from '../transition.js';

// unit = metres per scene unit at that level
function view(pos, target, unit) {
  const vh = viewHeight(pos, target);
  return { camera: { pos, target }, unit, vh, span: vh * unit };
}

export const VIEWS = {
  brain: view([0.3, 0.6, 17], [0.3, -0.5, 0], 0.0125),
  hippocampus: view([0.9, 0.15, 14], [-0.31, -0.55, 0], 1.2e-3),   // face-on to the cut across the body (see levels/hippocampus/bake.js)
  neurons: view([0, -0.5, 25], [0, -0.5, 0], 30e-6),
  neuron: view([40, 200, 1310], [10, 185, 0], 1e-6),
  neuronCell: view([5.5, 2.5, 47], [0.5, 0.4, 0], 1e-6),
  // Transport on a microtubule: 1 unit = 10 nm. The camera looks from the same side as the parent's default camera (same direction), so the cross-fade lines up.
  transport: view([6.03, 2.53, 56.69], [0, 0, 0], 1e-8),
  // Inside a mitochondrion: 1 unit = 10 nm, the origin at the middle of one mitochondrion; the same viewing direction as the parent's default camera (5, 2.1, 47).
  mitochondrion: view([24.3, 10.2, 228.5], [0, 0, 0], 1e-8),
  // Inside the nucleus: 1 unit = 10 nm, the origin at the middle of the nucleus; the same viewing direction as the parent's default camera (5, 2.1, 47), 12 µm across.
  nucleus: view([200.7, 84.3, 1887], [0, 0, 0], 1e-8),
  // Chromatin: 1 unit = 1 nm, the origin on the nucleus' cut plane at the edge of the packed rim; the same viewing direction as the nucleus' default camera, about 280 nm tall.
  chromatin: view([47.1, 19.8, 411], [0, 0, -30], 1e-9),
  // DNA: 1 unit = 0.1 nm (one angstrom). The camera looks down -z at a helix lying across the view, about 6 nm tall.
  dna: view([0, 10, 94.7], [0, 0, 0], 1e-10),
  // The nucleosome: 1 unit = 0.1 nm, as DNA. The camera looks from about +z (the direction the DNA level looks from) at the disc, tilted 52 degrees; ~21 nm tall.
  nucleosome: view([-15.4, 10, 339], [-35, 0, 0], 1e-10),
  dendrite: view([0, 0.6, 15.5], [0, 0.6, 0], 1e-6),
  synapse: view([2.6, 0.6, 12.4], [0, -0.45, -0.2], 150e-9),
  actionPotential: view([0, 2.55, 6.4], [0, 2.07, -0.3], 100e-9),
  ampa: view([8.0, 4.6, 19.2], [0, 1.3, -0.2], 2e-9),
  membrane: view([2.4, 2.1, 15.2], [0, 1.0, -0.6], 2.5e-9),
};

// Anchor of a child inside its parent: the child's origin sits at `at`, and its radius is
// half of the child's span, in the parent's units.
export function anchorFor(parentId, childId, at) {
  const p = VIEWS[parentId], c = VIEWS[childId];
  return { at, radius: anchorRadius(p.unit, c.span) };
}
