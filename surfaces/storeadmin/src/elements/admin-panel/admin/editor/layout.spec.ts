import { describe, expect, it } from 'vitest';
import { layoutOf, type Block } from '@shared/forms/models/form.models';
import { button, columns, heading, image, progress } from '@shared/forms/templates/blocks';
import { hasColumnElements, sideLayoutOf, sideSettings, withSideLayout } from './layout';

const kinds = (blocks: readonly Block[]) => blocks.map((b) => (b.kind === 'column' ? `column:${b.role}` : b.kind));

describe('the Layout setting', () => {
  const pic = image('');
  const title = heading('Hello', '#111827', 24);
  const go = button('Go', '#111827');
  const dots = progress();

  it('puts the image on one side and the rest on the other, the progress below', () => {
    const stacked = [title, pic, go, dots];
    expect(sideLayoutOf(stacked)).toBe('stacked');
    const left = withSideLayout(stacked, 'media-left');
    expect(kinds(left)).toEqual(['column:start', 'image', 'column:next', 'heading', 'button', 'column:end', 'progress']);
    expect(sideLayoutOf(left)).toBe('media-left');
    expect(sideSettings(left)).toMatchObject({ valign: 'middle', mobile: 'stack' });
    const right = withSideLayout(stacked, 'media-right');
    expect(kinds(right)).toEqual(['column:start', 'heading', 'button', 'column:next', 'image', 'column:end', 'progress']);
    expect(sideLayoutOf(right)).toBe('media-right');
  });

  it('swaps the sides, and the width goes with the image', () => {
    const [start, next, end] = columns({ split: 40, background: '#eeeeee' });
    const left = [start, pic, next, title, go, end];
    const right = withSideLayout(left, 'media-right');
    expect(layoutOf(right).columns).toMatchObject({ first: [title, go], second: [pic] });
    expect(sideSettings(right)).toMatchObject({ split: 60, background: '#eeeeee' });
    expect(withSideLayout(right, 'media-left')).toEqual(left);
  });

  it('stacks again without losing anything, and needs an image or wheel to go side by side', () => {
    const [start, next, end] = columns();
    expect(withSideLayout([title, start, pic, next, go, end], 'stacked')).toEqual([title, pic, go]);
    expect(withSideLayout([title, go], 'media-left')).toEqual([title, go]);
  });

  it('adds an empty image on the chosen side when there is none', () => {
    const empty = image('');
    const right = withSideLayout([title, go, dots], 'media-right', () => empty);
    expect(kinds(right)).toEqual(['column:start', 'heading', 'button', 'column:next', 'image', 'column:end', 'progress']);
    expect(right).toContain(empty);
    expect(withSideLayout(right, 'stacked')).toEqual([title, go, empty, dots]);
  });

  it('leaves Two columns components alone: they are not a Layout, and keep the step stacked', () => {
    const [start, next, end] = columns({ element: true });
    const step = [title, start, pic, next, go, end];
    expect(sideLayoutOf(step)).toBe('stacked');
    expect(sideSettings(step)).toBeNull();
    expect(hasColumnElements(step)).toBe(true);
    expect(withSideLayout(step, 'media-left')).toEqual(step);
    expect(withSideLayout(step, 'stacked')).toEqual(step);
  });
});
