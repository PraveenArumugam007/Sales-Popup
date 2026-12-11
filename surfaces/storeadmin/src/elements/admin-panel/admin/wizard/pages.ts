import { PAGE_KEYS, type PageKey } from '@shared/forms/models/form.models';

/** The page rules of a trigger. An empty `pagesShow` is "All pages". */
export interface PageRules {
  pagesShow: PageKey[];
  pagesHide: PageKey[];
}

const ALL: PageRules = { pagesShow: [], pagesHide: [] };

/** "All pages" is on only while nothing is excluded: excluding a page turns it off. */
export const allPagesOn = (r: PageRules): boolean => !r.pagesShow.length && !r.pagesHide.length;

/** The pages ticked under "Pages to show": with "All pages" turned off by an exclusion, every other page. */
export function shownPages(r: PageRules): PageKey[] {
  if (r.pagesShow.length) return r.pagesShow;
  return r.pagesHide.length ? PAGE_KEYS.filter((p) => !r.pagesHide.includes(p)) : [];
}

/** Every page listed to show is "All pages" again. */
function tidy(pagesShow: PageKey[], pagesHide: PageKey[]): PageRules {
  const show = PAGE_KEYS.filter((p) => pagesShow.includes(p));
  return show.length === PAGE_KEYS.length ? ALL : { pagesShow: show, pagesHide: PAGE_KEYS.filter((p) => pagesHide.includes(p)) };
}

/** A page ticked or unticked under "Pages to show". A page shown is no longer excluded. */
export function toggleShown(r: PageRules, page: PageKey): PageRules {
  const shown = shownPages(r);
  if (!shown.includes(page)) return tidy([...shown, page], r.pagesHide.filter((p) => p !== page));
  const rest = shown.filter((p) => p !== page);
  // The last page unticked: back to "All pages".
  return rest.length ? tidy(rest, r.pagesHide) : ALL;
}

/** A page ticked or unticked under "Pages to exclude". Excluding turns "All pages" off and shows the other pages. */
export function toggleExcluded(r: PageRules, page: PageKey): PageRules {
  const shown = shownPages(r);
  if (r.pagesHide.includes(page)) {
    const hide = r.pagesHide.filter((p) => p !== page);
    // Shown again if every other page is either shown or excluded (as when "All pages" was on).
    const back = PAGE_KEYS.every((p) => p === page || shown.includes(p) || hide.includes(p));
    return tidy(back ? [...shown, page] : shown, hide);
  }
  const hide = [...r.pagesHide, page];
  const show = (shown.length ? shown : PAGE_KEYS).filter((p) => !hide.includes(p));
  return show.length ? tidy(show, hide) : r;
}

/** Excluding this page would leave none to show. */
export const lastShown = (r: PageRules, page: PageKey): boolean => {
  const shown = r.pagesShow.length || r.pagesHide.length ? shownPages(r) : PAGE_KEYS;
  return shown.length === 1 && shown[0] === page;
};

export { ALL as ALL_PAGES };
