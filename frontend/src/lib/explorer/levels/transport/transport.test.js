// "Transport on a microtubule": the package, and the rule that the child is the same scene as its parent ("Inside a neuron"), only
// in more detail: the same microtubule (radius, colour, direction, place), the same cargo vesicle (radius, colour, distance off
// the microtubule), the same motor colour and the same viewing direction. Plus true sizes and the motion of the motors.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as registry from '../../registry.js';
import { loadLevelsForNode, levelManifests } from '../node.js';
import { createRng } from '../../rng.js';
import * as kit from '../../kit/index.js';
import { COL, LAYOUT, TRANSPORT_CARGO, TRANSPORT_T } from '../../places/neuronCell.js';
import { VIEWS } from '../../places/layout.js';
import { matrixHidden } from '../../labels.js';
import { TRANSPORT_ANCHOR, transportAnchor } from './anchor.js';
import { clearOfMotors } from './anchorMath.js';
import { kinesinAt, dyneinAt, SLOW } from '../../models/kinesin.js';
import { childScale, viewHeight } from '../../transition.js';
import { stateAt } from '../../timeline.js';

await loadLevelsForNode();
const place = registry.get('transport');
const manifests = await levelManifests();
const X = manifests.transport.extra;
const build = layer => place.build({ THREE, rng: createRng('transport'), kit, layer });
const partOf = (b, id) => b.parts.find(p => p.id === id);
// the parent's drawing constants now live in the cell kit's build modules (k4): filaments and cargo
const parentSource = ['filaments', 'cargo'].map(m => readFileSync(new URL(`../../kit/cell/build/${m}.js`, import.meta.url), 'utf8')).join('\n');
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hexOf = c => new THREE.Color(c).getHex();

describe('transport place: registration and structure', () => {
  it('is a level package, child of Inside a neuron, with layers, a body page and four sourced steps', () => {
    expect(place.pkg).toBeTruthy();
    expect(place.parent).toBe('neuronCell');
    expect(place.body).toBe('microtubule');
    expect(place.layers).toBeTruthy();
    expect(registry.validate()).toEqual([]);
    expect(registry.path('transport')).toEqual(['brain', 'hippocampus', 'neurons', 'neuron', 'neuronCell', 'transport']);
    expect(place.timeline.steps.map(s => s.id)).toEqual(['track', 'kinesin', 'dynein', 'tau']);
    const st = place.timeline.steps;
    expect(st[0].t0).toBe(0); expect(st.at(-1).t1).toBe(place.timeline.duration);
    st.forEach((s, i) => { if (i) expect(s.t0).toBe(st[i - 1].t1); expect(s.sources.length).toBeGreaterThan(0); expect(s.ad.length).toBeGreaterThan(10); expect(stateAt(place.timeline, s.t0).step.id).toBe(s.id); });
  });
  it('step 1 keeps the kinesin and its cargo vesicle solid, as the parent step it arrives from does', () => {
    expect(place.timeline.steps[0].highlight).toEqual(expect.arrayContaining(['microtubule', 'kinesin', 'vesicle']));
  });
  it('says that time is slowed about 100 times, in the place text and in every motion step', () => {
    expect(place.text).toMatch(/slowed about 100 times/);
    for (const s of place.timeline.steps.slice(1)) expect(s.text, s.id).toMatch(/slowed about 100 times/);
    expect(X.slow).toBe(100); expect(SLOW).toBe(100);
  });
  it('builds both layers: the Alzheimer layer adds phosphorylated tau and a filament, the healthy one has neither', () => {
    const h = build(null), a = build('alzheimers');
    const ids = b => new Set(b.parts.map(p => p.id));
    expect(ids(h).has('ptau')).toBe(false); expect(ids(h).has('phf')).toBe(false);
    expect(ids(a).has('ptau')).toBe(true); expect(ids(a).has('phf')).toBe(true);
    for (const b of [h, a]) {
      const seen = new Set();
      for (const p of b.parts) { expect(seen.has(p.id), p.id).toBe(false); seen.add(p.id); expect(p.name).toBeTruthy(); expect(p.text.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(3); expect(p.objects.length, p.id).toBeGreaterThan(0); expect(p.sources.length, p.id).toBeGreaterThan(0); }
      for (const s of place.timeline.steps) {
        s.highlight.forEach(i => { if (!['ptau', 'phf'].includes(i)) expect(seen.has(i), i).toBe(true); });
        // a label for the other layer is not drawn in this one (the engine skips it); every label drawn here names a part that is here
        (s.labels || []).filter(l => !l.layer || l.layer === (b === h ? 'healthy' : 'alzheimers')).forEach(l => expect(seen.has(l.part), l.part).toBe(true));
      }
    }
    expect(ids(h).has('tau')).toBe(true);
    // the labels differ by layer: the tangle filament and the let-go tau are labelled in the Alzheimer's layer only, and a healthy label never names them
    const kin = place.timeline.steps.find(x => x.id === 'kinesin');
    expect(kin.focusOnAd[0].at).not.toEqual(kin.focusOn[0].at);   // the stalled kinesin and its vesicle sit elsewhere along the lattice: framed on its own spot
    const L = id => place.timeline.steps.find(x => x.id === id).labels;
    expect(L('tau').filter(l => l.layer === 'alzheimers').map(l => l.part).sort()).toEqual(['phf', 'ptau']);
    expect(L('tau').filter(l => ['phf', 'ptau'].includes(l.part)).every(l => l.layer === 'alzheimers')).toBe(true);
    expect(L('tau').find(l => l.part === 'phf').text).toMatch(/paired helical filament: *\n?two twisted strands of tau/);
    // the Alzheimer layer keeps only a few tau molecules bound
    const bound = b => partOf(b, 'tau').objects[0].count;
    expect(bound(a)).toBeLessThan(bound(h) / 3);
  });
  it('is a pure function of time: the same time gives the same picture, in any order', () => {
    for (const layer of [null, 'alzheimers']) {
      const b = build(layer), snap = () => partOf(b, 'kinesin').objects.concat(partOf(b, 'dynein').objects, partOf(b, 'tau').objects).map(o => Array.from(o.instanceMatrix.array).join(','));
      b.update(12, 0.016, null, null); const a = snap();
      b.update(3, 0.016, null, null); b.update(27, 0.016, null, null); b.update(12, 0.016, null, null);
      expect(snap()).toEqual(a);
    }
  });
});

describe('transport place is the same scene as its parent, in more detail', () => {
  const b = build(null);
  const parentMt = /rodsOf\(layout\.mts, \d+, ([0-9.]+), COL\.mt/.exec(parentSource), parentR0 = /const \{ at, up \} = cargoPose\(i, t\), r0 = ([0-9.]+)/.exec(parentSource), parentGap = /const d = r0 \+ ([0-9.]+) \+ c\.r/.exec(parentSource);
  const parentNf = /rodsOf\(layout\.nfs, \d+, ([0-9.]+), COL\.nf/.exec(parentSource);

  it('the anchor is on the parent\'s own microtubule (an axon one), along it, at a point where the parent draws it', () => {
    const A = TRANSPORT_ANCHOR, m = LAYOUT.mts[A.mt], p = m.pts[A.seg], q = m.pts[A.seg + 1];
    expect(m.branch).toBe('axon');
    const d = sub(q, p), L = Math.hypot(...d), t = dot(sub(A.at, p), d) / (L * L);
    expect(t).toBeGreaterThan(0.45); expect(t).toBeLessThan(0.55);   // the middle of a straight piece
    const off = Math.hypot(...[0, 1, 2].map(k => A.at[k] - (p[k] + d[k] * t)));
    expect(off).toBeLessThan(1e-5);                                    // micrometres: 10 pm
    expect(dot(A.dir, d.map(x => x / L))).toBeGreaterThan(0.999999);
    // the parent keeps the plus end away from the cell body in the axon: its points run outwards, so the anchor's direction runs down the axon
    expect(A.dir[1]).toBeLessThan(-0.9);
    // the parent's cut (z <= 0) leaves this microtubule whole
    expect(Math.max(p[2], q[2])).toBeLessThan(-0.0125);
    expect(transportAnchor().at).toEqual(A.at);
  });
  it('the cargo is the parent\'s axon cargo: same radius, hung on the same side, the parent\'s distance off the microtubule', () => {
    const c = LAYOUT.cargo[TRANSPORT_ANCHOR.cargo];
    expect(LAYOUT.mts[c.mt].branch).toBe('axon');
    expect(X.anchor.vesicleRadius).toBeCloseTo(c.r * 1000, 6);
    const ves = partOf(b, 'vesicle').objects[0];
    expect(ves.scale.x).toBeCloseTo(c.r * 100, 5);           // units of 10 nm
    // the distance from the microtubule axis to the vesicle centre: the parent's r0 + gap + r (um)
    const r0 = Number(parentR0[1]), gap = Number(parentGap[1]);
    expect(r0).toBeCloseTo(0.0125, 9); expect(gap).toBeCloseTo(0.06, 9);
    b.update(10, 0.016, null, null);
    const local = ves.position.clone();   // the vesicle's position is in the scene's own frame (x towards the vesicle, y along the microtubule)
    expect(Math.abs(Math.hypot(local.x, local.z) / 100 - (r0 + gap + c.r))).toBeLessThan(0.002);   // um (the vesicle jostles by under a nanometre)
    // it hangs on the side the parent's formula gives: the frame's x is the parent's `up` (the direction of the cargo from its microtubule)
    expect(local.x).toBeGreaterThan(Math.abs(local.z) * 20);
    const up = TRANSPORT_ANCHOR.frame[0], cargo = LAYOUT.cargo[TRANSPORT_ANCHOR.cargo];
    const Zp = [0, 0, 1], t = TRANSPORT_ANCHOR.dir, nrm = [t[1] * Zp[2] - t[2] * Zp[1], t[2] * Zp[0] - t[0] * Zp[2], t[0] * Zp[1] - t[1] * Zp[0]].map(x => x * TRANSPORT_ANCHOR.cargoSide * Math.cos(cargo.psi));
    const parentUp = [nrm[0], nrm[1], nrm[2] - Math.sin(cargo.psi)], pl = Math.hypot(...parentUp);
    expect(dot(up, parentUp.map(x => x / pl))).toBeGreaterThan(0.9999);
  });
  it('the microtubule is 25 nm across, like the parent\'s, measured on the baked geometry', () => {
    expect(Number(parentMt[1])).toBeCloseTo(0.0125, 9);
    const m = manifests.transport;
    expect(m.extra.mt.radius).toBeCloseTo(Number(parentMt[1]) * 1000, 6);
    let outer = 0, inner = Infinity;
    const mtA = partOf(b, 'alpha').objects[0], mtB = partOf(b, 'beta').objects[0];
    for (const o of [mtA, mtB]) {
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox, mat = new THREE.Matrix4(), v = new THREE.Vector3();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, mat);
        // the geometry's farthest point out from the axis: its local y (radial) maximum, placed
        for (const sy of [bb.max.y, bb.min.y]) { v.set(0, sy, 0).applyMatrix4(mat); const r = Math.hypot(v.x, v.z) / U; outer = Math.max(outer, r); inner = Math.min(inner, r); }
      }
    }
    expect(outer).toBeGreaterThan(12.0); expect(outer).toBeLessThan(13.0);   // nm, the parent's 12.5
    expect(2 * outer).toBeGreaterThan(24); expect(2 * outer).toBeLessThan(26);
    expect(inner).toBeGreaterThan(7.0); expect(inner).toBeLessThan(8.5);       // nm: the lumen is 15 nm across
  });
  const U = 0.1;
  it('uses the parent\'s colours: tubulin averages to the parent\'s green, the vesicle is its pink, kinesin its purple, neurofilaments its lilac', () => {
    const C = X.colors;
    expect(C.mt).toBe(COL.mt); expect(C.cargo).toBe(COL.cargo); expect(C.motor).toBe(COL.motor); expect(C.nf).toBe(COL.nf);
    const a = new THREE.Color(C.alpha), bb = new THREE.Color(C.beta), mean = new THREE.Color(COL.mt);
    expect(Math.abs((a.r + bb.r) / 2 - mean.r) * 255).toBeLessThan(1.5); expect(Math.abs((a.g + bb.g) / 2 - mean.g) * 255).toBeLessThan(1.5); expect(Math.abs((a.b + bb.b) / 2 - mean.b) * 255).toBeLessThan(1.5);
    expect(a.g).toBeGreaterThan(bb.g);   // alpha a little lighter, beta a little darker
    const mat = id => partOf(b, id).objects[0].material;
    expect(mat('alpha').color.getHex()).toBe(hexOf(C.alpha)); expect(mat('beta').color.getHex()).toBe(hexOf(C.beta));
    expect(mat('kinesin').color.getHex()).toBe(hexOf(COL.motor));
    expect(mat('vesicle').color.getHex()).toBe(hexOf(COL.cargo)); expect(mat('vesicle-dynein').color.getHex()).toBe(hexOf(COL.cargo));
    expect(mat('nf').color.getHex()).toBe(hexOf(COL.nf));
    // new things have new colours, named in the legend
    const legend = place.legend.items.map(i => i[0].toLowerCase());
    for (const k of ['dynein', 'dynactin', 'tau', 'phos', 'phf', 'atp']) { expect(legend).toContain('#' + new THREE.Color(C[k]).getHexString()); expect(C[k]).not.toBe(COL.motor); }
  });
  it('neurofilaments are the parent\'s 10 nm filaments that pass through the box (rods of the parent\'s radius, none in front of the parent\'s cut)', () => {
    expect(Number(parentNf[1]) * 1000).toBe(X.nf.radius);
    expect(X.nf.rods).toBeGreaterThan(0);
    const nf = partOf(b, 'nf').objects[0], mat = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < nf.count; i++) {
      nf.getMatrixAt(i, mat); mat.decompose(p, q, s);
      expect(s.x).toBeCloseTo(0.5, 4);   // 5 nm radius
      // scene position of the rod's base: z must be <= 0 (the parent cuts everything in front of z = 0)
      const w = p.clone().applyMatrix4(b.root.children[0].matrix).add(new THREE.Vector3(...TRANSPORT_ANCHOR.at).multiplyScalar(100));
      expect(w.z / 100).toBeLessThan(1e-6);
    }
  });
  it('the camera looks along the parent\'s default viewing direction, and one child unit is 0.01 parent units (a 1 to 1 map)', () => {
    const dirOf = v => { const o = sub(v.camera.pos, v.camera.target), l = Math.hypot(...o); return o.map(x => x / l); };
    const dc = dirOf(VIEWS.transport), dp = dirOf(VIEWS.neuronCell);
    expect(dot(dc, dp)).toBeGreaterThan(0.99999);
    const s = childScale(place.anchor, viewHeight(place.camera.pos, place.camera.target));
    expect(s).toBeCloseTo(0.01, 9);
    // the frame is orthonormal and right-handed
    const [x, y, z] = X.frame;
    expect(dot(x, y)).toBeCloseTo(0, 5); expect(dot(y, z)).toBeCloseTo(0, 5); expect(dot(x, z)).toBeCloseTo(0, 5);
    const cr = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    expect(dot(cr, z)).toBeGreaterThan(0.99999);
    // z runs along the viewing axis (to the viewer or away from it: the vesicle side is chosen so that no parent neurofilament pierces the vesicle)
    expect(Math.abs(z[2])).toBeGreaterThan(0.9);
  });
});

describe('transport place shows the parent\'s cut axon wall behind the microtubule', () => {
  it('the far wall of the axon is drawn with the parent\'s cut plane (z = 0) applied, in the axon\'s violet, about 0.3 um behind the microtubule', () => {
    const b = build(null), wall = partOf(b, 'membrane').objects[0];
    expect(wall.material.clippingPlanes.length).toBe(1);
    const plane = wall.material.clippingPlanes[0];
    expect(plane.normal.z).toBe(-1);
    expect(plane.constant).toBeCloseTo(-TRANSPORT_ANCHOR.at[2] * 100, 6);   // the parent's z = 0 in this scene's units
    expect(X.wall.radius).toBeGreaterThan(400); expect(X.wall.radius).toBeLessThan(650);   // nm: the axon is about 1 um across here
    expect(Math.hypot(X.wall.centre[0], X.wall.centre[2])).toBeLessThan(X.wall.radius);   // the microtubule lies inside the tube
    expect(wall.material.side).toBe(THREE.BackSide);
  });
});

describe('transport place is at true size', () => {
  const b = build(null);
  it('13 protofilaments, monomers about 4 nm, dimers 8 nm, beta at the plus end, a seam, neighbours shifted by 12/13 nm', () => {
    expect(X.mt.protofilaments).toBe(13);
    expect(X.mt.rise).toBeCloseTo(12 / 13, 9);
    expect(X.mt.axialA).toBeGreaterThan(3.8); expect(X.mt.axialA).toBeLessThan(5.0);
    const get = (id) => { const o = partOf(b, id).objects[0], mat = new THREE.Matrix4(), p = new THREE.Vector3(), out = []; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mat); p.setFromMatrixPosition(mat); out.push([p.x / 0.1, p.y / 0.1, p.z / 0.1]); } return out; };
    const A = get('alpha'), B = get('beta');
    // the protofilament of every monomer, from its angle round the axis
    const pf = p => { const a = (Math.atan2(p[2], p[0]) + 2 * Math.PI) % (2 * Math.PI); return Math.round(a / (2 * Math.PI / 13)) % 13; };
    const byPf = list => { const m = new Map(); for (const p of list) { const k = pf(p); (m.get(k) || m.set(k, []).get(k)).push(p[1]); } for (const v of m.values()) v.sort((a, c) => a - c); return m; };
    const ma = byPf(A), mb = byPf(B);
    expect(ma.size).toBe(13);
    for (let k = 0; k < 13; k++) {
      const a = ma.get(k), bb = mb.get(k);
      for (let i = 1; i < a.length; i++) expect(Math.abs(a[i] - a[i - 1] - 8)).toBeLessThan(0.03);                // dimers every 8 nm
      // beta sits 4 nm towards the plus end from the alpha of its dimer
      for (const y of a) if (y < 290) expect(bb.some(v => Math.abs(v - (y + 4)) < 0.05), `beta 4 nm above alpha at ${y} on protofilament ${k}`).toBe(true);
    }
    // neighbouring protofilaments are shifted by 12/13 nm (three monomers over thirteen: the helix that makes the seam)
    for (let k = 0; k < 12; k++) { const y0 = ma.get(k)[0], y1 = ma.get(k + 1)[0]; expect(Math.abs(((y1 - y0) % 8 + 8) % 8 - 12 / 13)).toBeLessThan(0.03); }
    // the microtubule runs 300 nm each way, beyond the default view
    const ys = A.map(p => p[1]); expect(Math.max(...ys)).toBeGreaterThan(290); expect(Math.min(...ys)).toBeLessThan(-290);
  });
  it('kinesin is a rod 80 nm long (heads 11 nm, stalk, tail 8 nm); the heads and the vesicle sit where the model puts them', () => {
    expect(X.kin.length).toBe(80);
    b.update(10, 0.016, null, null);
    const stalk = partOf(b, 'kinesin').objects.find(o => o.count === 12), mat = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    let len = 0;
    for (let i = 0; i < stalk.count; i++) { stalk.getMatrixAt(i, mat); mat.decompose(p, q, s); len += s.y * 0.5 / 0.1; }   // each unit is 0.5 scene units long when unscaled
    expect(len + X.kin.tail + X.kin.headsHeight).toBeGreaterThan(77); expect(len + X.kin.tail + X.kin.headsHeight).toBeLessThan(83);
    // heads are on the model's sites
    const s10 = kinesinAt(10 / SLOW, X.kinOpts), heads = partOf(b, 'kinesin').objects.find(o => o.count === 2 && o.geometry.attributes.position.count > 400);
    for (let h = 0; h < 2; h++) { heads.getMatrixAt(h, mat); p.setFromMatrixPosition(mat); expect(p.y / 0.1).toBeCloseTo(s10.heads[h].y, 3); }
  });
  it('dynein heads are rings about 13 nm across; dynactin is about 37 nm long; the dynein vesicle is on the other face', () => {
    const ring = partOf(b, 'dynein').objects.find(o => o.count === 2 && o.geometry.attributes.position.count > 1000);
    ring.geometry.computeBoundingBox();
    const bb = ring.geometry.boundingBox; const w = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) / 0.1;
    expect(w).toBeGreaterThan(11.5); expect(w).toBeLessThan(14.5);
    const dyn = partOf(b, 'dynactin').objects[0]; dyn.geometry.computeBoundingBox();
    const len = (dyn.geometry.boundingBox.max.y - dyn.geometry.boundingBox.min.y) / 0.1;
    expect(len).toBeGreaterThan(34); expect(len).toBeLessThan(42);
    b.update(19, 0.016, null, null);
    expect(partOf(b, 'vesicle').objects[0].position.x).toBeGreaterThan(0);    // the scene's own frame: x towards the kinesin vesicle
    expect(partOf(b, 'vesicle-dynein').objects[0].position.x).toBeLessThan(0);
  });
  it('tau lies along the ridges (strands 25 nm long) and its beads are 0.7 nm; phosphate groups are about 0.5 nm; the filament is about 100 nm with a 70 nm crossover', () => {
    const a = build('alzheimers');
    const strand = partOf(a, 'tau').objects[0]; strand.geometry.computeBoundingBox();
    const L = (strand.geometry.boundingBox.max.y - strand.geometry.boundingBox.min.y) / 0.1;
    expect(L).toBeGreaterThan(24); expect(L).toBeLessThan(28);
    a.update(5, 0.016, null, null);
    const mat = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    partOf(a, 'tau').objects[1].getMatrixAt(0, mat); mat.decompose(p, q, s); expect(s.x / 0.1).toBeCloseTo(0.7, 3);
    partOf(a, 'ptau').objects[1].getMatrixAt(0, mat); mat.decompose(p, q, s); expect(s.x / 0.1).toBeCloseTo(0.28, 3);
    const phf = partOf(a, 'phf').objects[0]; phf.geometry.computeBoundingBox();
    const len = (phf.geometry.boundingBox.max.y - phf.geometry.boundingBox.min.y) / 0.1;
    expect(len).toBeGreaterThan(98); expect(len).toBeLessThan(104);
    expect(X.phf.crossover).toBe(70);
  });
  it('the ATP molecule is about 1.5 nm; a step is 8 nm for the molecule\'s centre and 16 nm for one head, in the scene itself', () => {
    const atp = partOf(b, 'atp').objects[0]; const mat = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    let seen = false;
    for (let t = 0; t < 30 && !seen; t += 0.05) { b.update(t, 0, null, null); for (let i = 0; i < atp.count; i++) { atp.getMatrixAt(i, mat); mat.decompose(p, q, s); if (!matrixHidden(mat)) { seen = true; expect(2 * s.x / 0.1).toBeGreaterThan(1.2); expect(2 * s.x / 0.1).toBeLessThan(1.6); } } }
    expect(seen).toBe(true);
  });
});

describe('the motors in the scene move as the model says', () => {
  it('kinesin: the Alzheimer layer pauses (stalls), the healthy one reaches the tau patch and lets go', () => {
    const o = X.kinOpts;
    const s26 = kinesinAt(26.5 / SLOW, o), s20 = kinesinAt(20 / SLOW, o);
    expect(s20.detached).toBe(null);
    expect(s26.detached).toBeTruthy();
    const ad = { stall: true, startSite: o.startSite };
    expect(kinesinAt(29 / SLOW, ad).steps).toBeLessThan(kinesinAt(29 / SLOW, { startSite: o.startSite }).steps);
    expect(kinesinAt(29 / SLOW, ad).detached).toBe(null);
  });
  it('dynein moves towards the minus end in the loop (to lower y) and the vesicle follows its dynactin', () => {
    expect(dyneinAt(29 / SLOW, X.dynOpts).centre).toBeLessThan(dyneinAt(1 / SLOW, X.dynOpts).centre);
  });
  it('the bundle holds no generator: the runtime imports only three, materials, instances and the pure model', () => {
    const src = readFileSync(new URL('./runtime.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from '([^']+)'/g)].map(m => m[1]);
    expect(imports.sort()).toEqual(['../../kit/materials.js', '../../models/kinesin.js', '../../timeline.js', 'three'].sort());
  });
});

describe('the parent draws the vesicle the zoom continues', () => {
  const parent = registry.get('neuronCell').build({ THREE, rng: createRng('neuronCell'), kit, layer: null });
  const cargo = parent.parts.find(p => p.id === 'cargo').objects[0], motor = parent.parts.find(p => p.id === 'cargo').objects[1];
  const child = build(null);
  const mat = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const parentVesicle = t => { parent.update(t, 0, null, null); cargo.getMatrixAt(TRANSPORT_CARGO.index, mat); mat.decompose(v, q, sc); return { p: v.clone(), r: sc.x }; };
  it('it is the last cargo (the others keep their indexes), on the microtubule the child is anchored on, in the child\'s radius and colour', () => {
    expect(TRANSPORT_CARGO.index).toBe(LAYOUT.cargo.length - 1);
    expect(LAYOUT.cargo.filter(c => c.extra).length).toBe(1);
    const c = LAYOUT.cargo[TRANSPORT_CARGO.index];
    expect(c.mt).toBe(TRANSPORT_ANCHOR.mt);
    expect(c.r).toBe(TRANSPORT_ANCHOR.radius);
    expect(cargo.material.color.getHex()).toBe(hexOf(COL.cargo));
    expect(cargo.material.color.getHex()).toBe(child.parts.find(p => p.id === 'vesicle').objects[0].material.color.getHex());
    expect(parentVesicle(TRANSPORT_T).r).toBeCloseTo(X.anchor.vesicleRadius / 1000, 7);
  });
  it('at the time of the link its centre is the child\'s vesicle at the start of the timeline, within 1 nm, in the same frame', () => {
    const pv = parentVesicle(TRANSPORT_T);
    child.update(0, 0, null, null);
    const ves = child.parts.find(p => p.id === 'vesicle').objects[0];
    // child scene (units of 10 nm, the frame F) -> the parent's micrometres
    const w = ves.position.clone().applyMatrix4(child.root.children[0].matrix).multiplyScalar(0.01).add(new THREE.Vector3(...TRANSPORT_ANCHOR.at));
    expect(w.distanceTo(pv.p) * 1000).toBeLessThan(1);   // nm
  });
  it('it stays within 60 nm of that point through the whole "cytoskeleton" step (where the link is) and is drawn behind the cut plane', () => {
    const p0 = parentVesicle(TRANSPORT_T).p.clone();
    let worst = 0;
    for (let t = 24; t <= 30; t += 0.25) { const pv = parentVesicle(t); worst = Math.max(worst, pv.p.distanceTo(p0) * 1000); expect(pv.p.z + pv.r).toBeLessThan(0); }
    expect(worst).toBeLessThan(60);
  });
  it('its motor sits on the microtubule surface under it', () => {
    const pv = parentVesicle(TRANSPORT_T).p;
    motor.getMatrixAt(TRANSPORT_CARGO.index, mat); mat.decompose(v, q, sc);
    expect(sc.y).toBeCloseTo(1, 6);
    expect(Math.abs(v.distanceTo(pv) * 1000 - (60 + X.anchor.vesicleRadius))).toBeLessThan(1);
  });
});

describe('the neurofilaments the child shows are the parent\'s', () => {
  it('every parent neurofilament in the box is in the child, except where a child-drawn vesicle or motor lane is (within 40 nm along the filament); none pierces the kinesin vesicle', () => {
    const A = TRANSPORT_ANCHOR, child = build(null);
    const nf = child.parts.find(p => p.id === 'nf').objects[0];
    const mat = new THREE.Matrix4(), p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const rods = [];   // frame nm
    for (let i = 0; i < nf.count; i++) { nf.getMatrixAt(i, mat); mat.decompose(p0, q0, s0); const d = up.clone().applyQuaternion(q0), a = p0.clone().multiplyScalar(10), b = a.clone().addScaledVector(d, s0.y * 10); rods.push([a, b]); }
    const dist = (pt, [a, b]) => { const ab = b.clone().sub(a), t = Math.min(1, Math.max(0, pt.clone().sub(a).dot(ab) / ab.lengthSq())); return pt.distanceTo(a.clone().addScaledVector(ab, t)); };
    const toF = pt => { const d = sub(pt, A.at); return A.frame.map(f => dot(d, f) * 1000); };
    const RV = X.anchor.vesicleRadius, RD = X.anchor.vesicleRadiusD;
    let samples = 0, covered = 0, excused = 0, missing = [];
    for (const f of LAYOUT.nfs) {
      if (f.branch !== 'axon') continue;
      for (let i = 0; i < f.pts.length - 1; i++) {
        const a = f.pts[i], b = f.pts[i + 1];
        if (Math.hypot(...sub(a, A.at)) > 1.5 && Math.hypot(...sub(b, A.at)) > 1.5) continue;
        const pts = []; for (let k = 0; k <= 50; k++) { const w = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * k / 50); pts.push({ w, q: toF(w) }); }
        pts.forEach((s, k) => {
          const [x, y, z] = s.q;
          if (s.w[2] > 0 || Math.abs(y) > 290 || Math.abs(x) > 300 || Math.abs(z) > 240) return;
          samples++;
          const v = new THREE.Vector3(x / 10, y / 10, z / 10).multiplyScalar(10);
          if (rods.some(r => dist(v, r) < 1.5)) { covered++; return; }
          // not drawn: some point of this filament within 40 nm must be in a child-only zone (a segment is kept or dropped whole)
          const near = pts.filter((u, j) => Math.abs(j - k) <= 25 && Math.hypot(u.q[0] - x, u.q[1] - y, u.q[2] - z) < 45);
          if (near.some(u => !clearOfMotors(u.q, RV, RD, X.dyn.pf))) excused++; else missing.push([x, y, z].map(Math.round));
        });
      }
    }
    expect(samples).toBeGreaterThan(50);
    expect(covered).toBeGreaterThan(20);
    expect(covered + excused + missing.length).toBe(samples);
    expect(missing).toEqual([]);
    // and none of them goes through the kinesin vesicle, which the parent draws at the same place
    expect(A.pierced).toBe(0);
  });
});
