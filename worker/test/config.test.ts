import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_ASSET_LIMITS, type FormRecord } from '@shared/forms/models/form.models';
import { templateById } from '@shared/forms/templates/templates';
import { DEFAULT_LIMITS, LIMITS, loadLimits, type Env } from '../src/config/environment';
import { ADMIN, SHOP, STORE_A, call, close, data, errorOf, reset } from './helpers';

beforeEach(reset);
afterAll(close);

const definition = () => templateById('welcome-offer')!.create();

async function createLive(name: string, env: Partial<Env> = {}): Promise<FormRecord> {
  const form: FormRecord = await data(await call(`${ADMIN}/forms`, { method: 'POST', body: { name, definition: definition() }, env }));
  await call(`${ADMIN}/forms/${form.id}/enabled`, { method: 'PATCH', body: { enabled: true }, env });
  return form;
}

describe('server limits as settings', () => {
  it('uses the old fixed values when nothing is set', () => {
    expect(loadLimits({})).toEqual(DEFAULT_LIMITS);
    expect(DEFAULT_LIMITS).toEqual({
      maxTemplates: 100,
      maxAssets: 500,
      maxOpenUploads: 50,
      maxImagePixels: 25_000_000,
      uploadUrlTtlSeconds: 300,
      storefrontFormsLimit: 100,
      maxFormBytes: 128 * 1024,
      maxSubmissionBytes: 8 * 1024,
      rulesCacheSeconds: 30,
      cleanupGraceMinutes: 30,
      cleanupBatch: 100,
      csvPageSize: 1000,
    });
  });

  it('reads whole numbers, ignores anything else, and keeps each within its range', () => {
    expect(loadLimits({ MAX_TEMPLATES: '250', CSV_PAGE_SIZE: ' 2000 ' })).toMatchObject({ maxTemplates: 250, csvPageSize: 2000 });
    for (const bad of ['', 'abc', '1.5', '1e', 'NaN']) expect(loadLimits({ MAX_TEMPLATES: bad }).maxTemplates).toBe(100);
    expect(loadLimits({ MAX_TEMPLATES: '0' }).maxTemplates).toBe(1);
    expect(loadLimits({ MAX_TEMPLATES: '99999' }).maxTemplates).toBe(500);
    expect(loadLimits({ UPLOAD_URL_TTL_SECONDS: '86400' }).uploadUrlTtlSeconds).toBe(3600);
    expect(loadLimits({ RULES_CACHE_SECONDS: '0' }).rulesCacheSeconds).toBe(0);
    for (const setting of Object.values(LIMITS)) {
      expect(setting.fallback).toBeGreaterThanOrEqual(setting.min);
      expect(setting.fallback).toBeLessThanOrEqual(setting.max);
    }
  });

  it('MAX_TEMPLATES limits the templates of a store', async () => {
    const env = { MAX_TEMPLATES: '2' };
    const make = (name: string) => call(`${ADMIN}/templates`, { method: 'POST', body: { name, definition: definition() }, env });
    expect((await make('One')).status).toBe(201);
    expect((await make('Two')).status).toBe(201);
    const third = await make('Three');
    expect(third.status).toBe(409);
    expect(await errorOf(third)).toMatchObject({ code: 'too_many_templates', message: 'A store can have 2 templates. Delete one first.' });
  });

  it('MAX_FORM_BYTES limits what the admin can send', async () => {
    const body = { name: 'Big', definition: { ...definition(), padding: 'x'.repeat(20_000) } };
    expect((await call(`${ADMIN}/templates`, { method: 'POST', body, env: { MAX_FORM_BYTES: '16384' } })).status).toBe(413);
  });

  it('STOREFRONT_FORMS_LIMIT limits the forms a storefront considers', async () => {
    const first = await createLive('First');
    await createLive('Second');
    const rules = (env: Partial<Env>) => call(`${SHOP}?storeId=${STORE_A}`, { store: null, env });
    expect((await data(await rules({}))).forms).toHaveLength(2);
    expect((await data(await rules({ STOREFRONT_FORMS_LIMIT: '1' }))).forms.map((f: { id: string }) => f.id)).toEqual([first.id]);
  });

  it('tells the admin what an image may be, following the settings, to merchants only', async () => {
    expect(await data(await call(`${ADMIN}/assets/limits`))).toEqual(DEFAULT_ASSET_LIMITS);
    const env = { MAX_UPLOAD_BYTES: String(10 * 1024 * 1024), MAX_IMAGE_PIXELS: '40000000', MAX_ASSETS: '800' };
    expect(await data(await call(`${ADMIN}/assets/limits`, { env }))).toEqual({
      imageTypes: ['image/png', 'image/jpeg', 'image/webp'],
      maxUploadBytes: 10 * 1024 * 1024,
      maxImagePixels: 40_000_000,
      maxAssets: 800,
      // One font limit, the same in the admin and here (not a setting).
      fontTypes: ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'],
      maxFonts: 50,
    });
    expect((await call(`${ADMIN}/assets/limits`, { store: null })).status).toBe(401);
  });

  it('RULES_CACHE_SECONDS sets how long browsers keep the rules; 0 keeps nothing', async () => {
    const cacheOf = async (env: Partial<Env>) => (await call(`${SHOP}?storeId=${STORE_A}`, { store: null, env })).headers.get('Cache-Control');
    expect(await cacheOf({})).toBe('public, max-age=30');
    expect(await cacheOf({ RULES_CACHE_SECONDS: '120' })).toBe('public, max-age=120');
    expect(await cacheOf({ RULES_CACHE_SECONDS: '0' })).toBe('no-store');
  });
});
