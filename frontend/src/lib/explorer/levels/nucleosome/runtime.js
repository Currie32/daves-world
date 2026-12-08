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

const ATOM_FEATURE = 3.4;   // units: a DNA atom is 0.34 nm across; it is the feature that decides the switch (4 px, kit/lod.js ERROR_PX_ATOMS, an owner decision)
const LINK_OCC = 0.45;     // occlusion assumed for linker atoms made at run time: chosen so their mean luminance matches the +1 nucleosome's own entry linker atoms (0.18 with the occlusion computed at bake time; 0.2 gave 0.31, too light)
const LINK_ATOMS_PER_BP = 43;   // upper estimate of atoms per base pair, for the capacity of the linker atom set (the DNA level has 41)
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

export function build(ctx, pkg) {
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
  let neighbourInfo = null, near = null;
  const tint = E.chain.dnaTint, nbRot = A('nb:rot'), nbT = A('nb:t'), nbShade = A('nb:shade'), nbCol = A('nb:col'), nCopy = nbShade.length;
  const M4b = new THREE.Matrix4();
  {
    const hp = E.histones.map(h => A(`hist:${h}:pos`)), nA = hp.reduce((s, p) => s + p.length / 3, 0);
    const tpl = new Float32Array(nA * 3); let o = 0;
    for (const p of hp) { tpl.set(p, o); o += p.length; }
    const pos = new Float32Array(nCopy * nA * 3), cols = [], c = new THREE.Color();
    for (let k = 0; k < nCopy; k++) {
      const R = k * 9, T = k * 3, s = nbShade[k];
      for (let a = 0; a < nA; a++) {
        const x = tpl[a * 3], y = tpl[a * 3 + 1], z = tpl[a * 3 + 2], d = (k * nA + a) * 3;
        pos[d] = nbRot[R] * x + nbRot[R + 1] * y + nbRot[R + 2] * z + nbT[T];
        pos[d + 1] = nbRot[R + 3] * x + nbRot[R + 4] * y + nbRot[R + 5] * z + nbT[T + 1];
        pos[d + 2] = nbRot[R + 6] * x + nbRot[R + 7] * y + nbRot[R + 8] * z + nbT[T + 2];
        cols.push(c.fromArray(nbCol, a * 3).multiplyScalar(s).clone());
      }
    }
    const beads = createImpostorSpheres({ count: nCopy * nA, positions: pos, radii: E.beadRadius, colors: cols, roughness: ROUGH });
    reg('nbbeads', beads.mesh);
    // the wrapped DNA: one tube mesh (already in this scene's axes), a copy per nucleosome
    const wm = new THREE.InstancedMesh(pkg.geometry('nbwrap'), std(0xffffff, { r: 0.82 }), Math.max(1, nCopy));
    wm.frustumCulled = false; wm.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2000);
    for (let k = 0; k < nCopy; k++) {
      const R = k * 9, T = k * 3;
      M4.set(nbRot[R], nbRot[R + 1], nbRot[R + 2], nbT[T], nbRot[R + 3], nbRot[R + 4], nbRot[R + 5], nbT[T + 1], nbRot[R + 6], nbRot[R + 7], nbRot[R + 8], nbT[T + 2], 0, 0, 0, 1);
      wm.setMatrixAt(k, M4); wm.setColorAt(k, c.setRGB(tint[0] * nbShade[k], tint[1] * nbShade[k], tint[2] * nbShade[k]));
    }
    wm.instanceMatrix.needsUpdate = true; if (wm.instanceColor) wm.instanceColor.needsUpdate = true;
    reg('nbwrap', wm);
    const wrapMat = Float32Array.from(wm.instanceMatrix.array);   // the true matrices (a hidden copy has zeros in the mesh)
    // the linker tubes: the package's geometry with an index buffer of our own, so that the tube of a link drawn as atoms can be cut out (ranges from the bake)
    const g0 = pkg.geometry('nblinkers'), fullIdx = g0.index.array, linkGeo = new THREE.BufferGeometry();
    for (const nm of Object.keys(g0.attributes)) linkGeo.setAttribute(nm, g0.attributes[nm]);
    const dynIdx = new fullIdx.constructor(fullIdx.length); dynIdx.set(fullIdx);
    linkGeo.setIndex(new THREE.BufferAttribute(dynIdx, 1)); linkGeo.index.setUsage(THREE.DynamicDrawUsage);
    const lm = std(0xffffff, { r: 0.82 }); lm.vertexColors = true;
    reg('nblinkers', new THREE.Mesh(linkGeo, lm));
    neighbourInfo = { copies: nCopy, beadsPerCopy: nA, spheres: nCopy * nA, impostorTriangles: beads.triangles };

    // ---- the atom form ----
    const LINKS = E.chain.links, lpts = A('nbl:pts'), IDS = E.chain.ids;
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
    const statSet = createImpostorSpheres({ count: nCopy * nS, positions: new Float32Array(nCopy * nS * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    const tailSet = createImpostorSpheres({ count: nCopy * nT2, positions: new Float32Array(nCopy * nT2 * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    // the capacity of the linker atom set: every link's base pairs at the upper estimate
    const linkCap = LINKS.reduce((q, L) => q + Math.ceil((L.n - 1) * LINK_ATOMS_PER_BP), 0);
    const linkSet = createImpostorSpheres({ count: Math.max(1, linkCap), positions: new Float32Array(Math.max(1, linkCap) * 3), radii: 0, colors: 0xffffff, roughness: ROUGH });
    statSet.mesh.count = 0; tailSet.mesh.count = 0; linkSet.mesh.count = 0;
    reg('nbatoms', statSet.mesh); reg('nbtails', tailSet.mesh); reg('nblatoms', linkSet.mesh);
    const linksOf = Array.from({ length: nCopy }, () => []);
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
      const L = LINKS[li], pts = [];
      for (let j = 0; j < L.n; j++) pts.push([lpts[(L.off + j) * 3] / 10, lpts[(L.off + j) * 3 + 1] / 10, lpts[(L.off + j) * 3 + 2] / 10]);
      const path = pathFromPoints(pts), rise = PARAMS.rise, n = Math.max(2, Math.floor((path.length - 2 * rise) / rise));
      const { atoms } = dnaAlong(path, { seq: randomSequence(n, `nucleosome-link-${IDS[L.a]}-${IDS[L.b]}`), s0: rise }).atoms();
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
    const atomTri = atomTri0 + Math.round(2 * estLinkSph / Math.max(1, nCopy));   // what the detail group counts for a copy: its atoms and its share of the link atoms
    // ---- the state ----
    const desired = new Uint8Array(nCopy).fill(1);           // the pixel rule wants atoms here (detail.js level 0)
    const slotOf = new Int32Array(nCopy).fill(-1), slotCopy = new Int32Array(nCopy).fill(-1), slotPh = [];
    const hiddenLink = new Uint8Array(LINKS.length);         // 1 = the link's tube is cut out
    const active = [];                                       // links drawn as atoms, in the pool's order
    let used = 0, linkSphereCount = 0, capped = false, dirty = true, hasCam = false, cx = 0, cy = 0, cz = 0, lastBudget = 0, tailsDirty = false, selCount = 0, desiredCount = nCopy;
    const setCoarse = (k, shown) => {
      const r = shown ? E.beadRadius : 0, off = k * nA;
      for (let a = 0; a < nA; a++) { const q = (off + a) * 16; beads.mesh.instanceMatrix.array[q] = r; beads.mesh.instanceMatrix.array[q + 5] = r; beads.mesh.instanceMatrix.array[q + 10] = r; beads.radii[off + a] = r; }
      beads.mesh.instanceMatrix.addUpdateRange(off * 16, nA * 16); beads.mesh.instanceMatrix.needsUpdate = true;
      if (shown) wm.instanceMatrix.array.set(wrapMat.subarray(k * 16, k * 16 + 16), k * 16); else { M4b.makeScale(0, 0, 0); M4b.toArray(wm.instanceMatrix.array, k * 16); }
      wm.instanceMatrix.needsUpdate = true;
    };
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
      slotPh[s] = tailPhases(variation('nucleosome', IDS[k], 1).tailSeed, nTails);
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
      for (let li = 0; li < LINKS.length; li++) {
        if (!hiddenLink[li]) continue;
        const { i0, i1 } = LINKS[li];
        dynIdx.set(fullIdx.subarray(cur, i0), at); at += i0 - cur; cur = i1;
      }
      dynIdx.set(fullIdx.subarray(cur), at); at += fullIdx.length - cur;
      linkGeo.setDrawRange(0, at); linkGeo.index.needsUpdate = true;
    };
    // choose the atom copies: the pixel rule's (desired) nearest first while the impostor triangles fit in the budget
    const dist = k => Math.max(0, Math.hypot(nbT[k * 3] - cx, nbT[k * 3 + 1] - cy, nbT[k * 3 + 2] - cz) - reach);
    function reselect() {
      dirty = false;
      if (!hasCam) return;
      const budget = detail.getBudget().triangles, order = [];
      for (let k = 0; k < nCopy; k++) if (desired[k]) order.push(k);
      desiredCount = order.length;
      const dk = new Float64Array(nCopy); for (const k of order) dk[k] = dist(k);
      order.sort((p, q) => dk[p] - dk[q]);
      const sel = new Uint8Array(nCopy), links = []; let tris = plus1Tri + nCopy * coarseTri, ls = 0, n = 0;
      for (const k of order) {
        let addS = 0; const nl = [];
        for (const li of linksOf[k]) { const o = LINKS[li].a === k ? LINKS[li].b : LINKS[li].a; if (dnaKit && sel[o]) { nl.push(li); addS += getLink(li).n; } }
        if (tris + atomTri0 - coarseTri + 2 * addS > budget || ls + addS > linkSet.count) break;
        sel[k] = 1; n++; tris += atomTri0 - coarseTri + 2 * addS; ls += addS; links.push(...nl);
      }
      capped = order.length > n; selCount = n;
      // the copies that leave, then the ones that arrive
      let changed = false;
      for (let s = 0; s < used; s++) { const k = slotCopy[s]; if (k >= 0 && !sel[k]) { clearSlot(s); slotCopy[s] = -1; slotOf[k] = -1; setCoarse(k, true); changed = true; } }
      for (let k = 0; k < nCopy; k++) {
        if (!sel[k] || slotOf[k] >= 0) continue;
        let s = 0; while (s < used && slotCopy[s] >= 0) s++;
        if (s === used) used++;
        slotCopy[s] = k; slotOf[k] = s; fillSlot(s, k); setCoarse(k, false); changed = true; tailsDirty = true;
      }
      while (used && slotCopy[used - 1] < 0) used--;
      statSet.mesh.count = used * nS; tailSet.mesh.count = used * nT2;
      const want = new Set(links);
      let linksChanged = want.size !== active.length || active.some(li => !want.has(li));
      if (changed || linksChanged) {
        active.length = 0; for (const li of [...want].sort((p, q) => p - q)) active.push(li);
        hiddenLink.fill(0); for (const li of active) hiddenLink[li] = 1;
        rewriteLinks(); rewriteTubes();
      }
      if (changed) updateTails(lastT || 0);
    }
    // for the software check only (not offered to users): ?detail=low holds the impostor triangles to the 400 k budget of plans/PLAN-complete-detail.md section 6
    if (typeof location !== 'undefined' && /[?&]detail=low\b/.test(location.search || '')) detail.setBudget({ triangles: 4e5, drawCalls: 100 });
    const nearGroup = {
      name: `nucleosome:${++builtCount}:atoms`, count: nCopy, positions: nbT, radius: reach, featureSize: ATOM_FEATURE,
      thresholds: (fov, viewPx) => [switchDistance(ATOM_FEATURE, ERROR_PX_ATOMS, fov, viewPx)],
      triangles: [atomTri, coarseTri],
      apply(lods) { for (let k = 0; k < nCopy; k++) desired[k] = lods[k] === 0 ? 1 : 0; dirty = true; reselect(); },
    };
    const fixedGroup = { name: `nucleosome:${builtCount}:plus1`, count: 1, positions: new Float32Array(3), radius: 0, thresholds: [Infinity], triangles: [plus1Tri] };
    near = {
      groups: [nearGroup, fixedGroup], ready, reach, atomTri, atomTri0, coarseTri, plus1Tri, slots: nCopy, perCopy: { static: nS, tails: nT2, spheres: nS + nT2 },
      view(cam) {
        cx = cam.position.x; cy = cam.position.y; cz = cam.position.z; hasCam = true;
        const b = detail.getBudget().triangles; if (b !== lastBudget) { lastBudget = b; dirty = true; }
        if (dirty || capped) reselect();
      },
      sway(tp) { if (used) updateTails(tp); tailsDirty = false; },
      refreshTails() { if (tailsDirty) { updateTails(lastT || 0); tailsDirty = false; } },
      state: () => ({ atomCopies: Array.from(slotCopy.subarray(0, used)).filter(k => k >= 0), desired: desiredCount, capped, linkAtoms: linkSphereCount, activeLinks: active.slice(), triangles: plus1Tri + (nCopy - selCount) * coarseTri + selCount * atomTri0 + 2 * linkSphereCount }),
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
    dispose() { for (const g of near.groups) detail.unregister(g.name); },
    info: { manifest: pkg.manifest, neighbours: neighbourInfo, near },
  };
  for (const g of near.groups) detail.register(g, built);
  detail.addProbe('nucleosome', () => near.state());
  return built;
}
