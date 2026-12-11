import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEV_DIR, FINAL_DIR, FINAL_FILE, FROZEN_STEPS, applyDir, emptyDatabase, finalMigration, schemaOf } from '../scripts/final-migration.mjs';

/** A schema without the IF NOT EXISTS and the layout of the final file, so the two can be compared. */
const plain = (rows: { type: string; name: string; sql: string }[]) =>
  rows.map((r) => ({ ...r, sql: r.sql.replace(/ IF NOT EXISTS /, ' ').replace(/\s+/g, ' ').replace(/ ?([(),]) ?/g, '$1') }));

async function built(dir: string) {
  const { db, dispose } = await emptyDatabase();
  try {
    await applyDir(db, dir);
    return plain(await schemaOf(db));
  } finally {
    await dispose();
  }
}

describe('the final migration', () => {
  it('0001_init.sql is still the frozen schema of its steps (it is applied to a real database: never change it)', async () => {
    expect(readFileSync(FINAL_FILE, 'utf8')).toBe(await finalMigration());
  });

  it('0001_init.sql and the upgrades after it build the same database as the development migrations', async () => {
    const final = await built(FINAL_DIR);
    expect(final.map((o) => o.name)).toEqual(expect.arrayContaining(['store_settings', 'forms', 'submissions', 'templates', 'assets', 'uploads']));
    expect(final).toEqual(await built(DEV_DIR));
  });

  it('0001_init.sql changes nothing in a database built from its steps', async () => {
    const { db, dispose } = await emptyDatabase();
    try {
      await applyDir(db, DEV_DIR, FROZEN_STEPS);
      const before = await schemaOf(db);
      await applyDir(db, FINAL_DIR, ['0001_init.sql']);
      expect(await schemaOf(db)).toEqual(before);
    } finally {
      await dispose();
    }
  });
});

describe('0006_contacts', () => {
  it('moves each shopper of the existing submissions to one contact', async () => {
    const { db, dispose } = await emptyDatabase();
    // The development migrations before 0006, applied from a folder of their own.
    const before = mkdtempSync(join(tmpdir(), 'sp-migrations-'));
    try {
      for (const f of readdirSync(DEV_DIR).filter((f) => f.endsWith('.sql') && f < '0006')) writeFileSync(join(before, f), readFileSync(join(DEV_DIR, f)));
      await applyDir(db, before);
      await db.prepare("INSERT INTO store_settings (store_id) VALUES ('766')").run();
      await db
        .prepare("INSERT INTO forms (id, store_id, name, name_key, type, definition, created_at, updated_at) VALUES ('f1', '766', 'A', 'a', 'newsletter', '{}', 'x', 'x')")
        .run();
      const add = (id: string, email: string, fields: object, consent: number, at: string) =>
        db
          .prepare(
            `INSERT INTO submissions (id, store_id, form_id, form_version, client_id, email, email_key, fields, consent, consent_text, page_path, device, created_at)
             VALUES (?1, '766', 'f1', 1, ?1, ?2, lower(?2), ?3, ?4, '', '/', 'desktop', ?5)`,
          )
          .bind(id, email, JSON.stringify({ email, ...fields }), consent, at)
          .run();
      await add('s1', 'Ada@example.com', { firstName: 'Ada', phone: '111', coupon: 'WELCOME10' }, 1, '2026-12-01T00:00:00.000Z');
      await add('s2', 'ada@example.com', { firstName: 'Ada L', smsConsent: 'yes' }, 0, '2026-12-02T00:00:00.000Z');
      await add('s3', 'bob@example.com', {}, 0, '2026-12-03T00:00:00.000Z');

      const rest = mkdtempSync(join(tmpdir(), 'sp-migrations-'));
      try {
        writeFileSync(join(rest, '0006_contacts.sql'), readFileSync(join(DEV_DIR, '0006_contacts.sql')));
        await applyDir(db, rest);
      } finally {
        rmSync(rest, { recursive: true, force: true });
      }

      const { results: contacts } = await db
        .prepare('SELECT id, email, email_key, first_name, phone, email_consent, sms_consent, created_at, updated_at FROM contacts ORDER BY email_key')
        .all<{ id: string } & Record<string, unknown>>();
      expect(contacts).toMatchObject([
        {
          email: 'ada@example.com',
          email_key: 'ada@example.com',
          first_name: 'Ada L',
          phone: '111',
          email_consent: 1,
          sms_consent: 1,
          created_at: '2026-12-01T00:00:00.000Z',
          updated_at: '2026-12-02T00:00:00.000Z',
        },
        { email: 'bob@example.com', first_name: null, phone: null, email_consent: 0, sms_consent: 0 },
      ]);
      expect(contacts[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
      const { results: subs } = await db.prepare('SELECT id, contact_id, fields FROM submissions ORDER BY id').all<{ id: string; contact_id: string; fields: string }>();
      expect(subs.map((r) => r.contact_id)).toEqual([contacts[0].id, contacts[0].id, contacts[1].id]);
      expect(subs.map((r) => JSON.parse(r.fields))).toEqual([{ coupon: 'WELCOME10' }, { smsConsent: 'yes' }, {}]);
    } finally {
      rmSync(before, { recursive: true, force: true });
      await dispose();
    }
  });
});

describe('0002_contacts (upgrade of a database made by 0001_init.sql)', () => {
  it('also finishes a database where a part of the change already ran by hand', async () => {
    const { db, dispose } = await emptyDatabase();
    try {
      await applyDir(db, FINAL_DIR, ['0001_init.sql']);
      await db.prepare("INSERT INTO store_settings (store_id) VALUES ('766')").run();
      await db
        .prepare("INSERT INTO forms (id, store_id, name, name_key, type, definition, created_at, updated_at) VALUES ('f1', '766', 'A', 'a', 'newsletter', '{}', 'x', 'x')")
        .run();
      await db
        .prepare(
          `INSERT INTO submissions (id, store_id, form_id, form_version, client_id, email, email_key, fields, consent, consent_text, page_path, device, created_at)
           VALUES ('s1', '766', 'f1', 1, 'c1', 'Ada@example.com', 'ada@example.com', '{"email":"Ada@example.com","firstName":"Ada"}', 1, 'Yes', '/', 'desktop', 't')`,
        )
        .run();
      // What running the newer schema over it by hand left: an empty contacts table with its indexes, and a copy table.
      const upgrade = readFileSync(join(FINAL_DIR, '0002_contacts.sql'), 'utf8').replace(/--.*$/gm, '');
      for (const statement of upgrade.split(';').filter((t) => /CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS contacts/.test(t))) {
        await db.prepare(statement).run();
      }
      await db.prepare('CREATE TABLE submissions_new (id TEXT)').run();

      await applyDir(db, FINAL_DIR, ['0002_contacts.sql']);

      expect(plain(await schemaOf(db))).toEqual(await built(DEV_DIR));
      const row = await db
        .prepare('SELECT c.email, c.first_name, c.email_consent, s.fields FROM submissions s JOIN contacts c ON c.id = s.contact_id')
        .first<{ email: string; first_name: string; email_consent: number; fields: string }>();
      expect(row).toEqual({ email: 'Ada@example.com', first_name: 'Ada', email_consent: 1, fields: '{}' });
    } finally {
      await dispose();
    }
  });
});
