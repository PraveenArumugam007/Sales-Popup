/** Merchant routes for templates. A template is checked as strictly as a form. */

import type { Context } from 'hono';
import type { FormDefinition } from '@shared/forms/models/form.models';
import type { AppEnv } from '../../shared/context';
import { created, noContent, ok } from '../../shared/responses';
import { assertAssets } from '../assets/controller';
import { idParam, readBody } from '../forms/controller';
import { createFormSchema, updateFormSchema } from '../forms/validation';
import { TemplatesRepository } from './repository';
import { TemplatesService } from './service';

const service = (c: Context<AppEnv>) => new TemplatesService(new TemplatesRepository(c.get('db')), c.get('config').limits.maxTemplates);
const store = (c: Context<AppEnv>) => c.get('tenant').storeId;

export async function list(c: Context<AppEnv>): Promise<Response> {
  return ok(c, await service(c).list(store(c)));
}
export async function get(c: Context<AppEnv>): Promise<Response> {
  return ok(c, await service(c).get(store(c), idParam(c)));
}
export async function create(c: Context<AppEnv>): Promise<Response> {
  const input = createFormSchema.parse(await readBody(c));
  await assertAssets(c, input.definition as FormDefinition);
  return created(c, await service(c).create(store(c), input.name, input.definition as FormDefinition));
}
export async function update(c: Context<AppEnv>): Promise<Response> {
  const input = updateFormSchema.parse(await readBody(c));
  await assertAssets(c, input.definition as FormDefinition);
  return ok(c, await service(c).update(store(c), idParam(c), { ...input, definition: input.definition as FormDefinition }));
}
export async function duplicate(c: Context<AppEnv>): Promise<Response> {
  return created(c, await service(c).duplicate(store(c), idParam(c)));
}
export async function remove(c: Context<AppEnv>): Promise<Response> {
  await service(c).remove(store(c), idParam(c));
  return noContent(c);
}
