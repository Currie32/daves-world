// Level 6 (beside the action potential): the cell membrane, about 25 nm across, at true scale.
// Scene units: 1 unit is 2.5 nm. A patch of the postsynaptic (dendritic spine) membrane cut open at z = 0, so
// the lipid bilayer shows edge-on like a textbook figure, with the extracellular side (the cleft) up.
//
// What is drawn, and how:
//  - Every phospholipid is its own molecule: a head sphere (0.84 nm) and two fatty-acid tails (one
//    kinked, where a cis double bond bends the chain), on a loose hexagonal lattice, 0.84 nm apart.
//    Cholesterol sits between them. The outer leaflet is mostly phosphatidylcholine and sphingomyelin;
//    the inner leaflet carries phosphatidylserine and phosphatidylethanolamine. All instanced.
//  - Motion is a pure function of the loop time (30 s, so the loop has no seam): lipids jiggle, tails
//    flex, whole lipids drift sideways slowly (a smooth, nearly incompressible flow, so neighbours move
//    together), and one lipid flips to the other leaflet and back. Real flip-flop takes hours; drawn once.
//  - Proteins are the organic blobs of kit/proteins.js at true size (AMPA receptor 16 nm tall), cut
//    through the middle by the cut-away so the pore shows. The glycocalyx is a few sugar chains on
//    lipids and proteins: every sugar is a six-membered ring about 0.5 nm across, coloured by the SNFG scheme.
//  - Not drawn: the sizes and numbers of lipids are those of a model patch, not a count of a real membrane.
import * as THREE from 'three';
import { register } from '../registry.js';
import { CUT_PLANES, setEmissive } from '../kit/materials.js';
import { InstSet } from '../kit/instances.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { moleculeGeometry, moleculeNm } from '../kit/proteins.js';
import { pastelMaterial } from '../kit/blobs.js';
import { tailGeometry, cholesterolGeometry, waterGeometry, nGlycanGeometry, gangliosideGeometry } from '../kit/lipids.js';
import { seg } from '../kit/anim.js';
import { VIEWS, anchorFor } from './layout.js';
import { MEMBRANE_ANCHOR } from './synapse.js';

const K = 0.4;                         // scene units per nanometre
const T = 30;                          // seconds in one loop
const W = (Math.PI * 2) / T;           // base angular frequency: every motion uses a whole number of cycles per loop
const HEAD_Y = 2.05, HEAD_R = 0.42;    // head sphere centre and radius (nm): the bilayer is 5.0 nm from edge to edge
const SP = 0.84;                       // lipid spacing (nm)
const X_MIN = -17, X_MAX = 17, ROWS = 15;

// ---------- text ----------
const SINGER = { cite: 'Singer & Nicolson, Science 1972;175:720-731', note: 'The fluid mosaic model of the structure of cell membranes' };
const ALBERTS = { cite: 'Alberts et al., Molecular Biology of the Cell, 6th ed., Garland Science, 2014', note: 'chapter 10, Membrane structure' };
const GORTER = { cite: 'Gorter & Grendel, Journal of Experimental Medicine 1925;41:439-443', note: 'On bimolecular layers of lipoids on the chromocytes of the blood' };
const VANMEER = { cite: 'van Meer, Voelker & Feigenson, Nature Reviews Molecular Cell Biology 2008;9:112-124', note: 'Membrane lipids: where they are and how they behave' };
const OHVO = { cite: 'Ohvo-Rekila et al., Progress in Lipid Research 2002;41:66-97', note: 'Cholesterol interactions with phospholipids in membranes' };
const BRETSCHER = { cite: 'Bretscher, Nature New Biology 1972;236:11-12', note: 'Asymmetrical lipid bilayer structure for biological membranes' };
const KORNBERG = { cite: 'Kornberg & McConnell, Biochemistry 1971;10:1111-1120', note: 'Inside-outside transitions of phospholipids in vesicle membranes' };
const VARKI = { cite: 'Varki et al., Essentials of Glycobiology, 4th ed., Cold Spring Harbor Laboratory Press, 2022', note: 'the glycocalyx; sugar symbols follow the SNFG standard (Varki et al., Glycobiology 2015;25:1323-1324)' };
const SOBOLEVSKY = { cite: 'Sobolevsky, Rosconi & Gouaux, Nature 2009;462:745-756', note: 'X-ray structure, symmetry and mechanism of an AMPA-subtype glutamate receptor' };
const MILLER = { cite: 'Miller & Long, Science 2012;335:432-436', note: 'Crystal structure of the human two-pore domain potassium ion channel K2P1' };
const GOLDSTEIN = { cite: 'Goldstein et al., Nature Reviews Neuroscience 2001;2:175-184', note: 'Potassium leak channels and the KCNK family of two-P-domain subunits' };

const TXT = {
  pc: ['Phosphatidylcholine (peach) is the commonest phospholipid in animal cell membranes. Its water-loving head carries one positive and one negative charge, so it is neutral overall. Most of it sits in the outer leaflet, with a smaller share inside.'],
  sm: ['Sphingomyelin (rose) is a sphingolipid: a choline head like phosphatidylcholine, but with mostly straight, saturated tails. It sits mainly in the outer leaflet and packs tightly with cholesterol.'],
  ps: ['Phosphatidylserine (violet) is negatively charged, and the cell keeps almost all of it in the inner leaflet. A cell that is dying exposes it on the outer leaflet, which signals other cells to clear it away.'],
  pe: ['Phosphatidylethanolamine (mint) has a small head and is the other main lipid of the inner leaflet. Its shape helps the membrane bend, for example when a vesicle buds off.'],
  bilayer: ['The lipid bilayer is the cell membrane itself: two layers of lipid molecules, tails inside and heads outside, about 5 nm from edge to edge. The bracket marks that thickness.'],
  tails: ['Each phospholipid has two fatty-acid tails, oily chains about 1.5 nm long that avoid water. A kink in one tail marks a double bond (an unsaturated fat); it stops the tails packing tightly, which keeps the membrane fluid. The tails flex and sway all the time.'],
  chol: ['Cholesterol is a small, flat, rigid molecule that wedges between the phospholipids, with its tiny hydroxyl head near the lipid heads. It stiffens the membrane and makes it less leaky while keeping it fluid. It can be 20 to 40 percent of the lipid molecules in an animal cell membrane.'],
  ampa: ['An AMPA receptor floats in the membrane like an island. Its helices cross the oily core, and its large extracellular part (about 11 nm wide) reaches into the cleft. It is cut through the middle here so the pore shows, and drawn at true size.'],
  k2p: ['A K⁺ leak channel (a two-pore-domain, K2P, channel): a pair of subunits around one pore for potassium, with a cap on the outside. It is open at rest, so K⁺ slowly leaks out of the cell, which helps make the voltage inside a neuron negative. A simplified shape, cut through the middle.'],
  peripheral: ['A peripheral membrane protein: it clings to the inner leaflet instead of crossing the membrane. Many are held on by lipid chains, drawn here as two anchors dipping into the inner leaflet. A generic shape, not a particular protein.'],
  glyco: ['The glycocalyx: short branched chains of sugars attached to lipids and proteins on the outer leaflet only. Each sugar is a six-membered ring about 0.5 nm across, coloured by type: blue is N-acetylglucosamine (GlcNAc, the base of the chain on many proteins), green is mannose, yellow is galactose, purple is sialic acid (N-acetylneuraminic acid, usually at the chain tips, carrying a negative charge) and red is fucose. Together the chains form a fuzzy coat a few nanometres thick that cells use for recognition and protection.'],
  gang: ['A ganglioside: a sphingolipid whose head group carries a short branched chain of sugar rings, here glucose, galactose, N-acetylgalactosamine and sialic acid (purple, which carries a negative charge). It sits in the outer leaflet and adds to the glycocalyx. Each sugar ring is about 0.5 nm across, drawn at life size.'],
  water: ['Water molecules, each an oxygen (red) with two hydrogens (white) in a V, drawn at life size (about 0.28 nm across). Only a few of the very many are drawn. Water is what pushes the lipid tails together and keeps them in the oily middle of the membrane.'],
  flip: ['One lipid flipping from the outer leaflet to the inner one and back (flip-flop). It is very rare: for a phospholipid it takes hours or longer, because the water-loving head has to cross the oily core. Enzymes called flippases move lipids such as phosphatidylserine across to keep the two leaflets different. Shown once, sped up enormously.'],
};
const SRC = {
  pc: [VANMEER, BRETSCHER], sm: [VANMEER], ps: [VANMEER, BRETSCHER], pe: [VANMEER], bilayer: [GORTER, ALBERTS],
  tails: [ALBERTS], chol: [OHVO, VANMEER],
  ampa: [SOBOLEVSKY], k2p: [MILLER, GOLDSTEIN], peripheral: [ALBERTS], glyco: [VARKI], gang: [VARKI], water: [ALBERTS], flip: [KORNBERG, BRETSCHER],
};

const BRACKET_AT = [(X_MIN - 0.9) * K, 0, 0.25 * K];   // the thickness bracket, left of the patch
const OVERVIEW = { at: [0, 1.0, -0.8], r: 1.7 };   // spot radii are half-widths of a box to frame: the camera ends up about 9 radii away
export const membraneTimeline = {
  duration: T,
  title: 'What a membrane is made of',
  steps: [
    { id: 'sea', t0: 0, t1: 6, title: 'A sea of lipids',
      text: 'Zoom far enough in and the boundary of a cell is a sea of molecules, in a view only 25 nm across. Animal cells have a membrane, not a cell wall (plants, fungi and bacteria have walls); it is their only barrier, and every molecule in it keeps moving.',
      goTo: 'neuronCell', goToLabel: 'See the whole cell \u203a',
      highlight: ['pc', 'sm', 'ps', 'pe', 'tails', 'chol', 'bilayer'], focusOn: [OVERVIEW],
      labels: [{ part: 'pc', text: 'outer leaflet (faces the cleft):\nphosphatidylcholine (peach) and\nsphingomyelin (rose) head groups' }, { part: 'ps', text: 'inner leaflet (faces the cytoplasm):\nphosphatidylserine (violet) and\nphosphatidylethanolamine (mint)' }, { part: 'bilayer', at: BRACKET_AT, text: 'about 5 nm thick' }, { part: 'tails', text: 'each phospholipid: a polar head group\nwith two fatty-acid tails' }],
      sources: [ALBERTS, GORTER] },
    { id: 'why', t0: 6, t1: 12, title: 'Why it forms',
      text: 'In water the tails hide from it by pairing up with other tails, with the heads facing outwards: two layers, tails between them. The bilayer assembles by itself and seals itself when torn.',
      highlight: ['pc', 'sm', 'ps', 'pe', 'tails', 'water'], focusOn: [{ at: [1.6, 0, -0.9], r: 0.7 }],
      labels: [{ part: 'pc', text: 'polar head group (water-loving,\nfaces the water)' }, { part: 'tails', text: 'water-fearing tails\nhide in the middle', up: 1 }, { part: 'water', text: 'water (red and white)', side: 1, up: -1 }],
      sources: [ALBERTS, GORTER] },
    { id: 'chol', t0: 12, t1: 18, title: 'Cholesterol stiffens it',
      text: 'Its rigid rings hold the neighbouring tails straighter, so the membrane becomes thicker, stiffer and less leaky, yet stays fluid. In animal cells it can be 20 to 40 percent of the lipid molecules.',
      highlight: ['chol', 'tails'], focusOn: [{ at: [2.4, 0.2, -0.9], r: 0.7 }],
      labels: [{ part: 'chol', text: 'cholesterol (yellow): rigid rings\nwedged between the lipids' }, { part: 'tails', text: 'neighbouring tails held straighter', up: 1 }],
      sources: [OHVO, VANMEER] },
    { id: 'mosaic', t0: 18, t1: 24, title: 'Proteins float in it',
      text: 'Proteins drift in the membrane like icebergs in a sea: the fluid mosaic. The pores of the two channels show where they are cut open. Proteins make up about half of a typical membrane by mass.',
      highlight: ['ampa', 'k2p', 'peripheral'], focusOn: [{ at: [0.4, 1.0, -0.8], r: 1.6 }],
      labels: [{ part: 'ampa', text: 'AMPA receptor: a channel\nacross the membrane (cut open)' }, { part: 'k2p', text: 'K⁺ leak channel', up: -1 }, { part: 'peripheral', text: 'peripheral protein:\nclings to the inner leaflet', up: 1 }],
      sources: [SINGER, SOBOLEVSKY, MILLER] },
    { id: 'coat', t0: 24, t1: 30, title: 'The glycocalyx and the two leaflets (outer vs inner)',
      text: 'The bilayer is two layers of lipids, called leaflets, and each has a different mix of lipids. The outer leaflet faces outside the cell; the inner leaflet faces the cytoplasm, the cell\'s inside. Sugar chains (the glycocalyx) are attached only to the outer leaflet, while phosphatidylserine is kept on the inner one. Lipids almost never swap sides on their own, and enzymes called flippases keep it that way. Phosphatidylserine appearing on the outer leaflet is a signal that a cell is dying.',
      highlight: ['glyco', 'gang', 'pc', 'sm', 'ps', 'pe', 'flip'], focusOn: [{ at: [0.1, 1.5, -0.5], r: 1.3 }],
      labels: [{ part: 'gang', text: 'glycocalyx: sugar chains on the\nouter surface only' }, { part: 'sm', text: 'outer leaflet: faces outside the cell' }, { part: 'pe', text: 'inner leaflet: faces the cytoplasm' }, { part: 'ps', text: 'phosphatidylserine:\nkept on the inner leaflet' }, { part: 'glyco', text: 'glycan chain: GlcNAc, mannose,\ngalactose, sialic acid' }, { part: 'flip', text: 'one lipid flipping sides\n(very rare; slowed enormously)' }],
      sources: [BRETSCHER, KORNBERG, VARKI] },
  ],
};

// ---------- small helpers ----------
const hash01 = n => { n = Math.imul((n ^ 61) ^ (n >>> 16), 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };
// matrix = [flip about z] * Ry(ay) * Rx(ax) * Rz(az) * diag(1, sy, 1), written into a column-major instance array
function setRot(arr, i, px, py, pz, ax, ay, az, flip, sy = 1, sc = 1) {
  const ca = Math.cos(ax), sa = Math.sin(ax), cb = Math.cos(ay), sb = Math.sin(ay), cc = Math.cos(az), sg = Math.sin(az);
  const a00 = cc, a01 = -sg, a02 = 0, a10 = ca * sg, a11 = ca * cc, a12 = -sa, a20 = sa * sg, a21 = sa * cc, a22 = ca;
  let m00 = cb * a00 + sb * a20, m01 = cb * a01 + sb * a21, m02 = cb * a02 + sb * a22;
  let m10 = a10, m11 = a11, m12 = a12;
  const m20 = -sb * a00 + cb * a20, m21 = -sb * a01 + cb * a21, m22 = -sb * a02 + cb * a22;
  if (flip) { m00 = -m00; m01 = -m01; m02 = -m02; m10 = -m10; m11 = -m11; m12 = -m12; }
  const o = i * 16;
  arr[o] = m00 * sc; arr[o + 1] = m10 * sc; arr[o + 2] = m20 * sc; arr[o + 3] = 0;
  arr[o + 4] = m01 * sy * sc; arr[o + 5] = m11 * sy * sc; arr[o + 6] = m21 * sy * sc; arr[o + 7] = 0;
  arr[o + 8] = m02 * sc; arr[o + 9] = m12 * sc; arr[o + 10] = m22 * sc; arr[o + 11] = 0;
  arr[o + 12] = px * K; arr[o + 13] = py * K; arr[o + 14] = pz * K; arr[o + 15] = 1;
}
function setPos(arr, i, px, py, pz, s = 1) {
  const o = i * 16;
  arr[o] = s; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = s; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = s; arr[o + 11] = 0; arr[o + 12] = px * K; arr[o + 13] = py * K; arr[o + 14] = pz * K; arr[o + 15] = 1;
}

// where the proteins sit (nm), and how much room lipids leave around their transmembrane part
const AMPA_AT = { x: -5.2, z: 0, yaw: 0.6, r: 4.15 };
const K2P_AT = { x: 7.6, z: 0, yaw: 0, rx: 4.6, rz: 2.9 };
const PERI_AT = { x: 1.0, z: -2.7, yaw: 0.8 };
const inProtein = (x, z, pad = 0) => ((x - AMPA_AT.x) ** 2 + (z - AMPA_AT.z) ** 2 < (AMPA_AT.r + pad) ** 2)
  || (((x - K2P_AT.x) / (K2P_AT.rx + pad)) ** 2 + ((z - K2P_AT.z) / (K2P_AT.rz + pad)) ** 2 < 1);
// 0 right at a protein's edge, 1 well clear: lipids next to a protein jiggle but do not drift into it
const calmness = (x, z) => {
  const dA = Math.hypot(x - AMPA_AT.x, z - AMPA_AT.z) - AMPA_AT.r;
  const dK = Math.hypot((x - K2P_AT.x) / K2P_AT.rx, (z - K2P_AT.z) / K2P_AT.rz) * 2.9 - 2.9;
  return Math.min(1, Math.max(0, Math.min(dA, dK) / 1.3));
};

function build(ctx) {
  const { rng } = ctx;
  const root = new THREE.Group();
  const parts = [];
  const mk = (id, name, objects, body) => parts.push({ id, name, body, text: TXT[id][0], objects, sources: SRC[id] || [] });
  const pastel = (hex, o = {}) => pastelMaterial(hex, { vertexColors: true, ...o });

  // ---- lipid sites: two hexagonal lattices, one per leaflet ----
  const sites = [];
  for (const leaf of [1, -1]) {
    for (let row = 0; row < ROWS; row++) {
      const z = -0.55 - row * SP * 0.866, off = (row % 2) * SP / 2 + (leaf < 0 ? SP / 4 : 0);
      for (let x = X_MIN + off; x <= X_MAX; x += SP) {
        const px = x + rng.range(-0.1, 0.1), pz = z + rng.range(-0.08, 0.08);
        if (inProtein(px, pz)) continue;
        // the inner leaflet's two lipid anchors of the peripheral protein take the place of lipids
        if (leaf < 0 && [[-1.4, 0.2], [0.5, -0.3]].some(([ax, az]) => {
          const c = Math.cos(PERI_AT.yaw), s = Math.sin(PERI_AT.yaw);
          return Math.hypot(px - (PERI_AT.x + ax * c + az * s), pz - (PERI_AT.z - ax * s + az * c)) < 0.75;
        })) continue;
        sites.push({ x: px, z: pz, leaf });
      }
    }
  }
  // what sits on each site
  const COL = { PC: 0xf6bf9c, SM: 0xee9bb4, PS: 0xc7a0e6, PE: 0xa4d8c8 };
  for (const s of sites) {
    const r = rng.next();
    if (r < (s.leaf > 0 ? 0.3 : 0.26)) { s.type = 'CH'; continue; }
    const q = rng.next();
    s.type = s.leaf > 0 ? (q < 0.66 ? 'PC' : 'SM') : (q < 0.34 ? 'PS' : q < 0.8 ? 'PE' : 'PC');
  }
  // one lipid flips: a phosphatidylcholine of the outer leaflet near the front, where it shows
  let flip = null, best = 1e9;
  for (const s of sites) if (s.leaf > 0 && s.type === 'PC') { const d = Math.hypot(s.x - 2.4, s.z + 0.6); if (d < best) { best = d; flip = s; } }
  flip.flip = true;
  // glycolipids: gangliosides (a sphingolipid with a sugar chain) on a few outer sphingomyelin sites, away from the proteins
  const glyco = [];
  for (const s of rng.shuffle(sites)) {
    if (glyco.length >= 11) break;
    if (s.leaf < 0 || s.type !== 'SM' || s.z < -7.5) continue;
    if (Math.hypot(s.x - AMPA_AT.x, s.z - AMPA_AT.z) < 7 || Math.hypot((s.x - K2P_AT.x) / 5.6, (s.z - K2P_AT.z) / 4) < 1) continue;
    if (glyco.some(g => Math.hypot(g.x - s.x, g.z - s.z) < 3.4)) continue;
    s.glyco = true; glyco.push(s);
  }
  const phos = sites.filter(s => s.type !== 'CH' && !s.flip), chol = sites.filter(s => s.type === 'CH');
  for (const [k, s] of sites.entries()) { s.k = k; s.psi = rng.range(0, 6.283); s.ph = [rng.range(0, 6.283), rng.range(0, 6.283), rng.range(0, 6.283), rng.range(0, 6.283)]; s.kj = rng.int(16, 44); s.kt = rng.int(9, 26); s.calm = calmness(s.x, s.z); }

  // ---- heads, tails, cholesterol ----
  const headGeo = new THREE.SphereGeometry(HEAD_R * K, 10, 7);
  // one set of heads per lipid kind (and leaflet for phosphatidylcholine), so each has its own card
  const tint = new THREE.Color();
  const headKey = s => (s.type === 'PC' ? (s.leaf > 0 ? 'PC_out' : 'PC_in') : s.type);
  const headLists = {};
  for (const s of phos) (headLists[headKey(s)] ||= []).push(s);
  const heads = {};
  for (const [key, list] of Object.entries(headLists)) {
    heads[key] = new InstSet(headGeo.clone(), pastelMaterial(0xffffff, { r: 0.5 }), list.length, 18);
    list.forEach((s, i) => { s.harr = heads[key].mesh.instanceMatrix.array; s.hi = i; tint.set(COL[s.type]).multiplyScalar(0.94 + 0.1 * hash01(s.k * 7 + 1)); heads[key].mesh.setColorAt(i, tint); });
  }
  // tails: saturated and unsaturated, shared by both leaflets (one mesh each, one instance per tail)
  const tailG = (kind) => { const g = tailGeometry(kind); g.scale(K, K, K); return g; };
  const nSat = phos.reduce((n, s) => n + (s.type === 'SM' ? 2 : 1), 0), nUn = phos.filter(s => s.type !== 'SM').length;
  const tailSat = new InstSet(tailG('sat'), pastel(0xffffff, { r: 0.6 }), nSat, 18), tailUn = new InstSet(tailG('unsat'), pastel(0xffffff, { r: 0.6 }), nUn, 18);
  let isat = 0, iun = 0;
  for (const s of phos) { s.tA = isat++; if (s.type === 'SM') { s.tB = isat++; s.tBsat = true; } else s.tB = iun++; }
  // cholesterol
  const cholG = cholesterolGeometry(); cholG.scale(0.85 * K, 0.85 * K, 0.85 * K);
  const cholSet = new InstSet(cholG, pastel(0xffffff, { r: 0.5 }), chol.length, 18);
  // the flipping lipid: its own head and two tails
  const flipHead = new InstSet(headGeo.clone(), pastelMaterial(COL.PC, { r: 0.5, em: 0xff6f9a, ei: 0.0 }), 1, 18);
  const flipTailA = new InstSet(tailG('sat'), pastel(0xffffff, { r: 0.6 }), 1, 18), flipTailB = new InstSet(tailG('unsat'), pastel(0xffffff, { r: 0.6 }), 1, 18);
  root.add(...Object.values(heads).map(h => h.mesh), tailSat.mesh, tailUn.mesh, cholSet.mesh, flipHead.mesh, flipTailA.mesh, flipTailB.mesh);
  mk('pc', 'Phosphatidylcholine heads (PC)', [heads.PC_out, heads.PC_in].filter(Boolean).map(h => h.mesh));
  mk('sm', 'Sphingomyelin heads', [heads.SM.mesh]);
  mk('ps', 'Phosphatidylserine heads (PS)', [heads.PS.mesh]);
  mk('pe', 'Phosphatidylethanolamine heads (PE)', [heads.PE.mesh]);
  mk('tails', 'Fatty-acid tails', [tailSat.mesh, tailUn.mesh]);
  mk('chol', 'Cholesterol', [cholSet.mesh]);
  mk('flip', 'A lipid flipping between the two layers', [flipHead.mesh, flipTailA.mesh, flipTailB.mesh]);

  // ---- proteins, cut through the middle ----
  const proteinMesh = (name, color, at) => {
    const g = moleculeGeometry(name, 'hi', { scale: K });
    const body = new InstSet(g, pastel(color, { clip: true }), 1, 18);
    // flat colour on the cut face: the inside of the surface, seen through the cut
    const cutMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3), vertexColors: true, side: THREE.BackSide, clippingPlanes: CUT_PLANES });
    const cut = new InstSet(g, cutMat, 1, 18);
    return { body, cut, at };
  };
  const ampa = proteinMesh('ampa', 0x93a9ee, AMPA_AT), k2p = proteinMesh('k2p', 0xf3a0b0, K2P_AT);
  const periG = moleculeGeometry('peripheral', 'hi', { scale: K });
  const peri = new InstSet(periG, pastel(0x82d4c8), 1, 18);
  root.add(ampa.body.mesh, ampa.cut.mesh, k2p.body.mesh, k2p.cut.mesh, peri.mesh);
  mk('ampa', 'AMPA receptor', [ampa.body.mesh, ampa.cut.mesh], 'synapse');
  mk('k2p', 'K⁺ leak channel (K2P)', [k2p.body.mesh, k2p.cut.mesh]);
  mk('peripheral', 'Peripheral membrane protein', [peri.mesh]);

  // ---- sugar chains: on glycolipids and on the outer parts of the proteins ----
  const pick = (name, at, test, count, sep) => {
    const g = moleculeNm(name, 'hi'), P = g.attributes.position, N = g.attributes.normal, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
    const cand = [];
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ny = N.getY(i);
      const wz = at.z + (-x * s + z * c);
      if (test(x, y, z, ny) && wz < -0.5 && wz > -3.2) cand.push(i);
    }
    const out = [];
    for (const i of rng.shuffle(cand)) {
      if (out.length >= count) break;
      const v = [P.getX(i), P.getY(i), P.getZ(i)];
      if (out.some(o => Math.hypot(o.v[0] - v[0], o.v[1] - v[1], o.v[2] - v[2]) < sep)) continue;
      out.push({ v, n: [N.getX(i), N.getY(i), N.getZ(i)], at });
    }
    return out;
  };
  const protGly = [
    ...pick('ampa', AMPA_AT, (x, y, z, ny) => y > 5.5 && ny > 0.3, 5, 3.4),
    ...pick('k2p', K2P_AT, (x, y, z, ny) => y > 4.8 && ny > 0.35, 2, 3),
  ];
  const nGlyG = nGlycanGeometry(); nGlyG.scale(K, K, K);
  const ganG = gangliosideGeometry(); ganG.scale(K, K, K);
  const nGly = new InstSet(nGlyG, pastel(0xffffff, { r: 0.45 }), Math.max(1, protGly.length), 18);
  const gang = new InstSet(ganG, pastel(0xffffff, { r: 0.45 }), glyco.length, 18);
  root.add(nGly.mesh, gang.mesh);
  mk('glyco', 'Glycocalyx: N-glycan chains on proteins', [nGly.mesh]);
  mk('gang', 'Glycocalyx: ganglioside sugar chains on lipids', [gang.mesh]);

  // ---- a bracket beside the patch marking the bilayer's thickness (5 nm), clickable as 'the bilayer' ----
  const bx = X_MIN - 0.9, bz = 0.25, hy = 2.5 + 0.02;
  const rod = (x0, y0, x1, y1, r = 0.07) => { const g = new THREE.CylinderGeometry(r * K, r * K, Math.hypot(x1 - x0, y1 - y0) * K, 6); g.rotateZ(Math.atan2(-(x1 - x0), y1 - y0)); g.translate((x0 + x1) / 2 * K, (y0 + y1) / 2 * K, 0); return g; };
  const bracketG = mergeGeometries([rod(bx, -hy, bx, hy), rod(bx - 0.5, hy, bx + 0.5, hy), rod(bx - 0.5, -hy, bx + 0.5, -hy)].map(g => g.toNonIndexed()));
  const bracket = new THREE.Mesh(bracketG, pastelMaterial(0x6b5f55, { r: 0.6 }));
  bracket.position.set(0, 0, bz * K);
  root.add(bracket);
  mk('bilayer', 'Lipid bilayer (the cell membrane)', [bracket]);

  // ---- water above and below ----
  const water = [];
  for (const side of [1, -1]) {
    let tries = 0;
    while (water.filter(w => w.side === side).length < 80 && tries++ < 4000) {
      const x = rng.range(-16, 16), z = rng.range(-11, -0.8), y = side * rng.range(3.3, 10);
      if (side > 0 && (Math.hypot(x - AMPA_AT.x, z - AMPA_AT.z) < 6.4 || (Math.abs(x - K2P_AT.x) < 5 && Math.abs(z - K2P_AT.z) < 3.2))) continue;
      if (side < 0 && Math.hypot(x - PERI_AT.x, z - PERI_AT.z) < 4.2) continue;
      water.push({ x, y, z, side, ph: [rng.range(0, 6.283), rng.range(0, 6.283), rng.range(0, 6.283)], k: [rng.int(5, 13), rng.int(5, 13), rng.int(5, 13)], kr: rng.int(2, 7), ax: rng.range(0, 6.283), az: rng.range(0, 6.283) });
    }
  }
  const waterG = waterGeometry(); waterG.scale(K, K, K);   // true size
  const waterSet = new InstSet(waterG, pastel(0xffffff, { r: 0.4 }), water.length, 18);
  root.add(waterSet.mesh);
  mk('water', 'Water molecules', [waterSet.mesh]);

  // ---- per-frame update: everything is a pure function of the loop time ----
  const mtx = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), vp = new THREE.Vector3(), vs = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
  const place = (set, i, p, dir, roll, s = 1) => {
    qa.setFromUnitVectors(up, dir.normalize()); qb.setFromAxisAngle(dir, roll); qa.premultiply(qb);
    vs.set(s, s, s); mtx.compose(p, qa, vs); set.mesh.setMatrixAt(i, mtx);
  };
  const headPos = new Float32Array(sites.length * 3);   // head centres this frame (nm), for the sugar chains
  function update(tt) {
    const t = ((tt % T) + T) % T;
    const sA = tailSat.mesh.instanceMatrix.array, uA = tailUn.mesh.instanceMatrix.array;
    // lipids
    let ddx = 0, ddz = 0;
    const drift = (s) => {
      const f = s.calm, ph = s.leaf > 0 ? 0 : 1.7;
      ddx = f * 0.55 * Math.sin(W * 2 * t + 0.45 * s.z + ph); ddz = f * 0.4 * Math.sin(W * 3 * t + 0.38 * s.x + 0.6 + ph);
    };
    const write = (list) => list.forEach((s) => {
      drift(s); const dx = ddx, dz = ddz, j = W * s.kj * t;
      const x = s.x + dx + 0.08 * Math.sin(j + s.ph[0]), z = s.z + dz + 0.07 * Math.sin(j * 0.87 + s.ph[1]), y = s.leaf * HEAD_Y + 0.07 * Math.sin(j * 1.13 + s.ph[2]);
      setPos(s.harr, s.hi, x, y, z);
      headPos[s.k * 3] = x; headPos[s.k * 3 + 1] = y; headPos[s.k * 3 + 2] = z;
      const c = Math.cos(s.psi), sn = Math.sin(s.psi), flipT = s.leaf < 0, w = W * s.kt * t;
      for (const [which, ox] of [[0, -0.2], [1, 0.2]]) {
        const ax = 0.2 * Math.sin(w + s.ph[which ? 3 : 0]) * (which ? 1 : 0.9) + 0.05, az = 0.2 * Math.sin(w * 1.21 + s.ph[which ? 1 : 2]) - 0.03, sy = 1 + 0.05 * Math.sin(w * 0.7 + which);
        const px = x + ox * c, pz = z + ox * sn, py = y - s.leaf * 0.38;
        if (which === 0) setRot(sA, s.tA, px, py, pz, ax, s.psi, az, flipT, sy);
        else if (s.tBsat) setRot(sA, s.tB, px, py, pz, ax, s.psi, az, flipT, sy);
        else setRot(uA, s.tB, px, py, pz, ax, s.psi, az, flipT, sy);
      }
    });
    write(phos);
    // cholesterol: rigid, so it only jiggles and sways a little
    const cA = cholSet.mesh.instanceMatrix.array;
    chol.forEach((s, i) => {
      drift(s); const dx = ddx, dz = ddz, j = W * s.kj * t;
      setRot(cA, i, s.x + dx + 0.06 * Math.sin(j + s.ph[0]), s.leaf * 1.62 + 0.05 * Math.sin(j * 1.1 + s.ph[1]), s.z + dz + 0.05 * Math.sin(j * 0.9 + s.ph[2]),
        0.05 * Math.sin(W * s.kt * t + s.ph[3]), s.psi, 0.06 * Math.sin(W * s.kt * t * 1.2 + s.ph[0]), s.leaf < 0);
    });
    // the flipping lipid: out to in (24.6 to 27 s), a pause, and back (27.8 to 29.8 s). Centre and angle, pivoting about the body.
    {
      const s = flip, u = seg(t, 24.6, 27) - seg(t, 27.8, 29.8), j = W * s.kj * t;
      drift(s); const dx = ddx, dz = ddz;
      const cy = 1.1 - 2.2 * u, phi = Math.PI * u;
      const hx = -0.95 * Math.sin(phi), hy = 0.95 * Math.cos(phi);     // the head, relative to the body centre
      const x = s.x + dx + 0.06 * Math.sin(j), z = s.z + dz;
      setPos(flipHead.mesh.instanceMatrix.array, 0, x + hx, cy + hy, z);
      const tailAt = (ox, arr, ax, az) => {
        // the tail attaches 0.38 nm below the head, and turns with the lipid
        const rx = ox * Math.cos(phi) + 0.38 * Math.sin(phi), ry = ox * Math.sin(phi) - 0.38 * Math.cos(phi);
        setRot(arr, 0, x + hx + rx, cy + hy + ry, z, ax, 0, az + phi, false);
      };
      tailAt(-0.2, flipTailA.mesh.instanceMatrix.array, 0.05, 0.0); tailAt(0.2, flipTailB.mesh.instanceMatrix.array, 0.05, 0.0);
      setEmissive(flipHead.mesh.material, 0xff6f9a, u > 0.02 && u < 0.98 ? 0.3 : 0);
      headPos[s.k * 3] = x + hx; headPos[s.k * 3 + 1] = cy + hy; headPos[s.k * 3 + 2] = z;
    }
    for (const set of [...Object.values(heads), tailSat, tailUn, cholSet, flipHead, flipTailA, flipTailB]) set.flush();
    // proteins drift a little (the fluid mosaic)
    const pa = { x: AMPA_AT.x + 0.3 * Math.sin(W * t + 0.4), z: AMPA_AT.z }, pk = { x: K2P_AT.x + 0.3 * Math.sin(W * t * 2 + 1.9), z: K2P_AT.z };
    for (const [pr, at, off] of [[ampa, AMPA_AT, pa], [k2p, K2P_AT, pk]]) {
      pr.body.set(0, off.x * K, 0, off.z * K, 1, 1, 1, 0, at.yaw, 0); pr.cut.set(0, off.x * K, 0, off.z * K, 1, 1, 1, 0, at.yaw, 0);
      pr.body.flush(); pr.cut.flush();
    }
    peri.set(0, PERI_AT.x * K, 0, PERI_AT.z * K, 1, 1, 1, 0, PERI_AT.yaw, 0); peri.flush();
    // sugar chains follow what they are attached to
    protGly.forEach((g, i) => {
      const off = g.at === AMPA_AT ? pa : pk, c = Math.cos(g.at.yaw), s = Math.sin(g.at.yaw);
      const sway = 0.12 * Math.sin(W * (3 + i) * t + i * 1.3);
      vp.set((off.x + g.v[0] * c + g.v[2] * s) * K, g.v[1] * K, (off.z - g.v[0] * s + g.v[2] * c) * K);
      dv.set(g.n[0] * c + g.n[2] * s + sway, g.n[1] + 0.3, -g.n[0] * s + g.n[2] * c + sway * 0.7);
      vp.addScaledVector(dv.clone().normalize(), -0.15 * K);
      place(nGly, i, vp, dv, i * 1.7 + 0.2 * Math.sin(W * 2 * t + i));
    });
    nGly.flush();
    glyco.forEach((s, i) => {
      const o = s.k * 3, sway = 0.1 * Math.sin(W * (4 + (i % 3)) * t + i);
      vp.set(headPos[o] * K, (headPos[o + 1] + HEAD_R * 0.7) * K, headPos[o + 2] * K);
      dv.set(sway, 1, sway * 0.6);
      place(gang, i, vp, dv, i * 2.1);
    });
    gang.flush();
    // water: small random motion and tumbling
    const wA = waterSet.mesh.instanceMatrix.array;
    water.forEach((w, i) => {
      const a = W * t;
      setRot(wA, i, w.x + 0.5 * Math.sin(a * w.k[0] + w.ph[0]), w.y + 0.45 * Math.sin(a * w.k[1] + w.ph[1]), w.z + 0.5 * Math.sin(a * w.k[2] + w.ph[2]), w.ax + a * w.kr, w.ax * 0.5 + a * w.kr * 0.7, w.az + a * w.kr * 1.3, false);
    });
    waterSet.flush();
  }
  update(0);
  return { root, parts, update, setLayer() {} };
}

register({
  id: 'membrane', name: 'Cell membrane', parent: 'synapse',
  link: { id: 'neuronCell', label: 'See the whole cell \u203a' },   // shown in the place card: this patch is one 25 nm piece of the membrane that wraps the whole neuron
  text: 'The cell membrane of a dendritic spine (a tiny bump on a dendrite where one synapse sits; nothing to do with the spinal column), 25 nm across, at true scale and cut open so the two layers of lipid show edge-on. Every phospholipid and cholesterol is drawn as a molecule, with two kinds of protein floating among them and a coat of sugar chains on the outside. Animal cells have a membrane, not a cell wall. Press play, or step through the five stages.',
  what: 'the cell membrane of a dendritic spine (a tiny bump on a dendrite where one synapse sits; nothing to do with the spinal column), sliced open so you see its two leaflets (layers of lipid) edge-on, like a textbook figure. The outside of the cell (the cleft) is above and the cytoplasm below. Each phospholipid is a polar head group with two fatty-acid tails.',
  legend: { title: 'Colours', items: [['#f6bf9c', 'phosphatidylcholine'], ['#ee9bb4', 'sphingomyelin'], ['#c7a0e6', 'phosphatidylserine'], ['#a4d8c8', 'phosphatidylethanolamine'], ['#f4dc62', 'cholesterol'], ['#f6e6bb', 'fatty-acid tails'], ['#93a9ee', 'AMPA receptor'], ['#f3a0b0', 'K⁺ leak channel'], ['#6f9cf0', 'sugar: N-acetylglucosamine (GlcNAc)'], ['#5fc27e', 'sugar: mannose'], ['#f2cf45', 'sugar: galactose'], ['#a97ae0', 'sugar: sialic acid'], ['#e96a6a', 'sugar: fucose']] },
  regions: [
    { at: [-3.5, 4.0, -0.9], text: 'outside the cell (the cleft)', steps: ['sea'] }, { at: [-3.5, -4.0, -0.9], text: 'inside the dendritic spine', steps: ['sea'] },
    { at: [-3.5, 3.0, -0.9], text: 'outside the cell (the cleft)', steps: ['mosaic'] }, { at: [-3.5, -3.0, -0.9], text: 'inside the dendritic spine', steps: ['mosaic'] },
    { at: [-3.0, 1.95, -0.9], text: 'outside the cell', steps: ['why'] }, { at: [-3.0, -1.95, -0.9], text: 'inside the cell', steps: ['why'] },
    { at: [-0.5, 1.45, -0.9], text: 'outside the cell', steps: ['chol'] }, { at: [-0.5, -1.45, -0.9], text: 'inside the cell', steps: ['chol'] },
    { at: [-3.2, 3.0, -0.9], text: 'outside the cell', steps: ['coat'] }, { at: [-3.2, -3.0, -0.9], text: 'inside the cell', steps: ['coat'] },
  ],
  span: VIEWS.membrane.span,
  anchor: anchorFor('synapse', 'membrane', MEMBRANE_ANCHOR),
  camera: { ...VIEWS.membrane.camera, minDist: 1.3, maxDist: 34 },
  nav: {
    // built extent from X_MIN, X_MAX, ROWS, SP, K and proteins/water (~14.6 x 11.6 x 7.3 units = 36.5 x 28.9 x 18.2 nm), +z extended to 1.7x zoom-out
    bounds: { min: [-8.5, -4.8, -5.6], max: [8.4, 8.5, 27] },
  },
  limits: { minAzimuth: -1.15, maxAzimuth: 1.15, minPolar: 1.05, maxPolar: 1.85 },
  fitWidth: 11,
  build,
  timeline: membraneTimeline,
});
