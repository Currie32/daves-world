// "Chromatin" in the browser: builds the three.js objects from the decoded package (levels/chromatin/bake.js made the buffers). build(ctx, pkg, place) has the
// same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here makes geometry from a model (it must not import a
// generator): the nucleosomes are instances of three baked shapes (the octamer, the wrapped DNA, H1) placed by the baked poses, the linker DNA, the NDR, the
// rings, CTCF, RNA polymerase II, the RNA, the two membranes and the lamina are baked meshes. Everything is cut by the parent's plane (z = 0): what
// lies above it is gone, so the picture continues the nucleus level's cut face.
import * as THREE from 'three';
import { std, CUT_PLANES } from '../../kit/materials.js';

// The thousands of nucleosomes and the DNA between them use a Lambert (matte, no specular and no image-based lighting) material: it is the right look for a matte surface and it is
// several times cheaper per pixel when the dense field overlaps itself ten deep (software rendering made the standard material take seconds a frame)
const lam = (color = 0xffffff) => new THREE.MeshLambertMaterial({ color, clippingPlanes: CUT_PLANES });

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
      .replace('#include <color_fragment>', grain > 0 ? '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + uGr.y * 2.0 * (gn(vWp * uGr.x) + 0.5 * gn(vWp * uGr.x * 2.7) - 0.75);' : '#include <color_fragment>')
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
  // The meshes are cut into tiles of TILE nm (x, y), each its own instanced mesh with its own bounds, so that the engine's frustum culling skips the tiles out of view (the
  // field has 14,000 nucleosomes; a close-up shows a few dozen). A material is shared by all the tiles of a group, so a step's fade still treats them as one. Which tile an instance
  // is in is only a drawing detail: a part's objects are all its tiles.
  const TILE = 110, tileOf = (x, y) => Math.floor(x / TILE) + ',' + Math.floor(y / TILE);
  const tiles = ids => { const m = new Map(); ids.forEach(i => { const k = tileOf(pose[i * 12 + 9], pose[i * 12 + 10]); (m.get(k) || m.set(k, []).get(k)).push(i); }); return [...m.entries()]; };
  const bound = (m, centres, pad) => {
    const c = new THREE.Vector3(); centres.forEach(p => c.add(V1.set(p[0], p[1], p[2]))); c.divideScalar(Math.max(1, centres.length));
    let r = 0; centres.forEach(p => { r = Math.max(r, c.distanceTo(V1.set(p[0], p[1], p[2]))); });
    m.boundingSphere = new THREE.Sphere(c, r + pad); m.frustumCulled = true;
  };
  const lod = [];   // [mesh, high, low]
  // one group of nucleosomes: the octamers for all of them, the DNA wrapped round each only for the ones that are not deep under the cut (below H.nearZ the haze hides it, and each costs
  // triangles); the groups differ only in being separate meshes, so that a step can fade one and not another
  const group = (ids, pre) => {
    const cm = lam(); cm.vertexColors = true; hazy(cm, H, lilac, 0.12);
    const wm = hazy(lam(), H, lilac, 0.1);
    const nearIds = ids.filter(i => pose[i * 12 + 11] > H.nearZ);
    for (const [name, list, mat, hi, lo, col] of [[pre + 'cores', ids, cm, 'core', 'corelo', ccol], [pre + 'wrap', nearIds, wm, 'wrap', 'wraplo', dcol]]) {
      const parts = pre ? [['', list]] : tiles(list);
      for (const [k, l] of parts) {
        const m = reg(k ? `${name}:${k}` : name, new THREE.InstancedMesh(geo(hi), mat, Math.max(1, l.length)));
        m.setColorAt(0, new THREE.Color()); l.forEach((i, j) => m.setColorAt(j, new THREE.Color().fromArray(col, i * 3))); m.instanceColor.needsUpdate = true;
        place(m, l); bound(m, l.map(i => [pose[i * 12 + 9], pose[i * 12 + 10], pose[i * 12 + 11]]), 9);
        lod.push([m, geo(hi), geo(lo)]);
      }
    }
  };
  group(mainIds, ''); group(geneIds, 'g'); group(loopIds, 'l');
  // (the names of the main group are 'cores' and 'wrap', one mesh per tile)
  const near = new Set(all.filter(i => pose[i * 12 + 11] > H.nearZ)), h1ids = Array.from(pkg.array('nuc:h1')).filter(i => near.has(i));
  const h1m = hazy(lam(pkg.manifest.extra.colors.H1), H, lilac, 0.1);
  for (const [k, l] of tiles(h1ids)) { const m = reg(`h1:${k}`, new THREE.InstancedMesh(geo('h1'), h1m, l.length)); place(m, l); bound(m, l.map(i => [pose[i * 12 + 9], pose[i * 12 + 10], pose[i * 12 + 11]]), 9); }

  // ----- the DNA between them (straight pieces: one short cylinder each, 2 nm across), and the molecules that are not nucleosomes -----
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); cyl.rotateX(Math.PI / 2); cyl.translate(0, 0, 0.5);   // axis +z, from 0 to 1, open ended (the ends sit in a core or a wrapped turn)
  const segs = (name, grp) => {
    const sa = pkg.array(`link:${grp}:seg`), sc = pkg.array(`link:${grp}:col`), ns = sa.length / 6, mat = hazy(lam(), H, lilac, 0.1);
    const byTile = new Map();
    for (let i = 0; i < ns; i++) { const k = grp === 'main' ? tileOf((sa[i * 6] + sa[i * 6 + 3]) / 2, (sa[i * 6 + 1] + sa[i * 6 + 4]) / 2) : ''; (byTile.get(k) || byTile.set(k, []).get(k)).push(i); }
    for (const [k, l] of byTile) {
      const m = reg(k ? `${name}:${k}` : name, new THREE.InstancedMesh(cyl, mat, Math.max(1, l.length)));
      m.setColorAt(0, new THREE.Color());
      const cs = [];
      l.forEach((i, j) => {
        V1.set(sa[i * 6], sa[i * 6 + 1], sa[i * 6 + 2]); V2.set(sa[i * 6 + 3], sa[i * 6 + 4], sa[i * 6 + 5]).sub(V1);
        const L = V2.length(); V2.divideScalar(L || 1);
        V3.set(0, Math.abs(V2.y) < 0.9 ? 1 : 0, Math.abs(V2.y) < 0.9 ? 0 : 1).cross(V2).normalize();
        const y = V2.clone().cross(V3);
        cs.push([sa[i * 6], sa[i * 6 + 1], sa[i * 6 + 2]]);
        M4.makeBasis(V3, y, V2.multiplyScalar(L)).setPosition(sa[i * 6], sa[i * 6 + 1], sa[i * 6 + 2]);
        m.setMatrixAt(j, M4); m.setColorAt(j, new THREE.Color().fromArray(sc, i * 3));
      });
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
      bound(m, cs, 40);
    }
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
    // an object name stands for the mesh of that name and for all its tiles (`name:i,j`)
    part.objects = p.objects.flatMap(nm => { const os = [...byName].filter(([k]) => k === nm || k.startsWith(nm + ':')).map(([, o]) => o); if (!os.length) throw new Error(`level ${pkg.manifest.id}: part ${p.id} names an object ${nm} that is not built`); return os; });
    if (p.noFade) part.noFade = true;
    parts.push(part);
  }
  // level of detail: seen from far (the camera more than 550 nm above the cut plane: only when pulled well back) the cheaper octamers and DNA turns; closer, the full ones
  let lo = null;
  const view = cam => { const far = cam.position.z > 550; if (far === lo) return; lo = far; for (const [m, hi, low] of lod) m.geometry = far ? low : hi; };
  return { root, parts, update() {}, setLayer() {}, view, info: { manifest: pkg.manifest } };
}
