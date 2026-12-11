import type { ZbDiscount, ZbDiscountDetails } from '@zenbasket/zb-sdk';
import type { Block, FormDesign } from '@shared/forms/models/form.models';

/** Where a discount stands now, from its on/off switch and its dates. */
export type DiscountStatus = 'active' | 'scheduled' | 'expired' | 'off';

export const STATUS_LABELS: Record<DiscountStatus, string> = {
  active: 'Active',
  scheduled: 'Scheduled',
  expired: 'Expired',
  off: 'Off',
};

const time = (iso: string | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

export function discountStatus(d: ZbDiscount, now = Date.now()): DiscountStatus {
  const ends = time(d.endsAt);
  if (ends !== null && ends < now) return 'expired';
  if (!d.active) return 'off';
  const starts = time(d.startsAt);
  return starts !== null && starts > now ? 'scheduled' : 'active';
}

/** "10% off", "5 off" (the store currency is not known here), or '' for another kind. */
export function discountValue(d: ZbDiscount): string {
  if (d.value === undefined) return '';
  const n = Number.isInteger(d.value) ? String(d.value) : d.value.toFixed(2);
  if (d.kind === 'percentage') return `${n}% off`;
  if (d.kind === 'fixed') return `${n} off`;
  return '';
}

/** Uses left before the store's usage limit is reached; undefined when there is no limit. Unknown usage counts as 0. */
export function usesLeft(d: ZbDiscountDetails): number | undefined {
  return d.usageLimit === undefined ? undefined : Math.max(0, d.usageLimit - (d.usedCount ?? 0));
}

/** "used 40 of 100", "used 40 times", or '' when the store did not say. */
export function discountUsage(d: ZbDiscountDetails): string {
  if (d.usedCount === undefined) return '';
  return d.usageLimit === undefined ? `used ${d.usedCount} ${d.usedCount === 1 ? 'time' : 'times'}` : `used ${d.usedCount} of ${d.usageLimit}`;
}

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Active and scheduled discounts first, then those that are off, then the expired ones; the store's order within. */
export function byUsefulness<T extends ZbDiscount>(list: readonly T[], now = Date.now()): T[] {
  const rank: Record<DiscountStatus, number> = { active: 0, scheduled: 0, off: 1, expired: 2 };
  return list
    .map((d, i) => ({ d, i, r: rank[discountStatus(d, now)] }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.d);
}

/** A coupon code of the form that was picked from a store discount. */
export interface DiscountRef {
  code: string;
  discountId: string;
  /** A wheel slice's winners limit. */
  maxWins?: number;
}

/** Every coupon code of the design that came from a store discount: coupon components and wheel slices. */
export function discountRefs(design: Pick<FormDesign, 'subscribe' | 'thankYou' | 'losing'>): DiscountRef[] {
  const refs: DiscountRef[] = [];
  const blocks: Block[] = [...design.subscribe, ...design.thankYou, ...(design.losing ?? [])];
  for (const b of blocks) {
    if (b.kind === 'coupon' && b.discountId) refs.push({ code: b.code, discountId: b.discountId });
    if (b.kind === 'wheel') {
      for (const s of b.slices) {
        if (s.discountId) refs.push({ code: s.coupon, discountId: s.discountId, ...(s.maxWins !== undefined ? { maxWins: s.maxWins } : {}) });
      }
    }
  }
  return refs;
}

/**
 * Why a coupon picked from a discount may not work for shoppers. `d`: the discount as the store has it now, null when
 * it no longer exists. `popupEnd`: when the popup stops showing (ISO), null for never. Warnings only: nothing is blocked.
 */
export function discountProblems(ref: DiscountRef, d: ZbDiscountDetails | null, popupEnd: string | null, now = Date.now()): string[] {
  const code = ref.code.trim() || 'This coupon';
  if (!d) return [`The discount for ${code} no longer exists in your store.`];
  const problems: string[] = [];
  if (d.code !== ref.code.trim()) problems.push(`This discount's code is now ${d.code}.`);
  const status = discountStatus(d, now);
  if (status === 'expired') problems.push(`${d.code} has expired: shoppers would get a code that doesn't work.`);
  if (status === 'off') problems.push(`${d.code} is switched off in your store: shoppers would get a code that doesn't work.`);
  if (status === 'scheduled' && d.startsAt) problems.push(`${d.code} only starts on ${formatDate(d.startsAt)}: until then the code doesn't work.`);
  const ends = time(d.endsAt);
  const popupEnds = time(popupEnd ?? undefined);
  if (status !== 'expired' && ends !== null && (popupEnds === null || popupEnds > ends)) {
    problems.push(`${d.code} ends on ${formatDate(d.endsAt!)}, before this popup stops showing.`);
  }
  if (!d.everyone) problems.push(`${d.code} is only for some customers: new subscribers may not be able to use it.`);
  const left = usesLeft(d);
  if (left === 0 && d.usedCount !== undefined) {
    problems.push(`${d.code} has been used up (${d.usedCount} of ${d.usageLimit} uses): shoppers would get a code that doesn't work.`);
  } else if (ref.maxWins !== undefined && left !== undefined && ref.maxWins > left) {
    problems.push(
      d.usedCount === undefined
        ? `More winners (${ref.maxWins}) than ${d.code} can be used (limit ${d.usageLimit}).`
        : `More winners (${ref.maxWins}) than ${d.code} has uses left (${left} of ${d.usageLimit}).`,
    );
  }
  // A code the store lists at checkout is used by shoppers who never got it here, and they use up its limit.
  if (!d.hidden && (d.usageLimit !== undefined || ref.maxWins !== undefined)) {
    problems.push(
      `${d.code} is shown to every shopper at checkout, so others can use it up. Turn on "Hide from store" for it in ZenBasket.`,
    );
  }
  return problems;
}
