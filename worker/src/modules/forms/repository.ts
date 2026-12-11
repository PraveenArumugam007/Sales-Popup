/** SQL for forms, views, submissions and the contacts behind them. Every query is scoped to one store. */

import {
  categoryOf,
  conversionRate,
  couponOf,
  paintCss,
  type FormCategory,
  type FormDefinition,
  type FormListCounts,
  type FormListItem,
  type FormListSort,
  type FormListStatus,
  type FormRecord,
  type SubmissionRow,
  type Totals,
} from '@shared/forms/models/form.models';
import { placeholders, type Database } from '../../database/connection';

interface FormRow {
  id: string;
  name: string;
  enabled: number;
  version: number;
  definition: string;
  created_at: string;
  updated_at: string;
}

export interface Range {
  /** YYYY-MM-DD (UTC), inclusive. */
  from?: string;
  to?: string;
}

export interface ListFilter extends Range {
  search?: string;
  /** The stored type: newsletter or notification. */
  type?: string;
  /** One of the four kinds shown to merchants (the `category` column). */
  category?: FormCategory;
  enabled?: boolean;
  /** A status tab; 'all' or missing: every form. */
  status?: FormListStatus;
  sort: FormListSort;
  /** What the status tabs compare start and end dates with (ISO, UTC). */
  now: string;
  page: number;
  pageSize: number;
}

export interface NewSubmission {
  id: string;
  storeId: string;
  formId: string;
  formVersion: number;
  clientId: string;
  email: string;
  fields: Record<string, string>;
  consent: boolean;
  consentText: string;
  pagePath: string;
  device: string;
  now: string;
  limit: number | null;
  /** The coupon this submission wins has a winners limit: stored only while fewer than `maxWins` have it. */
  couponLimit?: { coupon: string; maxWins: number };
}

/** The submission fields that describe the shopper: kept on their contact, not on the submission. */
const CONTACT_FIELDS: readonly string[] = ['email', 'firstName', 'lastName', 'phone', 'birthday'];

/**
 * Whether a submission may be stored: the form is live, under its limit and its coupon's winners limit, and this
 * submission is not stored yet. The `$n` numbers of the store, form, client id, form limit, coupon and winners limit.
 */
const accepts = (store: number, form: number, client: number, limit: number, coupon: number, maxWins: number) =>
  `EXISTS (SELECT 1 FROM forms WHERE id = $${form} AND store_id = $${store} AND enabled = 1 AND deleted_at IS NULL)
   AND ($${limit} IS NULL OR (SELECT COUNT(*) FROM submissions WHERE form_id = $${form}) < $${limit})
   AND ($${maxWins} IS NULL OR (SELECT COUNT(*) FROM submissions WHERE form_id = $${form} AND json_extract(fields, '$.coupon') = $${coupon}) < $${maxWins})
   AND NOT EXISTS (SELECT 1 FROM submissions WHERE form_id = $${form} AND client_id = $${client})`;

const toRecord = (row: FormRow): FormRecord => ({
  id: row.id,
  name: row.name,
  enabled: row.enabled === 1,
  version: row.version,
  definition: JSON.parse(row.definition) as FormDefinition,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const bounds = (r: Range) => [r.from ?? '0000-01-01', r.to ?? '9999-12-31'] as const;
const COLUMNS = 'id, name, enabled, version, definition, created_at, updated_at';
// Ties go by name, then id, so a page never repeats or skips a form that ties with another.
const ORDER: Record<FormListSort, string> = {
  updated: 'f.updated_at DESC, f.name_key, f.id',
  newest: 'f.created_at DESC, f.name_key, f.id',
  oldest: 'f.created_at ASC, f.name_key, f.id',
  name: 'f.name_key ASC, f.id',
  views: 'views DESC, f.name_key, f.id',
  submissions: 'submissions DESC, f.name_key, f.id',
};

/**
 * A status tab in SQL, as `statusOf` / `inTab` in the admin's forms-table.ts: off when turned off or its end date
 * has passed, scheduled when on and starting later, live otherwise. `now` is the number of the parameter holding
 * the current time; start_at and end_at are UTC in the same format, so they compare as text.
 */
function statusSql(status: Exclude<FormListStatus, 'all'>, now: number): string {
  const ended = `(f.end_at IS NOT NULL AND f.end_at <= $${now})`;
  if (status === 'off') return `(f.enabled = 0 OR ${ended})`;
  const starts = status === 'live' ? `(f.start_at IS NULL OR f.start_at <= $${now})` : `f.start_at > $${now}`;
  return `(f.enabled = 1 AND NOT ${ended} AND ${starts})`;
}

/** A trigger date as the `start_at` / `end_at` columns keep it: UTC, `toISOString()`. */
const utc = (date: string | null) => (date ? new Date(date).toISOString() : null);
/** The columns the forms list filters on, from the design (written with it on every save). */
const listColumns = (d: FormDefinition) => [categoryOf(d), utc(d.trigger.startAt), utc(d.trigger.endAt)];

export const nameKey = (name: string) => name.trim().toLowerCase();

export class FormsRepository {
  constructor(private readonly db: Database) {}

  /** How many forms of the store are in each status tab, whatever the other filters. */
  async counts(storeId: string, now: string): Promise<FormListCounts> {
    const row = await this.db.queryOne<Record<keyof FormListCounts, number | null>>(
      `SELECT COUNT(*) AS "all",
              SUM(CASE WHEN ${statusSql('live', 2)} THEN 1 ELSE 0 END) AS live,
              SUM(CASE WHEN ${statusSql('scheduled', 2)} THEN 1 ELSE 0 END) AS scheduled,
              SUM(CASE WHEN ${statusSql('off', 2)} THEN 1 ELSE 0 END) AS off
         FROM forms f WHERE f.store_id = $1 AND f.deleted_at IS NULL`,
      [storeId, now],
    );
    return { all: row?.all ?? 0, live: row?.live ?? 0, scheduled: row?.scheduled ?? 0, off: row?.off ?? 0 };
  }

  /** One page of the forms that match the filter; a page past the last one gives the last one. */
  async list(storeId: string, filter: ListFilter): Promise<{ rows: FormListItem[]; total: number; page: number }> {
    const params: unknown[] = [];
    const where = [`f.store_id = $${params.push(storeId)}`, 'f.deleted_at IS NULL'];
    if (filter.search) where.push(`instr(f.name_key, $${params.push(nameKey(filter.search))}) > 0`);
    if (filter.type) where.push(`f.type = $${params.push(filter.type)}`);
    if (filter.category) where.push(`f.category = $${params.push(filter.category)}`);
    if (filter.enabled !== undefined) where.push(`f.enabled = $${params.push(filter.enabled ? 1 : 0)}`);
    if (filter.status && filter.status !== 'all') where.push(statusSql(filter.status, params.push(filter.now)));
    const matching = `FROM forms f WHERE ${where.join(' AND ')}`;

    const total = (await this.db.queryOne<{ n: number }>(`SELECT COUNT(*) AS n ${matching}`, [...params]))?.n ?? 0;
    const page = Math.min(Math.max(1, filter.page), Math.max(1, Math.ceil(total / filter.pageSize)));
    const [from, to] = bounds(filter);
    const f = params.push(from);
    const t = params.push(to);
    const { rows } = await this.db.query<FormRow & { views: number; submissions: number }>(
      `SELECT f.id, f.name, f.enabled, f.version, f.definition, f.created_at, f.updated_at,
              COALESCE((SELECT SUM(v.views) FROM form_views_daily v WHERE v.form_id = f.id AND v.day BETWEEN $${f} AND $${t}), 0) AS views,
              (SELECT COUNT(*) FROM submissions s WHERE s.form_id = f.id AND substr(s.created_at, 1, 10) BETWEEN $${f} AND $${t}) AS submissions
         ${matching} ORDER BY ${ORDER[filter.sort]} LIMIT $${params.push(filter.pageSize)} OFFSET $${params.push((page - 1) * filter.pageSize)}`,
      params,
    );
    return { total, page, rows: rows.map((row) => this.listItem(row)) };
  }

  private listItem(row: FormRow & { views: number; submissions: number }): FormListItem {
    const { definition, ...record } = toRecord(row);
    return {
      ...record,
      type: definition.type,
      category: categoryOf(definition),
      templateId: definition.templateId,
      startAt: definition.trigger.startAt,
      endAt: definition.trigger.endAt,
      background: paintCss(definition.design.style.background),
      coupon: couponOf(definition.design),
      views: row.views,
      submissions: row.submissions,
    };
  }

  async totals(storeId: string, range: Range): Promise<Totals> {
    const [from, to] = bounds(range);
    const row = await this.db.queryOne<{ views: number; submissions: number }>(
      `SELECT
         COALESCE((SELECT SUM(v.views) FROM form_views_daily v JOIN forms f ON f.id = v.form_id
            WHERE v.store_id = $1 AND f.deleted_at IS NULL AND v.day BETWEEN $2 AND $3), 0) AS views,
         (SELECT COUNT(*) FROM submissions s JOIN forms f ON f.id = s.form_id
            WHERE s.store_id = $1 AND f.deleted_at IS NULL AND substr(s.created_at, 1, 10) BETWEEN $2 AND $3) AS submissions`,
      [storeId, from, to],
    );
    const views = row?.views ?? 0;
    const submissions = row?.submissions ?? 0;
    return { views, submissions, conversionRate: conversionRate(views, submissions) };
  }

  async find(storeId: string, id: string): Promise<FormRecord | null> {
    const row = await this.db.queryOne<FormRow>(
      `SELECT ${COLUMNS} FROM forms WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [id, storeId],
    );
    return row ? toRecord(row) : null;
  }

  async enabled(storeId: string, limit: number): Promise<FormRecord[]> {
    const { rows } = await this.db.query<FormRow>(
      `SELECT ${COLUMNS} FROM forms WHERE store_id = $1 AND enabled = 1 AND deleted_at IS NULL ORDER BY created_at, id LIMIT $2`,
      [storeId, limit],
    );
    return rows.map(toRecord);
  }

  async nameTaken(storeId: string, name: string, exceptId = ''): Promise<boolean> {
    return !!(await this.db.queryOne(
      'SELECT 1 FROM forms WHERE store_id = $1 AND name_key = $2 AND id <> $3 AND deleted_at IS NULL',
      [storeId, nameKey(name), exceptId],
    ));
  }

  async insert(storeId: string, form: { id: string; name: string; definition: FormDefinition; now: string }): Promise<void> {
    await this.db.query(
      `INSERT INTO forms (id, store_id, name, name_key, type, enabled, version, definition, created_at, updated_at, category, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5, 0, 1, $6, $7, $7, $8, $9, $10)`,
      [form.id, storeId, form.name, nameKey(form.name), form.definition.type, JSON.stringify(form.definition), form.now, ...listColumns(form.definition)],
    );
  }

  /** False when the form changed since `expectedVersion` was read (or is gone). */
  async update(
    storeId: string,
    id: string,
    form: { name: string; definition: FormDefinition; expectedVersion: number; now: string },
  ): Promise<boolean> {
    const { rows } = await this.db.query(
      `UPDATE forms SET name = $3, name_key = $4, type = $5, definition = $6, version = version + 1, updated_at = $7,
              category = $9, start_at = $10, end_at = $11
        WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL AND version = $8 RETURNING id`,
      [id, storeId, form.name, nameKey(form.name), form.definition.type, JSON.stringify(form.definition), form.now, form.expectedVersion, ...listColumns(form.definition)],
    );
    return rows.length > 0;
  }

  async setEnabled(storeId: string, id: string, enabled: boolean, now: string): Promise<boolean> {
    const { rows } = await this.db.query(
      'UPDATE forms SET enabled = $3, updated_at = $4 WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL RETURNING id',
      [id, storeId, enabled ? 1 : 0, now],
    );
    return rows.length > 0;
  }

  /** Collected submissions are kept; the form just stops existing for merchants and shoppers. */
  async remove(storeId: string, ids: readonly string[], now: string): Promise<number> {
    const { rows } = await this.db.query(
      `UPDATE forms SET deleted_at = $2, enabled = 0
        WHERE store_id = $1 AND deleted_at IS NULL AND id IN (${placeholders(3, ids.length)}) RETURNING id`,
      [storeId, now, ...ids],
    );
    return rows.length;
  }

  async addView(storeId: string, formId: string, day: string): Promise<void> {
    await this.db.query(
      `INSERT INTO form_views_daily (form_id, store_id, day, views) VALUES ($1, $2, $3, 1)
       ON CONFLICT (form_id, day) DO UPDATE SET views = views + 1`,
      [formId, storeId, day],
    );
  }

  async submissionExists(formId: string, clientId: string): Promise<boolean> {
    return !!(await this.submissionFields(formId, clientId));
  }

  /** The fields of a submission (a wheel's prize among them), or null when there is none. */
  async submissionFields(formId: string, clientId: string): Promise<Record<string, string> | null> {
    const row = await this.db.queryOne<{ fields: string }>('SELECT fields FROM submissions WHERE form_id = $1 AND client_id = $2', [formId, clientId]);
    return row ? (JSON.parse(row.fields) as Record<string, string>) : null;
  }

  /** The fields of this email's earliest submission to the form (its prize among them), or null. */
  async firstSubmissionByEmail(storeId: string, formId: string, email: string): Promise<Record<string, string> | null> {
    const row = await this.db.queryOne<{ fields: string }>(
      `SELECT s.fields FROM contacts c JOIN submissions s ON s.contact_id = c.id AND s.form_id = $3
        WHERE c.store_id = $1 AND c.email_key = $2 ORDER BY s.created_at LIMIT 1`,
      [storeId, email.toLowerCase(), formId],
    );
    return row ? (JSON.parse(row.fields) as Record<string, string>) : null;
  }

  /** How many submissions to the form won each coupon code. */
  async couponWins(formId: string): Promise<Map<string, number>> {
    const { rows } = await this.db.query<{ coupon: string; n: number }>(
      `SELECT json_extract(fields, '$.coupon') AS coupon, COUNT(*) AS n FROM submissions
        WHERE form_id = $1 AND json_extract(fields, '$.coupon') IS NOT NULL GROUP BY 1`,
      [formId],
    );
    return new Map(rows.map((r) => [String(r.coupon), Number(r.n)]));
  }

  async emailKnown(storeId: string, email: string): Promise<boolean> {
    return !!(await this.db.queryOne('SELECT 1 FROM contacts WHERE store_id = $1 AND email_key = $2', [
      storeId,
      email.toLowerCase(),
    ]));
  }

  /**
   * Stores the submission and its shopper's contact as one D1 batch (one transaction). Both statements check the
   * same limits, so shoppers submitting at the same moment can never take a form past its limit, or a coupon past
   * its winners limit, and a refused submission never creates or changes a contact. False: a limit is reached (or
   * the same submission is already stored).
   *
   * The contact keeps the latest value typed that is not empty; consent once given stays given. Its `updated_at`
   * changes only when a value does, so a sync only picks up real changes.
   */
  async addSubmission(s: NewSubmission): Promise<boolean> {
    const emailKey = s.email.toLowerCase();
    const own = (key: string) => s.fields[key] || null;
    const fields = Object.fromEntries(Object.entries(s.fields).filter(([k]) => !CONTACT_FIELDS.includes(k)));
    const limits = [s.limit, s.couponLimit?.coupon ?? null, s.couponLimit?.maxWins ?? null] as const;
    const [, inserted] = await this.db.batch([
      {
        text: `INSERT INTO contacts
                 (id, store_id, email, email_key, first_name, last_name, phone, birthday, email_consent, sms_consent, created_at, updated_at)
               SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11
                WHERE ${accepts(2, 12, 13, 14, 15, 16)}
               ON CONFLICT (store_id, email_key) DO UPDATE SET
                 first_name = COALESCE(excluded.first_name, first_name),
                 last_name = COALESCE(excluded.last_name, last_name),
                 phone = COALESCE(excluded.phone, phone),
                 birthday = COALESCE(excluded.birthday, birthday),
                 email_consent = MAX(email_consent, excluded.email_consent),
                 sms_consent = MAX(sms_consent, excluded.sms_consent),
                 updated_at = excluded.updated_at
                WHERE COALESCE(excluded.first_name, first_name) IS NOT first_name
                   OR COALESCE(excluded.last_name, last_name) IS NOT last_name
                   OR COALESCE(excluded.phone, phone) IS NOT phone
                   OR COALESCE(excluded.birthday, birthday) IS NOT birthday
                   OR excluded.email_consent > email_consent
                   OR excluded.sms_consent > sms_consent`,
        params: [
          crypto.randomUUID(),
          s.storeId,
          s.email,
          emailKey,
          own('firstName'),
          own('lastName'),
          own('phone'),
          own('birthday'),
          s.consent ? 1 : 0,
          s.fields['smsConsent'] === 'yes' ? 1 : 0,
          s.now,
          s.formId,
          s.clientId,
          ...limits,
        ],
      },
      {
        text: `INSERT INTO submissions
                 (id, store_id, form_id, form_version, client_id, contact_id, fields, consent, consent_text, page_path, device, created_at)
               SELECT $1, $2, $3, $4, $5, c.id, $7, $8, $9, $10, $11, $12
                 FROM contacts c
                WHERE c.store_id = $2 AND c.email_key = $6 AND ${accepts(2, 3, 5, 13, 14, 15)}
               ON CONFLICT (form_id, client_id) DO NOTHING RETURNING id`,
        params: [
          s.id,
          s.storeId,
          s.formId,
          s.formVersion,
          s.clientId,
          emailKey,
          JSON.stringify(fields),
          s.consent ? 1 : 0,
          s.consentText,
          s.pagePath,
          s.device,
          s.now,
          ...limits,
        ],
      },
    ]);
    return inserted.rows.length > 0;
  }

  async submissionCount(formId: string): Promise<number> {
    return (await this.db.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM submissions WHERE form_id = $1', [formId]))?.n ?? 0;
  }

  async submissions(storeId: string, formId: string, limit: number, offset: number): Promise<SubmissionRow[]> {
    const { rows } = await this.db.query<{
      id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
      phone: string | null;
      birthday: string | null;
      fields: string;
      consent: number;
      consent_text: string;
      page_path: string;
      device: string;
      created_at: string;
    }>(
      `SELECT s.id, c.email, c.first_name, c.last_name, c.phone, c.birthday, s.fields, s.consent, s.consent_text,
              s.page_path, s.device, s.created_at
         FROM submissions s JOIN contacts c ON c.id = s.contact_id
        WHERE s.store_id = $1 AND s.form_id = $2 ORDER BY s.created_at DESC, s.id LIMIT $3 OFFSET $4`,
      [storeId, formId, limit, offset],
    );
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      // The shopper's details as their contact has them now, with what belongs to this submission.
      fields: {
        email: r.email,
        ...(r.first_name ? { firstName: r.first_name } : {}),
        ...(r.last_name ? { lastName: r.last_name } : {}),
        ...(r.phone ? { phone: r.phone } : {}),
        ...(r.birthday ? { birthday: r.birthday } : {}),
        ...(JSON.parse(r.fields) as SubmissionRow['fields']),
      },
      consent: r.consent === 1,
      consentText: r.consent_text,
      pagePath: r.page_path,
      device: r.device as SubmissionRow['device'],
      createdAt: r.created_at,
    }));
  }
}
