/**
 * Known stores (`store_settings`). A store becomes known to this service when it makes its first
 * authenticated request; the public routes treat a store without a row as unknown. Store ids are
 * external (ZenBasket) identifiers.
 */

import type { SqlExecutor } from '../../database/connection';

export class StoreSettingsRepository {
  constructor(private readonly db: SqlExecutor) {}

  /** Register the store on its first authenticated request. Idempotent. */
  async ensure(storeId: string): Promise<void> {
    // Read first: a known store (nearly every request) costs one SELECT instead of a write.
    if (await this.exists(storeId)) return;
    await this.db.query(
      `INSERT INTO store_settings (store_id) VALUES ($1)
       ON CONFLICT (store_id) DO NOTHING`,
      [storeId],
    );
  }

  async exists(storeId: string): Promise<boolean> {
    const { rows } = await this.db.query(`SELECT 1 FROM store_settings WHERE store_id = $1`, [storeId]);
    return rows.length > 0;
  }

  /** Whether the store shows its forms on its website; null for a store that is not known. */
  async showsForms(storeId: string): Promise<boolean | null> {
    const { rows } = await this.db.query<{ show_on_website: number }>(`SELECT show_on_website FROM store_settings WHERE store_id = $1`, [storeId]);
    return rows.length ? rows[0].show_on_website === 1 : null;
  }

  /** The plugin-wide switch. The store is known: the tenant context registered it. */
  async setShowOnWebsite(storeId: string, on: boolean): Promise<void> {
    await this.db.query(`UPDATE store_settings SET show_on_website = $2 WHERE store_id = $1`, [storeId, on ? 1 : 0]);
  }
}
