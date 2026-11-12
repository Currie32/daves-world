// What the model says at the timeline moment now: voltage, gates, conductances and the four currents of the
// membrane equation, at the recording electrode. Everything is read from the same precomputed Hodgkin-Huxley
// cable that drives the 3D scene (apModel), so the numbers match the picture.
import { apModel } from '../../../lib/explorer/places/actionPotential.js';
import { HH } from '../../../lib/explorer/models/hh.js';

const SD = 0.05;   // ms between samples in the cable results (CABLE.sampleDt)
const at = (arr, f) => { const i = Math.min(arr.length - 2, Math.max(0, Math.floor(f))), u = Math.min(1, Math.max(0, f - i)); return arr[i] + (arr[i + 1] - arr[i]) * u; };

export function liveAt(timelineT) {
  const M = apModel(), tr = M.traces, ms = M.msAt(timelineT), f = ms / SD;
  const V = at(tr.V, f), dV = (at(tr.V, f + 1) - at(tr.V, Math.max(0, f - 1))) / (2 * SD);
  const gNa = at(tr.gNa, f), gK = at(tr.gK, f);
  const INa = gNa * (V - HH.ENa), IK = gK * (V - HH.EK), IL = HH.gL * (V - HH.EL);
  const cap = HH.Cm * dV;
  return { ms, V, gNa, gK, gL: HH.gL, m: at(tr.m, f), h: at(tr.h, f), n: at(tr.n, f), INa, IK, IL, cap, Iext: cap + INa + IK + IL };
}

// the whole traces (for drawing): t in ms, V, gNa, gK
export const traces = () => apModel().traces;
