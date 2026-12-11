/** Merchant routes for the store's own settings. The store always comes from the verified token. */

import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../shared/context';
import { ok } from '../../shared/responses';
import { readBody } from '../forms/controller';
import { StoreSettingsRepository } from './repository';

const settingsSchema = z.strictObject({ showOnWebsite: z.boolean() });

const repo = (c: Context<AppEnv>) => new StoreSettingsRepository(c.get('db'));

export async function get(c: Context<AppEnv>): Promise<Response> {
  return ok(c, { showOnWebsite: (await repo(c).showsForms(c.get('tenant').storeId)) ?? true });
}

export async function update(c: Context<AppEnv>): Promise<Response> {
  const { showOnWebsite } = settingsSchema.parse(await readBody(c));
  await repo(c).setShowOnWebsite(c.get('tenant').storeId, showOnWebsite);
  return ok(c, { showOnWebsite });
}
