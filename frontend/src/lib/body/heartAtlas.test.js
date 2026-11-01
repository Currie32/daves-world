// A beating heart from measured human hearts (UK Biobank atlas, Mauger et al.
// 2019), fitted to the circulation model's volumes. Expected values and
// tolerances were fixed before the implementation.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseAtlas, meanShape, volumes, fitToVolumes, beatPositions, valveGeometry, planeContour } from './heartAtlas';

const dir = fileURLToPath(new URL('../../../public/science/models/', import.meta.url));
let atlas;

beforeAll(() => {
  const manifest = JSON.parse(readFileSync(dir + 'heart-atlas.json', 'utf8'));
  const bin = readFileSync(dir + 'heart-atlas.bin');
  atlas = parseAtlas(manifest, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
});

const rel = (a, b) => Math.abs(a - b) / b;

describe('atlas mean shape', () => {
  it('has the volumes computed from the original HDF5 file (within 0.5%)', () => {
    // computed in Python from UKBRVLV.h5 + the biv-me template (closed surfaces)
    const v = volumes(atlas, meanShape(atlas));
    expect(rel(v.ed.lv, 141.4)).toBeLessThan(0.005);
    expect(rel(v.ed.rv, 178.9)).toBeLessThan(0.005);
    expect(rel(v.es.lv, 61.8)).toBeLessThan(0.005);
    expect(rel(v.es.rv, 83.6)).toBeLessThan(0.005);
    expect(rel(v.ed.myocardium, 102.7)).toBeLessThan(0.01);
    expect(rel(v.es.myocardium, 92.6)).toBeLessThan(0.01);
  });

  it('matches healthy UK Biobank reference values (within 1 SD; Petersen 2017, Table 12, all)', () => {
    const v = volumes(atlas, meanShape(atlas));
    const within = (x, mean, sd) => Math.abs(x - mean) <= sd;
    expect(within(v.ed.lv, 143, 34)).toBe(true);
    expect(within(v.es.lv, 58, 17)).toBe(true);
    expect(within(v.ed.rv, 154, 40)).toBe(true);
    expect(within(v.es.rv, 69, 24)).toBe(true);
  });
});

describe('fitToVolumes', () => {
  it('returns the mean shape when asked for the mean volumes', () => {
    const v = volumes(atlas, meanShape(atlas));
    const fit = fitToVolumes(atlas, { lv_edv: v.ed.lv, rv_edv: v.ed.rv, lv_esv: v.es.lv, rv_esv: v.es.rv });
    expect(Math.max(...fit.z.map(Math.abs))).toBeLessThan(0.05);
  });

  it('hits the model’s volumes exactly (within 0.1 mL) with a typical shape', () => {
    const target = { lv_edv: 111.7, rv_edv: 114.0, lv_esv: 45.7, rv_esv: 50.0 };
    const fit = fitToVolumes(atlas, target);
    expect(Math.abs(fit.volumes.ed.lv - 111.7)).toBeLessThan(0.1);
    expect(Math.abs(fit.volumes.ed.rv - 114.0)).toBeLessThan(0.1);
    expect(Math.abs(fit.volumes.es.lv - 45.7)).toBeLessThan(0.1);
    expect(Math.abs(fit.volumes.es.rv - 50.0)).toBeLessThan(0.1);
    expect(fit.atypical).toBe(false);
  });

  it('flags shapes outside healthy variation (any mode beyond 3 SD)', () => {
    const fit = fitToVolumes(atlas, { lv_edv: 160, rv_edv: 140, lv_esv: 120, rv_esv: 80 });
    expect(Math.abs(fit.volumes.ed.lv - 160)).toBeLessThan(0.1);
    expect(fit.atypical).toBe(true);
  });
});

describe('beatPositions', () => {
  it('gives exactly the model’s LV volume at every point of the beat (within 0.1 mL)', () => {
    const fit = fitToVolumes(atlas, { lv_edv: 111.7, rv_edv: 114.0, lv_esv: 45.7, rv_esv: 50.0 });
    for (const v of [111.7, 100, 80, 60, 45.7]) {
      const p = beatPositions(atlas, fit, v);
      expect(Math.abs(volumes(atlas, null, p).lv - v)).toBeLessThan(0.1);
    }
  });
});

describe('valveGeometry', () => {
  it('finds the four valves with centres on their caps and unit normals pointing out of the heart', () => {
    const fit = fitToVolumes(atlas, { lv_edv: 111.7, rv_edv: 114.0, lv_esv: 45.7, rv_esv: 50.0 });
    const P = beatPositions(atlas, fit, 111.7);
    const valves = valveGeometry(atlas, P);
    expect(Object.keys(valves).sort()).toEqual(['aortic', 'mitral', 'pulmonary', 'tricuspid']);
    // centroid of all heart nodes
    const c = [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) c[k] += P[i + k] / (P.length / 3);
    for (const [name, v] of Object.entries(valves)) {
      expect(Math.hypot(...v.normal), name).toBeCloseTo(1, 9);
      // normal points away from the heart's centre (valves sit on the base)
      const out = v.normal.reduce((s, n, k) => s + n * (v.center[k] - c[k]), 0);
      expect(out, name).toBeGreaterThan(0);
      expect(v.radius, name).toBeGreaterThan(5);
    }
    // the atlas cap areas at ED (mm) from the HDF5: mitral 34.9 mm, aortic 16.6 mm equivalent diameter
    expect(valves.mitral.radius * 2).toBeGreaterThan(valves.aortic.radius * 2);
  });
});

describe('planeContour', () => {
  const fit = () => fitToVolumes(atlas, { lv_edv: 111.7, rv_edv: 114.0, lv_esv: 45.7, rv_esv: 50.0 });
  const plane = P => {
    // a long-axis plane through the heart's centre (any unit normal works here)
    const c = [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) c[k] += P[i + k] / (P.length / 3);
    return { normal: [Math.SQRT1_2, Math.SQRT1_2, 0], centre: c };
  };
  const extent = (seg, n) => {
    let max = 0;
    for (let i = 0; i < n; i += 3) for (let j = i + 3; j < n; j += 3) max = Math.max(max, Math.hypot(seg[i] - seg[j], seg[i + 1] - seg[j + 1], seg[i + 2] - seg[j + 2]));
    return max;
  };

  it('returns segments lying on the plane', () => {
    const P = beatPositions(atlas, fit(), 111.7);
    const { normal, centre } = plane(P);
    const out = new Float32Array(20000);
    const n = planeContour(P, atlas.groups.lv, normal, centre, out);
    expect(n).toBeGreaterThan(30);
    expect(n % 6).toBe(0);
    for (let i = 0; i < n; i += 3) expect(Math.abs(out[i] * normal[0] + out[i + 1] * normal[1] + out[i + 2] * normal[2])).toBeLessThan(1e-3);
  });

  it('outlines a larger left ventricle when full than when emptied', () => {
    const f = fit();
    const full = beatPositions(atlas, f, 111.7);
    const empty = beatPositions(atlas, f, 45.7);
    const { normal, centre } = plane(full);
    const a = new Float32Array(20000);
    const b = new Float32Array(20000);
    const na = planeContour(full, atlas.groups.lv, normal, centre, a);
    const nb = planeContour(empty, atlas.groups.lv, normal, centre, b);
    expect(extent(a, na)).toBeGreaterThan(extent(b, nb));
  });
});
