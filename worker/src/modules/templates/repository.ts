/** SQL for the templates a merchant made. Every query is scoped to one store. */

import type { FormDefinition, TemplateRecord } from '@shared/forms/models/form.models';
import type { Database } from '../../database/connection';
import { nameKey } from '../forms/repository';

interface TemplateRow {
  id: string;
  name: string;
  version: number;
  definition: string;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'id, name, version, definition, created_at, updated_at';
const toRecord = (row: TemplateRow): TemplateRecord => ({
  id: row.id,
  name: row.name,
  version: row.version,
  definition: JSON.parse(row.definition) as FormDefinition,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class TemplatesRepository {
  constructor(private readonly db: Database) {}

  async list(storeId: string): Promise<TemplateRecord[]> {
    const { rows } = await this.db.query<TemplateRow>(
      `SELECT ${COLUMNS} FROM templates WHERE store_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC, id`,
      [storeId],
    );
    return rows.map(toRecord);
  }

  async find(storeId: string, id: string): Promise<TemplateRecord | null> {
    const row = await this.db.queryOne<TemplateRow>(
      `SELECT ${COLUMNS} FROM templates WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [id, storeId],
    );
    return row ? toRecord(row) : null;
  }

  async count(storeId: string): Promise<number> {
    const row = await this.db.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM templates WHERE store_id = $1 AND deleted_at IS NULL', [storeId]);
    return row?.n ?? 0;
  }

  async nameTaken(storeId: string, name: string, exceptId = ''): Promise<boolean> {
    return !!(await this.db.queryOne(
      'SELECT 1 FROM templates WHERE store_id = $1 AND name_key = $2 AND id <> $3 AND deleted_at IS NULL',
      [storeId, nameKey(name), exceptId],
    ));
  }

  async insert(storeId: string, t: { id: string; name: string; definition: FormDefinition; now: string }): Promise<void> {
    await this.db.query(
      `INSERT INTO templates (id, store_id, name, name_key, version, definition, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 1, $5, $6, $6)`,
      [t.id, storeId, t.name, nameKey(t.name), JSON.stringify(t.definition), t.now],
    );
  }

  /** False when the template changed since `expectedVersion` was read (or is gone). */
  async update(
    storeId: string,
    id: string,
    t: { name: string; definition: FormDefinition; expectedVersion: number; now: string },
  ): Promise<boolean> {
    const { rows } = await this.db.query(
      `UPDATE templates SET name = $3, name_key = $4, definition = $5, version = version + 1, updated_at = $6
        WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL AND version = $7 RETURNING id`,
      [id, storeId, t.name, nameKey(t.name), JSON.stringify(t.definition), t.now, t.expectedVersion],
    );
    return rows.length > 0;
  }

  async remove(storeId: string, id: string, now: string): Promise<boolean> {
    const { rows } = await this.db.query(
      'UPDATE templates SET deleted_at = $3 WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL RETURNING id',
      [id, storeId, now],
    );
    return rows.length > 0;
  }
}
