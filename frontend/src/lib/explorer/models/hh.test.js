// Tests for the Hodgkin-Huxley solver. Tolerances were fixed before the results were looked at
// (see the brief for the explorer's action-potential place) and are not to be loosened to pass.
import { describe, it, expect } from 'vitest';
import { simulatePoint, simulateCable, steadyState, V_REST, conductionVelocity, cachedCable, HH } from './hh.js';
import { record } from './record.js';

const peak = r => Math.max(...r.V), trough = (r, from = 0) => { let m = Infinity; for (let i = 0; i < r.V.length; i++) if (r.t[i] >= from) m = Math.min(m, r.V[i]); return m; };
// width of the spike at half of its amplitude above rest (ms)
function halfWidth(r) {
  const half = (V_REST + peak(r)) / 2;
  let up = null, down = null;
  for (let i = 1; i < r.V.length; i++) {
    if (up === null && r.V[i - 1] < half && r.V[i] >= half) up = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (half - r.V[i - 1]) / (r.V[i] - r.V[i - 1]);
    if (up !== null && down === null && r.V[i - 1] >= half && r.V[i] < half) down = r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (r.V[i - 1] - half) / (r.V[i - 1] - r.V[i]);
  }
  return down - up;
}
const PULSE = { amp: 10, start: 5, dur: 1 };

describe('Hodgkin-Huxley single compartment (6.3 C)', () => {
  it('the resting potential is -65 mV, and a perturbed membrane settles back to it', () => {
    expect(Math.abs(V_REST + 65)).toBeLessThan(1);
    const r = simulatePoint({ tEnd: 100, V0: -75 });
    record('rest-potential', { V_REST, V_after_100ms_from_minus75: r.V[r.V.length - 1] });
    expect(Math.abs(r.V[r.V.length - 1] + 65)).toBeLessThan(1);
  });
  it('textbook steady-state gates at rest (m 0.053, h 0.596, n 0.318)', () => {
    const s = steadyState(-65);
    record('gates-at-rest', { m: s.m, h: s.h, n: s.n });
    expect(Math.abs(s.m - 0.0529)).toBeLessThan(0.005);
    expect(Math.abs(s.h - 0.5961)).toBeLessThan(0.005);
    expect(Math.abs(s.n - 0.3177)).toBeLessThan(0.005);
  });
  it('a suprathreshold pulse gives a spike peaking between +30 and +45 mV', () => {
    const r = simulatePoint({ tEnd: 30, stimulus: PULSE });
    record('spike-peak', { peak: peak(r) });
    expect(peak(r)).toBeGreaterThanOrEqual(30);
    expect(peak(r)).toBeLessThanOrEqual(45);
  });
  it('the spike undershoots below -70 mV', () => {
    const r = simulatePoint({ tEnd: 30, stimulus: PULSE });
    record('undershoot', { trough: trough(r, 8) });
    expect(trough(r, 8)).toBeLessThan(-70);
  });
  it('the spike width at half amplitude is 0.5 to 2.5 ms', () => {
    const w = halfWidth(simulatePoint({ tEnd: 30, stimulus: PULSE }));
    record('spike-width', { width_ms: w });
    expect(w).toBeGreaterThanOrEqual(0.5);
    expect(w).toBeLessThanOrEqual(2.5);
  });
  it('a subthreshold pulse gives no spike', () => {
    const r = simulatePoint({ tEnd: 30, stimulus: { amp: 1, start: 5, dur: 1 } });
    record('subthreshold', { peak: peak(r) });
    expect(peak(r)).toBeLessThan(-50);
  });
  it('is deterministic', () => {
    const a = simulatePoint({ tEnd: 20, stimulus: PULSE }), b = simulatePoint({ tEnd: 20, stimulus: PULSE });
    record('deterministic-point', { samples: a.V.length, max_abs_difference: Math.max(...a.V.map((v, i) => Math.abs(v - b.V[i]))) });
    expect(Array.from(a.V)).toEqual(Array.from(b.V));
  });
  it('gating variables stay between 0 and 1', () => {
    const r = simulatePoint({ tEnd: 30, stimulus: PULSE });
    record('gates-bounded', { min: Math.min(...r.m, ...r.h, ...r.n), max: Math.max(...r.m, ...r.h, ...r.n) });
    for (const k of ['m', 'h', 'n']) for (const v of r[k]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe('Hodgkin-Huxley cable', () => {
  // HH 1952: a 476 um squid axon, Ra = 35.4 ohm cm, computed 18.8 m/s at 18.5 C.
  // Rate constants scale by 3^((T-6.3)/10), so the 18.8 m/s comparison is made at 18.5 C.
  const big = { length: 60000, N: 240, diameter: 476, dt: 0.0004, tEnd: 8, T: 18.5, sampleDt: 0.01, stimulus: { amp: 300, start: 0.2, dur: 0.5, nodes: 4 } };
  it('conduction velocity of a 476 um axon at 18.5 C is within 30% of 18.8 m/s', () => {
    const r = simulateCable(big);
    const v = conductionVelocity(r, 15000, 45000);
    record('conduction-velocity', { velocity_m_per_s: v });
    expect(v).not.toBeNull();
    expect(v).toBeGreaterThanOrEqual(18.8 * 0.7);
    expect(v).toBeLessThanOrEqual(18.8 * 1.3);
  });
  it('the spike keeps its size as it travels', () => {
    const r = simulateCable(big);
    const at = x => { let b = 0; for (let i = 0; i < r.nx; i++) if (Math.abs(r.x[i] - x) < Math.abs(r.x[b] - x)) b = i; let m = -Infinity; for (let it = 0; it < r.nt; it++) m = Math.max(m, r.V[it * r.nx + b]); return m; };
    record('spike-keeps-size', { peak_at_15mm: at(15000), peak_at_45mm: at(45000), difference: Math.abs(at(45000) - at(15000)) });
    expect(at(15000)).toBeGreaterThan(25);
    expect(Math.abs(at(45000) - at(15000))).toBeLessThan(5);
  });
  it('velocity scales as the square root of diameter (x4 diameter gives x2, within 15%)', () => {
    // 24 mm cable, a 320 um stimulated end, velocity measured over the steady part (6 to 12 mm)
    const run = d => simulateCable({ length: 24000, N: 300, diameter: d, dt: 0.0002, tEnd: 14, T: 6.3, sampleDt: 0.02, stimulus: { amp: 300, start: 0.2, dur: 0.5, nodes: 4 } });
    const v1 = conductionVelocity(run(25), 6000, 12000), v2 = conductionVelocity(run(100), 6000, 12000);
    record('sqrt-diameter', { v_25um_m_per_s: v1, v_100um_m_per_s: v2, ratio: v2 / v1 });
    expect(v1).not.toBeNull(); expect(v2).not.toBeNull();
    expect(v2 / v1).toBeGreaterThan(2 * 0.85);
    expect(v2 / v1).toBeLessThan(2 * 1.15);
  });
  it('is deterministic, and a cached run returns the same arrays', () => {
    const o = { length: 400, N: 40, diameter: 1, dt: 0.0005, tEnd: 3 };
    const a = simulateCable(o), b = simulateCable(o);
    record('deterministic-cable', { samples: a.V.length, max_abs_difference: a.V.reduce((m, v, i) => Math.max(m, Math.abs(v - b.V[i])), 0), cached_same_object: cachedCable(o) === cachedCable(o) });
    expect(Array.from(a.V)).toEqual(Array.from(b.V));
    expect(cachedCable(o)).toBe(cachedCable(o));
  });
  it('refuses a step that breaks the diffusion stability limit', () => {
    let message = null; try { simulateCable({ length: 1000, N: 100, diameter: 100, dt: 0.01, tEnd: 1 }); } catch (e) { message = e.message; }
    record('stability-guard', { error: message });
    expect(() => simulateCable({ length: 1000, N: 100, diameter: 100, dt: 0.01, tEnd: 1 })).toThrow();
  });
  it('uses the published parameters', () => {
    record('published-parameters', { Cm: HH.Cm, gNa: HH.gNa, gK: HH.gK, gL: HH.gL, ENa: HH.ENa, EK: HH.EK, EL: HH.EL });
    expect([HH.Cm, HH.gNa, HH.gK, HH.gL, HH.ENa, HH.EK, HH.EL]).toEqual([1, 120, 36, 0.3, 50, -77, -54.387]);
  });
});
