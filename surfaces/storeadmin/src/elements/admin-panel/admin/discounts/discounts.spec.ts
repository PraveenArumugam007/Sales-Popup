import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { Injector } from '@angular/core';
import type { ZbDiscount, ZbDiscountDetails } from '@zenbasket/zb-sdk';
import type { Block } from '@shared/forms/models/form.models';
import { ZenBasketBridge } from '../../zenbasket/zenbasket-bridge';
import { byUsefulness, discountProblems, discountRefs, discountStatus, discountUsage, discountValue, usesLeft } from './discounts';
import { StoreDiscountsService } from './store-discounts.service';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
const discount = (over: Partial<ZbDiscountDetails> = {}): ZbDiscountDetails => ({
  id: '101',
  code: 'SAVE10',
  kind: 'percentage',
  value: 10,
  active: true,
  everyone: true,
  hidden: true,
  ...over,
});

describe('discount status and value', () => {
  it.each([
    [{}, 'active'],
    [{ active: false }, 'off'],
    [{ startsAt: at(2) }, 'scheduled'],
    [{ startsAt: at(-2), endsAt: at(2) }, 'active'],
    [{ endsAt: at(-1) }, 'expired'],
    [{ active: false, endsAt: at(-1) }, 'expired'],
    [{ startsAt: 'not a date' }, 'active'],
  ] as const)('%j is %s', (over, status) => {
    expect(discountStatus(discount(over), NOW)).toBe(status);
  });

  it('describes the value', () => {
    expect(discountValue(discount())).toBe('10% off');
    expect(discountValue(discount({ kind: 'fixed', value: 5 }))).toBe('5 off');
    expect(discountValue(discount({ kind: 'fixed', value: 2.5 }))).toBe('2.50 off');
    expect(discountValue(discount({ kind: 'other' }))).toBe('');
    expect(discountValue(discount({ value: undefined }))).toBe('');
  });

  it('lists usable discounts first, then those switched off, then the expired ones', () => {
    const list: ZbDiscount[] = [
      discount({ id: '1', endsAt: at(-1) }),
      discount({ id: '2', active: false }),
      discount({ id: '3' }),
      discount({ id: '4', startsAt: at(3) }),
    ];
    expect(byUsefulness(list, NOW).map((d) => d.id)).toEqual(['3', '4', '2', '1']);
  });
});

describe('coupons picked from discounts', () => {
  it('finds them on coupon components and wheel slices of every page', () => {
    const coupon = (id: string, discountId?: string): Block => ({ id, kind: 'coupon', code: id.toUpperCase(), ...(discountId ? { discountId } : {}) });
    const wheel = {
      id: 'w',
      kind: 'wheel',
      slices: [
        { text: 'A', coupon: 'A', chance: 50, discountId: '7', maxWins: 3 },
        { text: 'B', coupon: 'B', chance: 50 },
      ],
    } as unknown as Block;
    const refs = discountRefs({ subscribe: [wheel, coupon('typed')], thankYou: [coupon('ty', '8')], losing: [coupon('lo', '9')] });
    expect(refs).toEqual([
      { code: 'A', discountId: '7', maxWins: 3 },
      { code: 'TY', discountId: '8' },
      { code: 'LO', discountId: '9' },
    ]);
  });

  const ref = { code: 'SAVE10', discountId: '101' };
  const problems = (d: ZbDiscountDetails | null, over: object = {}, popupEnd: string | null = null) =>
    discountProblems({ ...ref, ...over }, d, popupEnd, NOW);

  it('has nothing to say about a usable discount', () => {
    expect(problems(discount())).toEqual([]);
    expect(problems(discount({ endsAt: at(30) }), {}, at(10))).toEqual([]);
  });

  it('warns when the discount is gone, renamed, off, expired or not started', () => {
    expect(problems(null)).toEqual(['The discount for SAVE10 no longer exists in your store.']);
    expect(problems(discount({ code: 'SAVE15' }))[0]).toBe("This discount's code is now SAVE15.");
    expect(problems(discount({ active: false }))).toEqual([
      "SAVE10 is switched off in your store: shoppers would get a code that doesn't work.",
    ]);
    expect(problems(discount({ endsAt: at(-1) }))).toEqual(["SAVE10 has expired: shoppers would get a code that doesn't work."]);
    expect(problems(discount({ startsAt: at(5) }))[0]).toMatch(/^SAVE10 only starts on .+: until then the code doesn't work\.$/);
  });

  it('warns when the discount ends before the popup, or the popup has no end', () => {
    expect(problems(discount({ endsAt: at(5) }), {}, at(10))[0]).toMatch(/^SAVE10 ends on .+, before this popup stops showing\.$/);
    expect(problems(discount({ endsAt: at(5) }))).toHaveLength(1);
  });

  it('warns about a discount for some customers, and more winners than uses', () => {
    expect(problems(discount({ everyone: false }))).toEqual(['SAVE10 is only for some customers: new subscribers may not be able to use it.']);
    expect(problems(discount({ usageLimit: 100 }), { maxWins: 150 })).toEqual(['More winners (150) than SAVE10 can be used (limit 100).']);
    expect(problems(discount({ usageLimit: 100 }), { maxWins: 100 })).toEqual([]);
  });

  it('counts the uses already made at checkout', () => {
    expect(problems(discount({ usageLimit: 100, usedCount: 40 }), { maxWins: 100 })).toEqual([
      'More winners (100) than SAVE10 has uses left (60 of 100).',
    ]);
    expect(problems(discount({ usageLimit: 100, usedCount: 40 }), { maxWins: 60 })).toEqual([]);
    expect(problems(discount({ usageLimit: 100, usedCount: 100 }))).toEqual([
      "SAVE10 has been used up (100 of 100 uses): shoppers would get a code that doesn't work.",
    ]);
    expect(problems(discount({ usageLimit: 100, usedCount: 120 }), { maxWins: 5 })).toHaveLength(1);
  });

  it('warns when a limited code is also listed at checkout', () => {
    const listed = 'SAVE10 is shown to every shopper at checkout, so others can use it up. Turn on "Hide from store" for it in ZenBasket.';
    expect(problems(discount({ hidden: false, usageLimit: 100 }))).toEqual([listed]);
    expect(problems(discount({ hidden: false }), { maxWins: 10 })).toEqual([listed]);
    expect(problems(discount({ hidden: false }))).toEqual([]);
  });

  it('describes the uses left and the usage', () => {
    expect(usesLeft(discount())).toBeUndefined();
    expect(usesLeft(discount({ usageLimit: 100 }))).toBe(100);
    expect(usesLeft(discount({ usageLimit: 100, usedCount: 130 }))).toBe(0);
    expect(discountUsage(discount())).toBe('');
    expect(discountUsage(discount({ usedCount: 1 }))).toBe('used 1 time');
    expect(discountUsage(discount({ usageLimit: 100, usedCount: 40 }))).toBe('used 40 of 100');
  });
});

describe('StoreDiscountsService', () => {
  function setup(store: Record<string, ZbDiscountDetails | null | Error>, withDiscounts = true) {
    const calls: string[] = [];
    const sdk = {
      search: async () => ({ items: [], total: 0 }),
      get: async (id: string) => {
        calls.push(id);
        const found = store[id];
        if (found instanceof Error) throw found;
        return found ?? null;
      },
    };
    const bridge = { discounts: () => (withDiscounts ? sdk : null) };
    const injector = Injector.create({ providers: [StoreDiscountsService, { provide: ZenBasketBridge, useValue: bridge }] });
    return { service: injector.get(StoreDiscountsService), calls };
  }

  it('is unavailable on an older host, and then checks nothing', async () => {
    const { service, calls } = setup({}, false);
    expect(service.available).toBe(false);
    await service.check(['1']);
    expect(calls).toEqual([]);
    await expect(service.search('', 0)).rejects.toThrow();
  });

  it('asks once per discount until a fresh check, and remembers deleted ones', async () => {
    const { service, calls } = setup({ '1': discount({ id: '1' }), '2': null });
    await service.check(['1', '2', '1']);
    await service.check(['1']);
    expect(calls).toEqual(['1', '2']);
    expect(service.known().get('2')).toBeNull();
    expect(service.problems({ code: 'OLD', discountId: '2' }, null)).toEqual(['The discount for OLD no longer exists in your store.']);
    await service.check(['1'], true);
    expect(calls).toEqual(['1', '2', '1']);
  });

  it('says when a discount could not be checked, and tries again later', async () => {
    const store: Record<string, ZbDiscountDetails | Error> = { '1': new Error('down') };
    const { service, calls } = setup(store);
    await service.check(['1']);
    expect(service.problems({ code: 'SAVE10', discountId: '1' }, null)).toEqual(["SAVE10 could not be checked against your store's discounts."]);
    store['1'] = discount({ id: '1' });
    await service.check(['1'], true);
    expect(service.problems({ code: 'SAVE10', discountId: '1' }, null)).toEqual([]);
    expect(calls).toEqual(['1', '1']);
  });

  it('forgets everything when a form is opened', async () => {
    const { service } = setup({ '1': discount({ id: '1' }) });
    await service.check(['1']);
    service.forget();
    expect(service.known().size).toBe(0);
    expect(service.problems({ code: 'SAVE10', discountId: '1' }, null)).toEqual([]);
  });
});
