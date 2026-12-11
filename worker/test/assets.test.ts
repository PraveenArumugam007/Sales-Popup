import { deflateSync } from 'node:zlib';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { AssetRecord, FormDefinition } from '@shared/forms/models/form.models';
import { templateById } from '@shared/forms/templates/templates';
import { createDatabase } from '../src/database/connection';
import { cleanUp } from '../src/modules/assets/cleanup';
import { sniffFont } from '../src/shared/font-sniff';
import { sniffImage } from '../src/shared/image-sniff';
import { R2ObjectStorage } from '../src/storage/r2-storage';
import { ADMIN, SHOP, STORE_B, bucket, call, close, data, database, errorOf, reset } from './helpers';

beforeEach(async () => {
  await reset();
  const b = await bucket();
  for (const object of (await b.list()).objects) await b.delete(object.key);
});
afterAll(close);

/** A PNG header with these dimensions; `seed` makes the content differ. Enough for the checks, which read the bytes. */
function png(width = 2, height = 2, seed = 0): Uint8Array {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return new Uint8Array(Buffer.concat([head, deflateSync(Buffer.alloc(64, seed))]));
}
const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');

/** Throw-away values: signing is local arithmetic, nothing is contacted. */
const PRESIGN = { R2_ACCOUNT_ID: 'testaccount123', R2_BUCKET_NAME: 'test-assets', R2_ACCESS_KEY_ID: 'test-key', R2_SECRET_ACCESS_KEY: 'test-secret' };
const proxy = (bytes: Uint8Array, type = 'image/png', options: { store?: string; env?: object } = {}) =>
  call(`${ADMIN}/assets?filename=photo.png`, { method: 'POST', raw: { bytes, type }, ...options });
const start = (body: Record<string, unknown>, options: { store?: string; env?: object } = {}) =>
  call(`${ADMIN}/assets/upload-url`, { method: 'POST', body: { filename: 'photo.png', contentType: 'image/png', ...body }, env: PRESIGN, ...options });
const complete = (uploadId: string, store?: string) =>
  call(`${ADMIN}/assets/complete`, { method: 'POST', body: { uploadId }, env: PRESIGN, ...(store ? { store } : {}) });
/** What the browser's PUT does. */
async function put(uploadUrl: string, bytes: Uint8Array): Promise<string> {
  const key = decodeURIComponent(new URL(uploadUrl).pathname).replace('/test-assets/', '');
  await (await bucket()).put(key, bytes, { httpMetadata: { contentType: 'image/png' } });
  return key;
}

describe('direct upload', () => {
  it('presigns one staging key, then creates the image from the verified bytes', async () => {
    const bytes = png(640, 480);
    const res = await start({ size: bytes.byteLength });
    expect(res.status).toBe(201);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const upload = await data(res);
    expect(new URL(upload.uploadUrl).host).toBe('testaccount123.r2.cloudflarestorage.com');
    expect(upload.uploadUrl).toContain('X-Amz-Signature=');
    expect(JSON.stringify(upload)).not.toContain('test-secret');
    expect(await data(await call(`${ADMIN}/assets`))).toEqual([]); // nothing exists before it is verified

    const key = await put(upload.uploadUrl, bytes);
    expect(key).toBe(`stores/766/sales-popup/pending/${upload.uploadId}`);
    const asset = await data(await complete(upload.uploadId));
    expect(asset).toMatchObject({ filename: 'photo.png', contentType: 'image/png', width: 640, height: 480, size: bytes.byteLength });
    expect(asset).not.toHaveProperty('object_key');
    expect(await data(await complete(upload.uploadId))).toEqual(asset); // repeated confirmation
    expect(await (await bucket()).head(key)).toBeNull();
    const keys = (await (await bucket()).list()).objects.map((o) => o.key);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^stores\/766\/sales-popup\/assets\/[0-9a-f-]{36}\.png$/);
  });

  it('refuses a file that is not what it says, and keeps nothing', async () => {
    const cases: [Uint8Array, number, string][] = [
      [html, html.byteLength, 'invalid_content'],
      [png(), png().byteLength + 1, 'size_mismatch'],
      [png(), png().byteLength - 1, 'size_mismatch'],
      [png(60000, 60000), png(60000, 60000).byteLength, 'image_dimensions'],
    ];
    for (const [bytes, size, reason] of cases) {
      const upload = await data(await start({ size }));
      await put(upload.uploadUrl, bytes);
      const res = await complete(upload.uploadId);
      expect(res.status).toBe(422);
      expect((await errorOf(res)).details.reason).toBe(reason);
      expect((await complete(upload.uploadId)).status).toBe(422); // final
    }
    expect((await (await bucket()).list()).objects).toEqual([]);
    expect(await data(await call(`${ADMIN}/assets`))).toEqual([]);
  });

  it('says when the file has not arrived, and can be retried', async () => {
    const bytes = png();
    const upload = await data(await start({ size: bytes.byteLength }));
    const early = await complete(upload.uploadId);
    expect((await errorOf(early)).code).toBe('upload_missing');
    const renewed = await data(await start({ size: bytes.byteLength, uploadId: upload.uploadId }));
    expect(renewed.uploadId).toBe(upload.uploadId);
    await put(renewed.uploadUrl, bytes);
    expect((await complete(upload.uploadId)).status).toBe(200);
  });

  it('a replayed URL cannot change a stored image', async () => {
    const bytes = png(10, 10);
    const upload = await data(await start({ size: bytes.byteLength }));
    await put(upload.uploadUrl, bytes);
    const asset: AssetRecord = await data(await complete(upload.uploadId));
    await put(upload.uploadUrl, html);
    const res = await call(`${SHOP}/assets/${asset.id}`, { store: null });
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it('two confirmations at once store one image', async () => {
    const bytes = png(11, 11);
    const upload = await data(await start({ size: bytes.byteLength }));
    await put(upload.uploadUrl, bytes);
    const results = await Promise.all([complete(upload.uploadId), complete(upload.uploadId)]);
    for (const r of results) expect([200, 409]).toContain(r.status);
    expect(await data(await call(`${ADMIN}/assets`))).toHaveLength(1);
  });

  it.each([
    ['an svg', { contentType: 'image/svg+xml', size: 10 }, 415],
    ['a file over the limit', { size: 5 * 1024 * 1024 + 1 }, 413],
    ['an empty file', { size: 0 }, 422],
    ['a fraction', { size: 1.5 }, 422],
  ])('does not presign %s', async (_name, body, status) => expect((await start(body)).status).toBe(status));

  it('belongs to one store, and needs a merchant', async () => {
    const upload = await data(await start({ size: 10 }));
    expect((await complete(upload.uploadId, STORE_B)).status).toBe(404);
    expect((await start({ size: 10, uploadId: upload.uploadId }, { store: STORE_B })).status).toBe(409);
    expect((await call(`${ADMIN}/assets/upload-url`, { method: 'POST', body: {}, store: null })).status).toBe(401);
  });

  it('is reported as not configured without signing keys', async () => {
    const res = await start({ size: 10 }, { env: {} });
    expect(res.status).toBe(503);
    expect((await errorOf(res)).code).toBe('direct_upload_not_configured');
  });
});

describe('upload through the Worker', () => {
  it('makes the same checks', async () => {
    expect((await proxy(png())).status).toBe(201);
    expect((await proxy(html)).status).toBe(422);
    expect((await proxy(png(), 'image/jpeg')).status).toBe(422);
    expect((await proxy(png(), 'text/html')).status).toBe(415);
    expect((await proxy(png(), 'image/png', { env: { MAX_UPLOAD_BYTES: '20' } })).status).toBe(413);
  });

  it('is off on staging and production', async () => {
    for (const ENVIRONMENT of ['staging', 'production']) expect((await proxy(png(), 'image/png', { env: { ENVIRONMENT } })).status).toBe(410);
  });

  it('stores the same picture once per store', async () => {
    const a = await data(await proxy(png(3, 3)));
    const b = await data(await proxy(png(3, 3)));
    const other = await data(await proxy(png(3, 3), 'image/png', { store: STORE_B }));
    expect(b.id).toBe(a.id);
    expect(other.id).not.toBe(a.id);
  });
});

describe('delivery', () => {
  it('serves the image to shoppers, safely and cacheably', async () => {
    const bytes = png(5, 5);
    const asset = await data(await proxy(bytes));
    const res = await call(`${SHOP}/assets/${asset.id}`, { store: null });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      'content-type': 'image/png',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'cross-origin',
      'access-control-allow-origin': '*',
    });
    expect(res.headers.get('cache-control')).toContain('public');
  });
  it('knows nothing else', async () => {
    expect((await call(`${SHOP}/assets/${crypto.randomUUID()}`, { store: null })).status).toBe(404);
    expect((await call(`${SHOP}/assets/..%2f..%2fsecret`, { store: null })).status).toBe(404);
  });
});

describe('images in forms and templates', () => {
  const withImage = (id: string): FormDefinition => {
    const d = templateById('classic-newsletter')!.create();
    d.design.style.imageUrl = `asset:${id}`;
    d.design.style.imageSide = 'left';
    return d;
  };
  const save = (path: string, definition: FormDefinition, name = 'X') => call(`${ADMIN}/${path}`, { method: 'POST', body: { name, definition } });

  it('accepts an image of this store only', async () => {
    const mine = await data(await proxy(png(6, 6)));
    const theirs = await data(await proxy(png(7, 7), 'image/png', { store: STORE_B }));
    expect((await save('forms', withImage(mine.id))).status).toBe(201);
    for (const path of ['forms', 'templates']) {
      expect((await save(path, withImage(theirs.id), 'Y')).status).toBe(422);
      expect((await save(path, withImage(crypto.randomUUID()), 'Z')).status).toBe(422);
    }
  });

  it('checks every image setting', async () => {
    const mine = await data(await proxy(png(13, 13)));
    const background = (style: object) => {
      const d = templateById('classic-newsletter')!.create();
      Object.assign(d.design.style, style);
      return d;
    };
    const ok = background({ imageUrl: `asset:${mine.id}`, imageSide: 'background', backgroundFit: 'fill', backgroundPosition: 'center', backgroundBlend: 'multiply' });
    expect((await save('forms', ok)).status).toBe(201);
    expect((await call(`${ADMIN}/assets/${mine.id}`, { method: 'DELETE' })).status).toBe(409);
    for (const bad of [
      { imageUrl: `asset:${crypto.randomUUID()}` },
      { imageUrl: 'javascript:alert(1)' },
      { imageSide: 'middle' },
      { imageWidth: 5 },
      { imageWidth: 71 },
      { imageHeight: 5000 },
      { backgroundBlend: 'normal;color:red' },
      { backgroundPosition: 'center;color:red' },
    ]) {
      expect((await save('forms', background(bad), 'Bad')).status).toBe(422);
    }
  });

  it('keeps the background of the thank-you page separate, and from shoppers until they submit', async () => {
    const [one, two] = [await data(await proxy(png(14, 14))), await data(await proxy(png(15, 15)))];
    const d = templateById('classic-newsletter')!.create();
    Object.assign(d.design.style, { imageUrl: `asset:${one.id}`, imageSide: 'bottom', imageHeight: 240 });
    d.design.thankYouBackground = { background: '#ffffff', imageUrl: `asset:${two.id}`, imageSide: 'background' };
    const form = await data(await save('forms', d));
    await call(`${ADMIN}/forms/${form.id}/enabled`, { method: 'PATCH', body: { enabled: true } });
    const design = JSON.stringify(await data(await call(`${SHOP}/${form.id}/design?storeId=766`, { store: null })));
    expect(design).toContain(one.id);
    expect(design).not.toContain(two.id);
    const body = { submissionId: crypto.randomUUID(), fields: { email: 'a@example.com' }, consent: true, pagePath: '/', device: 'desktop' };
    const result = await data(await call(`${SHOP}/${form.id}/submissions?storeId=766`, { method: 'POST', body, store: null }));
    expect(result.thankYouBackground).toEqual(d.design.thankYouBackground);
    expect((await call(`${ADMIN}/assets/${two.id}`, { method: 'DELETE' })).status).toBe(409);
    d.design.thankYouBackground = { imageUrl: `asset:${crypto.randomUUID()}` };
    expect((await save('templates', d)).status).toBe(422);
  });

  it('cannot be deleted while it is used', async () => {
    const asset = await data(await proxy(png(8, 8)));
    const form = await data(await save('forms', withImage(asset.id)));
    const template = await data(await save('templates', withImage(asset.id)));
    const remove = () => call(`${ADMIN}/assets/${asset.id}`, { method: 'DELETE' });
    expect((await errorOf(await remove())).code).toBe('asset_in_use');
    await call(`${ADMIN}/forms/${form.id}`, { method: 'DELETE' });
    expect((await remove()).status).toBe(409);
    await call(`${ADMIN}/templates/${template.id}`, { method: 'DELETE' });
    expect((await call(`${ADMIN}/assets/${asset.id}`, { method: 'DELETE', store: STORE_B })).status).toBe(404);
    expect((await remove()).status).toBe(204);
    expect((await call(`${SHOP}/assets/${asset.id}`, { store: null })).status).toBe(404);
    expect((await (await bucket()).list()).objects).toEqual([]);
  });
});

describe('cleanup', () => {
  it('removes abandoned uploads after their URL expired, and never a stored image', async () => {
    const bytes = png(9, 9);
    const abandoned = await data(await start({ size: bytes.byteLength }));
    const key = await put(abandoned.uploadUrl, bytes);
    const kept = await data(await proxy(png(12, 12)));
    const db = createDatabase(await database());
    const storage = new R2ObjectStorage(await bucket());
    expect(await cleanUp(db, storage, new Date())).toEqual({ uploads: 0, assets: 0, failed: 0 });
    expect(await cleanUp(db, storage, new Date(Date.now() + 2 * 3_600_000))).toEqual({ uploads: 1, assets: 0, failed: 0 });
    expect(await (await bucket()).head(key)).toBeNull();
    expect((await complete(abandoned.uploadId)).status).toBe(422);
    expect((await call(`${SHOP}/assets/${kept.id}`, { store: null })).status).toBe(200);
  });
});

describe('sniffImage', () => {
  it('reads the dimensions of a lossy WebP', () => {
    const b = new Uint8Array(40);
    b.set(new TextEncoder().encode('RIFF'), 0);
    b.set(new TextEncoder().encode('WEBPVP8 '), 8);
    b.set([0x9d, 0x01, 0x2a, 0x80, 0x02, 0xe0, 0x01], 23); // 640 x 480
    expect(sniffImage(b)).toEqual({ ok: true, type: 'image/webp', width: 640, height: 480 });
  });
});

/** The first bytes of a font file of this kind; `seed` makes the content differ. */
function font(tag: 'wOF2' | 'wOFF' | 'OTTO' | 'ttf' | 'ttcf' = 'wOF2', seed = 0): Uint8Array {
  const head = Buffer.alloc(48, seed);
  if (tag === 'ttf') Buffer.from([0, 1, 0, 0]).copy(head);
  else head.write(tag, 0, 'latin1');
  if (tag === 'wOF2' || tag === 'wOFF') Buffer.from([0, 1, 0, 0]).copy(head, 4);
  else head.writeUInt16BE(12, 4); // tables
  return new Uint8Array(head);
}
const proxyFont = (bytes: Uint8Array, type = 'font/woff2', options: { store?: string } = {}) =>
  call(`${ADMIN}/assets?filename=Brand%20Sans.woff2`, { method: 'POST', raw: { bytes, type }, ...options });

describe('sniffFont', () => {
  it('knows each format by its bytes, and refuses collections and anything else', () => {
    expect(sniffFont(font('wOF2'))).toBe('font/woff2');
    expect(sniffFont(font('wOFF'))).toBe('font/woff');
    expect(sniffFont(font('OTTO'))).toBe('font/otf');
    expect(sniffFont(font('ttf'))).toBe('font/ttf');
    expect(sniffFont(font('ttcf'))).toBe('collection');
    expect(sniffFont(png())).toBeNull();
    expect(sniffFont(html)).toBeNull();
    expect(sniffFont(crypto.getRandomValues(new Uint8Array(64)).map((b, i) => (i < 4 ? 0x41 : b)))).toBeNull();
    expect(sniffFont(new Uint8Array([0x77, 0x4f, 0x46, 0x32]))).toBeNull(); // too short
  });
});

describe('fonts', () => {
  const withFont = (id: string, family = 'Brand Sans'): FormDefinition => {
    const d = templateById('classic-newsletter')!.create();
    d.design.style.font = { src: `asset:${id}`, family, label: 'Brand Sans (Bold)', weights: { min: 300, max: 800 } };
    d.design.subscribe[0] = { ...d.design.subscribe[0], font: 'serif' };
    return d;
  };
  const save = (path: string, definition: FormDefinition, name = 'X') => call(`${ADMIN}/${path}`, { method: 'POST', body: { name, definition } });

  it('are uploaded like images, checked by their bytes, and listed apart from them', async () => {
    const stored = await data(await proxyFont(font('wOF2')));
    expect(stored).toMatchObject({ filename: 'Brand Sans.woff2', contentType: 'font/woff2', width: null, height: null });
    // A .ttf that is OpenType inside is stored as what it is.
    expect(await data(await proxyFont(font('OTTO'), 'font/ttf'))).toMatchObject({ contentType: 'font/otf' });
    expect((await errorOf(await proxyFont(font('ttcf'), 'font/ttf'))).details).toMatchObject({ reason: 'font_collection' });
    expect((await errorOf(await proxyFont(png(), 'font/woff2'))).details).toMatchObject({ reason: 'invalid_font' });
    expect((await proxyFont(font(), 'application/octet-stream')).status).toBe(415);
    await proxy(png());
    expect((await data(await call(`${ADMIN}/assets?kind=font`))).map((a: AssetRecord) => a.contentType).sort()).toEqual(['font/otf', 'font/woff2']);
    expect((await data(await call(`${ADMIN}/assets`))).map((a: AssetRecord) => a.contentType)).toEqual(['image/png']);
    expect(await data(await call(`${ADMIN}/assets/limits`))).toMatchObject({ fontTypes: ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'], maxFonts: 50 });
  });

  it('are served to any page, cached for good', async () => {
    const stored = await data(await proxyFont(font('wOFF', 3), 'font/woff'));
    const res = await call(`${SHOP}/assets/${stored.id}`, { store: null });
    expect(Object.fromEntries(res.headers)).toMatchObject({
      'content-type': 'font/woff',
      'access-control-allow-origin': '*',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=31536000, immutable',
    });
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{64}"$/);
  });

  it('a form uses system fonts and fonts of its own store only', async () => {
    const mine = await data(await proxyFont(font('wOF2', 1)));
    const theirs = await data(await proxyFont(font('wOF2', 2), 'font/woff2', { store: STORE_B }));
    const image = await data(await proxy(png(9, 9)));
    expect((await save('forms', withFont(mine.id))).status).toBe(201);
    for (const id of [theirs.id, image.id, crypto.randomUUID()]) expect((await save('forms', withFont(id), 'Y')).status).toBe(422);
  });

  it('a font must have a safe name, a real weight range, and a popup few of them', async () => {
    const { id } = await data(await proxyFont(font('wOF2', 4)));
    const bad = (change: (d: FormDefinition) => void) => {
      const d = withFont(id);
      change(d);
      return save('forms', d);
    };
    for (const family of ['1Font', 'Café', 'A"; } * { color: red', 'x'.repeat(65)]) expect((await save('forms', withFont(id, family))).status).toBe(422);
    expect((await bad((d) => Object.assign(d.design.style.font!, { weights: { min: 150, max: 800 } }))).status).toBe(422);
    expect((await bad((d) => Object.assign(d.design.style.font!, { weights: { min: 800, max: 300 } }))).status).toBe(422);
    expect((await bad((d) => Object.assign(d.design.style.font!, { label: 'x'.repeat(41) }))).status).toBe(422);
    expect((await bad((d) => Object.assign(d.design.style.font!, { src: 'https://example.com/a.woff2' }))).status).toBe(422);
    expect((await bad((d) => (d.design.subscribe[0] = { ...d.design.subscribe[0], font: 'comic' as never }))).status).toBe(422);
    const many = withFont(id);
    // The popup's font and 8 more.
    many.design.subscribe.push(...Array.from({ length: 8 }, (_, i) => ({ id: `pad${i}`, kind: 'spacer' as const, height: 8, font: { src: `asset:${crypto.randomUUID()}`, family: `F${i}` } })));
    expect(JSON.stringify((await errorOf(await save('forms', many))).details)).toContain('8 uploaded fonts');
  });

  it('cannot be deleted while a form uses it', async () => {
    const { id } = await data(await proxyFont(font('wOF2', 5)));
    const form = await data(await save('forms', withFont(id)));
    const remove = () => call(`${ADMIN}/assets/${id}`, { method: 'DELETE' });
    expect(await errorOf(await remove())).toMatchObject({ code: 'asset_in_use', message: expect.stringContaining('font') });
    await call(`${ADMIN}/forms/${form.id}`, { method: 'DELETE' });
    expect((await remove()).status).toBe(204);
  });
});
