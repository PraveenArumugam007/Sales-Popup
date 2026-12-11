import { describe, expect, it } from 'vitest';
import { columnsProblem, layoutOf, segmentsOf, type Block } from './models/form.models';
import { columns, createBlock } from './templates/blocks';
import { MAX_STEP_PAGES, addStepPage, duplicateStepPage, moveStepPage, removeStepPage, renameStep, stepPages } from './steps';

const named = (id: string, kind: 'text' | 'step' = 'text', name?: string): Block =>
  ({ ...createBlock(kind), id, ...(name ? { name } : {}) }) as Block;
const ids = (blocks: Block[]) => blocks.map((b) => b.id);

describe('step pages', () => {
  // Step 1: a, b | Step 2 ("Offer"): c | subscribe page: d
  const page = [named('a'), named('b'), named('s1', 'step'), named('c'), named('s2', 'step', 'Offer'), named('d')];

  it('are the parts before each step break, then the subscribe page', () => {
    expect(stepPages({ subscribe: page }).map((p) => [p.name, p.breakId, p.start, p.end])).toEqual([
      ['Step 1', 's1', 0, 2],
      ['Offer', 's2', 3, 4],
      ['Subscribe page', null, 5, 6],
    ]);
    expect(stepPages({ subscribe: [named('d')], subscribeName: 'Sign up' }).map((p) => p.name)).toEqual(['Sign up']);
  });

  it('a new one goes before the subscribe page, with a heading and a Continue button; up to three', () => {
    const next = addStepPage(page, 'Quiz')!;
    const pages = stepPages({ subscribe: next });
    expect(pages.map((p) => p.name)).toEqual(['Step 1', 'Offer', 'Quiz', 'Subscribe page']);
    expect(next.slice(pages[2].start, pages[2].end)).toMatchObject([
      { kind: 'heading', text: 'Quiz' },
      { kind: 'button', label: 'Continue', action: 'next' },
    ]);
    expect(ids(next.slice(pages[3].start))).toEqual(['d']);
    expect(pages).toHaveLength(MAX_STEP_PAGES + 1);
    expect(addStepPage(next, 'One too many')).toBeNull();
  });

  it('can be renamed, deleted with their components, and moved; the subscribe page stays last', () => {
    expect(stepPages({ subscribe: renameStep(page, 's1', '  Hello ') })[0].name).toBe('Hello');
    expect(stepPages({ subscribe: renameStep(page, 's2', '') })[1].name).toBe('Step 2');
    expect(ids(removeStepPage(page, 's1'))).toEqual(['c', 's2', 'd']);
    expect(ids(moveStepPage(page, 0, 1))).toEqual(['c', 's2', 'a', 'b', 's1', 'd']);
    expect(ids(moveStepPage(page, 1, 2))).toEqual(ids(page));
  });
});

describe('duplicating a step', () => {
  const page = [named('a'), named('s1', 'step', 'Offer'), named('d')];
  it('copies it after itself with new ids and " copy" in its name', () => {
    const copy = duplicateStepPage(page, 's1')!;
    expect(stepPages({ subscribe: copy }).map((p) => p.name)).toEqual(['Offer', 'Offer copy', 'Subscribe page']);
    expect(copy).toHaveLength(5);
    expect(new Set(ids(copy)).size).toBe(5);
    expect(copy[2]).toMatchObject({ kind: 'text', text: (page[0] as { text: string }).text });
  });
  it('not the subscribe page, nor past the most steps', () => {
    expect(duplicateStepPage(page, 'nope')).toBeNull();
    let full: Block[] = page;
    while (stepPages({ subscribe: full }).length <= MAX_STEP_PAGES) full = duplicateStepPage(full, 's1')!;
    expect(duplicateStepPage(full, 's1')).toBeNull();
  });
});

describe('two columns', () => {
  const [start, next, end] = columns({ split: 40 });
  it('splits a step into what comes before, the two columns and what comes after', () => {
    const layout = layoutOf([named('a'), start, named('b'), next, named('c'), named('d'), end, named('e')]);
    expect(ids(layout.before)).toEqual(['a']);
    expect(layout.columns!.start.split).toBe(40);
    expect(ids(layout.columns!.first)).toEqual(['b']);
    expect(ids(layout.columns!.second)).toEqual(['c', 'd']);
    expect(ids(layout.after)).toEqual(['e']);
    expect(layoutOf([named('a')]).columns).toBeNull();
  });
  it('needs its markers in order, one side-by-side Layout per step, on the popup page only', () => {
    expect(columnsProblem([start, named('b'), next, end, named('s', 'step'), start, next, end], true)).toBeNull();
    expect(columnsProblem([next, start, end], true)).toMatch(/in this order/);
    expect(columnsProblem([start, next], true)).toMatch(/in this order/);
    expect(columnsProblem([start, next, end, start, next, end], true)).toMatch(/one side-by-side Layout/);
    expect(columnsProblem([start, next, end], false)).toMatch(/only on the popup page/);
  });
});

describe('Two columns components', () => {
  const element = () => columns({ element: true, split: 50, gap: 16 });
  const progress = { ...createBlock('progress'), id: 'p' } as Block;

  it('split a step into full-width parts and columns, in order', () => {
    const [s1, n1, e1] = element();
    const [s2, n2, e2] = element();
    const segments = segmentsOf([named('a'), s1, named('b'), n1, named('c'), e1, s2, n2, named('d'), e2, named('e')]);
    expect(segments.map((s) => s.kind)).toEqual(['full', 'cols', 'cols', 'full']);
    expect(segments[1]).toMatchObject({ start: { id: s1.id }, first: [{ id: 'b' }], second: [{ id: 'c' }] });
    expect(segments[2]).toMatchObject({ start: { id: s2.id }, first: [], second: [{ id: 'd' }] });
    expect(segmentsOf([named('a')]).map((s) => s.kind)).toEqual(['full']);
  });

  it('up to three per step, on every page, never nested, never with a Layout, no wheel or progress inside', () => {
    const three = [...element(), ...element(), ...element()];
    expect(columnsProblem(three, true)).toBeNull();
    expect(columnsProblem(three, false)).toBeNull();
    expect(columnsProblem([...three, ...element()], true)).toMatch(/at most 3/);
    // A fourth in another step is fine.
    expect(columnsProblem([...three, named('s', 'step'), ...element()], true)).toBeNull();
    const [s, n, e] = element();
    const [is, in_, ie] = element();
    expect(columnsProblem([s, is, in_, ie, n, e], true)).toMatch(/inside other columns/);
    expect(columnsProblem([...columns(), ...element()], true)).toMatch(/side-by-side Layout/);
    expect(columnsProblem([s, progress, n, e], true)).toMatch(/step progress cannot go inside/);
    expect(columnsProblem([progress, s, n, e], true)).toBeNull();
  });
});
