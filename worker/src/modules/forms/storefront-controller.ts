/** Public shopper routes: no credentials, rate limited, and nothing here is trusted as proof of identity. */

import type { Context, Handler } from 'hono';
import type { AppEnv } from '../../shared/context';
import { NotFoundError, RateLimitError } from '../../shared/errors';
import type { RateLimiter } from '../../shared/rate-limit';
import { noContent, ok } from '../../shared/responses';
import { StoreSettingsRepository } from '../store-settings/repository';
import { idParam, readBody, serviceFor } from './controller';
import { storeQuerySchema, submissionSchema } from './validation';

/** `RULES_CACHE_SECONDS`: how long browsers may keep the rules and designs; 0 keeps nothing. */
const cache = (c: Context<AppEnv>) => {
  const seconds = c.get('config').limits.rulesCacheSeconds;
  return seconds > 0 ? `public, max-age=${seconds}` : 'no-store';
};

export function publicCorsHeaders(): Headers {
  return new Headers({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Request-Id' });
}

async function limit(c: Context<AppEnv>, limiter: RateLimiter, bucket: string, max: number): Promise<void> {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
  const decision = await limiter.check(`${bucket}:${ip}`, max, c.get('config').storefrontRateWindowSeconds);
  if (!decision.allowed) throw new RateLimitError(decision.retryAfterSeconds);
}
const storeOf = (c: Context<AppEnv>) => storeQuerySchema.parse(c.req.query()).storeId;

/** Whether the store shows forms on its website (the plugin-wide switch); false for an unknown store. */
const showsForms = async (c: Context<AppEnv>, storeId: string) => (await new StoreSettingsRepository(c.get('db')).showsForms(storeId)) === true;
/** A form of a store that has switched its forms off is not there for shoppers, as an unknown one. */
async function assertShown(c: Context<AppEnv>, storeId: string): Promise<void> {
  if (!(await showsForms(c, storeId))) throw new NotFoundError('That form was not found.');
}

export const preflight: Handler<AppEnv> = () => {
  const headers = publicCorsHeaders();
  headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(null, { status: 204, headers });
};

export const rules =
  (limiter: RateLimiter): Handler<AppEnv> =>
  async (c) => {
    await limit(c, limiter, 'read', c.get('config').storefrontRateLimit);
    const storeId = storeOf(c);
    // An unknown store, or one that has switched its forms off: nothing to show.
    const result = (await showsForms(c, storeId)) ? await serviceFor(c).rules(storeId) : { serverTime: new Date().toISOString(), forms: [] };
    c.header('Cache-Control', cache(c));
    return ok(c, result);
  };

export const design =
  (limiter: RateLimiter): Handler<AppEnv> =>
  async (c) => {
    await limit(c, limiter, 'read', c.get('config').storefrontRateLimit);
    const storeId = storeOf(c);
    await assertShown(c, storeId);
    const result = await serviceFor(c).design(storeId, idParam(c));
    c.header('Cache-Control', cache(c));
    return ok(c, result);
  };

export const view =
  (limiter: RateLimiter): Handler<AppEnv> =>
  async (c) => {
    await limit(c, limiter, 'view', c.get('config').storefrontWriteRateLimit);
    const storeId = storeOf(c);
    await assertShown(c, storeId);
    await serviceFor(c).view(storeId, idParam(c));
    return noContent(c);
  };

export const submit =
  (limiter: RateLimiter): Handler<AppEnv> =>
  async (c) => {
    await limit(c, limiter, 'submit', c.get('config').storefrontWriteRateLimit);
    const input = submissionSchema.parse(await readBody(c, c.get('config').limits.maxSubmissionBytes));
    const storeId = storeOf(c);
    await assertShown(c, storeId);
    const result = await serviceFor(c).submit(storeId, idParam(c), input);
    c.header('Cache-Control', 'no-store');
    return ok(c, result);
  };
