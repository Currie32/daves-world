// The nucleus: envelope (two shells), nucleoplasm lining, pores, chromatin, nucleolus. Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import { InstSet } from '../../instances.js';
import { cutSegments, mottle } from '../../sdf.js';
import { poreGeometry, lumpGeometry } from '../../organelles.js';
import { GAP, NUCLEOLUS, shellGeometry, nucleusPores, chromatinClumps, nucleolusGeometry } from '../../nucleus.js';
import * as THREE from 'three';
export function buildNucleus(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { rngB, noise } = out, { mat, COL, lineSet, BIG } = ctx;
  const { put } = out.u;
  // ---- the nucleus: envelope (two shells), nucleoplasm lining, pores, chromatin, nucleolus ----
  const envOuter = shellGeometry(0), envInner = shellGeometry(GAP);
  const nucOuter = new THREE.Mesh(envOuter, mat(COL.nucOuter, { r: 0.5, side: THREE.FrontSide }));
  const nucIn = new THREE.Mesh(envInner, mat(COL.nucLining, { r: 0.9, side: THREE.BackSide }));
  mottle(envInner, 0xffffff, noise, 0.08, 0.7); nucIn.material.vertexColors = true;
  within.add(nucOuter, nucIn);
  const envRim = lineSet([...cutSegments(envOuter), ...cutSegments(envInner)], COL.envRim, 0.8);
  within.add(envRim.mesh);
  mk('nucleus', 'Nucleus', [nucIn], { anchorMinScale: 0 });
  mk('envelope', 'Nuclear envelope (double membrane)', [nucOuter, envRim.mesh], { anchorMinScale: 0, anchorPenalty: p => 0.05 * Math.hypot(p.x + 4.9, p.y - 1.2, 0) });

  // nuclear pores: dart throwing on the outer membrane, only on the half we can see (kit/nucleus.js)
  {
    const pores = nucleusPores(rngB, envOuter);
    const set = new InstSet(poreGeometry(8), mat(0x6f77a6, { r: 0.55, side: THREE.DoubleSide }), pores.length, BIG);
    pores.forEach((q, i) => put(set, i, q.p, q.n, rngB.range(0, 6.28), 1, 1, 1));
    set.flush(); within.add(set.mesh);
    mk('pores', 'Nuclear pores', [set.mesh], { anchorMinScale: 0 });
  }

  // chromatin: dark clumps lining the envelope and scattered through the nucleus
  {
    const clumpG = lumpGeometry(1, noise, { detail: 1, amount: 0.3, freq: 1.2 });
    const list = chromatinClumps(rngB);
    const set = new InstSet(clumpG, mat(0xffffff, { r: 0.9 }), list.length, BIG);
    const col = new THREE.Color();
    list.forEach((c, i) => {
      if (c.edge) put(set, i, c.p, c.d, rngB.range(0, 6.28), c.size * 1.5, c.size * 0.5, c.size * 1.4); else put(set, i, c.p, rngB.unit(), rngB.range(0, 6.28), c.size, c.size * rngB.range(0.6, 1), c.size * rngB.range(0.8, 1.2));
      set.mesh.setColorAt(i, col.set(c.edge ? COL.chromatin : COL.euchromatin).multiplyScalar(rngB.range(0.85, 1.12)));
    });
    set.flush(); within.add(set.mesh);
    mk('chromatin', 'Chromatin (DNA and protein)', [set.mesh], { anchorMinScale: 0 });
    const nuGeo = nucleolusGeometry(noise);
    const nu = new THREE.Mesh(nuGeo, mat(COL.nucleolus, { r: 0.85 })); nu.material.vertexColors = true;
    nu.position.set(...NUCLEOLUS.c); within.add(nu);
    mk('nucleolus', 'Nucleolus', [nu]);
  }
  return { envRim };
}
