import { describe, expect, it } from 'vitest';
import { siteStatus } from './site-status.service';

describe('the header pill', () => {
  it('waits until the switch and the live forms are known', () => {
    expect(siteStatus(null, 0)).toBeNull();
    expect(siteStatus(true, null)).toBeNull();
  });

  it('opens no switch while no form is live, as in a new store', () => {
    expect(siteStatus(true, 0)).toEqual({ text: 'No forms live yet', live: false, menu: false });
  });

  it('opens the switch once a form is live', () => {
    expect(siteStatus(true, 2)).toEqual({ text: 'Live on your store', live: true, menu: true });
  });

  it('keeps the switch for a store hidden from its website, live forms or not', () => {
    expect(siteStatus(false, 0)).toEqual({ text: 'Hidden from your store', live: false, menu: true });
    expect(siteStatus(false, 3)?.menu).toBe(true);
  });
});
