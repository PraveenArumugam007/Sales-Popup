import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { categoryOf, type FormDefinition, type FormListItem, type FormRecord } from '@shared/forms/models/form.models';
import { TEMPLATES, templateById } from '@shared/forms/templates/templates';
import { DEV_DIR, emptyDatabase } from '../scripts/final-migration.mjs';
import { ADMIN, call, close, database, reset } from './helpers';

beforeEach(reset);
afterAll(close);

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

function definitionOf(id: string, patch: (d: FormDefinition) => void = () => undefined): FormDefinition {
  const definition = templateById(id)!.create();
  definition.trigger.endAt = null; // Some shipped templates end with their countdown.
  patch(definition);
  return definition;
}

async function create(name: string, definition: FormDefinition, enabled = true): Promise<FormRecord> {
  const res = await call(`${ADMIN}/forms`, { method: 'POST', body: { name, definition } });
  expect(res.status).toBe(201);
  const form: FormRecord = ((await res.json()) as { data: FormRecord }).data;
  if (enabled) await call(`${ADMIN}/forms/${form.id}/enabled`, { method: 'PATCH', body: { enabled: true } });
  return form;
}

interface Listed {
  rows: FormListItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  counts: Record<string, number>;
}
async function list(query: Record<string, string | number> = {}): Promise<Listed> {
  const search = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
  const res = await call(`${ADMIN}/forms${search ? `?${search}` : ''}`);
  expect(res.status).toBe(200);
  const json = (await res.json()) as { data: FormListItem[]; meta: Omit<Listed, 'rows'> };
  return { rows: json.data, ...json.meta };
}
const names = async (query: Record<string, string | number>) => (await list({ sort: 'name', ...query })).rows.map((f) => f.name);

/** The four forms of forms-table.spec.ts: live, scheduled, turned off, and on but ended. */
async function fourForms(): Promise<void> {
  await create('Summer Sale', definitionOf('welcome-offer'));
  await create('Flash notice', definitionOf('flash-sale', (d) => (d.trigger.startAt = at(8))));
  await create('Birthday', definitionOf('birthday-rewards'), false);
  await create('autumn offer', definitionOf('welcome-offer', (d) => {
    d.trigger.startAt = at(-10);
    d.trigger.endAt = at(-3);
  }));
}

describe('the forms list, paged by the Worker', () => {
  it('counts every tab, and puts ended forms under Off with those turned off', async () => {
    await fourForms();
    const { counts } = await list();
    expect(counts).toEqual({ all: 4, live: 1, scheduled: 1, off: 2 });
    expect(await names({ status: 'live' })).toEqual(['Summer Sale']);
    expect(await names({ status: 'scheduled' })).toEqual(['Flash notice']);
    expect(await names({ status: 'off' })).toEqual(['autumn offer', 'Birthday']);
    // The counts are of the whole store, whatever is searched or filtered.
    expect((await list({ status: 'live', search: 'nothing like it' })).counts).toEqual(counts);
  });

  it('searches names in any case, and filters by the four kinds', async () => {
    await fourForms();
    await create('Spin', definitionOf('classic-spin'));
    expect(await names({ search: 'AUTUMN' })).toEqual(['autumn offer']);
    expect(await names({ category: 'notification' })).toEqual(['Flash notice']);
    expect(await names({ category: 'spin' })).toEqual(['Spin']);
    expect(await names({ category: 'newsletter' })).not.toContain('Spin');
    expect(await names({ status: 'live', search: 'flash' })).toEqual([]);
  });

  it('sorts by last update, name, views and age', async () => {
    await fourForms();
    const db = await database();
    const stamp = async (name: string, created: number, updated: number, views: number) => {
      await db.prepare('UPDATE forms SET created_at = ?1, updated_at = ?2 WHERE name = ?3').bind(at(created), at(updated), name).run();
      const { id } = (await db.prepare('SELECT id, store_id FROM forms WHERE name = ?1').bind(name).first<{ id: string }>())!;
      if (views) await db.prepare("INSERT INTO form_views_daily (form_id, store_id, day, views) SELECT id, store_id, ?2, ?3 FROM forms WHERE id = ?1").bind(id, at(-1).slice(0, 10), views).run();
    };
    await stamp('Summer Sale', -10, -0.1, 400);
    await stamp('Flash notice', -2, -1, 0);
    await stamp('Birthday', -30, -20, 90);
    await stamp('autumn offer', -60, -3, 900);
    const sorted = async (sort: string) => (await list({ sort })).rows.map((f) => f.name);
    expect(await sorted('updated')).toEqual(['Summer Sale', 'Flash notice', 'autumn offer', 'Birthday']);
    expect(await sorted('name')).toEqual(['autumn offer', 'Birthday', 'Flash notice', 'Summer Sale']);
    expect(await sorted('views')).toEqual(['autumn offer', 'Summer Sale', 'Birthday', 'Flash notice']);
    expect(await sorted('newest')).toEqual(['Flash notice', 'Summer Sale', 'Birthday', 'autumn offer']);
    expect(await sorted('oldest')).toEqual(['autumn offer', 'Birthday', 'Summer Sale', 'Flash notice']);
  });

  it('gives one page at a time, and the last page for one past it', async () => {
    for (let i = 1; i <= 23; i++) await create(`Form ${String(i).padStart(2, '0')}`, definitionOf('welcome-offer'), false);
    const first = await list({ sort: 'name', pageSize: 10 });
    expect(first.rows.map((f) => f.name)).toEqual(Array.from({ length: 10 }, (_, i) => `Form ${String(i + 1).padStart(2, '0')}`));
    expect(first.pagination).toEqual({ page: 1, pageSize: 10, total: 23, totalPages: 3 });
    const third = await list({ sort: 'name', pageSize: 10, page: 3 });
    expect(third.rows.map((f) => f.name)).toEqual(['Form 21', 'Form 22', 'Form 23']);
    expect((await list({ sort: 'name', pageSize: 10, page: 9 })).pagination.page).toBe(3);
    // Deleting the last page's forms: asking for that page again gives the one before it.
    await call(`${ADMIN}/forms/bulk-delete`, { method: 'POST', body: { ids: third.rows.map((f) => f.id) } });
    const after = await list({ sort: 'name', pageSize: 10, page: 3 });
    expect(after.pagination).toEqual({ page: 2, pageSize: 10, total: 20, totalPages: 2 });
    expect(after.rows[0].name).toBe('Form 11');
  });

  it('refuses a page size over 100', async () => {
    expect((await call(`${ADMIN}/forms?pageSize=101`)).status).toBe(422);
  });

  it('keeps the list columns in step with the design when a form is saved', async () => {
    const form = await create('Changing', definitionOf('welcome-offer'), false);
    expect(await names({ category: 'newsletter' })).toEqual(['Changing']);
    const definition = definitionOf('classic-spin', (d) => (d.trigger.startAt = '2099-01-01T05:30:00+05:30'));
    const res = await call(`${ADMIN}/forms/${form.id}`, { method: 'PUT', body: { name: 'Changing', definition, expectedVersion: form.version } });
    expect(res.status).toBe(200);
    const row = await (await database()).prepare('SELECT category, start_at, end_at FROM forms WHERE id = ?1').bind(form.id).first();
    expect(row).toEqual({ category: 'spin', start_at: '2099-01-01T00:00:00.000Z', end_at: null });
  });
});

describe('migration 0005 on forms saved before it', () => {
  it('fills category, start and end as the repository writes them', async () => {
    const { db, dispose } = await emptyDatabase();
    try {
      const apply = async (file: string) => {
        const sql = readFileSync(join(DEV_DIR, file), 'utf8').replace(/--.*$/gm, '');
        for (const statement of sql.split(';')) if (statement.trim()) await db.prepare(statement).run();
      };
      const files = readdirSync(DEV_DIR).filter((f) => f.endsWith('.sql')).sort();
      for (const file of files.filter((f) => f < '0005')) await apply(file);
      await db.prepare("INSERT INTO store_settings (store_id) VALUES ('1')").run();
      const definitions = TEMPLATES.map((t) => t.create());
      definitions[0].trigger.startAt = '2026-12-10T10:00:00+05:30';
      definitions[0].trigger.endAt = '2026-12-31T23:59:00Z';
      for (const [i, d] of definitions.entries()) {
        await db
          .prepare("INSERT INTO forms (id, store_id, name, name_key, type, definition, created_at, updated_at) VALUES (?1, '1', ?1, ?1, ?2, ?3, '2026-01-01', '2026-01-01')")
          .bind(`f${i}`, d.type, JSON.stringify(d))
          .run();
      }
      await apply(files.find((f) => f.startsWith('0005'))!);
      const { results } = await db.prepare('SELECT id, category, start_at, end_at FROM forms ORDER BY rowid').all<{ id: string; category: string; start_at: string | null; end_at: string | null }>();
      expect(results.map((r) => r.category)).toEqual(definitions.map((d) => categoryOf(d)));
      expect(new Set(results.map((r) => r.category))).toEqual(new Set(['newsletter', 'notification', 'spin', 'multistep']));
      expect(results[0]).toMatchObject({ start_at: '2026-12-10T04:30:00.000Z', end_at: '2026-12-31T23:59:00.000Z' });
      for (const [i, d] of definitions.entries()) {
        expect(results[i].end_at).toBe(d.trigger.endAt ? new Date(d.trigger.endAt).toISOString() : null);
      }
    } finally {
      await dispose();
    }
  });
});
