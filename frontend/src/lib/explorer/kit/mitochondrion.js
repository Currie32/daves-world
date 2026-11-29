// One mitochondrion, as plain data (pure maths: no three.js). Both "Inside a neuron" (low detail) and "Inside a mitochondrion"
// (high detail) mesh the SAME model, made here from a seed name and the mitochondrion's width and length, so the child shows
// exactly the parent's mitochondrion: the same outline, the same cristae in the same places, the same crista junctions.
//
// Frame of the model: y along the long axis (the mitochondrion runs from y = -L/2 to y = +L/2), x and z across; units are micrometres.
//
// What is drawn (sizes from the sources in knowledge/sources.json; a figure with no source is marked "drawn without a source"):
//  - the outer membrane: a slightly irregular rounded rod, width w and length L (a gentle bend and a few swellings; the width and the
//    length are exact, only the swellings and the bend of at most 4 % of w change the box);
//  - the inner boundary membrane, just inside it and close to it: each membrane is about 7 nm thick and both together about 22 nm
//    (Perkins 1997, neuronal mitochondria), so the intermembrane space is 8 nm; drawn 8 to 12 nm;
//  - lamellar cristae: flat double-walled sheets of the inner membrane, thick 34 nm (two 7 nm membranes round a lumen about 20 nm
//    wide: the lumen width is drawn without a source for the exact figure), mostly roughly perpendicular to the long axis, some
//    reaching across the width, some only partway in from one side, slightly tilted and bowed (Perkins 1997: in neuronal mitochondria
//    tubular cristae often merge into lamellar compartments; Palade 1952; Frey & Mannella 2000). The spacing, the tilts and the
//    outlines are drawn without a source for the exact figures (a seeded sample); a few gaps leave room in the matrix for the
//    nucleoids and ribosomes (one stretch of two places is left empty on purpose, for a nucleoid);
//  - crista junctions: each crista is joined to the inner boundary membrane by narrow necks, 20 to 40 nm across the opening (Frey &
//    Mannella 2000 give 28 nm; Perkins 1997: narrow tubular openings), 30 to 60 nm long (the neck length is drawn without a source);
//  - a few tubular cristae (tubes about 35 nm across) in the rounded ends, each with a junction of its own.
import { createRng } from '../rng.js';

export const NM = 0.001;
export const MEMB = 7 * NM;          // one membrane (a lipid bilayer), µm
export const LUMEN = 20 * NM;        // the space inside a crista, µm
export const SHEET = 2 * MEMB + LUMEN;   // a crista, outer face to outer face: 34 nm
export const IMS = [8 * NM, 12 * NM];    // the gap between the two membranes (the intermembrane space): both membranes together are about 22 nm thick (Perkins 1997)
export const NECK_OPENING = [20 * NM, 40 * NM];   // the opening of a crista junction
const PI = Math.PI;

// ---------- the outline ----------
// a rounded rod: radius at relative height u (-1 to 1); k sets how blunt an end is (2 is an ellipse's end, higher is squarer)
const cap = (u, k = 3) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u)), k)), 1 / k);

// the shape of the swellings and the bend (functions of u), from the seed
function makeShape(rng, w) {
  const m = [
    { a: rng.range(0.02, 0.05), k: rng.range(1.2, 2.2), ph: rng.range(0, PI * 2) },
    { a: rng.range(0.012, 0.03), k: rng.range(2.6, 4.2), ph: rng.range(0, PI * 2) },
    { a: rng.range(0.004, 0.012), k: rng.range(5, 7.5), ph: rng.range(0, PI * 2) },   // a slight constriction here and there
  ];
  const ends = [rng.range(2.2, 3.6), rng.range(2.2, 3.6)];   // the two ends are not the same, and not hemispheres
  const mod = u => 1 + m.reduce((s, q) => s + q.a * Math.sin(PI * q.k * u + q.ph), 0);
  let top = 0;
  for (let i = 0; i <= 200; i++) { const u = -1 + i / 100; top = Math.max(top, cap(u, u < 0 ? ends[0] : ends[1]) * mod(u)); }
  const bend = rng.range(-1, 1) * 0.04 * w;   // the axis bows sideways (x) by at most 4 % of the width
  const lump = rng.range(0, PI * 2);           // the cross-section is slightly oval and slightly lopsided
  return { top, bend, mod, lump, ends, oval: rng.range(0.93, 1) };
}
// the radius of one of the two membranes (mid surface) at relative height u; Rmax is that membrane's largest radius
const radius = (sh, Rmax, u) => Rmax * cap(u, u < 0 ? sh.ends[0] : sh.ends[1]) * sh.mod(u) / sh.top;

// A point on the outer membrane ('outer') or the inner boundary membrane ('inner') at relative height u (-1 to 1) and angle phi.
export function surfacePoint(model, which, u, phi) {
  const s = model[which], sh = model.shape;
  const R = radius(sh, s.R, u), c = sh.bend * (1 - u * u);
  return [c + R * Math.cos(phi), u * s.Lh, R * sh.oval * Math.sin(phi)];
}
export const radiusAt = (model, which, u) => radius(model.shape, model[which].R, u);
export const axisX = (model, u) => model.shape.bend * (1 - u * u);
const uOfY = (model, which, y) => Math.max(-1, Math.min(1, y / model[which].Lh));

// is the point p = [x, y, z] inside the inner boundary membrane, with at least `margin` to spare (µm)?
export function insideInner(model, p, margin = 0) {
  const s = model.inner, u = p[1] / s.Lh;
  if (Math.abs(u) >= 1) return false;
  return Math.hypot(p[0] - axisX(model, u), p[2] / model.shape.oval) + margin <= radiusAt(model, 'inner', u);
}

// ---------- the cristae ----------
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const nrm = a => scl(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// a gentle undulation of the sheet (a few nm high, about 0.1 µm long: tomograms show cristae that are not flat)
const ripple = (cr, a, b) => cr.rip * Math.sin(cr.rk * (a * cr.rc + b * cr.rs) + cr.rph);
// the 3D point of a crista at sheet coordinates (a, b) and height h above its mid surface
export function cristaPoint(cr, a, b, h = 0, out = [0, 0, 0]) {
  const r2 = ((a - cr.ca) * (a - cr.ca) + b * b) / (cr.R0 * cr.R0), z = h + cr.bow * Math.max(0, 1 - r2) + ripple(cr, a, b);
  out[0] = cr.c[0] + cr.ea[0] * a + cr.eb[0] * b + cr.n[0] * z;
  out[1] = cr.c[1] + cr.ea[1] * a + cr.eb[1] * b + cr.n[1] * z;
  out[2] = cr.c[2] + cr.ea[2] * a + cr.eb[2] * b + cr.n[2] * z;
  return out;
}
// the sheet coordinates of a 3D point, and its height off the (unbowed) plane
export function cristaLocal(cr, p) {
  const d = sub(p, cr.c);
  return [dot(d, cr.ea), dot(d, cr.eb), dot(d, cr.n)];
}
const NOUT = 40;   // points round a crista outline

function pointInPoly(poly, a, b) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ai, bi] = poly[i], [aj, bj] = poly[j];
    if ((bi > b) !== (bj > b) && a < (aj - ai) * (b - bi) / (bj - bi) + ai) inside = !inside;
  }
  return inside;
}

// is the point inside a crista sheet (or within `pad` µm of it)? Used to keep the child's matrix contents out of the cristae.
export function inCrista(model, p, pad = 0) {
  for (const cr of model.cristae) {
    if (Math.abs(p[1] - cr.c[1]) > cr.reach + pad) continue;
    const [a, b, h] = cristaLocal(cr, p);
    const z = h - cr.bow * Math.max(0, 1 - ((a - cr.ca) * (a - cr.ca) + b * b) / (cr.R0 * cr.R0)) - ripple(cr, a, b);
    if (Math.abs(z) > SHEET / 2 + pad) continue;
    if (pad > 0) { const k = 1 + pad / cr.R0; if (pointInPoly(cr.outline, cr.ca + (a - cr.ca) / k, b / k)) return true; } else if (pointInPoly(cr.outline, a, b)) return true;
  }
  for (const t of model.tubes) for (let i = 0; i < t.path.length - 1; i++) {
    const d = segDist(p, t.path[i], t.path[i + 1]);
    if (d < t.radius + pad) return true;
  }
  return false;
}
function segDist(p, a, b) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1e-12)));
  const q = add(a, scl(ab, t)), d = sub(p, q);
  return Math.hypot(d[0], d[1], d[2]);
}

// ---------- crista junctions: a narrow neck that flares smoothly into the sheet and into the inner boundary membrane ----------
// A junction is made of (1) a smooth hill on the sheet's outline (a raised cosine, HILL either side of its base and `Tb` high, drawn out
// from the edge towards the inner boundary membrane, so the sheet narrows gradually into the neck), and (2) the neck itself (a tube of
// 20 to 40 nm opening that kit/mitochondrionMesh.js flares into the sheet and into the membrane), from the apex of the hill to the membrane.
const HILL = 0.045;   // least half width of a hill's base, µm (drawn without a source); a taller hill is wider (see hillWidth), so its tip stays about 15 to 20 nm in radius, like the neck
const HILL_PTS = 13;   // points drawn on a hill; the middle one is the apex
// the hill: a raised cosine of height 1 (it leaves the edge along the edge, with no corner), t from -1 to 1 across its base
// half the width of the base of a hill of height h
const hillWidth = h => Math.max(HILL, Math.min(0.1, 0.8 * h + 0.02));
const hillShape = t => { const c = Math.cos(Math.PI * t / 2); return c * c; };
const NECK_LEN = [0.028, 0.040];   // neck length from the hill's apex to the membrane, µm (drawn without a source: Frey & Mannella 2000 describe narrow tubular openings)
// The cut plane n.p = d (model frame). Finds where it crosses the outline of a crista; at most one hill per crossing: its apex lies in the plane,
// `len` from the inner boundary membrane (radially), and the neck runs in the plane from the apex to the membrane. Uses its own random
// stream, so nothing else moves. Returns the lobes (not yet applied to the outline).
function cutLobes(model, cr, cut, r) {
  const f = (a, b) => { const p = cristaPoint(cr, a, b); return cut.n[0] * p[0] + cut.n[1] * p[1] + cut.n[2] * p[2] - cut.d; };
  const out = cr.outline, cross = [], lobes = [];
  for (let j = 0; j < out.length; j++) {
    const q0 = out[j], q1 = out[(j + 1) % out.length], f0 = f(q0[0], q0[1]), f1 = f(q1[0], q1[1]);
    if ((f0 < 0) === (f1 < 0)) continue;
    const t = f0 / (f0 - f1);
    cross.push({ j, t, q0, q1, a: q0[0] + t * (q1[0] - q0[0]), b: q0[1] + t * (q1[1] - q0[1]) });
  }
  cr.cut = cross.length > 0;   // the plane crosses this sheet: the parent draws its outline in more detail where the plane crosses it
  cr.cutPts = cross.map(c => [c.a, c.b]);
  for (const c of cross) {
    const accept = r.chance(0.8), len = r.range(NECK_LEN[0], NECK_LEN[1]);
    if (!accept) continue;
    const e = 1e-4, ga = (f(c.a + e, c.b) - f(c.a, c.b)) / e, gb = (f(c.a, c.b + e) - f(c.a, c.b)) / e, gl = Math.hypot(ga, gb) || 1e-9;
    let ca = -gb / gl, cb = ga / gl;
    if (ca * (c.a - cr.ca) + cb * c.b < 0) { ca = -ca; cb = -cb; }
    // walk outwards along the plane while the point keeps `len` of room (radially) from the inner membrane
    let t = 0, tip = null;
    for (let s = 0.002; s <= 0.1; s += 0.002) {
      let pa = c.a + ca * s, pb = c.b + cb * s;
      for (let it = 0; it < 6; it++) { const v = f(pa, pb); pa -= v * ga / (gl * gl); pb -= v * gb / (gl * gl); }
      const p = cristaPoint(cr, pa, pb);
      if (!insideInner(model, p, len)) { t = s - 0.002; break; }
      tip = [pa, pb];
      t = s;
    }
    if (!tip || t >= 0.098 || t < 0.006) continue;
    const tp = cristaPoint(cr, tip[0], tip[1]);
    // the neck runs on along the plane to the inner boundary membrane
    const probe = cristaPoint(cr, tip[0] + ca * 0.002, tip[1] + cb * 0.002), d0 = sub(probe, tp), dir = nrm(sub(d0, scl(cut.n, dot(d0, cut.n))));   // exactly in the plane
    let lo = 0, hi = 0.2;
    if (insideInner(model, add(tp, scl(dir, hi)), 0)) continue;
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (insideInner(model, add(tp, scl(dir, m)), 0)) lo = m; else hi = m; }
    const on = add(tp, scl(dir, (lo + hi) / 2));
    lobes.push({ base: [c.a, c.b], dn: [tip[0] - c.a, tip[1] - c.b], Tb: Math.hypot(tip[0] - c.a, tip[1] - c.b), edge: c.j + c.t, apex: tip, rim: tp, on, opening: r.range(NECK_OPENING[0], NECK_OPENING[1]), cut: true });
  }
  return lobes;
}

// puts the lobes on the outline: the outline points within HILL (along the outline) of a hill's base are replaced by HILL_PTS points of the
// outline itself, each moved out along the hill's direction by the raised cosine, so the sheet leaves its edge smoothly and curves with it.
// Records the junctions.
function applyLobes(model, cr, lobes) {
  const out = cr.outline, N = out.length, cum = [0];
  for (let j = 0; j < N; j++) cum.push(cum[j] + Math.hypot(out[(j + 1) % N][0] - out[j][0], out[(j + 1) % N][1] - out[j][1]));
  const total = cum[N], at = e => { const j = Math.floor(e) % N, t = e - Math.floor(e); return cum[j] + t * (cum[j + 1] - cum[j]); };
  const onOutline = sArc => {   // the point of the outline at arc length sArc (wrapping)
    const s = ((sArc % total) + total) % total; let j = 0; while (j < N - 1 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / Math.max(1e-12, cum[j + 1] - cum[j]), p = out[j], q = out[(j + 1) % N];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  const hillPts = (L, k) => Array.from({ length: HILL_PTS }, (_, i) => {
    const t = 2 * i / (HILL_PTS - 1) - 1, e = onOutline(L.s + hillWidth(Math.hypot(L.dn[0], L.dn[1]) * k) * t), h = hillShape(t) * k;
    return [e[0] + L.dn[0] * h, e[1] + L.dn[1] * h];
  });
  const ok = [];
  for (const L of lobes.slice().sort((p, q) => (q.cut ? 1 : 0) - (p.cut ? 1 : 0) || at(p.edge) - at(q.edge))) {   // the ones on the cut first
    L.s = at(L.edge);
    if (ok.some(o => { const d = Math.abs(o.L.s - L.s); return Math.min(d, total - d) < 1.1 * (hillWidth(Math.hypot(...o.L.dn)) + hillWidth(Math.hypot(...L.dn))); })) continue;
    ok.push({ s: L.s, L });
  }
  // every point of a hill must keep the sheet's half thickness inside the inner membrane: a hill that does not is made lower (and its junction
  // shorter), and one on the cut (whose apex has to stay in the plane) is dropped
  const smoothHill = (L, k) => {   // no corner in the hill: every point turns the outline by at most 62 degrees
    const P = hillPts(L, k);
    for (let i = 1; i < P.length - 1; i++) {
      const a = [P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]], b = [P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]];
      if ((a[0] * b[0] + a[1] * b[1]) / ((Math.hypot(...a) * Math.hypot(...b)) || 1) < Math.cos(62 * Math.PI / 180)) return false;
    }
    return true;
  };
  const fits = (L, k) => smoothHill(L, k) && hillPts(L, k).every(([a, b]) => insideInner(model, cristaPoint(cr, a, b), SHEET / 2 + 0.002));
  for (let i = ok.length - 1; i >= 0; i--) {
    const L = ok[i].L;
    if (fits(L, 1)) continue;
    let k = 1;
    if (!L.cut) for (let it = 0; it < 14 && !fits(L, k); it++) k *= 0.75;
    if (L.cut || !fits(L, k)) { ok.splice(i, 1); continue; }
    L.dn = [L.dn[0] * k, L.dn[1] * k]; L.rim = cristaPoint(cr, L.base[0] + L.dn[0], L.base[1] + L.dn[1]);
  }
  if (!ok.length) {   // a crista always keeps one junction: the lowest hill there is, drawn even if it is not quite smooth
    const L = lobes.find(l => !l.cut);
    if (L) { L.s = at(L.edge); L.dn = [L.dn[0] * 0.15, L.dn[1] * 0.15]; L.rim = cristaPoint(cr, L.base[0] + L.dn[0], L.base[1] + L.dn[1]); ok.push({ s: L.s, L }); }
  }
  const items = [];
  out.forEach((q, j) => { if (!ok.some(o => { const d = Math.abs(o.s - cum[j]); return Math.min(d, total - d) < hillWidth(Math.hypot(...o.L.dn)); })) items.push({ s: cum[j], pts: [q] }); });
  for (const o of ok) items.push({ s: o.s, pts: hillPts(o.L, 1), hill: { L: o.L, apexAt: (HILL_PTS - 1) / 2 } });
  items.sort((p, q) => p.s - q.s);
  const res = [], keep = [];
  for (const it of items) {
    if (it.hill) {
      const first = res.length;
      for (const p of it.pts) res.push(p);
      for (let k = 0; k < it.pts.length; k++) keep.push(first + k);
      const L = it.hill.L;
      cr.junctions.push({ j: first + it.hill.apexAt, crista: cr.index, rim: L.rim, on: L.on, opening: L.opening, length: Math.hypot(L.on[0] - L.rim[0], L.on[1] - L.rim[1], L.on[2] - L.rim[2]), cut: !!L.cut });
    } else res.push(it.pts[0]);
  }
  cr.outline = res; cr.keep = keep;
  cr.keepLow = keep.filter((_, i) => i % HILL_PTS === (HILL_PTS - 1) / 2);   // the apex of each hill when the sheet is drawn at low detail
}

// make one crista: a sheet at height y, its plane roughly perpendicular to the axis (tilted by `tilt` = [tx, tz], slopes), outline of
// the given kind, kept at least `neck` µm inside the inner boundary membrane except where its junctions reach out to it
function makeCrista(model, rng, index, y, tilt, psi, bow, kind, dis = 0, cut = null, cutRng = null, ripRng = null) {
  const u = uOfY(model, 'inner', y), rho = radiusAt(model, 'inner', u), neck = rng.range(0.045, 0.062);
  const cx = axisX(model, u);
  const ea0 = [Math.cos(psi), 0, Math.sin(psi)], eb0 = [-Math.sin(psi), 0, Math.cos(psi)];
  const n = nrm(add([0, 1, 0], add(scl(ea0, tilt[0]), scl(eb0, tilt[1]))));
  const ea = nrm(sub(ea0, scl(n, dot(ea0, n)))), eb = cross(n, ea);   // right-handed with n
  const c = [cx, y, 0];
  // the outline in sheet coordinates: an irregular ellipse
  const wob = [rng.range(0, PI * 2), rng.range(0, PI * 2), rng.range(0, PI * 2)], wa = [rng.range(0.07, 0.14), rng.range(0.04, 0.09), rng.range(0.02, 0.045)];
  const Rin = rho - neck;
  let A, B, ca;
  const small = 1 - 0.45 * dis * rng.range(0.4, 1);   // disorganised cristae are smaller, some only a stub
  // tomograms of neuronal mitochondria show lamellar cristae that fill the width (Perkins 1997): most span 60 to 90 % of the inner diameter
  // ('across'), some reach in from one side ('partial'), a few are short ('stub'); drawn without a source for the shares
  if (kind === 'across') { A = Rin * rng.range(0.88, 1) * small; B = Rin * rng.range(0.82, 1) * small; ca = rng.range(-0.08, 0.08) * Rin; }
  else if (kind === 'partial') { A = Rin * rng.range(0.5, 0.68) * small; B = Rin * rng.range(0.8, 1) * small; ca = (rng.chance(0.5) ? 1 : -1) * (Rin - A); }
  else { A = Rin * rng.range(0.4, 0.52) * small; B = Rin * rng.range(0.55, 0.75) * small; ca = (rng.chance(0.5) ? 1 : -1) * (Rin - A); }
  const raw = [];
  for (let j = 0; j < NOUT; j++) {
    const th = (j / NOUT) * PI * 2, r = 1 + wa[0] * Math.sin(3 * th + wob[0]) + wa[1] * Math.sin(5 * th + wob[1]) + wa[2] * Math.sin(8 * th + wob[2]);
    raw.push([ca + A * r * Math.cos(th), B * r * Math.sin(th)]);
  }
  const rr = ripRng || createRng('rip-' + index), rd = rr.range(0, PI);
  const cr = { index, y, c, ea, eb, n, ca, bow, kind, neck, rip: rr.range(0.004, 0.009) * (1 + dis), rk: rr.range(2 * PI / 0.19, 2 * PI / 0.1), rc: Math.cos(rd), rs: Math.sin(rd), rph: rr.range(0, PI * 2), outline: raw, R0: Math.max(A, B), reach: 0, junctions: [] };
  // keep it inside: scale about the sheet centre until every outline point has its neck's worth of room, and no more (so the
  // nearest point sits exactly one neck length from the membrane: that is where the junction is)
  const slack = () => {
    let worst = Infinity;
    for (const [a, b] of cr.outline) {
      const p = cristaPoint(cr, a, b), uu = uOfY(model, 'inner', p[1]), room = radiusAt(model, 'inner', uu) - neck;
      const d = Math.hypot(p[0] - axisX(model, uu), p[2] / model.shape.oval);
      worst = Math.min(worst, room / Math.max(d, 1e-9));
    }
    return worst;
  };
  for (let it = 0; it < 12; it++) {
    const s = slack();
    if (Math.abs(s - 1) < 0.004) break;
    for (const q of cr.outline) { q[0] = cr.ca + (q[0] - cr.ca) * s; q[1] *= s; }
  }
  // the axis can pass near the outline's edge: shrink if it still pokes out
  for (let it = 0; it < 20 && slack() < 0.999; it++) for (const q of cr.outline) { q[0] = cr.ca + (q[0] - cr.ca) * 0.97; q[1] *= 0.97; }
  if (Math.min(...cr.outline.map(([a, b]) => Math.hypot(a - cr.ca, b))) < 0.036) return null;   // too small to be a sheet (at the narrow end of the rod): none is drawn there
  cr.R0 = Math.max(...cr.outline.map(([a, b]) => Math.hypot(a - cr.ca, b)));   // (the bow of the sheet is measured from this; the hills do not change it, so the points computed below stay put)
  // junctions on the cut: where the plane cuts the sheet's edge, a smooth hill is drawn out along the plane to the inner membrane, so the cut
  // opens the neck along its length (a micrograph of a section shows the folds joined to the membrane)
  const lobes = cut ? cutLobes(model, cr, cut, cutRng) : [];
  // the other junctions: the outline points closest to the membrane (biggest share of the room used), at least 0.09 apart; each gets a hill too
  const ranked = cr.outline.map((q, j) => {
    const p = cristaPoint(cr, q[0], q[1]), uu = uOfY(model, 'inner', p[1]), R = radiusAt(model, 'inner', uu), d = Math.hypot(p[0] - axisX(model, uu), p[2] / model.shape.oval);
    return { j, p, uu, R, gap: R - d, phi: Math.atan2(p[2] / model.shape.oval, p[0] - axisX(model, uu)) };
  }).sort((p, q) => p.gap - q.gap);
  const want = Math.max(1, kind === 'across' ? rng.int(2, 3) : rng.int(1, 2)), chosen = [];
  const oNeck = [];
  for (const r of ranked) {
    if (lobes.length + chosen.length >= want || r.gap > 0.09) break;
    if ([...lobes.map(l => l.rim), ...chosen.map(k => k.p)].some(k => Math.hypot(k[0] - r.p[0], k[1] - r.p[1], k[2] - r.p[2]) < 0.09)) continue;
    chosen.push(r);
    const on = surfacePoint(model, 'inner', r.uu, r.phi);   // the point on the inner boundary membrane, straight out
    const opening = rng.range(NECK_OPENING[0], NECK_OPENING[1]), len = rng.range(NECK_LEN[0], NECK_LEN[1]);
    const q = cr.outline[r.j];
    const dv = sub(on, r.p), da = dot(dv, ea), db = dot(dv, eb), dl = Math.hypot(da, db) || 1e-9, Tb = Math.max(0.006, Math.hypot(...dv) - len);
    const apex = [q[0] + da / dl * Tb, q[1] + db / dl * Tb];
    oNeck.push({ base: [q[0], q[1]], dn: [apex[0] - q[0], apex[1] - q[1]], Tb, edge: r.j, apex, rim: cristaPoint(cr, apex[0], apex[1]), on, opening });
  }
  applyLobes(model, cr, [...lobes, ...oNeck]);
  let reach = 0;
  for (const [a, b] of cr.outline) reach = Math.max(reach, Math.abs(cristaPoint(cr, a, b)[1] - y));
  cr.reach = reach + MEMB + LUMEN / 2;
  return cr;
}

// ---------- the model ----------
// w: width (µm), L: length (µm).
// opts.cristae: the share of cristae kept (the Alzheimer's variant has fewer; the ones kept are the healthy ones, unchanged)
// opts.keepSlots: slots (cristae `slot` numbers of the healthy model) that are kept whatever the share and drawn exactly as the healthy model draws
//   them (the Alzheimer's variant keeps the cristae that the side-by-side camera frames, so that both halves show something at that spot)
// opts.cut: { n, d } the plane n.p = d in the model's frame that a parent cuts along: junctions are put on it (see cutLobes)
// opts.disorder: 0 to 1, how disorganised the cristae are (leaning every way, smaller, mostly partial): the Alzheimer's variant
export function mitoModel(seedName, { w, L }, opts = {}) {
  const rng = createRng(seedName), pick = createRng(seedName + '-keep');
  const shape = makeShape(rng, w);
  const ims = rng.range(IMS[0], IMS[1]), d = ims + MEMB;   // mid surface to mid surface of the two membranes
  const dis = opts.disorder ?? 0, keep = opts.cristae ?? 1, cut = opts.cut || null, force = new Set(opts.keepSlots || []);
  const endZone = rng.range(0.06, 0.09), pitch = rng.range(0.08, 0.1);
  const model = {
    seed: seedName, w, L, shape, ims, pitch,
    outer: { R: w / 2, Lh: L / 2 },
    inner: { R: w / 2 - d, Lh: L / 2 - d },
    cristae: [], tubes: [], junctions: [],
  };
  // cristae: from one end zone to the other, at a pitch of 80 to 100 nm with a little jitter (neuronal mitochondria: lamellar cristae fill the
  // length fairly evenly, Perkins 1997; the pitch and the jitter are drawn without a source for the exact figures). One wider gap, about
  // 2.0 to 2.3 pitches (160 to 230 nm, at most 250 with the jitter), is left between two cristae: room in the matrix for a nucleoid (about 100 nm across).
  const span = L - 2 * (d + endZone), pocketGap = pitch * rng.range(2.0, 2.3);
  const n = Math.max(3, Math.floor((span - pocketGap + pitch) / pitch)), sp = (span - pocketGap + pitch) / n, extra = pocketGap - sp;
  const pocketAt = n >= 8 ? rng.int(2, n - 5) : n >= 6 ? rng.int(1, n - 3) : -1;   // the gap lies between this slot and the next
  const slotY = k => -L / 2 + d + endZone + (k + 0.5) * sp + (pocketAt >= 0 && k > pocketAt ? extra : 0);
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  const H = { tx: rng.range(-0.15, 0.15), tz: rng.range(-0.15, 0.15), psi: rng.range(0, PI), bow: rng.range(-0.02, 0.02) }, D = { ...H };
  const leanH = 0.1, leanD = 0.1 * (1 + 4 * dis);
  for (let k = 0; k < n; k++) {
    const y = slotY(k) + rng.range(-0.1, 0.1) * sp;
    // neighbours lean alike (so they stay apart), the leaning wanders slowly; H is the healthy chain, D the disordered one (the same draws)
    const dx = rng.range(-0.04, 0.04), dz = rng.range(-0.04, 0.04), dp = rng.range(-0.25, 0.25), db = rng.range(-0.006, 0.006);
    H.tx = clamp(H.tx * 0.7 + dx, leanH); H.tz = clamp(H.tz * 0.7 + dz, leanH); H.psi += dp; H.bow = clamp(H.bow * 0.8 + db, 0.022);
    D.tx = clamp(D.tx * 0.7 + dx * (1 + 2 * dis), leanD); D.tz = clamp(D.tz * 0.7 + dz * (1 + 2 * dis), leanD); D.psi += dp * (1 + 4 * dis); D.bow = clamp(D.bow * 0.8 + db, 0.022);
    const kr = rng.next(), kindOf = z => { const pa = 0.7 - 0.55 * z; return kr < pa ? 'across' : kr < pa + 0.22 + 0.2 * z ? 'partial' : 'stub'; };
    const share = pick.next(), forced = force.has(k);
    if (share > keep && !forced) continue;   // a missing crista (every draw is made either way, so the others do not move)
    const S = forced ? H : D, z = forced ? 0 : dis;
    const make = kind => makeCrista(model, createRng(seedName + '-crista-' + k), model.cristae.length, y, [S.tx, S.tz], S.psi, S.bow, kind, z, cut, createRng(seedName + '-cutj-' + k), createRng(seedName + '-rip-' + k));
    let cr = make(kindOf(z));
    if (!cr && kindOf(z) !== 'across') cr = make('across');   // a short sheet where the rod is narrow would be a speck: it fills the width there instead
    if (!cr) continue;
    cr.slot = k;
    model.cristae.push(cr);
  }
  // the nucleoid pocket: the widest gap between two neighbouring cristae (faces to faces), if it is clearly wider than the pitch
  if (model.cristae.length > 3) {
    const ys = model.cristae.map(c => c.y);
    let bi = 1; for (let k = 2; k < ys.length; k++) if (ys[k] - ys[k - 1] > ys[bi] - ys[bi - 1]) bi = k;
    if (ys[bi] - ys[bi - 1] > 1.6 * pitch) model.pocket = { y0: ys[bi - 1] + SHEET / 2, y1: ys[bi] - SHEET / 2 };
  }
  // tubular cristae: one in each end zone at most, running in from the membrane and bending a little
  for (const end of [-1, 1]) {
    const r = createRng(seedName + '-tube-' + end);
    if (!r.chance(0.6)) continue;
    const y = end * (L / 2 - d - endZone * 0.45), u = uOfY(model, 'inner', y), phi = r.range(0, PI * 2);
    const start = surfacePoint(model, 'inner', u, phi), inwards = [-(start[0] - axisX(model, u)), 0, -start[2]];
    const dirIn = nrm(inwards), side = nrm(cross([0, 1, 0], dirIn)), len = r.range(0.1, 0.22), bendAmt = r.range(-0.5, 0.5);
    const path = [];
    for (let s = 0; s <= 8; s++) { const t = s / 8; path.push(add(add(start, scl(dirIn, len * t)), add(scl(side, bendAmt * len * t * t), [0, r.range(-0.004, 0.004), 0]))); }
    const opening = r.range(NECK_OPENING[0], NECK_OPENING[1]);
    if (!path.every(p => insideInner(model, p, 0.012) || p === path[0])) continue;
    model.tubes.push({ path, radius: opening / 2 + MEMB, opening, end, junction: { rim: path[1], on: start, opening, length: Math.hypot(...sub(path[1], start)) } });
  }
  for (const c of model.cristae) for (const j of c.junctions) model.junctions.push(j);
  model.tubes.forEach((t, i) => model.junctions.push({ ...t.junction, tube: i }));
  return model;
}

// ---------- where the model sits in a parent (the parent's own placement of a mitochondrion: neuronCell.js `put`) ----------
// m = { p, dir, roll } from LAYOUT.mitos. Returns a function (model point -> parent point), by the same rotation three.js makes:
// the unit y axis is turned onto dir, then turned by `roll` about dir.
export function cutPlaneOf(m) {
  const f = mitoFrame(m), R = f.R;
  return { n: [R[6], R[7], R[8]], d: -m.p[2] };   // the parent's cut plane z = 0: z of a model point is R[6..8] . p + m.p[2]
}
export function mitoFrame(m) {
  const d = nrm(m.dir), up = [0, 1, 0], c = cross(up, d);
  let q;
  const r = 1 + dot(up, d);
  if (r < 1e-6) q = Math.abs(up[0]) > Math.abs(up[2]) ? [-up[1], up[0], 0, 0] : [0, -up[2], up[1], 0];
  else q = [c[0], c[1], c[2], r];
  const ql = Math.hypot(...q); q = q.map(x => x / ql);   // x y z w
  if (m.roll) {
    const s = Math.sin(m.roll / 2), qb = [d[0] * s, d[1] * s, d[2] * s, Math.cos(m.roll / 2)];
    // premultiply: q = qb * q
    q = [qb[3] * q[0] + qb[0] * q[3] + qb[1] * q[2] - qb[2] * q[1], qb[3] * q[1] + qb[1] * q[3] + qb[2] * q[0] - qb[0] * q[2], qb[3] * q[2] + qb[2] * q[3] + qb[0] * q[1] - qb[1] * q[0], qb[3] * q[3] - qb[0] * q[0] - qb[1] * q[1] - qb[2] * q[2]];
  }
  const [x, y, z, w] = q;
  const R = [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
  const f = p => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + m.p[0], R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + m.p[1], R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + m.p[2]];
  f.rotate = p => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
  f.R = R; f.q = q;
  return f;
}
