import { describe, it, expect } from 'vitest';
import { createRng, mulberry32, hashSeed } from './rng.js';
import { makeNoise3 } from './kit/noise.js';
import { Timeline, stateAt, stepIndexAt, nextStepStart, prevStepStart, wrap, stepEndCrossed } from './timeline.js';
import * as T from './transition.js';

describe('rng', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
    const sa = Array.from({ length: 20 }, a), sb = Array.from({ length: 20 }, b), sc = Array.from({ length: 20 }, c);
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
    expect(sa.every(x => x >= 0 && x < 1)).toBe(true);
  });
  it('string seeds are stable', () => {
    expect(hashSeed('synapse')).toBe(hashSeed('synapse'));
    expect(createRng('x').next()).toBe(createRng('x').next());
  });
  it('helpers stay in range', () => {
    const r = createRng(7);
    for (let i = 0; i < 200; i++) {
      const v = r.range(2, 5); expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThan(5);
      const n = r.int(1, 3); expect([1, 2, 3]).toContain(n);
      const [x, y, z] = r.unit(); expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6);
    }
    expect(r.pick(['a'])).toBe('a');
    const g = Array.from({ length: 4000 }, () => r.gaussian());
    const mean = g.reduce((s, x) => s + x, 0) / g.length;
    expect(Math.abs(mean)).toBeLessThan(0.1);
  });
  it('noise is deterministic and bounded', () => {
    const n1 = makeNoise3(3), n2 = makeNoise3(3);
    for (let i = 0; i < 50; i++) {
      const x = i * 0.37, y = i * 0.11, z = i * 0.53;
      expect(n1(x, y, z)).toBe(n2(x, y, z));
      expect(Math.abs(n1.fbm(x, y, z))).toBeLessThanOrEqual(1.2);
      const rd = n1.ridged(x, y, z); expect(rd).toBeGreaterThanOrEqual(0); expect(rd).toBeLessThanOrEqual(1);
    }
  });
});

const def = {
  duration: 12,
  steps: [
    { id: 'a', t0: 0, t1: 2 }, { id: 'b', t0: 2, t1: 4.5 }, { id: 'c', t0: 4.5, t1: 6.5 },
    { id: 'd', t0: 6.5, t1: 8.5 }, { id: 'e', t0: 8.5, t1: 10.5 }, { id: 'f', t0: 10.5, t1: 12 },
  ],
};

describe('timeline', () => {
  it('finds the step and progress at time t', () => {
    expect(stateAt(def, 0).step.id).toBe('a');
    expect(stateAt(def, 1).u).toBeCloseTo(0.5);
    expect(stateAt(def, 2).step.id).toBe('b');
    expect(stateAt(def, 4.49).step.id).toBe('b');
    expect(stateAt(def, 11.99).step.id).toBe('f');
  });
  it('wraps around', () => {
    expect(wrap(13, 12)).toBeCloseTo(1);
    expect(wrap(-1, 12)).toBeCloseTo(11);
    expect(stateAt(def, 12.5).step.id).toBe('a');
    expect(stepIndexAt(def, -0.5)).toBe(5);
  });
  it('next and previous step', () => {
    expect(nextStepStart(def, 1)).toBe(2);
    expect(nextStepStart(def, 11)).toBe(0);
    expect(prevStepStart(def, 3)).toBe(2); // well into step b: back to its start
    expect(prevStepStart(def, 2.1)).toBe(0); // just after the start: the step before
    expect(prevStepStart(def, 0.1)).toBe(10.5); // wraps to the last step
  });
  it('plays, pauses, changes speed and wraps', () => {
    const tl = new Timeline(def);
    tl.advance(1); expect(tl.t).toBeCloseTo(1);
    tl.setSpeed(0.5); tl.advance(2); expect(tl.t).toBeCloseTo(2);
    tl.pause(); tl.advance(5); expect(tl.t).toBeCloseTo(2);
    tl.play(); tl.setSpeed(1); tl.advance(11); expect(tl.t).toBeCloseTo(1);
    tl.goToStep(3); expect(tl.t).toBe(6.5); expect(tl.playing).toBe(false);
    tl.next(); expect(tl.t).toBe(8.5);
    tl.goToStep(-1); expect(tl.t).toBe(10.5);
  });
});

describe('transition maths', () => {
  const anchor = { at: [1, 2, 3], radius: 0.5 };
  it('scale, pose mapping round-trips and matches apparent size', () => {
    const childPose = { pos: [2, 3, 12], target: [0, 0, 0] };
    const vh = T.viewHeight(childPose.pos, childPose.target);
    const s = T.childScale(anchor, vh);
    expect(s).toBeCloseTo(1 / vh);
    const p = T.poseToParent(anchor, s, childPose);
    // parent camera sees the same apparent height as the child camera sees: view height scales by s
    expect(T.viewHeight(p.pos, p.target)).toBeCloseTo(vh * s, 9);
    expect(p.target).toEqual([1, 2, 3]);
    const back = T.poseToChild(anchor, s, p);
    back.pos.forEach((v, i) => expect(v).toBeCloseTo(childPose.pos[i], 9));
    back.target.forEach((v, i) => expect(v).toBeCloseTo(childPose.target[i], 9));
  });
  it('phases run fly then fade when zooming in, fade then fly when zooming out', () => {
    expect(T.phaseAt(0.1, 'in').phase).toBe('fly');
    expect(T.phaseAt(T.FLY + 0.1, 'in').phase).toBe('fade');
    expect(T.phaseAt(0.1, 'out').phase).toBe('fade');
    expect(T.phaseAt(T.FADE + 0.1, 'out').phase).toBe('fly');
    expect(T.phaseAt(5, 'in').phase).toBe('done');
    expect(T.phaseAt(T.FLY / 2 + 0.01, 'in', 2).phase).toBe('fade'); // twice as fast
    expect(T.transitionDuration(2)).toBeCloseTo((T.FLY + T.FADE) / 2);
  });
  it('easing is monotonic from 0 to 1', () => {
    let prev = -1;
    for (let i = 0; i <= 20; i++) { const v = T.easeInOut(i / 20); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
    expect(T.easeInOut(0)).toBe(0); expect(T.easeInOut(1)).toBe(1);
  });
  it('zoom triggers', () => {
    expect(T.shouldZoomIn([1, 2, 5], [0, 0, -1], anchor)).toBe(true);   // 2 away, dead ahead
    expect(T.shouldZoomIn([1, 2, 9], [0, 0, -1], anchor)).toBe(false);  // too far (6 away > 3)
    expect(T.shouldZoomIn([1, 2, 5], [1, 0, 0], anchor)).toBe(false);   // looking away
    expect(T.shouldZoomOut(11, 10)).toBe(true);
    expect(T.shouldZoomOut(9, 10)).toBe(false);
  });
  it('landing pose is centred on the anchor and clear of the zoom-in trigger', () => {
    const l = T.landingPose(anchor, [0, 0, 1], 100);
    expect(l.target).toEqual(anchor.at);
    expect(T.shouldZoomIn(l.pos, [0, 0, -1], anchor)).toBe(false);
  });
  it('anchor radius from spans', () => {
    // parent shows 15 cm over 10 units; child spans 1 cm: radius = 0.5 cm in parent units = 0.333
    expect(T.anchorRadius(0.015, 0.01)).toBeCloseTo(1 / 3);
  });
  it('scale bar picks a 1/2/5 length that fits and formats units', () => {
    const s = T.niceScale(0.15, 800, 140); // 15 cm over 800 px
    expect(s.px).toBeLessThanOrEqual(140);
    expect(s.px).toBeGreaterThan(55);
    expect(s.label).toMatch(/^(1|2|5) cm$|^(10|20|50) mm$/);
    expect(T.niceScale(1.2e-6, 800).label).toMatch(/nm$/);
    expect(T.formatLength(1e-3)).toBe('1 mm');
    expect(T.formatLength(5e-6)).toBe('5 µm');
    expect(T.formatLength(0.02)).toBe('2 cm');
    expect(T.formatLength(200e-9)).toBe('200 nm');
  });
});

describe('timeline: stop at the end of each step', () => {
  const def = { duration: 6, steps: [{ id: 'a', t0: 0, t1: 2 }, { id: 'b', t0: 2, t1: 4 }, { id: 'c', t0: 4, t1: 6 }] };
  it('finds the step end crossed in a frame, or null', () => {
    expect(stepEndCrossed(def, 1.9, 2.1)).toBe(2);
    expect(stepEndCrossed(def, 0.5, 1.5)).toBeNull();
    expect(stepEndCrossed(def, 5.9, 6.2)).toBe(6);       // the loop end
    expect(stepEndCrossed(def, 1.9, 2.1, 2)).toBeNull(); // already paused there
  });
  it('pauses just before a step end, then plays through it on resume', () => {
    const tl = new Timeline(def); tl.stopAtSteps = true;
    tl.setTime(1.9); tl.advance(0.3);
    expect(tl.playing).toBe(false);
    expect(tl.state().stepIndex).toBe(0);                 // still showing the finished step
    tl.play(); tl.advance(0.3);
    expect(tl.playing).toBe(true);
    expect(tl.state().stepIndex).toBe(1);
    tl.advance(2);                                          // runs to the end of step b
    expect(tl.playing).toBe(false);
    expect(tl.state().stepIndex).toBe(1);
  });
  it('wraps at the end of the loop', () => {
    const tl = new Timeline(def); tl.stopAtSteps = true;
    tl.setTime(5.95); tl.advance(0.2);
    expect(tl.playing).toBe(false); expect(tl.state().stepIndex).toBe(2);
    tl.play(); tl.advance(0.2);
    expect(tl.state().stepIndex).toBe(0);
  });
});
