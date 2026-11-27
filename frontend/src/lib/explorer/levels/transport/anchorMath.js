// (pure maths, no import of the parent: the parent itself uses it to draw the vesicle the zoom continues, see anchor.js)
// Where "Transport on a microtubule" hangs inside "Inside a neuron", and the frame its scene is built in. Pure maths on the
// parent's own layout (places/neuronCell.js: LAYOUT, no randomness here), so the child can never drift from the parent.
//
// The parent draws cargo vesicles on microtubules and says nothing else about them. This picks:
//  - the cargo: the only one of LAYOUT.cargo that rides an axon microtubule (uniform polarity: plus end away from the cell body,
//    Baas et al. 1988). It gives the vesicle radius and the side the vesicle hangs on (the parent's own formula).
//  - the microtubule: an axon microtubule near that cargo that the cut of "Inside a neuron" leaves in view. The cargo's own microtubule
//    lies about 100 nm in front of the cut plane (z = 0), so the parent draws neither it nor the cargo there; the lowest axon
//    microtubule (furthest behind the plane) is drawn whole.
//  - the point: the middle of one straight piece (0.5 um) of that microtubule, so the child's straight tube is exactly the parent's.
// The frame (x, y, z) of the child: y along the microtubule towards its plus end, x the way the parent hangs the vesicle off it,
// z = x cross y (along the viewing axis, towards the viewer or away from it). Scene units are 10 nm.
import { kinesinAt } from '../../models/kinesin.js';

const SP = 0.5;   // um between the points of a filament in the parent (neuronCell.js: SP)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function transportAnchor(layout) {
  // `extra` cargo is what the parent adds for this level's anchor (neuronCell.js TRANSPORT_CARGO): never the one the anchor is chosen from
  const axonCargo = layout.cargo.map((c, i) => [c, i]).filter(([c]) => !c.extra && layout.mts[c.mt].branch === 'axon');
  if (!axonCargo.length) throw new Error('transport: no cargo rides an axon microtubule in the parent layout');
  const [cargo, cargoIndex] = axonCargo[0];
  // where that cargo is in the middle of its trip (um along its microtubule)
  const own = layout.mts[cargo.mt].pts, f = cargo.s0 / SP, i0 = Math.min(own.length - 2, Math.floor(f));
  const yRef = own[i0][1] + (own[i0 + 1][1] - own[i0][1]) * (f - i0);
  // the axon microtubule with the lowest z at that height
  let best = null;
  layout.mts.forEach((m, mi) => {
    if (m.branch !== 'axon') return;
    for (let j = 0; j < m.pts.length - 1; j++) {
      const a = m.pts[j], b = m.pts[j + 1], mid = [0, 1, 2].map(k => (a[k] + b[k]) / 2);
      const d = Math.abs(mid[1] - yRef);
      if (d > SP * 0.75) continue;
      if (!best || mid[2] < best.at[2] - 1e-9 || (Math.abs(mid[2] - best.at[2]) < 1e-9 && d < best.d)) best = { mt: mi, seg: j, at: mid, d, a, b };
    }
  });
  if (!best) throw new Error('transport: no axon microtubule near the axon cargo');
  const dir = unit(sub(best.b, best.a));   // pts run away from the cell body in the axon: the plus end is the way they point
  // the side the parent hangs the vesicle on: cargoPose in neuronCell.js (normal = tangent x Z, tilted back by psi). The parent's axon
  // neurofilaments run beside the microtubule, so on one side a vesicle would be skewered by them (the neurofilaments are not ours to
  // move): the cargo's own side is kept if nothing pierces the vesicle there, else the other side is used.
  const Z = [0, 0, 1];
  const frameFor = side => {
    const nn = cross(dir, Z).map(x => x * side * Math.cos(cargo.psi));
    const up = unit([nn[0] - Z[0] * Math.sin(cargo.psi), nn[1] - Z[1] * Math.sin(cargo.psi), nn[2] - Z[2] * Math.sin(cargo.psi)]);
    const ex = unit(sub(up, dir.map(x => x * dot(up, dir))));   // up, made exactly perpendicular to the microtubule
    return [ex, dir, cross(ex, dir)];
  };
  const radiusNm = cargo.r * 1000, yStart = vesicleStartY(radiusNm);
  const pierced = frame => {   // samples (every ~10 nm) of the parent's axon neurofilaments, in front of the cut excluded, inside the vesicle
    let n = 0;
    const toF = p => { const d = sub(p, best.at); return frame.map(f => dot(d, f) * 1000); };
    for (const f of layout.nfs) {
      if (f.branch !== 'axon') continue;
      for (let i = 0; i < f.pts.length - 1; i++) {
        const a = f.pts[i], b = f.pts[i + 1];
        if (a[2] > 0 && b[2] > 0) continue;
        if (Math.hypot(...sub(a, best.at)) > 1.5 && Math.hypot(...sub(b, best.at)) > 1.5) continue;
        for (let k = 0; k <= 50; k++) {
          const p = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * k / 50);
          if (p[2] > 0) continue;
          const q = toF(p);
          if (Math.abs(q[1] - yStart) < 150 && Math.hypot(q[0] - (MT_R + R_GAP + radiusNm), q[2]) < radiusNm + 10) n++;
        }
      }
    }
    return n;
  };
  let side = cargo.side, frame = frameFor(side);
  if (pierced(frame) > 0) { const other = frameFor(-side); if (pierced(other) < pierced(frame)) { side = -side; frame = other; } }
  return { mt: best.mt, seg: best.seg, at: best.at.map(x => Math.round(x * 1e6) / 1e6), dir, frame, radius: cargo.r, cargo: cargoIndex, cargoSide: side, cargoPsi: cargo.psi, pierced: pierced(frame) };
}

// The shape of the kinesin molecule in the child, and where its vesicle sits along the microtubule when the timeline starts (t = 0).
// The molecule stands 11 nm above the microtubule surface to the junction of its two necks, then a straight stalk to the tail, which
// holds the vesicle; the vesicle hangs the parent's 60 nm off the surface, so a stalk that makes the molecule 80 nm long (Hirokawa
// 1989) leans back: the vesicle trails the heads by `lean` nm.
export const MT_R = 12.5, R_GAP = 60, KIN_SHAPE = { JR: MT_R + 11, TAIL: 8, LEN: 80, HEADS: 11 };
export const KIN_START = { startSite: -9 };
export function vesicleLean(radiusNm) {
  const { JR, TAIL, LEN, HEADS } = KIN_SHAPE, vertical = MT_R + R_GAP + radiusNm - JR, stalk = LEN - HEADS - TAIL;
  return Math.sqrt(Math.pow(stalk + TAIL + radiusNm, 2) - vertical * vertical);
}
// nm along the microtubule (from the anchor, positive towards the plus end) of the vesicle's centre at the start of the timeline
export const vesicleStartY = radiusNm => kinesinAt(0, KIN_START).centre - vesicleLean(radiusNm);

// Where the child draws neurofilaments: not through its vesicles or the lanes its motors use (p in nm, frame coordinates; the
// dynein vesicle is the child's own, on the side opposite the kinesin vesicle).
export function clearOfMotors(p, rVes, rVesD, pfD) {
  const [x, , z] = p, dKin = MT_R + R_GAP + rVes, dDyn = MT_R + R_GAP + rVesD, phi = 2 * Math.PI * pfD / 13, cx = Math.cos(phi), cz = Math.sin(phi);
  if (Math.hypot(x - dKin, z) < rVes + 10 || Math.hypot(x - cx * dDyn, z - cz * dDyn) < rVesD + 10) return false;
  // the kinesin and dynein stalks and rings occupy the lanes at z about 0 from the surface out to the vesicles
  if (Math.abs(z) < 14 && x > MT_R && x < dKin - rVes) return false;
  if (Math.hypot(x - cx * 20.9, z - cz * 20.9) < 22) return false;   // dynein's heads and rings
  return true;
}
