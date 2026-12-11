/**
 * The Layout setting of a page (or step) in the Styles tab: everything stacked, or the image (or wheel) on one side
 * and the rest beside it. In the design this is still two columns (`kind: 'column'` markers without `element`); the
 * editor does not show them as a component. Two columns components (`element: true`) are not a Layout: they are
 * left alone here, and a step that has them stays stacked.
 */

import { pairs, type Pair } from '@shared/forms/columns';
import type { Block, ColumnBlock } from '@shared/forms/models/form.models';
import { columns } from '@shared/forms/templates/blocks';

export type SideLayout = 'stacked' | 'media-left' | 'media-right';

/** What goes on its own side: an image or the wheel. */
export const isMedia = (b: Block): boolean => b.kind === 'image' || b.kind === 'wheel';

/** The step's Layout pair (the first pair without `element`), if it has one. */
const layoutPair = (blocks: readonly Block[]): Pair | null => pairs(blocks).find((p) => !p.element) ?? null;

/** Whether the step has Two columns components, which a side-by-side Layout cannot hold. */
export const hasColumnElements = (blocks: readonly Block[]): boolean => pairs(blocks).some((p) => p.element);

/** The layout of one step's blocks. Columns without an image or wheel on the right count as "left". */
export function sideLayoutOf(blocks: readonly Block[]): SideLayout {
  const p = layoutPair(blocks);
  if (!p) return 'stacked';
  const first = blocks.slice(p.start + 1, p.next);
  const second = blocks.slice(p.next + 1, p.end);
  return second.some(isMedia) && !first.some(isMedia) ? 'media-right' : 'media-left';
}

/** The settings of the step's Layout columns (on the start marker), if it has them. */
export function sideSettings(blocks: readonly Block[]): ColumnBlock | null {
  const p = layoutPair(blocks);
  return p ? (blocks[p.start] as ColumnBlock) : null;
}

/**
 * One step's blocks in another layout. Stacked: the Layout markers go and every block stays in its order. Side by
 * side from stacked: the images (or wheel) on one side, the rest on the other, a progress indicator full width below.
 * Swapping sides keeps the settings; the width given is the image side's, so it moves with it.
 * With no image or wheel, `newImage` makes one (an empty image the merchant then fills); without it, or when the
 * step has Two columns components, the blocks come back unchanged.
 */
export function withSideLayout(blocks: readonly Block[], layout: SideLayout, newImage?: () => Block): Block[] {
  const now = sideLayoutOf(blocks);
  if (layout === now) return [...blocks];
  const p = layoutPair(blocks);
  if (layout === 'stacked') return p ? blocks.filter((_, i) => i !== p.start && i !== p.next && i !== p.end) : [...blocks];
  if (p) {
    const startMarker = blocks[p.start] as ColumnBlock;
    const start: ColumnBlock = { ...startMarker, split: 100 - (startMarker.split ?? 50) };
    const before = blocks.slice(0, p.start);
    const first = blocks.slice(p.start + 1, p.next);
    const second = blocks.slice(p.next + 1, p.end);
    const after = blocks.slice(p.end + 1);
    return [...before, start, ...second, blocks[p.next], ...first, blocks[p.end], ...after];
  }
  if (hasColumnElements(blocks)) return [...blocks];
  const found = blocks.filter(isMedia);
  const media = found.length ? found : newImage ? [newImage()] : [];
  if (!media.length) return [...blocks];
  const rest = blocks.filter((b) => !isMedia(b) && b.kind !== 'progress');
  const below = blocks.filter((b) => b.kind === 'progress');
  const [start, next, end] = columns({ valign: 'middle', mobile: 'stack' });
  return layout === 'media-left' ? [start, ...media, next, ...rest, end, ...below] : [start, ...rest, next, ...media, end, ...below];
}
