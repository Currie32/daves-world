// Timeline: pure maths for a looping list of steps, plus a small player.
// def = { duration, steps: [{ id, t0, t1, title, text, highlight }] }

export function wrap(t, duration) {
  if (!(duration > 0)) return 0;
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

// A small stateful player around the pure functions.
export class Timeline {
  constructor(def) {
    this.def = def;
    this.t = 0;
    this.playing = true;
    this.speed = 1;
  }
  get duration() { return this.def.duration; }
  state() { return stateAt(this.def, this.t); }
  advance(dt) {
    if (this.playing) this.t = wrap(this.t + dt * this.speed, this.def.duration);
    return this.t;
  }
  setTime(t) { this.t = wrap(t, this.def.duration); }
  play() { this.playing = true; }
  pause() { this.playing = false; }
  toggle() { this.playing = !this.playing; return this.playing; }
  setSpeed(s) { this.speed = s; }
  // jump to a step and pause (as clicking a step in the list does)
  goToStep(i) {
    const n = this.def.steps.length;
    this.t = this.def.steps[((i % n) + n) % n].t0;
    this.playing = false;
  }
  next() { this.t = nextStepStart(this.def, this.t); }
  prev() { this.t = prevStepStart(this.def, this.t); }
}
