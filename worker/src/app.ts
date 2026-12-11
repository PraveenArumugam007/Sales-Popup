/**
 * Application assembly (the same pipeline as the Personalization Worker):
 *  - storefront  public, no credentials, `Access-Control-Allow-Origin: *`, rate limits
 *  - merchant    Bearer token issued by ZenBasket, store taken from the token
 */

import { Hono } from 'hono';
import { authenticate } from './middleware/authentication';
import { cors } from './middleware/cors';
import { withDatabase } from './middleware/database';
import { notFound, onError } from './middleware/error-handler';
import { requestContext } from './middleware/request-id';
import { tenantContext } from './middleware/tenant-context';
import * as forms from './modules/forms/controller';
import * as storefront from './modules/forms/storefront-controller';
import * as assets from './modules/assets/controller';
import { health } from './modules/health/controller';
import * as storeSettings from './modules/store-settings/controller';
import * as templates from './modules/templates/controller';
import { ADMIN_API, STOREFRONT_API } from './shared/api-paths';
import type { AppEnv } from './shared/context';
import { RateLimiter, type RateLimitStore } from './shared/rate-limit';
import { ok } from './shared/responses';

export interface AppDependencies {
  rateLimitStore?: RateLimitStore;
  now?: () => number;
}

function merchantRoutes(): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get('/settings', storeSettings.get);
  router.put('/settings', storeSettings.update);
  router.get('/analytics', forms.analytics);
  router.get('/forms', forms.listForms);
  router.post('/forms', forms.createForm);
  router.post('/forms/bulk-delete', forms.bulkDelete);
  router.get('/forms/:id', forms.getForm);
  router.put('/forms/:id', forms.updateForm);
  router.delete('/forms/:id', forms.deleteForm);
  router.patch('/forms/:id/enabled', forms.setEnabled);
  router.post('/forms/:id/duplicate', forms.duplicateForm);
  router.get('/forms/:id/submissions', forms.listSubmissions);
  router.get('/forms/:id/submissions.csv', forms.exportCsv);
  router.get('/forms/:id/coupon-wins', forms.couponWins);
  router.get('/assets', assets.list);
  router.get('/assets/limits', assets.limits);
  router.post('/assets/upload-url', assets.initiate);
  router.post('/assets/complete', assets.complete);
  router.post('/assets', assets.proxyUpload);
  router.delete('/assets/:id', assets.remove);
  router.get('/templates', templates.list);
  router.post('/templates', templates.create);
  router.get('/templates/:id', templates.get);
  router.put('/templates/:id', templates.update);
  router.delete('/templates/:id', templates.remove);
  router.post('/templates/:id/duplicate', templates.duplicate);
  return router;
}

function storefrontRoutes(limiter: RateLimiter): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.use('*', async (c, next) => {
    await next();
    c.res.headers.set('X-Request-Id', c.get('requestId'));
    if (c.res.status >= 400) c.res.headers.set('Cache-Control', 'no-store');
    if (!c.res.headers.has('Access-Control-Allow-Origin')) {
      for (const [name, value] of storefront.publicCorsHeaders()) c.res.headers.set(name, value);
    }
  });
  router.options('*', storefront.preflight);
  router.get('/', storefront.rules(limiter));
  router.get('/assets/:id', assets.deliver(limiter));
  router.get('/:id/design', storefront.design(limiter));
  router.post('/:id/views', storefront.view(limiter));
  router.post('/:id/submissions', storefront.submit(limiter));
  return router;
}

export function createApp(deps: AppDependencies = {}): Hono<AppEnv> {
  const limiter = new RateLimiter(deps.rateLimitStore, deps.now);
  const app = new Hono<AppEnv>();
  app.onError(onError);
  app.notFound(notFound);
  app.use('*', requestContext);
  app.use('*', cors);
  app.use('*', withDatabase);

  app.get('/', (c) => ok(c, { name: 'zb-sales-popup-api', admin: ADMIN_API, storefront: STOREFRONT_API }));
  app.get('/health', health);
  app.route(STOREFRONT_API, storefrontRoutes(limiter));

  const secured = new Hono<AppEnv>();
  secured.use('*', authenticate);
  secured.use('*', tenantContext);
  secured.route('/', merchantRoutes());
  app.route(ADMIN_API, secured);
  return app;
}
