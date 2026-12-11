/**
 * Whole pairs of columns in a page's flat block list (see `ColumnBlock`): find them, and remove, copy or move one
 * with everything in it. Pure, so the editor and the tests share them; the result is checked with `columnsProblem`
 * by the caller where the order may break a rule.
 */

import { COLUMNS, MAX_BLOCKS, UNIQUE_KINDS, type Block, type ColumnBlock } from './models/form.models';

/** One pair: the indexes of its three markers in the list. */
export interface Pair {
  id: string;
  start: number;
  next: number;
  end: number;
  element: boolean;
}

/** Every complete pair, in order. Broken markers (which `columnsProblem` refuses) are skipped. */
export function pairs(blocks: readonly Block[]): Pair[] {
  const out: Pair[] = [];
  let open: { start: number; next: number } | null = null;
  blocks.forEach((b, i) => {
    if (b.kind !== 'column') return;
    if (b.role === 'start') open = { start: i, next: -1 };
    else if (b.role === 'next' && open) open.next = i;
    else if (b.role === 'end' && open && open.next >= 0) {
      const start = blocks[open.start] as ColumnBlock;
      out.push({ id: start.id, start: open.start, next: open.next, end: i, element: !!start.element });
      open = null;
    }
  });
  return out;
}

export const pairOf = (blocks: readonly Block[], startId: string): Pair | null => pairs(blocks).find((p) => p.id === startId) ?? null;

/** The pair whose markers or columns hold `index`. */
export const pairAt = (blocks: readonly Block[], index: number): Pair | null =>
  pairs(blocks).find((p) => index >= p.start && index <= p.end) ?? null;

/**
 * Where something inserted at `index` (before the block now there) lands outside every pair: a pair cannot go into
 * another one, so an index inside a pair moves to just after it.
 */
export function outsidePairs(blocks: readonly Block[], index: number): number {
  const inside = pairs(blocks).find((p) => index > p.start && index <= p.end);
  return inside ? inside.end + 1 : index;
}

/** Where a component dropped into a column goes: the end of that column. */
export function columnEnd(blocks: readonly Block[], startId: string, side: 'first' | 'second'): number {
  const p = pairOf(blocks, startId);
  if (!p) return -1;
  return side === 'first' ? p.next : p.end;
}

/** The list without the pair and everything in it. */
export function removePair(blocks: readonly Block[], startId: string): Block[] {
  const p = pairOf(blocks, startId);
  return p ? [...blocks.slice(0, p.start), ...blocks.slice(p.end + 1)] : [...blocks];
}

/** Why a pair cannot be copied, or '' when it can. */
export function copyPairBlocked(blocks: readonly Block[], startId: string): string {
  const p = pairOf(blocks, startId);
  if (!p) return 'Not found.';
  const inside = blocks.slice(p.start + 1, p.end).filter((b) => b.kind !== 'column');
  if (inside.some((b) => UNIQUE_KINDS.includes(b.kind))) return 'It has a form field, consent, coupon or reward, which a page has only once.';
  if (blocks.length + (p.end - p.start + 1) > MAX_BLOCKS) return `A page has at most ${MAX_BLOCKS} components.`;
  const step = stepRange(blocks, p.start);
  const elements = pairs(blocks.slice(step.from, step.to)).filter((x) => x.element).length;
  if (p.element && elements >= COLUMNS.maxPerStep) return `A step has at most ${COLUMNS.maxPerStep} Two columns.`;
  return '';
}

/** The list with a copy of the pair (new ids for every block) right after it, or null when it cannot be copied. */
export function copyPair(blocks: readonly Block[], startId: string, newId: () => string): Block[] | null {
  const p = pairOf(blocks, startId);
  if (!p || copyPairBlocked(blocks, startId)) return null;
  const copy = blocks.slice(p.start, p.end + 1).map((b) => ({ ...structuredClone(b), id: newId() }));
  return [...blocks.slice(0, p.end + 1), ...copy, ...blocks.slice(p.end + 1)];
}

/**
 * The list with the pair moved one place up (-1) or down (1) inside its step: over one full-width block, or over a
 * whole neighbouring pair. Null at the edge of the step.
 */
export function movePair(blocks: readonly Block[], startId: string, delta: -1 | 1): Block[] | null {
  const p = pairOf(blocks, startId);
  if (!p) return null;
  const at = delta < 0 ? p.start - 1 : p.end + 1;
  const neighbour = blocks[at];
  if (!neighbour || neighbour.kind === 'step') return null;
  const other = neighbour.kind === 'column' ? pairAt(blocks, at) : null;
  if (neighbour.kind === 'column' && !other) return null;
  const [from, to] = other ? [Math.min(p.start, other.start), Math.max(p.end, other.end)] : delta < 0 ? [at, p.end] : [p.start, at];
  const own = blocks.slice(p.start, p.end + 1);
  const moved = other ? blocks.slice(other.start, other.end + 1) : [neighbour];
  const middle = delta < 0 ? [...own, ...moved] : [...moved, ...own];
  return [...blocks.slice(0, from), ...middle, ...blocks.slice(to + 1)];
}

/** The list with the pair (all of it) moved to `index` (counted in the list as it is now); outside other pairs. */
export function movePairTo(blocks: readonly Block[], startId: string, index: number): Block[] | null {
  const p = pairOf(blocks, startId);
  if (!p || (index > p.start && index <= p.end + 1)) return null;
  const own = blocks.slice(p.start, p.end + 1);
  const rest = [...blocks.slice(0, p.start), ...blocks.slice(p.end + 1)];
  const at = outsidePairs(rest, index > p.end ? index - own.length : index);
  return [...rest.slice(0, at), ...own, ...rest.slice(at)];
}

/** The indexes of the step that holds `index`: from its first block to just after its last (step breaks excluded). */
function stepRange(blocks: readonly Block[], index: number): { from: number; to: number } {
  let from = index;
  while (from > 0 && blocks[from - 1].kind !== 'step') from--;
  let to = index;
  while (to < blocks.length && blocks[to].kind !== 'step') to++;
  return { from, to };
}
