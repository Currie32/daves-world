// "Chromatin" in the browser: builds the three.js objects from the decoded package (levels/chromatin/bake.js made the buffers). build(ctx, pkg, place) has the
// same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here makes geometry from a model (it must not import a
// generator): the nucleosomes are instances of three baked shapes (the octamer, the wrapped DNA, H1) placed by the baked poses, the linker DNA, the NDR, the
// rings, CTCF, RNA polymerase II, the RNA, the two membranes and the lamina are baked meshes. Everything is cut by the parent's plane (z = 0): what
// lies above it is gone, so the picture continues the nucleus level's cut face.
import * as THREE from 'three';
import { std } from '../../kit/materials.js';

const M4 = new THREE.Matrix4(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();

// The depth haze and the grain, added to a lit material. Real chromatin in a thick section is hazy with depth, and the field has no floor and no sides: every pixel is mixed
// towards the nucleoplasm's lilac (the parent's) by how far below the cut plane it lies (nothing at the cut face, all of it at the bottom of the field) and towards the edges of the
// field, so no face or box shows; the flat wall far below is the same lilac, unlit, so what is fully hazed cannot be told from it. The mix is done on the lit colour, before the
// output conversion (the engine uses no tone mapping). The grain is a fine value noise of the pixel's own world position (about 3 nm), so the surface is granular and matte,
// not a smooth plastic.
function hazy(mat, H, lilac, grain = 0.1) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uZ = { value: new THREE.Vector2(H.z0, H.z1) };
    sh.uniforms.uXY = { value: new THREE.Vector4(H.x0, H.x1, H.y0, H.y1) };
    sh.uniforms.uHaze = { value: new THREE.Color(lilac) };
    sh.uniforms.uGr = { value: new THREE.Vector2(0.33, grain) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 hzp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  hzp = instanceMatrix * hzp;
  #endif
  vWp = (modelMatrix * hzp).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; uniform vec2 uZ; uniform vec4 uXY; uniform vec3 uHaze; uniform vec2 uGr;
float gh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + uGr.y * 2.0 * (gn(vWp * uGr.x) + 0.5 * gn(vWp * uGr.x * 2.7) - 0.75);')
      .replace('#include <tonemapping_fragment>', `float hz = max(1.0 - smoothstep(uZ.y, uZ.x, vWp.z), max(smoothstep(uXY.x, uXY.y, vWp.x), smoothstep(uXY.z, uXY.w, abs(vWp.y))));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, hz);
  #include <tonemapping_fragment>`);
  };
  mat.customProgramCacheKey = () => 'chromatin-haze-' + grain;
  return mat;
}

export function build(ctx, pkg) {
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); root.add(obj); return obj; };
  const geo = n => pkg.geometry(n);
  const X = pkg.manifest.extra, H = X.haze, lilac = X.colors.lining;
  const surf = (o = {}) => { const m = std(0xffffff, { r: 0.8, clip: true, ...o }); m.vertexColors = true; return hazy(m, H, lilac, 0.07); };

  // ----- the nucleosomes: three shapes, one instance each per nucleosome -----
  const pose = pkg.array('nuc:pose'), n = pose.length / 12;
  const instanced = (g, count, colors, o = {}) => {
    const m = new THREE.InstancedMesh(g, std(0xffffff, { r: 0.9, clip: true, ...o }), Math.max(1, count));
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
  const geneIds = Array.from(pkg.array('grp:gene')), loopIds = Array.from(pkg.array('grp:loop')), special = new Set([...geneIds, ...loopIds]);
  const mainIds = all.filter(i => !special.has(i));
  const ccol = pkg.array('nuc:core'), dcol = pkg.array('nuc:dna');
  const pick = (arr, ids) => { const o = new Float32Array(ids.length * 3); ids.forEach((i, k) => o.set(arr.subarray(i * 3, i * 3 + 3), k * 3)); return o; };
  // one group of nucleosomes: the octamers for all of them, the DNA wrapped round each only for the ones that are not deep under the cut (below H.nearZ the haze hides it, and each costs
  // triangles); the groups differ only in being separate meshes, so that a step can fade one and not another
  const group = (ids, pre) => {
    const c = reg(pre + 'cores', instanced(geo('core'), ids.length, pick(ccol, ids), { r: 0.9 }));
    c.material.vertexColors = true; hazy(c.material, H, lilac, 0.12); place(c, ids);
    const nearIds = ids.filter(i => pose[i * 12 + 11] > H.nearZ);
    const w = reg(pre + 'wrap', instanced(geo('wrap'), nearIds.length, pick(dcol, nearIds), { r: 0.9 })); hazy(w.material, H, lilac, 0.1); place(w, nearIds);
    return c;
  };
  group(mainIds, ''); group(geneIds, 'g'); group(loopIds, 'l');
  // (the names of the main group are 'cores' and 'wrap')
  const near = new Set(all.filter(i => pose[i * 12 + 11] > H.nearZ)), h1ids = Array.from(pkg.array('nuc:h1')).filter(i => near.has(i)), h1 = reg('h1', instanced(geo('h1'), h1ids.length, null, { r: 0.8 }));
  h1.material.color.set(pkg.manifest.extra.colors.H1); hazy(h1.material, H, lilac, 0.1);
  place(h1, h1ids);

  // ----- the DNA between them (straight pieces: one short cylinder each, 2 nm across), and the molecules that are not nucleosomes -----
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false); cyl.rotateX(Math.PI / 2); cyl.translate(0, 0, 0.5);   // axis +z, from 0 to 1
  const segs = (name, grp) => {
    const sa = pkg.array(`link:${grp}:seg`), sc = pkg.array(`link:${grp}:col`), ns = sa.length / 6;
    const m = new THREE.InstancedMesh(cyl, hazy(std(0xffffff, { r: 0.9, clip: true }), H, lilac, 0.1), Math.max(1, ns));
    m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 800);
    m.setColorAt(0, new THREE.Color());
    for (let i = 0; i < ns; i++) {
      V1.set(sa[i * 6], sa[i * 6 + 1], sa[i * 6 + 2]); V2.set(sa[i * 6 + 3], sa[i * 6 + 4], sa[i * 6 + 5]).sub(V1);
      const L = V2.length(); V2.divideScalar(L || 1);
      V3.set(0, Math.abs(V2.y) < 0.9 ? 1 : 0, Math.abs(V2.y) < 0.9 ? 0 : 1).cross(V2).normalize();
      const y = V2.clone().cross(V3);
      M4.makeBasis(V3, y, V2.multiplyScalar(L)).setPosition(V1);
      m.setMatrixAt(i, M4); m.setColorAt(i, new THREE.Color().fromArray(sc, i * 3));
    }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    reg(name, m);
  };
  segs('linkers', 'main'); segs('glinkers', 'gene'); segs('llinkers', 'loop');
  reg('ndr', new THREE.Mesh(geo('ndr'), surf({ r: 0.8 })));
  reg('ring', new THREE.Mesh(geo('ring'), surf({ r: 0.7 })));
  reg('ctcf', new THREE.Mesh(geo('ctcf'), surf({ r: 0.7 })));
  reg('pol', new THREE.Mesh(geo('pol'), surf({ r: 0.7 })));
  reg('rna', new THREE.Mesh(geo('rna'), surf({ r: 0.7 })));

  // ----- the envelope along the left side, and the lamina under it -----
  reg('inm', new THREE.Mesh(geo('inm'), surf({ r: 0.6, side: THREE.DoubleSide })));
  reg('onm', new THREE.Mesh(geo('onm'), surf({ r: 0.6, side: THREE.DoubleSide })));
  reg('lamina', new THREE.Mesh(geo('lamina'), surf({ r: 0.75, em: pkg.manifest.extra.colors.lamina, ei: 0.2 })));
  // the nucleoplasm behind the chromatin (the parent's lilac): a flat wall far below the field, unlit, the colour everything is hazed into: not a part, never picked
  const back = new THREE.Mesh(geo('backdrop'), new THREE.MeshBasicMaterial({ color: lilac, side: THREE.DoubleSide }));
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
