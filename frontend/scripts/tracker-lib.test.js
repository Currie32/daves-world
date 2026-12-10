import { describe, it, expect } from 'vitest';
import { parseGitLog, staleMerges, buildDocs, firstHeading, missingPlans, unitText, badSteps, badParents, badQuestions, stepItem, dayText } from './tracker-lib.mjs';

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

describe('tracker:step', () => {
  const base = () => ({
    pipeline: [{ id: 'planned', label: 'Planned' }, { id: 'building', label: 'Building' }, { id: 'review', label: 'Reviewed by Claude' }],
    now: [{ id: 'a', title: 'A', plan: 'plans/a.md', summary: 'sa', step: 'building', activity: 'x', updated: '1 Dec 2026' }],
    queue: [{ id: 'b', area: 'x', title: 'B', summary: 'sb', plan: 'plans/b.md' }, { id: 'p', title: 'P', summary: 'sp' }, { id: 'c', parent: 'p', title: 'C', summary: 'sc' }],
    done: [{ when: '1 Dec', title: 'Old', d: 'old' }],
  });
  const day = new Date(2026, 11, 9);
  it('dayText gives "9 Dec"', () => expect(dayText(day)).toBe('9 Dec'));
  it('building moves a queue item to now with its title, plan and summary, and removes the queue entry', () => {
    const { data } = stepItem(base(), 'b', 'building', undefined, day);
    expect(data.queue.map(q => q.id)).toEqual(['p', 'c']);
    expect(data.now[1]).toEqual({ id: 'b', title: 'B', plan: 'plans/b.md', summary: 'sb', step: 'building', activity: 'An explorer-step agent is building it in its own worktree.', updated: '9 Dec 2026' });
  });
  it('another step id moves an item already in now and keeps the rest', () => {
    const { data } = stepItem(base(), 'a', 'review', undefined, day);
    expect(data.now[0]).toMatchObject({ id: 'a', step: 'review', activity: 'x', updated: '9 Dec 2026', summary: 'sa' });
    expect(data.queue.length).toBe(3);
  });
  it('done moves it from now to the top of done with the line and the date', () => {
    const { data } = stepItem(base(), 'a', 'done', 'It works.', day);
    expect(data.now).toEqual([]);
    expect(data.done[0]).toEqual({ when: '9 Dec', title: 'A', d: 'It works.' });
    expect(data.done[1].title).toBe('Old');
  });
  it('does not change its input and refuses bad requests', () => {
    const b = base(); stepItem(b, 'a', 'done', 'x', day);
    expect(b).toEqual(base());
    expect(() => stepItem(base(), 'a', 'done', '', day)).toThrow(/needs a line/);
    expect(() => stepItem(base(), 'b', 'done', 'x', day)).toThrow(/not in "now"/);
    expect(() => stepItem(base(), 'zz', 'building', '', day)).toThrow(/neither/);
    expect(() => stepItem(base(), 'a', 'nonsense', '', day)).toThrow(/pipeline id/);
    expect(() => stepItem(base(), 'p', 'building', '', day)).toThrow(/child items/);
  });
  it('the result passes the structure checks', () => {
    const { data } = stepItem(base(), 'b', 'building', undefined, day);
    expect(badSteps(data.now, data.pipeline)).toEqual([]);
    expect(badParents(data.queue)).toEqual([]);
  });
});
