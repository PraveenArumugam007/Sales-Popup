import { describe, expect, it } from 'vitest';
import { columnEnd, copyPair, copyPairBlocked, movePair, movePairTo, outsidePairs, pairs, removePair } from './columns';
import { MAX_BLOCKS, type Block, type ColumnBlock } from './models/form.models';
import { createBlock } from './templates/blocks';

const text = (id: string): Block => ({ ...createBlock('text'), id }) as Block;
const step = (id: string): Block => ({ ...createBlock('step'), id }) as Block;
/** A Two columns component `x`: markers x, x2, x3. */
const pair = (x: string, first: Block[] = [], second: Block[] = []): Block[] => [
  { id: x, kind: 'column', role: 'start', element: true, split: 50 } as ColumnBlock,
  ...first,
  { id: `${x}2`, kind: 'column', role: 'next' } as ColumnBlock,
  ...second,
  { id: `${x}3`, kind: 'column', role: 'end' } as ColumnBlock,
];
const ids = (blocks: readonly Block[] | null) => blocks?.map((b) => b.id) ?? null;

describe('Two columns pairs', () => {
  const page = [text('a'), ...pair('p', [text('b')], [text('c')]), text('d')];

  it('are found with their markers', () => {
    expect(pairs(page)).toEqual([{ id: 'p', start: 1, next: 3, end: 5, element: true }]);
    expect(pairs([text('a')])).toEqual([]);
  });

  it('take a dropped component at the end of the column', () => {
    expect(columnEnd(page, 'p', 'first')).toBe(3);
    expect(columnEnd(page, 'p', 'second')).toBe(5);
    expect(columnEnd(page, 'nope', 'first')).toBe(-1);
  });

  it('keep other columns out: an index inside a pair moves after it', () => {
    expect(outsidePairs(page, 1)).toBe(1);
    expect(outsidePairs(page, 2)).toBe(6);
    expect(outsidePairs(page, 5)).toBe(6);
    expect(outsidePairs(page, 6)).toBe(6);
  });

  it('are removed with what is in them', () => {
    expect(ids(removePair(page, 'p'))).toEqual(['a', 'd']);
  });

  it('are copied right after themselves with new ids', () => {
    let n = 0;
    const copy = copyPair(page, 'p', () => `n${++n}`);
    expect(ids(copy)).toEqual(['a', 'p', 'b', 'p2', 'c', 'p3', 'n1', 'n2', 'n3', 'n4', 'n5', 'd']);
    expect(copy![6]).toMatchObject({ kind: 'column', role: 'start', element: true });
  });

  it('are not copied with a field inside, past the most components, or past three in a step', () => {
    const withField = [...pair('p', [{ ...createBlock('input'), id: 'f' } as Block])];
    expect(copyPairBlocked(withField, 'p')).toMatch(/only once/);
    expect(copyPair(withField, 'p', () => 'x')).toBeNull();
    const full = [...pair('p'), ...Array.from({ length: MAX_BLOCKS - 4 }, (_, i) => text(`t${i}`))];
    expect(copyPairBlocked(full, 'p')).toMatch(/at most/);
    const three = [...pair('p'), ...pair('q'), ...pair('r')];
    expect(copyPairBlocked(three, 'p')).toMatch(/at most 3/);
    expect(copyPairBlocked([...three, step('s'), ...pair('z')], 'z')).toBe('');
  });

  it('move whole, over one block or a whole pair, never out of their step', () => {
    expect(ids(movePair(page, 'p', -1))).toEqual(['p', 'b', 'p2', 'c', 'p3', 'a', 'd']);
    expect(ids(movePair(page, 'p', 1))).toEqual(['a', 'd', 'p', 'b', 'p2', 'c', 'p3']);
    const two = [...pair('p', [text('b')]), ...pair('q')];
    expect(ids(movePair(two, 'p', 1))).toEqual(['q', 'q2', 'q3', 'p', 'b', 'p2', 'p3']);
    expect(movePair(two, 'p', -1)).toBeNull();
    expect(movePair([step('s'), ...pair('p')], 'p', -1)).toBeNull();
  });

  it('move to an index, landing outside other pairs', () => {
    expect(ids(movePairTo(page, 'p', 0))).toEqual(['p', 'b', 'p2', 'c', 'p3', 'a', 'd']);
    expect(ids(movePairTo(page, 'p', 7))).toEqual(['a', 'd', 'p', 'b', 'p2', 'c', 'p3']);
    expect(movePairTo(page, 'p', 3)).toBeNull();
    const two = [...pair('p'), ...pair('q', [text('b')])];
    // Dropped inside q: after q.
    expect(ids(movePairTo(two, 'p', 4))).toEqual(['q', 'b', 'q2', 'q3', 'p', 'p2', 'p3']);
  });
});
