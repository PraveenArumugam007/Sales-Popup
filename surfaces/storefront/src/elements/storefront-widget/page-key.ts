import type { PageKey } from '@shared/forms/models/form.models';

const ROUTES: Readonly<Record<string, PageKey>> = {
  home: 'home',
  products: 'product-list',
  productdetails: 'product-details',
  aboutus: 'about',
  contactus: 'contact',
  cart: 'cart',
};

/** The store can be served under `/en`, `/region/store` or `/region/store/en`: the route starts after those. */
const MAX_PREFIX = 3;

/** Which page of the store a path is, or null for a page the merchant cannot pick (checkout, account, ...). */
export function pageKeyOf(pathname: string): PageKey | null {
  const parts = pathname.toLowerCase().split('/').filter(Boolean);
  if (!parts.length) return 'home';
  for (const part of parts.slice(0, MAX_PREFIX + 1)) {
    if (Object.hasOwn(ROUTES, part)) return ROUTES[part];
  }
  return null;
}

const PAYMENT = new Set(['checkout', 'digitalproductcheckout', 'urlcheckout', 'status']);

/** Checkout and payment: nothing may interrupt a shopper there. */
export function isPaymentPage(pathname: string): boolean {
  return pageKeyOf(pathname) === null && pathname.toLowerCase().split('/').some((part) => PAYMENT.has(part));
}
