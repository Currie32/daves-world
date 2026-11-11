// Small molecules of the cell membrane, as geometry: lipid tails, cholesterol, water, sugar chains.
// Sizes are in nanometres (callers scale them); each builder returns ONE merged geometry with
// vertex colours, ready to instance. Shapes are drawn from published sizes and the standard
// symbol colours for sugars (SNFG), not from any structure file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tubeGeometry } from './tube.js';

const colorAttr = (g, hex) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
// geometries with a colour each -> one indexless geometry with position, normal, colour
export function mergeColored(list) {
  const out = list.map(([geo, hex]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return colorAttr(g, hex);
  });
  const m = mergeGeometries(out, false);
  out.forEach(g => g.dispose());
  return m;
}
const put = (g, x, y, z, s = 1) => { g.scale(s, s, s); g.translate(x, y, z); return g; };

// A fatty-acid tail hanging from the origin down -y, 1.65 nm long. 'unsat' has a kink where a cis double bond bends the chain.
export function tailGeometry(kind = 'sat', radius = 0.15) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    let x = (i % 2 ? 0.045 : -0.045);
    if (kind === 'unsat' && i >= 4) x += 0.17;
    pts.push(new THREE.Vector3(x, -i * 0.236, 0));
  }
  const g = tubeGeometry(pts, radius, 5, false);
  return mergeColored([[g, kind === 'unsat' ? 0xf1dba4 : 0xf6e6bb]]);
}

// Cholesterol: four fused rings (a rigid flat plate), a short flexible tail and a small hydroxyl "head"
// at the top (the origin). About 2 nm long, the plate facing +z.
export function cholesterolGeometry() {
  const ring = (seg, x, y, rot = 0) => { const g = new THREE.CylinderGeometry(0.29, 0.29, 0.2, seg, 1); g.rotateX(Math.PI / 2); g.rotateZ(rot); return put(g, x, y, 0); };
  const parts = [
    [ring(6, -0.12, -0.34), 0xf4dc62], [ring(6, 0.18, -0.58, 0.5), 0xf2d655], [ring(6, -0.1, -0.88), 0xf4dc62], [ring(5, 0.24, -1.14, 0.2), 0xf6e07a],
    [tubeGeometry([[0.26, -1.34, 0], [0.19, -1.55, 0], [0.3, -1.76, 0], [0.22, -1.98, 0]].map(p => new THREE.Vector3(...p)), 0.09, 5, false), 0xf8e8a0],
    [put(new THREE.SphereGeometry(0.17, 8, 6), -0.12, 0.02, 0), 0xf29a9a],
  ];
  return mergeColored(parts);
}

// A water molecule: oxygen (red) with two hydrogens (white) at 104.5 degrees. Real size would be
// invisible, so callers draw it larger.
export function waterGeometry() {
  const half = 52.25 * Math.PI / 180, d = 0.096 * 3.4;   // the bond length is drawn 3.4 times too long, so the V reads
  return mergeColored([
    [new THREE.SphereGeometry(0.15, 8, 6), 0xf3a3a3],
    [put(new THREE.SphereGeometry(0.09, 6, 5), Math.sin(half) * d, Math.cos(half) * d, 0), 0xffffff],
    [put(new THREE.SphereGeometry(0.09, 6, 5), -Math.sin(half) * d, Math.cos(half) * d, 0), 0xffffff],
  ]);
}

// ---- sugar chains, with the standard symbols (SNFG): GlcNAc/Glc blue, Man green, Gal/GalNAc yellow,
// sialic acid purple diamond, fucose red. Squares are cubes, circles spheres, diamonds octahedra. ----
const BLUE = 0x7aa8f2, GREEN = 0x78d492, YELLOW = 0xf6d963, PURPLE = 0xb98be6, RED = 0xf28080;
const SUGAR_R = 0.3;
function sugar(kind, x, y, z) {
  let g, hex;
  switch (kind) {
    case 'GlcNAc': g = new THREE.BoxGeometry(0.5, 0.5, 0.5); hex = BLUE; break;
    case 'Glc': g = new THREE.SphereGeometry(SUGAR_R, 9, 6); hex = BLUE; break;
    case 'Man': g = new THREE.SphereGeometry(SUGAR_R, 9, 6); hex = GREEN; break;
    case 'Gal': g = new THREE.SphereGeometry(SUGAR_R, 9, 6); hex = YELLOW; break;
    case 'GalNAc': g = new THREE.BoxGeometry(0.5, 0.5, 0.5); hex = YELLOW; break;
    case 'Sia': g = new THREE.OctahedronGeometry(0.36); hex = PURPLE; break;
    case 'Fuc': g = new THREE.ConeGeometry(0.3, 0.5, 5); hex = RED; break;
    default: throw new Error(kind);
  }
  return [put(g, x, y, z), hex];
}
function chain(nodes, links) {
  const parts = nodes.map(([k, x, y, z]) => sugar(k, x, y, z));
  for (const [a, b] of links) {
    const A = nodes[a], B = nodes[b];
    parts.push([tubeGeometry([new THREE.Vector3(A[1], A[2], A[3]), new THREE.Vector3(B[1], B[2], B[3])], 0.055, 4, false), 0xcfc7bb]);
  }
  return mergeColored(parts);
}
// complex biantennary N-glycan, attached by its base (the origin) to a protein; about 4 nm tall
export function nGlycanGeometry() {
  return chain([
    ['GlcNAc', 0, 0, 0], ['GlcNAc', 0, 0.6, 0], ['Man', 0, 1.2, 0], ['Man', -0.55, 1.8, 0.1], ['Man', 0.55, 1.8, -0.1],
    ['GlcNAc', -0.78, 2.45, 0.15], ['GlcNAc', 0.78, 2.45, -0.15], ['Gal', -0.92, 3.1, 0.2], ['Gal', 0.92, 3.1, -0.2],
    ['Sia', -1.0, 3.78, 0.25], ['Sia', 1.0, 3.78, -0.25], ['Fuc', 0.5, 0.42, 0.3],
  ], [[0, 1], [1, 2], [2, 3], [2, 4], [3, 5], [4, 6], [5, 7], [6, 8], [7, 9], [8, 10], [0, 11]]);
}
// ganglioside (GM1-like): the lipid's sugar head, a short chain with a sialic acid branch; about 2.4 nm tall
export function gangliosideGeometry() {
  return chain([
    ['Glc', 0, 0, 0], ['Gal', 0, 0.62, 0], ['GalNAc', 0.1, 1.24, 0], ['Gal', 0.25, 1.86, 0.05], ['Sia', -0.6, 0.95, 0.1],
  ], [[0, 1], [1, 2], [2, 3], [1, 4]]);
}
