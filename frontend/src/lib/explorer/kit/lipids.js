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

// A water molecule at true size: oxygen (red) with two hydrogens (white), O-H 0.096 nm, H-O-H 104.5 degrees.
export function waterGeometry() {
  const half = 52.25 * Math.PI / 180, d = 0.096;
  return mergeColored([
    [new THREE.SphereGeometry(0.15, 8, 6), 0xf3a3a3],
    [put(new THREE.SphereGeometry(0.1, 6, 5), Math.sin(half) * d * 1.9, Math.cos(half) * d * 1.9, 0), 0xffffff],
    [put(new THREE.SphereGeometry(0.1, 6, 5), -Math.sin(half) * d * 1.9, Math.cos(half) * d * 1.9, 0), 0xffffff],
  ]);
}

// ---- sugar chains. Each sugar is a six-membered ring (a pyranose: five carbons and the ring oxygen), about
// 0.5 nm across, drawn as a ball-and-stick ring facing the viewer with its side groups; sialic acid is the
// nine-carbon sugar (ring plus a glycerol side chain and a carboxylate). Colours follow the international
// glycan symbol standard (SNFG): GlcNAc and Glc blue, mannose green, galactose and GalNAc yellow, sialic acid
// purple, fucose red. Sugars are joined by glycosidic bonds into branched chains. ----
const BLUE = 0x6f9cf0, GREEN = 0x5fc27e, YELLOW = 0xf2cf45, PURPLE = 0xa97ae0, RED = 0xe96a6a;
const SUGAR_COL = { GlcNAc: BLUE, Glc: BLUE, Man: GREEN, Gal: YELLOW, GalNAc: YELLOW, Sia: PURPLE, Fuc: RED };
const SUGAR_RING = 0.25;                               // distance from the ring centre to each ring atom (nm)
function sugar(kind, x, y, z) {
  const hex = SUGAR_COL[kind]; if (hex === undefined) throw new Error(kind);
  const light = new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.35).getHex();
  const parts = [];
  const V = [];
  for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + 0.3; V.push(new THREE.Vector3(x + SUGAR_RING * Math.cos(a), y + SUGAR_RING * Math.sin(a), z + (k % 2 ? 0.05 : -0.05))); }
  V.forEach((v, k) => { parts.push([put(new THREE.SphereGeometry(k === 5 ? 0.075 : 0.065, 8, 6), v.x, v.y, v.z), k === 5 ? 0xe58a8a : hex]); parts.push([tubeGeometry([v, V[(k + 1) % 6]], 0.03, 4, false), light]); });
  const out = k => { const v = V[k]; return new THREE.Vector3(v.x - x, v.y - y, 0).normalize(); };
  const stub = (k, len, r, col = light) => { const o = out(k), v = V[k], e = v.clone().addScaledVector(o, len); parts.push([tubeGeometry([v, e], 0.025, 4, false), light]); parts.push([put(new THREE.SphereGeometry(r, 6, 5), e.x, e.y, e.z), col]); return e; };
  if (kind === 'GlcNAc' || kind === 'GalNAc') {            // N-acetyl group on carbon 2: N, then the carbonyl carbon with its oxygen and methyl
    const n = stub(1, 0.17, 0.06, 0x8aa6e8), c = n.clone().addScaledVector(out(1), 0.15);
    parts.push([tubeGeometry([n, c], 0.025, 4, false), light]); parts.push([put(new THREE.SphereGeometry(0.06, 6, 5), c.x, c.y, c.z + 0.05), hex]);
  } else if (kind === 'Sia') {                              // side chain of three carbons, and the carboxylate
    let p = V[3].clone();
    for (let i = 1; i <= 3; i++) { const q = p.clone().addScaledVector(out(3), 0.16).add(new THREE.Vector3(0, 0, i % 2 ? 0.07 : -0.07)); parts.push([tubeGeometry([p, q], 0.025, 4, false), light]); parts.push([put(new THREE.SphereGeometry(0.06, 6, 5), q.x, q.y, q.z), hex]); p = q; }
    stub(1, 0.17, 0.06, 0xe58a8a); stub(0, 0.15, 0.055, 0xe58a8a);
  } else if (kind === 'Fuc') { stub(4, 0.17, 0.065, hex); stub(2, 0.13, 0.05); }
  else { stub(1, 0.13, 0.05); stub(2, 0.13, 0.05); stub(3, 0.13, 0.05); }
  return parts;
}
function chain(nodes0, links) {
  const nodes = nodes0.map(([k, x, y, z]) => [k, x * 1.2, y * 1.2, z * 1.2]);   // room for rings 0.5 nm across
  const parts = nodes.flatMap(([k, x, y, z]) => sugar(k, x, y, z));
  for (const [a, b] of links) {      // the glycosidic bond (an oxygen bridge between two rings)
    const A = new THREE.Vector3(nodes[a][1], nodes[a][2], nodes[a][3]), B = new THREE.Vector3(nodes[b][1], nodes[b][2], nodes[b][3]);
    const d = B.clone().sub(A).normalize(), P = A.clone().addScaledVector(d, SUGAR_RING + 0.04), Q = B.clone().addScaledVector(d, -(SUGAR_RING + 0.04)), M = P.clone().add(Q).multiplyScalar(0.5);
    parts.push([tubeGeometry([P, Q], 0.03, 4, false), 0xcfc7bb]); parts.push([put(new THREE.SphereGeometry(0.06, 6, 5), M.x, M.y, M.z), 0xe58a8a]);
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
