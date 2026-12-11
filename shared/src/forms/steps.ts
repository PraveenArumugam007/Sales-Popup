/**
 * The pages of a form in steps, as the editor shows them ("Components & Form Fields - Forms.pdf"): the step pages
 * first, then the subscribe page, then the thank-you page. In the design the subscribe page is one list of
 * components, split by step breaks: every step page ends with its break, which carries the step's name. The last
 * part, after the last break, is the subscribe page itself.
 */

import { MAX_STEPS, type Block, type FormDesign, type StepBlock } from './models/form.models';
import { button, heading, newId } from './templates/blocks';

/** At most this many step pages before the subscribe page. */
export const MAX_STEP_PAGES = MAX_STEPS - 1;
export const STEP_NAME_MAX = 30;
export const SUBSCRIBE_NAME = 'Subscribe page';

export interface StepPage {
  /** Its place among the steps (the subscribe page is the last). */
  index: number;
  name: string;
  /** The step break that ends it; null for the subscribe page. */
  breakId: string | null;
  /** Where its components are in the subscribe list (end not included). */
  start: number;
  end: number;
}

export const stepName = (brk: Pick<StepBlock, 'name'>, index: number): string => brk.name?.trim() || `Step ${index + 1}`;

/** The step pages and the subscribe page, in order. */
export function stepPages(design: Pick<FormDesign, 'subscribe' | 'subscribeName'>): StepPage[] {
  const pages: StepPage[] = [];
  let start = 0;
  design.subscribe.forEach((b, i) => {
    if (b.kind !== 'step') return;
    pages.push({ index: pages.length, name: stepName(b, pages.length), breakId: b.id, start, end: i });
    start = i + 1;
  });
  pages.push({ index: pages.length, name: design.subscribeName?.trim() || SUBSCRIBE_NAME, breakId: null, start, end: design.subscribe.length });
  return pages;
}

const pagesOf = (blocks: readonly Block[]) => stepPages({ subscribe: blocks as Block[] });

/** The components of each page with the break that ends it, so pages can be moved whole. */
function split(blocks: readonly Block[]): Block[][] {
  return pagesOf(blocks).map((p) => blocks.slice(p.start, p.breakId ? p.end + 1 : p.end));
}

/**
 * A new step page, just before the subscribe page: a heading and a button to the next step, to start from.
 * Returns null when there is no room for another step.
 */
export function addStepPage(blocks: readonly Block[], name: string): Block[] | null {
  const parts = split(blocks);
  if (parts.length > MAX_STEP_PAGES) return null;
  const clean = name.trim().slice(0, STEP_NAME_MAX);
  const brk: StepBlock = clean ? { id: newId(), kind: 'step', name: clean } : { id: newId(), kind: 'step' };
  const page: Block[] = [heading(clean || 'Heading', '#111827', 24), button('Continue', '#111827', 'next'), brk];
  return [...parts.slice(0, -1).flat(), ...page, ...parts[parts.length - 1]];
}

/** A copy of a step page, with new ids, right after it. Returns null when there is no room for another step. */
export function duplicateStepPage(blocks: readonly Block[], breakId: string): Block[] | null {
  const parts = split(blocks);
  if (parts.length > MAX_STEP_PAGES) return null;
  const at = parts.findIndex((part) => part[part.length - 1]?.id === breakId);
  if (at < 0 || at === parts.length - 1) return null;
  const copy = parts[at].map((b): Block => {
    if (b.kind !== 'step') return { ...b, id: newId() };
    const name = `${stepName(b, at)} copy`.slice(0, STEP_NAME_MAX);
    return { ...b, id: newId(), name };
  });
  parts.splice(at + 1, 0, copy);
  return parts.flat();
}

/** Removes a step page and everything on it. */
export function removeStepPage(blocks: readonly Block[], breakId: string): Block[] {
  return split(blocks)
    .filter((part) => part[part.length - 1]?.id !== breakId)
    .flat();
}

/** Renames a step page. An empty name brings back "Step n". */
export function renameStep(blocks: readonly Block[], breakId: string, name: string): Block[] {
  const clean = name.trim().slice(0, STEP_NAME_MAX);
  return blocks.map((b) => {
    if (b.id !== breakId || b.kind !== 'step') return b;
    const { name: _old, ...rest } = b;
    return clean ? { ...rest, name: clean } : rest;
  });
}

/** Moves a step page to another place among the step pages; the subscribe page stays last. */
export function moveStepPage(blocks: readonly Block[], from: number, to: number): Block[] {
  const parts = split(blocks);
  const steps = parts.length - 1;
  if (from === to || from < 0 || to < 0 || from >= steps || to >= steps) return [...blocks];
  const [part] = parts.splice(from, 1);
  parts.splice(to, 0, part);
  return parts.flat();
}
