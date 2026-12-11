/** Types and constants shared by the elements and the Worker. Import them as `@shared`. */
export const PLUGIN_ID = 'zb-sales-popup';

export interface HealthResponse {
  ok: true;
  plugin: string;
}

/**
 * Where the Worker serves each surface (the prefixes `zenbasket sync` routes in worker/src/surfaces.generated.ts).
 * The admin API needs the merchant's token; the storefront API is public and rate limited.
 */
export const ADMIN_API = '/admin';
export const STOREFRONT_API = '/storefront';
