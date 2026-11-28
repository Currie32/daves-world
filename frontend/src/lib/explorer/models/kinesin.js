// Kinesin-1 and dynein walking on a microtubule, as seeded pure functions of time (no three.js, no clocks).
//
// This is a SCRIPTED illustration with real step geometry, not a kinetic simulation: the drawn positions follow the published
// step sizes, and the waiting times are drawn from a seeded random generator so the walk looks irregular like the real one.
// Same inputs always give the same walk.
//
// Facts used (every one in src/knowledge/sources.json):
//   - kinesin moves in 8 nm steps                                   Svoboda et al. 1993 (svoboda-1993)
//   - one ATP is hydrolysed per 8 nm step                           Schnitzer & Block 1997 (schnitzer-block-1997)
//   - hand over hand: the two heads alternate, each moving 16 nm    Yildiz et al. 2004 (yildiz-2004)
//     per step, so the molecule's centre moves 8 nm
//   - single kinesin molecules are processive (many steps before    Howard, Hudspeth & Vale 1989 (howard-1989):
//     letting go) at speeds of a fraction of a micrometre a second   we aim for about 0.6 um/s, below the 0.8 um/s ceiling
//   - dynein steps towards the minus end, mostly 8 nm but variable,  Reck-Peterson et al. 2006 (reck-peterson-2006)
//     with side steps and back steps
//   - a patch of tau makes kinesin let go                           Dixit et al. 2008 (dixit-2008)
//
// NOT from the sources (illustrative numbers chosen for the picture, said so on screen where they matter):
//   - the waiting-time distribution (a 4 ms minimum plus an exponential with mean 5.5 ms) gives about 80 steps a second;
//   - the proportions of dynein stride kinds (8 nm: 50 %, 16 nm: 15 %, 24 nm: 5 %, back: 15 %, side: 15 %);
//   - the swing of a head takes 3 ms here. In life it is far faster (microseconds); it is stretched so that the 100x slowed picture shows it.
//
// Time. The functions take REAL seconds. The scene shows time slowed by SLOW (100): a picture second is 0.01 real seconds.
//
// Geometry along the microtubule is in nm along its axis, positive towards the plus end. A binding site is a beta-tubulin: sites are
// 8 nm apart, site n is at y = 8 n + 4.
import { createRng } from '../rng.js';

export const SLOW = 100;                       // the picture runs this many times slower than life
export const STEP_NM = 8;                      // svoboda-1993: kinesin step, and the spacing of binding sites
export const HEAD_STEP_NM = 16;                // yildiz-2004: each head moves 16 nm per step (hand over hand)
export const SITE0_NM = 4;                     // site n is at SITE0_NM + STEP_NM * n
export const siteY = n => SITE0_NM + STEP_NM * n;

export const KIN = {
  dwellMin: 0.004, dwellMean: 0.0055,          // s: waiting for ATP (illustrative: about 80 steps/s with the swing)
  swing: 0.003,                                // s: the swing of the rear head (stretched for the picture)
  lag: 0.0008,                                 // s: from ATP binding to the start of the swing
  approach: 0.003,                             // s: an ATP diffuses in during the last part of the wait
  adpLeave: 0.004,                             // s: the used molecule (ADP) drifts away after the next swing starts
  stallProb: 0.28, stallMin: 0.05, stallMax: 0.12,   // Alzheimer's layer: long pauses (s, real; 5 to 12 s slowed)
  hold: 0.02,                                  // s: at a tau patch the walker waits this long, then lets go
  drift: 0.03,                                 // s: after letting go the whole motor drifts off over this time
};
export const DYN = {
  dwellMin: 0.006, dwellMean: 0.009, swing: 0.004,
  stall: { prob: 0.45, min: 0.08, max: 0.2 },  // Alzheimer's layer: dynein barely moves
  minGap: 2, maxGap: 4,                        // heads stay 2 to 4 sites (16 to 32 nm) apart: the rings (13 nm) never overlap
  // stride kinds (illustrative proportions): [kind, probability]
  kinds: [['f1', 0.50], ['f2', 0.15], ['f3', 0.05], ['back', 0.15], ['side', 0.15]],
};

const easeInOut = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const clamp01 = x => Math.min(1, Math.max(0, x));

// ---------- kinesin ----------
const kinCache = new Map();

// The whole walk as a list of steps. o: { seed, stall, startSite, letGoSite, steps }
//  startSite: the rear head starts on this site, the front head on the next one
//  letGoSite: the walk ends when the front head reaches this site: it waits (hold) at a patch of tau, then lets go
export function kinesinSteps(o = {}) {
  const { seed = 'kinesin-b', stall = false, startSite = -9, letGoSite = null, steps = 700 } = o;
  const key = JSON.stringify([seed, stall, startSite, letGoSite, steps]);
  if (kinCache.has(key)) return kinCache.get(key);
  const rng = createRng(seed), recs = [];
  let t = 0, release = null;
  for (let k = 0; k < steps; k++) {
    const front = startSite + 1 + k;                         // the front head's site before this step
    if (letGoSite !== null && front >= letGoSite) { release = { t: t + KIN.hold, k }; break; }
    let D = KIN.dwellMin - KIN.dwellMean * Math.log(Math.max(rng.next(), 1e-9));
    const stalled = stall && rng.chance(KIN.stallProb);
    if (stalled) D += rng.range(KIN.stallMin, KIN.stallMax);
    const tBind = t + D, tSwing0 = tBind + KIN.lag, tSwing1 = tSwing0 + KIN.swing;
    recs.push({ k, head: k % 2, stalled, from: startSite + k, to: startSite + k + 2, front, tStart: t, tApproach: tBind - Math.min(D, KIN.approach), tBind, tSwing0, tSwing1 });
    t = tSwing1;
  }
  const out = { recs, release, startSite, tEnd: release ? release.t : t };
  kinCache.set(key, out);
  return out;
}

// -> the state of the walker at real time t (seconds)
//  { steps, heads: [{ site, y, bound, lift, swing }], centre, swinging, swingU, atps: [{ step, head, phase, u }], detached, paused }
//  head.y: nm along the axis (a swinging head is between its two sites); head.lift: 0..1, how far the head is off the lattice
//  atps: the ATP molecules (and used ones) that are drawn now. phase 'approach' (u: 0 far .. 1 at the head), 'bound' (ATP in the front head), 'used' (ADP, in what is now the rear head), 'leave' (u: 0 at the head .. 1 gone).
export function kinesinAt(t, o = {}) {
  const w = kinesinSteps(o), { recs, release, startSite } = w;
  // the record whose step has started: last one with tStart <= t
  let lo = 0, hi = recs.length - 1, r = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (recs[mid].tStart <= t) { r = mid; lo = mid + 1; } else hi = mid - 1; }
  if (t < 0) r = -1;
  const done = r < 0 ? 0 : (t >= recs[r].tSwing1 ? r + 1 : r);   // steps completed
  const cur = r >= 0 && r < recs.length && t >= recs[r].tSwing0 && t < recs[r].tSwing1 ? recs[r] : null;
  const site = h => (h === 0 ? startSite + 2 * Math.ceil(done / 2) : startSite + 1 + 2 * Math.floor(done / 2));
  const heads = [0, 1].map(h => ({ site: site(h), y: siteY(site(h)), bound: true, lift: 0, swing: 0 }));
  let swinging = -1, swingU = 0;
  if (cur) {
    swinging = cur.head; swingU = easeInOut((t - cur.tSwing0) / KIN.swing);
    const hd = heads[swinging];
    hd.y = siteY(cur.from) + HEAD_STEP_NM * swingU; hd.bound = false; hd.lift = Math.sin(Math.PI * swingU); hd.swing = swingU;
  }
  const detached = release && t >= release.t ? { u: clamp01((t - release.t) / KIN.drift), t: t - release.t } : null;
  if (detached) for (const h of heads) h.bound = false;
  // ATP molecules: the one for each step approaches, binds the front head, and the used one leaves at the next swing
  const atps = [];
  for (let i = Math.max(0, (r < 0 ? 0 : r) - 1); i < Math.min(recs.length, (r < 0 ? 0 : r) + 2); i++) {
    const c = recs[i], next = recs[i + 1];
    const frontHead = (c.head + 1) % 2;   // the head that is in front before this step (the one that does not swing)
    if (t >= c.tApproach && t < c.tBind) atps.push({ step: i, head: frontHead, phase: 'approach', u: clamp01((t - c.tApproach) / Math.max(1e-9, c.tBind - c.tApproach)) });
    else if (t >= c.tBind && t < c.tSwing1) atps.push({ step: i, head: frontHead, phase: 'bound', u: 0 });
    else if (t >= c.tSwing1 && (!next || t < next.tSwing0)) atps.push({ step: i, head: frontHead, phase: 'used', u: 0 });   // hydrolysed: ADP (and phosphate) still in the head, which is now the rear one
    else if (next && t >= next.tSwing0 && t < next.tSwing0 + KIN.adpLeave) atps.push({ step: i, head: frontHead, phase: 'leave', u: clamp01((t - next.tSwing0) / KIN.adpLeave) });
  }
  const centre = (heads[0].y + heads[1].y) / 2;
  const paused = !!detached || (!cur && r >= 0 && r < recs.length && recs[r].stalled && t >= recs[r].tStart && t < recs[r].tBind) || (!!release && !detached && t >= recs[recs.length - 1].tSwing1);
  return { t, steps: done, heads, centre, swinging, swingU, atps, detached, paused, startSite };
}

// the front-head site that the walker has reached when its picture time is `pictureT` seconds (to put a tau patch there)
export function kinesinSiteAt(pictureT, o = {}) {
  const s = kinesinAt(pictureT / SLOW, { ...o, letGoSite: null });
  return Math.max(s.heads[0].site, s.heads[1].site);
}

// ---------- dynein ----------
const dynCache = new Map();

// The whole walk of a two-headed dynein as a list of moves. Heads sit on sites (n, increasing towards the plus end) of one
// protofilament, and may step sideways to a neighbouring protofilament (side -1, 0, 1). o: { seed, stall, startSite, moves }
export function dyneinMoves(o = {}) {
  const { seed = 'dynein', stall = false, startSite = 8, moves = 900 } = o;
  const key = JSON.stringify([seed, stall, startSite, moves]);
  if (dynCache.has(key)) return dynCache.get(key);
  const rng = createRng(seed), recs = [];
  const heads = [{ n: startSite, side: 0 }, { n: startSite + 3, side: 0 }];   // head 0 leads (towards the minus end = lower n)
  let t = 0;
  const pick = () => { let u = rng.next(); for (const [k, p] of DYN.kinds) { if (u < p) return k; u -= p; } return 'f1'; };
  for (let m = 0; m < moves; m++) {
    let chosen = null;
    for (let tries = 0; tries < 12 && !chosen; tries++) {
      const kind = pick();
      // the trailing head moves most often
      const lead = heads[0].n <= heads[1].n ? 0 : 1, trail = 1 - lead;
      const who = rng.chance(0.72) ? trail : lead;
      const h = heads[who], o2 = heads[1 - who];
      let dn = 0, dside = 0;
      if (kind === 'f1') dn = -1; else if (kind === 'f2') dn = -2; else if (kind === 'f3') dn = -3; else if (kind === 'back') dn = 1;
      else dside = h.side === 0 ? (rng.chance(0.5) ? 1 : -1) : -h.side;
      const n2 = h.n + dn, gap = Math.abs(n2 - o2.n);
      const ahead = who === lead ? n2 <= o2.n : n2 >= o2.n;   // heads never swap order
      if (gap < DYN.minGap || gap > DYN.maxGap || !ahead && gap !== 0) continue;
      chosen = { who, kind, from: { n: h.n, side: h.side }, to: { n: n2, side: h.side + dside } };
    }
    if (!chosen) { chosen = { who: heads[0].n >= heads[1].n ? 0 : 1, kind: 'pause', from: null, to: null }; }
    let D = DYN.dwellMin - DYN.dwellMean * Math.log(Math.max(rng.next(), 1e-9));
    if (stall && rng.chance(DYN.stall.prob)) D += rng.range(DYN.stall.min, DYN.stall.max);
    const tSwing0 = t + D, tSwing1 = tSwing0 + DYN.swing;
    recs.push({ m, ...chosen, tStart: t, tSwing0, tSwing1, heads: heads.map(h => ({ ...h })) });
    if (chosen.to) { heads[chosen.who].n = chosen.to.n; heads[chosen.who].side = chosen.to.side; }
    t = tSwing1;
  }
  const out = { recs, startSite, tEnd: t };
  dynCache.set(key, out);
  return out;
}

// -> { moves, heads: [{ site, y, side, bound, lift, swing }], centre, stepping, u }
export function dyneinAt(t, o = {}) {
  const { recs, startSite } = dyneinMoves(o);
  let lo = 0, hi = recs.length - 1, r = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (recs[mid].tStart <= t) { r = mid; lo = mid + 1; } else hi = mid - 1; }
  const base = r < 0 ? [{ n: startSite, side: 0 }, { n: startSite + 3, side: 0 }] : recs[r].heads;
  const heads = base.map(h => ({ site: h.n, y: siteY(h.n), side: h.side, bound: true, lift: 0, swing: 0 }));
  let stepping = -1, u = 0, moves = r < 0 ? 0 : r;
  if (r >= 0) {
    const c = recs[r];
    if (c.to && t >= c.tSwing0 && t < c.tSwing1) {
      stepping = c.who; u = easeInOut((t - c.tSwing0) / DYN.swing);
      const hd = heads[stepping];
      hd.site = c.from.n; hd.y = siteY(c.from.n) + (siteY(c.to.n) - siteY(c.from.n)) * u;
      hd.side = c.from.side + (c.to.side - c.from.side) * u; hd.bound = false; hd.lift = Math.sin(Math.PI * u); hd.swing = u;
    } else if (t >= c.tSwing1) moves = r + 1;
    if (t >= c.tSwing1 && c.to) { const hd = heads[c.who]; hd.site = c.to.n; hd.y = siteY(c.to.n); hd.side = c.to.side; }
  }
  return { t, moves, heads, centre: (heads[0].y + heads[1].y) / 2, stepping, u };
}

// summary of the first `n` records of a dynein walk, for tests and for the text: forward / back / side counts and the displacement towards the minus end (nm)
export function dyneinSummary(o = {}, n = 600) {
  const { recs } = dyneinMoves({ ...o, moves: Math.max(n, o.moves || 0) });
  let fwd = 0, back = 0, side = 0, eight = 0, net = 0;
  for (const c of recs.slice(0, n)) {
    if (!c.to) continue;
    const dn = c.to.n - c.from.n;
    if (dn < 0) { fwd++; if (dn === -1) eight++; net += -dn * STEP_NM; }
    else if (dn > 0) { back++; net -= dn * STEP_NM; }
    else side++;
  }
  return { fwd, back, side, eight, net, time: recs[Math.min(n, recs.length) - 1].tSwing1 };
}
