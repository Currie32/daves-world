// The crowd: free ribosomes and polysomes (a part), and the cytosol grain (not a part). Moved unchanged from places/neuronCell.js (k4); every random draw is where it was.
import * as THREE from 'three';
import { InstSet } from '../../instances.js';
import { createRng } from '../../../rng.js';
import { grainPoints, RIBO_R } from '../../cytoplasm.js';
import { nucDist } from '../../nucleus.js';
import { segDist } from '../geom.js';
export function buildCrowd(out, layout, spec, cell, ctx) {
  const { within, mk } = out;
  const { parts } = out, { mat, COL, BIG, PINS, cutPlane, GRAIN } = ctx, cellSd = cell.sd;
  const SN = Object.fromEntries(spec.streams.map(x => [x.key, x.name]));
  const GRAIN_N = spec.organelles.crowd.grain;
  // ---- the crowd: free ribosomes and polysomes (a part), and the cytosol grain (not a part) ----
  // Appended after every part above, so the pins of the label rig (part, mesh, instance) keep pointing at what they did. A ribosome that
  // would sit within 0.15 µm of a pinned label target is left out, so nothing new hides what a label points at.
  {
    const pinAt = [], m4p = new THREE.Matrix4();
    for (const pin of Object.values(PINS.pins)) {
      const part = parts.find(q => q.id === pin.part); if (!part) continue;
      const meshes = []; for (const o of part.objects) o.traverse(m => { if (m.isMesh) meshes.push(m); });
      const m = meshes[pin.mesh]; if (!m) continue;
      const v = new THREE.Vector3(...pin.at);
      if (pin.instance != null && m.isInstancedMesh) { m.getMatrixAt(pin.instance, m4p); v.applyMatrix4(m4p); }
      m.updateMatrix(); v.applyMatrix4(m.matrix); pinAt.push(v);
    }
    const C = layout.crowd, keep = [];
    for (let i = 0; i < C.p.length; i += 3) if (!pinAt.some(v => Math.hypot(v.x - C.p[i], v.y - C.p[i + 1], v.z - C.p[i + 2]) < 0.15)) keep.push(i);
    const pset = new InstSet(new THREE.IcosahedronGeometry(RIBO_R, 0), mat(COL.ribo, { r: 0.6 }), keep.length, BIG);
    keep.forEach((i, k) => pset.set(k, C.p[i], C.p[i + 1], C.p[i + 2], 1));
    pset.flush(); within.add(pset.mesh);
    mk('polysomes', 'Free ribosomes and polysomes (cytoplasm)', [pset.mesh], { anchorMinScale: 0.5 });
    // the grain: faint points that fade with distance, in the cell body behind the cut, clear of the nucleus and the mitochondria
    const caps = layout.mitos.map(o => ({ a: [o.p[0] - o.dir[0] * o.L / 2, o.p[1] - o.dir[1] * o.L / 2, o.p[2] - o.dir[2] * o.L / 2], b: [o.p[0] + o.dir[0] * o.L / 2, o.p[1] + o.dir[1] * o.L / 2, o.p[2] + o.dir[2] * o.L / 2], c: o.p, reach: o.L / 2 + o.w / 2 + 0.1, w: o.w / 2 + 0.03 }));
    const gp = grainPoints({
      rng: createRng(SN.grain), n: GRAIN_N, box: [-10, 10, -11, 11, -6, -0.02],
      free: p => {
        if (cellSd(p[0], p[1], p[2]) > -0.1 || nucDist(p[0], p[1], p[2]) < 0.04) return false;
        for (const o of caps) if (Math.abs(o.c[0] - p[0]) < o.reach && Math.abs(o.c[1] - p[1]) < o.reach && segDist(p, o.a, o.b) < o.w) return false;
        return true;
      },
    });
    const grainGeo = new THREE.BufferGeometry(); grainGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    const grainMat = new THREE.PointsMaterial({ color: GRAIN, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.34, depthWrite: false, clippingPlanes: [cutPlane] });
    grainMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDepth;').replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDepth;').replace('#include <color_fragment>', '#include <color_fragment>\nif (length(gl_PointCoord - 0.5) > 0.5) discard;\ndiffuseColor.a *= 1.0 - 0.8 * clamp((vDepth - 8.0) / 60.0, 0.0, 1.0);');
    };
    grainMat.customProgramCacheKey = () => 'neuron-cell-grain-1';
    const grain = new THREE.Points(grainGeo, grainMat);
    grain.raycast = () => {};   // not a part: nothing to pick, and it never hides a label's target
    grain.frustumCulled = false; grain.renderOrder = 1;
    within.add(grain);
  }

}
