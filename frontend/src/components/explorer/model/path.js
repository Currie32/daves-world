// "M x y L x y ..." for a curve
export function path(xs, ys, sx, sy, step = 1) {
  let d = '';
  for (let i = 0; i < xs.length; i += step) d += `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)} ${sy(ys[i]).toFixed(1)}`;
  return d;
}
