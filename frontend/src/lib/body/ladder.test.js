import { describe, it, expect } from 'vitest';
import CONDITIONS, { VIEWS } from './conditions';
import { LEVELS, VIEW_LEVEL, stepLevel, ladderFor } from './ladder';

const ids = LEVELS.map(l => l.id);

describe('scale ladder', () => {
  it('gives every view a level', () => {
    for (const v of Object.keys(VIEWS)) expect(ids, v).toContain(VIEW_LEVEL[v]);
  });

  it('puts every tour step at a known level', () => {
    for (const c of CONDITIONS) for (const s of c.tour) expect(ids, `${c.id}: ${s.title}`).toContain(stepLevel(s));
  });

  it('lets a step override the level of its view', () => {
    expect(stepLevel({ view: 'artery' })).toBe('tissue');
    expect(stepLevel({ view: 'artery', level: 'system' })).toBe('system');
  });

  it('link keys are real levels', () => {
    for (const c of CONDITIONS) for (const k of Object.keys(c.links || {})) expect(ids, c.id).toContain(k);
  });

  it('the hypertension tour visits every level, body to gene', () => {
    const h = CONDITIONS.find(c => c.id === 'hypertension');
    for (const l of ladderFor(h)) expect(l.steps.length, l.id).toBeGreaterThan(0);
  });

  it('ladderFor returns the levels in order with step indices', () => {
    const h = CONDITIONS.find(c => c.id === 'hypertension');
    const lad = ladderFor(h);
    expect(lad.map(l => l.id)).toEqual(ids);
    expect(lad.find(l => l.id === 'gene').steps).toEqual([8]);
  });
});
