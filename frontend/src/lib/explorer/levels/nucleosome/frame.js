// The turn that puts the nucleosome's natural frame (kit/nucleosome.js: superhelix axis z, dyad +x, origin at the middle of the octamer; nm) into the
// scene of the nucleosome level, and so, with no further rotation, into the chromatin level's axes (a child's axes are its parent's: levels/chromatin/).
// It needs only the direction in which the entry linker reaches the wrapped DNA, which does not depend on how long the linkers are, so this file can be
// read by both the nucleosome and the chromatin level without either importing the other.
//
// The turn puts the entry linker (where the DNA level's 44 base pairs lie) along the DNA level's own default axis (8 degrees off horizontal, at right
// angles to the viewing direction), and tilts the disc so that the camera sees both its face and the edges of the two gyres.
import { makePath } from '../../kit/nucleosome.js';

export const TILT = 52;                     // degrees between the disc's axis and the direction to the viewer
const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => scl(a, 1 / Math.hypot(...a));

const n1 = makePath(0, 0).at(0).t;                                                // the entry linker's direction (towards the octamer)
const zN = [0, 0, 1], n2 = unit(sub(zN, scl(n1, dot(zN, n1)))), n3 = cross(n1, n2);
export const AXIS = [Math.cos(8 * D2R), Math.sin(8 * D2R), 0];                    // the DNA level's axis
const eSide = [-Math.sin(8 * D2R), Math.cos(8 * D2R), 0], eUp = [0, 0, 1];
const k = Math.sqrt(1 - dot(zN, n1) ** 2), sinPhi = Math.cos(TILT * D2R) / k, cosPhi = Math.sqrt(1 - sinPhi * sinPhi);
const s2 = add(scl(eSide, cosPhi), scl(eUp, sinPhi)), s3 = cross(AXIS, s2);
// v (natural, nm) -> scene direction
export const rotate = v => add(add(scl(AXIS, dot(v, n1)), scl(s2, dot(v, n2))), scl(s3, dot(v, n3)));
// the same as a 3 x 3 matrix, row-major (R v = rotate(v))
export const ROTATION = [0, 1, 2].map(r => [0, 1, 2].map(c => AXIS[r] * n1[c] + s2[r] * n2[c] + s3[r] * n3[c])).flat();
export const eUpVector = eUp;
