import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { createApp } from '../src/app';
import type { Env } from '../src/config/environment';
import { signMerchantJwt } from '../scripts/zb-dev-sign.mjs';

export const STORE_A = '766';
export const STORE_B = '767';
// Throw-away values for these tests only.
export const SECRET = 'test-plugin-secret-0123456789-abcdefghij';
export const PLUGIN_ID = '42';
export const ADMIN = '/admin';
export const SHOP = '/storefront';

let mf: Miniflare | null = null;
let d1: D1Database | null = null;

export async function database(): Promise<D1Database> {
  if (d1) return d1;
  mf = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("unused"); } };',
    d1Databases: { DB: 'test' },
    r2Buckets: { SALES_POPUP_ASSETS: 'test-assets' },
  });
  d1 = (await mf.getD1Database('DB')) as unknown as D1Database;
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
  for (const file of readdirSync(dir).sort()) {
    const sql = readFileSync(join(dir, file), 'utf8').replace(/--.*$/gm, '');
    for (const statement of sql.split(';')) if (statement.trim()) await d1.prepare(statement).run();
  }
  return d1;
}

export async function bucket(): Promise<R2Bucket> {
  await database();
  return (await mf!.getR2Bucket('SALES_POPUP_ASSETS')) as unknown as R2Bucket;
}

export async function reset(): Promise<void> {
  const db = await database();
  for (const table of ['submissions', 'contacts', 'form_views_daily', 'forms', 'templates', 'uploads', 'assets', 'store_settings']) await db.prepare(`DELETE FROM ${table}`).run();
}

export async function close(): Promise<void> {
  await mf?.dispose();
  mf = null;
  d1 = null;
}

export const token = (storeId: string, over: Record<string, unknown> = {}) =>
  signMerchantJwt({ secret: SECRET, pluginId: PLUGIN_ID, storeId, ...over } as Parameters<typeof signMerchantJwt>[0]);

const app = createApp();

export interface CallOptions {
  method?: string;
  body?: unknown;
  raw?: { bytes: Uint8Array; type: string };
  /** Merchant token of this store. Omitted: STORE_A. null: anonymous. */
  store?: string | null;
  bearer?: string;
  origin?: string;
  env?: Partial<Env>;
}

export async function call(path: string, options: CallOptions = {}): Promise<Response> {
  const headers = new Headers();
  const bearer = options.bearer ?? (options.store === null ? null : token(options.store ?? STORE_A));
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
  if (options.origin) headers.set('Origin', options.origin);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (options.raw) headers.set('Content-Type', options.raw.type);
  const env: Env = {
    DB: await database(),
    SALES_POPUP_ASSETS: await bucket(),
    ENVIRONMENT: 'development',
    CORS_ALLOWED_ORIGINS: 'http://localhost:4200',
    LOG_LEVEL: 'error',
    ZB_PLUGIN_ID: PLUGIN_ID,
    ZB_PLUGIN_SECRET: SECRET,
    STOREFRONT_RATE_LIMIT: '100000',
    STOREFRONT_WRITE_RATE_LIMIT: '100000',
    ...options.env,
  };
  const request = new Request(`http://api.test${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.raw ? (options.raw.bytes as unknown as BodyInit) : options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return app.fetch(request, env, { passThroughOnException() {}, waitUntil() {}, props: {} } as unknown as ExecutionContext);
}

export async function data<T = any>(res: Response): Promise<T> {
  return ((await res.json()) as { data: T }).data;
}
export async function errorOf(res: Response): Promise<{ code: string; message: string; details?: any }> {
  return ((await res.json()) as { error: any }).error;
}
