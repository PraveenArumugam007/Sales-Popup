/** SQL for images, fonts and uploads. Every query is scoped to one store. */

import type { AssetRecord } from '@shared/forms/models/form.models';
import { placeholders, type Database } from '../../database/connection';

export interface AssetRow {
  id: string;
  object_key: string;
  filename: string;
  content_type: string;
  size: number;
  width: number | null;
  height: number | null;
  sha256: string;
  created_at: string;
}

export interface UploadRow {
  id: string;
  status: 'pending' | 'verifying' | 'stored' | 'failed';
  filename: string;
  content_type: string;
  size: number;
  pending_key: string;
  asset_id: string | null;
  failure: string | null;
}

const ASSET = 'id, object_key, filename, content_type, size, width, height, sha256, created_at';
/** Fonts are the files whose type is `font/...`; everything else is an image. */
const KIND = { image: "content_type NOT LIKE 'font/%'", font: "content_type LIKE 'font/%'" } as const;
export type StoredKind = keyof typeof KIND;
const UPLOAD = 'id, status, filename, content_type, size, pending_key, asset_id, failure';

export const toAsset = (row: AssetRow): AssetRecord => ({
  id: row.id,
  filename: row.filename,
  contentType: row.content_type,
  size: row.size,
  width: row.width,
  height: row.height,
  createdAt: row.created_at,
});

export class AssetsRepository {
  constructor(private readonly db: Database) {}

  // ---- images ----

  async list(storeId: string, limit: number, kind: StoredKind): Promise<AssetRow[]> {
    const { rows } = await this.db.query<AssetRow>(
      `SELECT ${ASSET} FROM assets WHERE store_id = $1 AND deleted_at IS NULL AND ${KIND[kind]} ORDER BY created_at DESC, id LIMIT $2`,
      [storeId, limit],
    );
    return rows;
  }

  async count(storeId: string, kind: StoredKind): Promise<number> {
    const row = await this.db.queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM assets WHERE store_id = $1 AND deleted_at IS NULL AND ${KIND[kind]}`, [storeId]);
    return row?.n ?? 0;
  }

  async find(storeId: string, id: string): Promise<AssetRow | null> {
    return this.db.queryOne<AssetRow>(`SELECT ${ASSET} FROM assets WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`, [id, storeId]);
  }

  /** For delivery: images are public to whoever has their (unguessable) id. */
  async findPublic(id: string): Promise<AssetRow | null> {
    return this.db.queryOne<AssetRow>(`SELECT ${ASSET} FROM assets WHERE id = $1 AND deleted_at IS NULL`, [id]);
  }

  async findByContent(storeId: string, sha256: string): Promise<AssetRow | null> {
    return this.db.queryOne<AssetRow>(`SELECT ${ASSET} FROM assets WHERE store_id = $1 AND sha256 = $2 AND deleted_at IS NULL`, [storeId, sha256]);
  }

  /** True when one of `ids` is not a file of this kind in the store. */
  async missing(storeId: string, ids: readonly string[], kind: StoredKind = 'image'): Promise<boolean> {
    if (!ids.length) return false;
    const { rows } = await this.db.query(
      `SELECT id FROM assets WHERE store_id = $1 AND deleted_at IS NULL AND ${KIND[kind]} AND id IN (${placeholders(2, ids.length)})`,
      [storeId, ...ids],
    );
    return rows.length < ids.length;
  }

  /** False when the same content was stored a moment earlier. */
  async insert(storeId: string, a: AssetRow): Promise<boolean> {
    const { rows } = await this.db.query(
      `INSERT INTO assets (id, store_id, object_key, filename, content_type, size, width, height, sha256, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (store_id, sha256) WHERE deleted_at IS NULL DO NOTHING RETURNING id`,
      [a.id, storeId, a.object_key, a.filename, a.content_type, a.size, a.width, a.height, a.sha256, a.created_at],
    );
    return rows.length > 0;
  }

  /** The check and the delete are one statement, so a form saved meanwhile is seen. False: in use (or gone). */
  async removeUnused(storeId: string, id: string, now: string): Promise<boolean> {
    const { rows } = await this.db.query(
      `UPDATE assets SET deleted_at = $3 WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM forms WHERE store_id = $2 AND deleted_at IS NULL AND instr(definition, $4) > 0)
          AND NOT EXISTS (SELECT 1 FROM templates WHERE store_id = $2 AND deleted_at IS NULL AND instr(definition, $4) > 0)
        RETURNING id`,
      [id, storeId, now, `asset:${id}`],
    );
    return rows.length > 0;
  }

  async markPurged(id: string): Promise<void> {
    await this.db.query('UPDATE assets SET purged = 1 WHERE id = $1 AND deleted_at IS NOT NULL', [id]);
  }

  async unpurged(limit: number): Promise<{ id: string; object_key: string }[]> {
    const { rows } = await this.db.query<{ id: string; object_key: string }>(
      'SELECT id, object_key FROM assets WHERE deleted_at IS NOT NULL AND purged = 0 LIMIT $1',
      [limit],
    );
    return rows;
  }

  // ---- uploads ----

  async upload(storeId: string, id: string): Promise<UploadRow | null> {
    return this.db.queryOne<UploadRow>(`SELECT ${UPLOAD} FROM uploads WHERE id = $1 AND store_id = $2`, [id, storeId]);
  }

  async countOpen(storeId: string, now: string): Promise<number> {
    const row = await this.db.queryOne<{ n: number }>(
      "SELECT COUNT(*) AS n FROM uploads WHERE store_id = $1 AND status IN ('pending', 'verifying') AND url_expires_at > $2",
      [storeId, now],
    );
    return row?.n ?? 0;
  }

  async insertUpload(storeId: string, u: UploadRow, expiresAt: string, now: string): Promise<void> {
    await this.db.query(
      `INSERT INTO uploads (id, store_id, status, filename, content_type, size, pending_key, url_expires_at, created_at)
       VALUES ($1, $2, 'pending', $3, $4, $5, $6, $7, $8)`,
      [u.id, storeId, u.filename, u.content_type, u.size, u.pending_key, expiresAt, now],
    );
  }

  async renew(storeId: string, id: string, expiresAt: string): Promise<boolean> {
    const { rows } = await this.db.query(
      "UPDATE uploads SET url_expires_at = $3 WHERE id = $1 AND store_id = $2 AND status = 'pending' AND cleaned = 0 RETURNING id",
      [id, storeId, expiresAt],
    );
    return rows.length > 0;
  }

  /** One request verifies an upload. A claim older than `staleBefore` belonged to a request that died. */
  async claim(storeId: string, id: string, now: string, staleBefore: string): Promise<boolean> {
    const { rows } = await this.db.query(
      `UPDATE uploads SET status = 'verifying', claimed_at = $3
        WHERE id = $1 AND store_id = $2 AND (status = 'pending' OR (status = 'verifying' AND claimed_at < $4)) RETURNING id`,
      [id, storeId, now, staleBefore],
    );
    return rows.length > 0;
  }

  async release(id: string): Promise<void> {
    await this.db.query("UPDATE uploads SET status = 'pending', claimed_at = NULL WHERE id = $1 AND status = 'verifying'", [id]);
  }

  async stored(id: string, assetId: string): Promise<void> {
    await this.db.query("UPDATE uploads SET status = 'stored', asset_id = $2 WHERE id = $1 AND status = 'verifying'", [id, assetId]);
  }

  async fail(id: string, reason: string): Promise<void> {
    await this.db.query("UPDATE uploads SET status = 'failed', failure = $2 WHERE id = $1 AND status IN ('pending', 'verifying')", [id, reason]);
  }

  async uncleaned(expiredBefore: string, limit: number): Promise<{ id: string; pending_key: string }[]> {
    const { rows } = await this.db.query<{ id: string; pending_key: string }>(
      'SELECT id, pending_key FROM uploads WHERE cleaned = 0 AND url_expires_at < $1 ORDER BY url_expires_at LIMIT $2',
      [expiredBefore, limit],
    );
    return rows;
  }

  async markCleaned(id: string): Promise<void> {
    await this.db.query('UPDATE uploads SET cleaned = 1 WHERE id = $1', [id]);
  }
}
