/** Merchant routes. The store always comes from the verified token. */

import type { Context } from 'hono';
import { z } from 'zod';
import type { FormDefinition } from '@shared/forms/models/form.models';
import type { AppEnv } from '../../shared/context';
import { BadRequestError, NotFoundError, PayloadTooLargeError } from '../../shared/errors';
import { created, noContent, ok, paginated } from '../../shared/responses';
import { assertAssets } from '../assets/controller';
import { FormsRepository } from './repository';
import { FormsService } from './service';
import { bulkDeleteSchema, createFormSchema, enabledSchema, listSchema, pageSchema, rangeSchema, updateFormSchema } from './validation';

export const serviceFor = (c: Context<AppEnv>) => new FormsService(new FormsRepository(c.get('db')), c.get('config').limits);
const store = (c: Context<AppEnv>) => c.get('tenant').storeId;

export function idParam(c: Context<AppEnv>): string {
  const parsed = z.uuid().safeParse(c.req.param('id'));
  if (!parsed.success) throw new NotFoundError('That form was not found.');
  return parsed.data;
}

/** The JSON body, at most `MAX_FORM_BYTES` unless the route allows another size. */
export async function readBody(c: Context<AppEnv>, maxBytes = c.get('config').limits.maxFormBytes): Promise<unknown> {
  const raw = await c.req.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new PayloadTooLargeError();
  try {
    return JSON.parse(raw);
  } catch {
    throw new BadRequestError('The body must be JSON.');
  }
}

/** One page of the forms (`page`, `pageSize` up to 100), with the status tab counts in `meta.counts`. */
export async function listForms(c: Context<AppEnv>): Promise<Response> {
  const q = listSchema.parse(c.req.query());
  const { page, pageSize } = pageSchema.parse(c.req.query());
  const enabled = q.enabled === undefined ? undefined : q.enabled === 'true';
  const result = await serviceFor(c).list(store(c), { ...q, enabled, page, pageSize });
  return ok(c, result.rows, 200, {
    pagination: { page: result.page, pageSize, total: result.total, totalPages: result.totalPages },
    counts: result.counts,
  });
}

export async function analytics(c: Context<AppEnv>): Promise<Response> {
  const q = rangeSchema.parse(c.req.query());
  const compare = q.compareFrom && q.compareTo ? { from: q.compareFrom, to: q.compareTo } : null;
  return ok(c, await serviceFor(c).analytics(store(c), { from: q.from, to: q.to }, compare));
}

export async function createForm(c: Context<AppEnv>): Promise<Response> {
  const input = createFormSchema.parse(await readBody(c));
  await assertAssets(c, input.definition as FormDefinition);
  return created(c, await serviceFor(c).create(store(c), input.name, input.definition as FormDefinition));
}

export async function getForm(c: Context<AppEnv>): Promise<Response> {
  return ok(c, await serviceFor(c).get(store(c), idParam(c)));
}

export async function updateForm(c: Context<AppEnv>): Promise<Response> {
  const input = updateFormSchema.parse(await readBody(c));
  const definition = input.definition as FormDefinition;
  await assertAssets(c, definition);
  return ok(c, await serviceFor(c).update(store(c), idParam(c), { ...input, definition }));
}

export async function setEnabled(c: Context<AppEnv>): Promise<Response> {
  const { enabled } = enabledSchema.parse(await readBody(c));
  return ok(c, await serviceFor(c).setEnabled(store(c), idParam(c), enabled));
}

export async function duplicateForm(c: Context<AppEnv>): Promise<Response> {
  return created(c, await serviceFor(c).duplicate(store(c), idParam(c)));
}

export async function deleteForm(c: Context<AppEnv>): Promise<Response> {
  await serviceFor(c).remove(store(c), [idParam(c)]);
  return noContent(c);
}

export async function bulkDelete(c: Context<AppEnv>): Promise<Response> {
  const { ids } = bulkDeleteSchema.parse(await readBody(c));
  return ok(c, { removed: await serviceFor(c).remove(store(c), ids) });
}

export async function listSubmissions(c: Context<AppEnv>): Promise<Response> {
  const { page, pageSize } = pageSchema.parse(c.req.query());
  const { rows, total } = await serviceFor(c).submissions(store(c), idParam(c), page, pageSize);
  return paginated(c, rows, { page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
}

export async function couponWins(c: Context<AppEnv>): Promise<Response> {
  return ok(c, await serviceFor(c).couponWins(store(c), idParam(c)));
}

export async function exportCsv(c: Context<AppEnv>): Promise<Response> {
  const csv = await serviceFor(c).csv(store(c), idParam(c));
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', 'attachment; filename="submissions.csv"');
  c.header('Cache-Control', 'no-store');
  return c.body('﻿' + csv);
}
