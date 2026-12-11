/**
 * Image and font uploads, the way the Personalization plugin does them:
 *
 *   initiate   validate -> `uploads` row -> presigned PUT for ONE staging key
 *   (browser)  PUT the bytes straight to R2 / S3
 *   complete   read the bytes -> check type, size and dimensions -> store them under a new key -> `assets` row
 *
 * What the browser says about a file is only a hint: the real bytes decide. Exactly the bytes that were checked
 * are stored, under a key made here, so a leaked or replayed URL can never change an image.
 */

import { FONTS, isFontType } from '@shared/forms/models/form.models';
import type { AppConfig } from '../../config/environment';
import { ApiError, ConflictError, NotFoundError, PayloadTooLargeError, ServiceUnavailableError, UnsupportedMediaTypeError } from '../../shared/errors';
import { sniffFont } from '../../shared/font-sniff';
import { sniffImage } from '../../shared/image-sniff';
import type { Logger } from '../../shared/logger';
import {
  ObjectTooLargeError,
  StorageConfigError,
  generateObjectKey,
  pendingObjectKey,
  type DetectedAssetType,
  type ObjectStorage,
  type PresignedRequest,
} from '../../storage/object-storage';
import { AssetsRepository, type AssetRow, type UploadRow } from './repository';

/** Fixed on purpose (no SVG); the admin reads them from `GET /admin/assets/limits`. */
export const IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
/** Images or fonts: each has its own library, limit and checks, in the same table. */
export type AssetKind = 'image' | 'font';
const kindOf = (contentType: string): AssetKind => (isFontType(contentType) ? 'font' : 'image');
const STALE_CLAIM_MS = 5 * 60_000;
// The other limits (images per store, open uploads, megapixels, URL lifetime) are settings: `config.limits`.

const REJECTIONS: Record<string, string> = {
  size_mismatch: 'The uploaded file does not match the size that was declared.',
  content_type_mismatch: 'The file is not the type it says it is.',
  invalid_content: 'The file is not a PNG, JPEG or WebP image.',
  image_dimensions: 'The image dimensions are not supported.',
  invalid_font: 'The file is not a WOFF2, WOFF, TTF or OTF font.',
  font_collection: 'Font collections (.ttc) are not accepted. Upload one font of the collection.',
  expired: 'This upload expired. Upload the file again.',
};
const rejected = (reason: string) => new ApiError(422, 'upload_rejected', REJECTIONS[reason] ?? 'The file was rejected.', { reason });

interface Verified {
  type: DetectedAssetType;
  width: number | null;
  height: number | null;
  sha256: string;
}

export interface FileInfo {
  filename: string;
  contentType: string;
  size: number;
}

export class AssetsService {
  private readonly repo: AssetsRepository;

  constructor(
    repo: AssetsRepository,
    private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly storeId: string,
  ) {
    this.repo = repo;
  }

  list(kind: AssetKind = 'image'): Promise<AssetRow[]> {
    return this.repo.list(this.storeId, kind === 'font' ? FONTS.maxLibrary : this.config.limits.maxAssets, kind);
  }

  async initiate(file: FileInfo, uploadId?: string): Promise<{ uploadId: string; asset: AssetRow } | { uploadId: string; request: PresignedRequest }> {
    this.checkDeclared(file);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.limits.uploadUrlTtlSeconds * 1000).toISOString();

    if (uploadId) {
      const upload = await this.repo.upload(this.storeId, uploadId);
      if (upload?.status === 'stored') return { uploadId, asset: await this.assetOf(upload) };
      const same = upload && upload.content_type === file.contentType && upload.size === file.size;
      if (!same || !(await this.repo.renew(this.storeId, uploadId, expiresAt))) {
        throw new ConflictError('That upload can no longer be retried. Start a new upload.');
      }
      return { uploadId, request: await this.presign(upload) };
    }

    await this.checkRoom(now, kindOf(file.contentType));
    const id = crypto.randomUUID();
    const upload: UploadRow = {
      id,
      status: 'pending',
      filename: file.filename,
      content_type: file.contentType,
      size: file.size,
      pending_key: pendingObjectKey(this.storeId, id),
      asset_id: null,
      failure: null,
    };
    const request = await this.presign(upload);
    await this.repo.insertUpload(this.storeId, upload, expiresAt, now.toISOString());
    return { uploadId: id, request };
  }

  /** Idempotent: a repeated call returns the same image. */
  async complete(uploadId: string): Promise<AssetRow> {
    const upload = await this.repo.upload(this.storeId, uploadId);
    if (!upload) throw new NotFoundError('That upload was not found.');
    if (upload.status === 'stored') return this.assetOf(upload);
    if (upload.status === 'failed') throw rejected(upload.failure ?? '');

    const now = new Date();
    const stale = new Date(now.getTime() - STALE_CLAIM_MS).toISOString();
    if (!(await this.repo.claim(this.storeId, upload.id, now.toISOString(), stale))) {
      const current = await this.repo.upload(this.storeId, upload.id);
      if (current?.status === 'stored') return this.assetOf(current);
      throw new ApiError(409, 'upload_in_progress', 'This upload is being processed. Retry in a moment.');
    }
    try {
      return await this.verifyAndStore(upload);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      // A storage outage must not spoil the upload: give the claim back, so the client can retry.
      await this.repo.release(upload.id);
      this.logger.warn('upload verification failed', { uploadId: upload.id, error: String(error) });
      throw new ServiceUnavailableError('storage_unavailable', 'The file could not be verified right now. Please retry.');
    }
  }

  /** The bytes came through the Worker (no presigning configured): the same checks, without the staging step. */
  async storeBytes(file: FileInfo, bytes: Uint8Array): Promise<AssetRow> {
    this.checkDeclared(file);
    await this.checkRoom(new Date(), kindOf(file.contentType));
    const checked = await this.verify(bytes, file.contentType);
    if (typeof checked === 'string') throw rejected(checked);
    return this.keep(file.filename, bytes, checked);
  }

  async remove(id: string): Promise<void> {
    const asset = await this.repo.find(this.storeId, id);
    if (!asset) throw new NotFoundError('That file was not found.');
    if (!(await this.repo.removeUnused(this.storeId, id, new Date().toISOString()))) {
      throw new ApiError(
        409,
        'asset_in_use',
        kindOf(asset.content_type) === 'font'
          ? 'This font is used by a form or a template. Choose another font there first.'
          : 'This image is used by a form or a template. Remove it there first.',
      );
    }
    try {
      await this.storage.delete(asset.object_key);
      await this.repo.markPurged(id);
    } catch (error) {
      // The scheduled cleanup removes the file later.
      this.logger.warn('image file delete failed', { assetId: id, error: String(error) });
    }
  }

  // ---- steps ----

  /** The declared type only says which checks the bytes get: the bytes decide what is stored. */
  private checkDeclared(file: FileInfo): void {
    const font = isFontType(file.contentType);
    if (!IMAGE_TYPES.includes(file.contentType) && !(FONTS.types as readonly string[]).includes(file.contentType)) {
      throw new UnsupportedMediaTypeError('Only PNG, JPEG or WebP images and WOFF2, WOFF, TTF or OTF fonts are accepted.');
    }
    if (file.size > this.config.maxUploadBytes) {
      throw new PayloadTooLargeError(`${font ? 'Fonts' : 'Images'} can be at most ${Math.floor(this.config.maxUploadBytes / 1024 / 1024)} MB.`);
    }
  }

  private async checkRoom(now: Date, kind: AssetKind): Promise<void> {
    const { maxOpenUploads } = this.config.limits;
    const max = kind === 'font' ? FONTS.maxLibrary : this.config.limits.maxAssets;
    if ((await this.repo.count(this.storeId, kind)) >= max) {
      throw new ApiError(409, 'too_many_assets', `A store can have ${max} ${kind === 'font' ? 'fonts' : 'images'}. Delete some first.`);
    }
    if ((await this.repo.countOpen(this.storeId, now.toISOString())) >= maxOpenUploads) {
      throw new ApiError(429, 'too_many_open_uploads', 'Too many uploads are in progress. Try again shortly.');
    }
  }

  private async presign(upload: UploadRow): Promise<PresignedRequest> {
    try {
      return await this.storage.presignPut(upload.pending_key, { contentType: upload.content_type, expiresInSeconds: this.config.limits.uploadUrlTtlSeconds });
    } catch (error) {
      if (!(error instanceof StorageConfigError)) throw error;
      throw new ServiceUnavailableError('direct_upload_not_configured', 'Direct uploads are not configured on this environment.');
    }
  }

  private async verifyAndStore(upload: UploadRow): Promise<AssetRow> {
    let object;
    try {
      object = await this.storage.readBytes(upload.pending_key, upload.size);
    } catch (error) {
      if (error instanceof ObjectTooLargeError) return this.reject(upload, 'size_mismatch');
      throw error;
    }
    if (!object) {
      await this.repo.release(upload.id);
      throw new ApiError(409, 'upload_missing', 'The file has not been uploaded yet.');
    }
    if (object.size !== upload.size) return this.reject(upload, 'size_mismatch');
    const checked = await this.verify(object.bytes, upload.content_type);
    if (typeof checked === 'string') return this.reject(upload, checked);

    const asset = await this.keep(upload.filename, object.bytes, checked);
    await this.repo.stored(upload.id, asset.id);
    // The URL may still be valid for minutes and re-create it; the scheduled cleanup deletes it again after that.
    await this.storage.delete(upload.pending_key).catch(() => undefined);
    return asset;
  }

  /** What the bytes really are, or why they are refused. */
  private async verify(bytes: Uint8Array, declaredType: string): Promise<Verified | string> {
    const digest = async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (isFontType(declaredType)) {
      // The extension gave the declared type, and a .ttf is often OpenType inside: what the bytes are is stored.
      const type = sniffFont(bytes);
      if (type === 'collection') return 'font_collection';
      if (!type) return 'invalid_font';
      return { type, width: null, height: null, sha256: await digest() };
    }
    const { type, width, height } = sniffImage(bytes);
    if (!type) return 'invalid_content';
    if (type !== declaredType) return 'content_type_mismatch';
    if (width !== undefined && height !== undefined && (width <= 0 || height <= 0 || width * height > this.config.limits.maxImagePixels)) return 'image_dimensions'; // A small file can decode to a huge image.
    return { type, width: width ?? null, height: height ?? null, sha256: await digest() };
  }

  /** The same file is stored once per store. */
  private async keep(filename: string, bytes: Uint8Array, v: Verified): Promise<AssetRow> {
    const existing = await this.repo.findByContent(this.storeId, v.sha256);
    if (existing) return existing;
    const asset: AssetRow = {
      id: crypto.randomUUID(),
      object_key: generateObjectKey({ storeId: this.storeId, type: v.type }),
      filename,
      content_type: v.type,
      size: bytes.byteLength,
      width: v.width,
      height: v.height,
      sha256: v.sha256,
      created_at: new Date().toISOString(),
    };
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await this.storage.put(asset.object_key, body, { contentType: v.type, storeId: this.storeId, sha256: v.sha256 });
    if (await this.repo.insert(this.storeId, asset)) return asset;
    await this.storage.delete(asset.object_key).catch(() => undefined);
    const winner = await this.repo.findByContent(this.storeId, v.sha256);
    if (!winner) throw new Error('The image was stored and deleted at the same moment.');
    return winner;
  }

  private async reject(upload: UploadRow, reason: string): Promise<never> {
    await this.repo.fail(upload.id, reason);
    await this.storage.delete(upload.pending_key).catch(() => undefined);
    throw rejected(reason);
  }

  private async assetOf(upload: UploadRow): Promise<AssetRow> {
    const asset = upload.asset_id ? await this.repo.find(this.storeId, upload.asset_id) : null;
    if (!asset) throw new NotFoundError('That file was deleted.');
    return asset;
  }
}
