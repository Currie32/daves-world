import { describe, it, expect } from 'vitest';
import { parseGitLog, staleMerges, buildDocs, firstHeading, missingPlans, unitText, badSteps, badParents, badQuestions } from './tracker-lib.mjs';

const E = 'frontend/src/lib/explorer/', J = E + 'tracker.json', T = E + 'tracker/';
const log = [
  '\x01aaa\tp1 p2\n' + E + 'places/x.js\n\n',
  '\x01bbb\tp1\n' + E + 'places/y.js\n\n',
  '\x01ccc\tp1 p2\n' + J + '\n' + E + 'places/z.js\n\n',
  '\x01ddd\tp1 p2\n' + E + 'engine.js\n',
].join('');

describe('freshness rule', () => {
  it('parses merges and files', () => {
    const c = parseGitLog(log);
    expect(c.map(x => x.merge)).toEqual([true, false, true, true]);
    expect(c[2].files).toContain(J);
  });
  it('flags only merges newer than the last tracker.json change', () => {
    expect(staleMerges(parseGitLog(log), E, J, T)).toEqual(['aaa']);
  });
  it('passes when tracker.json changed last, and ignores the tracker page folder', () => {
    expect(staleMerges(parseGitLog('\x01a\tp q\n' + J + '\n' + E + 'a.js\n'), E, J, T)).toEqual([]);
    expect(staleMerges(parseGitLog('\x01a\tp q\n' + T + 'index.html\n'), E, J, T)).toEqual([]);
  });
});

describe('docs list', () => {
  const files = { 'ROADMAP.md': '# Roadmap\n', 'docs/A.md': '\n## Alpha doc\n', 'plans/PLAN-x.md': '# X plan\n' };
  it('puts listed entries first, with overrides, then the rest', () => {
    const { docs, problems } = buildDocs(files, [{ path: 'plans/PLAN-x.md', title: 'X', blurb: 'b' }]);
    expect(problems).toEqual([]);
    expect(docs.map(d => d.path)).toEqual(['plans/PLAN-x.md', 'ROADMAP.md', 'docs/A.md']);
    expect(docs[0]).toMatchObject({ title: 'X', blurb: 'b' });
    expect(docs[2].title).toBe('Alpha doc');
  });
  it('reports a plan with no entry and a listed file that is missing', () => {
    const { problems } = buildDocs(files, [{ path: 'docs/Gone.md' }]);
    expect(problems).toHaveLength(2);
  });
  it('helpers', () => {
    expect(firstHeading('text only', 'f.md')).toBe('f.md');
    expect(missingPlans([{ title: 'T', plan: 'plans/no.md' }, { title: 'U', plan: null }], files)).toHaveLength(1);
    expect(badSteps([{ title: 'A', step: 'x' }, { title: 'B', step: 'y' }], [{ id: 'y' }])).toHaveLength(1);
    expect(unitText(1e-6)).toBe('1 µm');
    expect(unitText(0.1)).toBe('10 cm');
  });
});

describe('step plans and parents', () => {
  const files = { 'plans/PLAN-big.md': '# Big\n', 'plans/PLAN-other.md': '# Other\n', 'plans/big/1a-x.md': '# Step 1a\n', 'plans/big/sub/2.md': '# Step 2\n', 'ROADMAP.md': '# R\n' };
  const listed = [{ path: 'plans/PLAN-big.md', title: 'Big' }, { path: 'plans/PLAN-other.md', title: 'Other' }];
  it('step plans need no docs entry and follow their big plan', () => {
    const { docs, problems } = buildDocs(files, listed);
    expect(problems).toEqual([]);
    expect(docs.map(d => d.path)).toEqual(['plans/PLAN-big.md', 'plans/big/1a-x.md', 'plans/big/sub/2.md', 'plans/PLAN-other.md', 'ROADMAP.md']);
    expect(docs[1].title).toBe('Step 1a');
  });
  it('a top-level plan without an entry still fails', () => {
    expect(buildDocs(files, [listed[0]]).problems).toHaveLength(1);
  });
  it('a linked step plan (any depth) must exist', () => {
    const items = [{ title: 'A', plan: 'plans/big/sub/2.md' }, { title: 'B', plan: 'plans/big/nope.md' }];
    expect(missingPlans(items, files)).toHaveLength(1);
  });
  it('parent must exist and be top-level', () => {
    const q = [{ id: 'p', title: 'P' }, { id: 'c', title: 'C', parent: 'p' }, { id: 'x', title: 'X', parent: 'gone' }, { id: 'g', title: 'G', parent: 'c' }];
    const out = badParents(q);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(/gone/);
    expect(out[1]).toMatch(/one level/);
    expect(badParents(q.slice(0, 2))).toEqual([]);
  });
});

describe('questions for the owner', () => {
  const files = { 'plans/PLAN-x.md': '# X\n' };
  const queue = [{ id: 'a', title: 'A' }];
  it('accepts valid questions, and none at all', () => {
    expect(badQuestions([{ id: 'q1', question: 'Q?', plan: 'plans/PLAN-x.md', item: 'a' }], files, queue)).toEqual([]);
    expect(badQuestions([], files, queue)).toEqual([]);
    expect(badQuestions(undefined, files, queue)).toEqual([]);
  });
  it('flags a duplicate id', () => {
    const out = badQuestions([{ id: 'q1', question: 'A?' }, { id: 'q1', question: 'B?' }], files, queue);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/twice/);
  });
  it('flags a broken plan link', () => {
    const out = badQuestions([{ id: 'q1', question: 'A?', plan: 'plans/no.md' }], files, queue);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/does not exist/);
  });
  it('flags an unknown queue item', () => {
    const out = badQuestions([{ id: 'q1', question: 'A?', item: 'zzz' }], files, queue);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/not a queue id/);
  });
});
