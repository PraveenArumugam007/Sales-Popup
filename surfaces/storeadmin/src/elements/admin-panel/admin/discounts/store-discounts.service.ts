import { Injectable, inject, signal } from '@angular/core';
import type { ZbDiscountDetails, ZbDiscountPage } from '@zenbasket/zb-sdk';
import { ZenBasketBridge } from '../../zenbasket/zenbasket-bridge';
import { discountProblems, type DiscountRef } from './discounts';

/** How many discounts are fetched at once when a form's coupons are checked. */
const PARALLEL = 4;
export const DISCOUNT_PAGE = 25;

/**
 * The store's manual discounts, through the ZenBasket SDK (`discounts`, host SDK v2). Read only. Without it (an older
 * host) `available` is false and coupon codes are typed by hand, as before.
 */
@Injectable({ providedIn: 'root' })
export class StoreDiscountsService {
  private readonly bridge = inject(ZenBasketBridge);
  /** Discounts checked so far, by id: as the store has them, or null when they no longer exist. */
  readonly known = signal<ReadonlyMap<string, ZbDiscountDetails | null>>(new Map());
  /** Ids whose last check failed (the store could not be asked). */
  readonly failed = signal<ReadonlySet<string>>(new Set());
  private readonly loading = new Map<string, Promise<void>>();

  get available(): boolean {
    return !!this.bridge.discounts();
  }

  search(query: string, offset: number): Promise<ZbDiscountPage> {
    const sdk = this.bridge.discounts();
    if (!sdk) return Promise.reject(new Error('This Store Admin cannot list discounts yet.'));
    return sdk.search({ query: query.trim(), offset, limit: DISCOUNT_PAGE });
  }

  /** Forgets every checked discount, so the next check asks the store again (a form was opened). */
  forget(): void {
    this.known.set(new Map());
    this.failed.set(new Set());
  }

  /**
   * Asks the store for these discounts. `fresh`: also those already known (before a save). Never rejects: a
   * discount that cannot be checked is added to `failed`.
   */
  async check(ids: readonly string[], fresh = false): Promise<void> {
    const sdk = this.bridge.discounts();
    if (!sdk) return;
    const wanted = [...new Set(ids)].filter((id) => fresh || (!this.known().has(id) && !this.failed().has(id)));
    const queue = [...wanted];
    const worker = async (): Promise<void> => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        const running = this.loading.get(id);
        if (running && !fresh) {
          await running;
          continue;
        }
        const load = sdk.get(id).then(
          (d) => this.settle(id, d),
          () => this.settle(id, undefined),
        );
        this.loading.set(id, load);
        await load;
        this.loading.delete(id);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, wanted.length) }, worker));
  }

  /** Why this coupon may not work for shoppers, from what is known of its discount ([] while unknown). */
  problems(ref: DiscountRef, popupEnd: string | null): string[] {
    if (this.failed().has(ref.discountId)) return [`${ref.code || 'This coupon'} could not be checked against your store's discounts.`];
    const known = this.known();
    return known.has(ref.discountId) ? discountProblems(ref, known.get(ref.discountId) ?? null, popupEnd) : [];
  }

  private settle(id: string, d: ZbDiscountDetails | null | undefined): void {
    const failed = new Set(this.failed());
    if (d === undefined) {
      failed.add(id);
    } else {
      failed.delete(id);
      this.known.update((m) => new Map(m).set(id, d));
    }
    this.failed.set(failed);
  }
}
