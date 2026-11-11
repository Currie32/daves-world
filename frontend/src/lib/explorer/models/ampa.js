// The AMPA receptor cycle as a pure function of timeline time (no three.js, no randomness).
//
// This is a SCRIPTED illustration, not a kinetic simulation: the numbers below are the drawn
// positions of the parts, easing through the six stages in the order described in the literature
// (Armstrong & Gouaux 2000; Sobolevsky et al. 2009; Sun et al. 2002). The open-probability
// panel plots these same numbers, so it shows what the picture shows, not a measurement.
//
//   closed: 0 = clamshells open (nothing bound), 1 = clamshells closed around glutamate
//   gate:   0 = the M3 gate is shut, 1 = open
//   intact: 1 = the D1 lobes of each LBD dimer touch, 0 = the dimer interface has separated
//
// One loop is 24 s and every event lies inside it, so t = 0 and t = 24 are the same state.
import { seg } from '../kit/anim.js';

export const AMPA_T = 24;

// event times (seconds into the loop)
export const EV = {
  arrive: [3.6, 7.6],       // glutamate diffuses in and docks (staggered a little per molecule)
  close: [8.0, 10.8],       // clamshells close
  open: [11.0, 13.4],       // gate opens (the linkers have been pulled)
  desens: [19.0, 20.4],     // the LBD dimer interface separates
  shut: [19.8, 21.4],       // the gate closes with glutamate still bound
  leave: [21.8, 23.7],      // clamshells reopen and glutamate leaves
  reset: [22.6, 23.8],      // the dimer interface re-forms
};

const wrapT = t => ((t % AMPA_T) + AMPA_T) % AMPA_T;

export function ampaState(t) {
  const u = wrapT(t);
  const closed = seg(u, EV.close[0], EV.close[1]) - seg(u, EV.leave[0], EV.leave[1] - 0.3);
  const gate = seg(u, EV.open[0], EV.open[1]) - seg(u, EV.shut[0], EV.shut[1]);
  const intact = 1 - seg(u, EV.desens[0], EV.desens[1]) + seg(u, EV.reset[0], EV.reset[1]);
  return { t: u, closed, gate, intact };
}

// open probability curve for the panel, sampled at n + 1 points over the loop
export function openCurve(n = 240) {
  const x = [], gate = [], closed = [], intact = [];
  for (let i = 0; i <= n; i++) {
    const t = (AMPA_T * i) / n, s = ampaState(t);
    x.push(t); gate.push(s.gate); closed.push(s.closed); intact.push(s.intact);
  }
  return { x, gate, closed, intact };
}
