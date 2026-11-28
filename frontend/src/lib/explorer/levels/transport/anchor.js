// (the maths is in anchorMath.js so that the parent can use it too)
// Where "Transport on a microtubule" hangs inside "Inside a neuron", and the frame its scene is built in. Pure maths on the
// parent's own layout (places/neuronCell.js: LAYOUT, no randomness here), so the child can never drift from the parent.
//
// The parent draws cargo vesicles on microtubules and says nothing else about them. This picks:
//  - the cargo: the only one of LAYOUT.cargo that rides an axon microtubule (uniform polarity: plus end away from the cell body,
//    Baas et al. 1988). It gives the vesicle radius and the side the vesicle hangs on (the parent's own formula).
//  - the microtubule: an axon microtubule near that cargo that the cut of "Inside a neuron" leaves in view. The cargo's own microtubule
//    lies about 100 nm in front of the cut plane (z = 0), so the parent draws neither it nor the cargo there; the lowest axon
//    microtubule (furthest behind the plane) is drawn whole.
//  - the point: the middle of one straight piece (0.5 um) of that microtubule, so the child's straight tube is exactly the parent's.
// The frame (x, y, z) of the child: y along the microtubule towards its plus end, x the way the parent hangs the vesicle off it,
// z = x cross y (along the viewing axis, towards the viewer or away from it). Scene units are 10 nm.
import { LAYOUT } from '../../places/neuronCell.js';
import { transportAnchor as anchorOf } from './anchorMath.js';

export const transportAnchor = (layout = LAYOUT) => anchorOf(layout);
export const TRANSPORT_ANCHOR = transportAnchor();
