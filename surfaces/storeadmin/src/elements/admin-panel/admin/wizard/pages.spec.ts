import { describe, expect, it } from 'vitest';
import { ALL_PAGES, allPagesOn, lastShown, shownPages, toggleExcluded, toggleShown } from './pages';

const OTHERS = ['home', 'product-list', 'product-details', 'about', 'contact'];

describe('pages to show and exclude', () => {
  it('turns "All pages" off when a page is excluded, and shows every other page', () => {
    const r = toggleExcluded(ALL_PAGES, 'cart');
    expect(r).toEqual({ pagesShow: OTHERS, pagesHide: ['cart'] });
    expect(allPagesOn(r)).toBe(false);
    expect(toggleExcluded(r, 'cart')).toEqual(ALL_PAGES);
  });

  it('keeps a page out of both lists at once', () => {
    const r = toggleExcluded({ pagesShow: ['home', 'cart'], pagesHide: [] }, 'cart');
    expect(r).toEqual({ pagesShow: ['home'], pagesHide: ['cart'] });
    expect(toggleShown(r, 'cart')).toEqual({ pagesShow: ['home', 'cart'], pagesHide: [] });
    // A chosen list stays as it was when the exclusion is undone.
    expect(toggleExcluded(r, 'cart')).toEqual({ pagesShow: ['home'], pagesHide: [] });
  });

  it('goes back to "All pages" when every page is shown or the last one is unticked', () => {
    expect(toggleShown({ pagesShow: OTHERS as never, pagesHide: [] }, 'cart')).toEqual(ALL_PAGES);
    expect(toggleShown({ pagesShow: ['home'], pagesHide: ['cart'] }, 'home')).toEqual(ALL_PAGES);
  });

  it('reads forms saved with "All pages" and exclusions as every other page', () => {
    const old = { pagesShow: [], pagesHide: ['cart' as const] };
    expect(allPagesOn(old)).toBe(false);
    expect(shownPages(old)).toEqual(OTHERS);
  });

  it('never excludes the last page left to show', () => {
    const r = { pagesShow: ['home' as const], pagesHide: [] };
    expect(lastShown(r, 'home')).toBe(true);
    expect(lastShown(r, 'cart')).toBe(false);
    expect(toggleExcluded(r, 'home')).toBe(r);
    expect(lastShown(ALL_PAGES, 'home')).toBe(false);
  });
});
