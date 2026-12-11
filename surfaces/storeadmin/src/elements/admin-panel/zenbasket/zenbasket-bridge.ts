import { Injectable } from '@angular/core';
import type { ZbDiscountsSdk, ZenBasketSdk } from '@zenbasket/zb-sdk';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The host's SDK when it has the shape this plugin needs (auth.getAccessToken, version >= 1 when given), else null. */
export function asZenBasketSdk(value: unknown): ZenBasketSdk | null {
  if (!isObject(value)) return null;
  const { version, auth } = value as { version?: unknown; auth?: unknown };
  if (version !== undefined && (typeof version !== 'number' || version < 1)) return null;
  return isObject(auth) && typeof auth['getAccessToken'] === 'function' ? (value as unknown as ZenBasketSdk) : null;
}

/** A token this close to its expiry is renewed before the request instead of after a 401. */
const EXPIRY_SKEW_MS = 30_000;

/** Where merchant tokens come from: the `zbService` property Store Admin sets on the element. */
@Injectable({ providedIn: 'root' })
export class ZenBasketBridge {
  private sdk: ZenBasketSdk | null = null;
  private token: { token: string; expiresAt?: number } | null = null;

  attach(element: HTMLElement): void {
    this.sdk = asZenBasketSdk((element as unknown as { zbService?: unknown }).zbService);
    this.token = null;
    if (!this.sdk) console.warn('<zb-sales-popup-admin-panel>: the host did not provide a usable "zbService".');
  }

  /** The store's manual discounts, when the host provides them (SDK v2 and later), else null. */
  discounts(): ZbDiscountsSdk | null {
    const d = this.sdk?.discounts as Partial<ZbDiscountsSdk> | undefined;
    return d && typeof d.search === 'function' && typeof d.get === 'function' ? (d as ZbDiscountsSdk) : null;
  }

  async accessToken(forceRefresh = false): Promise<string> {
    if (!this.sdk) throw new Error('Sales Popup must be opened from Store Admin.');
    const current = this.token;
    const usable = current && (current.expiresAt === undefined || current.expiresAt - EXPIRY_SKEW_MS > Date.now());
    if (usable && !forceRefresh) return current.token;
    this.token = await this.sdk.auth.getAccessToken({ forceRefresh });
    return this.token.token;
  }
}
