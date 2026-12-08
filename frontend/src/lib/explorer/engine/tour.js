// Explore mode, the ambient clock and tours (plans/PLAN-free-exploration.md, C1 to C3). Shares its state through the engine context `c`
// (see ../engine.js).
//
//   mode 'explore' (the default)  the place is alive and freely explorable: its healthy motion runs on a free-running clock, there is no
//                                 dock, caption or step list, and nothing fades for a step. Hover and selection tints still work.
//   mode 'tour'                   today's guided steps: the timeline drives everything, the camera flies to each step, the focus fade
//                                 is on, and the dock (caption, timeline) is shown. A tour always runs on the featured instance.
//
// The build contract (see SPEC.md, "Explore mode and tours"):
//   update(t, dt, state, camera)   unchanged: the tour (and the label tools) drive it with timeline time
//   ambient?(clock, dt, camera)    optional: healthy motion on the free-running clock (seconds)
//   tourState?(step, u, t)         optional: what only a tour shows (the mitochondrion's proton-tint ramp); called after update() in a tour
// A place without ambient() gets an adapter: update(ambientT(window, clock)), looping over a window of its own timeline.
import { stateAt, AMB_SPEED } from '../timeline.js';

export { AMB_SPEED };
// While only the ambient clock is moving things (the camera is still), frames are limited to this rate.
export const AMBIENT_FPS = 30;

// The part of a place's timeline that shows normal healthy function, looped. { from, to } in timeline seconds; `pingpong` runs it
// forwards and back (for thermal wobble that is not periodic, so there is no jump); from === to means nothing moves (the place shows
// that moment of its timeline). A place that has no entry here and no `place.ambient` loops over its whole timeline. A place can also
// set `ambient: {...}` in its descriptor, which wins. A place whose build returns ambient() ignores the window.
//   brain, dendrite, neuron, chromatin, nucleus: nothing in them moves (update() only follows the camera or the step), so they rest.
//   hippocampus: the circuit step (the four waves along the fibres run on the real clock; the other steps are about the solid turning).
//   dna, nucleosome: the first step (atoms and tails sway; the later steps strip or add atoms, or unwrap the DNA end).
//   membrane, ampa, synapse, actionPotential: the whole loop (lipid flip-flop, the receptor cycle, one release, one spike).
export const WINDOWS = {
  brain: { from: 0, to: 0 },
  dendrite: { from: 0, to: 0 },
  neuron: { from: 0, to: 0 },
  chromatin: { from: 0, to: 0 },
  nucleus: { from: 0, to: 0 },
  hippocampus: { from: 18, to: 24 },
  dna: { from: 0, to: 7, pingpong: true },
  nucleosome: { from: 0, to: 11, pingpong: true },
};

export function windowOf(place) {
  if (place.ambient && typeof place.ambient === 'object') return place.ambient;
  if (WINDOWS[place.id]) return WINDOWS[place.id];
  return place.timeline ? { from: 0, to: place.timeline.duration } : { from: 0, to: 0 };
}

// timeline time for the ambient clock `clock` (seconds) in a window
export function ambientT(win, clock) {
  const len = win.to - win.from;
  if (!(len > 0)) return win.from;
  const u = clock * AMB_SPEED;
  if (win.pingpong) { const p = ((u % (2 * len)) + 2 * len) % (2 * len); return win.from + (p < len ? p : 2 * len - p); }
  return win.from + (((u % len) + len) % len);
}

// does anything in this place move on its own?
export function hasMotion(inst) {
  if (inst.built.ambient) return true;
  const w = windowOf(inst.place);
  return w.to > w.from;
}

// the time a tour's moving things settle at when the tour ends and the place has no motion of its own
export const restT = place => windowOf(place).from;

// one frame of a place's ambient motion: its own ambient(), or the adapter over its timeline window
export function ambientFrame(place, built, clock, dt, camera) {
  if (built.ambient) return built.ambient(clock, dt, camera);
  const t = ambientT(windowOf(place), clock), tl = place.timeline;
  return built.update(t, dt, tl ? stateAt(tl, t) : null, camera);
}

export function createTour(c) {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  c.mode = 'explore';
  c.paused = !!(c.opts.paused || reduced);   // the ambient clock stands still (a still picture, deterministic for the label rig)
  c.clock = 0;

  const touring = () => c.mode === 'tour' && !!c.timeline && !!c.place().timeline;
  const stops = () => (c.current && c.place().timeline ? c.place().timeline.steps.length : 0);

  // one frame of a place's ambient motion
  const runAmbient = (inst, dt, camera) => ambientFrame(inst.place, inst.built, c.clock, dt, camera);
  const tick = dt => { if (!c.paused && c.mode === 'explore') c.clock += dt; };

  // Open the tour at a step (0-based). Flies the camera to it, shows the dock, turns the focus fade on. `play` lets the step run
  // (it pauses at its end); without it the tour waits at the start of the step.
  function startTour(i = 0, o = {}) {
    if (!c.current || c.tr || !c.timeline || !c.place().timeline) return false;
    const steps = c.place().timeline.steps, n = steps.length;
    c.mode = 'tour'; c.focus = true;
    c.timeline.setTime(steps[((Math.floor(i) % n) + n) % n].t0);
    if (o.play === false) c.timeline.pause(); else c.timeline.play();
    c.fly = null; c.guideStep = -1; c.enteredAt = 0;   // the guide flies to the step at once
    c.invalidate(3); c.emit(true);
    return true;
  }
  // Back to explore mode: the camera stays where it is, the fades clear and the ambient motion resumes.
  function endTour() {
    if (c.mode !== 'tour') return;
    c.mode = 'explore';
    c.fly = null; c.guideStep = -1; c.userMoved = true;   // the camera stays where the tour left it (a resize must not snap it back)
    if (c.timeline) c.timeline.pause();
    c.invalidate(3); c.emit(true);
  }
  // entering a place (any move to another level, or the first place) always opens it in explore mode
  const resetMode = () => { c.mode = 'explore'; };

  Object.assign(c, { touring, stops, runAmbient, tick, startTour, endTour, resetMode });
}
