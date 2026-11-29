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

// The cut plane n.p = d (model frame). Finds where it crosses the outline of a crista; at most `max` of the crossings get a lobe: three new
// outline points, the tip of which lies in the plane, `neck` from the inner boundary membrane (radially), and a junction whose neck runs
// in the plane from the tip to the membrane. Uses its own random stream, so nothing else moves.
function addCutLobes(model, cr, cut, r) {
  const f = (a, b) => { const p = cristaPoint(cr, a, b); return cut.n[0] * p[0] + cut.n[1] * p[1] + cut.n[2] * p[2] - cut.d; };
  const out = cr.outline, cross = [];
  for (let j = 0; j < out.length; j++) {
    const q0 = out[j], q1 = out[(j + 1) % out.length], f0 = f(q0[0], q0[1]), f1 = f(q1[0], q1[1]);
    if ((f0 < 0) === (f1 < 0)) continue;
    const t = f0 / (f0 - f1);
    cross.push({ j, t, q0, q1, a: q0[0] + t * (q1[0] - q0[0]), b: q0[1] + t * (q1[1] - q0[1]) });
  }
  const inserts = [];
  for (const c of cross) {
    const accept = r.chance(0.8), len = cr.neck * r.range(1, 1.25);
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
    if (!tip || t >= 0.098 || t < 0.004) continue;
    const tp = cristaPoint(cr, tip[0], tip[1]);
    // the neck runs on along the plane to the inner boundary membrane
    const probe = cristaPoint(cr, tip[0] + ca * 0.002, tip[1] + cb * 0.002), d0 = sub(probe, tp), dir = nrm(sub(d0, scl(cut.n, dot(d0, cut.n))));   // exactly in the plane
    let lo = 0, hi = 0.2;
    if (insideInner(model, add(tp, scl(dir, hi)), 0)) continue;
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (insideInner(model, add(tp, scl(dir, m)), 0)) lo = m; else hi = m; }
    const on = add(tp, scl(dir, (lo + hi) / 2));
    // two flank points along the edge, drawn out half way: a lobe, not a spike
    const el = Math.hypot(c.q1[0] - c.q0[0], c.q1[1] - c.q0[1]) || 1e-9, w = Math.min(0.014, el * 0.45);
    const ua = (c.q1[0] - c.q0[0]) / el, ub = (c.q1[1] - c.q0[1]) / el;
    const flank = sg => [c.a + sg * ua * w + ca * t * 0.45, c.b + sg * ub * w + cb * t * 0.45];
    inserts.push({ after: c.j, pts: [flank(-1), tip, flank(1)], rimOf: tp, on, opening: r.range(NECK_OPENING[0], NECK_OPENING[1]) });
  }
  // apply from the last edge to the first so indices stay valid
  inserts.sort((p, q) => q.after - p.after);
  for (const ins of inserts) out.splice(ins.after + 1, 0, ...ins.pts);
  // indices of the tips after all insertions
  for (const ins of inserts) {
    let shift = 0; for (const o of inserts) if (o.after < ins.after) shift += 3;
    const j = ins.after + 1 + shift + 1;
    cr.junctions.push({ j, crista: cr.index, rim: ins.rimOf, on: ins.on, opening: ins.opening, length: Math.hypot(ins.on[0] - ins.rimOf[0], ins.on[1] - ins.rimOf[1], ins.on[2] - ins.rimOf[2]), cut: true });
    (cr.keep ||= []).push(j - 1, j, j + 1);
  }
}

// make one crista: a sheet at height y, its plane roughly perpendicular to the axis (tilted by `tilt` = [tx, tz], slopes), outline of
// the given kind, kept at least `neck` µm inside the inner boundary membrane except where its junctions reach out to it
function makeCrista(model, rng, index, y, tilt, psi, bow, kind, dis = 0, cut = null, cutRng = null, ripRng = null) {
  const u = uOfY(model, 'inner', y), rho = radiusAt(model, 'inner', u), neck = rng.range(0.030, 0.060);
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
  // most cristae span 60 to 90 % of the inner diameter (tomograms of neuronal mitochondria), a few reach right across, some are shorter
  if (kind === 'across') { A = Rin * rng.range(0.78, 1) * small; B = Rin * rng.range(0.7, 0.95) * small; ca = rng.range(-0.1, 0.1) * Rin; }
  else { A = Rin * rng.range(0.3, 0.45) * small; B = Rin * rng.range(0.55, 0.9) * small; ca = (rng.chance(0.5) ? 1 : -1) * (Rin - A); }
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
  // junctions on the cut: where the plane cuts the sheet's edge, the edge is drawn out into a short lobe that runs along the plane to the
  // inner membrane, so the cut opens the neck along its length (a micrograph of a section shows the folds joined to the membrane)
  if (cut) addCutLobes(model, cr, cut, cutRng);
  cr.R0 = Math.max(...cr.outline.map(([a, b]) => Math.hypot(a - cr.ca, b)));
  let reach = 0;
  for (const [a, b] of cr.outline) reach = Math.max(reach, Math.abs(cristaPoint(cr, a, b)[1] - y));
  cr.reach = reach + MEMB + LUMEN / 2;
  // junctions: the outline points closest to the membrane (biggest share of the room used), at least 0.9 rad round the outline apart
  const ranked = cr.outline.map((q, j) => {
    const p = cristaPoint(cr, q[0], q[1]), uu = uOfY(model, 'inner', p[1]), R = radiusAt(model, 'inner', uu), d = Math.hypot(p[0] - axisX(model, uu), p[2] / model.shape.oval);
    return { j, p, uu, R, gap: R - d, phi: Math.atan2(p[2] / model.shape.oval, p[0] - axisX(model, uu)) };
  }).sort((p, q) => p.gap - q.gap);
  const want = Math.max(1, kind === 'across' ? rng.int(2, 3) : rng.int(1, 2));
  for (const r of ranked) {
    if (cr.junctions.length >= want || r.gap > 0.09) break;
    if (cr.junctions.some(k => Math.hypot(k.rim[0] - r.p[0], k.rim[1] - r.p[1], k.rim[2] - r.p[2]) < 0.09)) continue;
    const on = surfacePoint(model, 'inner', r.uu, r.phi);   // the point on the inner boundary membrane, straight out
    const opening = rng.range(NECK_OPENING[0], NECK_OPENING[1]);
    cr.junctions.push({ j: r.j, crista: index, rim: r.p, on, opening, length: Math.hypot(on[0] - r.p[0], on[1] - r.p[1], on[2] - r.p[2]) });
  }
  return cr;
}

// ---------- the model ----------
// w: width (µm), L: length (µm).
// opts.cristae: the share of cristae kept (the Alzheimer's variant has fewer; the ones kept are the healthy ones, unchanged)
// opts.cut: { n, d } the plane n.p = d in the model's frame that a parent cuts along: junctions are put on it (see addCutLobes)
// opts.disorder: 0 to 1, how disorganised the cristae are (leaning every way, smaller, mostly partial): the Alzheimer's variant
export function mitoModel(seedName, { w, L }, opts = {}) {
  const rng = createRng(seedName), pick = createRng(seedName + '-keep');
  const shape = makeShape(rng, w);
  const ims = rng.range(IMS[0], IMS[1]), d = ims + MEMB;   // mid surface to mid surface of the two membranes
  const dis = opts.disorder ?? 0, keep = opts.cristae ?? 1, cut = opts.cut || null;
  const model = {
    seed: seedName, w, L, shape, ims,
    outer: { R: w / 2, Lh: L / 2 },
    inner: { R: w / 2 - d, Lh: L / 2 - d },
    cristae: [], tubes: [], junctions: [],
  };
  // cristae: from one end zone to the other, pitch about 100 nm with a little jitter, and now and then a gap of one place
  const endZone = rng.range(0.06, 0.09), pitch = rng.range(0.08, 0.09);
  const span = L - 2 * (d + endZone), n = Math.max(2, Math.floor(span / pitch)), lean = 0.1 * (1 + 4 * dis);
  const pocketAt = n >= 6 ? rng.int(1, n - 3) : -1;   // two places left empty: room in the matrix for a nucleoid (about 100 nm across)
  const slotY = k => -L / 2 + d + endZone + (k + 0.5) * (span / n);
  if (pocketAt >= 0) model.pocket = { y0: slotY(pocketAt) - span / n / 2, y1: slotY(pocketAt + 1) + span / n / 2 };
  let tx = rng.range(-0.15, 0.15), tz = rng.range(-0.15, 0.15), psi = rng.range(0, PI), bow = rng.range(-0.02, 0.02);
  for (let k = 0; k < n; k++) {
    const y = -L / 2 + d + endZone + (k + 0.5 + rng.range(-0.1, 0.1)) * (span / n);
    // neighbours lean alike (so they stay apart), the leaning wanders slowly
    tx = Math.max(-lean, Math.min(lean, tx * 0.7 + rng.range(-0.04, 0.04) * (1 + 2 * dis))); tz = Math.max(-lean, Math.min(lean, tz * 0.7 + rng.range(-0.04, 0.04) * (1 + 2 * dis)));
    psi += rng.range(-0.25, 0.25) * (1 + 4 * dis); bow = Math.max(-0.022, Math.min(0.022, bow * 0.8 + rng.range(-0.006, 0.006)));
    const kind = rng.chance(0.55 - 0.45 * dis) ? 'across' : 'partial';
    const gap = k > 0 && k < n - 1 && rng.chance(0.03);
    const share = pick.next();
    if (gap || k === pocketAt || k === pocketAt + 1 || share > keep) continue;   // a missing crista (every draw is made either way, so the others do not move)
    model.cristae.push(makeCrista(model, createRng(seedName + '-crista-' + k), model.cristae.length, y, [tx, tz], psi, bow, kind, dis, cut, createRng(seedName + '-cutj-' + k), createRng(seedName + '-rip-' + k)));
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
