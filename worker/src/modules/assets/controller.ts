/** Image and font routes: merchants upload and manage them, shoppers' browsers load them by id. */

import type { Context, Handler } from 'hono';
import { z } from 'zod';
import { FONTS, fontsOf, isFontType, type AssetLimits, type FormDefinition } from '@shared/forms/models/form.models';
import type { AppEnv } from '../../shared/context';
import { ApiError, NotFoundError, PayloadTooLargeError, RateLimitError, ValidationError } from '../../shared/errors';
import type { RateLimiter } from '../../shared/rate-limit';
import { created, noContent, ok } from '../../shared/responses';
import { createObjectStorage } from '../../storage';
import { ObjectTooLargeError, readLimited } from '../../storage/object-storage';
import { idParam, readBody } from '../forms/controller';
import { AssetsRepository, toAsset } from './repository';
import { AssetsService, IMAGE_TYPES } from './service';

const filename = z
  .string()
  .max(1000)
  .transform((name) => [...name].filter((ch) => ch >= ' ' && ch !== '\u007f').join('').slice(-200).trim() || 'image');
const startSchema = z.strictObject({
  filename,
  contentType: z.string().max(100),
  size: z.number().int().min(1, 'The file is empty.'),
  uploadId: z.uuid().optional(),
});
const completeSchema = z.strictObject({ uploadId: z.uuid() });

const service = (c: Context<AppEnv>) =>
  new AssetsService(
    new AssetsRepository(c.get('db')),
    createObjectStorage(c.env, c.get('config')),
    c.get('config'),
    c.get('logger'),
    c.get('tenant').storeId,
  );

const idsOf = (urls: readonly string[]) => [...new Set(urls.filter((u) => u.startsWith('asset:')).map((u) => u.slice('asset:'.length)))];

/** A form or template may only use images and fonts that exist in its own store. */
export async function assertAssets(c: Context<AppEnv>, definition: FormDefinition): Promise<void> {
  const { design } = definition;
  const { style, subscribe, thankYou, thankYouBackground } = design;
  const urls = [style.imageUrl, thankYouBackground?.imageUrl ?? '', ...[...subscribe, ...thankYou].flatMap((b) => (b.kind === 'image' ? [b.url] : []))];
  const repo = new AssetsRepository(c.get('db'));
  const storeId = c.get('tenant').storeId;
  if (await repo.missing(storeId, idsOf(urls))) {
    throw new ValidationError([{ path: 'definition.design', code: 'asset_missing', message: 'An image of this design no longer exists. Choose another one.' }]);
  }
  if (await repo.missing(storeId, idsOf(fontsOf(design).map((f) => f.src)), 'font')) {
    throw new ValidationError([{ path: 'definition.design', code: 'asset_missing', message: 'A font of this design no longer exists. Choose another one.' }]);
  }
}

/** What an image may be, so the admin can refuse a file before uploading it. Follows the Worker's settings. */
export function limits(c: Context<AppEnv>): Response {
  const config = c.get('config');
  const body: AssetLimits = {
    imageTypes: [...IMAGE_TYPES],
    maxUploadBytes: config.maxUploadBytes,
    maxImagePixels: config.limits.maxImagePixels,
    maxAssets: config.limits.maxAssets,
    fontTypes: [...FONTS.types],
    maxFonts: FONTS.maxLibrary,
  };
  return ok(c, body);
}

/** `?kind=font`: the font library; otherwise the images. */
export async function list(c: Context<AppEnv>): Promise<Response> {
  return ok(c, (await service(c).list(c.req.query('kind') === 'font' ? 'font' : 'image')).map(toAsset));
}

export async function initiate(c: Context<AppEnv>): Promise<Response> {
  const { uploadId, ...file } = startSchema.parse(await readBody(c));
  const result = await service(c).initiate(file, uploadId);
  // A presigned URL is a key to the bucket for a few minutes: never cached.
  c.header('Cache-Control', 'no-store');
  if ('asset' in result) return ok(c, { uploadId: result.uploadId, status: 'stored', asset: toAsset(result.asset) });
  const { url, method, headers, expiresIn } = result.request;
  return ok(c, { uploadId: result.uploadId, status: 'pending', uploadUrl: url, method, headers, expiresIn }, 201);
}

export async function complete(c: Context<AppEnv>): Promise<Response> {
  const { uploadId } = completeSchema.parse(await readBody(c));
  return ok(c, toAsset(await service(c).complete(uploadId)));
}

export async function proxyUpload(c: Context<AppEnv>): Promise<Response> {
  const config = c.get('config');
  if (!config.allowProxyUploads) throw new ApiError(410, 'proxy_upload_disabled', 'Use the direct upload flow.');
  const name = filename.parse(c.req.query('filename') ?? '');
  const contentType = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  let bytes: Uint8Array = new Uint8Array();
  try {
    if (c.req.raw.body) bytes = await readLimited(c.req.raw.body, config.maxUploadBytes);
  } catch (error) {
    if (error instanceof ObjectTooLargeError) throw new PayloadTooLargeError(`Files can be at most ${Math.floor(config.maxUploadBytes / 1024 / 1024)} MB.`);
    throw error;
  }
  return created(c, toAsset(await service(c).storeBytes({ filename: name, contentType, size: bytes.byteLength }, bytes)));
}

export async function remove(c: Context<AppEnv>): Promise<Response> {
  await service(c).remove(idParam(c));
  return noContent(c);
}

export const deliver =
  (limiter: RateLimiter): Handler<AppEnv> =>
  async (c) => {
    const config = c.get('config');
    const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
    const decision = await limiter.check(`asset:${ip}`, config.storefrontRateLimit * 4, config.storefrontRateWindowSeconds);
    if (!decision.allowed) throw new RateLimitError(decision.retryAfterSeconds);

    const asset = await new AssetsRepository(c.get('db')).findPublic(idParam(c));
    if (!asset) throw new NotFoundError('That file was not found.');
    const headers = new Headers({
      'Content-Type': asset.content_type,
      // A file never changes under its id (a new upload gets a new id): a font can be cached for good.
      'Cache-Control': isFontType(asset.content_type) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
      ETag: `"${asset.sha256}"`,
      'X-Content-Type-Options': 'nosniff',
      // Opened directly, it is an image or a font and nothing else.
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
    });
    if (c.req.header('if-none-match') === headers.get('ETag')) return new Response(null, { status: 304, headers });
    const object = await createObjectStorage(c.env, config).get(asset.object_key);
    if (!object) throw new NotFoundError('That file was not found.');
    headers.set('Content-Length', String(object.size));
    return new Response(object.body, { headers });
  };
