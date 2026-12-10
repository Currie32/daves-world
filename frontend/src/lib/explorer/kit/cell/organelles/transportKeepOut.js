// Moved unchanged from places/neuronCell.js (k3); `transportAnchor` comes from levels/transport/anchorMath.js, passed in so the kit does not import a level.
// Where the zoom into "Transport on a microtubule" lands: no new geometry may come within this of the anchor piece of microtubule (its vesicle hangs
// 60 nm off it), so the child's picture is not crowded by what only the parent adds. Null when the layout has no transport cargo.
export function transportKeepOut(L, spec, transportAnchor) {
  if (!L.cargo.some(c => c.extra)) return null;
  const A = transportAnchor(L), pts = L.mts[A.mt].pts;
  return { a: pts[A.seg], b: pts[A.seg + 1], d: spec.clearances.transportKeepOut };
}
