// Pure maths for moving between levels.
//
// Every place is its own scene in its own units. A child scene's origin (0,0,0) sits at
// `anchor.at` in the parent, with no rotation, and one child unit equals `s` parent units
// where s = 2 * anchor.radius / (the child's default view height in child units).
// So the parent camera, parked at anchor.at + s * (the child's default camera offset), sees
// the same picture, at the same apparent size, as the child's default camera.

export const FOV = 35; // degrees, same for every place

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const easeInOut = u => { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
export const smoothstep = u => { u = clamp(u); return u * u * (3 - 2 * u); };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);

// Height of the visible area, in scene units, at the target (vertical field of view)
export function viewHeight(pos, target, fovDeg = FOV) {
  return 2 * len(sub(pos, target)) * Math.tan((fovDeg * Math.PI) / 360);
}

// Parent units per child unit
export function childScale(anchor, childViewHeight) {
  return (2 * anchor.radius) / childViewHeight;
}

// A camera pose {pos, target} in child units, to parent units
export function poseToParent(anchor, s, pose) {
  const f = p => [anchor.at[0] + s * p[0], anchor.at[1] + s * p[1], anchor.at[2] + s * p[2]];
  return { pos: f(pose.pos), target: f(pose.target) };
}

// A pose in parent units, to child units
export function poseToChild(anchor, s, pose) {
  const f = p => [(p[0] - anchor.at[0]) / s, (p[1] - anchor.at[1]) / s, (p[2] - anchor.at[2]) / s];
  return { pos: f(pose.pos), target: f(pose.target) };
}

// Radius of a child's anchor in the parent: half of the child's span, in parent units.
// spans are metres across the default view.
export function anchorRadius(parentMetresPerUnit, childSpan) {
  return childSpan / 2 / parentMetresPerUnit;
}

export const metresPerUnit = (place, pos = place.camera.pos, target = place.camera.target) =>
  place.span / viewHeight(pos, target);

// Durations (seconds) of a transition
export const FLY = 0.6;
export const FADE = 0.5;

// Where we are in a transition: { phase: 'fly' | 'fade' | 'done', u: 0..1 }.
// Zooming in flies first, then fades; zooming out fades first, then flies.
export function phaseAt(elapsed, kind, speed = 1) {
  const e = elapsed * speed;
  const first = kind === 'in' ? FLY : FADE, second = kind === 'in' ? FADE : FLY;
  const names = kind === 'in' ? ['fly', 'fade'] : ['fade', 'fly'];
  if (e < first) return { phase: names[0], u: e / first };
  if (e < first + second) return { phase: names[1], u: (e - first) / second };
  return { phase: 'done', u: 1 };
}
export const transitionDuration = (speed = 1) => (FLY + FADE) / speed;

// Zoom-in when the camera is close to an anchor and looking roughly at it
export function shouldZoomIn(camPos, camForward, anchor, factor = 6, maxAngle = 0.35) {
  const v = sub(anchor.at, camPos);
  const d = len(v);
  if (d > anchor.radius * factor || d < 1e-9) return false;
  const cos = (v[0] * camForward[0] + v[1] * camForward[1] + v[2] * camForward[2]) / d;
  return Math.acos(clamp(cos, -1, 1)) < maxAngle;
}
export const shouldZoomOut = (dist, maxDist) => dist > maxDist;

// Pose used when zooming back out: the parent camera, centred on the anchor, pulled back
// along the direction it was last seen from.
export function landingPose(anchor, dir, maxDist, factor = 12) {
  const d = Math.min(anchor.radius * factor, maxDist * 0.9);
  const n = len(dir) || 1;
  return {
    pos: [anchor.at[0] + (dir[0] / n) * d, anchor.at[1] + (dir[1] / n) * d, anchor.at[2] + (dir[2] / n) * d],
    target: [...anchor.at],
  };
}

// A "nice" scale bar: the largest 1, 2 or 5 × 10^n metres that fits in maxPx pixels.
// visibleHeightM is the real height of the canvas in metres.
export function niceScale(visibleHeightM, canvasHeightPx, maxPx = 140) {
  const mPerPx = visibleHeightM / canvasHeightPx;
  const maxM = mPerPx * maxPx;
  const exp = Math.floor(Math.log10(maxM));
  let best = Math.pow(10, exp);
  for (const m of [5, 2, 1]) if (m * Math.pow(10, exp) <= maxM) { best = m * Math.pow(10, exp); break; }
  return { metres: best, px: best / mPerPx, label: formatLength(best) };
}

export function formatLength(m) {
  const units = [['m', 1], ['cm', 1e-2], ['mm', 1e-3], ['µm', 1e-6], ['nm', 1e-9]];
  for (const [name, f] of units) {
    if (m >= f * 0.999) {
      const v = Math.round((m / f) * 1000) / 1000;
      return `${v} ${name}`;
    }
  }
  return `${Math.round(m * 1e9)} nm`;
}
