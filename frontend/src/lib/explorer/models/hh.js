// Hodgkin-Huxley model of the squid giant axon: a single compartment and a 1D cable.
// Pure maths, no DOM and no three.js. Results are plain typed arrays, so a place can precompute
// once, cache, and let playback just read them.
//
// SOURCES
//   Hodgkin AL, Huxley AF. A quantitative description of membrane current and its application to
//   conduction and excitation in nerve. J Physiol 1952;117:500-544.
//     - membrane equation: Cm dV/dt = -(gNa m^3 h (V-ENa) + gK n^4 (V-EK) + gL (V-EL)) + I
//     - gating: dx/dt = alpha_x (1-x) - beta_x x for x = m, h, n
//     - conduction along the axon: the cable equation with axial resistivity Ra (35.4 ohm cm in the
//       paper), and the computed conduction velocity of 18.8 m/s at 18.5 C (their axon: 476 um across)
//     - the rate constants were measured at 6.3 C; for other temperatures they are multiplied by
//       3^((T-6.3)/10) (HH's temperature factor, Q10 = 3)
//   The parameters and rate functions below are the usual restatement in the modern sign
//   convention (membrane potential V = inside minus outside, rest about -65 mV, depolarisation
//   positive), as given in standard textbooks, for example Dayan & Abbott, Theoretical
//   Neuroscience, MIT Press, 2001 (the chapter on Hodgkin-Huxley-type conductance-based models).
//   HH's own paper uses V as the departure from rest, with the opposite sign.
//
//   Parameters (HH 1952): Cm = 1 uF/cm2; gNa = 120, gK = 36, gL = 0.3 mS/cm2;
//   ENa = +50, EK = -77, EL = -54.387 mV (EL is chosen so that the rest is -65 mV).
//
// Rate functions (V in mV, rates in 1/ms, modern convention):
//   alpha_n = 0.01 (V+55) / (1 - exp(-(V+55)/10))      beta_n = 0.125 exp(-(V+65)/80)
//   alpha_m = 0.1 (V+40) / (1 - exp(-(V+40)/10))       beta_m = 4 exp(-(V+65)/18)
//   alpha_h = 0.07 exp(-(V+65)/20)                     beta_h = 1 / (1 + exp(-(V+35)/10))
//
// What this is not: the squid giant axon is not a mammalian axon. Real neurons have more channel
// types and different kinetics; HH is the classic, validated first model of the mechanism.
// Ion concentrations are held constant in HH (the pump is not part of the model).
//
// Units: time ms, voltage mV, current density uA/cm2, conductance mS/cm2, lengths um in the API.

export const HH = Object.freeze({
  Cm: 1, gNa: 120, gK: 36, gL: 0.3, ENa: 50, EK: -77, EL: -54.387,
  Ra: 35.4,        // ohm cm, axial resistivity (HH 1952)
  T0: 6.3,         // degrees C at which the rate constants were measured
});

export const tempFactor = T => Math.pow(3, (T - HH.T0) / 10);

// x / (1 - exp(-x/y)), finite at x = 0
const vtrap = (x, y) => (Math.abs(x / y) < 1e-6 ? y * (1 - x / y / 2) : x / (1 - Math.exp(-x / y)));

export const alphaN = V => 0.01 * vtrap(V + 55, 10);
export const betaN = V => 0.125 * Math.exp(-(V + 65) / 80);
export const alphaM = V => 0.1 * vtrap(V + 40, 10);
export const betaM = V => 4 * Math.exp(-(V + 65) / 18);
export const alphaH = V => 0.07 * Math.exp(-(V + 65) / 20);
export const betaH = V => 1 / (1 + Math.exp(-(V + 35) / 10));

// steady-state gating variables at V
export function steadyState(V) {
  return {
    m: alphaM(V) / (alphaM(V) + betaM(V)),
    h: alphaH(V) / (alphaH(V) + betaH(V)),
    n: alphaN(V) / (alphaN(V) + betaN(V)),
  };
}

// total ionic current at steady-state gating (uA/cm2, outward positive)
const ionSS = V => { const s = steadyState(V); return HH.gNa * s.m ** 3 * s.h * (V - HH.ENa) + HH.gK * s.n ** 4 * (V - HH.EK) + HH.gL * (V - HH.EL); };

// resting potential: where the steady-state ionic current is zero (bisection)
export function restingPotential() {
  let a = -80, b = -50;
  for (let i = 0; i < 80; i++) { const c = (a + b) / 2; if (ionSS(a) * ionSS(c) <= 0) b = c; else a = c; }
  return (a + b) / 2;
}
export const V_REST = restingPotential();

// rates in one object (used by the single-compartment RK4)
function deriv(s, I, phi, out, kNa = 1, kK = 1) {
  const V = s[0], m = s[1], h = s[2], n = s[3];
  const INa = kNa * HH.gNa * m * m * m * h * (V - HH.ENa), IK = kK * HH.gK * n * n * n * n * (V - HH.EK), IL = HH.gL * (V - HH.EL);
  out[0] = (I - INa - IK - IL) / HH.Cm;
  out[1] = phi * (alphaM(V) * (1 - m) - betaM(V) * m);
  out[2] = phi * (alphaH(V) * (1 - h) - betaH(V) * h);
  out[3] = phi * (alphaN(V) * (1 - n) - betaN(V) * n);
}

const stimAt = (st, t) => (st && t >= st.start && t < st.start + st.dur ? st.amp : 0);

// Single compartment (a patch of membrane, no spatial spread), classical RK4 with a fixed step.
//   opts: { tEnd (ms), dt (ms, default 0.005), V0 (mV, default rest), T (C, default 6.3),
//           stimulus: { amp (uA/cm2), start (ms), dur (ms) },
//           gNaScale, gKScale (default 1): multiply the maximum conductances, e.g. 0.5 for half the channels (used by the 'try it' sliders) }
// Returns { t, V, m, h, n, INa, IK, IL } (Float64Arrays, one sample per step, including t = 0).
export function simulatePoint({ tEnd = 50, dt = 0.005, V0 = V_REST, T = HH.T0, stimulus = null, gNaScale = 1, gKScale = 1 } = {}) {
  const phi = tempFactor(T), N = Math.round(tEnd / dt) + 1;
  const out = { t: new Float64Array(N), V: new Float64Array(N), m: new Float64Array(N), h: new Float64Array(N), n: new Float64Array(N), INa: new Float64Array(N), IK: new Float64Array(N), IL: new Float64Array(N) };
  const ss = steadyState(V0);
  let s = [V0, ss.m, ss.h, ss.n];
  const k1 = [0, 0, 0, 0], k2 = [0, 0, 0, 0], k3 = [0, 0, 0, 0], k4 = [0, 0, 0, 0], tmp = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    out.t[i] = t; out.V[i] = s[0]; out.m[i] = s[1]; out.h[i] = s[2]; out.n[i] = s[3];
    out.INa[i] = gNaScale * HH.gNa * s[1] ** 3 * s[2] * (s[0] - HH.ENa);
    out.IK[i] = gKScale * HH.gK * s[3] ** 4 * (s[0] - HH.EK);
    out.IL[i] = HH.gL * (s[0] - HH.EL);
    // the stimulus is a square pulse; evaluate it at the middle of the step
    const I = stimAt(stimulus, t + dt / 2);
    deriv(s, I, phi, k1, gNaScale, gKScale);
    for (let j = 0; j < 4; j++) tmp[j] = s[j] + 0.5 * dt * k1[j];
    deriv(tmp, I, phi, k2, gNaScale, gKScale);
    for (let j = 0; j < 4; j++) tmp[j] = s[j] + 0.5 * dt * k2[j];
    deriv(tmp, I, phi, k3, gNaScale, gKScale);
    for (let j = 0; j < 4; j++) tmp[j] = s[j] + dt * k3[j];
    deriv(tmp, I, phi, k4, gNaScale, gKScale);
    for (let j = 0; j < 4; j++) s[j] += dt / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]);
  }
  return out;
}

// Rate tables (linear interpolation, 0.02 mV spacing) so the cable does not call exp() in its inner loop.
const TAB_LO = -140, TAB_HI = 100, TAB_DV = 0.02, TAB_N = Math.round((TAB_HI - TAB_LO) / TAB_DV) + 2;
let TABLES = null;
function tables() {
  if (TABLES) return TABLES;
  const t = { am: new Float64Array(TAB_N), bm: new Float64Array(TAB_N), ah: new Float64Array(TAB_N), bh: new Float64Array(TAB_N), an: new Float64Array(TAB_N), bn: new Float64Array(TAB_N) };
  for (let i = 0; i < TAB_N; i++) {
    const V = TAB_LO + i * TAB_DV;
    t.am[i] = alphaM(V); t.bm[i] = betaM(V); t.ah[i] = alphaH(V); t.bh[i] = betaH(V); t.an[i] = alphaN(V); t.bn[i] = betaN(V);
  }
  return (TABLES = t);
}

// Cable: an unbranched axon, sealed at both ends, N compartments.
//   Cm dV/dt = (d / 4Ra) d2V/dx2 - I_ion + I_stim      (HH 1952; d = diameter)
// Explicit (forward Euler) in time and centred in space, with a small fixed dt. dt must satisfy the
// diffusion limit dt < dx^2 / (2 D) with D = d / (4 Ra Cm); an error is thrown if it does not.
//   opts: { length (um), N, diameter (um), dt (ms), tEnd (ms), T (C, default 6.3), sampleDt (ms, default 0.05),
//           stimulus: { amp (uA/cm2), start (ms), dur (ms), nodes (how many compartments at the x = 0 end) } }
// Returns { x (um, compartment centres), t (ms), nx, nt, V, m, h, n, INa, IK } where the 2D fields are
// Float32Arrays indexed [it * nx + ix].
export function simulateCable({ length = 1000, N = 100, diameter = 1, dt = 0.0005, tEnd = 10, T = HH.T0, sampleDt = 0.05, stimulus = { amp: 200, start: 0.5, dur: 0.5, nodes: 2 } } = {}) {
  const phi = tempFactor(T), tab = tables();
  const dx = length / N / 1e4;                       // cm
  const d = diameter / 1e4;                          // cm
  const Dcoef = 1000 * d / (4 * HH.Ra) / HH.Cm;      // cm2/ms  (1000: mV/Ohm = mA, to uA)
  if (dt >= (dx * dx) / (2 * Dcoef)) throw new Error(`dt ${dt} ms is too large for stability (limit ${(dx * dx) / (2 * Dcoef)} ms)`);
  const ss = steadyState(V_REST);
  const V = new Float64Array(N).fill(V_REST), M = new Float64Array(N).fill(ss.m), H = new Float64Array(N).fill(ss.h), Nn = new Float64Array(N).fill(ss.n);
  const dV = new Float64Array(N);
  const nSteps = Math.round(tEnd / dt), every = Math.max(1, Math.round(sampleDt / dt)), nt = Math.floor(nSteps / every) + 1;
  const mk = () => new Float32Array(nt * N);
  const res = { x: new Float32Array(N), t: new Float32Array(nt), nx: N, nt, V: mk(), m: mk(), h: mk(), n: mk(), INa: mk(), IK: mk() };
  for (let i = 0; i < N; i++) res.x[i] = (i + 0.5) * length / N;
  const stimNodes = stimulus ? stimulus.nodes ?? 1 : 0;
  const k = Dcoef / (dx * dx);
  const { gNa, gK, gL, ENa, EK, EL, Cm } = HH;
  let row = 0;
  for (let step = 0; step <= nSteps; step++) {
    const t = step * dt;
    if (step % every === 0 && row < nt) {
      res.t[row] = t;
      for (let i = 0; i < N; i++) {
        const o = row * N + i, m = M[i], h = H[i], n = Nn[i];
        res.V[o] = V[i]; res.m[o] = m; res.h[o] = h; res.n[o] = n;
        res.INa[o] = gNa * m * m * m * h * (V[i] - ENa);
        res.IK[o] = gK * n * n * n * n * (V[i] - EK);
      }
      row++;
    }
    if (step === nSteps) break;
    const Is = stimulus ? stimAt(stimulus, t) : 0;
    for (let i = 0; i < N; i++) {
      const v = V[i], m = M[i], h = H[i], n = Nn[i];
      const left = i > 0 ? V[i - 1] : V[1], right = i < N - 1 ? V[i + 1] : V[N - 2];   // sealed ends
      const Iion = gNa * m * m * m * h * (v - ENa) + gK * n * n * n * n * (v - EK) + gL * (v - EL);
      dV[i] = (k * Cm * (left - 2 * v + right) - Iion + (i < stimNodes ? Is : 0)) / Cm;
      // gating (forward Euler with rates from the table)
      const f = (v - TAB_LO) / TAB_DV, j = Math.floor(f), u = f - j;
      const am = tab.am[j] + u * (tab.am[j + 1] - tab.am[j]), bm = tab.bm[j] + u * (tab.bm[j + 1] - tab.bm[j]);
      const ah = tab.ah[j] + u * (tab.ah[j + 1] - tab.ah[j]), bh = tab.bh[j] + u * (tab.bh[j + 1] - tab.bh[j]);
      const an = tab.an[j] + u * (tab.an[j + 1] - tab.an[j]), bn = tab.bn[j] + u * (tab.bn[j + 1] - tab.bn[j]);
      M[i] = m + dt * phi * (am * (1 - m) - bm * m);
      H[i] = h + dt * phi * (ah * (1 - h) - bh * h);
      Nn[i] = n + dt * phi * (an * (1 - n) - bn * n);
    }
    for (let i = 0; i < N; i++) V[i] += dt * dV[i];
  }
  return res;
}

// Time (ms) at which node ix first crosses `level` mV going up (linear interpolation), or null.
export function crossingTime(res, ix, level = 0) {
  for (let it = 1; it < res.nt; it++) {
    const a = res.V[(it - 1) * res.nx + ix], b = res.V[it * res.nx + ix];
    if (a < level && b >= level) return res.t[it - 1] + (res.t[it] - res.t[it - 1]) * (level - a) / (b - a);
  }
  return null;
}

// Conduction velocity (m/s) between the nodes nearest xa and xb (um), from the upward crossings of `level`.
export function conductionVelocity(res, xa, xb, level = 0) {
  const near = x => { let b = 0; for (let i = 1; i < res.nx; i++) if (Math.abs(res.x[i] - x) < Math.abs(res.x[b] - x)) b = i; return b; };
  const ia = near(xa), ib = near(xb), ta = crossingTime(res, ia, level), tb = crossingTime(res, ib, level);
  if (ta === null || tb === null) return null;
  return ((res.x[ib] - res.x[ia]) / (tb - ta)) * 1e-3;   // um/ms = 1e-3 m/s
}

// Cache: the same options always give the same arrays, so compute once.
const cache = new Map();
export function cachedCable(opts) {
  const key = JSON.stringify(opts);
  if (!cache.has(key)) cache.set(key, simulateCable(opts));
  return cache.get(key);
}
