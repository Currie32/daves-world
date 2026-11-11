// Level 6: an action potential on the axon membrane, driven by the Hodgkin-Huxley model.
// Scene units: 1 unit is 100 nm. An unmyelinated axon 0.6 um across, seen side-on and cut open
// along its length (the front half, z > 0, is removed). The membrane is a lipid bilayer drawn as
// five bands (about 6 nm), with voltage-gated Na+ and K+ channels and a few Na+/K+ pumps embedded.
//
// What is real and what is not:
//  - The voltage, m, h and n at every position and time come from the Hodgkin-Huxley cable in
//    ../models/hh.js (squid-axon parameters, 6.3 C), precomputed once. Channels open with the
//    probabilities the model gives (m^3 h for Na+, n^4 for K+).
//  - Time is slowed thousands of times (the real spike lasts about 1 ms).
//  - Space is compressed: a real action potential is a wave about a millimetre long, so a 2 um
//    patch sees almost the same voltage everywhere. To make the wave visible, the 2 um patch stands
//    for 1 mm of axon. The trace panel is exact: it is the voltage at one point against real time.
//  - Ions are enlarged (a real ion is about 0.2 nm). Channel numbers are illustrative; their
//    Na+:K+ ratio roughly follows the maximum conductances (120 : 36 mS/cm2).
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys, std } from '../kit/materials.js';
import { at, mergeGeos } from '../kit/tube.js';
import { InstSet } from '../kit/instances.js';
import { VIEWS, anchorFor } from './layout.js';
import { cachedCable, crossingTime, HH } from '../models/hh.js';

const RO = 3.0;                          // outer surface of the membrane (axon radius, 0.3 um)
const RM = RO - 0.03;                    // middle of the bilayer
const XL = 10;                           // the patch runs from -XL to +XL (2 um)
const XE = 0;                            // where the electrode is (scene x)
const HALF = Math.PI / 2;
const CS = 1.6;                          // channels and pumps are drawn this much larger than life, so they show at the default view

// ---------- the model: one precomputed cable, shared by every build ----------
const CABLE = { length: 1500, N: 150, diameter: 0.6, dt: 0.0005, tEnd: 12, T: 6.3, sampleDt: 0.05, stimulus: { amp: 400, start: 0.3, dur: 0.5, nodes: 4 } };
const WIN = [250, 1250];                 // um of model axon shown across the patch
const xModel = xs => WIN[0] + ((xs + XL) / (2 * XL)) * (WIN[1] - WIN[0]);

let MODEL = null;
function model() {
  if (MODEL) return MODEL;
  const res = cachedCable(CABLE);
  const dx = CABLE.length / CABLE.N, nx = res.nx, SD = CABLE.sampleDt;
  const ie = Math.round(xModel(XE) / dx - 0.5);
  const V = it => res.V[it * nx + ie];
  let ipk = 0;
  for (let it = 0; it < res.nt; it++) if (V(it) > V(ipk)) ipk = it;
  let imin = ipk;
  for (let it = ipk; it < res.nt; it++) if (V(it) < V(imin)) imin = it;
  const tThr = crossingTime(res, ie, -55);
  let tRest = null, tRec = null;
  for (let it = ipk; it < res.nt && tRest === null; it++) if (V(it) <= -65) tRest = res.t[it];
  for (let it = imin; it < res.nt && tRec === null; it++) if (V(it) >= -64.5) tRec = res.t[it];
  const iw = Math.round(WIN[0] / dx - 0.5), tEnter = crossingTime(res, iw, -55) ?? 1;
  const ev = { enter: Math.max(0.3, tEnter - 0.15), thr: tThr, peak: res.t[ipk], rest: tRest, min: res.t[imin], rec: tRec ?? CABLE.tEnd - 1.5, end: CABLE.tEnd };
  // timeline seconds -> model milliseconds, piecewise linear through the step boundaries
  const keysTl = [0, 3.4, 6.8, 11, 16, 21.4, 27.4];
  const keysMs = [0, ev.enter, ev.thr, ev.peak + 0.15, ev.rest, ev.rec, ev.end];
  const msAt = tl => {
    if (tl <= 0) return 0;
    for (let i = 1; i < keysTl.length; i++) if (tl <= keysTl[i]) return keysMs[i - 1] + (keysMs[i] - keysMs[i - 1]) * (tl - keysTl[i - 1]) / (keysTl[i] - keysTl[i - 1]);
    return ev.end;
  };
  // one point of the arrays at (model time, scene x), bilinear
  const loc = xs => { const f = Math.min(nx - 1.001, Math.max(0, xModel(xs) / dx - 0.5)), i0 = Math.floor(f); return { i0, fx: f - i0 }; };
  const tloc = ms => { const f = Math.min(res.nt - 1.001, Math.max(0, ms / SD)), it = Math.floor(f); return { it, ft: f - it }; };
  const bil = (arr, T, L) => {
    const o0 = T.it * nx + L.i0, o1 = o0 + nx;
    const a = arr[o0] + (arr[o0 + 1] - arr[o0]) * L.fx, b = arr[o1] + (arr[o1 + 1] - arr[o1]) * L.fx;
    return a + (b - a) * T.ft;
  };
  // traces at the electrode
  const tr = Array.from(res.t), Ve = [], gNa = [], gK = [];
  for (let it = 0; it < res.nt; it++) {
    Ve.push(V(it));
    gNa.push(HH.gNa * res.m[it * nx + ie] ** 3 * res.h[it * nx + ie]);
    gK.push(HH.gK * res.n[it * nx + ie] ** 4);
  }
  return (MODEL = { res, ev, msAt, loc, tloc, bil, traces: { t: tr, V: Ve, gNa, gK } });
}
export const apModel = model;

// ---------- voltage colours: blue (-70 mV) through cream to warm (+30 mV) ----------
const LUT_LO = -80, LUT_HI = 45, LUT_N = 256;
const LUT = (() => {
  const stops = [[-80, 0x1b2f6b], [-70, 0x2a62c9], [-45, 0x7fb2e8], [-20, 0xefe9dd], [5, 0xf3b25f], [30, 0xe0502a], [45, 0xb02a16]];
  const out = new Float32Array(LUT_N * 3), a = new THREE.Color(), b = new THREE.Color(), c = new THREE.Color();
  for (let i = 0; i < LUT_N; i++) {
    const v = LUT_LO + (LUT_HI - LUT_LO) * i / (LUT_N - 1);
    let k = 1; while (k < stops.length - 1 && v > stops[k][0]) k++;
    const u = Math.min(1, Math.max(0, (v - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0])));
    c.copy(a.set(stops[k - 1][1])).lerp(b.set(stops[k][1]), u);
    out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b;
  }
  return out;
})();
const lutIndex = V => Math.max(0, Math.min(LUT_N - 1, Math.round((V - LUT_LO) / (LUT_HI - LUT_LO) * (LUT_N - 1))));

// ---------- text ----------
const KANDEL = { cite: 'Kandel et al., Principles of Neural Science, 6th ed., McGraw-Hill, 2021', note: 'chapters on the action potential and on voltage-gated channels' };
const HH52 = { cite: 'Hodgkin & Huxley, J Physiol 1952;117:500-544', note: 'A quantitative description of membrane current and its application to conduction and excitation in nerve' };
const DAYAN = { cite: 'Dayan & Abbott, Theoretical Neuroscience, MIT Press, 2001', note: 'the equations restated in the modern sign convention' };
const CATTERALL = { cite: 'Catterall, J Physiol 2012;590:2577-2589', note: 'Voltage-gated sodium channels at 60: structure, function and pathophysiology' };
const DOYLE = { cite: 'Doyle et al., Science 1998;280:69-77', note: 'The structure of the potassium channel' };
const MORTH = { cite: 'Morth et al., Nature 2007;450:1043-1049', note: 'Crystal structure of the sodium-potassium pump' };
const ARMSTRONG = { cite: 'Armstrong & Bezanilla, J Gen Physiol 1977;70:567-590', note: 'Inactivation of the sodium channel (the ball-and-chain picture is a classic simplification)' };
const SINGER = { cite: 'Singer & Nicolson, Science 1972;175:720-731', note: 'The fluid mosaic model of the structure of cell membranes' };
const HH39 = { cite: 'Hodgkin & Huxley, Nature 1939;144:710-711', note: 'Action potentials recorded from inside a nerve fibre' };

const TXT = {
  bilayer: ['The cell membrane is a lipid bilayer about 5 nm thick: two leaflets with the oily tails facing each other (cream) and the water-loving heads outside (coloured). Here the heads are coloured by the voltage across the membrane, from blue (about −70 mV) to warm (+30 mV).'],
  axon: ['The axon is the thin cable that carries a neuron\'s output away from the cell body. This one is 0.6 µm across, a typical size for a fine unmyelinated axon, cut open along its length. Zoomed right out, the patch you see is only 2 µm long.'],
  nav: ['Voltage-gated Na⁺ channels open when the membrane depolarises. Open, they let Na⁺ flow in, which depolarises it further and opens more channels. About 10 nm tall in life, drawn 1.6 times larger so it shows; the number is illustrative.'],
  ball: ['A moving part of the Na⁺ channel (the "inactivation gate", drawn as a ball) plugs the pore a fraction of a millisecond after it opens. This stops the flow and is why a spike ends and cannot restart at once. The ball-and-chain picture is a classic simplification.'],
  kv: ['Voltage-gated K⁺ channels open more slowly than the Na⁺ channels. Open, they let K⁺ flow out of the axon, which pushes the voltage back down. Four subunits form the pore. Drawn 1.6 times life size.'],
  pump: ['The Na⁺/K⁺ pump uses ATP to push 3 Na⁺ out and 2 K⁺ in. It keeps Na⁺ low and K⁺ high inside, which is what the channels draw on. It is slow, so there are only a few here (drawn 1.6 times life size), and the Hodgkin-Huxley model does not include it.'],
  na: ['Sodium ions (Na⁺, grey-blue) are far more concentrated outside the axon, so they rush in when Na⁺ channels open. Ions are enlarged many times (a real ion is about 0.2 nm), and only the ones crossing open channels are drawn.'],
  k: ['Potassium ions (K⁺, purple) are concentrated inside the axon, so they flow out when K⁺ channels open. Ions are enlarged many times, and only the ones crossing open channels are drawn.'],
  electrode: ['A fine glass electrode records the voltage inside the axon at this one spot. The traces at top left show what it records, in real milliseconds. The picture around it is slowed down thousands of times, and the 2 µm patch stands for 1 mm of axon (length is squeezed about 500 times) so the wave shows.'],
};
const SRC = {
  bilayer: [SINGER], axon: [KANDEL], nav: [CATTERALL, HH52], ball: [ARMSTRONG], kv: [DOYLE, HH52], pump: [MORTH],
  na: [HH52], k: [HH52], electrode: [HH39, HH52],
};

const SPOT = (x, y, z, r) => ({ at: [x, y, z], r });
const OVERVIEW = SPOT(0, 0, -1.4, 1.8);
const CLOSE = SPOT(XE, RM - 0.7, -0.3, 0.8);       // the membrane edge-on beside the electrode

export const apTimeline = {
  duration: 27.4,
  steps: [
    { id: 'rest', t0: 0, t1: 3.4, title: 'Resting membrane (−65 mV)',
      text: 'At rest the inside of the axon is about −65 mV compared with the outside (blue). The Na⁺/K⁺ pump keeps Na⁺ low and K⁺ high inside, and almost all the voltage-gated channels are shut. The real spike lasts about 1 ms, so everything here is slowed down thousands of times.',
      highlight: ['pump', 'bilayer'], focusOn: [OVERVIEW],
      labels: [{ part: 'pump', text: 'Na⁺/K⁺ pump' }, { part: 'nav', text: 'Na⁺ channel (closed)' }],
      sources: [HH52, KANDEL] },
    { id: 'threshold', t0: 3.4, t1: 6.8, title: 'Threshold is reached',
      text: 'Current from the part of the axon that has already fired flows ahead and depolarises the membrane. A few Na⁺ channels open. Once the inside passes about −55 mV (the threshold) so many open that the voltage runs away upwards.',
      highlight: ['nav', 'electrode'], focusOn: [OVERVIEW],
      labels: [{ part: 'nav', text: 'Na⁺ channels starting to open' }, { part: 'electrode', text: 'electrode', side: 1, up: -1 }],
      sources: [HH52, KANDEL] },
    { id: 'rise', t0: 6.8, t1: 11, title: 'Na⁺ channels open: the rising phase',
      text: 'The Na⁺ channels swing open and Na⁺ rushes in (grey-blue), because there is far more outside. This pushes the inside from −55 mV up to about +40 mV in under half a millisecond, close to the Na⁺ equilibrium voltage of +50 mV.',
      highlight: ['nav', 'na'], focusOn: [CLOSE],
      labels: [{ part: 'nav', text: 'open Na⁺ channel' }, { part: 'na', text: 'Na⁺ flowing in', side: 1, up: 1 }],
      sources: [HH52, CATTERALL] },
    { id: 'fall', t0: 11, t1: 16, title: 'Na⁺ channels inactivate, K⁺ channels open',
      text: 'Within about a millisecond the inactivation gates (balls) plug the Na⁺ channels, and the slower K⁺ channels open. K⁺ flows out (purple), carrying positive charge away, so the voltage falls back towards −65 mV.',
      highlight: ['ball', 'kv', 'k'], focusOn: [CLOSE],
      labels: [{ part: 'ball', text: 'inactivation gate plugs the pore' }, { part: 'kv', text: 'open K⁺ channel', side: 1, up: 1 }, { part: 'k', text: 'K⁺ flowing out', side: -1, up: 1 }],
      sources: [HH52, ARMSTRONG, DOYLE] },
    { id: 'undershoot', t0: 16, t1: 21.4, title: 'Undershoot and the refractory period',
      text: 'The K⁺ channels close slowly, so for a few milliseconds the voltage dips below rest, to about −76 mV (blue). The Na⁺ channels are still plugged, so a second spike is hard or impossible for a short time: the refractory period.',
      highlight: ['ball', 'kv'], focusOn: [OVERVIEW],
      labels: [{ part: 'ball', text: 'Na⁺ channels still inactivated' }, { part: 'kv', text: 'K⁺ channels closing', side: 1, up: 1 }],
      sources: [HH52, KANDEL] },
    { id: 'travel', t0: 21.4, t1: 27.4, title: 'The wave travels on; the pump restores the balance',
      text: 'The gates reset and the membrane is ready again, while the wave has moved on along the axon. One spike moves only a tiny fraction of the ions; the Na⁺/K⁺ pump slowly restores the balance over seconds (it is drawn working throughout, and is not part of the model).',
      highlight: ['pump', 'na', 'k'], focusOn: [OVERVIEW],
      labels: [{ part: 'pump', text: 'Na⁺/K⁺ pump' }, { part: 'electrode', text: 'electrode', side: 1, up: -1 }],
      sources: [HH52, MORTH] },
  ],
};

// ---------- geometry ----------
const cap = (r, len, seg = 3, rad = 6) => new THREE.CapsuleGeometry(r, len, seg, rad);
const sph = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);

// low-poly on purpose: there are hundreds of each, and the GPU draws every instance
const cyl = (r, len) => new THREE.CylinderGeometry(r, r, len, 5, 1, true);
function naGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = k * HALF + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    parts.push(at(cyl(0.019, 0.09), c * 0.034, 0, s * 0.034));
    parts.push(at(sph(0.027, 5, 3), c * 0.03, 0.062, s * 0.03, 0, 0, 0, 1, 0.8, 1));
  }
  return mergeGeos(parts);
}
function kGeometry() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = k * HALF + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    parts.push(at(cyl(0.014, 0.085), c * 0.024, 0, s * 0.024));
  }
  parts.push(at(new THREE.TorusGeometry(0.027, 0.01, 3, 6), 0, 0.052, 0, HALF));
  return mergeGeos(parts);
}
function pumpGeometry() {
  return mergeGeos([
    at(cap(0.04, 0.06, 3, 7), 0, 0.01, 0),
    at(sph(0.058, 9, 6), 0, -0.078, 0, 0, 0, 0, 1, 0.8, 1),
    at(sph(0.03, 7, 5), 0.008, 0.108, 0),
    at(cap(0.02, 0.09, 2, 5), 0.06, 0.02, 0.01),
  ]);
}
const flap = (w, t) => { const g = new THREE.BoxGeometry(w, t, w); g.translate(0, 0, w / 2); return g; };

// A half-tube band between radii r0 and r1 (the back half, z <= 0), cut open along z = 0.
// Each vertex remembers its column (ix), so the heads can be coloured along the axon.
function band(r0, r1, nx = 120, na = 20) {
  const pos = [], nor = [], idx = [], col = [];
  const surf = (r, sg) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= na; j++) {
      const x = -XL + 2 * XL * i / nx, a = -HALF + Math.PI * j / na, uy = Math.sin(a), uz = -Math.cos(a);
      pos.push(x, r * uy, r * uz); nor.push(0, sg * uy, sg * uz); col.push(i);
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) {
      const a = base + i * (na + 1) + j, b = a + 1, c = a + na + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  };
  surf(r1, 1); surf(r0, -1);
  for (const sg of [1, -1]) {   // the cut faces at y = +r and y = -r (normal +z)
    const base = pos.length / 3;
    for (let i = 0; i <= nx; i++) { const x = -XL + 2 * XL * i / nx; pos.push(x, sg * r0, 0, x, sg * r1, 0); nor.push(0, 0, 1, 0, 0, 1); col.push(i, i); }
    for (let i = 0; i < nx; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  for (const [i, nrm] of [[0, -1], [nx, 1]]) {   // the open ends of the patch
    const base = pos.length / 3, x = -XL + 2 * XL * i / nx;
    for (let j = 0; j <= na; j++) { const a = -HALF + Math.PI * j / na, uy = Math.sin(a), uz = -Math.cos(a); pos.push(x, r0 * uy, r0 * uz, x, r1 * uy, r1 * uz); nor.push(nrm, 0, 0, nrm, 0, 0); col.push(i, i); }
    for (let j = 0; j < na; j++) { const a = base + j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  g.userData.col = Int16Array.from(col);
  return g;
}

// a fast integer hash to [0, 1)
const hash01 = n => { n = Math.imul((n ^ 61) ^ (n >>> 16), 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };
const smoothstep = u => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

const BLOCK = 0.25;          // seconds of timeline between fresh random draws for each channel
const N_NA = 520, N_K = 170, N_PUMP = 26;
const NA_CLOSED = 0xb4bcc8, NA_OPEN = 0x14d6b4, K_CLOSED = 0xc7b4d6, K_OPEN = 0xd02ff0, BALL_FREE = 0xc9b88f, BALL_PLUG = 0xe0892b;

function build(ctx) {
  const { rng } = ctx;
  const M = model();
  const root = new THREE.Group();
  const parts = [];
  const mk = (id, name, objects, body) => parts.push({ id, name, body, text: TXT[id][0], objects, sources: SRC[id] || [] });

  // ---- the membrane: five bands, outermost first ----
  const bands = [
    ['oh', RO - 0.012, RO, true], ['ot', RO - 0.028, RO - 0.012, false], ['ml', RO - 0.032, RO - 0.028, false],
    ['it', RO - 0.048, RO - 0.032, false], ['ih', RO - 0.06, RO - 0.048, true],
  ];
  const tailCol = { ot: 0xf0d89a, ml: 0xa8884a, it: 0xe9cf8c };
  const bandMeshes = {};
  for (const [id, r0, r1, heads] of bands) {
    const g = heads ? band(r0, r1) : band(r0, r1, 8, 20);
    let mat;
    if (heads) { mat = std(0xffffff, { r: 0.45, side: THREE.DoubleSide }); mat.vertexColors = true; }
    else {
      mat = std(tailCol[id], { r: 0.6, side: THREE.DoubleSide });
      const c = new THREE.Color(tailCol[id]), a = g.attributes.color;
      for (let v = 0; v < a.count; v++) a.setXYZ(v, c.r, c.g, c.b);
      mat.color.set(0xffffff); mat.vertexColors = true;
    }
    const m = new THREE.Mesh(g, mat);
    bandMeshes[id] = m; root.add(m);
  }
  mk('bilayer', 'Lipid bilayer', Object.values(bandMeshes));
  parts[0].noFade = true;        // the membrane is the voltage display: never fade it

  // the axoplasm: a faint blue wash just inside the membrane, so the axon has an inside to point at
  const washG = new THREE.CylinderGeometry(RO - 0.09, RO - 0.09, 2 * XL, 40, 1, true, HALF, Math.PI);   // the half with z <= 0
  washG.rotateZ(HALF);                                                                                   // axis along x
  const wash = new THREE.Mesh(washG, std(0x9ec1e6, { op: 0.1, side: THREE.DoubleSide }));
  wash.material.depthWrite = false;
  root.add(wash);
  mk('axon', 'Axon', [wash], 'axon');
  parts[parts.length - 1].noFade = true;

  // ---- where the proteins go: scattered with a minimum spacing ----
  const placed = [];
  const spot = (minD, aMin = -HALF + 0.03, aMax = HALF - 0.03) => {
    for (let tries = 0; tries < 400; tries++) {
      const x = rng.range(-XL + 0.4, XL - 0.4), a = rng.range(aMin, aMax), s = a * RM;
      if (placed.every(p => (p[0] - x) ** 2 + (p[1] - s) ** 2 > minD * minD)) { placed.push([x, s, minD]); return { x, a }; }
    }
    const x = rng.range(-XL, XL), a = rng.range(aMin, aMax); placed.push([x, a * RM]); return { x, a };
  };
  const Y = new THREE.Vector3(0, 1, 0);
  const frame = (x, a, roll) => {
    const u = new THREE.Vector3(0, Math.sin(a), -Math.cos(a));
    const q = new THREE.Quaternion().setFromUnitVectors(Y, u);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(u, roll));
    return { x, a, u, q, P: new THREE.Vector3(x, RM * u.y, RM * u.z) };
  };
  const pumps = Array.from({ length: N_PUMP }, () => { const s = spot(0.22); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const nas = Array.from({ length: N_NA }, () => { const s = spot(0.13); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const ks = Array.from({ length: N_K }, () => { const s = spot(0.11); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const lookup = c => { c.L = M.loc(c.x); };
  [...nas, ...ks, ...pumps].forEach(lookup);
  nas.forEach((c, i) => { c.id = i; c.u1 = rng.next(); c.u2 = rng.next(); });
  ks.forEach((c, i) => { c.id = 10000 + i; c.u1 = rng.next(); });

  const white = o => std(0xffffff, { r: 0.5, ...o });
  const big = g => g.scale(CS, CS, CS);
  const naBody = new InstSet(big(naGeometry()), white(), N_NA, 14), naGate = new InstSet(big(flap(0.044, 0.006)), std(0x3a3a3a, { r: 0.6 }), N_NA, 14);
  const naBall = new InstSet(big(sph(0.02, 5, 3)), white(), N_NA, 14);
  const kBody = new InstSet(big(kGeometry()), white(), N_K, 14), kGate = new InstSet(big(flap(0.032, 0.005)), std(0x3a3a3a, { r: 0.6 }), N_K, 14);
  const pumpBody = new InstSet(big(pumpGeometry()), white(), N_PUMP, 14);
  root.add(naBody.mesh, naGate.mesh, naBall.mesh, kBody.mesh, kGate.mesh, pumpBody.mesh);

  // ions: two per channel, three Na+ out and two K+ in per pump
  const ionNa = new InstSet(sph(0.042, 5, 3), std(0x8fb2e0, { r: 0.3, em: 0x6f98d0, ei: 0.6 }), N_NA * 2 + N_PUMP * 3, 14);
  const ionK = new InstSet(sph(0.042, 5, 3), std(0x9b59d0, { r: 0.3, em: 0x8a3fc8, ei: 0.6 }), N_K * 2 + N_PUMP * 2, 14);
  root.add(ionNa.mesh, ionK.mesh);

  // static bodies
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _lq = new THREE.Quaternion(), _e = new THREE.Euler();
  const putLocal = (set, i, c, lx, ly, lz, lq, sc = 1) => {
    _v.set(lx * CS, ly * CS, lz * CS).applyQuaternion(c.q).add(c.P);
    _q.copy(c.q); if (lq) _q.multiply(lq);
    _s.set(sc, sc, sc);
    _m.compose(_v, _q, _s);
    set.mesh.setMatrixAt(i, _m);
  };
  nas.forEach((c, i) => putLocal(naBody, i, c, 0, 0, 0)); naBody.flush();
  ks.forEach((c, i) => putLocal(kBody, i, c, 0, 0, 0)); kBody.flush();
  const gMat = new THREE.Color(0x5fa55a);
  pumps.forEach((c, i) => { putLocal(pumpBody, i, c, 0, 0, 0); pumpBody.mesh.setColorAt(i, gMat); }); pumpBody.flush();

  // the electrode: a glass micropipette through the top of the membrane
  const tipY = RM - 0.9, topY = RM + 3.8;
  const pip = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.045, topY - tipY, 14, 1, true), phys(0xd8e2ea, { op: 0.55, r: 0.1, cc: 0.8, side: THREE.DoubleSide }));
  pip.position.set(XE, (topY + tipY) / 2, -0.28);
  const tipDot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), std(0xd9342b, { em: 0xff3b30, ei: 0.8 }));
  tipDot.position.set(XE, tipY + 0.04, -0.28);
  root.add(pip, tipDot);
  mk('electrode', 'Recording electrode', [pip, tipDot]);
  mk('nav', 'Voltage-gated Na⁺ channel', [naBody.mesh, naGate.mesh]);
  mk('ball', 'Na⁺ inactivation gate', [naBall.mesh]);
  mk('kv', 'Voltage-gated K⁺ channel', [kBody.mesh, kGate.mesh]);
  mk('pump', 'Na⁺/K⁺ pump', [pumpBody.mesh], 'm_nakpump');
  mk('na', 'Sodium ions (Na⁺)', [ionNa.mesh]);
  mk('k', 'Potassium ions (K⁺)', [ionK.mesh]);
  parts.find(p => p.id === 'axon').body = 'axon';

  // ---- per-frame update ----
  const nCol = 121;
  const colR = new Float32Array(nCol), colG = new Float32Array(nCol), colB = new Float32Array(nCol);
  const colLoc = Array.from({ length: nCol }, (_, i) => M.loc(-XL + 2 * XL * i / (nCol - 1)));
  const heads = [bandMeshes.oh.geometry, bandMeshes.ih.geometry];
  let lastMs = -1;
  const recolour = (T) => {
    for (let i = 0; i < nCol; i++) {
      const k = lutIndex(M.bil(M.res.V, T, colLoc[i])) * 3;
      colR[i] = LUT[k]; colG[i] = LUT[k + 1]; colB[i] = LUT[k + 2];
    }
    for (const g of heads) {
      const a = g.attributes.color.array, ix = g.userData.col;
      for (let v = 0; v < ix.length; v++) { const j = ix[v]; a[v * 3] = colR[j]; a[v * 3 + 1] = colG[j]; a[v * 3 + 2] = colB[j]; }
      g.attributes.color.needsUpdate = true;
    }
  };
  const cNaC = new THREE.Color(NA_CLOSED), cNaO = new THREE.Color(NA_OPEN), cKC = new THREE.Color(K_CLOSED), cKO = new THREE.Color(K_OPEN);
  const cBF = new THREE.Color(BALL_FREE), cBP = new THREE.Color(BALL_PLUG), _c = new THREE.Color();
  const rx = ang => _lq.setFromEuler(_e.set(ang, 0, 0));
  const shiftOf = (c, which, k) => hash01(c.id * 977 + which * 131 + k) * 0.3;   // small shift of the channel's fixed draw
  const draw = (c, which, k, p) => {
    const u0 = which === 0 ? c.u1 : c.u2;
    let u = u0 + shiftOf(c, which, k); if (u >= 1) u -= 1;
    return u < p ? 1 : 0;
  };
  const stateAt = (c, which, k, T, field, pw) => draw(c, which, k, Math.pow(M.bil(field, T, c.L), pw));

  const ionPos = (set, i, c, s, dir, sc, wob) => {
    // dir +1: from outside to inside (Na+); -1: from inside to outside (K+)
    const d = dir > 0 ? 0.55 - 1.15 * s : -0.6 + 1.15 * s;
    const e = Math.sin(Math.PI * s) ** 0.6;
    const w = 0.014 * Math.sin(wob);
    set.set(i, c.P.x + w, c.P.y + c.u.y * d, c.P.z + c.u.z * d, sc * e);
  };
  function update(tl) {
    const ms = M.msAt(tl), T = M.tloc(ms);
    if (Math.abs(ms - lastMs) > 1e-5) { lastMs = ms; recolour(T); }
    const k = Math.floor(tl / BLOCK), f = smoothstep(tl / BLOCK - k);
    const T0 = M.tloc(M.msAt(k * BLOCK)), T1 = M.tloc(M.msAt((k + 1) * BLOCK));
    const phase = tl / 0.9;
    // Na+ channels: the gate swings with m^3 and the inactivation ball with h (draws against the model's probabilities)
    for (let i = 0; i < N_NA; i++) {
      const c = nas[i];
      const a = lerp(stateAt(c, 0, k, T0, M.res.m, 3), stateAt(c, 0, k + 1, T1, M.res.m, 3), f);
      const h = lerp(stateAt(c, 1, k, T0, M.res.h, 1), stateAt(c, 1, k + 1, T1, M.res.h, 1), f);
      const open = a * h;
      putLocal(naGate, i, c, 0, -0.052, -0.022, rx(a * 1.45));
      const bx = lerp(0.062, 0, h), by = lerp(-0.1, -0.066, h), bz = lerp(0.04, 0, h);
      putLocal(naBall, i, c, bx, by, bz);
      naBody.mesh.setColorAt(i, _c.copy(cNaC).lerp(cNaO, open));
      naBall.mesh.setColorAt(i, _c.copy(cBP).lerp(cBF, h));
      for (let j = 0; j < 2; j++) {
        const idx = i * 2 + j;
        if (open < 0.02) { if (c.shown) ionNa.hide(idx); continue; }
        ionPos(ionNa, idx, c, ((phase + j * 0.5 + c.u1 * 3) % 1 + 1) % 1, 1, open, tl * 7 + i + j);
      }
      c.shown = open >= 0.02;
    }
    // K+ channels: gate and colour follow n^4
    for (let i = 0; i < N_K; i++) {
      const c = ks[i];
      const o = lerp(stateAt(c, 0, k, T0, M.res.n, 4), stateAt(c, 0, k + 1, T1, M.res.n, 4), f);
      putLocal(kGate, i, c, 0, -0.05, -0.016, rx(o * 1.45));
      kBody.mesh.setColorAt(i, _c.copy(cKC).lerp(cKO, o));
      for (let j = 0; j < 2; j++) {
        const idx = i * 2 + j;
        if (o < 0.02) { if (c.shown) ionK.hide(idx); continue; }
        ionPos(ionK, idx, c, ((phase * 0.9 + j * 0.5 + c.u1 * 3) % 1 + 1) % 1, -1, o, tl * 6 + i + j);
      }
      c.shown = o >= 0.02;
    }
    // pumps: always working, slowly (not part of the model)
    for (let i = 0; i < N_PUMP; i++) {
      const c = pumps[i], pp = tl / 3.2 + i * 0.37;
      for (let j = 0; j < 3; j++) { const s = (((pp + j / 3) % 1) + 1) % 1; const d = -0.5 + 1.0 * s, e = Math.sin(Math.PI * s) ** 0.6; ionNa.set(N_NA * 2 + i * 3 + j, c.P.x + 0.03, c.P.y + c.u.y * d, c.P.z + c.u.z * d, e); }
      for (let j = 0; j < 2; j++) { const s = (((pp + 0.17 + j / 2) % 1) + 1) % 1; const d = 0.5 - 1.0 * s, e = Math.sin(Math.PI * s) ** 0.6; ionK.set(N_K * 2 + i * 2 + j, c.P.x - 0.03, c.P.y + c.u.y * d, c.P.z + c.u.z * d, e); }
    }
    for (const s of [naGate, naBall, kGate, ionNa, ionK]) s.flush();
    naBody.flush(); kBody.flush();
  }
  update(0);

  const tr = M.traces, tEnd = CABLE.tEnd;
  const panel = [
    { kind: 'trace', id: 'vm', title: 'Voltage at the electrode', xLabel: 'time (ms, real)', yLabel: 'mV', xRange: [0, tEnd], yRange: [-85, 50], xTicks: [0, 2, 4, 6, 8, 10, 12], yTicks: [-80, -40, 0, 40],
      series: [{ label: 'V', color: '#c0622f', x: tr.t, y: tr.V }], cursorAt: tl => M.msAt(tl) },
    { kind: 'trace', id: 'g', title: 'Conductances', xLabel: 'time (ms, real)', yLabel: 'mS/cm²', xRange: [0, tEnd], yRange: [0, Math.ceil(Math.max(...tr.gNa, ...tr.gK) / 5) * 5], xTicks: [0, 2, 4, 6, 8, 10, 12],
      yTicks: Array.from({ length: Math.floor(Math.ceil(Math.max(...tr.gNa, ...tr.gK) / 5) * 5 / 10) + 1 }, (_, i) => i * 10),
      series: [{ label: 'g Na', color: '#19a58c', x: tr.t, y: tr.gNa }, { label: 'g K', color: '#a02fc0', x: tr.t, y: tr.gK }], cursorAt: tl => M.msAt(tl), height: 112 },
  ];
  return { root, parts, update, setLayer() {}, panel };
}

register({
  id: 'actionPotential', name: 'Action potential', body: 'axon', parent: 'synapse',
  text: 'An action potential on the axon membrane, cut open and seen side-on, driven by the Hodgkin-Huxley model. Channels open with the model\'s probabilities, and the membrane is coloured by voltage. The real spike lasts about 1 ms, so time is slowed thousands of times, and the 2 µm patch stands for 1 mm of axon (length is squeezed about 500 times) so that the travelling wave is visible.',
  span: VIEWS.actionPotential.span,
  anchor: anchorFor('synapse', 'actionPotential', [0, 2.7, 0]),
  camera: { ...VIEWS.actionPotential.camera, minDist: 1.1, maxDist: 40 },
  limits: { minAzimuth: -0.9, maxAzimuth: 0.9, minPolar: 0.95, maxPolar: 2.0 },
  fitWidth: 5.5,
  build,
  timeline: apTimeline,
});

