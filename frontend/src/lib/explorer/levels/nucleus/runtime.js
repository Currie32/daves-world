// "Inside the nucleus" in the browser: builds the three.js objects from the decoded package (levels/nucleus/bake.js made the buffers) and keeps the
// animation. build(ctx, pkg, place) has the same shape as every place's build(): it returns { root, parts, update, setLayer }. Nothing here
// generates geometry: it must not import a generator (the kit's shapes, rng.js; the bundle check in the build looks for them). The maths here is
// placing instances and the shaders.
//
// pkg = { manifest, buffers, geometry(name), texture(name), array(name) }; its typed arrays are shared by every build of the level, so nothing
// here may change them.
//
// The chromatin is not made of objects. The inner membrane (seen from inside, the far wall of the cut nucleus) carries a ray-marching shader: for
// every pixel it walks from the cut plane to the wall through a baked 64 x 64 x 64 volume of chromatin density (and of territory numbers), adds up
// how much packed chromatin lies on the way, and darkens the wall's own colour towards the parent's chromatin colour by that amount, with a fine
// grain on top. That is how a thick electron micrograph looks: dark where chromatin is packed, pale where it is open. The grain is a stand-in for
// clumps of nucleosomes.
//
// Layers. ctx.layer === 'alzheimers' builds the variant: the folded envelope and broken lamina (their own meshes), the relaxed chromatin (the second
// channel of the volume) and a thinner packed ring round the nucleolus.
import * as THREE from 'three';
import { phys } from '../../kit/materials.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3();
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

// shared GLSL: value noise
const NOISE = `
float nh(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float nn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(nh(i), nh(i + vec3(1,0,0)), f.x), mix(nh(i + vec3(0,1,0)), nh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(nh(i + vec3(0,0,1)), nh(i + vec3(1,0,1)), f.x), mix(nh(i + vec3(0,1,1)), nh(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

// a MeshStandardMaterial patched to put the world position in a varying (everything below reads it)
function withWorld(m, fragExtra, fragBody, uniforms = {}, key = '') {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + NOISE + fragExtra).replace('#include <color_fragment>', '#include <color_fragment>\n' + fragBody);
    m.userData.shader = sh;
  };
  m.customProgramCacheKey = () => 'nucleus-' + key;
  return m;
}

export function build(ctx, pkg) {
  const E = pkg.manifest.extra, C = E.colors, ad = ctx.layer === 'alzheimers', sfx = ad ? ':ad' : '';
  const root = new THREE.Group();
  const byName = new Map();
  const reg = (name, obj) => { byName.set(name, obj); root.add(obj); return obj; };
  // the parent's cut: everything above the plane z = clip is gone
  const cut = new THREE.Plane(new THREE.Vector3(0, 0, -1), E.clip);
  // the nucleolus' own cut (fourth step): everything above this plane goes from the nucleolus and its zones only
  const ncut = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
  const mat = (color, o = {}) => { const m = phys(color, { r: 0.6, ...o }); m.clippingPlanes = o.nucleolus ? [cut, ncut] : [cut]; return m; };

  // ----- the volume: an atlas of 64 slices (red = density healthy, green = density Alzheimer's, blue = territory) -> a 3D texture -----
  const vol = E.volume, n = vol.n, tex = pkg.texture('volume'), flat = new Uint8Array(n * n * n * 4);
  for (let k = 0; k < n; k++) {
    const tx = k % vol.tiles, ty = Math.floor(k / vol.tiles);
    for (let j = 0; j < n; j++) {
      const src = ((ty * n + j) * tex.width + tx * n) * 4, dst = (n * (j + n * k)) * 4;
      flat.set(tex.data.subarray(src, src + n * 4), dst);
    }
  }
  const vtex = new THREE.Data3DTexture(flat, n, n, n);
  vtex.format = THREE.RGBAFormat; vtex.type = THREE.UnsignedByteType; vtex.minFilter = vtex.magFilter = THREE.LinearFilter; vtex.unpackAlignment = 1; vtex.needsUpdate = true;
  const pal = new Uint8Array(64 * 4);
  E.palette.forEach((h, i) => { const c = new THREE.Color(h); pal.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4); });
  const ptex = new THREE.DataTexture(pal, 64, 1, THREE.RGBAFormat); ptex.needsUpdate = true;

  // ----- the inner membrane seen from inside: the far wall of the cut nucleus, carrying the chromatin -----
  const innerMat = mat(C.lining, { r: 0.9, side: THREE.BackSide }); innerMat.vertexColors = true;
  const uni = {
    uVol: { value: vtex }, uPal: { value: ptex }, uP: { value: new THREE.Vector4(ad ? 1 : 0, 0, vol.half, E.clip) },
    uHet: { value: new THREE.Color(C.chromatin) }, uEu: { value: new THREE.Color(C.euchromatin) }, uSigma: { value: ad ? 0.05 : 0.06 },
  };
  withWorld(innerMat, `
uniform highp sampler3D uVol; uniform sampler2D uPal; uniform vec4 uP; uniform vec3 uHet, uEu; uniform float uSigma;
vec3 palAt(ivec3 c) { c = clamp(c, ivec3(0), ivec3(63)); float id = texelFetch(uVol, c, 0).b * 255.0; return id > 250.0 ? vec3(-1.0) : texelFetch(uPal, ivec2(int(id + 0.5), 0), 0).rgb; }
// the territory colour at a point, blended between voxel centres (so the borders are soft, not blocky)
vec3 terrAt(vec3 uvw, vec3 fallback) {
  vec3 q = uvw * 64.0 - 0.5, f = fract(q); ivec3 b = ivec3(floor(q));
  vec3 acc = vec3(0.0); float w = 0.0;
  for (int k = 0; k < 2; k++) for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    float wt = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) * (k == 0 ? 1.0 - f.z : f.z);
    vec3 c = palAt(b + ivec3(i, j, k)); if (c.r < 0.0) c = fallback;
    acc += c * wt; w += wt;
  }
  return acc / max(w, 1e-4);
}`, `
{
  vec3 ro = cameraPosition, rd = vW - ro; float tEnd = length(rd); rd /= tEnd;
  float t0 = clamp((uP.w - ro.z) / min(rd.z, -1e-4), 0.0, tEnd);
  float L = tEnd - t0, ds = L / 40.0, jit = nh(vec3(gl_FragCoord.xy, 3.0)), od = 0.0, wsum = 0.0, dw = 0.0;
  for (int i = 0; i < 40; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + jit) * ds);
    vec4 v = texture(uVol, p / (2.0 * uP.z) + 0.5);
    float d = mix(v.r, v.g, uP.x), a = smoothstep(0.1, 0.8, d);
    od += a * ds; wsum += a * ds; dw += a * d * ds;
  }
  // the grain: clumps of about 30 nm, 80 nm and 250 nm, fixed to the wall; it matters where chromatin is packed
  float g = 0.5 * nn(vW * 0.34) + 0.32 * nn(vW * 0.12 + 5.0) + 0.18 * nn(vW * 0.04 + 9.0);
  float avg = dw / max(wsum, 1e-4);
  float gc = smoothstep(0.32, 0.68, g);
  float dark = 1.0 - exp(-uSigma * od * (0.3 + 1.5 * gc));
  vec3 chrom = mix(uEu, uHet, smoothstep(0.3, 0.75, avg));
  vec3 base = diffuseColor.rgb * (0.94 + 0.12 * g);
  vec3 col = mix(base, chrom * (0.8 + 0.4 * g), dark);
  if (uP.y > 0.001) {
    vec3 tc = terrAt((ro + rd * t0) / (2.0 * uP.z) + 0.5, col);
    float lum = dot(col, vec3(0.3333));
    col = mix(col, tc * (0.35 + 1.15 * lum), uP.y * 0.62);
  }
  diffuseColor.rgb = col;
}`, uni, 'inner');
  reg('inner', new THREE.Mesh(pkg.geometry('inner' + sfx), innerMat));
  // ----- the outer membrane, seen from outside -----
  reg('outer', new THREE.Mesh(pkg.geometry('outer' + sfx), mat(C.outer, { r: 0.5 })));
  // ----- the lamina: a meshwork of filaments just under the inner membrane (seen from inside). Where its cells are smaller than a pixel it is shown as the
  // average, half covered (the filaments cover 50 +- 10 % of the surface: Turgay 2017); in the variant the red channel of its vertices thins and breaks it -----
  const lamMat = mat(C.lamina, { r: 0.8, side: THREE.BackSide, op: 0.7, depthWrite: false, em: C.lamina, ei: 0.25 }); lamMat.vertexColors = true; lamMat.transparent = true;
  lamMat.polygonOffset = true; lamMat.polygonOffsetFactor = -2; lamMat.polygonOffsetUnits = -2;
  withWorld(lamMat, `
varying float vDmg;`, `
{
  float n1 = nn(vW * 0.21), n2 = nn(vW * 0.34 + 4.0);
  float w1 = fwidth(n1), w2 = fwidth(n2);
  float l1 = 1.0 - smoothstep(0.0, max(0.5 * w1, 0.006) * 1.0, abs(n1 - 0.5)), l2 = 1.0 - smoothstep(0.0, max(0.5 * w2, 0.006) * 1.0, abs(n2 - 0.5));
  float lines = max(l1, l2), px = max(w1, w2);
  float cov = mix(lines, 0.5, smoothstep(0.12, 0.5, px));
  diffuseColor.a *= cov * smoothstep(0.0, 0.35, vColor.r + 0.1) * min(1.0, vColor.r * 1.4);
}`, {}, 'lamina');
  const lam = reg('lamina', new THREE.Mesh(pkg.geometry('lamina' + sfx), lamMat));
  lam.renderOrder = 2;

  // ----- the cut line: a thin dark line where the plane meets the membranes (5 nm, never thinner than about 1.4 pixels) -----
  const segs = pkg.array('cut' + sfx), nSeg = segs.length / 4;
  const rimMat = phys(C.rim, { r: 0.6 });
  const rodGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true).rotateZ(Math.PI / 2), ballGeo = new THREE.SphereGeometry(0.5, 7, 5);
  rodGeo.deleteAttribute('uv'); ballGeo.deleteAttribute('uv');
  const mkRim = (geo, k) => { const m = new THREE.InstancedMesh(geo, rimMat, Math.max(1, k)); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 800); m.userData.noPick = true; return m; };
  const rim = mkRim(rodGeo, nSeg), balls = mkRim(ballGeo, nSeg * 2);
  const ang = new Float32Array(nSeg), len = new Float32Array(nSeg);
  for (let i = 0; i < nSeg; i++) { const dx = segs[i * 4 + 2] - segs[i * 4], dy = segs[i * 4 + 3] - segs[i * 4 + 1]; ang[i] = Math.atan2(dy, dx); len[i] = Math.hypot(dx, dy); }
  let rimW = 0;
  const writeRim = w => {
    for (let i = 0; i < nSeg; i++) {
      Q1.setFromAxisAngle(V3(0, 0, 1), ang[i]);
      M4.compose(P1.set((segs[i * 4] + segs[i * 4 + 2]) / 2, (segs[i * 4 + 1] + segs[i * 4 + 3]) / 2, E.clip), Q1, S1.set(len[i], w, w));
      rim.setMatrixAt(i, M4);
      for (let k = 0; k < 2; k++) { M4.compose(P1.set(segs[i * 4 + k * 2], segs[i * 4 + k * 2 + 1], E.clip), Q1.identity(), S1.set(w, w, w)); balls.setMatrixAt(i * 2 + k, M4); }
    }
    rim.instanceMatrix.needsUpdate = true; balls.instanceMatrix.needsUpdate = true; rimW = w;
  };
  writeRim(0.5);
  root.add(rim, balls); byName.set('rim', rim);

  // ----- the pores -----
  const instanced = (geo, material, count) => {
    const m = new THREE.InstancedMesh(geo, material, Math.max(1, count));
    m.instanceMatrix.setUsage(THREE.StaticDrawUsage); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 700);
    return m;
  };
  const ppos = pkg.array('pore:pos' + sfx), pq = pkg.array('pore:quat' + sfx), nPore = ppos.length / 3;
  const poreMat = mat(C.pore, { r: 0.55, side: THREE.DoubleSide }); poreMat.vertexColors = true;
  const pores = reg('pore', instanced(pkg.geometry('pore'), poreMat, nPore));
  for (let i = 0; i < nPore; i++) { P1.set(ppos[i * 3], ppos[i * 3 + 1], ppos[i * 3 + 2]); Q1.set(pq[i * 4], pq[i * 4 + 1], pq[i * 4 + 2], pq[i * 4 + 3]); M4.compose(P1, Q1, S1.set(1, 1, 1)); pores.setMatrixAt(i, M4); }
  pores.count = nPore; pores.instanceMatrix.needsUpdate = true;

  // ----- the ER: the funnels where the outer membrane carries on into the rough ER (the parent's bridges) -----
  reg('bridges', new THREE.Mesh(pkg.geometry('bridges'), mat(C.rer, { r: 0.55, side: THREE.DoubleSide })));

  // ----- the nucleolus: the parent's surface; when the second cut opens it, a flat section with the three zones. A back face seen through the cut is drawn
  // as the section: flat colour with a grain, found where the line of sight meets the cut plane. -----
  const capUni = { uNZ: { value: 1e4 } };
  const capped = (m, rgb, grainAmount, key, pre = '', preUni = {}, preDecl = '') => {
    m.side = THREE.DoubleSide; m.clippingPlanes = [cut, ncut];
    withWorld(m, 'uniform float uNZ; vec3 capCol = vec3(0.0);' + preDecl, pre + `
{
  if (!gl_FrontFacing) {
    vec3 ro = cameraPosition, rd = normalize(vW - ro);
    vec3 q = ro + rd * ((uNZ - ro.z) / min(rd.z, -1e-4));
    float g = 0.38 * nn(q * 1.1) + 0.3 * nn(q * 0.45 + 3.0) + 0.2 * nn(q * 0.16 + 8.0) + 0.12 * nn(q * 0.06 + 5.0);
    diffuseColor.rgb = vec3(0.0);
    capCol = vec3(${rgb.map(v => v.toFixed(3)).join(',')}) * (${(1 - grainAmount).toFixed(3)} + ${(2 * grainAmount).toFixed(3)} * g);
  }
}`, { ...capUni, ...preUni }, key);
    const old = m.onBeforeCompile;
    m.onBeforeCompile = sh => { old(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (!gl_FrontFacing) totalEmissiveRadiance = capCol;'); };
    return m;
  };
  const nucMat = capped(mat(C.nucleolus, { r: 0.85, nucleolus: true }), new THREE.Color(C.nucleolus).multiplyScalar(0.95).toArray(), 0.4, 'nucleolus');
  nucMat.vertexColors = true;
  reg('nucleolus', new THREE.Mesh(pkg.geometry('nucleolus'), nucMat));
  // the packed shell round the nucleolus (perinucleolar heterochromatin): patches, thinner in the variant
  const shellMat = capped(mat(C.chromatin, { r: 0.9, nucleolus: true }), new THREE.Color(C.chromatin).multiplyScalar(0.85).toArray(), 0.3, 'shell', `
{
  float c = 0.55 * nn(vW * 0.035) + 0.3 * nn(vW * 0.1 + 2.0) + 0.15 * nn(vW * 0.33 + 7.0);
  if (c < uCover) discard;
}
`, { uCover: { value: ad ? 0.62 : 0.4 } }, 'uniform float uCover;');
  reg('nucleolusShell', new THREE.Mesh(pkg.geometry('nucleolusShell'), shellMat));
  // the fibrillar centres (pale) each in a shell of dense fibrillar component (dark); only those the second cut meets (the rest would stand out of it)
  const zpos = pkg.array('zone:pos'), zr = pkg.array('zone:r'), nz = zpos.length / 3;
  const zoneGeo = pkg.geometry('zone');
  const fcMat = capped(mat(C.fc, { r: 0.8, nucleolus: true }), new THREE.Color(C.fc).toArray(), 0.28, 'fc');
  const dfcMat = capped(mat(C.dfc, { r: 0.8, nucleolus: true }), new THREE.Color(C.dfc).toArray(), 0.45, 'dfc');
  const fc = instanced(zoneGeo, fcMat, nz), dfc = instanced(zoneGeo, dfcMat, nz);
  for (let i = 0; i < nz; i++) {
    P1.set(zpos[i * 3], zpos[i * 3 + 1], zpos[i * 3 + 2]);
    M4.compose(P1, Q1.identity(), S1.set(zr[i * 2], zr[i * 2], zr[i * 2])); fc.setMatrixAt(i, M4);
    M4.compose(P1, Q1.identity(), S1.set(zr[i * 2 + 1], zr[i * 2 + 1], zr[i * 2 + 1])); dfc.setMatrixAt(i, M4);
  }
  fc.count = dfc.count = nz; fc.instanceMatrix.needsUpdate = dfc.instanceMatrix.needsUpdate = true;
  reg('zoneDfc', dfc); reg('zone', fc);

  // ----- speckles (clusters of granules) and the Cajal body (coiled threads) -----
  const gpos = pkg.array('gran:pos'), gq = pkg.array('gran:quat'), gs = pkg.array('gran:size'), nG = gs.length;
  const gran = reg('granule', instanced(pkg.geometry('granule'), mat(C.speckle, { r: 0.7 }), nG));
  for (let i = 0; i < nG; i++) { P1.set(gpos[i * 3], gpos[i * 3 + 1], gpos[i * 3 + 2]); Q1.set(gq[i * 4], gq[i * 4 + 1], gq[i * 4 + 2], gq[i * 4 + 3]); M4.compose(P1, Q1, S1.set(gs[i], gs[i], gs[i])); gran.setMatrixAt(i, M4); }
  gran.count = nG; gran.instanceMatrix.needsUpdate = true;
  reg('cajal', new THREE.Mesh(pkg.geometry('cajal'), mat(C.cajal, { r: 0.6 })));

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

  // ----- time -----
  let lastW = 0, nz0 = -1;
  const T = E.tint, S = E.cutSweep;
  function update(t, dt, state, camera) {
    const tp = t || 0;
    // the territories: tinted from the end of the first step to the end of the second
    const k = smooth((tp - T.in0) / (T.in1 - T.in0)) * (1 - smooth((tp - T.out0) / (T.out1 - T.out0)));
    innerMat.userData.shader && (innerMat.userData.shader.uniforms.uP.value.y = k);
    uni.uP.value.y = k;
    // the nucleolus' own cut: sweeps from just in front of the nucleolus to its middle at the start of the fourth step, then stays
    fc.visible = dfc.visible = tp > S.start - 0.2;   // the zones are inside the closed nucleolus until its own cut starts (nothing shows them before)
    const front = E.nucleolusCutZ + 140, z = front + (E.nucleolusCutZ - front) * smooth((tp - S.start) / (S.end - S.start));
    if (Math.abs(z - nz0) > 0.01) { nz0 = z; ncut.constant = z; capUni.uNZ.value = z; }
    // the cut line keeps its width on the screen
    if (camera && camera.getWorldDirection) {
      const d = camera.position.distanceTo(V3(0, 0, E.clip)), unitPerPx = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 800;
      const w = Math.max(0.5, 1.4 * unitPerPx);
      if (Math.abs(w / (lastW || rimW) - 1) > 0.05) { writeRim(w); lastW = w; }
    }
  }
  update(0);
  return { root, parts, update, setLayer() {}, info: { manifest: pkg.manifest } };
}
