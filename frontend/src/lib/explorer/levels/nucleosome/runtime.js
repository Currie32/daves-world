// "The nucleosome" in the browser: builds the three.js objects from the decoded package (levels/nucleosome/bake.js made the arrays) and keeps the
// animation. build(ctx, pkg, place) has the same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here makes
// geometry from a model: the atoms, beads, tails, arginines, marks, H1 and the breathing poses are the kit's, baked; the only shapes made here are the
// impostor quads (two triangles per atom or bead, kit/impostor.js). It must not import a generator (the build checks the bundle for them).
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level,
// so nothing here may change them.
//
// Time. update(t) gets the timeline time (picture seconds). Two things move, both smoothly:
//  - the tails sway (amplitude and phase per bead are baked; the sway is slowed enormously and only a hint of how freely a tail moves), and the
//    marks ride on their tail beads;
//  - in the last step the exit end of the DNA unwraps and rewraps (breathing): the baked poses (the same dnaAlong with a blended path) are
//    interpolated. The schedule is E.breath, key times since the start of that step, so jumping to the step shows its first picture at once.
import * as THREE from 'three';
import { std } from '../../kit/materials.js';
import { createImpostorSpheres } from '../../kit/impostor.js';
import { detail } from '../../engine/detail.js';
import { switchDistance, ERROR_PX_ATOMS } from '../../kit/lod.js';
import { variation, tailPhases } from '../../kit/template.js';
import { shade as atomShade } from '../../kit/atomStyle.js';
import { createTileStore } from '../instances.js';
import { tilesNeeded, tileOf, tileBox, keyOf, parseKey } from '../../tiles.js';

const ATOM_FEATURE = 3.4;   // units: a DNA atom is 0.34 nm across; it is the feature that decides the switch (4 px, kit/lod.js ERROR_PX_ATOMS, an owner decision)
const LINK_OCC = 0.45;     // occlusion assumed for linker atoms made at run time: chosen so their mean luminance matches the +1 nucleosome's own entry linker atoms (0.18 with the occlusion computed at bake time; 0.2 gave 0.31, too light)
const LINK_ATOMS_PER_BP = 43;   // upper estimate of atoms per base pair, for the capacity of the linker atom set (the DNA level has 41)
const TILE_SIZE = 400;           // units (40 nm): the tile edge levels/nucleosome/tileGen.js cuts the chain with (step 2c1)
const TILE_COPIES = 560;         // chain nucleosomes held from tiles at once (on top of the baked ones): memory (coarse beads 538 spheres each); nearest first, the farthest tile goes when a nearer one needs the room
const TILE_REACH = 1800;         // units: the farthest the camera asks for tiles (the 4 px switch distance at a big render height would ask for more than TILE_COPIES holds)
const TILE_STORE_BYTES = 160000; // the finished tiles the store keeps (a few dozen; the arrays of a tile are a few kilobytes), least recently used first
const MAX_ABSORB = 6;            // tiles taken into the scene in one frame
const SLOT_CAP = 120;            // copies in atom form at once (memory: 6,955 spheres each); the cap is reported through detail.overBudget (the cap group)
const COARSE_SHARE = 0.5;        // the most of the triangle budget the coarse copies may take: the rest is for atoms (nearest copies first, copies beyond are not drawn and the demand says so)
const LINK_ATOM_CAP = 120000;    // spheres for the link atoms
const SEG_CAP = 30000;           // tube pieces for the links tiles bring
const LINK_SHADE_RT = 0.92;      // the baked linker tubes' shade (bake.js LINK_SHADE)
let builtCount = 0;        // makes the detail group names of each built scene unique
const ROUGH = 0.88;   // matte (kit/atomStyle.js ROUGHNESS)
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion().identity(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3();

// every atom / bead is a ray-cast sphere impostor (kit/impostor.js: 2 triangles, exact depth and picking); colours are the baked linear rgb
const colorsOf = (arr, n) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = new THREE.Color().fromArray(arr, i * 3); return out; };
function spheres(pos, rad, col) {
  const n = pos.length / 3;
  return createImpostorSpheres({ count: n, positions: Float32Array.from(pos), radii: rad, colors: colorsOf(col, n), roughness: ROUGH });
}

// the tiles (inclusive indices) that hold the chain: its nucleosome centres and link corners, and the baked sphere
function chainLimit(A, sphere) {
  const pose = A('chain:pose'), corner = A('chain:corner'), lo = [-sphere, -sphere, -sphere], hi = [sphere, sphere, sphere];
  for (let i = 0; i < pose.length / 13; i++) for (let c = 0; c < 3; c++) { const v = pose[i * 13 + 9 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  for (let i = 0; i < corner.length / 4; i++) for (let c = 0; c < 3; c++) { const v = corner[i * 4 + 1 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  return { min: lo.map(v => Math.floor(v / TILE_SIZE)), max: hi.map(v => Math.floor(v / TILE_SIZE)) };
}

export function build(ctx, pkg, place) {
  const E = pkg.manifest.extra, A = n => pkg.array(n);
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { obj.name = name; byName.set(name, obj); root.add(obj); return obj; };
  const imp = (name, pos, rad, col) => { const s = spheres(pos, rad, col); reg(name, s.mesh); return s; };

  // the DNA: entry linker, wrapped part, exit linker (atoms at van der Waals radii)
  const dna = {};
  for (const nm of ['entry', 'core', 'exit']) {
    const pos = A(`dna:${nm}:pos`), rad = A(`dna:${nm}:r`), col = A(`dna:${nm}:col`);
    dna[nm] = { s: imp(`dna:${nm}`, pos, rad, col), pos, rad };
  }
  // the histones: one bead per amino acid
  for (const h of E.histones) {
    const pos = A(`hist:${h}:pos`), col = A(`hist:${h}:col`);
    imp(`hist:${h}`, pos, E.beadRadius, col);
  }
  // the tails (sway), the marks (ride on the tails), the arginines and H1 (still)
  const tpos = A('tails:pos'), tcol = A('tails:col'), tf = A('tails:f'), tph = A('tails:ph'), nT = tpos.length / 3;
  const tails = imp('tails', tpos, E.tailRadius, tcol);
  const mref = A('marks:ref'), moff = A('marks:off'), mrad = A('marks:r'), mcol = A('marks:col'), nM = mref.length;
  const marks = imp('marks', new Float32Array(nM * 3), mrad, mcol);
  const apos = A('arg:pos'), arad = A('arg:r'), acol = A('arg:col');
  imp('arg', apos, arad, acol);
  const hpos = A('h1:pos'), hcol = A('h1:col');
  imp('h1', hpos, E.beadRadius, hcol);

  // the parent's chain round this nucleosome (step 2a, atom form near the camera: step 2b2). Every chain nucleosome inside the bounds is a copy of this nucleosome. Its COARSE form
  // (the +1's own octamer beads turned by the copy's pose as impostors, its wrapped DNA as an instanced 2 nm tube, the chain's linkers as tubes) is drawn while the copy is farther
  // than the 4 px switch (switchDistance of one DNA atom, 0.34 nm, at 4 px: about 121 nm at 900 px render height). Nearer, the copy is drawn in its ATOM form: the +1's own atoms
  // (wrapped DNA, beads, arginines, H1; tails apart) turned by the same pose, with the copy's crowding shade and its own tail phases (kit/template.js); its coarse beads and wrap
  // tube are hidden, so it is drawn once. A link whose two ends are both in atom form shows its DNA atoms (the same dnaAlong the +1's linkers are made with, along the link's path,
  // made here once and kept) and its tube is cut out of the index buffer. Not stored per copy: only the pose (nb:rot 9, nb:t 3) and the crowding shade (nb:shade).
  // The choice is per copy from the real camera (engine/detail.js group, pixel rule with the 12% hysteresis of kit/lod.js). Budget: the atom copies are kept nearest first while the
  // impostor triangles stay within detail.getBudget().triangles (3 M on a laptop GPU; the software check runs ?detail=low, 400 k); copies beyond that stay coarse and the group's
  // demand then exceeds the budget, so detail.overBudget is set (nothing is dropped silently).
  // Measured (bake data, 67 copies; see plans/PLAN-complete-detail.md section 5.1, "Measured (step 2b2)"): one copy in atom form is 6,687 static spheres (6,027 wrapped DNA atoms,
  // 538 beads, 42 arginine beads, 80 H1 beads) plus 268 tail spheres = 6,955 spheres = 13.9 k triangles; a coarse copy is 538 spheres = 1.1 k triangles; the +1 nucleosome is 13.7 k
  // spheres = 27.4 k triangles. At the default view every copy is nearer than 121 nm, so all 67 would be atoms: 67 x 13.9 k + links = about 1.1 M triangles; under 400 k the nearest
  // 20 or so (with the links between them) fit.
  // Step 2c2: the chain does not stop at the 64 nm sphere. Tiles (40 nm cubes, levels/nucleosome/tileGen.js) round the camera bring the rest of the field's chain: their copies join the
  // dense arrays below and go through the same code (coarse, atoms, links); nav.bounds follows the finished tiles (see "the tile chain"). Budget: the coarse copies take at most half of
  // the triangle budget (nearest first), the atom copies the rest (nearest first, at most SLOT_CAP); what has no room is reported through the cap group (detail.overBudget).
  let neighbourInfo = null, near = null, owner = null;
  const tint = E.chain.dnaTint, nbCol = A('nb:col');
  // The copies live in dense arrays with room for TILE_COPIES more than the baked ones: the first BAKED rows are the package's own (nb:*; they are never removed or moved, so an index below
  // BAKED always means the same copy), the rows after them are copies handed out by tiles (step 2c2), added at the end and removed by moving the last row into the hole.
  const BAKED = A('nb:shade').length, CAP = BAKED + TILE_COPIES;
  const nbRot = new Float32Array(CAP * 9), nbT = new Float32Array(CAP * 3), nbShade = new Float32Array(CAP), ids = new Int32Array(CAP).fill(-1);
  nbRot.set(A('nb:rot')); nbT.set(A('nb:t')); nbShade.set(A('nb:shade')); ids.set(E.chain.ids);
  let nCopy = BAKED;
  const coarseOn = new Uint8Array(CAP);                    // 1 = the copy's coarse form (beads and wrap) is drawn
  const copyOfId = new Map(); for (let k = 0; k < BAKED; k++) copyOfId.set(ids[k], k);
  const bakedIds = new Set(ids.subarray(0, BAKED));
  const M4b = new THREE.Matrix4(), cc = new THREE.Color();
  {
    const hp = E.histones.map(h => A(`hist:${h}:pos`)), nA = hp.reduce((s, p) => s + p.length / 3, 0);
    const tpl = new Float32Array(nA * 3); let o = 0;
    for (const p of hp) { tpl.set(p, o); o += p.length; }
    const beads = createImpostorSpheres({ count: CAP * nA, positions: new Float32Array(CAP * nA * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    beads.mesh.count = nCopy * nA;
    reg('nbbeads', beads.mesh);
    // the coarse beads of copy k: the template turned by the copy's pose, in the copy's crowding shade (radius 0 = not drawn, not pickable)
    const writeBeads = k => {
      const R = k * 9, T = k * 3, s = nbShade[k], r = coarseOn[k] ? E.beadRadius : 0, M = beads.mesh.instanceMatrix.array, C = beads.mesh.instanceColor.array, P = beads.positions, RD = beads.radii;
      for (let a = 0; a < nA; a++) {
        const x = tpl[a * 3], y = tpl[a * 3 + 1], z = tpl[a * 3 + 2], i = k * nA + a, q = i * 16;
        const wx = nbRot[R] * x + nbRot[R + 1] * y + nbRot[R + 2] * z + nbT[T], wy = nbRot[R + 3] * x + nbRot[R + 4] * y + nbRot[R + 5] * z + nbT[T + 1], wz = nbRot[R + 6] * x + nbRot[R + 7] * y + nbRot[R + 8] * z + nbT[T + 2];
        M[q] = r; M[q + 5] = r; M[q + 10] = r; M[q + 12] = wx; M[q + 13] = wy; M[q + 14] = wz; M[q + 15] = 1;
        P[i * 3] = wx; P[i * 3 + 1] = wy; P[i * 3 + 2] = wz; RD[i] = r;
        C[i * 3] = nbCol[a * 3] * s; C[i * 3 + 1] = nbCol[a * 3 + 1] * s; C[i * 3 + 2] = nbCol[a * 3 + 2] * s;
      }
      beads.mesh.instanceMatrix.addUpdateRange(k * nA * 16, nA * 16); beads.mesh.instanceMatrix.needsUpdate = true;
      beads.mesh.instanceColor.addUpdateRange(k * nA * 3, nA * 3); beads.mesh.instanceColor.needsUpdate = true;
    };
    // the wrapped DNA: one tube mesh (already in this scene's axes), a copy per nucleosome
    const wm = new THREE.InstancedMesh(pkg.geometry('nbwrap'), std(0xffffff, { r: 0.82 }), CAP);
    wm.frustumCulled = false; wm.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6000); wm.count = nCopy;
    const wrapMat = new Float32Array(CAP * 16);   // the true matrices (a hidden copy has zeros in the mesh)
    const writeWrap = k => {
      const R = k * 9, T = k * 3, s = nbShade[k];
      M4.set(nbRot[R], nbRot[R + 1], nbRot[R + 2], nbT[T], nbRot[R + 3], nbRot[R + 4], nbRot[R + 5], nbT[T + 1], nbRot[R + 6], nbRot[R + 7], nbRot[R + 8], nbT[T + 2], 0, 0, 0, 1);
      M4.toArray(wrapMat, k * 16);
      if (coarseOn[k]) wm.instanceMatrix.array.set(wrapMat.subarray(k * 16, k * 16 + 16), k * 16); else { M4b.makeScale(0, 0, 0); M4b.toArray(wm.instanceMatrix.array, k * 16); }
      wm.setColorAt(k, cc.setRGB(tint[0] * s, tint[1] * s, tint[2] * s));
      wm.instanceMatrix.needsUpdate = true; wm.instanceColor.needsUpdate = true;
    };
    const writeCopy = k => { writeBeads(k); writeWrap(k); };
    for (let k = 0; k < BAKED; k++) { coarseOn[k] = 1; writeCopy(k); }
    reg('nbwrap', wm);
    // the linker tubes: the package's geometry with an index buffer of our own, so that the tube of a link drawn as atoms can be cut out (ranges from the bake)
    const g0 = pkg.geometry('nblinkers'), fullIdx = g0.index.array, linkGeo = new THREE.BufferGeometry();
    for (const nm of Object.keys(g0.attributes)) linkGeo.setAttribute(nm, g0.attributes[nm]);
    const dynIdx = new fullIdx.constructor(fullIdx.length); dynIdx.set(fullIdx);
    linkGeo.setIndex(new THREE.BufferAttribute(dynIdx, 1)); linkGeo.index.setUsage(THREE.DynamicDrawUsage);
    const lm = std(0xffffff, { r: 0.82 }); lm.vertexColors = true;
    reg('nblinkers', new THREE.Mesh(linkGeo, lm));
    neighbourInfo = { copies: BAKED, beadsPerCopy: nA, spheres: BAKED * nA, impostorTriangles: BAKED * nA * 2 };

    // ---- the atom form ----
    const lpts = A('nbl:pts');
    // the links: the package's own first (both ends are baked copies; `a`, `b` are copy indices, `off`, `n` the path in nbl:pts, `i0`, `i1` the tube's range in the index buffer), then the
    // ones tiles bring (`tile: true`, handed out by LINKS slot; the path comes from the tiles' link points, see below)
    const LINKS = E.chain.links.map(L => ({ ...L, hidden: false })), nBakedLinks = LINKS.length, freeLinks = [];
    // the template: everything of a copy that does not move (static), and the tails (sway)
    const stat = [[A('dna:core:pos'), A('dna:core:r'), A('dna:core:col')], ...E.histones.map(h => [A(`hist:${h}:pos`), E.beadRadius, A(`hist:${h}:col`)]), [A('arg:pos'), A('arg:r'), A('arg:col')], [A('h1:pos'), E.beadRadius, A('h1:col')]];
    const nS = stat.reduce((q, [p]) => q + p.length / 3, 0), sPos = new Float32Array(nS * 3), sRad = new Float32Array(nS), sCol = new Float32Array(nS * 3);
    { let i = 0; for (const [p, r, cl] of stat) for (let a = 0; a < p.length / 3; a++, i++) { sPos.set(p.subarray(a * 3, a * 3 + 3), i * 3); sRad[i] = typeof r === 'number' ? r : r[a]; sCol.set(cl.subarray(a * 3, a * 3 + 3), i * 3); } }
    const nT2 = nT, tIdx = new Uint8Array(nT2); let nTails = 0;
    for (let i = 0; i < nT2; i++) { if (i && tf[i] < tf[i - 1]) nTails++; tIdx[i] = nTails; } nTails++;
    // the reach of a copy: the farthest sphere surface from its origin (tails swaying included), so the distance to the copy's surface is never overstated
    let reach = 0;
    for (let i = 0; i < nS; i++) reach = Math.max(reach, Math.hypot(sPos[i * 3], sPos[i * 3 + 1], sPos[i * 3 + 2]) + sRad[i]);
    for (let i = 0; i < nT2; i++) reach = Math.max(reach, Math.hypot(tpos[i * 3], tpos[i * 3 + 1], tpos[i * 3 + 2]) + tf[i] * 1.8 + E.tailRadius);
    // the atom slots: room for SLOT_CAP copies in atom form at once (memory), and for the link atoms of the links between them
    const statSet = createImpostorSpheres({ count: SLOT_CAP * nS, positions: new Float32Array(SLOT_CAP * nS * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    const tailSet = createImpostorSpheres({ count: SLOT_CAP * nT2, positions: new Float32Array(SLOT_CAP * nT2 * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    const linkCap = Math.max(LINK_ATOM_CAP, LINKS.reduce((q, L) => q + Math.ceil((L.n - 1) * LINK_ATOMS_PER_BP), 0));
    const linkSet = createImpostorSpheres({ count: linkCap, positions: new Float32Array(linkCap * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    statSet.mesh.count = 0; tailSet.mesh.count = 0; linkSet.mesh.count = 0;
    reg('nbatoms', statSet.mesh); reg('nbtails', tailSet.mesh); reg('nblatoms', linkSet.mesh);
    const linksOf = Array.from({ length: CAP }, () => []);
    LINKS.forEach((L, li) => { linksOf[L.a].push(li); linksOf[L.b].push(li); });
    // sphere i of a set: centre, radius (matrix and the arrays the picking test reads)
    const put = (set, i, x, y, z, r) => {
      const m = set.mesh.instanceMatrix.array, q = i * 16;
      m[q] = r; m[q + 5] = r; m[q + 10] = r; m[q + 12] = x; m[q + 13] = y; m[q + 14] = z; m[q + 15] = 1;
      set.positions[i * 3] = x; set.positions[i * 3 + 1] = y; set.positions[i * 3 + 2] = z; set.radii[i] = r;
    };
    const range = (set, first, n, colours) => {
      set.mesh.instanceMatrix.addUpdateRange(first * 16, n * 16); set.mesh.instanceMatrix.needsUpdate = true;
      if (colours) { set.mesh.instanceColor.addUpdateRange(first * 3, n * 3); set.mesh.instanceColor.needsUpdate = true; }
    };
    // the link atoms, made once per link: dnaAlong along the link's path (the points are base pair origins, 0.34 nm apart), without its first and last pair (the wrapped pairs of the copies)
    // The generator is NOT in this file's static imports (the guard in nucleosome.test.js keeps the level's bundle free of generators): it is loaded on demand, by
    // import(), the first time a copy is built, as its own small chunk. Until it has arrived the links stay tubes; `ready` resolves when it is there.
    let dnaKit = null;
    const ready = import('../../kit/dna.js').then(m => { dnaKit = m; dirty = true; });
    const linkAtoms = new Map();
    const getLink = li => {
      const { dnaAlong, pathFromPoints, randomSequence, PARAMS } = dnaKit;
      let r = linkAtoms.get(li); if (r) return r;
      const L = LINKS[li], pts = [], src = L.path || lpts, off = L.path ? 0 : L.off;
      for (let j = 0; j < L.n; j++) pts.push([src[(off + j) * 3] / 10, src[(off + j) * 3 + 1] / 10, src[(off + j) * 3 + 2] / 10]);
      const path = pathFromPoints(pts), rise = PARAMS.rise, n = Math.max(2, Math.floor((path.length - 2 * rise) / rise));
      const { atoms } = dnaAlong(path, { seq: randomSequence(n, `nucleosome-link-${ids[L.a]}-${ids[L.b]}`), s0: rise }).atoms();
      const pos = new Float32Array(atoms.length * 3), rad = new Float32Array(atoms.length), col = new Float32Array(atoms.length * 3);
      atoms.forEach((a, i) => {
        pos.set([a.p[0] * 10, a.p[1] * 10, a.p[2] * 10], i * 3); rad[i] = a.r * 10;
        const g = a.part === 'base' ? 'ATGC'[['A', 'T', 'G', 'C'].indexOf(a.base)] : (a.part === 'phosphate' ? 'phosphate' : 'sugar') + (a.strand + 1);
        col.set(atomShade(E.colors[g], a.el, LINK_OCC), i * 3);
      });
      r = { n: atoms.length, pos, rad, col };
      linkAtoms.set(li, r); return r;
    };
    // sizes and the budget
    const nImp = [...['entry', 'core', 'exit'].map(q => A(`dna:${q}:pos`).length / 3), ...E.histones.map(h => A(`hist:${h}:pos`).length / 3), nT, nM, A('arg:pos').length / 3, A('h1:pos').length / 3].reduce((q, v) => q + v, 0);
    const plus1Tri = nImp * 2, atomTri0 = (nS + nT2) * 2, coarseTri = nA * 2, estLinkSph = LINKS.reduce((q, L) => q + (L.n - 1) * LINK_ATOMS_PER_BP, 0);
    const atomTri = atomTri0 + Math.round(2 * estLinkSph / Math.max(1, BAKED));   // what the detail group counts for a copy: its atoms and its share of the link atoms
    // ---- the state ----
    const desired = new Uint8Array(CAP).fill(1);             // the pixel rule wants atoms here (detail.js level 0)
    const slotOf = new Int32Array(CAP).fill(-1), slotCopy = new Int32Array(SLOT_CAP).fill(-1), slotPh = [];
    const active = [];                                       // links drawn as atoms, in the pool's order
    let used = 0, linkSphereCount = 0, capped = false, dirty = true, hasCam = false, cx = 0, cy = 0, cz = 0, lastBudget = 0, tailsDirty = false, selCount = 0, shownCount = nCopy, desiredCount = nCopy, slotCapped = false, tilesCapped = false, hiddenCount = 0, groupDirty = false, tubesDirty = true;
    const setCoarse = (k, shown) => { const on = shown ? 1 : 0; if (coarseOn[k] === on) return; coarseOn[k] = on; writeCopy(k); tubesDirty = true; };
    const fillSlot = (s, k) => {
      const R = k * 9, T = k * 3, sh = nbShade[k], base = s * nS, cols = statSet.mesh.instanceColor.array;
      const r0 = nbRot[R], r1 = nbRot[R + 1], r2 = nbRot[R + 2], r3 = nbRot[R + 3], r4 = nbRot[R + 4], r5 = nbRot[R + 5], r6 = nbRot[R + 6], r7 = nbRot[R + 7], r8 = nbRot[R + 8];
      for (let a = 0; a < nS; a++) {
        const x = sPos[a * 3], y = sPos[a * 3 + 1], z = sPos[a * 3 + 2], i = base + a;
        put(statSet, i, r0 * x + r1 * y + r2 * z + nbT[T], r3 * x + r4 * y + r5 * z + nbT[T + 1], r6 * x + r7 * y + r8 * z + nbT[T + 2], sRad[a]);
        cols[i * 3] = sCol[a * 3] * sh; cols[i * 3 + 1] = sCol[a * 3 + 1] * sh; cols[i * 3 + 2] = sCol[a * 3 + 2] * sh;
      }
      range(statSet, base, nS, true);
      const tc = tailSet.mesh.instanceColor.array, tb = s * nT2;
      for (let i = 0; i < nT2; i++) { tc[(tb + i) * 3] = tcol[i * 3] * sh; tc[(tb + i) * 3 + 1] = tcol[i * 3 + 1] * sh; tc[(tb + i) * 3 + 2] = tcol[i * 3 + 2] * sh; }
      tailSet.mesh.instanceColor.needsUpdate = true;
      slotPh[s] = tailPhases(variation('nucleosome', ids[k], 1).tailSeed, nTails);
    };
    const clearSlot = s => {
      const base = s * nS; for (let a = 0; a < nS; a++) { const q = (base + a) * 16; statSet.mesh.instanceMatrix.array[q] = 0; statSet.mesh.instanceMatrix.array[q + 5] = 0; statSet.mesh.instanceMatrix.array[q + 10] = 0; statSet.radii[base + a] = 0; }
      range(statSet, base, nS, false);
      const tb = s * nT2; for (let i = 0; i < nT2; i++) { const q = (tb + i) * 16; tailSet.mesh.instanceMatrix.array[q] = 0; tailSet.mesh.instanceMatrix.array[q + 5] = 0; tailSet.mesh.instanceMatrix.array[q + 10] = 0; tailSet.radii[tb + i] = 0; }
      tailSet.mesh.instanceMatrix.needsUpdate = true;
    };
    const updateTails = tp => {
      const m = tailSet.mesh;
      for (let s = 0; s < used; s++) {
        const k = slotCopy[s]; if (k < 0) continue;
        const R = k * 9, T = k * 3, ph = slotPh[s], base = s * nT2;
        for (let i = 0; i < nT2; i++) {
          const f = tf[i], p = tph[i] + ph[tIdx[i]];
          const x = tpos[i * 3] + f * Math.sin(0.9 * tp + p), y = tpos[i * 3 + 1] + f * Math.sin(0.7 * tp + p * 1.7 + 1), z = tpos[i * 3 + 2] + f * Math.sin(0.8 * tp + p * 0.6 + 2);
          put(tailSet, base + i, nbRot[R] * x + nbRot[R + 1] * y + nbRot[R + 2] * z + nbT[T], nbRot[R + 3] * x + nbRot[R + 4] * y + nbRot[R + 5] * z + nbT[T + 1], nbRot[R + 6] * x + nbRot[R + 7] * y + nbRot[R + 8] * z + nbT[T + 2], E.tailRadius);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    };
    const rewriteLinks = () => {
      let at = 0;
      for (const li of active) {
        const L = LINKS[li], D = getLink(li), sh = (nbShade[L.a] + nbShade[L.b]) / 2, cl = linkSet.mesh.instanceColor.array;
        for (let a = 0; a < D.n; a++, at++) {
          if (at >= linkSet.count) return;
          put(linkSet, at, D.pos[a * 3], D.pos[a * 3 + 1], D.pos[a * 3 + 2], D.rad[a]);
          cl[at * 3] = D.col[a * 3] * sh; cl[at * 3 + 1] = D.col[a * 3 + 1] * sh; cl[at * 3 + 2] = D.col[a * 3 + 2] * sh;
        }
      }
      for (let i = at; i < linkSphereCount; i++) linkSet.radii[i] = 0;   // spheres left over from before: not drawn (mesh.count) and not pickable
      linkSphereCount = at; linkSet.mesh.count = at;
      if (at) { range(linkSet, 0, at, true); }
    };
    const rewriteTubes = () => {
      let at = 0, cur = 0;
      for (let li = 0; li < nBakedLinks; li++) {
        if (!LINKS[li].hidden) continue;
        const { i0, i1 } = LINKS[li];
        dynIdx.set(fullIdx.subarray(cur, i0), at); at += i0 - cur; cur = i1;
      }
      dynIdx.set(fullIdx.subarray(cur), at); at += fullIdx.length - cur;
      linkGeo.setDrawRange(0, at); linkGeo.index.needsUpdate = true;
    };

    // ---- the tile chain (step 2c2) ----
    // The chain past the baked 64 nm sphere, and the 92 nucleosomes the chromatin level grew later inside it, come as tiles (levels/instances.js asks levels/genWorker.js, which runs
    // levels/nucleosome/tileGen.js: every nucleosome whose centre is in a 40 nm tile, and the pieces of the chain's links inside it). A tile's copies are added to the same dense arrays as the baked
    // ones and drawn by the same code (coarse beads, wrap tube, atom form by the pixel rule, link atoms); a nucleosome the bake already holds is never added twice (copyOfId).
    // The links: the chain's first `base.links` links are the baked ones (the bake's tube covers their part inside the 64 nm sphere, and their atoms exist when both copies are baked), so for
    // them a tile only adds the tube pieces outside the sphere; a later link is drawn entirely from tiles, as 2 nm tube pieces (an instanced cylinder per piece, 8 sides) and, once all its
    // points are here and both its copies are drawn as atoms, as atoms like the baked links. A link between a baked copy and a tile copy, or one that touches the sphere, stays a tube
    // (the baked tube cannot be cut).
    const CL = A('chain:link'), plus1Id = E.chain.field.plus1, baseLinks = E.chain.base ? E.chain.base.links : 0, SPHERE = E.chain.reach;
    const tileLinks = new Map();                             // chain link index -> its record
    const SEG_R = 10;                                        // a tube 2 nm across, as the baked ones (bake.js nbLinks.tube)
    const segGeo = new THREE.CylinderGeometry(SEG_R, SEG_R, 1, 8, 1, false);
    const segMat = std(new THREE.Color(tint[0] * LINK_SHADE_RT, tint[1] * LINK_SHADE_RT, tint[2] * LINK_SHADE_RT), { r: 0.82 });
    const segMesh = new THREE.InstancedMesh(segGeo, segMat, SEG_CAP);
    segMesh.frustumCulled = false; segMesh.count = 0; segMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    reg('nbtilelinks', segMesh);
    const tileState = new Map();                             // loaded tile key -> { ids: [chain ids of its copies], links: [chain link indices] }
    const attachCopy = (L, k) => { if (L.fromId === ids[k]) { L.a = k; linksOf[k].push(L.li); } if (L.toId === ids[k]) { L.b = k; linksOf[k].push(L.li); } };
    const tileLink = l => {
      let L = tileLinks.get(l); if (L) return L;
      const from = CL[l * 4] - 1, to = CL[l * 4 + 1] - 1, n = CL[l * 4 + 2];
      L = { tile: true, l, fromId: from, toId: to, n, a: -1, b: -1, parts: new Map(), path: null, ready: null, hidden: false, base: l < baseLinks, atomOK: from >= 0 && to >= 0 && n > 4, i0: 0, i1: 0, off: 0 };
      L.li = freeLinks.length ? freeLinks.pop() : LINKS.length; LINKS[L.li] = L; tileLinks.set(l, L);
      for (const id of [from, to]) { const k = copyOfId.get(id); if (id >= 0 && k !== undefined) attachCopy(L, k); }
      return L;
    };
    const dropTileLink = L => {
      for (const k of [L.a, L.b]) if (k >= 0) { const i = linksOf[k].indexOf(L.li); if (i >= 0) linksOf[k].splice(i, 1); }
      linkAtoms.delete(L.li); LINKS[L.li] = null; freeLinks.push(L.li); tileLinks.delete(L.l);
    };
    // all the link's points are here (the tiles that hold them), and none of a base link's lies in the sphere: its path and its atoms can be made
    const linkOK = L => {
      if (!L.tile) return true;
      if (L.ready !== null) return L.ready;
      let inside = 0; for (const p of L.parts.values()) inside += p.inside;
      if (!L.atomOK || inside !== L.n) return L.ready = false;
      const path = new Float32Array(L.n * 3);
      for (const p of L.parts.values()) path.set(p.pts.subarray((p.first - p.start) * 3, (p.first - p.start + p.inside) * 3), p.first * 3);
      if (L.base) for (let i = 0; i < L.n; i++) if (Math.hypot(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]) <= SPHERE) return L.ready = false;
      L.path = path; return L.ready = true;
    };
    // the tube pieces of the tile links (not those drawn as atoms), rewritten whole when anything changed (a few thousand matrices)
    const Q1b = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S2 = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0);
    let segCount = 0;
    // a tube is drawn only between copies that are drawn (coarse or atoms) and only when all its points are here, so that no piece stands alone (a free end needs only the copy at its other end)
    const drawnCopy = k => k >= 0 && (coarseOn[k] === 1 || slotOf[k] >= 0);
    const drawable = L => {
      let inside = 0; for (const p of L.parts.values()) inside += p.inside;
      if (inside !== L.n) return false;
      if (L.fromId < 0 && L.toId < 0) return false;
      return (L.fromId < 0 || drawnCopy(L.a)) && (L.toId < 0 || drawnCopy(L.b));
    };
    const rewriteSegments = () => {
      tubesDirty = false;
      const arr = segMesh.instanceMatrix.array; let n = 0;
      outer: for (const L of tileLinks.values()) {
        if (L.hidden || !drawable(L)) continue;
        for (const p of L.parts.values()) {
          const P = p.pts, m = P.length / 3; let prev = -1;
          for (let j = 0; j < m; j++) {
            if (!((p.start + j) % 3 === 0 || j === 0 || j === m - 1)) continue;
            if (prev >= 0) {
              const ax = P[prev * 3], ay = P[prev * 3 + 1], az = P[prev * 3 + 2], bx = P[j * 3], by = P[j * 3 + 1], bz = P[j * 3 + 2];
              if (!(L.base && Math.hypot(ax, ay, az) <= SPHERE && Math.hypot(bx, by, bz) <= SPHERE)) {
                if (n >= SEG_CAP) break outer;
                V1.set(bx - ax, by - ay, bz - az); const len = V1.length();
                if (len > 1e-6) { Q1b.setFromUnitVectors(UPY, V1.multiplyScalar(1 / len)); V2.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); S2.set(1, len, 1); M4.compose(V2, Q1b, S2); M4.toArray(arr, n * 16); n++; }
              }
            }
            prev = j;
          }
        }
      }
      segCount = n; segMesh.count = n; segMesh.instanceMatrix.needsUpdate = true;
    };
    // add a copy from a tile (the nucleosome's pose is in this scene's frame already)
    const addCopy = (id, rot, t, shade, kk) => {
      const k = nCopy++;
      ids[k] = id; nbRot.set(rot.subarray(kk * 9, kk * 9 + 9), k * 9); nbT.set(t.subarray(kk * 3, kk * 3 + 3), k * 3); nbShade[k] = shade;
      desired[k] = 1; slotOf[k] = -1; coarseOn[k] = 0; linksOf[k] = []; copyOfId.set(id, k);
      beads.mesh.count = nCopy * nA; wm.count = nCopy; nearGroup.count = nCopy;
      writeCopy(k);
      for (const L of tileLinks.values()) if (L.fromId === id || L.toId === id) attachCopy(L, k);
      return k;
    };
    const removeCopy = k => {
      for (const li of linksOf[k]) { const L = LINKS[li]; if (!L) continue; const o = L.a === k ? L.b : L.a; if (L.a === k) L.a = -1; if (L.b === k) L.b = -1; if (o >= 0) { const i = linksOf[o].indexOf(li); if (i >= 0) linksOf[o].splice(i, 1); } }
      linksOf[k] = [];
      if (slotOf[k] >= 0) { const s = slotOf[k]; clearSlot(s); slotCopy[s] = -1; slotOf[k] = -1; }
      copyOfId.delete(ids[k]);
      const last = nCopy - 1;
      if (k !== last) {
        ids[k] = ids[last]; nbRot.copyWithin(k * 9, last * 9, last * 9 + 9); nbT.copyWithin(k * 3, last * 3, last * 3 + 3); nbShade[k] = nbShade[last];
        desired[k] = desired[last]; coarseOn[k] = coarseOn[last]; slotOf[k] = slotOf[last]; if (slotOf[k] >= 0) slotCopy[slotOf[k]] = k;
        linksOf[k] = linksOf[last]; for (const li of linksOf[k]) { const L = LINKS[li]; if (L.a === last) L.a = k; if (L.b === last) L.b = k; }
        copyOfId.set(ids[k], k); writeCopy(k);
      }
      coarseOn[last] = 0; slotOf[last] = -1; linksOf[last] = []; ids[last] = -1; writeCopy(last);
      nCopy--; beads.mesh.count = nCopy * nA; wm.count = nCopy; nearGroup.count = nCopy;
    };
    const absorbTile = (key, t) => {
      const A_ = t.arrays, nid = A_['nuc:id'], st = { ids: [], links: [] };
      for (let q = 0; q < nid.length; q++) { if (copyOfId.has(nid[q]) || nCopy >= CAP) continue; addCopy(nid[q], A_['nuc:rot'], A_['nuc:t'], A_['nuc:shade'][q], q); st.ids.push(nid[q]); }
      const rec = A_['link:rec'], P = A_['link:pts'];
      for (let q = 0; q < rec.length; q += 7) {
        const l = rec[q], from = CL[l * 4] - 1, to = CL[l * 4 + 1] - 1;
        if (from === plus1Id || to === plus1Id) continue;                                  // the +1 nucleosome's own linkers are drawn by the package's scene
        if (l < baseLinks && bakedIds.has(from) && bakedIds.has(to)) continue;               // both ends baked: the bake draws it
        const L = tileLink(l), first = rec[q + 3], inside = rec[q + 4], off = rec[q + 5], stored = rec[q + 6];
        L.parts.set(key, { first, inside, start: first > 0 ? first - 1 : first, pts: P.slice(off * 3, (off + stored) * 3) }); L.ready = null; L.path = null;
        linkAtoms.delete(L.li); st.links.push(l);
      }
      tileState.set(key, st); dirty = true; groupDirty = true; tubesDirty = true;
    };
    const evictTile = key => {
      const st = tileState.get(key); if (!st) return;
      tileState.delete(key);
      for (const id of st.ids) { const k = copyOfId.get(id); if (k !== undefined && k >= BAKED) removeCopy(k); }
      for (const l of st.links) { const L = tileLinks.get(l); if (!L) continue; L.parts.delete(key); L.ready = null; L.path = null; linkAtoms.delete(L.li); if (!L.parts.size) dropTileLink(L); }
      dirty = true; groupDirty = true; tubesDirty = true;
    };

    // the tile store and the camera's tiles
    const LIMIT = chainLimit(A, SPHERE);
    const store = ctx.tileStore !== undefined ? ctx.tileStore : (ctx.tileWorker || typeof Worker !== 'undefined')
      ? createTileStore({ level: 'nucleosome', size: TILE_SIZE, maxBytes: TILE_STORE_BYTES, worker: ctx.tileWorker || null, limit: LIMIT, margin: 1 }) : null;
    let wanted = [], wantAt = [NaN, NaN, NaN], wantTile = '', wantReady = -1, camTile = keyOf(0, 0, 0), lastP = null, lastMs = 0, vel = [0, 0, 0], frames = 0, curSwitch = 1200;
    const limitBox = { min: LIMIT.min.map(v => v * TILE_SIZE), max: LIMIT.max.map(v => (v + 1) * TILE_SIZE) };
    const tileDist = key => { const [ix, iy, iz] = parseKey(key), dx = Math.max(ix * TILE_SIZE - cx, 0, cx - (ix + 1) * TILE_SIZE), dy = Math.max(iy * TILE_SIZE - cy, 0, cy - (iy + 1) * TILE_SIZE), dz = Math.max(iz * TILE_SIZE - cz, 0, cz - (iz + 1) * TILE_SIZE); return Math.hypot(dx, dy, dz); };
    const room = (need, key) => {
      while (CAP - nCopy < need) {
        let far = null, fd = -1; for (const k of tileState.keys()) { const d = tileDist(k); if (d > fd) { fd = d; far = k; } }
        if (far === null || fd <= tileDist(key)) return false;
        evictTile(far);
      }
      return true;
    };
    function tilesFrame(cam) {
      if (!store) return;
      frames++;
      const now = typeof performance !== 'undefined' ? performance.now() : 0, p = [cam.position.x, cam.position.y, cam.position.z];
      if (lastP) { const dt = (now - lastMs) / 1000; if (dt > 0 && dt < 0.5) for (let i = 0; i < 3; i++) vel[i] += ((p[i] - lastP[i]) / dt - vel[i]) * 0.3; else vel = [0, 0, 0]; }
      lastP = p; lastMs = now;
      const tk = keyOf(...tileOf(p, TILE_SIZE)), moved = Math.hypot(p[0] - wantAt[0], p[1] - wantAt[1], p[2] - wantAt[2]);
      camTile = tk;
      const rdy = store.stats().ready;
      if (tk !== wantTile || !(moved < 60) || rdy !== wantReady || frames % 30 === 0) {
        wantTile = tk; wantAt = p; wantReady = rdy;
        wanted = tilesNeeded({ pos: p, radius: Math.min(curSwitch, TILE_REACH) + TILE_SIZE, size: TILE_SIZE, velocity: vel, lookAhead: 0.6, bounds: limitBox });
        store.want(wanted);
      }
      for (const key of [...tileState.keys()]) if (!store.ready(key)) evictTile(key);   // the store let it go
      let n = 0, full = false;
      for (const key of wanted) {
        if (tileState.has(key) || !store.ready(key)) continue;
        const t = store.get(key); if (!t) continue;
        const nid = t.arrays['nuc:id']; let need = 0; for (let q = 0; q < nid.length; q++) if (!copyOfId.has(nid[q])) need++;
        if (!room(need, key)) { full = true; break; }
        absorbTile(key, t);
        if (++n >= MAX_ABSORB) break;
      }
      if (full !== tilesCapped) { tilesCapped = full; dirty = true; }   // tiles that are built but have no room: the demand says so (cap group)
    }

    // choose the atom copies: the pixel rule's (desired) nearest first while the impostor triangles fit in the budget. The coarse form comes first, nearest first, for as many copies as fit in
    // COARSE_SHARE of the budget (a copy beyond that is not drawn; the cap group below then says the demand is not met); the atom copies are chosen from those.
    const dist = k => Math.max(0, Math.hypot(nbT[k * 3] - cx, nbT[k * 3 + 1] - cy, nbT[k * 3 + 2] - cz) - reach);
    function reselect() {
      dirty = false;
      if (!hasCam) return;
      const budget = detail.getBudget().triangles, dk = new Float64Array(nCopy), all = [];
      for (let k = 0; k < nCopy; k++) { dk[k] = dist(k); all.push(k); }
      all.sort((p, q) => dk[p] - dk[q]);
      const coarseN = Math.min(nCopy, Math.floor(Math.max(0, budget * COARSE_SHARE - plus1Tri) / coarseTri)), shown = new Uint8Array(nCopy);
      for (let i = 0; i < coarseN; i++) shown[all[i]] = 1;
      hiddenCount = nCopy - coarseN; shownCount = coarseN;
      const order = all.filter(k => desired[k] && shown[k]);
      desiredCount = order.length;
      const sel = new Uint8Array(nCopy), links = []; let tris = plus1Tri + coarseN * coarseTri, ls = 0, n = 0;
      for (const k of order) {
        let addS = 0; const nl = [];
        for (const li of linksOf[k]) { const L = LINKS[li], o = L.a === k ? L.b : L.a; if (dnaKit && o >= 0 && sel[o] && linkOK(L)) { nl.push(li); addS += getLink(li).n; } }
        if (tris + atomTri0 - coarseTri + 2 * addS > budget || ls + addS > linkSet.count || n >= SLOT_CAP) break;
        sel[k] = 1; n++; tris += atomTri0 - coarseTri + 2 * addS; ls += addS; links.push(...nl);
      }
      slotCapped = n >= SLOT_CAP && order.length > n && tris + atomTri0 - coarseTri <= budget;
      capped = order.length > n || hiddenCount > 0 || tilesCapped; selCount = n;
      capGroup.triangles[0] = slotCapped || hiddenCount > 0 || tilesCapped ? budget + 1 : 0;   // the demand of what could not be drawn for lack of room (atom slots, the coarse share, tile copies)
      // the copies that leave, then the ones that arrive
      let changed = false;
      for (let s = 0; s < used; s++) { const k = slotCopy[s]; if (k >= 0 && !sel[k]) { clearSlot(s); slotCopy[s] = -1; slotOf[k] = -1; changed = true; } }
      for (let k = 0; k < nCopy; k++) {
        if (!sel[k] || slotOf[k] >= 0) continue;
        let s = 0; while (s < used && slotCopy[s] >= 0) s++;
        if (s === used) used++;
        slotCopy[s] = k; slotOf[k] = s; fillSlot(s, k); changed = true; tailsDirty = true;
      }
      for (let k = 0; k < nCopy; k++) setCoarse(k, shown[k] && !sel[k]);
      while (used && slotCopy[used - 1] < 0) used--;
      statSet.mesh.count = used * nS; tailSet.mesh.count = used * nT2;
      const want = new Set(links);
      let linksChanged = want.size !== active.length || active.some(li => !want.has(li) || !LINKS[li]);
      if (changed || linksChanged) {
        active.length = 0; for (const li of [...want].sort((p, q) => p - q)) active.push(li);
        for (const L of LINKS) if (L) L.hidden = false;
        for (const li of active) LINKS[li].hidden = true;
        rewriteLinks(); rewriteTubes(); tubesDirty = true;
      }
      if (changed) updateTails(lastT || 0);
    }
    // the group of the copies: detail.js reads `count` and `positions` each frame; a changed set starts it afresh (its hysteresis is by index)
    const nearGroup = {
      name: `nucleosome:${++builtCount}:atoms`, count: nCopy, positions: nbT, radius: reach, featureSize: ATOM_FEATURE,
      thresholds: (fov, viewPx) => { const t = switchDistance(ATOM_FEATURE, ERROR_PX_ATOMS, fov, viewPx); curSwitch = t; return [t]; },
      triangles: [atomTri, coarseTri],
      apply(lods) { for (let k = 0; k < nCopy; k++) desired[k] = lods[k] === 0 ? 1 : 0; dirty = true; reselect(); },
    };
    const fixedGroup = { name: `nucleosome:${builtCount}:plus1`, count: 1, positions: new Float32Array(3), radius: 0, thresholds: [Infinity], triangles: [plus1Tri] };
    // what could not be drawn for lack of room (atom slots or the coarse share of the budget) is demand the budget does not cover: this group makes detail.overBudget say so
    const capGroup = { name: `nucleosome:${builtCount}:cap`, count: 1, positions: new Float32Array(3), radius: 0, thresholds: [Infinity], triangles: [0] };
    // the camera's reach follows the tiles that are built (nav.bounds, engine/freecam.js reads it every frame): the box of finished tiles round the camera's, minus one ring (the camera's own tile when there is none); until the first box exists,
    // the package's own sphere
    const nav = place && place.nav, usingBounds = !!(store && nav);
    if (usingBounds) {
      nav.staticBounds = nav.staticBounds || nav.bounds;
      // (not store.followBounds: when there is no box with a built ring round it, the camera is held in its own tile, not in an older box somewhere else)
      let seen = false;
      Object.defineProperty(nav, 'bounds', { enumerable: true, configurable: true, get() {
        const b = store.bounds(camTile); if (b) { seen = true; return b; }
        return seen ? tileBox(camTile, TILE_SIZE) : nav.staticBounds;
      } });
    }
    near = {
      groups: [nearGroup, fixedGroup, capGroup], ready, reach, atomTri, atomTri0, coarseTri, plus1Tri, slots: SLOT_CAP, idOf: k => ids[k], perCopy: { static: nS, tails: nT2, spheres: nS + nT2 }, baked: BAKED, capacity: CAP,
      tiles: store ? { store, size: TILE_SIZE, limit: LIMIT, loaded: () => [...tileState.keys()], wanted: () => wanted.slice(), frame: tilesFrame, copyOfId, links: () => tileLinks, drawable: L => !L.hidden && drawable(L), segments: () => segCount, bounds: () => (usingBounds ? nav.bounds : null), usingBounds } : null,
      view(cam) {
        cx = cam.position.x; cy = cam.position.y; cz = cam.position.z; hasCam = true;
        const b = detail.getBudget().triangles; if (b !== lastBudget) { lastBudget = b; dirty = true; }
        tilesFrame(cam);
        if (groupDirty) { groupDirty = false; desired.fill(1, 0, nCopy); nearGroup.count = nCopy; if (owner) detail.register(nearGroup, owner); }
        if (dirty || capped) reselect();
        if (tubesDirty) rewriteSegments();
      },
      sway(tp) { if (used) updateTails(tp); tailsDirty = false; },
      refreshTails() { if (tailsDirty) { updateTails(lastT || 0); tailsDirty = false; } },
      dispose() { if (store) store.dispose(); if (usingBounds && Object.getOwnPropertyDescriptor(nav, 'bounds').get) Object.defineProperty(nav, 'bounds', { value: nav.staticBounds, writable: true, enumerable: true, configurable: true }); },
      state: () => ({
        atomCopies: Array.from(slotCopy.subarray(0, used)).filter(k => k >= 0), desired: desiredCount, capped, linkAtoms: linkSphereCount, activeLinks: active.slice(), copies: nCopy, shown: shownCount, hidden: hiddenCount, slotCapped, tilesCapped,
        tileCopies: nCopy - BAKED, tilesLoaded: tileState.size, tileLinks: tileLinks.size, segments: segCount, tiles: store ? store.stats() : null,
        triangles: plus1Tri + (shownCount - selCount) * coarseTri + selCount * atomTri0 + 2 * linkSphereCount,
      }),
    };
  }

  // ----- parts -----
  const parts = [];
  for (const p of pkg.manifest.parts) {
    const part = { id: p.id, name: p.name };
    if (p.body) part.body = p.body;
    part.sources = p.sources; part.text = p.text;
    part.objects = p.objects.map(n => { const o = byName.get(n); if (!o) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${n} that is not built`); return o; });
    if (p.noFade) part.noFade = true;
    parts.push(part);
  }

  // ----- time -----
  const [b0] = E.steps.breath, BR = E.breath, bref = A('breath:ref'), bpos = A('breath:pos'), nB = bref.length / 2, K = E.poses;
  const wAt = u => {
    if (u <= BR[0][0]) return BR[0][1];
    for (let k = 1; k < BR.length; k++) if (u <= BR[k][0]) return BR[k - 1][1] + (BR[k][1] - BR[k - 1][1]) * smooth((u - BR[k - 1][0]) / (BR[k][0] - BR[k - 1][0]));
    return BR[BR.length - 1][1];
  };
  const cur = new Float32Array(nT * 3);
  let lastT = NaN, lastW = NaN;
  function update(t) {
    const tp = t || 0;
    if (tp === lastT) { if (near) near.refreshTails(); return; }
    lastT = tp;
    // tails: a smooth sway that grows towards the free end (formula as kit/nucleosome.js tailOffset, in the scene's own axes)
    for (let i = 0; i < nT; i++) {
      const f = tf[i], ph = tph[i], x = tpos[i * 3] + f * Math.sin(0.9 * tp + ph), y = tpos[i * 3 + 1] + f * Math.sin(0.7 * tp + ph * 1.7 + 1), z = tpos[i * 3 + 2] + f * Math.sin(0.8 * tp + ph * 0.6 + 2);
      cur[i * 3] = x; cur[i * 3 + 1] = y; cur[i * 3 + 2] = z;
      tails.setSphere(i, x, y, z);
    }
    tails.update();
    for (let k = 0; k < nM; k++) {
      const b = mref[k]; marks.setSphere(k, cur[b * 3] + moff[k * 3], cur[b * 3 + 1] + moff[k * 3 + 1], cur[b * 3 + 2] + moff[k * 3 + 2]);
    }
    marks.update();
    // breathing: only in the last step; w from the schedule, the pose by linear interpolation between the two nearest baked poses
    const w = tp >= b0 ? wAt(tp - b0) : 0;
    if (w !== lastW) {
      lastW = w;
      const x = w * (K - 1), k0 = Math.min(K - 2, Math.floor(x)), f = x - k0;
      for (let j = 0; j < nB; j++) {
        const o0 = (k0 * nB + j) * 3, o1 = ((k0 + 1) * nB + j) * 3, g = bref[j * 2], idx = bref[j * 2 + 1], d = g === 0 ? dna.entry : g === 1 ? dna.core : dna.exit;
        d.s.setSphere(idx, bpos[o0] + (bpos[o1] - bpos[o0]) * f, bpos[o0 + 1] + (bpos[o1 + 1] - bpos[o0 + 1]) * f, bpos[o0 + 2] + (bpos[o1 + 2] - bpos[o0 + 2]) * f);
      }
      dna.core.s.update(); dna.exit.s.update(); dna.entry.s.update();
    }
    if (near) near.sway(tp);
  }
  update(0);
  const built = {
    root, parts, update, setLayer() {},
    view(cam) { near.view(cam); },
    dispose() { for (const g of near.groups) detail.unregister(g.name); near.dispose(); },
    info: { manifest: pkg.manifest, neighbours: neighbourInfo, near },
  };
  owner = built;
  for (const g of near.groups) detail.register(g, built);
  detail.addProbe('nucleosome', () => near.state());
  return built;
}
