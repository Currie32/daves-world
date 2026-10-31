// The browser wrapper around the WebAssembly simulator, run against the real
// engine.wasm build.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine';

const WASM = fileURLToPath(new URL('../../../public/engine/engine.wasm', import.meta.url));
let engine;

beforeAll(async () => {
  engine = await loadEngine(readFileSync(WASM));
});

describe('engine wrapper', () => {
  it('exposes control and field metadata', () => {
    const { controls, sampleFields, beatFields } = engine.metadata;
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.map(c => c.key)).toContain('systemic_resistance');
    expect(sampleFields[0]).toBe('t');
    expect(beatFields).toContain('cardiac_output_l_min');
  });

  it('advances and returns samples as named objects', () => {
    engine.reset();
    const samples = engine.advance(0.1);
    expect(samples).toHaveLength(50);
    expect(samples.at(-1).t).toBeCloseTo(0.1, 9);
    expect(samples[0]).toHaveProperty('p_ao');
    expect(engine.time()).toBeCloseTo(0.1, 12);
  });

  it('sets controls by key and reports range errors', () => {
    engine.reset();
    expect(engine.setControl('systemic_resistance', 1.4)).toBe(true);
    expect(engine.controlValue('systemic_resistance')).toBe(1.4);
    expect(() => engine.setControl('systemic_resistance', 50)).toThrow(/range/);
    expect(() => engine.setControl('no_such_control', 1)).toThrow(/unknown/);
  });

  it('reports the last complete beat', () => {
    engine.reset();
    expect(engine.lastBeat()).toBeNull();
    engine.advance(1);
    const beat = engine.lastBeat();
    expect(beat.systolic_mmhg).toBeGreaterThan(100);
    expect(beat.systolic_mmhg).toBeLessThan(130);
    expect(beat.heart_rate_bpm).toBeCloseTo(60, 6); // engine runs the model at a resting 60/min
  });

  it('survives a long fast-forward (memory growth keeps views valid)', () => {
    engine.reset();
    const samples = engine.advance(30);
    expect(samples).toHaveLength(15000);
    expect(samples.at(-1).t).toBeCloseTo(30, 6);
  });

  it('treats sub-resolution steps as no-ops, not failures', () => {
    engine.reset();
    engine.advance(75);
    for (let i = 0; i < 100; i++) expect(engine.advance(1e-14)).toEqual([]);
  });
});
