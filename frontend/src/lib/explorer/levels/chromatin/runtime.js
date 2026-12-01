// "Chromatin" in the browser: builds the three.js objects from the decoded package (levels/chromatin/bake.js made the buffers). build(ctx, pkg, place) has the
// same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here makes geometry from a model (it must not import a
// generator): the nucleosomes are instances of three baked shapes (the octamer, the wrapped DNA, H1) placed by the baked poses, the linker DNA, the NDR, the
// rings, CTCF, RNA polymerase II, the RNA, the two membranes and the lamina are baked meshes. Everything is cut by the parent's plane (z = 0): what
// lies above it is gone, so the picture continues the nucleus level's cut face.
import * as THREE from 'three';
import { std } from '../../kit/materials.js';

const M4 = new THREE.Matrix4();

export function build(ctx, pkg) {
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); root.add(obj); return obj; };
  const geo = n => pkg.geometry(n);
  const surf = (o = {}) => { const m = std(0xffffff, { r: 0.8, clip: true, ...o }); m.vertexColors = true; return m; };

  // ----- the nucleosomes: three shapes, one instance each per nucleosome -----
  const pose = pkg.array('nuc:pose'), n = pose.length / 12;
  const instanced = (g, count, colors, o = {}) => {
    const m = new THREE.InstancedMesh(g, std(0xffffff, { r: 0.82, clip: true, ...o }), Math.max(1, count));
    m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 800);
    if (colors) { m.setColorAt(0, new THREE.Color()); for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color().fromArray(colors, i * 3)); m.instanceColor.needsUpdate = true; }
    return m;
  };
  const place = (m, ids) => {
    ids.forEach((i, k) => {
      const p = i * 12;
      M4.set(pose[p], pose[p + 1], pose[p + 2], pose[p + 9], pose[p + 3], pose[p + 4], pose[p + 5], pose[p + 10], pose[p + 6], pose[p + 7], pose[p + 8], pose[p + 11], 0, 0, 0, 1);
      m.setMatrixAt(k, M4);
    });
    m.instanceMatrix.needsUpdate = true;
  };
  const all = Array.from({ length: n }, (_, i) => i);
  const cores = reg('cores', instanced(geo('core'), n, pkg.array('nuc:core')));
  cores.material.vertexColors = true;
  place(cores, all);
  const wrap = reg('wrap', instanced(geo('wrap'), n, pkg.array('nuc:dna')));
  place(wrap, all);
  const h1ids = Array.from(pkg.array('nuc:h1')), h1 = reg('h1', instanced(geo('h1'), h1ids.length, null, { r: 0.7 }));
  h1.material.color.set(pkg.manifest.extra.colors.H1);
  place(h1, h1ids);

  // ----- the DNA between them, and the molecules that are not nucleosomes -----
  reg('linkers', new THREE.Mesh(geo('linkers'), surf({ r: 0.8 })));
  reg('ndr', new THREE.Mesh(geo('ndr'), surf({ r: 0.8 })));
  reg('ring', new THREE.Mesh(geo('ring'), surf({ r: 0.7 })));
  reg('ctcf', new THREE.Mesh(geo('ctcf'), surf({ r: 0.7 })));
  reg('pol', new THREE.Mesh(geo('pol'), surf({ r: 0.7 })));
  reg('rna', new THREE.Mesh(geo('rna'), surf({ r: 0.7 })));

  // ----- the envelope along the left side, and the lamina under it -----
  reg('inm', new THREE.Mesh(geo('inm'), surf({ r: 0.6, side: THREE.DoubleSide })));
  reg('onm', new THREE.Mesh(geo('onm'), surf({ r: 0.6, side: THREE.DoubleSide })));
  reg('lamina', new THREE.Mesh(geo('lamina'), surf({ r: 0.75, em: pkg.manifest.extra.colors.lamina, ei: 0.2 })));
  // the nucleoplasm behind the chromatin (the parent's lilac): not a part, never picked
  const back = new THREE.Mesh(geo('backdrop'), surf({ r: 1, side: THREE.DoubleSide }));
  back.userData.noPick = true; root.add(back);

  // ----- parts -----
  const parts = [];
  for (const p of pkg.manifest.parts) {
    const part = { id: p.id, name: p.name };
    if (p.body) part.body = p.body;
    part.sources = p.sources; part.text = p.text;
    part.objects = p.objects.map(nm => { const o = byName.get(nm); if (!o) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${nm} that is not built`); return o; });
    if (p.noFade) part.noFade = true;
    parts.push(part);
  }
  return { root, parts, update() {}, setLayer() {}, info: { manifest: pkg.manifest } };
}
