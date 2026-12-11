import { defineSalesPopup } from './popup.element';

export const tag = 'zb-sales-popup-storefront-widget';

/**
 * Storefront element `storefront-widget`: shows the store's popups. The ZenBasket host assigns `zbService` (the store
 * comes from it) and the surface `config` (`apiBaseUrl`) as properties; `store-id` and `api-base-url` also work.
 */
export function define(): void {
  defineSalesPopup(tag);
}
