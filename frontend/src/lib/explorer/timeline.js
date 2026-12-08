// Timeline: pure maths for a looping list of steps, plus a small player.
// def = { duration, steps: [{ id, t0, t1, title, text, highlight }] }

export function wrap(t, duration) {
  if (!(duration > 0)) return 0;
  if (t >= 0 && t < duration) return t;   // exact, so a step's own t0 never rounds into the previous step
  return ((t % duration) + duration) % duration;
}

// Index of the step containing time t (after wrapping). Gaps belong to the previous step.
export function stepIndexAt(def, t) {
  const tt = wrap(t, def.duration);
  let idx = 0;
  for (let i = 0; i < def.steps.length; i++) if (def.steps[i].t0 <= tt) idx = i;
  return idx;
}

// State at time t: { t, stepIndex, step, u (progress through the step, 0..1) }
export function stateAt(def, t) {
  const tt = wrap(t, def.duration);
  const stepIndex = stepIndexAt(def, tt);
  const step = def.steps[stepIndex];
  const u = step.t1 > step.t0 ? Math.min(1, Math.max(0, (tt - step.t0) / (step.t1 - step.t0))) : 0;
  return { t: tt, stepIndex, step, u };
}

// Start time of the next step (wraps from the last step to the first)
export function nextStepStart(def, t) {
  const i = stepIndexAt(def, t);
  return def.steps[(i + 1) % def.steps.length].t0;
}

// Start time of the previous step. If we are more than 0.4 s into a step this returns
// the start of the same step (like a media player's "previous" button).
export function prevStepStart(def, t) {
  const tt = wrap(t, def.duration);
  const i = stepIndexAt(def, tt);
  if (tt - def.steps[i].t0 > 0.4) return def.steps[i].t0;
  return def.steps[(i - 1 + def.steps.length) % def.steps.length].t0;
}

export const SPEEDS = [0.25, 0.5, 1];
// The ambient clock of explore mode (engine/tour.js) runs at the speed a tour opens at, so a place moves at the pace the reader knows.
export const AMB_SPEED = 0.5;

// The end time of a step that lies in (t0, t1] (moving forward, before wrapping), or null.
// `held` is an end we are already paused at, which may be crossed.
export function stepEndCrossed(def, t0, t1, held = null) {
  const D = def.duration, base = Math.floor(t0 / D) * D;
  let best = null;
  for (const k of [0, D]) for (const s of def.steps) {
    const e = base + k + s.t1;
    if (e > t0 + 1e-9 && e <= t1 && (held === null || Math.abs(wrap(e, D) - wrap(held, D)) > 1e-6) && (best === null || e < best)) best = e;
  }
  return best;
}

// A small stateful player around the pure functions.
export class Timeline {
  constructor(def) {
    this.def = def;
    this.t = 0;
    this.playing = true;
    this.speed = 1;
    this.stopAtSteps = false;   // pause at the end of each step until play is pressed again
    this._held = null;          // the step end we are paused at (crossing it again is allowed)
  }
  get duration() { return this.def.duration; }
  state() { return stateAt(this.def, this.t); }
  advance(dt) {
    if (!this.playing) return this.t;
    const t1 = this.t + dt * this.speed;
    if (this.stopAtSteps) {
      const end = stepEndCrossed(this.def, this.t, t1, this._held);
      if (end !== null) { this.t = wrap(end - 1e-4, this.def.duration); this._held = end; this.playing = false; return this.t; }
    }
    if (this._held !== null && Math.abs(wrap(t1, this.def.duration) - wrap(this._held, this.def.duration)) > 0.05) this._held = null;
    this.t = wrap(t1, this.def.duration);
    return this.t;
  }
  setTime(t) { this.t = wrap(t, this.def.duration); this._held = null; }
  play() { this.playing = true; }
  pause() { this.playing = false; }
  toggle() { this.playing = !this.playing; return this.playing; }
  setSpeed(s) { this.speed = s; }
  // jump to a step and pause (as clicking a step in the list does)
  goToStep(i) {
    const n = this.def.steps.length;
    this.t = this.def.steps[((i % n) + n) % n].t0;
    this.playing = false; this._held = null;
  }
  next() { this.t = nextStepStart(this.def, this.t); this._held = null; }
  prev() { this.t = prevStepStart(this.def, this.t); this._held = null; }
}
