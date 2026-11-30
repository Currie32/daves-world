// Where "Inside the nucleus" hangs inside "Inside a neuron": on the nucleus itself. Pure maths on the shared generator (kit/nucleus.js) and the
// parent's layout; nothing here is random, so the child can never drift from the parent.
//
// The child scene is built in the parent's own axes (a child's origin sits at the anchor with no rotation), 1 unit = 10 nm = 0.01 µm, with its
// origin at the middle of the nucleus: a point p of the parent (µm) is at (p - at) * 100 in the child. The parent's cut plane z = 0 is the plane
// z = CLIP in the child.
import { NUC } from '../../kit/nucleus.js';

export const UNITS_PER_UM = 100;
export const NUCLEUS_ANCHOR = { at: NUC.c.slice() };
export const CLIP = -NUC.c[2] * UNITS_PER_UM;   // where the parent's cut plane is in the child's units
// a point of the parent (µm) in the child's units
export const toChild = p => [(p[0] - NUC.c[0]) * UNITS_PER_UM, (p[1] - NUC.c[1]) * UNITS_PER_UM, (p[2] - NUC.c[2]) * UNITS_PER_UM];
