// Level 6: an action potential on the axon membrane, driven by the Hodgkin-Huxley model.
// Scene units: 1 unit is 100 nm. An unmyelinated axon 0.6 um across, seen side-on and cut open
// along its length (the front half, z > 0, is removed). The membrane is a lipid bilayer drawn as
// five bands (5 nm), with voltage-gated Na+ and K+ channels and a few Na+/K+ pumps embedded. The
// proteins are organic blobs (kit/proteins.js) in a low and a high detail version, switched by
// the pixel rule, per protein instance (InstancedLod, engine/detail.js).
//
// What is real and what is not:
//  - The voltage, m, h and n at every position and time come from the Hodgkin-Huxley cable in
//    ../models/hh.js (squid-axon parameters, 6.3 C), precomputed once. Channels open with the
//    probabilities the model gives (m^3 h for Na+, n^4 for K+).
//  - Time is slowed thousands of times (the real spike lasts about 1 ms).
//  - Space is compressed: a real action potential is a wave about a millimetre long, so a 2 um
//    patch sees almost the same voltage everywhere. To make the wave visible, the 2 um patch stands
//    for 1 mm of axon. The trace panel is exact: it is the voltage at one point against real time.
//  - Everything is drawn at true size: channels and pumps about 10 nm, hydrated ions about 0.4 nm across.
//    Small things are seen by zooming in. Channel numbers are illustrative; their Na+:K+ ratio roughly
//    follows the maximum conductances (120 : 36 mS/cm2). A cluster of channels sits beside the electrode
//    so that a close-up there always shows each kind.
import * as THREE from 'three';
import { register } from '../registry.js';
import { phys, std } from '../kit/materials.js';
import { InstSet } from '../kit/instances.js';
import { moleculeLods, moleculeFeature, InstancedLod } from '../kit/proteins.js';
import { detail } from '../engine/detail.js';
import { pastelMaterial } from '../kit/blobs.js';
import { VIEWS, anchorFor } from './layout.js';
import { cachedCable, crossingTime, HH } from '../models/hh.js';
import { attachKnowledge } from '../../../knowledge/steps.js';

const RO = 3.0;                          // outer surface of the membrane (axon radius, 0.3 um)
const RM = RO - 0.025;                   // middle of the bilayer (5 nm thick)
const XL = 10;                           // the patch runs from -XL to +XL (2 um)
const XE = 0;                            // where the electrode is (scene x)
const HALF = Math.PI / 2;
const CS = 1;                            // true size
const NMU = 0.01;                        // scene units per nanometre
let built_n = 0;                         // makes each built scene's detail group names unique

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
  const tr = Array.from(res.t), Ve = [], gNa = [], gK = [], mm = [], hh = [], nn = [];
  for (let it = 0; it < res.nt; it++) {
    Ve.push(V(it));
    gNa.push(HH.gNa * res.m[it * nx + ie] ** 3 * res.h[it * nx + ie]);
    gK.push(HH.gK * res.n[it * nx + ie] ** 4);
    mm.push(res.m[it * nx + ie]); hh.push(res.h[it * nx + ie]); nn.push(res.n[it * nx + ie]);   // the gates at the electrode (for the model panel)
  }
  return (MODEL = { res, ev, msAt, loc, tloc, bil, traces: { t: tr, V: Ve, gNa, gK, m: mm, h: hh, n: nn } });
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
const ARMSTRONG = { cite: 'Armstrong & Bezanilla, J Gen Physiol 1977;70:567-590', note: 'Inactivation of the sodium channel (the classic ball-and-chain model of fast inactivation)' };
const SINGER = { cite: 'Singer & Nicolson, Science 1972;175:720-731', note: 'The fluid mosaic model of the structure of cell membranes' };
const HH39 = { cite: 'Hodgkin & Huxley, Nature 1939;144:710-711', note: 'Action potentials recorded from inside a nerve fibre' };

const TXT = {
  bilayer: ['The cell membrane is a lipid bilayer about 5 nm thick: two leaflets with the oily tails facing each other (cream) and the water-loving heads outside (coloured). Here the heads are coloured by the voltage across the membrane, from blue (about −70 mV) to warm (+30 mV).'],
  axon: ['The axon is the thin cable that carries a neuron\'s output away from the cell body. This one is 0.6 µm across, a typical size for a fine unmyelinated axon, cut open along its length. Zoomed right out, the patch you see is only 2 µm long.'],
  nav: ['Voltage-gated Na⁺ channels open when the membrane depolarises. Open, they let Na⁺ flow in, which depolarises it further and opens more channels. About 10 nm tall, drawn at life size (zoom in to see it); the number of channels is illustrative.'],
  ball: ['The inactivation gate: the III–IV linker of the Na⁺ channel, whose IFM motif (isoleucine-phenylalanine-methionine) swings in and blocks the pore a fraction of a millisecond after it opens (shown simplified, in orange). This stops the flow and is why a spike ends and cannot restart at once. Historically this was called the "ball-and-chain" model; the IFM motif is the modern name for the plug.'],
  kv: ['Voltage-gated K⁺ channels open more slowly than the Na⁺ channels. Open, they let K⁺ flow out of the axon, which pushes the voltage back down. Four subunits form the pore. About 10 nm across, drawn at life size.'],
  pump: ['The Na⁺/K⁺ pump uses ATP to push 3 Na⁺ out and 2 K⁺ in. It keeps Na⁺ low and K⁺ high inside, which is what the channels draw on. It is slow, so there are only a few here (about 10 × 12 nm, drawn at life size), and the Hodgkin-Huxley model does not include it.'],
  na: ['Na⁺ ions (pale blue) are far more concentrated outside the axon, so they rush in when Na⁺ channels open. Each is drawn at life size as a hydrated ion (the ion with its shell of water), about 0.4 nm across, so you have to zoom right in; only the ones crossing open channels are drawn.'],
  k: ['K⁺ ions (purple) are concentrated inside the axon, so they flow out when K⁺ channels open. Each is drawn at life size as a hydrated ion, about 0.4 nm across; only the ones crossing open channels are drawn.'],
  naPump: ['Sodium ions (Na⁺) being pushed OUT of the axon by the Na⁺/K⁺ pump, three per cycle, using ATP. Drawn paler than the ions crossing the channels, and shown only before and after the spike.'],
  kPump: ['Potassium ions (K⁺) being pushed INTO the axon by the Na⁺/K⁺ pump, two per cycle, using ATP. Drawn paler than the ions crossing the channels, and shown only before and after the spike.'],
  electrode: ['A recording electrode: a glass micropipette that physiologists push into an axon to record the voltage across the membrane at one point. It is a lab instrument, not part of the body, and is drawn only so you can see what is being measured. This is how Hodgkin and Huxley recorded the action potential (1939, and the 1952 model). The graph in the side panel is what it records, in real milliseconds, while the picture around it is slowed down thousands of times and the 2 µm patch stands for 1 mm of axon.'],
};
const SRC = {
  bilayer: [SINGER], axon: [KANDEL], nav: [CATTERALL, HH52], ball: [ARMSTRONG], kv: [DOYLE, HH52], pump: [MORTH],
  na: [HH52], k: [HH52], naPump: [MORTH], kPump: [MORTH], electrode: [HH39, HH52],
};

const SPOT = (x, y, z, r) => ({ at: [x, y, z], r });
const OVERVIEW = SPOT(0, 0.6, -1.4, 1.8);   // a little above the axon's middle, so the top edge sits low enough for a label above it
// close-ups on one channel of the cluster (about 18 nm across, so a 0.4 nm ion is about 20 px): build() moves these onto a channel that is open during the step
const HERO_NA = SPOT(XE + 1, RM - 0.02, -0.1, 0.045), HERO_K = SPOT(XE + 1, RM - 0.02, -0.1, 0.06);
const CLOSE = SPOT(XE + 0.75, RM - 0.1, -0.3, 0.16);   // about 190 nm wide: the electrode on the left, a cluster of channels beside it, the membrane edge-on at the cut (channels span it, ions cross it)
const THRESH = SPOT(XE - 3.7, RM - 1.1, -1.0, 1.3);   // about 1.3 µm wide: the front of the wave on its way to the electrode, with channels 14 px across
const UNDER = SPOT(XE - 1.5, RM - 1.0, -1.0, 0.8);
const X_THRESH = [XE - 5.5, XE + 0.4], X_UNDER = [XE - 5.5, XE + 2.5];   // where the live marks may sit: inside the views above
// a spot on the inner wall (the curved face seen from inside), for a colour note
const wallAt = (x, y) => [x, y, -Math.sqrt(RM * RM - y * y)];

export const apTimeline = {
  duration: 27.4,
  title: 'How the pulse travels',
  // prev / next / models / status come from src/knowledge/steps/actionPotential.json
  steps: attachKnowledge('actionPotential', [
    { id: 'rest', t0: 0, t1: 3.4, title: 'Resting membrane (−65 mV)',
      text: 'At rest the inside of the axon is about 65 mV more negative than the outside, which is why the membrane is blue. The Na⁺/K⁺ pump keeps Na⁺ low and K⁺ high inside, and almost all the voltage-gated channels are shut. The real spike lasts about 1 ms; here it is slowed down thousands of times.',
      highlight: ['pump', 'bilayer', 'naPump', 'electrode'], focusOn: [CLOSE],
      labels: [{ part: 'pump', text: 'Na⁺/K⁺ pump', side: -1, up: -1 }, { part: 'nav', text: 'Na⁺ channel (closed)', side: 1, up: -1 }, { part: 'bilayer', at: wallAt(XE + 1.3, RM - 0.55), text: 'membrane: blue = resting voltage (−65 mV)', note: true }, { part: 'electrode', at: [XE, RO + 0.2, -0.28], text: 'recording electrode (a lab probe,\nnot part of the axon)\nmeasures the voltage graph →', side: 1, up: -1, above: [XE, RO + 0.05, 0] }],
      sources: [HH52, KANDEL] },
    { id: 'threshold', t0: 3.4, t1: 6.8, title: 'Threshold is reached',
      text: 'Current from the part of the axon that has already fired flows ahead and depolarises the membrane. A few Na⁺ channels open. Once the inside passes about −55 mV (the threshold) so many open that the voltage runs away upwards.',
      highlight: ['nav', 'electrode'], focusOn: [THRESH],
      labels: [{ part: 'nav', text: 'Na⁺ channels: almost all still shut,\na few starting to open', side: 1, up: 1 }, { part: 'bilayer', at: wallAt(XE - 4.5, RM - 1.4), text: 'orange = has fired, blue = not yet', note: true }, { part: 'electrode', at: [XE, RO + 0.2, -0.28], text: 'recording electrode (a lab probe,\nnot part of the axon)\nmeasures the voltage graph →', side: 1, up: -1, above: [XE, RO + 0.05, 0] }],
      sources: [HH52, KANDEL] },
    { id: 'rise', t0: 6.8, t1: 11, title: 'Na⁺ channels open: the rising phase',
      text: 'There is far more sodium outside, so it rushes in. This pushes the inside from −55 mV up to about +40 mV in under half a millisecond, close to the Na⁺ equilibrium voltage of +50 mV. Ions queue at the outer mouth of each open channel, cross the pore, and build up on the inside.',
      highlight: ['nav', 'na'], focusOn: [HERO_NA], viewDir: [0, 0.3, 1],
      labels: [{ part: 'nav', text: 'open Na⁺ channel:\nNa⁺ flows in ↓' }],   // the ring sits on the channel the ions stream through (a single ion soon passes behind the membrane)
      sources: [HH52, CATTERALL] },
    { id: 'fall', t0: 11, t1: 16, title: 'Na⁺ channels inactivate, K⁺ channels open',
      text: 'Within about a millisecond each Na⁺ channel is plugged by its inactivation gate (the III–IV linker\'s IFM motif, orange, which swings in and blocks the pore), and the slower K⁺ channels open. Potassium is concentrated inside, so it flows out, carrying positive charge away, and the voltage falls back towards −65 mV.',
      highlight: ['ball', 'kv', 'k'], focusOn: [HERO_K], viewDir: [0, 0.3, 1],
      labels: [{ part: 'ball', text: 'inactivation gate plugs the pore' }, { part: 'kv', text: 'open K⁺ channel:\nK⁺ flows out ↑', side: 1, up: 1 }],
      sources: [HH52, ARMSTRONG, DOYLE] },
    { id: 'undershoot', t0: 16, t1: 21.4, title: 'Undershoot and the refractory period',
      text: 'The K⁺ channels close slowly, so for a few milliseconds the voltage dips below rest, to about −76 mV (the membrane turns a deeper blue). The Na⁺ channels are still plugged, so a second spike is hard or impossible for a short time: the refractory period.',
      highlight: ['ball', 'kv'], focusOn: [UNDER],
      labels: [{ part: 'ball', text: 'Na⁺ channels still inactivated' }, { part: 'kv', text: 'K⁺ channels: shut again', side: 1, up: 1 }, { part: 'bilayer', text: 'deeper blue = below rest', note: true }],
      sources: [HH52, KANDEL] },
    { id: 'travel', t0: 21.4, t1: 27.4, title: 'The wave travels on; the pump restores the balance',
      text: 'The gates reset and the membrane is ready again, while the wave has moved on along the axon. One spike moves only a tiny fraction of the ions; the Na⁺/K⁺ pump slowly restores the balance over seconds (it is drawn working throughout, and is not part of the model).',
      highlight: ['pump', 'naPump', 'kPump'], focusOn: [CLOSE],
      labels: [{ part: 'pump', text: 'Na⁺/K⁺ pump: 3 Na⁺ out, 2 K⁺ in' }],
      sources: [HH52, MORTH] },
  ]),
};

// ---------- geometry ----------
const sph = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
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
const NI = 6;                // ions in flight per open channel
const N_NA = 320, N_K = 110, N_PUMP = 26;
const NA_CLOSED = 0x6f8f8a, NA_OPEN = 0x00f5c8, K_CLOSED = 0xcfc6dc, K_OPEN = 0xe020ff, BALL_FREE = 0xd9ccaa, BALL_PLUG = 0xe8892b;

function build(ctx) {
  const { rng } = ctx;
  const M = model();
  const root = new THREE.Group();
  const parts = [];
  const mk = (id, name, objects, body) => parts.push({ id, name, body, text: TXT[id][0], objects, sources: SRC[id] || [] });

  // ---- the membrane: five bands, outermost first ----
  const bands = [
    ['oh', RO - 0.01, RO, true], ['ot', RO - 0.0235, RO - 0.01, false], ['ml', RO - 0.0265, RO - 0.0235, false],
    ['it', RO - 0.04, RO - 0.0265, false], ['ih', RO - 0.05, RO - 0.04, true],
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
  const spot = (minD, aMin = -HALF + 0.03, aMax = HALF - 0.03, xMin = -XL + 0.4, xMax = XL - 0.4) => {
    for (let tries = 0; tries < 400; tries++) {
      const x = rng.range(xMin, xMax), a = rng.range(aMin, aMax), s = a * RM;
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
  // a cluster on the lower wall, facing the camera, so the close-ups always have each kind of channel in view and ions can be seen coming through the pores
  const cl = n => Array.from({ length: n }, () => spot(0.11, 0.1, 0.5, XE + 0.1, XE + 1.4));
  const clNa = cl(60), clK = cl(16);
  // the pumps sit in the strip along the cut edge that the first and last steps look at
  const clP = Array.from({ length: 4 }, () => spot(0.2, HALF - 0.5, HALF - 0.2, XE + 0.1, XE + 1.4));
  const pumps = Array.from({ length: N_PUMP }, (_, i) => { const s = i < clP.length ? clP[i] : spot(0.2); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const nas = Array.from({ length: N_NA }, (_, i) => { const s = i < clNa.length ? clNa[i] : spot(0.19); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const ks = Array.from({ length: N_K }, (_, i) => { const s = i < clK.length ? clK[i] : spot(0.17); return frame(s.x, s.a, rng.range(0, 6.28)); });
  const lookup = c => { c.L = M.loc(c.x); };
  [...nas, ...ks, ...pumps].forEach(lookup);
  nas.forEach((c, i) => { c.id = i; c.u1 = rng.next(); c.u2 = rng.next(); });
  ks.forEach((c, i) => { c.id = 10000 + i; c.u1 = rng.next(); });

  // proteins: organic blobs, two levels of detail each, drawn CS times life size
  const GS = NMU * CS;
  const lods = [];
  const lodSet = (name, count, mat = pastelMaterial(0xffffff, { vertexColors: true })) => {
    const geos = moleculeLods(name, { scale: GS });
    const set = new InstSet(geos.lo, mat, count, 14);
    lods.push({ name, il: new InstancedLod(set, geos, moleculeFeature(name) * GS) });
    return set;
  };
  const gateMat = () => pastelMaterial(0x6a6f7a, { vertexColors: true });
  const naBody = lodSet('nav', N_NA), naGate = lodSet('gate', N_NA, gateMat());
  const naBall = lodSet('ball', N_NA);
  const kBody = lodSet('kv', N_K), kGate = lodSet('gateSmall', N_K, gateMat());
  const pumpBody = lodSet('pump', N_PUMP);
  root.add(naBody.mesh, naGate.mesh, naBall.mesh, kBody.mesh, kGate.mesh, pumpBody.mesh);

  // ions: two per channel, three Na+ out and two K+ in per pump
  const ionNa = new InstSet(sph(0.002, 8, 6), std(0x8fb2e0, { r: 0.3, em: 0x6f98d0, ei: 0.6 }), N_NA * NI, 14);
  const ionK = new InstSet(sph(0.002, 8, 6), std(0x9b59d0, { r: 0.3, em: 0x8a3fc8, ei: 0.6 }), N_K * NI, 14);
  // the pump's own ions are separate parts (they move the opposite way: Na+ out, K+ in) and are drawn smaller and paler
  const ionNaP = new InstSet(sph(0.002, 8, 6), std(0xc9d6e8, { r: 0.4, em: 0x8aa0c0, ei: 0.3 }), N_PUMP * 3, 14);
  const ionKP = new InstSet(sph(0.002, 8, 6), std(0xcdb3e0, { r: 0.4, em: 0x9a78b8, ei: 0.3 }), N_PUMP * 2, 14);
  root.add(ionNa.mesh, ionK.mesh, ionNaP.mesh, ionKP.mesh);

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
  const gMat = new THREE.Color(0x9bd994);
  pumps.forEach((c, i) => { putLocal(pumpBody, i, c, 0, 0, 0); pumpBody.mesh.setColorAt(i, gMat); }); pumpBody.flush();

  // the electrode: a lab glass micropipette (clear, with a thin silver wire inside), so it never reads as anatomy
  const tipY = RM - 0.9, topY = RM + 3.8;
  const pip = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.045, topY - tipY, 16, 1, true), phys(0xcfe6f2, { op: 0.28, r: 0.05, cc: 0.8, side: THREE.DoubleSide, em: 0x9fd0e8, ei: 0.25 }));
  pip.position.set(XE, (topY + tipY) / 2, -0.28);
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, topY - tipY + 0.6, 6), phys(0xd9dde2, { r: 0.2, metal: 0.9 }));
  wire.position.set(XE, (topY + tipY) / 2 + 0.3, -0.28);
  const tipDot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), phys(0xd9dde2, { r: 0.2, metal: 0.9 }));
  tipDot.position.set(XE, tipY + 0.02, -0.28);
  root.add(pip, wire, tipDot);
  mk('electrode', 'Recording electrode (lab probe)', [tipDot, pip, wire]);   // the label rings the tip, where the voltage is read
  mk('nav', 'Voltage-gated Na⁺ channel', [naBody.mesh, naGate.mesh]);
  mk('ball', 'Na⁺ inactivation gate', [naBall.mesh]);
  mk('kv', 'Voltage-gated K⁺ channel', [kBody.mesh, kGate.mesh]);
  // labels pick a copy whose state matches what the label says ("open Na⁺ channel" never rings a shut one)
  const byId = id => parts.find(q => q.id === id);
  byId('nav').anchorOk = (i, L) => { const c = nas[i]; if (!c || c.open === undefined) return true; return /shut|clos/.test(L?.text || '') ? c.open < 0.1 : /starting/.test(L?.text || '') ? c.open > 0.04 : /open/.test(L?.text || '') ? c.open > 0.5 : /clos|shut/.test(L?.text || '') ? c.open < 0.1 : true; };
  byId('ball').anchorOk = (i, L) => { const c = nas[i]; if (!c || c.h === undefined) return true; return /plug|inactivat/.test(L?.text || '') ? c.h < 0.3 : true; };
  byId('kv').anchorOk = (i, L) => { const c = ks[i]; if (!c || c.open === undefined) return true; return /open/.test(L?.text || '') ? c.open > 0.5 : /clos/.test(L?.text || '') ? c.open > 0.08 && c.open < 0.6 : true; };
  mk('pump', 'Na⁺/K⁺ pump', [pumpBody.mesh], 'm_nakpump');
  mk('na', 'Sodium ions (Na⁺)', [ionNa.mesh]);
  mk('k', 'Potassium ions (K⁺)', [ionK.mesh]);
  mk('naPump', 'Na⁺ pumped out', [ionNaP.mesh]);
  mk('kPump', 'K⁺ pumped in', [ionKP.mesh]);
  parts.find(p => p.id === 'axon').body = 'axon';
  // labels for the ions hang on a copy just outside the mouth it is heading for (the pore itself is hidden by the channel protein)
  const nearMouth = v => 30 * Math.abs(Math.hypot(v.y, v.z) - (RM - 0.06)) + 0.6 * Math.max(0, RM - v.y);   // just inside the inner mouth, in the open
  for (const id of ['na', 'k']) { const q = parts.find(p => p.id === id); q.anchorPenalty = nearMouth; q.anchorMinScale = 0.5; }
  parts.find(p => p.id === 'naPump').anchorPenalty = () => 0;   // (only copies that are fully visible)
  parts.find(p => p.id === 'kPump').anchorPenalty = () => 0;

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

  // One ion's life, s from 0 to 1. Na+ (dir +1) starts OUTSIDE at full size, is drawn in towards the channel mouth,
  // crosses the pore, then drifts away from the mouth on the inside, spreading out as it fades: so the ions pile up on
  // the inside. K+ (dir -1) is the mirror image.
  const sstep = (a0, a1, x) => { const u = Math.min(1, Math.max(0, (x - a0) / (a1 - a0))); return u * u * (3 - 2 * u); };
  const ionPos = (set, i, c, j, s, dir, open, wob) => {
    // along the pore axis, in nm/100: the ion waits crowded at the mouth it comes from (0 to 0.4), crosses the pore quickly (0.4 to 0.6),
    // then drifts away from the other mouth (0.6 to 1); the pore is 5 nm long and the ion starts and ends 7 nm from the middle
    const g = s < 0.4 ? -0.07 + 0.025 * (s / 0.4) : s < 0.6 ? -0.045 + 0.09 * ((s - 0.4) / 0.2) : 0.045 + 0.025 * ((s - 0.6) / 0.4);
    const d = dir > 0 ? -g : g;
    const e = sstep(0, 0.08, s) * (1 - sstep(0.72, 0.86, s)) * open;
    if (e < 0.01) { set.hide(i); return; }
    const lx = hash01(c.id * 13 + j * 7 + 1) * 2 - 1, lt = hash01(c.id * 29 + j * 3 + 5) * 2 - 1;
    const amp = 0.03 * (1 - sstep(0, 0.36, s)) + 0.04 * sstep(0.6, 1, s);       // funnelled in towards the mouth it comes from, then spread out on the far side
    const w = 0.002 * Math.sin(wob);
    const x = c.P.x + w + lx * amp, tt = lt * amp;
    const px = c.P.y + c.u.y * d + c.u.z * tt, pz = c.P.z + c.u.z * d - c.u.y * tt;
    set.set(i, x, px, pz, e);
  };
  // live labels that ride on the wave, so the colour explains itself
  const marks = [];
  function updateMarks(T) {
    marks.length = 0;
    let xp = null, vp = -1e9, xu = null, vu = 1e9;
    for (let j = 0; j <= 120; j++) {
      const x = -XL + (2 * XL) * j / 120, v = M.bil(M.res.V, T, M.loc(x));
      if (x >= X_THRESH[0] && x <= X_THRESH[1] && v > vp) { vp = v; xp = x; }
      if (x >= X_UNDER[0] && x <= X_UNDER[1] && v < vu) { vu = v; xu = x; }
    }
    if (vp > -40) marks.push({ steps: ['threshold'], at: [xp, RO + 0.4, -0.2], text: vp < 0 ? `Threshold passed here (${Math.round(vp)} mV): more Na⁺ channels open, the voltage runs away upwards` : `Action potential here (${Math.round(vp)} mV): Na⁺ rushes in, inside turns positive`, strong: true });
    if (vu < -69 && xu !== null && (xp === null || Math.abs(xu - xp) > 2.5)) marks.push({ steps: ['undershoot'], at: [xu, RO + 0.4, -0.2], text: `Undershoot (${Math.round(vu)} mV): K⁺ flowing out, below rest` });
  }
  function update(tl) {
    const ms = M.msAt(tl), T = M.tloc(ms);
    if (Math.abs(ms - lastMs) > 1e-5) { lastMs = ms; recolour(T); updateMarks(T); }
    const k = Math.floor(tl / BLOCK), f = smoothstep(tl / BLOCK - k);
    const T0 = M.tloc(M.msAt(k * BLOCK)), T1 = M.tloc(M.msAt((k + 1) * BLOCK));
    const phase = tl / 0.9;
    // Na+ channels: the gate swings with m^3 and the inactivation ball with h (draws against the model's probabilities)
    for (let i = 0; i < N_NA; i++) {
      const c = nas[i];
      const a = lerp(stateAt(c, 0, k, T0, M.res.m, 3), stateAt(c, 0, k + 1, T1, M.res.m, 3), f);
      const h = lerp(stateAt(c, 1, k, T0, M.res.h, 1), stateAt(c, 1, k + 1, T1, M.res.h, 1), f);
      const open = a * h;
      c.open = open; c.h = h;
      putLocal(naGate, i, c, 0, -0.033, -0.015, rx(a * 1.45));   // the activation gate: a lens at the inner mouth of the pore, hinged at one edge
      const pl = 1 - h;                                          // 1: the inactivation gate has swung in and plugs the pore
      putLocal(naBall, i, c, lerp(0.046, 0, pl), lerp(-0.074, -0.043, pl), lerp(0.028, 0, pl));
      putLocal(naBody, i, c, 0, 0, 0);
      naBody.mesh.setColorAt(i, _c.copy(cNaC).lerp(cNaO, open));
      naBall.mesh.setColorAt(i, _c.copy(cBP).lerp(cBF, h));
      for (let j = 0; j < NI; j++) {
        const idx = i * NI + j;
        if (open < 0.02) { if (c.shown) { ionNa.hide(idx); } continue; }
        ionPos(ionNa, idx, c, j, ((phase + j / NI + c.u1 * 3) % 1 + 1) % 1, 1, open, tl * 7 + i + j);
      }
      c.shown = open >= 0.02;
    }
    // K+ channels: gate and colour follow n^4
    for (let i = 0; i < N_K; i++) {
      const c = ks[i];
      const o = lerp(stateAt(c, 0, k, T0, M.res.n, 4), stateAt(c, 0, k + 1, T1, M.res.n, 4), f);
      putLocal(kGate, i, c, 0, -0.033, -0.012, rx(o * 1.45));
      putLocal(kBody, i, c, 0, 0, 0);
      c.open = o;
      kBody.mesh.setColorAt(i, _c.copy(cKC).lerp(cKO, o));
      for (let j = 0; j < NI; j++) {
        const idx = i * NI + j;
        if (o < 0.02) { if (c.shown) { ionK.hide(idx); } continue; }
        ionPos(ionK, idx, c, j, ((phase * 0.9 + j / NI + c.u1 * 3) % 1 + 1) % 1, -1, o, tl * 6 + i + j);
      }
      c.shown = o >= 0.02;
    }
    // pumps: always working, slowly (not part of the model)
    // the pump's ions are shown only before and after the spike: while Na+ is meant to be flowing in, a few Na+ moving out would confuse
    const pv = 1 - smoothstep(Math.min(1, Math.max(0, (tl - 5.4) / 1.4))) + smoothstep(Math.min(1, Math.max(0, (tl - 21.4) / 1.6)));
    for (let i = 0; i < N_PUMP; i++) {
      const c = pumps[i], pp = tl / 3.2 + i * 0.37;
      for (let j = 0; j < 3; j++) { const s = (((pp + j / 3) % 1) + 1) % 1; const d = -0.06 + 0.12 * s, e = Math.sin(Math.PI * s) ** 0.6 * pv; ionNaP.set(i * 3 + j, c.P.x + 0.004, c.P.y + c.u.y * d, c.P.z + c.u.z * d, e); }
      for (let j = 0; j < 2; j++) { const s = (((pp + 0.17 + j / 2) % 1) + 1) % 1; const d = 0.06 - 0.12 * s, e = Math.sin(Math.PI * s) ** 0.6 * pv; ionKP.set(i * 2 + j, c.P.x - 0.004, c.P.y + c.u.y * d, c.P.z + c.u.z * d, e); }
    }
    for (const s of [naGate, naBall, kGate, ionNa, ionK, ionNaP, ionKP]) s.flush();
    naBody.flush(); kBody.flush();
  }
  // ---- the close-up channels: the cluster channel that is open for most of the step (drawn from the same model draws as update) ----
  const openNaAt = (c, tl) => { const k = Math.floor(tl / BLOCK), f = smoothstep(tl / BLOCK - k), T0 = M.tloc(M.msAt(k * BLOCK)), T1 = M.tloc(M.msAt((k + 1) * BLOCK));
    return lerp(stateAt(c, 0, k, T0, M.res.m, 3), stateAt(c, 0, k + 1, T1, M.res.m, 3), f) * lerp(stateAt(c, 1, k, T0, M.res.h, 1), stateAt(c, 1, k + 1, T1, M.res.h, 1), f); };
  const openKAt = (c, tl) => { const k = Math.floor(tl / BLOCK), f = smoothstep(tl / BLOCK - k), T0 = M.tloc(M.msAt(k * BLOCK)), T1 = M.tloc(M.msAt((k + 1) * BLOCK));
    return lerp(stateAt(c, 0, k, T0, M.res.n, 4), stateAt(c, 0, k + 1, T1, M.res.n, 4), f); };
  const naHAt = (c, tl) => { const k = Math.floor(tl / BLOCK), f = smoothstep(tl / BLOCK - k), T0 = M.tloc(M.msAt(k * BLOCK)), T1 = M.tloc(M.msAt((k + 1) * BLOCK));
    return lerp(stateAt(c, 1, k, T0, M.res.h, 1), stateAt(c, 1, k + 1, T1, M.res.h, 1), f); };
  const hero = (spot, list, fn, t0, t1, extra = null) => {
    const times = []; for (let t = t0; t <= t1 + 1e-9; t += 0.25) times.push(t);
    let best = null, bs = -1;
    for (const c of list) { const sc = Math.min(...[0.5, 0.8].map(u => fn(c, t0 + (t1 - t0) * u))) * 10 + times.reduce((n, t) => n + fn(c, t), 0) / times.length + (extra ? extra(c, t0, t1) : 0); if (sc > bs) { bs = sc; best = c; } }
    const p = best.P.clone().addScaledVector(best.u, -0.02);
    spot.at = [p.x, p.y, p.z];
  };
  const facing = c => Math.abs(c.a) < 0.6;   // on the lower wall, which faces the camera
  hero(HERO_NA, nas.filter(facing), openNaAt, 6.8, 11);
  // the K+ close-up should also hold a Na+ channel plugged by its inactivation gate (the step labels one), at both checked times
  const plugged = (c, t0, t1) => { let best = 0; for (const n of nas.filter(facing)) if (Math.hypot(n.P.x - c.P.x, n.P.y - c.P.y, n.P.z - c.P.z) < 0.08) { const ok = [0.5, 0.8].every(u => naHAt(n, t0 + (t1 - t0) * u) < 0.2); if (ok) best = 30; } return best; };
  hero(HERO_K, ks.slice(0, clK.length), openKAt, 11, 16, plugged);   // the K+ cluster sits among the dense Na+ cluster
  update(0);

  const tr = M.traces, tEnd = CABLE.tEnd;
  const panel = [
    { kind: 'trace', id: 'vm', title: 'Voltage measured by the electrode', xLabel: 'time (ms, real)', yLabel: 'mV', xRange: [0, tEnd], yRange: [-85, 50], xTicks: [0, 2, 4, 6, 8, 10, 12], yTicks: [-80, -40, 0, 40],
      series: [{ label: 'V', color: '#c0622f', x: tr.t, y: tr.V }], cursorAt: tl => M.msAt(tl) },
    { kind: 'trace', id: 'g', title: 'Conductances', xLabel: 'time (ms, real)', yLabel: 'mS/cm²', xRange: [0, tEnd], yRange: [0, Math.ceil(Math.max(...tr.gNa, ...tr.gK) / 5) * 5], xTicks: [0, 2, 4, 6, 8, 10, 12],
      yTicks: Array.from({ length: Math.floor(Math.ceil(Math.max(...tr.gNa, ...tr.gK) / 5) * 5 / 10) + 1 }, (_, i) => i * 10),
      series: [{ label: 'g Na', color: '#19a58c', x: tr.t, y: tr.gNa }, { label: 'g K', color: '#a02fc0', x: tr.t, y: tr.gK }], cursorAt: tl => M.msAt(tl), height: 112 },
  ];
  for (const { il } of lods) il.attach(parts);
  const built = { root, parts, update, setLayer() {}, panel, marks, lodGroups: [], dispose() { for (const n of groupNames) detail.unregister(n); } };
  // every protein set is a detail group of this scene: the engine calls detail.view each frame, which sets each instance's level
  const groupNames = lods.map(({ name, il }, k) => { const n = `actionPotential:${++built_n}:${k}:${name}`; const g = il.group(n); built.lodGroups.push(g); detail.register(g, built); return n; });
  return built;
}

register({
  id: 'actionPotential', name: 'Action potential', body: 'axon', parent: 'synapse',
  text: 'An action potential on the axon membrane, cut open and seen side-on, driven by the Hodgkin-Huxley model. Channels open with the model\'s probabilities, and the membrane is coloured by voltage. The real spike lasts about 1 ms, so time is slowed thousands of times, and the 2 µm patch stands for 1 mm of axon (length is squeezed about 500 times) so that the travelling wave is visible.',
  what: 'an axon sliced open along its length. The curved wall is its membrane, seen from inside the axon, studded with ion channels. The wall is coloured by the voltage across the membrane (key below), not by what is inside or outside. Along the top edge you see the membrane side-on, with the outside of the axon above it. The pulse sweeps from left to right. A recording electrode (lab probe) is shown measuring the voltage at one point.',
  legend: { title: 'Membrane voltage (inside vs outside)', gradient: ['#2a62c9', '#7fb2e8', '#efe9dd', '#f3b25f', '#e0502a'], ticks: ['−70 mV (rest)', '−20', '+30 mV (peak)'],
    items: [['#00f5c8', 'Na⁺ channel, open'], ['#6f8f8a', 'Na⁺ channel, shut'], ['#e020ff', 'K⁺ channel, open'], ['#8fb2e0', 'Na⁺ ion'], ['#9b59d0', 'K⁺ ion']] },
  regions: [
    { at: [1.9, RO + 0.45, -0.15], text: 'outside', steps: ['rest'] }, { at: [1.9, RO - 0.55, -0.15], text: 'inside', steps: ['rest'] },
    { at: [1.9, RO + 0.45, -0.15], text: 'outside: lots of Na⁺', steps: ['rise'] }, { at: [1.9, RO - 0.55, -0.15], text: 'inside: little Na⁺', steps: ['rise'] },
    { at: [1.9, RO + 0.45, -0.15], text: 'outside: little K⁺', steps: ['fall'] }, { at: [1.9, RO - 0.55, -0.15], text: 'inside: lots of K⁺', steps: ['fall'] },
    { at: [-7.5, RO + 0.55, -0.2], text: 'outside the axon' },
    { at: [-6.5, -0.6, -1.6], text: 'membrane, seen from inside' },
    { at: [7.2, RO - 0.25, 0], text: 'membrane (cut edge)' },
    { at: [5.5, -RO - 0.55, -0.2], text: 'pulse travels →' },
  ],
  span: VIEWS.actionPotential.span,
  anchor: anchorFor('synapse', 'actionPotential', [0, 2.7, 0]),
  camera: { ...VIEWS.actionPotential.camera, minDist: 0.05, maxDist: 40 },
  nav: {
    // built extent from XL (10), RO (3.0) and electrode topY (~20 x 10.4 x 3.0 units = 2.0 x 1.04 x 0.30 µm), +z extended to 1.7x zoom-out
    bounds: { min: [-11.5, -3.5, -3.5], max: [11.5, 8.5, 12] },
  },
  limits: { minAzimuth: -0.9, maxAzimuth: 0.9, minPolar: 0.95, maxPolar: 2.0 },
  fitWidth: 5.5,
  build,
  timeline: apTimeline,
});

